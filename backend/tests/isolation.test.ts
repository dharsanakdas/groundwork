import { beforeEach, describe, expect, it } from 'vitest';
import { Approval } from '../src/modules/approvals/approval.model';
import { Material } from '../src/modules/inventory/material.model';
import { Task } from '../src/modules/tasks/task.model';
import { as, buildWorld, id, type World } from './helpers';

describe('organization isolation', () => {
  let w: World;
  beforeEach(async () => {
    w = await buildWorld();
  });

  it("an admin never sees another organization's projects", async () => {
    const list = await as(w.adminB).get('/api/projects');
    expect(list.body.data.map((p: { name: string }) => p.name)).toEqual(['Bravo One']);
    expect(list.body.total).toBe(1);

    // 404, not 403: ids from other tenants should look like they don't exist
    expect((await as(w.adminB).get(`/api/projects/${id(w.projectA1)}`)).status).toBe(404);
    expect((await as(w.adminB).patch(`/api/projects/${id(w.projectA1)}`, { name: 'Hijacked' })).status).toBe(404);
  });

  it("can't create tasks in or read tasks of another org's project", async () => {
    const create = await as(w.pmB).post('/api/tasks', { projectId: id(w.projectA1), title: 'Sneaky task' });
    expect(create.status).toBe(404);

    const task = await Task.create({ orgId: w.orgA._id, projectId: w.projectA1._id, title: 'Private' });
    expect((await as(w.adminB).get(`/api/tasks/${id(task)}`)).status).toBe(404);
    expect((await as(w.adminB).patch(`/api/tasks/${id(task)}`, { version: 1, title: 'Hijacked' })).status).toBe(404);
    expect((await as(w.adminB).get(`/api/tasks?projectId=${id(w.projectA1)}`)).status).toBe(404);
  });

  it("inventory is per organization", async () => {
    const list = await as(w.adminB).get('/api/materials');
    expect(list.body.data).toHaveLength(0);

    const adjust = await as(w.adminB).post(`/api/materials/${id(w.cement)}/adjust`, { delta: -50, reason: 'theft' });
    expect(adjust.status).toBe(404);
    expect((await Material.findById(w.cement._id))!.quantity).toBe(100);
  });

  it("can't decide another org's approvals", async () => {
    const created = await as(w.engineer1).post('/api/material-requests', {
      projectId: id(w.projectA1),
      materialId: id(w.cement),
      quantity: 5,
    });
    expect(created.status).toBe(201);
    const approval = await Approval.findOne({ resourceId: created.body._id });

    expect((await as(w.adminB).get(`/api/approvals/${id(approval!)}`)).status).toBe(404);
    expect((await as(w.pmB).post(`/api/approvals/${id(approval!)}/approve`)).status).toBe(404);
  });

  it('within an org, engineers only reach the projects they are on', async () => {
    expect((await as(w.engineer1).get(`/api/projects/${id(w.projectA1)}`)).status).toBe(200);
    expect((await as(w.engineer1).get(`/api/projects/${id(w.projectA2)}`)).status).toBe(404);

    const request = await as(w.engineer1).post('/api/material-requests', {
      projectId: id(w.projectA2),
      materialId: id(w.cement),
      quantity: 5,
    });
    expect(request.status).toBe(404);
  });

  it('super admin header cannot point at a made-up organization', async () => {
    const res = await as(w.superAdmin, '0123456789abcdef01234567').get('/api/projects');
    expect(res.status).toBe(404);
  });
});
