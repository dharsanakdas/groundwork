import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { errorMessage } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';
import { Avatar, Badge, ErrorNote, Loading, Progress } from '../../components/ui';
import { date, moneyShort, refName } from '../../lib/format';
import { useProjectChannel } from '../../realtime/useProjectChannel';
import { ActivityFeed } from '../activity/ActivityFeed';
import { ProjectBudget } from '../budget/ProjectBudget';
import { AssignmentsPanel } from '../contractors/AssignmentsPanel';
import { DocumentsPanel } from '../documents/DocumentsPanel';
import { ProjectRequests } from '../inventory/ProjectRequests';
import { TaskBoard } from '../tasks/TaskBoard';
import { useProject } from './api';
import { PhasePlan } from './PhasePlan';
import { ProjectForm } from './ProjectForm';
import { Timeline } from './Timeline';

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'board', label: 'Board' },
  { id: 'timeline', label: 'Timeline' },
  { id: 'materials', label: 'Materials', staffOnly: true },
  { id: 'contractors', label: 'Contractors' },
  { id: 'budget', label: 'Budget', managersOnly: true },
  { id: 'documents', label: 'Documents' },
  { id: 'activity', label: 'Activity' },
];

export function ProjectDetailPage() {
  const { projectId } = useParams();
  const { user, is } = useAuth();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') ?? 'overview';
  const [editing, setEditing] = useState(false);
  const { data: project, isLoading, error } = useProject(projectId);
  const { viewers } = useProjectChannel(projectId);

  if (isLoading) return <Loading />;
  if (error || !project) return <ErrorNote message={errorMessage(error, 'Project not found')} />;

  const tabs = TABS.filter(
    (t) => !(t.staffOnly && is('contractor')) && !(t.managersOnly && !is('org_admin', 'project_manager', 'super_admin')),
  );
  const others = viewers.filter((v) => v.id !== user?.id);

  return (
    <>
      <div className="crumbs">
        <Link to="/projects">Projects</Link> / {project.code}
      </div>
      <div className="project-head">
        <div>
          <h1>
            {project.name} <Badge value={project.status} />
          </h1>
          <p className="muted">
            {[project.location?.address, project.location?.city].filter(Boolean).join(', ')} · Managed by {refName(project.managerId)}
          </p>
        </div>
        <div className="project-head__side">
          {others.length > 0 && (
            <div className="presence" title="Looking at this project right now">
              {others.slice(0, 4).map((v) => (
                <Avatar key={v.id} name={v.name} size="sm" />
              ))}
              <span className="muted small">{others.length === 1 ? `${others[0].name} is here` : `${others.length} others here`}</span>
            </div>
          )}
          {project.canManage && (
            <button className="btn btn--ghost" onClick={() => setEditing(true)}>
              Edit project
            </button>
          )}
        </div>
      </div>

      <div className="kpis">
        <div>
          <span className="kpis__label">Progress</span>
          <Progress value={project.progress} />
          <span className="small">
            {project.progress}% · {project.tasksDone}/{project.tasksTotal} tasks
          </span>
        </div>
        {!is('contractor') && (
          <div>
            <span className="kpis__label">Budget</span>
            <strong>{moneyShort(project.budget)}</strong>
            <span className={`small ${project.overBudget ? 'text-danger' : 'muted'}`}>
              {moneyShort(project.spent)} spent{project.overBudget && ' · over budget'}
            </span>
          </div>
        )}
        <div>
          <span className="kpis__label">Schedule</span>
          <strong>{date(project.expectedEndDate)}</strong>
          <span className="small muted">started {date(project.startDate)}</span>
        </div>
        <div>
          <span className="kpis__label">Overdue tasks</span>
          <strong className={project.overdueTasks ? 'text-danger' : undefined}>{project.overdueTasks}</strong>
        </div>
      </div>

      <nav className="tabs" role="tablist">
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            className={`tabs__tab${tab === t.id ? ' is-active' : ''}`}
            onClick={() => setParams({ tab: t.id }, { replace: true })}
          >
            {t.label}
          </button>
        ))}
      </nav>

      <div className="tab-panel">
        {tab === 'overview' && <PhasePlan project={project} />}
        {tab === 'board' && <TaskBoard project={project} />}
        {tab === 'timeline' && <Timeline project={project} />}
        {tab === 'materials' && <ProjectRequests projectId={project._id} />}
        {tab === 'contractors' && <AssignmentsPanel project={project} />}
        {tab === 'budget' && <ProjectBudget project={project} />}
        {tab === 'documents' && <DocumentsPanel projectId={project._id} canDelete={!!project.canManage} />}
        {tab === 'activity' && <ActivityFeed projectId={project._id} />}
      </div>

      {editing && <ProjectForm project={project} onClose={() => setEditing(false)} onSaved={() => setEditing(false)} />}
    </>
  );
}
