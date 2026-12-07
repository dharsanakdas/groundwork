import { beforeEach, describe, expect, it } from 'vitest';
import { as, buildWorld, id, type World } from './helpers';

describe('concurrent task updates', () => {
  let w: World;
  beforeEach(async () => {
    w = await buildWorld();
  });

  it('two people saving the same version: one wins, the other gets 409 with the latest copy', async () => {
    const task = (await as(w.pmA).post('/api/tasks', { projectId: id(w.projectA1), title: 'Shuttering L1' })).body;

    const [a, b] = await Promise.all([
      as(w.pmA).patch(`/api/tasks/${task._id}`, { version: task.version, status: 'in_progress' }),
      as(w.engineer1).patch(`/api/tasks/${task._id}`, { version: task.version, priority: 'critical' }),
    ]);

    const statuses = [a.status, b.status].sort();
    expect(statuses).toEqual([200, 409]);

    const loser = a.status === 409 ? a : b;
    expect(loser.body.error.details.current.version).toBe(task.version + 1);
  });

  it('a stale version is refused even when nobody else is saving right now', async () => {
    const task = (await as(w.pmA).post('/api/tasks', { projectId: id(w.projectA1), title: 'Blockwork' })).body;
    await as(w.pmA).patch(`/api/tasks/${task._id}`, { version: task.version, title: 'Blockwork L1' });

    const stale = await as(w.engineer1).patch(`/api/tasks/${task._id}`, { version: task.version, title: 'Blockwork level one' });
    expect(stale.status).toBe(409);
    expect(stale.body.error.details.current.title).toBe('Blockwork L1');
  });

  it('comments do not bump the task version', async () => {
    const task = (await as(w.pmA).post('/api/tasks', { projectId: id(w.projectA1), title: 'Plaster' })).body;
    await as(w.engineer1).post(`/api/tasks/${task._id}/comments`, { body: 'Sand delivery is late' });
    const edit = await as(w.pmA).patch(`/api/tasks/${task._id}`, { version: task.version, priority: 'high' });
    expect(edit.status).toBe(200);
  });
});
