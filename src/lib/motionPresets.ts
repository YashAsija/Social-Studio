import type { Transition, Variants } from 'motion/react';
import type {
  BrandAsset,
  BrandWorkspace,
  ContentProject,
  PostAnalyticsRecord,
  SocialAccountAudit,
} from '../types/studio.ts';

/**
 * Unified Motion spring physics & elevation presets across Social Studio.
 * Only animates GPU-composited properties (transform, opacity) plus subtle elevation shadows.
 */
export const SPRING_SNAPPY: Transition = {
  type: 'spring',
  stiffness: 440,
  damping: 30,
  mass: 0.78,
};

export const SPRING_CARD: Transition = {
  type: 'spring',
  stiffness: 340,
  damping: 26,
  mass: 0.82,
};

export const SPRING_ELEVATE: Transition = {
  type: 'spring',
  stiffness: 380,
  damping: 24,
  mass: 0.72,
};

export const SPRING_GENTLE: Transition = {
  type: 'spring',
  stiffness: 260,
  damping: 28,
  mass: 0.9,
};

export const SPRING_MODAL: Transition = {
  type: 'spring',
  stiffness: 390,
  damping: 30,
  mass: 0.85,
};

export const WORKSPACE_CARD_HOVER = {
  y: -4,
  scale: 1.008,
  boxShadow:
    '0 16px 32px -12px rgba(11, 19, 43, 0.14), 0 4px 12px -4px rgba(37, 99, 235, 0.10)',
  transition: SPRING_ELEVATE,
};

export const WORKSPACE_CARD_TAP = {
  y: -1,
  scale: 0.992,
  transition: SPRING_SNAPPY,
};

export const SUBTLE_CARD_HOVER = {
  y: -3,
  scale: 1.005,
  boxShadow:
    '0 12px 24px -10px rgba(11, 19, 43, 0.11), 0 2px 8px -2px rgba(15, 23, 42, 0.06)',
  transition: SPRING_ELEVATE,
};

export const SUBTLE_CARD_TAP = {
  y: -1,
  scale: 0.994,
  transition: SPRING_SNAPPY,
};

export const STAGGER_CONTAINER_VARIANTS: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.055,
      delayChildren: 0.03,
    },
  },
};

export const STAGGER_ITEM_VARIANTS: Variants = {
  hidden: { opacity: 0, y: 14, scale: 0.985 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: SPRING_CARD,
  },
};

export const VIEW_TRANSITION_VARIANTS: Variants = {
  initial: { opacity: 0, y: 10, scale: 0.995 },
  animate: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: {
      type: 'spring',
      stiffness: 380,
      damping: 32,
      mass: 0.78,
    },
  },
  exit: {
    opacity: 0,
    y: -6,
    transition: { duration: 0.14, ease: [0.16, 1, 0.3, 1] },
  },
};

export const MODAL_BACKDROP_VARIANTS: Variants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { duration: 0.18, ease: 'easeOut' } },
  exit: { opacity: 0, transition: { duration: 0.14, ease: 'easeIn' } },
};

export const MODAL_SURFACE_VARIANTS: Variants = {
  hidden: { opacity: 0, y: 18, scale: 0.965 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: SPRING_MODAL,
  },
  exit: {
    opacity: 0,
    y: 12,
    scale: 0.97,
    transition: { duration: 0.14, ease: 'easeIn' },
  },
};

export const STARTER_DEFAULT_DESCRIPTION =
  'Set up your brand identity, target personas, content pillars, voice, and assets in Projects & Brand.';

/**
 * Returns true if the workspace is still the untouched default starter created on sign-up.
 */
export function isStarterUnconfiguredWorkspace(workspace: BrandWorkspace | null | undefined): boolean {
  if (!workspace) return true;
  const normalizedName = workspace.name.trim().toLowerCase();
  const isDefaultName = normalizedName === 'my first project' || normalizedName === 'my first brand';
  const hasWebsite = Boolean(workspace.websiteUrl?.trim());
  const hasLogo = Boolean(workspace.logoUrl);
  const hasCustomDesc =
    Boolean(workspace.description?.trim()) &&
    workspace.description.trim() !== STARTER_DEFAULT_DESCRIPTION;
  const hasCustomIndustry =
    Boolean(workspace.industry?.trim()) && workspace.industry.trim().toLowerCase() !== 'custom';

  return isDefaultName && !hasWebsite && !hasLogo && !hasCustomDesc && !hasCustomIndustry;
}

export interface WorkflowStepStatus {
  id: 'brand' | 'socials' | 'vault' | 'studio' | 'publish';
  stepNumber: string;
  completed: boolean;
  optional: boolean;
  summary: string;
}

export interface WorkflowProgressSummary {
  steps: WorkflowStepStatus[];
  completedCount: number;
  totalCount: number;
  percent: number;
  nextRecommendedStepId: WorkflowStepStatus['id'];
  analyzedSocialPostsCount: number;
  userVaultAssetsCount: number;
  scheduledProjectsCount: number;
}

/**
 * Computes live completion state for the 5-step Guided Creation Workflow
 * based on real workspace data. All steps except creation remain optional.
 */
export function computeWorkflowProgress(
  workspace: BrandWorkspace,
  socialAccounts: SocialAccountAudit[],
  vaultAssets: BrandAsset[],
  projects: ContentProject[],
  analytics: PostAnalyticsRecord[],
): WorkflowProgressSummary {
  const brandConfigured = !isStarterUnconfiguredWorkspace(workspace);
  const analyzedSocialPostsCount = socialAccounts.reduce(
    (sum, acc) => sum + (acc.posts?.length ?? 0),
    0,
  );
  const socialsConfigured = socialAccounts.length > 0;

  // Exclude seeded synthetic audio stems when checking user-uploaded brand assets
  const userVaultAssetsCount = vaultAssets.filter(
    (asset) => !asset.fileUrl.startsWith('synth://'),
  ).length;
  const vaultConfigured = userVaultAssetsCount > 0;

  const studioConfigured = projects.length > 0;
  const scheduledProjectsCount = projects.filter(
    (p) => p.status === 'scheduled' || p.status === 'published' || Boolean(p.scheduledFor),
  ).length;
  const publishConfigured = scheduledProjectsCount > 0 || analytics.length > 0;

  const steps: WorkflowStepStatus[] = [
    {
      id: 'brand',
      stepNumber: '01',
      completed: brandConfigured,
      optional: true,
      summary: brandConfigured
        ? `${workspace.name} · ${workspace.industry || 'Custom'} · ${workspace.targetPersonas.length} personas`
        : 'Using starter defaults — add your name, voice, or URL anytime',
    },
    {
      id: 'socials',
      stepNumber: '02',
      completed: socialsConfigured,
      optional: true,
      summary: socialsConfigured
        ? `${socialAccounts.length} public ${socialAccounts.length === 1 ? 'handle' : 'handles'} · ${analyzedSocialPostsCount} posts indexed for anti-duplication`
        : 'Optional — paste public profile links so AI avoids repeating past posts',
    },
    {
      id: 'vault',
      stepNumber: '03',
      completed: vaultConfigured,
      optional: true,
      summary: vaultConfigured
        ? `${userVaultAssetsCount} brand ${userVaultAssetsCount === 1 ? 'asset' : 'assets'} ready for Reels & Carousels`
        : 'Optional — upload screenshots, logos, host photos, or brand docs',
    },
    {
      id: 'studio',
      stepNumber: '04',
      completed: studioConfigured,
      optional: false,
      summary: studioConfigured
        ? `${projects.length} ${projects.length === 1 ? 'production' : 'productions'} generated in this project`
        : 'Generate Reels, Videos, Carousels, or Omnichannel Posts right away',
    },
    {
      id: 'publish',
      stepNumber: '05',
      completed: publishConfigured,
      optional: true,
      summary: publishConfigured
        ? `${scheduledProjectsCount} scheduled · ${analytics.length} performance logs tracked`
        : 'Optional — predict performance, export HD packs, or auto-schedule',
    },
  ];

  const completedCount = steps.filter((s) => s.completed).length;
  const totalCount = steps.length;
  const percent = Math.round((completedCount / totalCount) * 100);
  const firstIncomplete = steps.find((s) => !s.completed);
  const nextRecommendedStepId: WorkflowStepStatus['id'] = firstIncomplete
    ? firstIncomplete.id
    : 'studio';

  return {
    steps,
    completedCount,
    totalCount,
    percent,
    nextRecommendedStepId,
    analyzedSocialPostsCount,
    userVaultAssetsCount,
    scheduledProjectsCount,
  };
}
