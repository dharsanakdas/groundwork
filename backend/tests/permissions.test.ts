import { beforeEach, describe, expect, it } from 'vitest';
import { Task } from '../src/modules/tasks/task.model';
import { anonymous, as, buildWorld, id, type World } from './helpers';

describe('role permissions', () => {
  let w: World;
  beforeEach(async () => {
    w = await buildWorld();
  });

  it('rejects requests without a token', async () => {
    const res = await anonymous().get('/api/projects');
    expect(res.status).toBe(401);
  });

  it('rejects a tampered token', async () => {
    const res = await anonymous().get('/api/projects').set('Authorization', 'Bearer abc.def.ghi');
    expect(res.status).toBe(401);
  });

  it('only admins and managers can create projects', async () => {
    const body = {
      name: 'New Site',
      budget: 1_000_000,
      startDate: '2026-02-01',
      expectedEndDate: '2026-12-01',
    };
    expect((await as(w.contractorUser).post('/api/projects', body)).status).toBe(403);
    expect((await as(w.engineer1).post('/api/projects', body)).status).toBe(403);
    expect((await as(w.pmA).post('/api/projects', body)).status).toBe(201);
  });

  it('only org admins manage users', async () => {
    const body = { name: 'New Engineer', email: 'new@alpha.example', password: 'longenough', role: 'site_engineer' };
    expect((await as(w.pmA).post('/api/users', body)).status).toBe(403);
    expect((await as(w.adminA).post('/api/users', body)).status).toBe(201);
  });

  it('site engineers cannot adjust stock or decide approvals', async () => {
    const adjust = await as(w.engineer1).post(`/api/materials/${id(w.cement)}/adjust`, { delta: 50, reason: 'delivery' });
    expect(adjust.status).toBe(403);
    const approve = await as(w.engineer1).post('/api/approvals/000000000000000000000000/approve');
    expect(approve.status).toBe(403);
  });

  it('contractors cannot browse other contractors but can read their own profile', async () => {
    expect((await as(w.contractorUser).get('/api/contractors')).status).toBe(403);
    const me = await as(w.contractorUser).get('/api/contractors/me');
    expect(me.status).toBe(200);
    expect(me.body.companyName).toBe('Sparkwire Electric');
  });

  it('contractors only see projects they are assigned to and only their own tasks', async () => {
    await Task.create([
      { orgId: w.orgA._id, projectId: w.projectA1._id, title: 'Theirs', assigneeId: w.contractorUser._id },
      { orgId: w.orgA._id, projectId: w.projectA1._id, title: 'Not theirs', assigneeId: w.engineer1._id },
    ]);

    const projects = await as(w.contractorUser).get('/api/projects');
    expect(projects.body.data.map((p: { name: string }) => p.name)).toEqual(['Alpha One']);

    const tasks = await as(w.contractorUser).get('/api/tasks');
    expect(tasks.body.data.map((t: { title: string }) => t.title)).toEqual(['Theirs']);

    expect((await as(w.contractorUser).get(`/api/projects/${id(w.projectA2)}`)).status).toBe(404);
  });

  it('contractors can move their task but not edit other fields', async () => {
    const task = await Task.create({
      orgId: w.orgA._id,
      projectId: w.projectA1._id,
      title: 'Pull cables',
      assigneeId: w.contractorUser._id,
    });
    const rename = await as(w.contractorUser).patch(`/api/tasks/${id(task)}`, { version: 1, title: 'Renamed' });
    expect(rename.status).toBe(403);
    const move = await as(w.contractorUser).patch(`/api/tasks/${id(task)}`, { version: 1, status: 'in_progress' });
    expect(move.status).toBe(200);
    expect(move.body.status).toBe('in_progress');
  });

  it('super admin must choose an organization for tenant data', async () => {
    expect((await as(w.superAdmin).get('/api/projects')).status).toBe(400);
    const scoped = await as(w.superAdmin, w.orgB._id).get('/api/projects');
    expect(scoped.status).toBe(200);
    expect(scoped.body.data.map((p: { name: string }) => p.name)).toEqual(['Bravo One']);
  });

  it('only super admin lists organizations', async () => {
    expect((await as(w.adminA).get('/api/organizations')).status).toBe(403);
    const res = await as(w.superAdmin).get('/api/organizations');
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(2);
  });
});
