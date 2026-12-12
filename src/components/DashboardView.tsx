import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowUpRight,
  RefreshCw,
  Repeat2,
  Settings2,
  SlidersHorizontal,
  Wand2,
} from 'lucide-react';
import type {
  BrandWorkspace,
  ContentProject,
  HookRemixResult,
  PostAnalyticsRecord,
  ProjectFormat,
  StrategySuggestion,
  TargetPersona,
} from '../types/studio.ts';
import {
  DEFAULT_CONTENT_PILLARS,
  DEFAULT_TARGET_PERSONAS,
} from '../lib/brandConstants.ts';
import { authFetch } from '../lib/firebase.ts';
import { OperationTimerBar, useOperationTimer } from './OperationTimerBar.tsx';
import {
  SPRING_CARD,
  SPRING_GENTLE,
  SPRING_SNAPPY,
  SUBTLE_CARD_HOVER,
  SUBTLE_CARD_TAP,
  WORKSPACE_CARD_HOVER,
  WORKSPACE_CARD_TAP,
} from '../lib/motionPresets.ts';

interface DashboardViewProps {
  workspace: BrandWorkspace;
  projects: ContentProject[];
  analytics: PostAnalyticsRecord[];
  suggestions: StrategySuggestion[];
  loadingSuggestions: boolean;
  onRefreshSuggestions: () => void;
  onLaunchSuggestion: (suggestion: StrategySuggestion) => void;
  onOpenProject: (project: ContentProject) => void;
  onOpenWorkspaceSettings: () => void;
  onLaunchRemixPrompt: (prompt: string, format: ProjectFormat, persona: TargetPersona) => void;
}

const FORMAT_LABELS: Record<ProjectFormat, string> = {
  reel: 'Reel 9:16',
  carousel: 'Carousel 4:5',
  single_post: 'Single Post 1:1',
  omnichannel_pack: 'Omnichannel Pack',
};

export const DashboardView: React.FC<DashboardViewProps> = ({
  workspace,
  projects,
  analytics,
  suggestions,
  loadingSuggestions,
  onRefreshSuggestions,
  onLaunchSuggestion,
  onOpenProject,
  onOpenWorkspaceSettings,
  onLaunchRemixPrompt,
}) => {
  const pillars =
    workspace.contentPillars && workspace.contentPillars.length > 0
      ? workspace.contentPillars
      : DEFAULT_CONTENT_PILLARS;
  const personas =
    workspace.targetPersonas && workspace.targetPersonas.length > 0
      ? workspace.targetPersonas
      : DEFAULT_TARGET_PERSONAS;

  const [trendInput, setTrendInput] = useState('');
  const [remixFormat, setRemixFormat] = useState<ProjectFormat>('reel');
  const [remixPersona, setRemixPersona] = useState<TargetPersona>(personas[0] || 'Core Audience');
  const [remixLoading, setRemixLoading] = useState(false);
  const [remixError, setRemixError] = useState<string | null>(null);
  const [remixResult, setRemixResult] = useState<HookRemixResult | null>(null);
  const remixTimer = useOperationTimer();

  useEffect(() => {
    setRemixPersona(personas[0] || 'Core Audience');
    setRemixResult(null);
    setRemixError(null);
  }, [workspace.id, personas[0]]);

  const totalViews = analytics.reduce((sum, a) => sum + a.views, 0);
  const totalSaves = analytics.reduce((sum, a) => sum + a.saves, 0);
  const totalClicks = analytics.reduce((sum, a) => sum + a.linkClicks, 0);

  const pillarCounts = pillars.map((pillar) => ({
    pillar,
    count: projects.filter((p) => p.contentPillar === pillar).length,
  }));

  const personaCounts = personas.map((persona) => ({
    persona,
    count: projects.filter((p) => p.targetPersona === persona).length,
  }));

  const handleRemix = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!trendInput.trim()) return;
    setRemixLoading(true);
    setRemixError(null);
    remixTimer.start('remix_hooks', `Remixing Hooks for ${workspace.name}`, {
      stage: `Tailoring ${FORMAT_LABELS[remixFormat]} hooks for ${remixPersona}...`,
    });
    try {
      const res = await authFetch('/api/strategy/remix-hook', {
        method: 'POST',
        body: JSON.stringify({
          trendInput: trendInput.trim(),
          targetFormat: remixFormat,
          targetPersona: remixPersona,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not remix hook.');
      setRemixResult(data.remix);
      remixTimer.finish('Hooks remixed & ready');
    } catch (err) {
      remixTimer.clear();
      setRemixError(err instanceof Error ? err.message : 'Hook remix failed');
    } finally {
      setRemixLoading(false);
    }
  };

  return (
    <div className="max-w-[1320px] mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-8 sm:space-y-10">
      {/* Strategist Header + Summary Metrics */}
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-6 sm:pb-8 border-b border-slate-200">
        <div className="space-y-2 max-w-2xl">
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#2563EB]">
            <span>Proactive AI Marketing Strategist</span>
            <span className="text-slate-300">·</span>
            <span className="text-slate-600">{workspace.industry || 'Custom Brand'}</span>
            {workspace.narratorName && (
              <>
                <span className="text-slate-300">·</span>
                <span className="text-slate-600">Host: {workspace.narratorName}</span>
              </>
            )}
          </div>
          <h1 className="font-display text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight text-[#0B132B]">
            What should {workspace.name} publish next?
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            Recommendations are balanced across {workspace.name}&apos;s {pillars.length} content pillars, {personas.length} target personas, and logged analytics.{' '}
            <button
              type="button"
              onClick={onOpenWorkspaceSettings}
              className="inline-flex items-center gap-1 font-semibold text-[#2563EB] hover:text-[#1D4ED8] cursor-pointer"
            >
              <Settings2 className="w-3.5 h-3.5" />
              Edit brand context &amp; personas
            </button>
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-6 shrink-0">
          <div className="min-w-0">
            <div className="text-[11px] sm:text-xs text-slate-500">Productions</div>
            <div className="font-mono text-lg sm:text-2xl font-semibold tabular-nums text-[#0B132B] mt-0.5">
              {projects.length}
            </div>
          </div>
          <div className="min-w-0">
            <div className="text-[11px] sm:text-xs text-slate-500">Logged Views</div>
            <div className="font-mono text-lg sm:text-2xl font-semibold tabular-nums text-[#0B132B] mt-0.5">
              {totalViews.toLocaleString()}
            </div>
          </div>
          <div className="col-span-2 sm:col-span-1 min-w-0">
            <div className="text-[11px] sm:text-xs text-slate-500">Saves / Clicks</div>
            <div className="font-mono text-lg sm:text-2xl font-semibold tabular-nums text-[#2563EB] mt-0.5">
              {totalSaves.toLocaleString()} / {totalClicks.toLocaleString()}
            </div>
          </div>
        </div>
      </section>

      {/* 4 Daily Non-Repetitive Recommendations */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-bold text-[#0B132B]">
              Daily Content Queue
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              4 gap-filling ideas calibrated to {workspace.name}&apos;s voice, guardrails, and audience
            </p>
          </div>
          <button
            type="button"
            onClick={onRefreshSuggestions}
            disabled={loadingSuggestions}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingSuggestions ? 'animate-spin' : ''}`} />
            Refresh Ideas
          </button>
        </div>

        {loadingSuggestions && suggestions.length === 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-52 rounded-xl border border-slate-200 bg-slate-50 animate-pulse p-5"
              />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {suggestions.map((item, idx) => (
              <motion.div
                key={item.id || idx}
                layout
                initial={{ opacity: 0, y: 14, scale: 0.985 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                whileHover={WORKSPACE_CARD_HOVER}
                whileTap={WORKSPACE_CARD_TAP}
                transition={{
                  ...SPRING_CARD,
                  delay: Math.min(idx * 0.055, 0.22),
                }}
                className="flex flex-col justify-between p-5 rounded-xl border border-slate-200 bg-white hover:border-[#2563EB]/40 transition-colors will-change-transform"
              >
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-medium text-[#2563EB]">
                      {FORMAT_LABELS[item.format] || item.format}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{item.contentPillar}</span>
                    <span aria-hidden="true">·</span>
                    <span>{item.targetPersona}</span>
                  </div>

                  <h3 className="font-display text-lg font-bold text-[#0B132B] leading-snug">
                    {item.title}
                  </h3>

                  <p className="text-sm text-[#0B132B] font-medium">
                    &ldquo;{item.hook}&rdquo;
                  </p>

                  <p className="text-xs text-slate-600 leading-relaxed">
                    {item.rationale}
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 mt-4 border-t border-slate-100">
                  <div className="text-xs text-slate-500 truncate min-w-0">
                    {item.recommendedAssetTags.length > 0
                      ? `Vault match: ${item.recommendedAssetTags.join(', ')}`
                      : 'Ready for custom visuals or typographic frames'}
                  </div>
                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.96 }}
                    transition={SPRING_SNAPPY}
                    onClick={() => onLaunchSuggestion(item)}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Wand2 className="w-3.5 h-3.5" />
                    1-Click Generate
                  </motion.button>
                </div>
              </motion.div>
            ))}
          </div>
        )}
      </section>

      {/* Split Section: Hook & Trend Remixer + Pillar & Persona Coverage */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Hook & Trend Remixer */}
        <div className="lg:col-span-7 p-6 rounded-xl border border-slate-200 bg-slate-50/70 space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="font-display text-lg font-bold text-[#0B132B]">
                Hook &amp; Trend Remixer
              </h2>
              <p className="text-xs text-slate-600 mt-1">
                Paste any viral Reel structure or trending hook to translate it into {workspace.name}&apos;s authentic voice.
              </p>
            </div>
            {(workspace.narratorAvatarUrl || workspace.logoUrl) && (
              <img
                src={workspace.narratorAvatarUrl || workspace.logoUrl || ''}
                alt={workspace.name}
                referrerPolicy="no-referrer"
                className="w-12 h-12 rounded-lg object-contain bg-white border border-slate-200 p-1 shrink-0"
              />
            )}
          </div>

          <form onSubmit={handleRemix} className="space-y-3">
            <textarea
              value={trendInput}
              onChange={(e) => setTrendInput(e.target.value)}
              rows={3}
              placeholder='Example: "POV: Everyone thinks [common myth], here is what actually happens in 15 seconds..."'
              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#0B132B] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
            />

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={remixFormat}
                  onChange={(e) => setRemixFormat(e.target.value as ProjectFormat)}
                  className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg text-slate-700 focus:outline-none focus:border-[#2563EB]"
                >
                  <option value="reel">Reel 9:16</option>
                  <option value="carousel">Carousel 4:5</option>
                  <option value="single_post">Single Post 1:1</option>
                  <option value="omnichannel_pack">Omnichannel Pack</option>
                </select>
                <select
                  value={remixPersona}
                  onChange={(e) => setRemixPersona(e.target.value as TargetPersona)}
                  className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg text-slate-700 focus:outline-none focus:border-[#2563EB]"
                >
                  {personas.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="submit"
                disabled={remixLoading || !trendInput.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0B132B] hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <Repeat2 className={`w-3.5 h-3.5 ${remixLoading ? 'animate-spin' : ''}`} />
                {remixLoading ? 'Remixing...' : `Remix for ${workspace.name}`}
              </button>
            </div>
          </form>

          {(remixTimer.activeOp || remixTimer.lastCompleted) && (
            <OperationTimerBar
              operation={remixTimer.activeOp}
              completed={remixTimer.lastCompleted}
              compact
              tone="blue"
            />
          )}

          {remixError && (
            <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {remixError}
            </div>
          )}

          <AnimatePresence>
            {remixResult && (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ type: 'spring', stiffness: 360, damping: 28 }}
                className="pt-4 border-t border-slate-200 space-y-4"
              >
                <div className="space-y-1">
                  <div className="text-xs font-semibold text-[#2563EB]">
                    {workspace.name} Angle
                  </div>
                  <p className="text-sm text-[#0B132B]">{remixResult.brandAngle}</p>
                </div>

                <div className="space-y-2.5">
                  {remixResult.hookOptions.map((opt, idx) => (
                    <motion.div
                      key={idx}
                      initial={{ opacity: 0, y: 10, scale: 0.99 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      whileHover={SUBTLE_CARD_HOVER}
                      whileTap={SUBTLE_CARD_TAP}
                      transition={{
                        ...SPRING_CARD,
                        delay: idx * 0.05,
                      }}
                      className="p-3 rounded-lg bg-white border border-slate-200 hover:border-slate-300 flex items-start justify-between gap-3 transition-colors"
                    >
                      <div className="space-y-1">
                        <div className="text-xs text-slate-500">
                          Option 0{idx + 1} · {opt.pillar}
                          {opt.characterPose && opt.characterPose !== 'none'
                            ? ` · ${opt.characterPose}`
                            : ''}
                        </div>
                        <div className="text-sm font-semibold text-[#0B132B]">{opt.hook}</div>
                        <div className="text-xs text-slate-600">{opt.openingVisual}</div>
                      </div>
                    </motion.div>
                  ))}
                </div>

                <motion.button
                  type="button"
                  whileTap={{ scale: 0.97 }}
                  onClick={() =>
                    onLaunchRemixPrompt(remixResult.readyPrompt, remixFormat, remixPersona)
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg transition-colors cursor-pointer"
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  Send Remixed Brief to Studio
                </motion.button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Coverage Matrix */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: 'spring', stiffness: 340, damping: 28, delay: 0.08 }}
          className="lg:col-span-5 p-6 rounded-xl border border-slate-200 bg-white space-y-6"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-[#0B132B]">
              Pillar &amp; Persona Balance
            </h2>
            <SlidersHorizontal className="w-4 h-4 text-slate-400" />
          </div>

          <div className="space-y-3">
            <div className="text-xs font-semibold text-slate-500">Content Pillars</div>
            {pillarCounts.map(({ pillar, count }) => {
              const pct = Math.min(100, Math.round((count / Math.max(1, projects.length)) * 100));
              return (
                <div key={pillar} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-700 font-medium">{pillar}</span>
                    <span className="font-mono tabular-nums text-slate-500">{count}</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${Math.max(count > 0 ? 12 : 0, pct)}%` }}
                      transition={SPRING_GENTLE}
                      className="h-full rounded-full"
                      style={{
                        backgroundColor: workspace.primaryColor || '#2563EB',
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="pt-4 border-t border-slate-100 space-y-3">
            <div className="text-xs font-semibold text-slate-500">Target Personas</div>
            <div className="grid grid-cols-2 gap-x-6 gap-y-2.5">
              {personaCounts.map(({ persona, count }) => (
                <div
                  key={persona}
                  className="flex items-center justify-between text-xs py-1 border-b border-slate-100"
                >
                  <span className="text-slate-700 truncate pr-2">{persona}</span>
                  <span className="font-mono tabular-nums font-semibold text-[#0B132B]">
                    {count}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </motion.div>
      </section>

      {/* Recent Productions Table */}
      <section className="space-y-4">
        <h2 className="font-display text-lg font-bold text-[#0B132B]">
          Recent Productions for {workspace.name}
        </h2>
        {projects.length === 0 ? (
          <div className="p-8 text-center rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-500">
            No productions in {workspace.name} yet. Click any recommendation above to generate your first Reel, Carousel, or Post.
          </div>
        ) : (
          <>
            {/* Mobile Stacked Cards (<sm) */}
            <div className="sm:hidden space-y-2.5">
              {projects.slice(0, 6).map((proj) => (
                <div
                  key={proj.id}
                  className="p-3.5 rounded-xl border border-slate-200 bg-white space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-sm font-semibold text-[#0B132B] leading-snug line-clamp-2">
                      {proj.title}
                    </div>
                    <span className="text-[11px] font-medium capitalize text-slate-600 shrink-0">
                      {proj.status}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5">
                    <span className="font-medium text-[#2563EB]">
                      {FORMAT_LABELS[proj.format] || proj.format}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{proj.contentPillar}</span>
                    <span aria-hidden="true">·</span>
                    <span>{proj.targetPersona}</span>
                  </div>
                  <div className="pt-1 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => onOpenProject(proj)}
                      className="inline-flex items-center gap-1 py-1 text-xs font-semibold text-[#2563EB] hover:text-[#1D4ED8] cursor-pointer"
                    >
                      Open in Studio
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Tablet & Desktop Table (sm+) */}
            <div className="hidden sm:block overflow-x-auto rounded-xl border border-slate-200 bg-white">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <th className="py-3 px-4">Title</th>
                    <th className="py-3 px-4">Format</th>
                    <th className="py-3 px-4">Pillar · Persona</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {projects.slice(0, 6).map((proj) => (
                    <tr
                      key={proj.id}
                      className="hover:bg-slate-50/70 transition-colors"
                    >
                      <td className="py-3 px-4 font-medium text-[#0B132B] max-w-md truncate">
                        {proj.title}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                        {FORMAT_LABELS[proj.format] || proj.format}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                        {proj.contentPillar} · {proj.targetPersona}
                      </td>
                      <td className="py-3 px-4 text-xs font-medium capitalize text-slate-700 whitespace-nowrap">
                        {proj.status}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onOpenProject(proj)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] hover:text-[#1D4ED8] cursor-pointer"
                        >
                          Open in Studio
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  );
};
