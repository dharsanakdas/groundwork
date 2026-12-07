import bcrypt from 'bcryptjs';
import request from 'supertest';
import { createApp } from '../src/app';
import { signToken } from '../src/auth/jwt';
import { Assignment } from '../src/modules/contractors/assignment.model';
import { Contractor } from '../src/modules/contractors/contractor.model';
import { Material } from '../src/modules/inventory/material.model';
import { Organization } from '../src/modules/organizations/organization.model';
import { Project } from '../src/modules/projects/project.model';
import { User } from '../src/modules/users/user.model';

const app = createApp();

export function as(user: { _id: unknown }, orgId?: unknown) {
  const auth = (r: request.Test) => {
    r.set('Authorization', `Bearer ${signToken(String(user._id))}`);
    if (orgId) r.set('X-Org-Id', String(orgId));
    return r;
  };
  return {
    get: (url: string) => auth(request(app).get(url)),
    post: (url: string, body: object = {}) => auth(request(app).post(url)).send(body),
    patch: (url: string, body: object = {}) => auth(request(app).patch(url)).send(body),
    delete: (url: string) => auth(request(app).delete(url)),
  };
}

export const anonymous = () => request(app);

/**
 * Two organizations. Org A has two projects with different engineers on each, a PM who is
 * NOT on either project, and a contractor with an assignment on project A1 only.
 */
export async function buildWorld() {
  const passwordHash = await bcrypt.hash('not-a-real-password', 4);
  const [orgA, orgB] = await Organization.create([
    { name: 'Alpha Constructions', slug: 'alpha' },
    { name: 'Bravo Builders', slug: 'bravo' },
  ]);

  const user = (orgId: unknown, role: string, email: string, extra: Record<string, unknown> = {}) =>
    User.create({ orgId, role, email, name: email.split('@')[0], passwordHash, ...extra });

  const superAdmin = await user(null, 'super_admin', 'root@test.example');
  const adminA = await user(orgA._id, 'org_admin', 'admin@alpha.example');
  const pmA = await user(orgA._id, 'project_manager', 'pm@alpha.example');
  const outsiderPmA = await user(orgA._id, 'project_manager', 'pm2@alpha.example');
  const engineer1 = await user(orgA._id, 'site_engineer', 'eng1@alpha.example');
  const engineer2 = await user(orgA._id, 'site_engineer', 'eng2@alpha.example');
  const adminB = await user(orgB._id, 'org_admin', 'admin@bravo.example');
  const pmB = await user(orgB._id, 'project_manager', 'pm@bravo.example');

  const project = (orgId: unknown, name: string, managerId: unknown, team: unknown[]) =>
    Project.create({
      orgId,
      name,
      code: name.toUpperCase().replace(/\s+/g, '-').slice(0, 10),
      budget: 10_000_000,
      startDate: new Date('2026-01-01'),
      expectedEndDate: new Date('2027-06-30'),
      status: 'active',
      managerId,
      team,
      phases: [{ name: 'Foundation', order: 0 }],
    });

  const projectA1 = await project(orgA._id, 'Alpha One', pmA._id, [pmA._id, engineer1._id]);
  const projectA2 = await project(orgA._id, 'Alpha Two', pmA._id, [pmA._id, engineer2._id]);
  const projectB1 = await project(orgB._id, 'Bravo One', pmB._id, [pmB._id]);

  const contractor = await Contractor.create({
    orgId: orgA._id,
    companyName: 'Sparkwire Electric',
    contactName: 'Imran',
    email: 'imran@vendors.example',
    trade: 'electrical',
  });
  const contractorUser = await user(orgA._id, 'contractor', 'imran@vendors.example', { contractorId: contractor._id });
  contractor.userId = contractorUser._id;
  await contractor.save();
  const assignment = await Assignment.create({
    orgId: orgA._id,
    projectId: projectA1._id,
    contractorId: contractor._id,
    title: 'Electrical package',
    agreedCost: 500_000,
  });

  const cement = await Material.create({
    orgId: orgA._id,
    sku: 'CEM-53',
    name: 'OPC Cement 53',
    category: 'cement',
    unit: 'bag',
    unitCost: 400,
    quantity: 100,
    reserved: 0,
  });

  return {
    orgA,
    orgB,
    superAdmin,
    adminA,
    pmA,
    outsiderPmA,
    engineer1,
    engineer2,
    adminB,
    pmB,
    contractor,
    contractorUser,
    assignment,
    projectA1,
    projectA2,
    projectB1,
    cement,
  };
}

export type World = Awaited<ReturnType<typeof buildWorld>>;

export const id = (doc: { _id: unknown }) => String(doc._id);
