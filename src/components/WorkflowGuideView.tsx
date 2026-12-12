import React, { useMemo } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  BarChart3,
  Briefcase,
  Calendar,
  Check,
  Clapperboard,
  FolderOpen,
  FolderPlus,
  Globe,
  Layers,
  LayoutGrid,
  ShieldCheck,
  Sparkles,
  Video,
} from 'lucide-react';
import type {
  BrandAsset,
  BrandWorkspace,
  ContentProject,
  PostAnalyticsRecord,
  ProjectFormat,
  SocialAccountAudit,
} from '../types/studio.ts';
import {
  SPRING_CARD,
  SPRING_GENTLE,
  SPRING_SNAPPY,
  STAGGER_CONTAINER_VARIANTS,
  STAGGER_ITEM_VARIANTS,
  SUBTLE_CARD_HOVER,
  SUBTLE_CARD_TAP,
  WORKSPACE_CARD_HOVER,
  WORKSPACE_CARD_TAP,
  computeWorkflowProgress,
} from '../lib/motionPresets.ts';

interface WorkflowGuideViewProps {
  workspace: BrandWorkspace;
  socialAccounts: SocialAccountAudit[];
  vaultAssets: BrandAsset[];
  projects: ContentProject[];
  analytics: PostAnalyticsRecord[];
  onOpenProjectSetupModal: () => void;
  onNavigateTab: (tab: 'dashboard' | 'studio' | 'accounts' | 'vault' | 'calendar' | 'analytics' | 'projects') => void;
  onQuickCreateFormat: (format: ProjectFormat) => void;
}

interface StepDisplayConfig {
  id: 'brand' | 'socials' | 'vault' | 'studio' | 'publish';
  title: string;
  whyItHelps: string;
  actionLabel: string;
  secondaryLabel?: string;
  icon: React.ComponentType<{ className?: string }>;
}

const STEP_CONFIGS: StepDisplayConfig[] = [
  {
    id: 'brand',
    title: 'Set up your project & brand details',
    whyItHelps:
      'Gives the AI your brand name, tone, audience personas, colors, and content pillars so every script and slide sounds unmistakably yours.',
    actionLabel: 'Edit Brand Details',
    secondaryLabel: 'Quick Setup Popup',
    icon: Briefcase,
  },
  {
    id: 'socials',
    title: 'Connect public social account links (Anti-Duplication)',
    whyItHelps:
      'Scans your public Instagram, YouTube, LinkedIn, X, Facebook, or TikTok pages to index past Reels, Posts, and Carousels so new content never repeats hooks or topics.',
    actionLabel: 'Connect Social Links',
    icon: ShieldCheck,
  },
  {
    id: 'vault',
    title: 'Upload visuals, logos & reference files to Brand Vault',
    whyItHelps:
      'Store product screenshots, brand logos, host photos, PDFs, or audio stems once so Studio can drop authentic visuals straight into your Reels and Carousels.',
    actionLabel: 'Open Brand Vault',
    icon: FolderOpen,
  },
  {
    id: 'studio',
    title: 'Generate Reels, Videos, Carousels & Posts in Studio',
    whyItHelps:
      'Describe any idea (or pick a daily suggestion), select aspect ratio, quality, multilingual voiceover, and 18-genre background music, and generate complete media packs.',
    actionLabel: 'Open Create Studio',
    icon: Clapperboard,
  },
  {
    id: 'publish',
    title: 'Score performance, export HD packs & auto-schedule',
    whyItHelps:
      'Predict engagement before posting, export HD videos or 1080px Carousel ZIPs with live render timers, and schedule directly into your audience peak hours.',
    actionLabel: 'Open Calendar',
    secondaryLabel: 'View Analytics',
    icon: Calendar,
  },
];

export const WorkflowGuideView: React.FC<WorkflowGuideViewProps> = ({
  workspace,
  socialAccounts,
  vaultAssets,
  projects,
  analytics,
  onOpenProjectSetupModal,
  onNavigateTab,
  onQuickCreateFormat,
}) => {
  const progress = useMemo(
    () => computeWorkflowProgress(workspace, socialAccounts, vaultAssets, projects, analytics),
    [workspace, socialAccounts, vaultAssets, projects, analytics],
  );

  const handlePrimaryStepAction = (stepId: StepDisplayConfig['id']) => {
    if (stepId === 'brand') onNavigateTab('projects');
    else if (stepId === 'socials') onNavigateTab('accounts');
    else if (stepId === 'vault') onNavigateTab('vault');
    else if (stepId === 'studio') onNavigateTab('studio');
    else onNavigateTab('calendar');
  };

  const handleSecondaryStepAction = (stepId: StepDisplayConfig['id']) => {
    if (stepId === 'brand') onOpenProjectSetupModal();
    else if (stepId === 'publish') onNavigateTab('analytics');
  };

  return (
    <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-8">
      {/* Header & Direct-Create Escape Hatch */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={SPRING_CARD}
        className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-6 border-b border-slate-200"
      >
        <div className="space-y-2 max-w-2xl">
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#2563EB]">
            <span>Guided Content Workflow</span>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span className="text-slate-600">{workspace.name}</span>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span className="text-slate-600">All setup steps are optional</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight text-[#0B132B]">
            Your step-by-step path to sharper, non-duplicate content.
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            Follow Steps 01 through 05 in order for maximum brand accuracy and automatic duplicate prevention — or skip straight to Create Studio anytime if you just want to generate right now.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <motion.button
            type="button"
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.97 }}
            transition={SPRING_SNAPPY}
            onClick={onOpenProjectSetupModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-[#0B132B] bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <FolderPlus className="w-3.5 h-3.5 text-[#2563EB]" />
            <span>New / Quick Setup</span>
          </motion.button>
          <motion.button
            type="button"
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.97 }}
            transition={SPRING_SNAPPY}
            onClick={() => onNavigateTab('studio')}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Clapperboard className="w-3.5 h-3.5" />
            <span>Create Content Directly</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </motion.button>
        </div>
      </motion.section>

      {/* Workspace Readiness Progress Bar */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ ...SPRING_CARD, delay: 0.04 }}
        className="p-5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <div className="text-sm font-semibold text-[#0B132B]">
              Project Readiness for {workspace.name}
            </div>
            <p className="text-xs text-slate-600 mt-0.5">
              Completing Steps 01–03 improves voice match, visual consistency, and anti-duplication — none are required to start creating.
            </p>
          </div>
          <div className="flex items-baseline gap-2 shrink-0">
            <span className="font-mono text-xl font-bold tabular-nums text-[#0B132B]">
              {progress.completedCount}/{progress.totalCount}
            </span>
            <span className="text-xs text-slate-500">steps ready</span>
          </div>
        </div>

        <div className="h-2 rounded-full bg-slate-200/80 overflow-hidden">
          <motion.div
            initial={{ width: 0 }}
            animate={{ width: `${Math.max(progress.percent, 6)}%` }}
            transition={SPRING_GENTLE}
            className="h-full rounded-full"
            style={{ backgroundColor: workspace.primaryColor || '#2563EB' }}
          />
        </div>
      </motion.section>

      {/* Numbered 01 -> 05 Step-by-Step Workflow Cards */}
      <motion.section
        variants={STAGGER_CONTAINER_VARIANTS}
        initial="hidden"
        animate="visible"
        className="space-y-3.5"
        aria-label="Recommended creation workflow steps"
      >
        {STEP_CONFIGS.map((config) => {
          const status = progress.steps.find((s) => s.id === config.id)!;
          const isNextRecommended = progress.nextRecommendedStepId === config.id;
          const Icon = config.icon;

          return (
            <motion.div
              key={config.id}
              variants={STAGGER_ITEM_VARIANTS}
              whileHover={WORKSPACE_CARD_HOVER}
              whileTap={WORKSPACE_CARD_TAP}
              className={`rounded-xl border bg-white p-5 transition-colors ${
                isNextRecommended
                  ? 'border-[#2563EB] ring-2 ring-[#2563EB]/12'
                  : status.completed
                    ? 'border-emerald-200/90 hover:border-emerald-300'
                    : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-start gap-4 min-w-0 flex-1">
                  {/* Step Number / Completion Indicator */}
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 font-mono text-xs font-bold tabular-nums border ${
                      status.completed
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                        : isNextRecommended
                          ? 'bg-[#2563EB] border-[#2563EB] text-white'
                          : 'bg-slate-50 border-slate-200 text-[#0B132B]'
                    }`}
                  >
                    {status.completed ? <Check className="w-4 h-4" /> : status.stepNumber}
                  </div>

                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono font-semibold text-[#0B132B]">
                        Step {status.stepNumber}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{status.optional ? 'Optional' : 'Core Creation'}</span>
                      {isNextRecommended && !status.completed && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-[#2563EB]">Recommended next</span>
                        </>
                      )}
                      {status.completed && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-emerald-700">Ready</span>
                        </>
                      )}
                    </div>

                    <h2 className="font-display text-base sm:text-lg font-bold text-[#0B132B] flex items-center gap-2">
                      <Icon className="w-4 h-4 text-[#2563EB] shrink-0" />
                      <span>{config.title}</span>
                    </h2>

                    <p className="text-xs sm:text-sm text-slate-600 leading-relaxed max-w-3xl">
                      {config.whyItHelps}
                    </p>

                    <div className="pt-1 text-xs text-slate-500 font-medium">
                      {status.summary}
                    </div>
                  </div>
                </div>

                {/* Step Actions */}
                <div className="flex flex-col sm:flex-row md:flex-col items-stretch sm:items-center md:items-end justify-end gap-2 shrink-0 pl-0 sm:pl-14 md:pl-0">
                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.96 }}
                    transition={SPRING_SNAPPY}
                    onClick={() => handlePrimaryStepAction(config.id)}
                    className={`min-h-[40px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                      isNextRecommended || config.id === 'studio'
                        ? 'bg-[#2563EB] hover:bg-[#1D4ED8] text-white'
                        : 'bg-[#0B132B] hover:bg-slate-800 text-white'
                    }`}
                  >
                    <span>{config.actionLabel}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </motion.button>

                  {config.secondaryLabel && (
                    <button
                      type="button"
                      onClick={() => handleSecondaryStepAction(config.id)}
                      className="inline-flex items-center justify-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-[#2563EB] hover:bg-slate-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {config.id === 'publish' ? (
                        <BarChart3 className="w-3.5 h-3.5" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      <span>{config.secondaryLabel}</span>
                    </button>
                  )}
                </div>
              </div>
            </motion.div>
          );
        })}
      </motion.section>

      {/* Fast-Track Direct Creation Strip */}
      <section className="pt-2 space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-bold text-[#0B132B]">
              In a hurry? Jump straight into creating
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Pick a format to open Create Studio immediately — you can always add brand details, social links, or assets later.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('dashboard')}
            className="text-xs font-semibold text-[#2563EB] hover:text-[#1D4ED8] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap self-start sm:self-auto"
          >
            <span>Browse AI Strategist ideas on Dashboard</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[
            {
              format: 'reel' as ProjectFormat,
              title: 'Create a Reel or Video',
              detail: '9:16, 16:9, 4:5, or 1:1 with multilingual voiceover, 18 music genres & HD export.',
              icon: Video,
            },
            {
              format: 'carousel' as ProjectFormat,
              title: 'Build a Carousel Deck',
              detail: 'Multi-slide 1080px branded visuals with editable headlines, body copy & ZIP pack export.',
              icon: Layers,
            },
            {
              format: 'omnichannel_pack' as ProjectFormat,
              title: 'Draft an Omnichannel Pack',
              detail: 'Generate Instagram, LinkedIn, X, and Facebook copy tailored to your audience in one pass.',
              icon: LayoutGrid,
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <motion.button
                key={item.format}
                type="button"
                whileHover={SUBTLE_CARD_HOVER}
                whileTap={SUBTLE_CARD_TAP}
                transition={SPRING_CARD}
                onClick={() => onQuickCreateFormat(item.format)}
                className="text-left p-4 rounded-xl border border-slate-200 bg-white hover:border-[#2563EB]/50 transition-colors cursor-pointer flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <div className="w-9 h-9 rounded-lg bg-blue-50 text-[#2563EB] flex items-center justify-center">
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="font-display text-sm font-bold text-[#0B132B]">{item.title}</div>
                  <p className="text-xs text-slate-600 leading-relaxed">{item.detail}</p>
                </div>
                <div className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB]">
                  <span>Launch in Studio</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </div>
              </motion.button>
            );
          })}
        </div>

        {/* Quiet reminder about public accounts & multi-brand isolation */}
        <div className="pt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <Globe className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <span>
            Each brand project stays completely isolated — switch or add projects anytime from the top-left project menu.
          </span>
        </div>
      </section>
    </div>
  );
};
