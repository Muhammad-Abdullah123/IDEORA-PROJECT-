import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  CheckSquare,
  Flag,
  FolderKanban,
  KeyRound,
  LayoutDashboard,
  Plus,
} from 'lucide-react';
import { apiRequest, formatShortDate, statusLabel } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import type {
  MilestoneRecord,
  ProjectStatus,
  ProjectSummary,
  Role,
  TaskPriority,
  TaskRecord,
  TaskStatus,
} from '../../shared/types';
import { DashboardShell, type NavItem } from './DashboardShell';
import { AccountSecurityPanel } from './AccountSecurityPanel';

interface AssignableUser {
  id: string;
  fullName: string;
  role: Role;
}

export function LeadDashboard() {
  const { sseVersion, showToast } = useAuth();
  const [tab, setTab] = useState('projects');
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [tasks, setTasks] = useState<TaskRecord[]>([]);
  const [milestones, setMilestones] = useState<MilestoneRecord[]>([]);
  const [assignableUsers, setAssignableUsers] = useState<AssignableUser[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');

  // Task form
  const [taskTitle, setTaskTitle] = useState('');
  const [taskOwnerId, setTaskOwnerId] = useState('');
  const [taskPriority, setTaskPriority] = useState<TaskPriority>('MEDIUM');
  const [taskDeadline, setTaskDeadline] = useState(
    new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10)
  );

  // Milestone form
  const [msTitle, setMsTitle] = useState('');
  const [msDate, setMsDate] = useState(
    new Date(Date.now() + 21 * 86_400_000).toISOString().slice(0, 10)
  );

  // Delivery update
  const [deliveryUpdate, setDeliveryUpdate] = useState('');

  const loadData = useCallback(async () => {
    const res = await apiRequest<{
      projects: ProjectSummary[];
      tasks: TaskRecord[];
      milestones: MilestoneRecord[];
      assignableUsers: AssignableUser[];
    }>('/api/lead/projects');

    if (res.ok) {
      const prjs = res.data.projects || [];
      setProjects(prjs);
      setTasks(res.data.tasks || []);
      setMilestones(res.data.milestones || []);
      setAssignableUsers(res.data.assignableUsers || []);
      if (!selectedProjectId && prjs.length > 0) {
        setSelectedProjectId(prjs[0].id);
        setDeliveryUpdate(prjs[0].deliveryUpdate || '');
      }
      if (!taskOwnerId && (res.data.assignableUsers || []).length > 0) {
        setTaskOwnerId(res.data.assignableUsers[0].id);
      }
    }
  }, [selectedProjectId, taskOwnerId]);

  useEffect(() => {
    loadData();
  }, [loadData, sseVersion]);

  const activeProject = projects.find((p) => p.id === selectedProjectId) || projects[0];
  const projectTasks = tasks.filter((t) => t.projectId === activeProject?.id);
  const projectMilestones = milestones.filter((m) => m.projectId === activeProject?.id);

  const createTask = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeProject) return;
    const res = await apiRequest(`/api/projects/${activeProject.id}/tasks`, {
      method: 'POST',
      body: { title: taskTitle, ownerId: taskOwnerId, priority: taskPriority, deadline: taskDeadline },
    });
    if (res.ok) {
      setTaskTitle('');
      showToast('Task Added', 'Engineering task created under project.', 'success');
      loadData();
    } else {
      showToast('Error', res.data.message || 'Could not add task.', 'error');
    }
  };

  const updateTaskStatus = async (taskId: string, status: TaskStatus) => {
    const res = await apiRequest(`/api/tasks/${taskId}`, {
      method: 'PATCH',
      body: { status },
    });
    if (res.ok) loadData();
  };

  const createMilestone = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeProject) return;
    const res = await apiRequest(`/api/projects/${activeProject.id}/milestones`, {
      method: 'POST',
      body: { title: msTitle, targetDate: msDate },
    });
    if (res.ok) {
      setMsTitle('');
      showToast('Milestone Added', 'Target milestone recorded.', 'success');
      loadData();
    }
  };

  const toggleMilestone = async (m: MilestoneRecord) => {
    const res = await apiRequest(`/api/milestones/${m.id}`, {
      method: 'PATCH',
      body: { completed: !m.completed },
    });
    if (res.ok) loadData();
  };

  const saveDeliveryUpdate = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeProject) return;
    const res = await apiRequest(`/api/projects/${activeProject.id}`, {
      method: 'PATCH',
      body: { deliveryUpdate },
    });
    if (res.ok) {
      showToast('Update Published', 'Project delivery update saved.', 'success');
      loadData();
    }
  };

  const updateProjectStatus = async (status: ProjectStatus) => {
    if (!activeProject) return;
    const res = await apiRequest(`/api/projects/${activeProject.id}`, {
      method: 'PATCH',
      body: { status },
    });
    if (res.ok) {
      showToast('Status Updated', `Project moved to ${statusLabel(status)}.`, 'info');
      loadData();
    }
  };

  const navItems: NavItem[] = [
    { id: 'overview', label: 'Overview', Icon: LayoutDashboard },
    { id: 'projects', label: 'Assigned Projects', Icon: FolderKanban, badge: projects.length },
    { id: 'tasks', label: 'Tasks', Icon: CheckSquare, badge: tasks.filter((t) => t.status !== 'DONE').length },
    { id: 'milestones', label: 'Milestones', Icon: Flag },
    { id: 'security', label: 'Security & MFA', Icon: KeyRound },
  ];

  return (
    <DashboardShell
      navItems={navItems}
      activeTab={tab}
      onSelectTab={setTab}
      pageTitle="Project Lead Execution"
      pageSubtitle="Coordinate assigned teams, tasks, milestones, and launch readiness"
    >
      {projects.length > 0 && (tab === 'projects' || tab === 'tasks' || tab === 'milestones') && (
        <div className="mb-6 flex flex-wrap items-center gap-2">
          {projects.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                setSelectedProjectId(p.id);
                setDeliveryUpdate(p.deliveryUpdate || '');
              }}
              className={`rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors ${
                activeProject?.id === p.id
                  ? 'border-[#39D5D6] bg-[#39D5D6]/15 text-[#F5F7FA]'
                  : 'border-[#293548] bg-[#111722] text-[#A5B0C0]'
              }`}
            >
              {p.title} · {p.completionPercent}%
            </button>
          ))}
        </div>
      )}

      {tab === 'overview' && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { label: 'Assigned Projects', value: projects.length },
            { label: 'Open Tasks', value: tasks.filter((t) => t.status !== 'DONE').length },
            { label: 'Completed Tasks', value: tasks.filter((t) => t.status === 'DONE').length },
            { label: 'Completed Milestones', value: milestones.filter((m) => m.completed).length },
          ].map((k) => (
            <div key={k.label} className="rounded-xl border border-[#293548] bg-[#111722] p-5">
              <p className="text-xs text-[#A5B0C0]">{k.label}</p>
              <p className="mt-2 font-mono text-3xl font-semibold text-[#39D5D6] tabular-nums">
                {k.value}
              </p>
            </div>
          ))}
        </div>
      )}

      {tab === 'projects' && activeProject && (
        <div className="space-y-6">
          <div className="rounded-xl border border-[#293548] bg-[#111722] p-6">
            <div className="flex flex-col justify-between gap-4 md:flex-row md:items-start">
              <div className="max-w-2xl">
                <p className="text-xs text-[#39D5D6]">
                  {activeProject.category} · Target {formatShortDate(activeProject.targetDate)}
                </p>
                <h2 className="mt-1 font-display text-2xl font-bold text-[#F5F7FA]">
                  {activeProject.title}
                </h2>
                <p className="mt-2 text-sm text-[#A5B0C0]">{activeProject.description}</p>
              </div>
              <select
                value={activeProject.status}
                aria-label="Project status"
                onChange={(e) => updateProjectStatus(e.target.value as ProjectStatus)}
                className="rounded-lg border border-[#293548] bg-[#0D1320] px-3 py-2 text-xs font-medium text-[#F5F7FA]"
              >
                <option value="PLANNING">Planning</option>
                <option value="IN_PROGRESS">In Progress</option>
                <option value="REVIEW">Review</option>
                <option value="COMPLETED">Completed</option>
                <option value="LAUNCHED">Launched</option>
              </select>
            </div>

            <div className="mt-5">
              <div className="flex justify-between text-xs text-[#A5B0C0]">
                <span>Overall Delivery Progress</span>
                <span className="font-mono text-[#39D5D6] tabular-nums">
                  {activeProject.completionPercent}%
                </span>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#192333]">
                <div
                  className="h-full bg-[#39D5D6] transition-all"
                  style={{ width: `${activeProject.completionPercent}%` }}
                />
              </div>
            </div>

            <form onSubmit={saveDeliveryUpdate} className="mt-6 space-y-2 border-t border-[#293548] pt-5">
              <label htmlFor="del-upd" className="text-xs font-medium text-[#F5F7FA]">
                Delivery Status Update
              </label>
              <textarea
                id="del-upd"
                rows={2}
                value={deliveryUpdate}
                onChange={(e) => setDeliveryUpdate(e.target.value)}
                className="w-full rounded-lg border border-[#293548] bg-[#0D1320] px-3 py-2 text-sm text-[#F5F7FA]"
              />
              <button
                type="submit"
                className="rounded-lg bg-[#39D5D6] px-4 py-2 text-xs font-semibold text-[#090B10]"
              >
                Publish Update
              </button>
            </form>
          </div>
        </div>
      )}

      {tab === 'tasks' && activeProject && (
        <div className="space-y-6">
          <form
            onSubmit={createTask}
            className="grid gap-3 rounded-xl border border-[#293548] bg-[#111722] p-5 md:grid-cols-5"
          >
            <input
              required
              value={taskTitle}
              onChange={(e) => setTaskTitle(e.target.value)}
              placeholder="New task title…"
              className="rounded-lg border border-[#293548] bg-[#0D1320] px-3 py-2 text-sm text-[#F5F7FA] md:col-span-2"
            />
            <select
              value={taskOwnerId}
              onChange={(e) => setTaskOwnerId(e.target.value)}
              className="rounded-lg border border-[#293548] bg-[#0D1320] px-3 py-2 text-sm text-[#F5F7FA]"
            >
              {assignableUsers.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.fullName}
                </option>
              ))}
            </select>
            <select
              value={taskPriority}
              onChange={(e) => setTaskPriority(e.target.value as TaskPriority)}
              className="rounded-lg border border-[#293548] bg-[#0D1320] px-3 py-2 text-sm text-[#F5F7FA]"
            >
              <option value="LOW">Low</option>
              <option value="MEDIUM">Medium</option>
              <option value="HIGH">High</option>
              <option value="CRITICAL">Critical</option>
            </select>
            <div className="flex gap-2">
              <input
                type="date"
                value={taskDeadline}
                onChange={(e) => setTaskDeadline(e.target.value)}
                className="min-w-0 flex-1 rounded-lg border border-[#293548] bg-[#0D1320] px-2 py-2 font-mono text-xs text-[#F5F7FA]"
              />
              <button
                type="submit"
                aria-label="Add task"
                className="rounded-lg bg-[#39D5D6] px-3 text-[#090B10]"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
          </form>

          <div className="overflow-x-auto rounded-xl border border-[#293548] bg-[#111722]">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead className="border-b border-[#293548] bg-[#0D1320] text-[#A5B0C0]">
                <tr>
                  <th className="px-6 py-3">Task</th>
                  <th className="px-4 py-3">Owner</th>
                  <th className="px-4 py-3">Priority</th>
                  <th className="px-4 py-3">Due</th>
                  <th className="px-6 py-3 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#293548]">
                {projectTasks.map((t) => (
                  <tr key={t.id}>
                    <td className="px-6 py-3 font-medium text-[#F5F7FA]">{t.title}</td>
                    <td className="px-4 py-3 text-[#A5B0C0]">{t.ownerName}</td>
                    <td className="px-4 py-3 font-mono text-[#A5B0C0]">{t.priority}</td>
                    <td className="px-4 py-3 font-mono text-[#A5B0C0] tabular-nums">
                      {formatShortDate(t.deadline)}
                    </td>
                    <td className="px-6 py-3 text-right">
                      <select
                        value={t.status}
                        aria-label={`Status for ${t.title}`}
                        onChange={(e) => updateTaskStatus(t.id, e.target.value as TaskStatus)}
                        className="rounded border border-[#293548] bg-[#0D1320] px-2 py-1 text-xs text-[#F5F7FA]"
                      >
                        <option value="TODO">To Do</option>
                        <option value="IN_PROGRESS">In Progress</option>
                        <option value="BLOCKED">Blocked</option>
                        <option value="DONE">Done</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'milestones' && activeProject && (
        <div className="space-y-5">
          <form onSubmit={createMilestone} className="flex flex-wrap gap-3 rounded-xl border border-[#293548] bg-[#111722] p-5">
            <input
              required
              value={msTitle}
              onChange={(e) => setMsTitle(e.target.value)}
              placeholder="Milestone title…"
              className="min-w-[220px] flex-1 rounded-lg border border-[#293548] bg-[#0D1320] px-3 py-2 text-sm text-[#F5F7FA]"
            />
            <input
              type="date"
              required
              value={msDate}
              onChange={(e) => setMsDate(e.target.value)}
              className="rounded-lg border border-[#293548] bg-[#0D1320] px-3 py-2 font-mono text-sm text-[#F5F7FA]"
            />
            <button
              type="submit"
              className="rounded-lg bg-[#39D5D6] px-4 py-2 text-xs font-semibold text-[#090B10]"
            >
              Add Milestone
            </button>
          </form>

          <div className="divide-y divide-[#293548] rounded-xl border border-[#293548] bg-[#111722]">
            {projectMilestones.map((m) => (
              <label key={m.id} className="flex cursor-pointer items-center justify-between gap-4 px-6 py-4">
                <span className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    checked={m.completed}
                    onChange={() => toggleMilestone(m)}
                    className="h-4 w-4 accent-[#39D5D6]"
                  />
                  <span className={m.completed ? 'text-sm text-[#7C8AA0] line-through' : 'text-sm font-medium text-[#F5F7FA]'}>
                    {m.title}
                  </span>
                </span>
                <span className="font-mono text-xs text-[#A5B0C0] tabular-nums">
                  {formatShortDate(m.targetDate)}
                </span>
              </label>
            ))}
          </div>
        </div>
      )}

      {tab === 'security' && <AccountSecurityPanel />}
    </DashboardShell>
  );
}
