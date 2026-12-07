/* eslint-disable no-console */
/**
 * Fires two material requests at the same instant from two site engineers on different
 * projects, both asking for most of the remaining "OPC Cement 53 Grade". Run it against a
 * freshly seeded database:
 *
 *   npm run race-demo            (API on http://localhost:4000)
 *   API_URL=http://host:4000 npm run race-demo
 */
import { randomUUID } from 'node:crypto';

const API = (process.env.API_URL ?? 'http://localhost:4000') + '/api';
const PASSWORD = process.env.DEMO_PASSWORD ?? 'Demo@1234';

async function call<T = any>(path: string, init: RequestInit & { token?: string } = {}): Promise<{ status: number; body: T }> {
  const res = await fetch(API + path, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}),
    },
  });
  return { status: res.status, body: (await res.json().catch(() => ({}))) as T };
}

async function login(email: string) {
  const res = await call<{ token: string }>('/auth/login', { method: 'POST', body: JSON.stringify({ email, password: PASSWORD }) });
  if (res.status !== 200) throw new Error(`login failed for ${email}: ${JSON.stringify(res.body)}`);
  return res.body.token;
}

async function main() {
  const engineerA = await login('engineer1@northbeam.example');
  const engineerB = await login('engineer3@northbeam.example');

  const projectsA = (await call('/projects?limit=50', { token: engineerA })).body.data as { _id: string; name: string }[];
  const projectsB = (await call('/projects?limit=50', { token: engineerB })).body.data as { _id: string; name: string }[];
  const projectA = projectsA[0];
  const projectB = projectsB.find((p) => p._id !== projectA._id) ?? projectsB[0];

  const materials = (await call('/materials?q=OPC%20Cement', { token: engineerA })).body.data as {
    _id: string;
    name: string;
    unit: string;
    quantity: number;
    reserved: number;
    available: number;
  }[];
  const cement = materials[0];
  if (!cement) throw new Error('Seed the database first (npm run seed)');

  const ask = Math.max(1, Math.ceil(cement.available * 0.6));
  console.log(`\n${cement.name}: ${cement.available} ${cement.unit} available (${cement.quantity} on hand, ${cement.reserved} reserved)`);
  console.log(`engineer1 -> ${projectA.name}: requesting ${ask}`);
  console.log(`engineer3 -> ${projectB.name}: requesting ${ask}`);
  console.log('Sending both at the same time...\n');

  const [a, b] = await Promise.all([
    call('/material-requests', {
      method: 'POST',
      token: engineerA,
      body: JSON.stringify({ projectId: projectA._id, materialId: cement._id, quantity: ask, clientRequestId: randomUUID() }),
    }),
    call('/material-requests', {
      method: 'POST',
      token: engineerB,
      body: JSON.stringify({ projectId: projectB._id, materialId: cement._id, quantity: ask, clientRequestId: randomUUID() }),
    }),
  ]);

  const describe = (who: string, r: { status: number; body: any }) =>
    r.status === 201 ? `${who}: ${r.status} reserved, request ${r.body._id}` : `${who}: ${r.status} ${r.body?.error?.message}`;
  console.log(describe('engineer1', a));
  console.log(describe('engineer3', b));

  const after = (await call(`/materials?q=OPC%20Cement`, { token: engineerA })).body.data[0];
  console.log(`\nAfter: ${after.quantity} on hand, ${after.reserved} reserved, ${after.available} available`);
  console.log(after.reserved <= after.quantity ? 'Inventory is consistent (reserved <= on hand).' : 'INCONSISTENT');
}

main().catch((err) => {
  console.error(err.message ?? err);
  process.exit(1);
});
