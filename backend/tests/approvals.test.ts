import { beforeEach, describe, expect, it } from 'vitest';
import { Approval } from '../src/modules/approvals/approval.model';
import { Invoice } from '../src/modules/contractors/invoice.model';
import { Expense } from '../src/modules/expenses/expense.model';
import { MaterialRequest } from '../src/modules/inventory/material-request.model';
import { Milestone } from '../src/modules/projects/milestone.model';
import { Organization } from '../src/modules/organizations/organization.model';
import { as, buildWorld, id, type World } from './helpers';

describe('approval workflows', () => {
  let w: World;
  beforeEach(async () => {
    w = await buildWorld();
  });

  async function materialApproval(by = w.engineer1, quantity = 10) {
    const res = await as(by).post('/api/material-requests', {
      projectId: id(w.projectA1),
      materialId: id(w.cement),
      quantity,
    });
    expect(res.status).toBe(201);
    return (await Approval.findOne({ resourceId: res.body._id }))!;
  }

  async function invoiceApproval(amount = 100_000) {
    const res = await as(w.contractorUser).post('/api/invoices', {
      assignmentId: id(w.assignment),
      number: `INV-${amount}`,
      amount,
    });
    expect(res.status).toBe(201);
    return (await Approval.findOne({ resourceId: res.body._id }))!;
  }

  it('records every decision with reviewer, comment and time', async () => {
    const approval = await materialApproval();
    const res = await as(w.pmA).post(`/api/approvals/${id(approval)}/approve`, { comment: 'ok for pour 3' });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('approved');
    expect(res.body.history.map((h: { action: string }) => h.action)).toEqual(['submitted', 'approved']);
    expect(res.body.stages[0].comment).toBe('ok for pour 3');
    expect(res.body.stages[0].decidedAt).toBeTruthy();
    expect((await MaterialRequest.findById(approval.resourceId))!.status).toBe('approved');
  });

  it("a PM who isn't on the project can't approve it", async () => {
    const approval = await materialApproval();
    const res = await as(w.outsiderPmA).post(`/api/approvals/${id(approval)}/approve`);
    expect(res.status).toBe(404);
  });

  it("nobody approves their own request", async () => {
    const approval = await materialApproval(w.pmA);
    const res = await as(w.pmA).post(`/api/approvals/${id(approval)}/approve`);
    expect(res.status).toBe(403);
  });

  it('rejection needs a comment', async () => {
    const approval = await materialApproval();
    expect((await as(w.pmA).post(`/api/approvals/${id(approval)}/reject`)).status).toBe(400);
    expect((await as(w.pmA).post(`/api/approvals/${id(approval)}/reject`, { comment: 'Wrong grade' })).status).toBe(200);
  });

  it('invoices go PM -> org admin, and neither can skip or repeat a stage', async () => {
    const approval = await invoiceApproval();

    // admin trying to act on the PM stage
    expect((await as(w.adminA).post(`/api/approvals/${id(approval)}/approve`)).status).toBe(403);

    const first = await as(w.pmA).post(`/api/approvals/${id(approval)}/approve`);
    expect(first.status).toBe(200);
    expect(first.body.status).toBe('pending');
    expect(first.body.currentStage).toBe(1);
    expect((await Invoice.findById(approval.resourceId))!.status).toBe('pending');

    // the PM can't also sign the admin stage
    expect((await as(w.pmA).post(`/api/approvals/${id(approval)}/approve`)).status).toBe(403);

    const second = await as(w.adminA).post(`/api/approvals/${id(approval)}/approve`);
    expect(second.status).toBe(200);
    expect(second.body.status).toBe('approved');

    expect((await Invoice.findById(approval.resourceId))!.status).toBe('approved');
    const expense = await Expense.findOne({ sourceId: approval.resourceId }).lean();
    expect(expense!.category).toBe('contractor');
    expect(expense!.amount).toBe(100_000);
  });

  it('two reviewers clicking approve at the same moment: one decision is recorded', async () => {
    // put a second PM on the project so both are allowed to review
    w.projectA1.team.push(w.outsiderPmA._id);
    await w.projectA1.save();
    const approval = await materialApproval();

    const results = await Promise.all([
      as(w.pmA).post(`/api/approvals/${id(approval)}/approve`),
      as(w.outsiderPmA).post(`/api/approvals/${id(approval)}/approve`),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);

    const stored = await Approval.findById(approval._id).lean();
    expect(stored!.history.filter((h) => h.action === 'approved')).toHaveLength(1);
  });

  it('a decided approval cannot be decided again', async () => {
    const approval = await materialApproval();
    await as(w.pmA).post(`/api/approvals/${id(approval)}/reject`, { comment: 'Not needed' });
    const again = await as(w.pmA).post(`/api/approvals/${id(approval)}/approve`);
    expect(again.status).toBe(409);
  });

  it('contractors cannot invoice beyond the agreed cost', async () => {
    await invoiceApproval(400_000);
    const over = await as(w.contractorUser).post('/api/invoices', {
      assignmentId: id(w.assignment),
      number: 'INV-OVER',
      amount: 150_000,
    });
    expect(over.status).toBe(422);
    expect(over.body.error.details.remaining).toBe(100_000);
  });

  it('only approved invoices can be paid, and only by an org admin', async () => {
    const approval = await invoiceApproval();
    expect((await as(w.adminA).post(`/api/invoices/${approval.resourceId}/pay`)).status).toBe(422);
    await as(w.pmA).post(`/api/approvals/${id(approval)}/approve`);
    await as(w.adminA).post(`/api/approvals/${id(approval)}/approve`);
    expect((await as(w.pmA).post(`/api/invoices/${approval.resourceId}/pay`)).status).toBe(403);
    const paid = await as(w.adminA).post(`/api/invoices/${approval.resourceId}/pay`);
    expect(paid.status).toBe(200);
    expect(paid.body.status).toBe('paid');
  });

  it('milestones need their phase finished before they can be submitted', async () => {
    const phaseId = w.projectA1.phases[0]._id;
    const milestone = await Milestone.create({
      orgId: w.orgA._id,
      projectId: w.projectA1._id,
      phaseId,
      title: 'Foundation complete',
      dueDate: new Date('2026-12-31'),
    });
    const task = (await as(w.pmA).post('/api/tasks', { projectId: id(w.projectA1), title: 'Footings', phaseId: String(phaseId) })).body;

    expect((await as(w.engineer1).post(`/api/milestones/${id(milestone)}/submit`)).status).toBe(422);

    await as(w.pmA).patch(`/api/tasks/${task._id}`, { version: task.version, status: 'done' });
    expect((await as(w.engineer1).post(`/api/milestones/${id(milestone)}/submit`)).status).toBe(200);

    const approval = await Approval.findOne({ resourceId: milestone._id });
    await as(w.pmA).post(`/api/approvals/${id(approval!)}/approve`);
    expect((await Milestone.findById(milestone._id))!.status).toBe('approved');
  });

  it('org-level rules add an admin stage for expensive material requests', async () => {
    await Organization.updateOne(
      { _id: w.orgA._id },
      { $set: { 'approvalRules.material_request': [{ role: 'project_manager' }, { role: 'org_admin', minAmount: 10_000 }] } },
    );
    const cheap = await materialApproval(w.engineer1, 5); // 5 x 400 = 2,000
    const pricey = await materialApproval(w.engineer1, 50); // 50 x 400 = 20,000
    expect(cheap.stages.map((s) => s.role)).toEqual(['project_manager']);
    expect(pricey.stages.map((s) => s.role)).toEqual(['project_manager', 'org_admin']);
  });
});
