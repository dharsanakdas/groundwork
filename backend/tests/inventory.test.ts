import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { Approval } from '../src/modules/approvals/approval.model';
import { Expense } from '../src/modules/expenses/expense.model';
import { Material } from '../src/modules/inventory/material.model';
import { MaterialRequest } from '../src/modules/inventory/material-request.model';
import { StockMovement } from '../src/modules/inventory/stock-movement.model';
import { as, buildWorld, id, type World } from './helpers';

describe('inventory allocation', () => {
  let w: World;
  const request = (user: World['engineer1'], projectId: string, quantity: number, clientRequestId?: string) =>
    as(user).post('/api/material-requests', { projectId, materialId: id(w.cement), quantity, clientRequestId });

  beforeEach(async () => {
    w = await buildWorld();
  });

  it('two engineers asking for the same scarce stock at once: only one gets it', async () => {
    // 100 bags in the yard, both engineers ask for 60 for different projects at the same instant
    const [first, second] = await Promise.all([
      request(w.engineer1, id(w.projectA1), 60),
      request(w.engineer2, id(w.projectA2), 60),
    ]);

    expect([first.status, second.status].sort()).toEqual([201, 409]);
    const loser = first.status === 409 ? first : second;
    expect(loser.body.error.details.available).toBe(40);

    const cement = await Material.findById(w.cement._id).lean();
    expect(cement!.quantity).toBe(100);
    expect(cement!.reserved).toBe(60);
    expect(await MaterialRequest.countDocuments()).toBe(1);
    expect(await StockMovement.countDocuments({ type: 'reservation' })).toBe(1);
  });

  it('a burst of requests never reserves more than is in stock', async () => {
    const results = await Promise.all(
      Array.from({ length: 14 }, (_, i) => request(i % 2 ? w.engineer1 : w.engineer2, id(i % 2 ? w.projectA1 : w.projectA2), 10)),
    );
    expect(results.filter((r) => r.status === 201)).toHaveLength(10);
    expect(results.filter((r) => r.status === 409)).toHaveLength(4);

    const cement = await Material.findById(w.cement._id).lean();
    expect(cement!.reserved).toBe(100);
    expect(cement!.reserved).toBeLessThanOrEqual(cement!.quantity);
  });

  it('the same submission sent twice creates one request and one hold', async () => {
    const key = randomUUID();
    const [a, b] = await Promise.all([
      request(w.engineer1, id(w.projectA1), 30, key),
      request(w.engineer1, id(w.projectA1), 30, key),
    ]);
    expect(a.body._id).toBe(b.body._id);
    expect([a.status, b.status].sort()).toEqual([200, 201]);
    expect((await Material.findById(w.cement._id))!.reserved).toBe(30);
    expect(await MaterialRequest.countDocuments()).toBe(1);
  });

  it('stock cannot be adjusted below what is reserved', async () => {
    await request(w.engineer1, id(w.projectA1), 70);
    const remove = await as(w.adminA).post(`/api/materials/${id(w.cement)}/adjust`, { delta: -40, reason: 'damaged bags' });
    expect(remove.status).toBe(409);
    expect(remove.body.error.details.available).toBe(30);

    const ok = await as(w.adminA).post(`/api/materials/${id(w.cement)}/adjust`, { delta: -30, reason: 'damaged bags' });
    expect(ok.status).toBe(200);
    expect(ok.body.quantity).toBe(70);
    expect(ok.body.available).toBe(0);
  });

  it('rejecting a request releases the hold; issuing an approved one consumes stock and books the cost', async () => {
    const a = (await request(w.engineer1, id(w.projectA1), 20)).body;
    const b = (await request(w.engineer2, id(w.projectA2), 30)).body;
    expect((await Material.findById(w.cement._id))!.reserved).toBe(50);

    const approvalA = await Approval.findOne({ resourceId: a._id });
    const approvalB = await Approval.findOne({ resourceId: b._id });

    const rejected = await as(w.pmA).post(`/api/approvals/${id(approvalB!)}/reject`, { comment: 'Use the PPC stock' });
    expect(rejected.status).toBe(200);
    expect((await Material.findById(w.cement._id))!.reserved).toBe(20);

    await as(w.pmA).post(`/api/approvals/${id(approvalA!)}/approve`);
    const issue = await as(w.engineer1).post(`/api/material-requests/${a._id}/consume`, { quantity: 20 });
    expect(issue.status).toBe(200);
    expect(issue.body.status).toBe('fulfilled');

    const cement = await Material.findById(w.cement._id).lean();
    expect(cement!.quantity).toBe(80);
    expect(cement!.reserved).toBe(0);
    const expense = await Expense.findOne({ sourceId: a._id }).lean();
    expect(expense!.amount).toBe(20 * 400);
  });

  it('cannot issue more than was approved', async () => {
    const a = (await request(w.engineer1, id(w.projectA1), 10)).body;
    const approval = await Approval.findOne({ resourceId: a._id });
    await as(w.pmA).post(`/api/approvals/${id(approval!)}/approve`);

    const tooMuch = await as(w.engineer1).post(`/api/material-requests/${a._id}/consume`, { quantity: 11 });
    expect(tooMuch.status).toBe(422);
  });

  it('cancelling a pending request gives the stock back', async () => {
    const a = (await request(w.engineer1, id(w.projectA1), 25)).body;
    const cancel = await as(w.engineer1).post(`/api/material-requests/${a._id}/cancel`);
    expect(cancel.status).toBe(200);
    expect(cancel.body.status).toBe('cancelled');
    expect((await Material.findById(w.cement._id))!.reserved).toBe(0);
    expect((await Approval.findOne({ resourceId: a._id }))!.status).toBe('cancelled');
  });
});
