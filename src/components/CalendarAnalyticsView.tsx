import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowUpRight,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Clock,
  Plus,
  Send,
  Trash2,
  Zap,
} from 'lucide-react';
import type {
  BrandWorkspace,
  ContentProject,
  PersonaActivityLog,
  PostAnalyticsRecord,
  ProjectStatus,
  SocialPlatform,
  SocialPlatformStatus,
  SocialPublishLog,
  TargetPersona,
} from '../types/studio.ts';
import {
  DEFAULT_CONTENT_PILLARS,
  DEFAULT_TARGET_PERSONAS,
} from '../lib/brandConstants.ts';
import { authFetch } from '../lib/firebase.ts';

const WORKFLOW_STATES: ProjectStatus[] = [
  'suggested',
  'draft',
  'approved',
  'scheduled',
  'published',
];

const SOCIAL_PLATFORMS: SocialPlatform[] = ['Instagram', 'LinkedIn', 'X', 'Facebook'];
const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

function formatHour(hour: number): string {
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12}:00 ${hour >= 12 ? 'PM' : 'AM'}`;
}

interface CalendarViewProps {
  workspace: BrandWorkspace;
  projects: ContentProject[];
  onRefreshProjects: () => void;
  onOpenProject: (project: ContentProject) => void;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}

export const CalendarView: React.FC<CalendarViewProps> = ({
  workspace,
  projects,
  onRefreshProjects,
  onOpenProject,
  onNotify,
}) => {
  const personas =
    workspace.targetPersonas && workspace.targetPersonas.length > 0
      ? workspace.targetPersonas
      : DEFAULT_TARGET_PERSONAS;

  const [viewMonth, setViewMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [statusFilter, setStatusFilter] = useState<'all' | ProjectStatus>('all');
  const [targetPlatform, setTargetPlatform] = useState<SocialPlatform>('LinkedIn');
  const [autoScheduling, setAutoScheduling] = useState(false);
  const [dispatchingDue, setDispatchingDue] = useState(false);
  const [busyProjectId, setBusyProjectId] = useState<string | null>(null);

  const [activityLogs, setActivityLogs] = useState<PersonaActivityLog[]>([]);
  const [publishLogs, setPublishLogs] = useState<SocialPublishLog[]>([]);
  const [platformStatuses, setPlatformStatuses] = useState<SocialPlatformStatus[]>([]);
  const [personaFilter, setPersonaFilter] = useState<TargetPersona>(personas[0] || 'Core Audience');

  // Inline form for adding/updating persona peak activity logs
  const [newLogPlatform, setNewLogPlatform] = useState<SocialPlatform>('Instagram');
  const [newLogDay, setNewLogDay] = useState<number>(2);
  const [newLogHour, setNewLogHour] = useState<number>(18);
  const [newLogScore, setNewLogScore] = useState<number>(92);
  const [savingLog, setSavingLog] = useState(false);

  const loadSchedulingMeta = async () => {
    try {
      const [statusRes, actRes, pubRes] = await Promise.all([
        authFetch('/api/social/status'),
        authFetch('/api/social/activity-logs'),
        authFetch('/api/social/publish-logs'),
      ]);
      const [statusData, actData, pubData] = await Promise.all([
        statusRes.json(),
        actRes.json(),
        pubRes.json(),
      ]);
      if (statusRes.ok) setPlatformStatuses(statusData.platforms || []);
      if (actRes.ok) setActivityLogs(actData.logs || []);
      if (pubRes.ok) setPublishLogs(pubData.logs || []);
    } catch {
      // handled silently on initial load
    }
  };

  useEffect(() => {
    setPersonaFilter(personas[0] || 'Core Audience');
    loadSchedulingMeta();
  }, [workspace.id, personas[0]]);

  const monthLabel = viewMonth.toLocaleString(undefined, {
    month: 'long',
    year: 'numeric',
  });

  const calendarDays = useMemo(() => {
    const year = viewMonth.getFullYear();
    const month = viewMonth.getMonth();
    const firstDayOfWeek = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: Array<{ date: Date | null; dayNum: number | null }> = [];
    for (let i = 0; i < firstDayOfWeek; i++) {
      cells.push({ date: null, dayNum: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({ date: new Date(year, month, d), dayNum: d });
    }
    return cells;
  }, [viewMonth]);

  const approvedCount = useMemo(
    () => projects.filter((p) => p.status === 'approved').length,
    [projects],
  );

  const dueCount = useMemo(
    () =>
      projects.filter(
        (p) =>
          p.status === 'scheduled' &&
          p.scheduledFor &&
          new Date(p.scheduledFor).getTime() <= Date.now(),
      ).length,
    [projects],
  );

  const handleStatusChange = async (projectId: string, nextStatus: ProjectStatus) => {
    try {
      const res = await authFetch(`/api/projects/${projectId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      if (!res.ok) throw new Error('Status update failed.');
      onRefreshProjects();
      onNotify(`Moved project to ${nextStatus}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Status update failed.', 'error');
    }
  };

  const handleDateChange = async (projectId: string, isoDate: string) => {
    try {
      const res = await authFetch(`/api/projects/${projectId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          scheduledFor: isoDate ? new Date(`${isoDate}T11:00:00`).toISOString() : null,
          status: isoDate ? 'scheduled' : 'draft',
        }),
      });
      if (!res.ok) throw new Error('Schedule update failed.');
      onRefreshProjects();
      onNotify('Calendar slot updated.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not reschedule.', 'error');
    }
  };

  const handleAutoScheduleAllApproved = async () => {
    setAutoScheduling(true);
    try {
      const res = await authFetch('/api/calendar/auto-schedule', {
        method: 'POST',
        body: JSON.stringify({ platform: targetPlatform }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Auto-schedule failed.');
      onRefreshProjects();
      await loadSchedulingMeta();
      onNotify(
        `Auto-scheduled ${data.scheduledCount} approved project(s) into optimal ${targetPlatform} persona windows.`,
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Auto-schedule failed.', 'error');
    } finally {
      setAutoScheduling(false);
    }
  };

  const handleAutoSlotProject = async (projectId: string) => {
    setBusyProjectId(projectId);
    try {
      const res = await authFetch('/api/calendar/auto-schedule', {
        method: 'POST',
        body: JSON.stringify({ projectId, platform: targetPlatform }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Auto-slot failed.');
      const slot = data.scheduled?.[0];
      onRefreshProjects();
      onNotify(
        slot
          ? `Assigned optimal slot: ${slot.dayLabel} at ${slot.timeLabel} (${slot.activityScore}/100 activity).`
          : 'Optimal slot assigned.',
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Auto-slot failed.', 'error');
    } finally {
      setBusyProjectId(null);
    }
  };

  const handlePushNow = async (projectId: string) => {
    setBusyProjectId(projectId);
    try {
      const res = await authFetch('/api/social/push', {
        method: 'POST',
        body: JSON.stringify({ projectId, platforms: [targetPlatform] }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Social push failed.');
      onRefreshProjects();
      await loadSchedulingMeta();
      const outcome = data.outcomes?.[0];
      onNotify(
        outcome?.message || `Push attempt logged for ${targetPlatform}.`,
        outcome?.status === 'failed' ? 'error' : 'info',
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Social push failed.', 'error');
    } finally {
      setBusyProjectId(null);
    }
  };

  const handleRunDueDispatch = async () => {
    setDispatchingDue(true);
    try {
      const res = await authFetch('/api/calendar/run-auto-dispatch', {
        method: 'POST',
        body: JSON.stringify({ platform: targetPlatform }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Dispatch failed.');
      onRefreshProjects();
      await loadSchedulingMeta();
      if (data.dueCount === 0) {
        onNotify('No scheduled posts are currently due for immediate dispatch.');
      } else {
        const firstMsg = data.results?.[0]?.message || '';
        onNotify(`Processed ${data.dueCount} due post(s). ${firstMsg}`);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Auto-dispatch failed.', 'error');
    } finally {
      setDispatchingDue(false);
    }
  };

  const handleSaveActivityLog = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingLog(true);
    try {
      const res = await authFetch('/api/social/activity-logs', {
        method: 'POST',
        body: JSON.stringify({
          targetPersona: personaFilter,
          platform: newLogPlatform,
          dayOfWeek: newLogDay,
          hourOfDay: newLogHour,
          activityScore: newLogScore,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save activity window.');
      await loadSchedulingMeta();
      onNotify(`Saved ${personaFilter} activity window for ${newLogPlatform}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Save failed.', 'error');
    } finally {
      setSavingLog(false);
    }
  };

  const handleDelete = async (projectId: string) => {
    try {
      const res = await authFetch(`/api/projects/${projectId}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Delete failed.');
      onRefreshProjects();
      onNotify('Project deleted.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Delete failed.', 'error');
    }
  };

  const filteredProjects =
    statusFilter === 'all'
      ? projects
      : projects.filter((p) => p.status === statusFilter);

  const visiblePersonaLogs = useMemo(
    () => activityLogs.filter((l) => l.targetPersona === personaFilter),
    [activityLogs, personaFilter],
  );

  return (
    <div className="max-w-[1320px] mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6 sm:space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 pb-6 border-b border-slate-200">
        <div className="min-w-0">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0B132B]">
            Social Media Calendar &amp; Auto-Scheduler
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Automatically assign optimal posting slots from target persona activity logs and push approved posts directly to social APIs.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              setViewMonth(new Date(viewMonth.getFullYear(), viewMonth.getMonth() - 1, 1))
            }
            className="min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 flex items-center justify-center p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 cursor-pointer"
            aria-label="Previous month"
          >
            <ChevronLeft className="w-4 h-4 text-slate-700" />
          </button>
          <div className="font-display text-sm font-bold text-[#0B132B] min-w-[132px] sm:min-w-[140px] text-center">
            {monthLabel}
          </div>
          <button
            type="button"
            onClick={() =>
              setViewMonth(new Date(viewMonth.getFullYear(), viewMonth.getMonth() + 1, 1))
            }
            className="min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 flex items-center justify-center p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 cursor-pointer"
            aria-label="Next month"
          >
            <ChevronRight className="w-4 h-4 text-slate-700" />
          </button>
        </div>
      </div>

      {/* Auto-Scheduler Control Bar */}
      <section className="p-5 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 font-display text-sm font-bold text-[#0B132B]">
            <Zap className="w-4 h-4 text-[#2563EB]" />
            Persona-Driven Auto-Scheduler &amp; API Dispatch
          </div>
          <p className="text-xs text-slate-600">
            Select a target channel to auto-slot <span className="font-mono font-semibold tabular-nums">{approvedCount}</span> approved draft(s) into collision-free peak windows, or push due scheduled posts directly to the API.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <select
            value={targetPlatform}
            onChange={(e) => setTargetPlatform(e.target.value as SocialPlatform)}
            className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg text-[#0B132B]"
          >
            {SOCIAL_PLATFORMS.map((p) => (
              <option key={p} value={p}>
                Channel: {p}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleAutoScheduleAllApproved}
            disabled={autoScheduling || approvedCount === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Zap className="w-3.5 h-3.5" />
            {autoScheduling
              ? 'Auto-Scheduling...'
              : `Auto-Schedule Approved (${approvedCount})`}
          </button>

          <button
            type="button"
            onClick={handleRunDueDispatch}
            disabled={dispatchingDue}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0B132B] hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Send className="w-3.5 h-3.5" />
            {dispatchingDue ? 'Dispatching...' : `Dispatch Due (${dueCount})`}
          </button>
        </div>
      </section>

      {/* Mobile horizontal scroll hint (<md only) */}
      <div className="md:hidden text-[11px] text-slate-500 -mb-3">
        Swipe horizontally across the calendar grid to inspect all 7 days.
      </div>

      {/* Monthly Visual Calendar (horizontally scrollable on narrow mobile screens) */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
        <div className="min-w-[640px]">
          <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
            {DAY_LABELS.map((d) => (
              <div key={d} className="py-2.5 px-3">
                {d}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 divide-x divide-y divide-slate-100">
          {calendarDays.map((cell, idx) => {
            const dayProjects = cell.date
              ? projects.filter((p) => {
                  if (!p.scheduledFor) return false;
                  const pd = new Date(p.scheduledFor);
                  return (
                    pd.getFullYear() === cell.date!.getFullYear() &&
                    pd.getMonth() === cell.date!.getMonth() &&
                    pd.getDate() === cell.date!.getDate()
                  );
                })
              : [];

            return (
              <div
                key={idx}
                className={`min-h-[108px] p-2.5 space-y-1.5 ${
                  cell.date ? 'bg-white' : 'bg-slate-50/60'
                }`}
              >
                {cell.dayNum !== null && (
                  <div className="font-mono text-xs tabular-nums text-slate-500">
                    {cell.dayNum}
                  </div>
                )}
                {dayProjects.map((p) => {
                  const timeStr = p.scheduledFor
                    ? formatHour(new Date(p.scheduledFor).getHours())
                    : '';
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => onOpenProject(p)}
                      className={`w-full text-left px-2 py-1.5 rounded-md text-[11px] font-medium truncate transition-colors cursor-pointer ${
                        p.status === 'published'
                          ? 'bg-[#0B132B] text-white'
                          : 'bg-[#2563EB]/10 text-[#1D4ED8] hover:bg-[#2563EB]/15'
                      }`}
                      title={`${p.title} (${p.status}${timeStr ? ` · ${timeStr}` : ''})`}
                    >
                      {timeStr && <span className="font-mono mr-1">{timeStr}</span>}
                      {p.title}
                    </button>
                  );
                })}
              </div>
            );
          })}
          </div>
        </div>
      </div>

      {/* Workflow Pipeline Table */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-lg font-bold text-[#0B132B]">
            Production Pipeline
          </h2>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
            {(['all', ...WORKFLOW_STATES] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 text-xs font-medium capitalize rounded-md cursor-pointer whitespace-nowrap ${
                  statusFilter === st
                    ? 'bg-white text-[#0B132B] shadow-xs'
                    : 'text-slate-600 hover:text-[#0B132B]'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th className="py-3 px-4">Title</th>
                <th className="py-3 px-4">Pillar · Persona</th>
                <th className="py-3 px-4">Workflow State</th>
                <th className="py-3 px-4">Scheduled Slot</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredProjects.map((proj) => (
                <tr key={proj.id} className="hover:bg-slate-50/70">
                  <td className="py-3 px-4 font-medium text-[#0B132B] max-w-xs truncate">
                    {proj.title}
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                    {proj.contentPillar} · {proj.targetPersona}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <select
                      value={proj.status}
                      onChange={(e) =>
                        handleStatusChange(proj.id, e.target.value as ProjectStatus)
                      }
                      className="px-2.5 py-1 text-xs font-medium capitalize bg-slate-50 border border-slate-200 rounded-md text-[#0B132B]"
                    >
                      {WORKFLOW_STATES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <div className="flex items-center gap-2">
                      <input
                        type="date"
                        value={
                          proj.scheduledFor
                            ? new Date(proj.scheduledFor).toISOString().slice(0, 10)
                            : ''
                        }
                        onChange={(e) => handleDateChange(proj.id, e.target.value)}
                        className="px-2 py-1 text-xs font-mono bg-white border border-slate-200 rounded-md text-slate-700"
                      />
                      {proj.scheduledFor && (
                        <span className="font-mono text-[11px] tabular-nums text-slate-500">
                          {formatHour(new Date(proj.scheduledFor).getHours())}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-3">
                      <button
                        type="button"
                        disabled={busyProjectId === proj.id}
                        onClick={() => handleAutoSlotProject(proj.id)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-[#2563EB] disabled:opacity-40 cursor-pointer"
                        title={`Assign peak ${proj.targetPersona} window on ${targetPlatform}`}
                      >
                        <Clock className="w-3.5 h-3.5" />
                        Auto-Slot
                      </button>
                      <button
                        type="button"
                        disabled={busyProjectId === proj.id}
                        onClick={() => handlePushNow(proj.id)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] hover:text-[#1D4ED8] disabled:opacity-40 cursor-pointer"
                        title={`Push directly to ${targetPlatform} API`}
                      >
                        <Send className="w-3 h-3" />
                        Push {targetPlatform}
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenProject(proj)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-[#0B132B] cursor-pointer"
                      >
                        Studio
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(proj.id)}
                        className="text-slate-400 hover:text-red-600 cursor-pointer"
                        aria-label="Delete project"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Persona Activity Logs & Social Media API Dispatch History */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Persona Activity Windows */}
        <div className="lg:col-span-6 p-6 rounded-xl border border-slate-200 bg-white space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-bold text-[#0B132B]">
                Target Persona Activity Logs
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Auto-Scheduler picks highest-scoring open slots from these logs
              </p>
            </div>
            <select
              value={personaFilter}
              onChange={(e) => setPersonaFilter(e.target.value as TargetPersona)}
              className="px-2.5 py-1.5 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg text-[#0B132B]"
            >
              {personas.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>

          <div className="divide-y divide-slate-100">
            {visiblePersonaLogs.map((log) => (
              <div
                key={log.id}
                className="py-2.5 flex items-center justify-between gap-4 text-xs"
              >
                <div className="flex items-center gap-2 text-slate-700">
                  <span className="font-medium text-[#0B132B]">{log.platform}</span>
                  <span className="text-slate-300">·</span>
                  <span>
                    {DAY_LABELS[log.dayOfWeek]} {formatHour(log.hourOfDay)}
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <div className="w-24 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full bg-[#2563EB] rounded-full"
                      style={{ width: `${log.activityScore}%` }}
                    />
                  </div>
                  <span className="font-mono tabular-nums font-semibold text-[#0B132B] w-10 text-right">
                    {log.activityScore}/100
                  </span>
                </div>
              </div>
            ))}
          </div>

          <form
            onSubmit={handleSaveActivityLog}
            className="pt-3 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-5 gap-2"
          >
            <select
              value={newLogPlatform}
              onChange={(e) => setNewLogPlatform(e.target.value as SocialPlatform)}
              className="px-2 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md"
            >
              {SOCIAL_PLATFORMS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
            <select
              value={newLogDay}
              onChange={(e) => setNewLogDay(Number(e.target.value))}
              className="px-2 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md"
            >
              {DAY_LABELS.map((d, i) => (
                <option key={d} value={i}>
                  {d}
                </option>
              ))}
            </select>
            <input
              type="number"
              min={0}
              max={23}
              value={newLogHour}
              onChange={(e) => setNewLogHour(Number(e.target.value))}
              title="Hour (0-23)"
              className="px-2 py-1.5 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-md"
            />
            <input
              type="number"
              min={1}
              max={100}
              value={newLogScore}
              onChange={(e) => setNewLogScore(Number(e.target.value))}
              title="Activity Score (1-100)"
              className="px-2 py-1.5 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded-md"
            />
            <button
              type="submit"
              disabled={savingLog}
              className="px-3 py-1.5 text-xs font-semibold text-white bg-[#0B132B] hover:bg-slate-800 rounded-md cursor-pointer"
            >
              {savingLog ? 'Saving' : 'Log Peak'}
            </button>
          </form>
        </div>

        {/* Social Media API Readiness & Dispatch Log */}
        <div className="lg:col-span-6 p-6 rounded-xl border border-slate-200 bg-white space-y-5">
          <div>
            <h2 className="font-display text-base font-bold text-[#0B132B]">
              Direct Social API Connections &amp; Dispatch Log
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Configure platform tokens in Settings &gt; Secrets to enable live one-click publishing.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            {platformStatuses.map((st) => (
              <div
                key={st.platform}
                className="p-3 rounded-lg border border-slate-200 bg-slate-50/60 space-y-1"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#0B132B]">{st.platform}</span>
                  <span
                    className={`font-medium ${
                      st.configured ? 'text-emerald-700' : 'text-slate-500'
                    }`}
                  >
                    {st.configured ? 'Connected' : 'Secret Required'}
                  </span>
                </div>
                <div className="font-mono text-[10px] text-slate-500 truncate">
                  {st.requiredEnvVars.join(' · ')}
                </div>
              </div>
            ))}
          </div>

          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-500">Recent API Dispatches</div>
            {publishLogs.length === 0 ? (
              <div className="p-4 rounded-lg bg-slate-50 text-xs text-slate-500">
                No social API dispatches yet. Use &ldquo;Push&rdquo; on any approved post or &ldquo;Dispatch Due&rdquo; above.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 max-h-56 overflow-y-auto">
                {publishLogs.slice(0, 8).map((log) => (
                  <div key={log.id} className="py-2.5 space-y-0.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-[#0B132B] truncate">
                        {log.projectTitle || `${workspace.name} Post`}
                      </span>
                      <span
                        className={`font-mono text-[11px] shrink-0 ${
                          log.status === 'published'
                            ? 'text-emerald-700 font-semibold'
                            : log.status === 'failed'
                              ? 'text-red-700'
                              : 'text-amber-700'
                        }`}
                      >
                        {log.platform} · {log.status.replace('_', ' ')}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 leading-snug">{log.message}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

interface AnalyticsViewProps {
  workspace: BrandWorkspace;
  projects: ContentProject[];
  analytics: PostAnalyticsRecord[];
  onRefreshAnalytics: () => void;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({
  workspace,
  projects,
  analytics,
  onRefreshAnalytics,
  onNotify,
}) => {
  const pillars =
    workspace.contentPillars && workspace.contentPillars.length > 0
      ? workspace.contentPillars
      : DEFAULT_CONTENT_PILLARS;

  const [projectId, setProjectId] = useState(projects[0]?.id ?? '');
  const [platform, setPlatform] = useState<'Instagram' | 'LinkedIn' | 'X' | 'Facebook'>('Instagram');
  const [views, setViews] = useState('');
  const [saves, setSaves] = useState('');
  const [shares, setShares] = useState('');
  const [linkClicks, setLinkClicks] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setProjectId(projects[0]?.id ?? '');
  }, [workspace.id, projects[0]?.id]);

  const totals = useMemo(() => {
    return analytics.reduce(
      (acc, r) => ({
        views: acc.views + r.views,
        saves: acc.saves + r.saves,
        shares: acc.shares + r.shares,
        clicks: acc.clicks + r.linkClicks,
      }),
      { views: 0, saves: 0, shares: 0, clicks: 0 },
    );
  }, [analytics]);

  const saveRate =
    totals.views > 0 ? ((totals.saves / totals.views) * 100).toFixed(2) : '0.00';

  const pillarPerformance = pillars.map((pillar) => {
    const rows = analytics.filter((a) => a.contentPillar === pillar);
    return {
      pillar,
      views: rows.reduce((s, r) => s + r.views, 0),
      saves: rows.reduce((s, r) => s + r.saves, 0),
      clicks: rows.reduce((s, r) => s + r.linkClicks, 0),
    };
  });

  const handleLogPerformance = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetId = projectId || projects[0]?.id;
    if (!targetId) {
      onNotify('Create a project first before logging performance.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const res = await authFetch('/api/analytics', {
        method: 'POST',
        body: JSON.stringify({
          projectId: targetId,
          platform,
          views: Number(views) || 0,
          saves: Number(saves) || 0,
          shares: Number(shares) || 0,
          linkClicks: Number(linkClicks) || 0,
          notes: notes.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to log metrics.');
      setViews('');
      setSaves('');
      setShares('');
      setLinkClicks('');
      setNotes('');
      onRefreshAnalytics();
      onNotify('Performance metrics saved and fed into AI Strategist loop.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to log metrics.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-[1320px] mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6 sm:space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 pb-6 border-b border-slate-200">
        <div className="min-w-0">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0B132B]">
            Performance &amp; Learning Loop · {workspace.name}
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Log post outcomes across Instagram, LinkedIn, X, and Facebook so Social Studio sharpens {workspace.name}&apos;s next recommendations and predictions.
          </p>
        </div>
        <div className="inline-flex items-center gap-2 text-xs text-slate-500">
          <BarChart3 className="w-4 h-4 text-[#2563EB]" />
          Synced with AI Strategist
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {[
          { label: 'Total Views', value: totals.views.toLocaleString() },
          { label: 'Total Saves', value: totals.saves.toLocaleString() },
          { label: 'Shares & Link Clicks', value: `${totals.shares.toLocaleString()} / ${totals.clicks.toLocaleString()}` },
          { label: 'Avg Save Rate', value: `${saveRate}%` },
        ].map((kpi, idx) => (
          <motion.div
            key={kpi.label}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            whileHover={{ y: -2 }}
            transition={{
              type: 'spring',
              stiffness: 380,
              damping: 28,
              delay: idx * 0.04,
            }}
            className="p-4 sm:p-5 rounded-xl border border-slate-200 bg-white hover:border-slate-300 hover:shadow-xs transition-colors space-y-1"
          >
            <div className="text-[11px] sm:text-xs text-slate-500">{kpi.label}</div>
            <div className="font-mono text-lg sm:text-2xl font-semibold tabular-nums text-[#0B132B] truncate">
              {kpi.value}
            </div>
          </motion.div>
        ))}
      </div>

      {/* Log Form + Pillar Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <form
          onSubmit={handleLogPerformance}
          className="lg:col-span-6 p-6 rounded-xl border border-slate-200 bg-slate-50/70 space-y-4"
        >
          <div className="font-display text-base font-bold text-[#0B132B]">
            Log Post Performance
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <select
              value={projectId || projects[0]?.id || ''}
              onChange={(e) => setProjectId(e.target.value)}
              className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#2563EB]"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>

            <select
              value={platform}
              onChange={(e) =>
                setPlatform(e.target.value as 'Instagram' | 'LinkedIn' | 'X' | 'Facebook')
              }
              className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#2563EB]"
            >
              <option value="Instagram">Instagram</option>
              <option value="LinkedIn">LinkedIn</option>
              <option value="X">X (Twitter)</option>
              <option value="Facebook">Facebook</option>
            </select>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <input
              type="number"
              min={0}
              placeholder="Views"
              value={views}
              onChange={(e) => setViews(e.target.value)}
              className="px-3 py-2 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-lg"
            />
            <input
              type="number"
              min={0}
              placeholder="Saves"
              value={saves}
              onChange={(e) => setSaves(e.target.value)}
              className="px-3 py-2 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-lg"
            />
            <input
              type="number"
              min={0}
              placeholder="Shares"
              value={shares}
              onChange={(e) => setShares(e.target.value)}
              className="px-3 py-2 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-lg"
            />
            <input
              type="number"
              min={0}
              placeholder="Clicks"
              value={linkClicks}
              onChange={(e) => setLinkClicks(e.target.value)}
              className="px-3 py-2 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-lg"
            />
          </div>

          <input
            type="text"
            placeholder="Takeaway note (e.g., Punchier opening hook drove 2x saves)"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
          />

          <button
            type="submit"
            disabled={submitting || projects.length === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 rounded-lg cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            {submitting ? 'Logging...' : 'Record Performance'}
          </button>
        </form>

        <div className="lg:col-span-6 p-6 rounded-xl border border-slate-200 bg-white space-y-4">
          <div className="font-display text-base font-bold text-[#0B132B]">
            Performance by Content Pillar
          </div>
          <div className="space-y-3">
            {pillarPerformance.map((row) => (
              <div
                key={row.pillar}
                className="flex items-center justify-between py-2 border-b border-slate-100 last:border-b-0 text-xs"
              >
                <span className="font-medium text-[#0B132B]">{row.pillar}</span>
                <div className="flex items-center gap-5 font-mono tabular-nums text-slate-600">
                  <span>{row.views.toLocaleString()} views</span>
                  <span className="text-[#2563EB] font-semibold">
                    {row.saves.toLocaleString()} saves
                  </span>
                  <span>{row.clicks.toLocaleString()} clicks</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Logged Performance Table */}
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
              <th className="py-3 px-4">Project</th>
              <th className="py-3 px-4">Platform</th>
              <th className="py-3 px-4 text-right">Views</th>
              <th className="py-3 px-4 text-right">Saves</th>
              <th className="py-3 px-4 text-right">Shares</th>
              <th className="py-3 px-4 text-right">Clicks</th>
              <th className="py-3 px-4">Notes</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-xs">
            {analytics.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-8 text-center text-slate-500">
                  No metrics recorded yet. Log your first published post above.
                </td>
              </tr>
            ) : (
              analytics.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50/70">
                  <td className="py-3 px-4 font-medium text-[#0B132B] max-w-xs truncate">
                    {r.projectTitle || `${workspace.name} Post`}
                  </td>
                  <td className="py-3 px-4 text-slate-600">{r.platform}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-[#0B132B]">
                    {r.views.toLocaleString()}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-[#2563EB] font-semibold">
                    {r.saves.toLocaleString()}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600">
                    {r.shares.toLocaleString()}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600">
                    {r.linkClicks.toLocaleString()}
                  </td>
                  <td className="py-3 px-4 text-slate-500 max-w-xs truncate">
                    {r.notes || '—'}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
