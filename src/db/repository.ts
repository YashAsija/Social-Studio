import { and, asc, desc, eq } from 'drizzle-orm';
import { db, isDatabaseConfigured } from './index.ts';
import {
  localAddSocialAccountPost,
  localCreateBrandAsset,
  localCreateContentProject,
  localCreatePerformancePrediction,
  localCreatePostAnalytics,
  localCreateSocialPublishLog,
  localCreateWorkspace,
  localDeleteBrandAsset,
  localDeleteContentProject,
  localDeleteSocialAccountAudit,
  localDeleteSocialAccountPost,
  localDeleteWorkspace,
  localEnsureUserHasDefaultWorkspace,
  localGetContentProject,
  localGetOrCreateUser,
  localGetSocialAccountAudit,
  localGetWorkspace,
  localListBrandAssets,
  localListContentProjects,
  localListPerformancePredictions,
  localListPersonaActivityLogs,
  localListPostAnalytics,
  localListSocialAccountAudits,
  localListSocialPublishLogs,
  localListUsers,
  localListWorkspaces,
  localUpdateBrandAsset,
  localUpdateContentProject,
  localUpdateWorkspace,
  localUpsertPersonaActivityLog,
  localUpsertSocialAccountAudit,
} from './localStore.ts';
import {
  brandAssets,
  brandWorkspaces,
  contentProjects,
  performancePredictions,
  personaActivityLogs,
  postAnalytics,
  socialAccountAudits,
  socialAccountPosts,
  socialPublishLogs,
  users,
} from './schema.ts';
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

function dbError(label: string, error: unknown): never {
  console.error(`[DB] ${label}:`, error);
  throw new Error('Database operation failed. Please try again.', { cause: error });
}

const userHasWorkspaceIds = new Set<number>();
const userCache = new Map<
  string,
  {
    user: typeof users.$inferSelect;
    expiresAt: number;
  }
>();
const USER_CACHE_TTL_MS = 5 * 60 * 1000;

export async function getOrCreateUser(uid: string, email: string, displayName?: string | null) {
  if (!isDatabaseConfigured()) return localGetOrCreateUser(uid, email, displayName);
  const normalizedDisplay = displayName ?? null;
  const cached = userCache.get(uid);
  if (
    cached &&
    cached.expiresAt > Date.now() &&
    cached.user.email === email &&
    cached.user.displayName === normalizedDisplay
  ) {
    return cached.user;
  }

  try {
    const existing = await db
      .select()
      .from(users)
      .where(eq(users.uid, uid))
      .limit(1);

    if (
      existing[0] &&
      existing[0].email === email &&
      existing[0].displayName === normalizedDisplay
    ) {
      userCache.set(uid, { user: existing[0], expiresAt: Date.now() + USER_CACHE_TTL_MS });
      return existing[0];
    }

    const result = await db
      .insert(users)
      .values({
        uid,
        email,
        displayName: normalizedDisplay,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          displayName: normalizedDisplay,
        },
      })
      .returning();

    if (result[0]) {
      userCache.set(uid, { user: result[0], expiresAt: Date.now() + USER_CACHE_TTL_MS });
    }
    return result[0];
  } catch (error) {
    userCache.delete(uid);
    dbError('getOrCreateUser', error);
  }
}

export async function listUsers() {
  if (!isDatabaseConfigured()) return localListUsers();
  try {
    return await db
      .select({
        uid: users.uid,
        email: users.email,
        displayName: users.displayName,
        createdAt: users.createdAt,
      })
      .from(users)
      .orderBy(asc(users.createdAt));
  } catch (error) {
    dbError('listUsers', error);
  }
}

export interface CreateWorkspaceInput {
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
}

export async function listWorkspaces(userId: number) {
  if (!isDatabaseConfigured()) return localListWorkspaces(userId);
  try {
    return await db
      .select()
      .from(brandWorkspaces)
      .where(eq(brandWorkspaces.userId, userId))
      .orderBy(asc(brandWorkspaces.createdAt));
  } catch (error) {
    dbError('listWorkspaces', error);
  }
}

export async function getWorkspace(userId: number, workspaceId: string) {
  if (!isDatabaseConfigured()) return localGetWorkspace(userId, workspaceId);
  try {
    const [row] = await db
      .select()
      .from(brandWorkspaces)
      .where(and(eq(brandWorkspaces.id, workspaceId), eq(brandWorkspaces.userId, userId)))
      .limit(1);
    return row ?? null;
  } catch (error) {
    dbError('getWorkspace', error);
  }
}

export async function createWorkspace(userId: number, input: CreateWorkspaceInput) {
  if (!isDatabaseConfigured()) return localCreateWorkspace(userId, input);
  try {
    const cleanPillars =
      input.contentPillars && input.contentPillars.length > 0
        ? input.contentPillars
        : DEFAULT_CONTENT_PILLARS;
    const cleanPersonas =
      input.targetPersonas && input.targetPersonas.length > 0
        ? input.targetPersonas
        : DEFAULT_TARGET_PERSONAS;

    const [created] = await db
      .insert(brandWorkspaces)
      .values({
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
      })
      .returning();

    if (created) {
      // Seed royalty-free synth audio stems & baseline persona scheduling windows for this project
      await db.insert(brandAssets).values(
        STARTER_AUDIO_ASSETS.map((asset) => ({
          userId,
          workspaceId: created.id,
          name: asset.name,
          assetType: asset.assetType,
          tag: asset.tag,
          fileUrl: asset.fileUrl,
          metadata: asset.metadata,
        })),
      );

      const defaultActivity = buildDefaultActivityWindowsForPersonas(cleanPersonas);
      if (defaultActivity.length > 0) {
        await db.insert(personaActivityLogs).values(
          defaultActivity.map((entry) => ({
            userId,
            workspaceId: created.id,
            targetPersona: entry.targetPersona,
            platform: entry.platform,
            dayOfWeek: entry.dayOfWeek,
            hourOfDay: entry.hourOfDay,
            activityScore: entry.activityScore,
            sampleSize: entry.sampleSize,
          })),
        );
      }

      userHasWorkspaceIds.add(userId);
    }

    return created;
  } catch (error) {
    dbError('createWorkspace', error);
  }
}

export async function ensureUserHasDefaultWorkspace(userId: number) {
  if (!isDatabaseConfigured()) return localEnsureUserHasDefaultWorkspace(userId);
  if (userHasWorkspaceIds.has(userId)) {
    const existing = await listWorkspaces(userId);
    if (existing.length > 0) return existing;
    userHasWorkspaceIds.delete(userId);
  }

  const existing = await listWorkspaces(userId);
  if (existing.length > 0) {
    userHasWorkspaceIds.add(userId);
    return existing;
  }

  const starter = await createWorkspace(userId, {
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

export async function updateWorkspace(
  userId: number,
  workspaceId: string,
  patch: Partial<CreateWorkspaceInput>,
) {
  if (!isDatabaseConfigured()) return localUpdateWorkspace(userId, workspaceId, patch);
  try {
    const [updated] = await db
      .update(brandWorkspaces)
      .set({
        ...patch,
        updatedAt: new Date(),
      })
      .where(and(eq(brandWorkspaces.id, workspaceId), eq(brandWorkspaces.userId, userId)))
      .returning();

    if (updated && patch.targetPersonas && patch.targetPersonas.length > 0) {
      const existingLogs = await db
        .select({ targetPersona: personaActivityLogs.targetPersona })
        .from(personaActivityLogs)
        .where(
          and(
            eq(personaActivityLogs.userId, userId),
            eq(personaActivityLogs.workspaceId, workspaceId),
          ),
        );
      const existingPersonaSet = new Set(existingLogs.map((l) => l.targetPersona));
      const newPersonas = patch.targetPersonas.filter((p) => !existingPersonaSet.has(p));
      if (newPersonas.length > 0) {
        const newWindows = buildDefaultActivityWindowsForPersonas(newPersonas);
        if (newWindows.length > 0) {
          await db.insert(personaActivityLogs).values(
            newWindows.map((entry) => ({
              userId,
              workspaceId,
              targetPersona: entry.targetPersona,
              platform: entry.platform,
              dayOfWeek: entry.dayOfWeek,
              hourOfDay: entry.hourOfDay,
              activityScore: entry.activityScore,
              sampleSize: entry.sampleSize,
            })),
          );
        }
      }
    }

    return updated ?? null;
  } catch (error) {
    dbError('updateWorkspace', error);
  }
}

export async function deleteWorkspace(userId: number, workspaceId: string) {
  if (!isDatabaseConfigured()) return localDeleteWorkspace(userId, workspaceId);
  try {
    const [deleted] = await db
      .delete(brandWorkspaces)
      .where(and(eq(brandWorkspaces.id, workspaceId), eq(brandWorkspaces.userId, userId)))
      .returning();
    userHasWorkspaceIds.delete(userId);
    return deleted ?? null;
  } catch (error) {
    dbError('deleteWorkspace', error);
  }
}

export async function listBrandAssets(
  userId: number,
  workspaceId: string,
  assetType?: string,
) {
  if (!isDatabaseConfigured()) return localListBrandAssets(userId, workspaceId, assetType);
  try {
    const conditions = assetType
      ? and(
          eq(brandAssets.userId, userId),
          eq(brandAssets.workspaceId, workspaceId),
          eq(brandAssets.assetType, assetType),
        )
      : and(eq(brandAssets.userId, userId), eq(brandAssets.workspaceId, workspaceId));

    return await db
      .select()
      .from(brandAssets)
      .where(conditions)
      .orderBy(desc(brandAssets.createdAt));
  } catch (error) {
    dbError('listBrandAssets', error);
  }
}

export async function createBrandAsset(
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
  if (!isDatabaseConfigured()) return localCreateBrandAsset(userId, workspaceId, input);
  try {
    const [row] = await db
      .insert(brandAssets)
      .values({
        userId,
        workspaceId,
        name: input.name,
        assetType: input.assetType,
        tag: input.tag,
        fileUrl: input.fileUrl,
        metadata: input.metadata ?? {},
      })
      .returning();
    return row;
  } catch (error) {
    dbError('createBrandAsset', error);
  }
}

export async function updateBrandAsset(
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
  if (!isDatabaseConfigured()) return localUpdateBrandAsset(userId, workspaceId, assetId, patch);
  try {
    const [row] = await db
      .update(brandAssets)
      .set(patch)
      .where(
        and(
          eq(brandAssets.id, assetId),
          eq(brandAssets.userId, userId),
          eq(brandAssets.workspaceId, workspaceId),
        ),
      )
      .returning();
    return row ?? null;
  } catch (error) {
    dbError('updateBrandAsset', error);
  }
}

export async function deleteBrandAsset(
  userId: number,
  workspaceId: string,
  assetId: string,
) {
  if (!isDatabaseConfigured()) return localDeleteBrandAsset(userId, workspaceId, assetId);
  try {
    const [row] = await db
      .delete(brandAssets)
      .where(
        and(
          eq(brandAssets.id, assetId),
          eq(brandAssets.userId, userId),
          eq(brandAssets.workspaceId, workspaceId),
        ),
      )
      .returning();
    return row ?? null;
  } catch (error) {
    dbError('deleteBrandAsset', error);
  }
}

export async function listContentProjects(
  userId: number,
  workspaceId: string,
  status?: string,
) {
  if (!isDatabaseConfigured()) return localListContentProjects(userId, workspaceId, status);
  try {
    const conditions = status
      ? and(
          eq(contentProjects.userId, userId),
          eq(contentProjects.workspaceId, workspaceId),
          eq(contentProjects.status, status),
        )
      : and(
          eq(contentProjects.userId, userId),
          eq(contentProjects.workspaceId, workspaceId),
        );

    return await db
      .select()
      .from(contentProjects)
      .where(conditions)
      .orderBy(desc(contentProjects.updatedAt));
  } catch (error) {
    dbError('listContentProjects', error);
  }
}

export async function getContentProject(
  userId: number,
  workspaceId: string,
  projectId: string,
) {
  if (!isDatabaseConfigured()) return localGetContentProject(userId, workspaceId, projectId);
  try {
    const [row] = await db
      .select()
      .from(contentProjects)
      .where(
        and(
          eq(contentProjects.id, projectId),
          eq(contentProjects.userId, userId),
          eq(contentProjects.workspaceId, workspaceId),
        ),
      )
      .limit(1);
    return row ?? null;
  } catch (error) {
    dbError('getContentProject', error);
  }
}

export async function createContentProject(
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
  if (!isDatabaseConfigured()) return localCreateContentProject(userId, workspaceId, input);
  try {
    const [row] = await db
      .insert(contentProjects)
      .values({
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
        scheduledFor: input.scheduledFor ?? null,
      })
      .returning();
    return row;
  } catch (error) {
    dbError('createContentProject', error);
  }
}

export async function updateContentProject(
  userId: number,
  workspaceId: string,
  projectId: string,
  patch: Partial<{
    title: string;
    format: ProjectFormat;
    contentPillar: ContentPillar;
    targetPersona: TargetPersona;
    blueprintJson: ProductionBlueprint;
    voiceoverUrl: string | null;
    wordTimestamps: WordTimestamp[];
    renderedMediaUrls: string[];
    socialCopy: SocialCopy;
    status: ProjectStatus;
    scheduledFor: Date | null;
  }>,
) {
  if (!isDatabaseConfigured()) return localUpdateContentProject(userId, workspaceId, projectId, patch);
  try {
    const [row] = await db
      .update(contentProjects)
      .set({
        ...patch,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(contentProjects.id, projectId),
          eq(contentProjects.userId, userId),
          eq(contentProjects.workspaceId, workspaceId),
        ),
      )
      .returning();
    return row ?? null;
  } catch (error) {
    dbError('updateContentProject', error);
  }
}

export async function deleteContentProject(
  userId: number,
  workspaceId: string,
  projectId: string,
) {
  if (!isDatabaseConfigured()) return localDeleteContentProject(userId, workspaceId, projectId);
  try {
    const [row] = await db
      .delete(contentProjects)
      .where(
        and(
          eq(contentProjects.id, projectId),
          eq(contentProjects.userId, userId),
          eq(contentProjects.workspaceId, workspaceId),
        ),
      )
      .returning();
    return row ?? null;
  } catch (error) {
    dbError('deleteContentProject', error);
  }
}

export async function listPostAnalytics(userId: number, workspaceId: string) {
  if (!isDatabaseConfigured()) return localListPostAnalytics(userId, workspaceId);
  try {
    return await db
      .select({
        id: postAnalytics.id,
        workspaceId: postAnalytics.workspaceId,
        projectId: postAnalytics.projectId,
        projectTitle: contentProjects.title,
        contentPillar: contentProjects.contentPillar,
        targetPersona: contentProjects.targetPersona,
        platform: postAnalytics.platform,
        views: postAnalytics.views,
        saves: postAnalytics.saves,
        shares: postAnalytics.shares,
        linkClicks: postAnalytics.linkClicks,
        notes: postAnalytics.notes,
        recordedAt: postAnalytics.recordedAt,
      })
      .from(postAnalytics)
      .innerJoin(contentProjects, eq(postAnalytics.projectId, contentProjects.id))
      .where(
        and(
          eq(postAnalytics.userId, userId),
          eq(postAnalytics.workspaceId, workspaceId),
        ),
      )
      .orderBy(desc(postAnalytics.recordedAt));
  } catch (error) {
    dbError('listPostAnalytics', error);
  }
}

export async function createPostAnalytics(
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
  if (!isDatabaseConfigured()) return localCreatePostAnalytics(userId, workspaceId, input);
  try {
    const owned = await getContentProject(userId, workspaceId, input.projectId);
    if (!owned) {
      return null;
    }

    const [row] = await db
      .insert(postAnalytics)
      .values({
        userId,
        workspaceId,
        projectId: input.projectId,
        platform: input.platform,
        views: Math.max(0, Math.floor(input.views)),
        saves: Math.max(0, Math.floor(input.saves)),
        shares: Math.max(0, Math.floor(input.shares)),
        linkClicks: Math.max(0, Math.floor(input.linkClicks)),
        notes: input.notes ?? null,
      })
      .returning();
    return row;
  } catch (error) {
    dbError('createPostAnalytics', error);
  }
}

export async function listPersonaActivityLogs(
  userId: number,
  workspaceId: string,
  targetPersona?: string,
  platform?: string,
) {
  if (!isDatabaseConfigured()) {
    return localListPersonaActivityLogs(userId, workspaceId, targetPersona, platform);
  }
  try {
    const conditions = [
      eq(personaActivityLogs.userId, userId),
      eq(personaActivityLogs.workspaceId, workspaceId),
    ];
    if (targetPersona) conditions.push(eq(personaActivityLogs.targetPersona, targetPersona));
    if (platform) conditions.push(eq(personaActivityLogs.platform, platform));

    return await db
      .select()
      .from(personaActivityLogs)
      .where(and(...conditions))
      .orderBy(desc(personaActivityLogs.activityScore));
  } catch (error) {
    dbError('listPersonaActivityLogs', error);
  }
}

export async function upsertPersonaActivityLog(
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
  if (!isDatabaseConfigured()) return localUpsertPersonaActivityLog(userId, workspaceId, input);
  try {
    const existing = await db
      .select()
      .from(personaActivityLogs)
      .where(
        and(
          eq(personaActivityLogs.userId, userId),
          eq(personaActivityLogs.workspaceId, workspaceId),
          eq(personaActivityLogs.targetPersona, input.targetPersona),
          eq(personaActivityLogs.platform, input.platform),
          eq(personaActivityLogs.dayOfWeek, input.dayOfWeek),
          eq(personaActivityLogs.hourOfDay, input.hourOfDay),
        ),
      )
      .limit(1);

    const score = Math.min(100, Math.max(1, Math.round(input.activityScore)));
    const sample = Math.max(1, Math.round(input.sampleSize ?? 120));

    if (existing[0]) {
      const [updated] = await db
        .update(personaActivityLogs)
        .set({
          activityScore: score,
          sampleSize: sample,
          updatedAt: new Date(),
        })
        .where(eq(personaActivityLogs.id, existing[0].id))
        .returning();
      return updated;
    }

    const [created] = await db
      .insert(personaActivityLogs)
      .values({
        userId,
        workspaceId,
        targetPersona: input.targetPersona,
        platform: input.platform,
        dayOfWeek: input.dayOfWeek,
        hourOfDay: input.hourOfDay,
        activityScore: score,
        sampleSize: sample,
      })
      .returning();
    return created;
  } catch (error) {
    dbError('upsertPersonaActivityLog', error);
  }
}

export async function listSocialPublishLogs(
  userId: number,
  workspaceId: string,
  projectId?: string,
) {
  if (!isDatabaseConfigured()) return localListSocialPublishLogs(userId, workspaceId, projectId);
  try {
    const cond = projectId
      ? and(
          eq(socialPublishLogs.userId, userId),
          eq(socialPublishLogs.workspaceId, workspaceId),
          eq(socialPublishLogs.projectId, projectId),
        )
      : and(
          eq(socialPublishLogs.userId, userId),
          eq(socialPublishLogs.workspaceId, workspaceId),
        );

    return await db
      .select({
        id: socialPublishLogs.id,
        workspaceId: socialPublishLogs.workspaceId,
        projectId: socialPublishLogs.projectId,
        projectTitle: contentProjects.title,
        platform: socialPublishLogs.platform,
        dispatchMode: socialPublishLogs.dispatchMode,
        status: socialPublishLogs.status,
        externalPostId: socialPublishLogs.externalPostId,
        message: socialPublishLogs.message,
        dispatchedAt: socialPublishLogs.dispatchedAt,
      })
      .from(socialPublishLogs)
      .innerJoin(contentProjects, eq(socialPublishLogs.projectId, contentProjects.id))
      .where(cond)
      .orderBy(desc(socialPublishLogs.dispatchedAt))
      .limit(40);
  } catch (error) {
    dbError('listSocialPublishLogs', error);
  }
}

export async function createSocialPublishLog(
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
  if (!isDatabaseConfigured()) return localCreateSocialPublishLog(userId, workspaceId, input);
  try {
    const owned = await getContentProject(userId, workspaceId, input.projectId);
    if (!owned) return null;

    const [row] = await db
      .insert(socialPublishLogs)
      .values({
        userId,
        workspaceId,
        projectId: input.projectId,
        platform: input.platform,
        dispatchMode: input.dispatchMode,
        status: input.status,
        externalPostId: input.externalPostId,
        message: input.message,
      })
      .returning();
    return row;
  } catch (error) {
    dbError('createSocialPublishLog', error);
  }
}

export async function listPerformancePredictions(
  userId: number,
  workspaceId: string,
  projectId?: string,
) {
  if (!isDatabaseConfigured()) return localListPerformancePredictions(userId, workspaceId, projectId);
  try {
    const cond = projectId
      ? and(
          eq(performancePredictions.userId, userId),
          eq(performancePredictions.workspaceId, workspaceId),
          eq(performancePredictions.projectId, projectId),
        )
      : and(
          eq(performancePredictions.userId, userId),
          eq(performancePredictions.workspaceId, workspaceId),
        );

    return await db
      .select()
      .from(performancePredictions)
      .where(cond)
      .orderBy(desc(performancePredictions.createdAt))
      .limit(20);
  } catch (error) {
    dbError('listPerformancePredictions', error);
  }
}

export async function createPerformancePrediction(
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
  if (!isDatabaseConfigured()) return localCreatePerformancePrediction(userId, workspaceId, input);
  try {
    const owned = await getContentProject(userId, workspaceId, input.projectId);
    if (!owned) return null;

    const [row] = await db
      .insert(performancePredictions)
      .values({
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
      })
      .returning();
    return row;
  } catch (error) {
    dbError('createPerformancePrediction', error);
  }
}

export interface UpsertSocialAccountAuditInput {
  platform: SocialAuditPlatform;
  profileUrl: string;
  handle: string;
  displayName: string;
  bio: string;
  visibilityStatus: 'public' | 'private' | 'limited';
  followersCount: number | null;
  totalPublicPostsCount: number;
  formatBreakdown: SocialFormatBreakdown;
  accountThemesSummary: string;
  dedupeKeywords: string[];
  groundingSources: Array<{ title: string; uri: string }>;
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
    metricsVisibility: 'visible' | 'partial' | 'hidden';
    sourceMethod?: 'account_scan' | 'post_link';
  }>;
}

function mapPostRow(row: typeof socialAccountPosts.$inferSelect): SocialAccountPost {
  return {
    id: row.id,
    accountId: row.accountId,
    workspaceId: row.workspaceId,
    platform: row.platform as SocialAuditPlatform,
    postUrl: row.postUrl,
    postType: row.postType as SocialPostType,
    title: row.title,
    description: row.description,
    contentContext: row.contentContext,
    topics: Array.isArray(row.topics) ? row.topics : [],
    publishedAtLabel: row.publishedAtLabel,
    likesCount: row.likesCount,
    commentsCount: row.commentsCount,
    sharesCount: row.sharesCount,
    viewsCount: row.viewsCount,
    metricsVisibility: row.metricsVisibility as 'visible' | 'partial' | 'hidden',
    sourceMethod: (row.sourceMethod === 'post_link' ? 'post_link' : 'account_scan') as
      | 'account_scan'
      | 'post_link',
    createdAt: row.createdAt.toISOString(),
  };
}

function mapAccountRow(
  row: typeof socialAccountAudits.$inferSelect,
  posts: SocialAccountPost[],
): SocialAccountAudit {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    platform: row.platform as SocialAuditPlatform,
    profileUrl: row.profileUrl,
    handle: row.handle,
    displayName: row.displayName,
    bio: row.bio,
    visibilityStatus: row.visibilityStatus as 'public' | 'private' | 'limited',
    followersCount: row.followersCount,
    totalPublicPostsCount: row.totalPublicPostsCount,
    analyzedPostsCount: posts.length,
    formatBreakdown: row.formatBreakdown,
    accountThemesSummary: row.accountThemesSummary,
    dedupeKeywords: Array.isArray(row.dedupeKeywords) ? row.dedupeKeywords : [],
    groundingSources: Array.isArray(row.groundingSources) ? row.groundingSources : [],
    lastSyncedAt: row.lastSyncedAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    posts,
  };
}

export async function listSocialAccountAudits(
  userId: number,
  workspaceId: string,
  platform?: SocialAuditPlatform,
): Promise<SocialAccountAudit[]> {
  if (!isDatabaseConfigured()) return localListSocialAccountAudits(userId, workspaceId, platform);
  try {
    const cond = platform
      ? and(
          eq(socialAccountAudits.userId, userId),
          eq(socialAccountAudits.workspaceId, workspaceId),
          eq(socialAccountAudits.platform, platform),
        )
      : and(
          eq(socialAccountAudits.userId, userId),
          eq(socialAccountAudits.workspaceId, workspaceId),
        );

    const accounts = await db
      .select()
      .from(socialAccountAudits)
      .where(cond)
      .orderBy(desc(socialAccountAudits.lastSyncedAt));

    if (accounts.length === 0) return [];

    const postsRows = await db
      .select()
      .from(socialAccountPosts)
      .where(
        and(
          eq(socialAccountPosts.userId, userId),
          eq(socialAccountPosts.workspaceId, workspaceId),
        ),
      )
      .orderBy(desc(socialAccountPosts.createdAt));

    const byAccount = new Map<string, SocialAccountPost[]>();
    for (const p of postsRows) {
      const mapped = mapPostRow(p);
      const list = byAccount.get(p.accountId) ?? [];
      list.push(mapped);
      byAccount.set(p.accountId, list);
    }

    return accounts.map((acc) => mapAccountRow(acc, byAccount.get(acc.id) ?? []));
  } catch (error) {
    dbError('listSocialAccountAudits', error);
  }
}

export async function getSocialAccountAudit(
  userId: number,
  workspaceId: string,
  accountId: string,
): Promise<SocialAccountAudit | null> {
  if (!isDatabaseConfigured()) return localGetSocialAccountAudit(userId, workspaceId, accountId);
  try {
    const [acc] = await db
      .select()
      .from(socialAccountAudits)
      .where(
        and(
          eq(socialAccountAudits.id, accountId),
          eq(socialAccountAudits.userId, userId),
          eq(socialAccountAudits.workspaceId, workspaceId),
        ),
      )
      .limit(1);

    if (!acc) return null;

    const postsRows = await db
      .select()
      .from(socialAccountPosts)
      .where(
        and(
          eq(socialAccountPosts.accountId, acc.id),
          eq(socialAccountPosts.userId, userId),
          eq(socialAccountPosts.workspaceId, workspaceId),
        ),
      )
      .orderBy(desc(socialAccountPosts.createdAt));

    return mapAccountRow(acc, postsRows.map(mapPostRow));
  } catch (error) {
    dbError('getSocialAccountAudit', error);
  }
}

export async function upsertSocialAccountAudit(
  userId: number,
  workspaceId: string,
  input: UpsertSocialAccountAuditInput,
): Promise<SocialAccountAudit> {
  if (!isDatabaseConfigured()) {
    return localUpsertSocialAccountAudit(userId, workspaceId, { ...input, privateReason: null });
  }
  try {
    const existing = await db
      .select()
      .from(socialAccountAudits)
      .where(
        and(
          eq(socialAccountAudits.userId, userId),
          eq(socialAccountAudits.workspaceId, workspaceId),
          eq(socialAccountAudits.platform, input.platform),
          eq(socialAccountAudits.handle, input.handle.toLowerCase()),
        ),
      )
      .limit(1);

    let accountRow: typeof socialAccountAudits.$inferSelect;

    if (existing[0]) {
      const [updated] = await db
        .update(socialAccountAudits)
        .set({
          profileUrl: input.profileUrl,
          displayName: input.displayName,
          bio: input.bio,
          visibilityStatus: input.visibilityStatus,
          followersCount: input.followersCount,
          totalPublicPostsCount: input.totalPublicPostsCount,
          formatBreakdown: input.formatBreakdown,
          accountThemesSummary: input.accountThemesSummary,
          dedupeKeywords: input.dedupeKeywords,
          groundingSources: input.groundingSources,
          lastSyncedAt: new Date(),
        })
        .where(eq(socialAccountAudits.id, existing[0].id))
        .returning();
      accountRow = updated;

      // Replace previous account_scan posts while preserving manually added single-post link extractions
      await db
        .delete(socialAccountPosts)
        .where(
          and(
            eq(socialAccountPosts.accountId, accountRow.id),
            eq(socialAccountPosts.sourceMethod, 'account_scan'),
          ),
        );
    } else {
      const [created] = await db
        .insert(socialAccountAudits)
        .values({
          userId,
          workspaceId,
          platform: input.platform,
          profileUrl: input.profileUrl,
          handle: input.handle.toLowerCase(),
          displayName: input.displayName,
          bio: input.bio,
          visibilityStatus: input.visibilityStatus,
          followersCount: input.followersCount,
          totalPublicPostsCount: input.totalPublicPostsCount,
          formatBreakdown: input.formatBreakdown,
          accountThemesSummary: input.accountThemesSummary,
          dedupeKeywords: input.dedupeKeywords,
          groundingSources: input.groundingSources,
        })
        .returning();
      accountRow = created;
    }

    if (input.posts.length > 0) {
      await db.insert(socialAccountPosts).values(
        input.posts.map((p) => ({
          accountId: accountRow.id,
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
          metricsVisibility: p.metricsVisibility,
          sourceMethod: p.sourceMethod ?? 'account_scan',
        })),
      );
    }

    const hydrated = await getSocialAccountAudit(userId, workspaceId, accountRow.id);
    if (!hydrated) {
      throw new Error('Failed to load saved social account audit.');
    }
    return hydrated;
  } catch (error) {
    dbError('upsertSocialAccountAudit', error);
  }
}

export async function addSocialAccountPost(
  userId: number,
  workspaceId: string,
  accountId: string,
  post: {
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
    metricsVisibility: 'visible' | 'partial' | 'hidden';
    sourceMethod?: 'account_scan' | 'post_link';
  },
): Promise<{ account: SocialAccountAudit; post: SocialAccountPost } | null> {
  if (!isDatabaseConfigured()) return localAddSocialAccountPost(userId, workspaceId, accountId, post);
  try {
    const account = await getSocialAccountAudit(userId, workspaceId, accountId);
    if (!account) return null;

    const [inserted] = await db
      .insert(socialAccountPosts)
      .values({
        accountId: account.id,
        userId,
        workspaceId,
        platform: account.platform,
        postUrl: post.postUrl,
        postType: post.postType,
        title: post.title,
        description: post.description,
        contentContext: post.contentContext,
        topics: post.topics,
        publishedAtLabel: post.publishedAtLabel,
        likesCount: post.likesCount,
        commentsCount: post.commentsCount,
        sharesCount: post.sharesCount,
        viewsCount: post.viewsCount,
        metricsVisibility: post.metricsVisibility,
        sourceMethod: post.sourceMethod ?? 'post_link',
      })
      .returning();

    // Update account breakdown, totalPublicPostsCount if needed, and dedupeKeywords
    const nextBreakdown: SocialFormatBreakdown = { ...account.formatBreakdown };
    const key = post.postType in nextBreakdown ? post.postType : 'other';
    nextBreakdown[key] = (nextBreakdown[key] || 0) + 1;

    const nextKeywords = Array.from(
      new Set([...account.dedupeKeywords, ...post.topics].map((k) => k.trim()).filter(Boolean)),
    ).slice(0, 40);

    const nextTotal = Math.max(account.totalPublicPostsCount, account.posts.length + 1);

    await db
      .update(socialAccountAudits)
      .set({
        totalPublicPostsCount: nextTotal,
        formatBreakdown: nextBreakdown,
        dedupeKeywords: nextKeywords,
        lastSyncedAt: new Date(),
      })
      .where(eq(socialAccountAudits.id, account.id));

    const refreshed = await getSocialAccountAudit(userId, workspaceId, account.id);
    if (!refreshed) return null;

    return {
      account: refreshed,
      post: mapPostRow(inserted),
    };
  } catch (error) {
    dbError('addSocialAccountPost', error);
  }
}

export async function deleteSocialAccountAudit(
  userId: number,
  workspaceId: string,
  accountId: string,
) {
  if (!isDatabaseConfigured()) return localDeleteSocialAccountAudit(userId, workspaceId, accountId);
  try {
    const [deleted] = await db
      .delete(socialAccountAudits)
      .where(
        and(
          eq(socialAccountAudits.id, accountId),
          eq(socialAccountAudits.userId, userId),
          eq(socialAccountAudits.workspaceId, workspaceId),
        ),
      )
      .returning();
    return deleted ?? null;
  } catch (error) {
    dbError('deleteSocialAccountAudit', error);
  }
}

export async function deleteSocialAccountPost(
  userId: number,
  workspaceId: string,
  accountId: string,
  postId: string,
) {
  if (!isDatabaseConfigured()) {
    return localDeleteSocialAccountPost(userId, workspaceId, accountId, postId);
  }
  try {
    const [deleted] = await db
      .delete(socialAccountPosts)
      .where(
        and(
          eq(socialAccountPosts.id, postId),
          eq(socialAccountPosts.accountId, accountId),
          eq(socialAccountPosts.userId, userId),
          eq(socialAccountPosts.workspaceId, workspaceId),
        ),
      )
      .returning();
    return deleted ?? null;
  } catch (error) {
    dbError('deleteSocialAccountPost', error);
  }
}

