import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import {
  buildDefaultActivityWindowsForPersonas,
  DEFAULT_CONTENT_PILLARS,
  DEFAULT_TARGET_PERSONAS,
  STARTER_AUDIO_ASSETS,
} from '../lib/brandConstants.ts';
import type {
  AssetType,
  ContentPillar,
  OptimizationTip,
  ProductionBlueprint,
  ProjectFormat,
  ProjectStatus,
  SocialAccountAudit,
  SocialAccountPost,
  SocialAuditPlatform,
  SocialCopy,
  SocialFormatBreakdown,
  SocialPlatform,
  SocialPostType,
  TargetPersona,
  WordTimestamp,
} from '../types/studio.ts';

const STORE_DIR = path.resolve(process.cwd(), '.local-data');
const STORE_FILE = path.join(STORE_DIR, 'store.json');

interface LocalUser {
  id: number;
  uid: string;
  email: string;
  displayName: string | null;
  createdAt: string;
}

interface LocalWorkspace {
  id: string;
  userId: number;
  name: string;
  tagline: string;
  websiteUrl: string;
  industry: string;
  description: string;
  primaryColor: string;
  darkColor: string;
  logoUrl: string | null;
  narratorName: string;
  narratorRole: string;
  narratorAvatarUrl: string | null;
  brandVoice: string;
  brandGuardrails: string;
  defaultCta: string;
  contentPillars: string[];
  targetPersonas: string[];
  createdAt: string;
  updatedAt: string;
}

interface LocalAsset {
  id: string;
  userId: number;
  workspaceId: string | null;
  name: string;
  assetType: string;
  tag: string;
  fileUrl: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

interface LocalProject {
  id: string;
  userId: number;
  workspaceId: string | null;
  title: string;
  format: string;
  contentPillar: string;
  targetPersona: string;
  userPrompt: string;
  blueprintJson: ProductionBlueprint;
  voiceoverUrl: string | null;
  wordTimestamps: WordTimestamp[];
  renderedMediaUrls: string[];
  socialCopy: SocialCopy;
  status: string;
  scheduledFor: string | null;
  createdAt: string;
  updatedAt: string;
}

interface LocalAnalytics {
  id: string;
  projectId: string;
  userId: number;
  workspaceId: string | null;
  platform: string;
  views: number;
  saves: number;
  shares: number;
  linkClicks: number;
  notes: string | null;
  recordedAt: string;
}

interface LocalPersonaActivity {
  id: string;
  userId: number;
  workspaceId: string | null;
  targetPersona: string;
  platform: string;
  dayOfWeek: number;
  hourOfDay: number;
  activityScore: number;
  sampleSize: number;
  updatedAt: string;
}

interface LocalPublishLog {
  id: string;
  userId: number;
  workspaceId: string;
  projectId: string;
  platform: string;
  dispatchMode: string;
  status: string;
  externalPostId: string | null;
  message: string;
  dispatchedAt: string;
}

interface LocalPrediction {
  id: string;
  userId: number;
  workspaceId: string;
  projectId: string;
  platform: string;
  engagementScore: number;
  confidenceLevel: string;
  estimatedViewsRange: string;
  estimatedSavesRange: string;
  estimatedClicksRange: string;
  historicalBenchmarkSummary: string;
  strengths: string[];
  optimizationTips: OptimizationTip[];
  createdAt: string;
}

interface LocalSocialAccount {
  id: string;
  userId: number;
  workspaceId: string;
  platform: string;
  handle: string;
  profileUrl: string;
  displayName: string;
  bio: string;
  followersCount: number | null;
  totalPublicPostsCount: number;
  visibilityStatus: string;
  privateReason: string | null;
  formatBreakdown: SocialFormatBreakdown;
  accountThemesSummary: string;
  dedupeKeywords: string[];
  lastSyncedAt: string;
  createdAt: string;
}

interface LocalSocialPost {
  id: string;
  accountId: string;
  userId: number;
  workspaceId: string;
  platform: string;
  postUrl: string | null;
  postType: string;
  title: string;
  description: string;
  contentContext: string;
  topics: string[];
  publishedAtLabel: string | null;
  likesCount: number | null;
  commentsCount: number | null;
  sharesCount: number | null;
  viewsCount: number | null;
  metricsVisibility?: 'visible' | 'partial' | 'hidden';
  sourceMethod?: 'account_scan' | 'post_link';
  createdAt: string;
}

interface LocalStoreData {
  nextUserId: number;
  users: LocalUser[];
  workspaces: LocalWorkspace[];
  assets: LocalAsset[];
  projects: LocalProject[];
  analytics: LocalAnalytics[];
  personaActivity: LocalPersonaActivity[];
  publishLogs: LocalPublishLog[];
  predictions: LocalPrediction[];
  socialAccounts: LocalSocialAccount[];
  socialPosts: LocalSocialPost[];
}

function emptyStore(): LocalStoreData {
  return {
    nextUserId: 1,
    users: [],
    workspaces: [],
    assets: [],
    projects: [],
    analytics: [],
    personaActivity: [],
    publishLogs: [],
    predictions: [],
    socialAccounts: [],
    socialPosts: [],
  };
}

function readStore(): LocalStoreData {
  try {
    if (!fs.existsSync(STORE_FILE)) return emptyStore();
    const raw = fs.readFileSync(STORE_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<LocalStoreData>;
    return { ...emptyStore(), ...parsed };
  } catch {
    return emptyStore();
  }
}

function writeStore(data: LocalStoreData): void {
  try {
    if (!fs.existsSync(STORE_DIR)) {
      fs.mkdirSync(STORE_DIR, { recursive: true });
    }
    fs.writeFileSync(STORE_FILE, JSON.stringify(data, null, 2), 'utf8');
  } catch (err) {
    console.warn('[LocalStore] Failed to persist store.json:', err);
  }
}

function toDate(iso: string): Date {
  return new Date(iso);
}

function mapUser(u: LocalUser) {
  return { ...u, createdAt: toDate(u.createdAt) };
}

function mapWorkspace(w: LocalWorkspace) {
  return { ...w, createdAt: toDate(w.createdAt), updatedAt: toDate(w.updatedAt) };
}

function mapAsset(a: LocalAsset) {
  return { ...a, createdAt: toDate(a.createdAt) };
}

function mapProject(p: LocalProject) {
  return {
    ...p,
    scheduledFor: p.scheduledFor ? toDate(p.scheduledFor) : null,
    createdAt: toDate(p.createdAt),
    updatedAt: toDate(p.updatedAt),
  };
}

export function localGetOrCreateUser(uid: string, email: string, displayName?: string | null) {
  const store = readStore();
  const normalizedDisplay = displayName ?? null;
  const existing = store.users.find((u) => u.uid === uid);
  if (existing) {
    if (existing.email !== email || existing.displayName !== normalizedDisplay) {
      existing.email = email;
      existing.displayName = normalizedDisplay;
      writeStore(store);
    }
    return mapUser(existing);
  }

  const created: LocalUser = {
    id: store.nextUserId++,
    uid,
    email,
    displayName: normalizedDisplay,
    createdAt: new Date().toISOString(),
  };
  store.users.push(created);
  writeStore(store);
  return mapUser(created);
}

export function localListUsers() {
  const store = readStore();
  return [...store.users]
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map((u) => ({
      uid: u.uid,
      email: u.email,
      displayName: u.displayName,
      createdAt: toDate(u.createdAt),
    }));
}

export function localListWorkspaces(userId: number) {
  const store = readStore();
  return store.workspaces
    .filter((w) => w.userId === userId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map(mapWorkspace);
}

export function localGetWorkspace(userId: number, workspaceId: string) {
  const store = readStore();
  const found = store.workspaces.find((w) => w.id === workspaceId && w.userId === userId);
  return found ? mapWorkspace(found) : null;
}

export function localCreateWorkspace(
  userId: number,
  input: {
    name: string;
    tagline?: string;
    websiteUrl?: string;
    industry?: string;
    description?: string;
    primaryColor?: string;
    darkColor?: string;
    logoUrl?: string | null;
    narratorName?: string;
    narratorRole?: string;
    narratorAvatarUrl?: string | null;
    brandVoice?: string;
    brandGuardrails?: string;
    defaultCta?: string;
    contentPillars?: string[];
    targetPersonas?: string[];
  },
) {
  const store = readStore();
  const now = new Date().toISOString();
  const cleanPillars =
    input.contentPillars && input.contentPillars.length > 0
      ? input.contentPillars
      : DEFAULT_CONTENT_PILLARS;
  const cleanPersonas =
    input.targetPersonas && input.targetPersonas.length > 0
      ? input.targetPersonas
      : DEFAULT_TARGET_PERSONAS;

  const created: LocalWorkspace = {
    id: crypto.randomUUID(),
    userId,
    name: input.name,
    tagline: input.tagline ?? '',
    websiteUrl: input.websiteUrl ?? '',
    industry: input.industry ?? 'Custom',
    description: input.description ?? '',
    primaryColor: input.primaryColor ?? '#2563EB',
    darkColor: input.darkColor ?? '#0B132B',
    logoUrl: input.logoUrl ?? null,
    narratorName: input.narratorName ?? '',
    narratorRole: input.narratorRole ?? '',
    narratorAvatarUrl: input.narratorAvatarUrl ?? null,
    brandVoice:
      input.brandVoice ?? 'Clear, practical, authentic, and tailored to our audience.',
    brandGuardrails:
      input.brandGuardrails ??
      'Focus on one clear takeaway per post. Avoid empty hype or unverified claims.',
    defaultCta: input.defaultCta ?? 'Visit our website',
    contentPillars: cleanPillars,
    targetPersonas: cleanPersonas,
    createdAt: now,
    updatedAt: now,
  };
  store.workspaces.push(created);

  for (const asset of STARTER_AUDIO_ASSETS) {
    store.assets.push({
      id: crypto.randomUUID(),
      userId,
      workspaceId: created.id,
      name: asset.name,
      assetType: asset.assetType,
      tag: asset.tag,
      fileUrl: asset.fileUrl,
      metadata: asset.metadata,
      createdAt: now,
    });
  }

  for (const entry of buildDefaultActivityWindowsForPersonas(cleanPersonas)) {
    store.personaActivity.push({
      id: crypto.randomUUID(),
      userId,
      workspaceId: created.id,
      targetPersona: entry.targetPersona,
      platform: entry.platform,
      dayOfWeek: entry.dayOfWeek,
      hourOfDay: entry.hourOfDay,
      activityScore: entry.activityScore,
      sampleSize: entry.sampleSize,
      updatedAt: now,
    });
  }

  writeStore(store);
  return mapWorkspace(created);
}

export function localEnsureUserHasDefaultWorkspace(userId: number) {
  const existing = localListWorkspaces(userId);
  if (existing.length > 0) return existing;
  const starter = localCreateWorkspace(userId, {
    name: 'My First Project',
    tagline: 'Clear, engaging stories for your audience',
    websiteUrl: '',
    industry: 'Custom',
    description:
      'Set up your brand identity, target personas, content pillars, voice, and assets in Projects & Brand.',
    primaryColor: '#2563EB',
    darkColor: '#0B132B',
    brandVoice: 'Clear, practical, authentic, and tailored to our audience.',
    brandGuardrails:
      'Focus on one clear takeaway per post. Avoid empty superlatives or unverified claims.',
    defaultCta: 'Learn more at our website',
    contentPillars: DEFAULT_CONTENT_PILLARS,
    targetPersonas: DEFAULT_TARGET_PERSONAS,
  });
  return [starter];
}

export function localUpdateWorkspace(
  userId: number,
  workspaceId: string,
  patch: Record<string, unknown>,
) {
  const store = readStore();
  const target = store.workspaces.find((w) => w.id === workspaceId && w.userId === userId);
  if (!target) return null;
  Object.assign(target, patch, { updatedAt: new Date().toISOString() });
  writeStore(store);
  return mapWorkspace(target);
}

export function localDeleteWorkspace(userId: number, workspaceId: string) {
  const store = readStore();
  const idx = store.workspaces.findIndex((w) => w.id === workspaceId && w.userId === userId);
  if (idx < 0) return null;
  const [removed] = store.workspaces.splice(idx, 1);
  store.assets = store.assets.filter((a) => a.workspaceId !== workspaceId);
  store.projects = store.projects.filter((p) => p.workspaceId !== workspaceId);
  store.analytics = store.analytics.filter((a) => a.workspaceId !== workspaceId);
  store.personaActivity = store.personaActivity.filter((p) => p.workspaceId !== workspaceId);
  store.publishLogs = store.publishLogs.filter((l) => l.workspaceId !== workspaceId);
  store.predictions = store.predictions.filter((p) => p.workspaceId !== workspaceId);
  store.socialAccounts = store.socialAccounts.filter((s) => s.workspaceId !== workspaceId);
  store.socialPosts = store.socialPosts.filter((p) => p.workspaceId !== workspaceId);
  writeStore(store);
  return mapWorkspace(removed);
}

export function localListBrandAssets(userId: number, workspaceId: string, assetType?: string) {
  const store = readStore();
  return store.assets
    .filter(
      (a) =>
        a.userId === userId &&
        a.workspaceId === workspaceId &&
        (!assetType || a.assetType === assetType),
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map(mapAsset);
}

export function localCreateBrandAsset(
  userId: number,
  workspaceId: string,
  input: {
    name: string;
    assetType: AssetType;
    tag: string;
    fileUrl: string;
    metadata?: Record<string, unknown>;
  },
) {
  const store = readStore();
  const row: LocalAsset = {
    id: crypto.randomUUID(),
    userId,
    workspaceId,
    name: input.name,
    assetType: input.assetType,
    tag: input.tag,
    fileUrl: input.fileUrl,
    metadata: input.metadata ?? {},
    createdAt: new Date().toISOString(),
  };
  store.assets.push(row);
  writeStore(store);
  return mapAsset(row);
}

export function localUpdateBrandAsset(
  userId: number,
  workspaceId: string,
  assetId: string,
  patch: Partial<{
    name: string;
    assetType: AssetType;
    tag: string;
    metadata: Record<string, unknown>;
  }>,
) {
  const store = readStore();
  const row = store.assets.find(
    (a) => a.id === assetId && a.userId === userId && a.workspaceId === workspaceId,
  );
  if (!row) return null;
  Object.assign(row, patch);
  writeStore(store);
  return mapAsset(row);
}

export function localDeleteBrandAsset(userId: number, workspaceId: string, assetId: string) {
  const store = readStore();
  const idx = store.assets.findIndex(
    (a) => a.id === assetId && a.userId === userId && a.workspaceId === workspaceId,
  );
  if (idx < 0) return null;
  const [removed] = store.assets.splice(idx, 1);
  writeStore(store);
  return mapAsset(removed);
}

export function localListContentProjects(userId: number, workspaceId: string, status?: string) {
  const store = readStore();
  return store.projects
    .filter(
      (p) =>
        p.userId === userId &&
        p.workspaceId === workspaceId &&
        (!status || p.status === status),
    )
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map(mapProject);
}

export function localGetContentProject(userId: number, workspaceId: string, projectId: string) {
  const store = readStore();
  const found = store.projects.find(
    (p) => p.id === projectId && p.userId === userId && p.workspaceId === workspaceId,
  );
  return found ? mapProject(found) : null;
}

export function localCreateContentProject(
  userId: number,
  workspaceId: string,
  input: {
    title: string;
    format: ProjectFormat;
    contentPillar: ContentPillar;
    targetPersona: TargetPersona;
    userPrompt: string;
    blueprintJson: ProductionBlueprint;
    voiceoverUrl?: string | null;
    wordTimestamps?: WordTimestamp[];
    renderedMediaUrls?: string[];
    socialCopy: SocialCopy;
    status?: ProjectStatus;
    scheduledFor?: Date | null;
  },
) {
  const store = readStore();
  const now = new Date().toISOString();
  const row: LocalProject = {
    id: crypto.randomUUID(),
    userId,
    workspaceId,
    title: input.title,
    format: input.format,
    contentPillar: input.contentPillar,
    targetPersona: input.targetPersona,
    userPrompt: input.userPrompt,
    blueprintJson: input.blueprintJson,
    voiceoverUrl: input.voiceoverUrl ?? null,
    wordTimestamps: input.wordTimestamps ?? [],
    renderedMediaUrls: input.renderedMediaUrls ?? [],
    socialCopy: input.socialCopy,
    status: input.status ?? 'draft',
    scheduledFor: input.scheduledFor ? input.scheduledFor.toISOString() : null,
    createdAt: now,
    updatedAt: now,
  };
  store.projects.push(row);
  writeStore(store);
  return mapProject(row);
}

export function localUpdateContentProject(
  userId: number,
  workspaceId: string,
  projectId: string,
  patch: Partial<{
    title: string;
    format: ProjectFormat;
    contentPillar: ContentPillar;
    targetPersona: TargetPersona;
    userPrompt: string;
    blueprintJson: ProductionBlueprint;
    voiceoverUrl: string | null;
    wordTimestamps: WordTimestamp[];
    renderedMediaUrls: string[];
    socialCopy: SocialCopy;
    status: ProjectStatus;
    scheduledFor: Date | null;
  }>,
) {
  const store = readStore();
  const row = store.projects.find(
    (p) => p.id === projectId && p.userId === userId && p.workspaceId === workspaceId,
  );
  if (!row) return null;
  const { scheduledFor, ...rest } = patch;
  Object.assign(row, rest, {
    ...(scheduledFor !== undefined
      ? { scheduledFor: scheduledFor ? scheduledFor.toISOString() : null }
      : {}),
    updatedAt: new Date().toISOString(),
  });
  writeStore(store);
  return mapProject(row);
}

export function localDeleteContentProject(userId: number, workspaceId: string, projectId: string) {
  const store = readStore();
  const idx = store.projects.findIndex(
    (p) => p.id === projectId && p.userId === userId && p.workspaceId === workspaceId,
  );
  if (idx < 0) return null;
  const [removed] = store.projects.splice(idx, 1);
  writeStore(store);
  return mapProject(removed);
}

export function localListPostAnalytics(userId: number, workspaceId: string) {
  const store = readStore();
  return store.analytics
    .filter((a) => a.userId === userId && a.workspaceId === workspaceId)
    .map((a) => {
      const proj = store.projects.find((p) => p.id === a.projectId);
      if (!proj) return null;
      return {
        id: a.id,
        workspaceId: a.workspaceId,
        projectId: a.projectId,
        projectTitle: proj.title,
        contentPillar: proj.contentPillar,
        targetPersona: proj.targetPersona,
        platform: a.platform,
        views: a.views,
        saves: a.saves,
        shares: a.shares,
        linkClicks: a.linkClicks,
        notes: a.notes,
        recordedAt: toDate(a.recordedAt),
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .sort((a, b) => b.recordedAt.getTime() - a.recordedAt.getTime());
}

export function localCreatePostAnalytics(
  userId: number,
  workspaceId: string,
  input: {
    projectId: string;
    platform: 'Instagram' | 'LinkedIn' | 'X' | 'Facebook';
    views: number;
    saves: number;
    shares: number;
    linkClicks: number;
    notes?: string | null;
  },
) {
  const store = readStore();
  const owned = store.projects.find(
    (p) => p.id === input.projectId && p.userId === userId && p.workspaceId === workspaceId,
  );
  if (!owned) return null;
  const row: LocalAnalytics = {
    id: crypto.randomUUID(),
    userId,
    workspaceId,
    projectId: input.projectId,
    platform: input.platform,
    views: Math.max(0, Math.floor(input.views)),
    saves: Math.max(0, Math.floor(input.saves)),
    shares: Math.max(0, Math.floor(input.shares)),
    linkClicks: Math.max(0, Math.floor(input.linkClicks)),
    notes: input.notes ?? null,
    recordedAt: new Date().toISOString(),
  };
  store.analytics.push(row);
  writeStore(store);
  return { ...row, recordedAt: toDate(row.recordedAt) };
}

export function localListPersonaActivityLogs(
  userId: number,
  workspaceId: string,
  targetPersona?: string,
  platform?: string,
) {
  const store = readStore();
  return store.personaActivity
    .filter(
      (p) =>
        p.userId === userId &&
        p.workspaceId === workspaceId &&
        (!targetPersona || p.targetPersona === targetPersona) &&
        (!platform || p.platform === platform),
    )
    .sort((a, b) => b.activityScore - a.activityScore)
    .map((p) => ({ ...p, updatedAt: toDate(p.updatedAt) }));
}

export function localUpsertPersonaActivityLog(
  userId: number,
  workspaceId: string,
  input: {
    targetPersona: TargetPersona;
    platform: SocialPlatform;
    dayOfWeek: number;
    hourOfDay: number;
    activityScore: number;
    sampleSize?: number;
  },
) {
  const store = readStore();
  const day = Math.min(6, Math.max(0, Math.round(input.dayOfWeek)));
  const hour = Math.min(23, Math.max(0, Math.round(input.hourOfDay)));
  const score = Math.min(100, Math.max(1, Math.round(input.activityScore)));
  const samples = Math.max(1, Math.round(input.sampleSize ?? 1));
  const now = new Date().toISOString();

  const existing = store.personaActivity.find(
    (p) =>
      p.userId === userId &&
      p.workspaceId === workspaceId &&
      p.targetPersona === input.targetPersona &&
      p.platform === input.platform &&
      p.dayOfWeek === day &&
      p.hourOfDay === hour,
  );

  if (existing) {
    existing.activityScore = score;
    existing.sampleSize = existing.sampleSize + samples;
    existing.updatedAt = now;
    writeStore(store);
    return { ...existing, updatedAt: toDate(existing.updatedAt) };
  }

  const created: LocalPersonaActivity = {
    id: crypto.randomUUID(),
    userId,
    workspaceId,
    targetPersona: input.targetPersona,
    platform: input.platform,
    dayOfWeek: day,
    hourOfDay: hour,
    activityScore: score,
    sampleSize: samples,
    updatedAt: now,
  };
  store.personaActivity.push(created);
  writeStore(store);
  return { ...created, updatedAt: toDate(created.updatedAt) };
}

export function localListSocialPublishLogs(
  userId: number,
  workspaceId: string,
  projectId?: string,
) {
  const store = readStore();
  return store.publishLogs
    .filter(
      (l) =>
        l.userId === userId &&
        l.workspaceId === workspaceId &&
        (!projectId || l.projectId === projectId),
    )
    .map((l) => {
      const proj = store.projects.find((p) => p.id === l.projectId);
      if (!proj) return null;
      return {
        id: l.id,
        workspaceId: l.workspaceId,
        projectId: l.projectId,
        projectTitle: proj.title,
        platform: l.platform,
        dispatchMode: l.dispatchMode,
        status: l.status,
        externalPostId: l.externalPostId,
        message: l.message,
        dispatchedAt: toDate(l.dispatchedAt),
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .sort((a, b) => b.dispatchedAt.getTime() - a.dispatchedAt.getTime())
    .slice(0, 40);
}

export function localCreateSocialPublishLog(
  userId: number,
  workspaceId: string,
  input: {
    projectId: string;
    platform: SocialPlatform;
    dispatchMode: 'auto_scheduler' | 'manual_push';
    status: 'published' | 'queued' | 'requires_credentials' | 'failed';
    externalPostId: string | null;
    message: string;
  },
) {
  const store = readStore();
  const owned = store.projects.find(
    (p) => p.id === input.projectId && p.userId === userId && p.workspaceId === workspaceId,
  );
  if (!owned) return null;
  const row: LocalPublishLog = {
    id: crypto.randomUUID(),
    userId,
    workspaceId,
    projectId: input.projectId,
    platform: input.platform,
    dispatchMode: input.dispatchMode,
    status: input.status,
    externalPostId: input.externalPostId,
    message: input.message,
    dispatchedAt: new Date().toISOString(),
  };
  store.publishLogs.push(row);
  writeStore(store);
  return { ...row, dispatchedAt: toDate(row.dispatchedAt) };
}

export function localListPerformancePredictions(
  userId: number,
  workspaceId: string,
  projectId?: string,
) {
  const store = readStore();
  return store.predictions
    .filter(
      (p) =>
        p.userId === userId &&
        p.workspaceId === workspaceId &&
        (!projectId || p.projectId === projectId),
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 20)
    .map((p) => ({ ...p, createdAt: toDate(p.createdAt) }));
}

export function localCreatePerformancePrediction(
  userId: number,
  workspaceId: string,
  input: {
    projectId: string;
    platform: SocialPlatform;
    engagementScore: number;
    confidenceLevel: 'High' | 'Medium' | 'Directional';
    estimatedViewsRange: string;
    estimatedSavesRange: string;
    estimatedClicksRange: string;
    historicalBenchmarkSummary: string;
    strengths: string[];
    optimizationTips: OptimizationTip[];
  },
) {
  const store = readStore();
  const owned = store.projects.find(
    (p) => p.id === input.projectId && p.userId === userId && p.workspaceId === workspaceId,
  );
  if (!owned) return null;
  const row: LocalPrediction = {
    id: crypto.randomUUID(),
    userId,
    workspaceId,
    projectId: input.projectId,
    platform: input.platform,
    engagementScore: input.engagementScore,
    confidenceLevel: input.confidenceLevel,
    estimatedViewsRange: input.estimatedViewsRange,
    estimatedSavesRange: input.estimatedSavesRange,
    estimatedClicksRange: input.estimatedClicksRange,
    historicalBenchmarkSummary: input.historicalBenchmarkSummary,
    strengths: input.strengths,
    optimizationTips: input.optimizationTips,
    createdAt: new Date().toISOString(),
  };
  store.predictions.push(row);
  writeStore(store);
  return { ...row, createdAt: toDate(row.createdAt) };
}

function mapSocialPost(p: LocalSocialPost): SocialAccountPost {
  return {
    id: p.id,
    accountId: p.accountId,
    workspaceId: p.workspaceId,
    platform: p.platform as SocialAuditPlatform,
    postUrl: p.postUrl ?? null,
    postType: p.postType as SocialPostType,
    title: p.title,
    description: p.description,
    contentContext: p.contentContext,
    topics: Array.isArray(p.topics) ? p.topics : [],
    publishedAtLabel: p.publishedAtLabel ?? null,
    likesCount: p.likesCount ?? null,
    commentsCount: p.commentsCount ?? null,
    sharesCount: p.sharesCount ?? null,
    viewsCount: p.viewsCount ?? null,
    metricsVisibility: p.metricsVisibility ?? 'hidden',
    sourceMethod: p.sourceMethod ?? 'account_scan',
    createdAt: p.createdAt,
  };
}

function mapSocialAccount(a: LocalSocialAccount, posts: SocialAccountPost[]): SocialAccountAudit {
  return {
    id: a.id,
    workspaceId: a.workspaceId,
    platform: a.platform as SocialAuditPlatform,
    handle: a.handle,
    profileUrl: a.profileUrl,
    displayName: a.displayName,
    bio: a.bio,
    followersCount: a.followersCount ?? null,
    totalPublicPostsCount: a.totalPublicPostsCount,
    analyzedPostsCount: posts.length,
    visibilityStatus: (a.visibilityStatus as 'public' | 'limited' | 'private') || 'public',
    formatBreakdown: a.formatBreakdown || {},
    accountThemesSummary: a.accountThemesSummary,
    dedupeKeywords: Array.isArray(a.dedupeKeywords) ? a.dedupeKeywords : [],
    groundingSources: [],
    lastSyncedAt: a.lastSyncedAt,
    createdAt: a.createdAt,
    posts,
  };
}

export function localListSocialAccountAudits(
  userId: number,
  workspaceId: string,
  platform?: SocialAuditPlatform,
): SocialAccountAudit[] {
  const store = readStore();
  return store.socialAccounts
    .filter(
      (a) =>
        a.userId === userId &&
        a.workspaceId === workspaceId &&
        (!platform || a.platform === platform),
    )
    .sort((a, b) => b.lastSyncedAt.localeCompare(a.lastSyncedAt))
    .map((a) => {
      const posts = store.socialPosts
        .filter((p) => p.accountId === a.id)
        .sort((p1, p2) => p2.createdAt.localeCompare(p1.createdAt))
        .map(mapSocialPost);
      return mapSocialAccount(a, posts);
    });
}

export function localGetSocialAccountAudit(
  userId: number,
  workspaceId: string,
  accountId: string,
): SocialAccountAudit | null {
  const store = readStore();
  const acc = store.socialAccounts.find(
    (a) => a.id === accountId && a.userId === userId && a.workspaceId === workspaceId,
  );
  if (!acc) return null;
  const posts = store.socialPosts
    .filter((p) => p.accountId === acc.id)
    .sort((p1, p2) => p2.createdAt.localeCompare(p1.createdAt))
    .map(mapSocialPost);
  return mapSocialAccount(acc, posts);
}

export function localUpsertSocialAccountAudit(
  userId: number,
  workspaceId: string,
  input: {
    platform: SocialAuditPlatform;
    handle: string;
    profileUrl: string;
    displayName: string;
    bio: string;
    followersCount: number | null;
    totalPublicPostsCount: number;
    visibilityStatus: 'public' | 'limited' | 'private';
    privateReason: string | null;
    formatBreakdown: SocialFormatBreakdown;
    accountThemesSummary: string;
    dedupeKeywords: string[];
    posts: Array<{
      postUrl: string | null;
      postType: SocialPostType;
      title: string;
      description: string;
      contentContext: string;
      topics: string[];
      publishedAtLabel: string | null;
      likesCount: number | null;
      commentsCount: number | null;
      sharesCount: number | null;
      viewsCount: number | null;
    }>;
  },
): SocialAccountAudit {
  const store = readStore();
  const now = new Date().toISOString();
  const existing = store.socialAccounts.find(
    (a) =>
      a.userId === userId &&
      a.workspaceId === workspaceId &&
      a.platform === input.platform &&
      a.handle === input.handle,
  );

  let accountId: string;
  if (existing) {
    Object.assign(existing, {
      profileUrl: input.profileUrl,
      displayName: input.displayName,
      bio: input.bio,
      followersCount: input.followersCount,
      totalPublicPostsCount: input.totalPublicPostsCount,
      visibilityStatus: input.visibilityStatus,
      privateReason: input.privateReason,
      formatBreakdown: input.formatBreakdown,
      accountThemesSummary: input.accountThemesSummary,
      dedupeKeywords: input.dedupeKeywords,
      lastSyncedAt: now,
    });
    accountId = existing.id;
    store.socialPosts = store.socialPosts.filter((p) => p.accountId !== accountId);
  } else {
    accountId = crypto.randomUUID();
    store.socialAccounts.push({
      id: accountId,
      userId,
      workspaceId,
      platform: input.platform,
      handle: input.handle,
      profileUrl: input.profileUrl,
      displayName: input.displayName,
      bio: input.bio,
      followersCount: input.followersCount,
      totalPublicPostsCount: input.totalPublicPostsCount,
      visibilityStatus: input.visibilityStatus,
      privateReason: input.privateReason,
      formatBreakdown: input.formatBreakdown,
      accountThemesSummary: input.accountThemesSummary,
      dedupeKeywords: input.dedupeKeywords,
      lastSyncedAt: now,
      createdAt: now,
    });
  }

  for (const p of input.posts) {
    store.socialPosts.push({
      id: crypto.randomUUID(),
      accountId,
      userId,
      workspaceId,
      platform: input.platform,
      postUrl: p.postUrl,
      postType: p.postType,
      title: p.title,
      description: p.description,
      contentContext: p.contentContext,
      topics: p.topics,
      publishedAtLabel: p.publishedAtLabel,
      likesCount: p.likesCount,
      commentsCount: p.commentsCount,
      sharesCount: p.sharesCount,
      viewsCount: p.viewsCount,
      createdAt: now,
    });
  }

  writeStore(store);
  return localGetSocialAccountAudit(userId, workspaceId, accountId)!;
}

export function localAddSocialAccountPost(
  userId: number,
  workspaceId: string,
  accountId: string,
  input: {
    postUrl: string | null;
    postType: SocialPostType;
    title: string;
    description: string;
    contentContext: string;
    topics: string[];
    publishedAtLabel: string | null;
    likesCount: number | null;
    commentsCount: number | null;
    sharesCount: number | null;
    viewsCount: number | null;
  },
) {
  const store = readStore();
  const acc = store.socialAccounts.find(
    (a) => a.id === accountId && a.userId === userId && a.workspaceId === workspaceId,
  );
  if (!acc) return null;

  const now = new Date().toISOString();
  const row: LocalSocialPost = {
    id: crypto.randomUUID(),
    accountId,
    userId,
    workspaceId,
    platform: acc.platform,
    postUrl: input.postUrl,
    postType: input.postType,
    title: input.title,
    description: input.description,
    contentContext: input.contentContext,
    topics: input.topics,
    publishedAtLabel: input.publishedAtLabel,
    likesCount: input.likesCount,
    commentsCount: input.commentsCount,
    sharesCount: input.sharesCount,
    viewsCount: input.viewsCount,
    createdAt: now,
  };
  store.socialPosts.push(row);

  const countForAccount = store.socialPosts.filter((p) => p.accountId === accountId).length;
  acc.totalPublicPostsCount = Math.max(acc.totalPublicPostsCount, countForAccount);
  const currentBreakdown = { ...(acc.formatBreakdown || {}) };
  currentBreakdown[input.postType] = (currentBreakdown[input.postType] || 0) + 1;
  acc.formatBreakdown = currentBreakdown;
  acc.lastSyncedAt = now;

  writeStore(store);
  const updatedAccount = localGetSocialAccountAudit(userId, workspaceId, accountId);
  if (!updatedAccount) return null;
  return { account: updatedAccount, post: mapSocialPost(row) };
}

export function localDeleteSocialAccountAudit(
  userId: number,
  workspaceId: string,
  accountId: string,
) {
  const store = readStore();
  const idx = store.socialAccounts.findIndex(
    (a) => a.id === accountId && a.userId === userId && a.workspaceId === workspaceId,
  );
  if (idx < 0) return null;
  const [removed] = store.socialAccounts.splice(idx, 1);
  store.socialPosts = store.socialPosts.filter((p) => p.accountId !== accountId);
  writeStore(store);
  return { ...removed, lastSyncedAt: toDate(removed.lastSyncedAt), createdAt: toDate(removed.createdAt) };
}

export function localDeleteSocialAccountPost(
  userId: number,
  workspaceId: string,
  accountId: string,
  postId: string,
) {
  const store = readStore();
  const idx = store.socialPosts.findIndex(
    (p) =>
      p.id === postId &&
      p.accountId === accountId &&
      p.userId === userId &&
      p.workspaceId === workspaceId,
  );
  if (idx < 0) return null;
  const [removed] = store.socialPosts.splice(idx, 1);
  writeStore(store);
  return { ...removed, createdAt: toDate(removed.createdAt) };
}
