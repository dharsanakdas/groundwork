import { useQuery } from '@tanstack/react-query';
import { http } from '../../api/client';
import { Loading } from '../../components/ui';
import { shortDate } from '../../lib/format';
import type { Project, Task } from '../../types';

const DAY = 86_400_000;

/**
 * A light Gantt view: phases as bands, tasks as bars ending on their due date.
 * Tasks have no start date in the model, so a bar starts at the later of the phase start
 * and the end of its last prerequisite, which is how a site team reads a schedule anyway.
 */
export function Timeline({ project }: { project: Project }) {
  const { data, isLoading } = useQuery({
    queryKey: ['board', project._id],
    queryFn: async () => (await http.get<{ tasks: Task[] }>(`/tasks/board/${project._id}`)).data,
  });

  if (isLoading || !data) return <Loading />;

  const start = new Date(project.startDate).getTime();
  const end = Math.max(new Date(project.expectedEndDate).getTime(), ...data.tasks.map((t) => (t.dueDate ? new Date(t.dueDate).getTime() : 0)));
  const span = Math.max(DAY, end - start);
  const pct = (time: number) => `${((Math.min(Math.max(time, start), end) - start) / span) * 100}%`;
  const today = Date.now();

  const dueOf = new Map(data.tasks.map((t) => [t._id, t.dueDate ? new Date(t.dueDate).getTime() : null]));
  const months: number[] = [];
  for (let d = new Date(start); d.getTime() <= end; d.setMonth(d.getMonth() + 1, 1)) months.push(d.getTime());

  const phases = [...project.phases].sort((a, b) => a.order - b.order);
  const unphased = data.tasks.filter((t) => !t.phaseId);

  const renderTask = (task: Task, phaseStart: number) => {
    if (!task.dueDate) return null;
    const due = new Date(task.dueDate).getTime();
    const prereqEnd = Math.max(
      0,
      ...task.dependsOn.map((d) => dueOf.get(typeof d === 'string' ? d : d._id) ?? 0),
    );
    const from = Math.min(due - DAY, Math.max(phaseStart, prereqEnd || phaseStart));
    const late = task.status !== 'done' && due < today;
    return (
      <div className="gantt__row" key={task._id}>
        <div className="gantt__label" title={task.title}>
          {task.title}
        </div>
        <div className="gantt__track">
          <div
            className={`gantt__bar gantt__bar--${task.status}${late ? ' is-late' : ''}`}
            style={{ left: pct(from), width: `calc(${pct(due)} - ${pct(from)})` }}
            title={`${task.title} · due ${shortDate(task.dueDate)}`}
          />
        </div>
      </div>
    );
  };

  return (
    <div className="card gantt">
      <div className="gantt__scale">
        <div className="gantt__label" />
        <div className="gantt__track">
          {months.map((m) => (
            <span key={m} className="gantt__tick" style={{ left: pct(m) }}>
              {new Date(m).toLocaleDateString('en-IN', { month: 'short', year: '2-digit' })}
            </span>
          ))}
          {today > start && today < end && <span className="gantt__today" style={{ left: pct(today) }} title="Today" />}
        </div>
      </div>

      {phases.map((phase) => {
        const pStart = phase.startDate ? new Date(phase.startDate).getTime() : start;
        const pEnd = phase.endDate ? new Date(phase.endDate).getTime() : end;
        const tasks = data.tasks
          .filter((t) => t.phaseId === phase._id)
          .sort((a, b) => (a.dueDate ?? '').localeCompare(b.dueDate ?? ''));
        return (
          <div key={phase._id} className="gantt__group">
            <div className="gantt__row gantt__row--phase">
              <div className="gantt__label">{phase.name}</div>
              <div className="gantt__track">
                <div className={`gantt__phase gantt__phase--${phase.status}`} style={{ left: pct(pStart), width: `calc(${pct(pEnd)} - ${pct(pStart)})` }} />
              </div>
            </div>
            {tasks.map((t) => renderTask(t, pStart))}
          </div>
        );
      })}

      {unphased.length > 0 && (
        <div className="gantt__group">
          <div className="gantt__row gantt__row--phase">
            <div className="gantt__label">Other tasks</div>
            <div className="gantt__track" />
          </div>
          {unphased.map((t) => renderTask(t, start))}
        </div>
      )}

      <div className="gantt__legend muted small">
        <span className="gantt__key gantt__bar--todo" /> To do
        <span className="gantt__key gantt__bar--in_progress" /> In progress
        <span className="gantt__key gantt__bar--done" /> Done
        <span className="gantt__key is-late" /> Late
      </div>
    </div>
  );
}
