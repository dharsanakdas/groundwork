import { Milestone } from '../modules/projects/milestone.model';
import { Project } from '../modules/projects/project.model';
import { notify } from '../modules/notifications/notification.service';
import { Task } from '../modules/tasks/task.model';

const DAY = 24 * 60 * 60 * 1000;

/**
 * Every few minutes: tasks due in the next 24h (or already overdue) get one reminder to the
 * assignee. reminderSentAt is reset whenever the due date changes, so a rescheduled task
 * is reminded again. A real deployment would move this to a queue (BullMQ etc.) so only one
 * instance runs it; with a single API process an interval is enough.
 */
export async function sendDueReminders(now = new Date()) {
  const tasks = await Task.find({
    status: { $ne: 'done' },
    assigneeId: { $ne: null },
    dueDate: { $ne: null, $lte: new Date(now.getTime() + DAY) },
    reminderSentAt: null,
  })
    .select('orgId projectId title dueDate assigneeId')
    .limit(500)
    .lean();

  for (const task of tasks) {
    const overdue = task.dueDate! < now;
    await notify(String(task.orgId), [task.assigneeId], {
      type: 'deadline',
      title: overdue ? 'Task overdue' : 'Task due within 24 hours',
      body: task.title,
      link: `/projects/${task.projectId}?tab=board&task=${task._id}`,
    });
  }
  if (tasks.length) {
    await Task.updateMany({ _id: { $in: tasks.map((t) => t._id) } }, { $set: { reminderSentAt: now } });
  }

  // milestones slipping past their date: tell the project manager once
  const late = await Milestone.find({ status: { $in: ['open', 'rejected'] }, dueDate: { $lt: now }, lateNotifiedAt: null })
    .limit(200)
    .lean();
  for (const m of late) {
    const project = await Project.findById(m.projectId).select('managerId name').lean();
    if (project) {
      await notify(String(m.orgId), [project.managerId], {
        type: 'deadline',
        title: 'Milestone delayed',
        body: `${m.title} · ${project.name}`,
        link: `/projects/${m.projectId}`,
      });
    }
  }
  if (late.length) {
    await Milestone.updateMany({ _id: { $in: late.map((m) => m._id) } }, { $set: { lateNotifiedAt: now } });
  }

  return { tasks: tasks.length, milestones: late.length };
}

export function startDeadlineReminders(everyMs = 10 * 60 * 1000) {
  const run = () => sendDueReminders().catch((err) => console.error('[reminders]', err));
  const first = setTimeout(run, 15_000);
  const timer = setInterval(run, everyMs);
  return () => {
    clearTimeout(first);
    clearInterval(timer);
  };
}
