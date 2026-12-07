import { beforeEach, describe, expect, it } from 'vitest';
import { Task } from '../src/modules/tasks/task.model';
import { as, buildWorld, id, type World } from './helpers';

describe('task dependencies', () => {
  let w: World;
  const newTask = (title: string, extra: object = {}) =>
    as(w.pmA).post('/api/tasks', { projectId: id(w.projectA1), title, ...extra });

  beforeEach(async () => {
    w = await buildWorld();
  });

  it('blocks completing a task before its prerequisites', async () => {
    const excavation = (await newTask('Excavation')).body;
    const footing = (await newTask('Pour footing', { dependsOn: [excavation._id] })).body;

    const blocked = await as(w.engineer1).patch(`/api/tasks/${footing._id}`, { version: footing.version, status: 'done' });
    expect(blocked.status).toBe(422);
    expect(blocked.body.error.details.blockedBy[0].title).toBe('Excavation');

    // moving it around the board is fine, only "done" is gated
    const started = await as(w.engineer1).patch(`/api/tasks/${footing._id}`, { version: footing.version, status: 'in_progress' });
    expect(started.status).toBe(200);

    await as(w.engineer1).patch(`/api/tasks/${excavation._id}`, { version: excavation.version, status: 'done' });
    const done = await as(w.engineer1).patch(`/api/tasks/${footing._id}`, { version: started.body.version, status: 'done' });
    expect(done.status).toBe(200);
    expect(done.body.completedAt).toBeTruthy();
  });

  it('cannot create a task directly in done with open prerequisites', async () => {
    const first = (await newTask('Survey')).body;
    const res = await newTask('Levelling', { dependsOn: [first._id], status: 'done' });
    expect(res.status).toBe(422);
  });

  it('rejects circular dependencies', async () => {
    const a = (await newTask('Excavate')).body;
    const b = (await newTask('Footings', { dependsOn: [a._id] })).body;
    const c = (await newTask('Plinth beam', { dependsOn: [b._id] })).body;

    const loop = await as(w.pmA).patch(`/api/tasks/${a._id}`, { version: a.version, dependsOn: [c._id] });
    expect(loop.status).toBe(422);
    const self = await as(w.pmA).patch(`/api/tasks/${a._id}`, { version: a.version, dependsOn: [a._id] });
    expect(self.status).toBe(400);
  });

  it('rejects dependencies on tasks from another project', async () => {
    const other = await Task.create({ orgId: w.orgA._id, projectId: w.projectA2._id, title: 'Elsewhere' });
    const res = await newTask('Here', { dependsOn: [id(other)] });
    expect(res.status).toBe(400);
  });

  it('cannot reopen a prerequisite once a dependent is done', async () => {
    const a = (await newTask('Rebar')).body;
    const b = (await newTask('Concrete', { dependsOn: [a._id] })).body;
    const aDone = await as(w.pmA).patch(`/api/tasks/${a._id}`, { version: a.version, status: 'done' });
    await as(w.pmA).patch(`/api/tasks/${b._id}`, { version: b.version, status: 'done' });

    const reopen = await as(w.pmA).patch(`/api/tasks/${a._id}`, { version: aDone.body.version, status: 'todo' });
    expect(reopen.status).toBe(422);
  });

  it('a recurring task schedules its next occurrence when completed', async () => {
    const walk = (await newTask('Safety walk', { recurrence: 'weekly', dueDate: '2026-12-10' })).body;
    await as(w.pmA).patch(`/api/tasks/${walk._id}`, { version: walk.version, status: 'done' });

    const copies = await Task.find({ title: 'Safety walk' }).sort({ createdAt: 1 }).lean();
    expect(copies).toHaveLength(2);
    expect(copies[1].status).toBe('todo');
    expect(copies[1].dueDate!.toISOString().slice(0, 10)).toBe('2026-12-17');
  });
});
