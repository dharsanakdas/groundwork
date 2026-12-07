import { Link, useSearchParams } from 'react-router-dom';
import { errorMessage } from '../../api/client';
import { Badge, ErrorNote, Loading, PageHeader, Progress, Stat } from '../../components/ui';
import { date, label, moneyShort, refName } from '../../lib/format';
import { useProjectOptions } from '../projects/api';
import { useDashboard } from './api';
import { BudgetChart } from './BudgetChart';
import { CategoryBreakdown, SpendTrendChart } from './SpendTrendChart';
import { TaskStatusChart } from './TaskStatusChart';

export function DashboardPage() {
  const [params, setParams] = useSearchParams();
  const projectId = params.get('project') ?? '';
  const { data, isLoading, error } = useDashboard(projectId);
  const { data: projects } = useProjectOptions();

  const filter = (
    <select
      value={projectId}
      onChange={(e) => setParams(e.target.value ? { project: e.target.value } : {}, { replace: true })}
      aria-label="Filter by project"
    >
      <option value="">All projects</option>
      {projects?.map((p) => (
        <option key={p._id} value={p._id}>
          {p.code} · {p.name}
        </option>
      ))}
    </select>
  );

  if (isLoading) return <Loading />;
  if (error || !data) return <ErrorNote message={errorMessage(error)} />;

  const t = data.totals;
  const utilization = t.estimatedBudget ? Math.round((t.actualExpenses / t.estimatedBudget) * 100) : 0;

  return (
    <>
      <PageHeader title="Dashboard" subtitle={projectId ? 'Figures for the selected project' : 'Across all projects you can see'} actions={filter} />

      <section className="stats">
        <Stat label="Projects" value={t.projects} note={`${t.activeSites} active sites`} />
        <Stat label="Contractors" value={t.contractors} note="active" />
        <Stat label="Open tasks" value={t.pendingTasks} note={`${t.overallProgress}% of all tasks done`} />
        <Stat label="Delayed milestones" value={t.delayedMilestones} tone={t.delayedMilestones ? 'danger' : undefined} />
        <Stat label="Material requests" value={t.materialRequests} note="awaiting approval" tone={t.materialRequests ? 'warn' : undefined} />
        <Stat label="Estimated budget" value={moneyShort(t.estimatedBudget)} />
        <Stat
          label="Actual spend"
          value={moneyShort(t.actualExpenses)}
          note={`${utilization}% of budget${t.overBudgetProjects ? ` · ${t.overBudgetProjects} over` : ''}`}
          tone={t.overBudgetProjects ? 'danger' : undefined}
        />
        <Stat label="Approvals waiting" value={t.pendingApprovals} />
      </section>

      <section className="grid grid--2-1">
        <div className="card">
          <div className="card__head">
            <h3>Budget vs spend</h3>
            <span className="muted">red = over budget</span>
          </div>
          <BudgetChart projects={data.projects} />
        </div>
        <div className="card">
          <div className="card__head">
            <h3>Task status</h3>
          </div>
          <TaskStatusChart data={data.taskStatus} progress={t.overallProgress} />
        </div>
      </section>

      <section className="grid grid--2-1">
        <div className="card">
          <div className="card__head">
            <h3>Spend, last 6 months</h3>
          </div>
          <SpendTrendChart data={data.expensesByMonth} />
          <CategoryBreakdown data={data.expensesByCategory} />
        </div>
        <div className="card">
          <div className="card__head">
            <h3>Milestones coming up</h3>
          </div>
          {data.upcomingMilestones.length === 0 && <p className="muted">No open milestones.</p>}
          <ul className="list">
            {data.upcomingMilestones.map((m) => (
              <li key={m._id} className="list__row">
                <div>
                  <div>{m.title}</div>
                  <small className="muted">{refName(m.projectId)}</small>
                </div>
                <div className="list__end">
                  <span className={m.delayed ? 'text-danger' : 'muted'}>{date(m.dueDate)}</span>
                  {m.delayed ? <Badge value="rejected" text="Delayed" /> : <Badge value={m.status} />}
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="card">
        <div className="card__head">
          <h3>Project health</h3>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Project</th>
                <th>Status</th>
                <th>Progress</th>
                <th className="num">Budget</th>
                <th className="num">Spent</th>
                <th>Utilization</th>
                <th className="num">Overdue tasks</th>
                <th>Due</th>
              </tr>
            </thead>
            <tbody>
              {data.projects.map((p) => (
                <tr key={p._id} className={p.overBudget ? 'is-over' : undefined}>
                  <td>
                    <Link to={`/projects/${p._id}`}>{p.name}</Link>
                    <div className="muted small">{p.code}</div>
                  </td>
                  <td>
                    <Badge value={p.status} text={label(p.status)} />
                  </td>
                  <td style={{ minWidth: 120 }}>
                    <Progress value={p.progress} /> <small className="muted">{p.progress}%</small>
                  </td>
                  <td className="num">{moneyShort(p.budget)}</td>
                  <td className="num">{moneyShort(p.spent)}</td>
                  <td style={{ minWidth: 140 }}>
                    <Progress value={p.utilization} tone={p.overBudget ? 'danger' : p.utilization > 85 ? 'warn' : undefined} />
                    <small className={p.overBudget ? 'text-danger' : 'muted'}>
                      {p.utilization}%{p.overBudget && ' · over budget'}
                    </small>
                  </td>
                  <td className="num">{p.overdueTasks || '—'}</td>
                  <td>{date(p.expectedEndDate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
