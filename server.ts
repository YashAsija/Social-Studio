import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import { createPool, isDatabaseConfigured } from './src/db/index.ts';
import {
  addSocialAccountPost,
  createBrandAsset,
  createContentProject,
  createPerformancePrediction,
  createPostAnalytics,
  createSocialPublishLog,
  createWorkspace,
  deleteBrandAsset,
  deleteContentProject,
  deleteSocialAccountAudit,
  deleteSocialAccountPost,
  deleteWorkspace,
  ensureUserHasDefaultWorkspace,
  getContentProject,
  getOrCreateUser,
  getSocialAccountAudit,
  getWorkspace,
  listBrandAssets,
  listContentProjects,
  listPerformancePredictions,
  listPersonaActivityLogs,
  listPostAnalytics,
  listSocialAccountAudits,
  listSocialPublishLogs,
  listUsers,
  listWorkspaces,
  updateBrandAsset,
  updateContentProject,
  updateWorkspace,
  upsertPersonaActivityLog,
  upsertSocialAccountAudit,
  type CreateWorkspaceInput,
} from './src/db/repository.ts';
import {
  buildWordTimestampsForScenes,
  generateProductionBlueprint,
  generateStrategySuggestions,
  predictPostPerformance,
  remixViralHook,
  synthesizeVoiceover,
  synthesizeVoicePreview,
  type UploadedUiImage,
  type WorkspacePromptContext,
} from './src/services/aiDirector.ts';
import {
  ALLOWED_PREBUILT_VOICES,
  BG_MUSIC_PRESETS,
  DEFAULT_MUSIC_SETTINGS,
  DEFAULT_VIDEO_SETTINGS,
  DEFAULT_VOICE_SETTINGS,
  VIDEO_ASPECT_RATIOS,
  VIDEO_QUALITY_PRESETS,
  VOICE_EMOTION_TONES,
  VOICE_LANGUAGES,
  VOICE_PITCH_OPTIONS,
  pitchCategoryFromSemitones,
  semitonesFromPitchCategory,
} from './src/lib/studioMediaPresets.ts';
import {
  computeOptimalSlots,
  dispatchProjectToPlatformApi,
  formatHourLabel,
  getSocialPlatformStatuses,
} from './src/services/socialPublisher.ts';
import {
  extractBrandIdentityFromFile,
  extractBrandIdentityFromWebsite,
} from './src/services/brandExtractor.ts';
import {
  extractPublicSocialAccount,
  extractSinglePublicSocialPost,
  PrivateSocialAccountError,
} from './src/services/socialAccountExtractor.ts';
import {
  ALLOWED_SOCIAL_AUDIT_PLATFORMS,
  buildAntiDuplicationPromptContext,
  computeDuplicacyAgainstHistory,
} from './src/lib/socialAuditUtils.ts';
import type {
  AssetType,
  BgMusicSettings,
  ContentPillar,
  ContentProject,
  PersonaActivityLog,
  PrebuiltVoiceName,
  ProjectFormat,
  ProjectStatus,
  SocialAuditPlatform,
  SocialPlatform,
  TargetPersona,
  VideoAspectRatio,
  VideoQuality,
  VideoSettings,
  VoiceEmotionTone,
  VoiceLanguage,
  VoicePitch,
  VoiceSettings,
} from './src/types/studio.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_FORMATS = new Set<ProjectFormat>([
  'reel',
  'carousel',
  'single_post',
  'omnichannel_pack',
]);

const ALLOWED_ASSET_TYPES = new Set<AssetType>([
  'logo',
  'character_pose',
  'ui_screenshot',
  'screen_recording',
  'audio_track',
  'link',
  'text_note',
  'document',
]);

const ALLOWED_STATUSES = new Set<ProjectStatus>([
  'suggested',
  'draft',
  'approved',
  'scheduled',
  'published',
]);

const ALLOWED_PLATFORMS = new Set(['Instagram', 'LinkedIn', 'X', 'Facebook']);

const MAX_DATA_URL_LENGTH = 15 * 1024 * 1024; // ~10MB binary base64-encoded
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isValidUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value.trim());
}

function isSafeAssetUrl(url: string): boolean {
  if (typeof url !== 'string' || !url.trim()) return false;
  const trimmed = url.trim();
  if (trimmed.length > MAX_DATA_URL_LENGTH) return false;
  if (trimmed.startsWith('/src/assets/')) return true;
  if (trimmed.startsWith('synth://')) return true;
  if (trimmed === 'inline://text' || trimmed === 'inline://markdown') return true;
  if (/^data:/i.test(trimmed)) {
    if (/^data:(text\/html|application\/xhtml\+xml)/i.test(trimmed)) return false;
    return /^data:([a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*)?(;[a-z0-9=._-]+)*;base64,[a-z0-9+/=\s]+$/i.test(
      trimmed,
    );
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function isSafeImageOnlyUrl(url: string): boolean {
  if (typeof url !== 'string' || !url.trim()) return false;
  const trimmed = url.trim();
  if (trimmed.length > MAX_DATA_URL_LENGTH) return false;
  if (/^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,[a-z0-9+/=\s]+$/i.test(trimmed)) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

const ALLOWED_VOICE_LANGUAGES = new Set<VoiceLanguage>(VOICE_LANGUAGES.map((l) => l.id));
const ALLOWED_VOICE_PITCHES = new Set<VoicePitch>(VOICE_PITCH_OPTIONS.map((p) => p.id));
const ALLOWED_VOICE_EMOTIONS = new Set<VoiceEmotionTone>(VOICE_EMOTION_TONES.map((e) => e.id));
const ALLOWED_BG_MUSIC_PRESETS = new Set<string>([...BG_MUSIC_PRESETS.map((m) => m.id), 'custom']);
const ALLOWED_ASPECT_RATIOS = new Set<VideoAspectRatio>(VIDEO_ASPECT_RATIOS.map((r) => r.id));
const ALLOWED_VIDEO_QUALITIES = new Set<VideoQuality>(VIDEO_QUALITY_PRESETS.map((q) => q.id));

function isSafeAudioDataUrl(url: unknown): url is string {
  if (typeof url !== 'string' || !url.trim()) return false;
  const trimmed = url.trim();
  if (trimmed.length > MAX_DATA_URL_LENGTH) return false;
  return /^data:audio\/[a-z0-9.+-]+(?:;[a-z0-9=._-]+)*;base64,[a-z0-9+/=\s]+$/i.test(trimmed);
}

function sanitizeVoiceSettings(raw: unknown): VoiceSettings | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const obj = raw as Record<string, unknown>;
  const language: VoiceLanguage =
    typeof obj.language === 'string' && ALLOWED_VOICE_LANGUAGES.has(obj.language as VoiceLanguage)
      ? (obj.language as VoiceLanguage)
      : DEFAULT_VOICE_SETTINGS.language;
  const gender = obj.gender === 'female' ? 'female' : 'male';
  const rawPitch: VoicePitch =
    typeof obj.pitch === 'string' && ALLOWED_VOICE_PITCHES.has(obj.pitch as VoicePitch)
      ? (obj.pitch as VoicePitch)
      : DEFAULT_VOICE_SETTINGS.pitch;
  const pitchSemitones =
    typeof obj.pitchSemitones === 'number' && Number.isFinite(obj.pitchSemitones)
      ? Math.min(6, Math.max(-6, Number(obj.pitchSemitones.toFixed(1))))
      : semitonesFromPitchCategory(rawPitch);
  const pitch: VoicePitch =
    typeof obj.pitchSemitones === 'number' && Number.isFinite(obj.pitchSemitones)
      ? pitchCategoryFromSemitones(pitchSemitones)
      : rawPitch;
  const voiceName: PrebuiltVoiceName =
    typeof obj.voiceName === 'string' && ALLOWED_PREBUILT_VOICES.has(obj.voiceName as PrebuiltVoiceName)
      ? (obj.voiceName as PrebuiltVoiceName)
      : DEFAULT_VOICE_SETTINGS.voiceName;
  const presetId =
    typeof obj.presetId === 'string' && obj.presetId.trim()
      ? obj.presetId.trim().slice(0, 60)
      : DEFAULT_VOICE_SETTINGS.presetId;
  const speakingRate =
    typeof obj.speakingRate === 'number' && Number.isFinite(obj.speakingRate)
      ? Math.min(1.4, Math.max(0.7, Number(obj.speakingRate.toFixed(2))))
      : 1;
  const emotionTone: VoiceEmotionTone =
    typeof obj.emotionTone === 'string' && ALLOWED_VOICE_EMOTIONS.has(obj.emotionTone as VoiceEmotionTone)
      ? (obj.emotionTone as VoiceEmotionTone)
      : DEFAULT_VOICE_SETTINGS.emotionTone ?? 'confident';
  const emotionIntensity =
    typeof obj.emotionIntensity === 'number' && Number.isFinite(obj.emotionIntensity)
      ? Math.min(100, Math.max(0, Math.round(obj.emotionIntensity)))
      : DEFAULT_VOICE_SETTINGS.emotionIntensity ?? 60;
  const warmth =
    typeof obj.warmth === 'number' && Number.isFinite(obj.warmth)
      ? Math.min(100, Math.max(0, Math.round(obj.warmth)))
      : DEFAULT_VOICE_SETTINGS.warmth ?? 62;
  const energy =
    typeof obj.energy === 'number' && Number.isFinite(obj.energy)
      ? Math.min(100, Math.max(0, Math.round(obj.energy)))
      : DEFAULT_VOICE_SETTINGS.energy ?? 65;
  const customVoiceUrl = isSafeAudioDataUrl(obj.customVoiceUrl) ? obj.customVoiceUrl.trim() : null;
  const customVoiceName =
    customVoiceUrl && typeof obj.customVoiceName === 'string'
      ? obj.customVoiceName.trim().slice(0, 120)
      : null;
  const customVoiceMode = obj.customVoiceMode === 'direct' ? 'direct' : 'ai_clone_style';

  return {
    presetId,
    voiceName,
    language,
    gender,
    pitch,
    pitchSemitones,
    speakingRate,
    emotionTone,
    emotionIntensity,
    warmth,
    energy,
    customVoiceUrl,
    customVoiceName,
    customVoiceMode,
  };
}

function sanitizeMusicSettings(raw: unknown): BgMusicSettings | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const obj = raw as Record<string, unknown>;
  const presetId =
    typeof obj.presetId === 'string' && ALLOWED_BG_MUSIC_PRESETS.has(obj.presetId)
      ? obj.presetId
      : DEFAULT_MUSIC_SETTINGS.presetId;
  const customMusicUrl = isSafeAudioDataUrl(obj.customMusicUrl) ? obj.customMusicUrl.trim() : null;
  const customMusicName =
    customMusicUrl && typeof obj.customMusicName === 'string'
      ? obj.customMusicName.trim().slice(0, 120)
      : null;
  const volume =
    typeof obj.volume === 'number' && Number.isFinite(obj.volume)
      ? Math.min(1, Math.max(0, Number(obj.volume.toFixed(2))))
      : DEFAULT_MUSIC_SETTINGS.volume;
  return {
    presetId: presetId === 'custom' && !customMusicUrl ? 'none' : presetId,
    customMusicUrl,
    customMusicName,
    volume,
  };
}

function sanitizeVideoSettings(raw: unknown): VideoSettings | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const obj = raw as Record<string, unknown>;
  const aspectRatio: VideoAspectRatio =
    typeof obj.aspectRatio === 'string' && ALLOWED_ASPECT_RATIOS.has(obj.aspectRatio as VideoAspectRatio)
      ? (obj.aspectRatio as VideoAspectRatio)
      : DEFAULT_VIDEO_SETTINGS.aspectRatio;
  const quality: VideoQuality =
    typeof obj.quality === 'string' && ALLOWED_VIDEO_QUALITIES.has(obj.quality as VideoQuality)
      ? (obj.quality as VideoQuality)
      : DEFAULT_VIDEO_SETTINGS.quality;
  const fps: 30 | 60 = obj.fps === 60 ? 60 : 30;
  return { aspectRatio, quality, fps };
}

function sanitizeStringList(raw: unknown, maxItems = 12, maxLen = 60): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const clean = item.trim().slice(0, maxLen);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= maxItems) break;
  }
  return out;
}

function sanitizeWorkspacePayload(
  body: Record<string, unknown>,
  requireName: boolean,
): { data?: Partial<CreateWorkspaceInput>; error?: string } {
  const data: Partial<CreateWorkspaceInput> = {};

  if (requireName || body.name !== undefined) {
    if (typeof body.name !== 'string' || !body.name.trim()) {
      return { error: 'Project name is required.' };
    }
    data.name = body.name.trim().slice(0, 100);
  }

  if (typeof body.tagline === 'string') data.tagline = body.tagline.trim().slice(0, 180);
  if (typeof body.industry === 'string') data.industry = body.industry.trim().slice(0, 80);
  if (typeof body.description === 'string') data.description = body.description.trim().slice(0, 2000);
  if (typeof body.narratorName === 'string') data.narratorName = body.narratorName.trim().slice(0, 80);
  if (typeof body.narratorRole === 'string') data.narratorRole = body.narratorRole.trim().slice(0, 160);
  if (typeof body.brandVoice === 'string') data.brandVoice = body.brandVoice.trim().slice(0, 1500);
  if (typeof body.brandGuardrails === 'string') {
    data.brandGuardrails = body.brandGuardrails.trim().slice(0, 1500);
  }
  if (typeof body.defaultCta === 'string') data.defaultCta = body.defaultCta.trim().slice(0, 160);

  if (typeof body.websiteUrl === 'string') {
    const trimmed = body.websiteUrl.trim();
    if (!trimmed) {
      data.websiteUrl = '';
    } else if (/^http:\/\//i.test(trimmed)) {
      return { error: 'Website URL must use https:// (insecure http:// links are not allowed).' };
    } else {
      const candidate = /^https:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
      try {
        const parsed = new URL(candidate);
        if (parsed.protocol === 'https:') {
          data.websiteUrl = trimmed.slice(0, 200);
        } else {
          return { error: 'Website URL must use https://.' };
        }
      } catch {
        return { error: 'Website URL is not valid.' };
      }
    }
  }

  if (typeof body.primaryColor === 'string') {
    if (!HEX_COLOR_RE.test(body.primaryColor.trim())) {
      return { error: 'Primary color must be a valid 6-digit hex color (e.g. #2563EB).' };
    }
    data.primaryColor = body.primaryColor.trim().toUpperCase();
  }

  if (typeof body.darkColor === 'string') {
    if (!HEX_COLOR_RE.test(body.darkColor.trim())) {
      return { error: 'Dark contrast color must be a valid 6-digit hex color (e.g. #0B132B).' };
    }
    data.darkColor = body.darkColor.trim().toUpperCase();
  }

  if (body.logoUrl === null || body.logoUrl === '') {
    data.logoUrl = null;
  } else if (typeof body.logoUrl === 'string') {
    if (!isSafeImageOnlyUrl(body.logoUrl)) {
      return { error: 'Logo must be a valid image upload or https URL.' };
    }
    data.logoUrl = body.logoUrl.trim();
  }

  if (body.narratorAvatarUrl === null || body.narratorAvatarUrl === '') {
    data.narratorAvatarUrl = null;
  } else if (typeof body.narratorAvatarUrl === 'string') {
    if (!isSafeImageOnlyUrl(body.narratorAvatarUrl)) {
      return { error: 'Host/character avatar must be a valid image upload or https URL.' };
    }
    data.narratorAvatarUrl = body.narratorAvatarUrl.trim();
  }

  if (body.contentPillars !== undefined) {
    const pillars = sanitizeStringList(body.contentPillars, 12, 60);
    if (!pillars || pillars.length === 0) {
      return { error: 'Define at least one Content Pillar.' };
    }
    data.contentPillars = pillars;
  }

  if (body.targetPersonas !== undefined) {
    const personas = sanitizeStringList(body.targetPersonas, 12, 60);
    if (!personas || personas.length === 0) {
      return { error: 'Define at least one Target Persona.' };
    }
    data.targetPersonas = personas;
  }

  return { data };
}

function sanitizeAssetMetadata(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const input = raw as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  const allowedModes = new Set(['file', 'link', 'text', 'markdown']);
  if (typeof input.uploadMode === 'string' && allowedModes.has(input.uploadMode)) {
    out.uploadMode = input.uploadMode;
  }
  if (typeof input.source === 'string') out.source = input.source.slice(0, 60);
  if (typeof input.fileName === 'string') out.fileName = input.fileName.slice(0, 180);
  if (typeof input.mimeType === 'string') out.mimeType = input.mimeType.slice(0, 120);
  if (typeof input.fileExtension === 'string') out.fileExtension = input.fileExtension.slice(0, 20);
  if (typeof input.fileSize === 'number' && Number.isFinite(input.fileSize) && input.fileSize >= 0) {
    out.fileSize = Math.round(input.fileSize);
  }
  if (typeof input.notes === 'string') out.notes = input.notes.slice(0, 2000);
  if (typeof input.textContent === 'string') {
    out.textContent = input.textContent.slice(0, 150_000);
  }
  if (typeof input.linkUrl === 'string' && input.linkUrl.trim()) {
    try {
      const parsed = new URL(input.linkUrl.trim());
      if (parsed.protocol === 'https:') {
        out.linkUrl = parsed.toString();
      }
    } catch {
      // ignore malformed linkUrl
    }
  }
  return out;
}

async function resolveDbUser(req: AuthRequest) {
  const uid = req.user!.uid;
  const email = req.user!.email ?? '';
  const displayName = typeof req.user!.name === 'string' ? req.user!.name : null;
  const dbUser = await getOrCreateUser(uid, email, displayName);
  return dbUser;
}

async function resolveUserAndWorkspace(req: AuthRequest) {
  const dbUser = await resolveDbUser(req);
  const workspaces = await ensureUserHasDefaultWorkspace(dbUser.id);

  const requestedId =
    (typeof req.headers['x-workspace-id'] === 'string' && req.headers['x-workspace-id'].trim()) ||
    (typeof req.query.workspaceId === 'string' && req.query.workspaceId.trim()) ||
    (typeof req.body?.workspaceId === 'string' && req.body.workspaceId.trim()) ||
    '';

  if (requestedId) {
    if (!isValidUuid(requestedId)) {
      return { dbUser, workspace: null, workspaces };
    }
    const owned = await getWorkspace(dbUser.id, requestedId);
    if (!owned) {
      return { dbUser, workspace: null, workspaces };
    }
    return { dbUser, workspace: owned, workspaces };
  }

  return { dbUser, workspace: workspaces[0] ?? null, workspaces };
}

function toPromptContext(ws: NonNullable<Awaited<ReturnType<typeof getWorkspace>>>): WorkspacePromptContext {
  return {
    name: ws.name,
    tagline: ws.tagline,
    websiteUrl: ws.websiteUrl,
    industry: ws.industry,
    description: ws.description,
    primaryColor: ws.primaryColor,
    darkColor: ws.darkColor,
    logoUrl: ws.logoUrl,
    narratorName: ws.narratorName,
    narratorRole: ws.narratorRole,
    narratorAvatarUrl: ws.narratorAvatarUrl,
    brandVoice: ws.brandVoice,
    brandGuardrails: ws.brandGuardrails,
    defaultCta: ws.defaultCta,
    contentPillars: Array.isArray(ws.contentPillars) ? ws.contentPillars : [],
    targetPersonas: Array.isArray(ws.targetPersonas) ? ws.targetPersonas : [],
  };
}

function createRateLimiter(opts: { windowMs: number; maxRequests: number; label: string }) {
  const buckets = new Map<string, { count: number; resetAt: number }>();
  const MAX_TRACKED_CLIENTS = 5000;

  const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of buckets.entries()) {
      if (entry.resetAt <= now) buckets.delete(key);
    }
  }, Math.max(30_000, opts.windowMs));
  cleanupTimer.unref();

  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const now = Date.now();
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    let entry = buckets.get(clientIp);
    if (!entry || entry.resetAt <= now) {
      if (buckets.size >= MAX_TRACKED_CLIENTS) {
        const oldestKey = buckets.keys().next().value;
        if (oldestKey) buckets.delete(oldestKey);
      }
      entry = { count: 0, resetAt: now + opts.windowMs };
      buckets.set(clientIp, entry);
    }

    entry.count += 1;
    const remaining = Math.max(0, opts.maxRequests - entry.count);
    res.setHeader('X-RateLimit-Limit', String(opts.maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(remaining));
    res.setHeader('X-RateLimit-Reset', String(Math.ceil(entry.resetAt / 1000)));

    if (entry.count > opts.maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error: `Too many ${opts.label} requests. Please wait ${retryAfterSec}s and try again.`,
      });
      return;
    }

    next();
  };
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
    if (isHttps) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    if (req.path.startsWith('/api/')) {
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
    }
    next();
  });

  app.use(express.json({ limit: '25mb' }));
  app.use(
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      next: express.NextFunction,
    ) => {
      if (err && typeof err === 'object' && 'type' in err) {
        const errType = (err as { type?: string }).type;
        if (errType === 'entity.parse.failed') {
          res.status(400).json({ error: 'Invalid JSON request body.' });
          return;
        }
        if (errType === 'entity.too.large') {
          res.status(413).json({ error: 'Request payload is too large (max 25 MB).' });
          return;
        }
      }
      next(err);
    },
  );

  // Public health & DB readiness endpoint (exempt from rate limiting)
  app.get('/api/health', async (req, res) => {
    const payload: {
      status: 'ok' | 'degraded';
      service: string;
      timestamp: string;
      database?: 'connected' | 'unreachable' | 'local-store';
    } = {
      status: 'ok',
      service: 'social-studio',
      timestamp: new Date().toISOString(),
    };

    if (req.query.check === 'db') {
      if (!isDatabaseConfigured()) {
        payload.database = 'local-store';
      } else {
        try {
          await createPool().query('SELECT 1');
          payload.database = 'connected';
        } catch (error) {
          console.error('Health DB readiness probe failed:', error);
          payload.status = 'degraded';
          payload.database = 'unreachable';
          res.status(503).json(payload);
          return;
        }
      }
    }

    res.json(payload);
  });

  // Sliding-window API rate limiting
  const apiRateLimiter = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 180,
    label: 'API',
  });
  const aiExtractRateLimiter = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 25,
    label: 'AI generation',
  });

  app.use('/api', apiRateLimiter);
  app.use('/api/workspaces/extract-brand', aiExtractRateLimiter);
  app.use('/api/studio/generate', aiExtractRateLimiter);
  app.use('/api/studio/voiceover', aiExtractRateLimiter);
  app.use('/api/studio/voice-preview', aiExtractRateLimiter);
  app.use('/api/studio/predict', aiExtractRateLimiter);
  app.use('/api/strategy/remix-hook', aiExtractRateLimiter);

  // List available local/guest accounts stored in DB (if reachable)
  app.get('/api/accounts', async (_req, res) => {
    try {
      const dbUsers = await listUsers();
      res.json({
        accounts: dbUsers.map((u) => ({
          uid: u.uid,
          email: u.email,
          displayName: u.displayName || 'Workspace Account',
          isGuest: u.uid.startsWith('guest-'),
          createdAt: u.createdAt,
        })),
      });
    } catch {
      // DB may not be configured yet; client falls back to localStorage accounts
      res.json({ accounts: [] });
    }
  });

  // Authenticated profile + workspace list bootstrap
  app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      const dbUser = await resolveDbUser(req);
      const workspaces = await ensureUserHasDefaultWorkspace(dbUser.id);
      res.json({
        user: {
          id: dbUser.id,
          uid: dbUser.uid,
          email: dbUser.email,
          displayName: dbUser.displayName,
        },
        workspaces,
      });
    } catch (error: unknown) {
      console.error('GET /api/me error:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load profile' });
    }
  });

  // Brand Workspaces (Separate Projects) CRUD
  app.get('/api/workspaces', requireAuth, async (req: AuthRequest, res) => {
    try {
      const dbUser = await resolveDbUser(req);
      const workspaces = await ensureUserHasDefaultWorkspace(dbUser.id);
      res.json({ workspaces });
    } catch (error: unknown) {
      console.error('GET /api/workspaces error:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load projects' });
    }
  });

  app.post('/api/workspaces', requireAuth, async (req: AuthRequest, res) => {
    try {
      const dbUser = await resolveDbUser(req);
      const { data, error } = sanitizeWorkspacePayload(req.body ?? {}, true);
      if (error || !data?.name) {
        res.status(400).json({ error: error || 'Invalid project data.' });
        return;
      }
      const workspace = await createWorkspace(dbUser.id, data as CreateWorkspaceInput);
      res.status(201).json({ workspace });
    } catch (error: unknown) {
      console.error('POST /api/workspaces error:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to create project' });
    }
  });

  app.patch('/api/workspaces/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const dbUser = await resolveDbUser(req);
      const workspaceId = String(req.params.id || '').trim();
      if (!isValidUuid(workspaceId)) {
        res.status(400).json({ error: 'Invalid project ID.' });
        return;
      }
      const { data, error } = sanitizeWorkspacePayload(req.body ?? {}, false);
      if (error || !data) {
        res.status(400).json({ error: error || 'Invalid project update.' });
        return;
      }
      const updated = await updateWorkspace(dbUser.id, workspaceId, data);
      if (!updated) {
        res.status(404).json({ error: 'Project not found.' });
        return;
      }
      res.json({ workspace: updated });
    } catch (error: unknown) {
      console.error('PATCH /api/workspaces/:id error:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to update project' });
    }
  });

  app.delete('/api/workspaces/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const dbUser = await resolveDbUser(req);
      const workspaceId = String(req.params.id || '').trim();
      if (!isValidUuid(workspaceId)) {
        res.status(400).json({ error: 'Invalid project ID.' });
        return;
      }
      const all = await listWorkspaces(dbUser.id);
      if (all.length <= 1) {
        res.status(400).json({
          error: 'Create another project before deleting your last remaining project.',
        });
        return;
      }
      const deleted = await deleteWorkspace(dbUser.id, workspaceId);
      if (!deleted) {
        res.status(404).json({ error: 'Project not found.' });
        return;
      }
      const remaining = await listWorkspaces(dbUser.id);
      res.json({ deletedId: deleted.id, workspaces: remaining });
    } catch (error: unknown) {
      console.error('DELETE /api/workspaces/:id error:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to delete project' });
    }
  });

  // Full Brand Workspace Export Bundle (config, assets, project templates, persona logs, analytics)
  app.get('/api/workspaces/:id/export', requireAuth, async (req: AuthRequest, res) => {
    try {
      const dbUser = await resolveDbUser(req);
      const workspaceId = String(req.params.id || '').trim();
      if (!isValidUuid(workspaceId)) {
        res.status(400).json({ error: 'Invalid workspace ID.' });
        return;
      }

      const workspace = await getWorkspace(dbUser.id, workspaceId);
      if (!workspace) {
        res.status(404).json({ error: 'Project workspace not found.' });
        return;
      }

      const [assets, projects, personaActivityLogs, analytics, publishLogs] = await Promise.all([
        listBrandAssets(dbUser.id, workspace.id),
        listContentProjects(dbUser.id, workspace.id),
        listPersonaActivityLogs(dbUser.id, workspace.id),
        listPostAnalytics(dbUser.id, workspace.id),
        listSocialPublishLogs(dbUser.id, workspace.id),
      ]);

      // Omit internal userId from exported workspace configuration
      const { userId: _internalUserId, ...publicWorkspace } = workspace;

      const projectTemplates = projects.map((p) => ({
        id: p.id,
        title: p.title,
        format: p.format,
        status: p.status,
        contentPillar: p.contentPillar,
        targetPersona: p.targetPersona,
        userPrompt: p.userPrompt,
        scheduledFor: p.scheduledFor,
        blueprintJson: p.blueprintJson,
        socialCopy: p.socialCopy,
        voiceoverUrl: p.voiceoverUrl,
        wordTimestamps: p.wordTimestamps || [],
        createdAt: p.createdAt,
        updatedAt: p.updatedAt,
      }));

      res.json({
        exportVersion: '1.0',
        exportedAt: new Date().toISOString(),
        appName: 'Social Studio',
        workspace: publicWorkspace,
        assets,
        projectTemplates,
        personaActivityLogs,
        analytics,
        publishLogs,
      });
    } catch (error: unknown) {
      console.error('GET /api/workspaces/:id/export error:', error);
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to export workspace bundle.',
      });
    }
  });

  // Auto-Extract Visual & Brand Identity from Website Link, Image, or PDF
  app.post('/api/workspaces/extract-brand', requireAuth, async (req: AuthRequest, res) => {
    try {
      await resolveDbUser(req);
      const { sourceType, websiteUrl, fileDataUrl, fileName } = req.body ?? {};

      if (sourceType === 'website') {
        if (typeof websiteUrl !== 'string' || !websiteUrl.trim()) {
          res
            .status(400)
            .json({ error: 'Enter a secure HTTPS website URL (e.g. https://yourbrand.com).' });
          return;
        }
        const trimmedUrl = websiteUrl.trim();
        if (trimmedUrl.length > 500) {
          res.status(400).json({ error: 'Website URL is too long.' });
          return;
        }
        if (!/^https:\/\//i.test(trimmedUrl)) {
          res
            .status(400)
            .json({ error: 'Only secure HTTPS links starting with https:// are accepted.' });
          return;
        }
        const extracted = await extractBrandIdentityFromWebsite(trimmedUrl);
        res.json({ extracted });
        return;
      }

      if (sourceType === 'image' || sourceType === 'pdf') {
        if (typeof fileDataUrl !== 'string' || !fileDataUrl.trim()) {
          res.status(400).json({ error: 'Upload an image or PDF file to extract brand identity.' });
          return;
        }
        if (fileDataUrl.length > MAX_DATA_URL_LENGTH) {
          res.status(400).json({ error: 'Uploaded file exceeds the 10 MB size limit.' });
          return;
        }
        const match = fileDataUrl.match(
          /^data:(image\/(?:png|jpeg|jpg|webp|gif)|application\/pdf);base64,([\s\S]+)$/i,
        );
        if (!match) {
          res.status(400).json({
            error: 'Unsupported file type. Upload a PNG, JPG, WebP, GIF image or a PDF document.',
          });
          return;
        }
        const mimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
        const base64Data = match[2].replace(/\s+/g, '');
        const cleanName = typeof fileName === 'string' ? fileName.slice(0, 160) : undefined;

        const extracted = await extractBrandIdentityFromFile({
          mimeType,
          base64Data,
          fileName: cleanName,
        });
        res.json({ extracted });
        return;
      }

      res.status(400).json({ error: 'Invalid sourceType. Use website, image, or pdf.' });
    } catch (error: unknown) {
      console.error('POST /api/workspaces/extract-brand error:', error);
      const msg = error instanceof Error ? error.message : 'Brand extraction failed.';
      const status =
        /https|secure|custom port|redirect|private|loopback|local|valid|credentials|timed out|resolve domain|responded with http/i.test(
          msg,
        )
          ? 400
          : 500;
      res.status(status).json({ error: msg });
    }
  });

  // Brand & UI Asset Vault CRUD (strictly scoped to active workspace)
  app.get('/api/vault', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { dbUser, workspace } = await resolveUserAndWorkspace(req);
      if (!workspace) {
        res.status(404).json({ error: 'Project workspace not found.' });
        return;
      }
      const assetType =
        typeof req.query.assetType === 'string' &&
        ALLOWED_ASSET_TYPES.has(req.query.assetType as AssetType)
          ? req.query.assetType
          : undefined;
      const assets = await listBrandAssets(dbUser.id, workspace.id, assetType);
      res.json({ assets });
    } catch (error: unknown) {
      console.error('GET /api/vault error:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load vault' });
    }
  });

  app.post('/api/vault', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { dbUser, workspace } = await resolveUserAndWorkspace(req);
      if (!workspace) {
        res.status(404).json({ error: 'Project workspace not found.' });
        return;
      }
      const { name, assetType, tag, fileUrl, metadata } = req.body ?? {};
      if (typeof name !== 'string' || !name.trim()) {
        res.status(400).json({ error: 'Asset name is required.' });
        return;
      }
      if (!ALLOWED_ASSET_TYPES.has(assetType)) {
        res.status(400).json({ error: 'Invalid asset type.' });
        return;
      }
      if (typeof tag !== 'string' || !tag.trim()) {
        res.status(400).json({ error: 'Asset tag is required.' });
        return;
      }
      if (!isSafeAssetUrl(fileUrl)) {
        res.status(400).json({ error: 'Invalid or unsupported asset file URL.' });
        return;
      }

      const cleanMetadata = sanitizeAssetMetadata(metadata);
      if (
        (fileUrl === 'inline://text' || fileUrl === 'inline://markdown') &&
        (typeof cleanMetadata.textContent !== 'string' || !cleanMetadata.textContent.trim())
      ) {
        res.status(400).json({ error: 'Text or Markdown content cannot be empty.' });
        return;
      }

      const normalizedTag = tag
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_]+/g, '_')
        .replace(/^_|_$/g, '');

      const asset = await createBrandAsset(dbUser.id, workspace.id, {
        name: name.trim().slice(0, 120),
        assetType,
        tag: normalizedTag || 'custom_asset',
        fileUrl: fileUrl.trim(),
        metadata: cleanMetadata,
      });
      res.status(201).json({ asset });
    } catch (error: unknown) {
      console.error('POST /api/vault error:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to save asset' });
    }
  });

  app.patch('/api/vault/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { dbUser, workspace } = await resolveUserAndWorkspace(req);
      if (!workspace) {
        res.status(404).json({ error: 'Project workspace not found.' });
        return;
      }
      const { name, tag, assetType, metadata } = req.body ?? {};
      const patch: Record<string, unknown> = {};
      if (typeof name === 'string' && name.trim()) patch.name = name.trim().slice(0, 120);
      if (typeof tag === 'string' && tag.trim()) {
        patch.tag = tag
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9_]+/g, '_')
          .replace(/^_|_$/g, '');
      }
      if (typeof assetType === 'string' && ALLOWED_ASSET_TYPES.has(assetType as AssetType)) {
        patch.assetType = assetType;
      }
      if (typeof metadata === 'object' && metadata !== null) {
        patch.metadata = sanitizeAssetMetadata(metadata);
      }

      const assetId = String(req.params.id || '').trim();
      if (!isValidUuid(assetId)) {
        res.status(400).json({ error: 'Invalid asset ID.' });
        return;
      }
      const updated = await updateBrandAsset(dbUser.id, workspace.id, assetId, patch);
      if (!updated) {
        res.status(404).json({ error: 'Asset not found.' });
        return;
      }
      res.json({ asset: updated });
    } catch (error: unknown) {
      console.error('PATCH /api/vault/:id error:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to update asset' });
    }
  });

  app.delete('/api/vault/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { dbUser, workspace } = await resolveUserAndWorkspace(req);
      if (!workspace) {
        res.status(404).json({ error: 'Project workspace not found.' });
        return;
      }
      const assetId = String(req.params.id || '').trim();
      if (!isValidUuid(assetId)) {
        res.status(400).json({ error: 'Invalid asset ID.' });
        return;
      }
      const deleted = await deleteBrandAsset(dbUser.id, workspace.id, assetId);
      if (!deleted) {
        res.status(404).json({ error: 'Asset not found.' });
        return;
      }
      res.json({ deletedId: deleted.id });
    } catch (error: unknown) {
      console.error('DELETE /api/vault/:id error:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to delete asset' });
    }
  });

  // Content Projects (Posts / Reels / Carousels inside active workspace) CRUD
  app.get('/api/projects', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { dbUser, workspace } = await resolveUserAndWorkspace(req);
      if (!workspace) {
        res.status(404).json({ error: 'Project workspace not found.' });
        return;
      }
      const status =
        typeof req.query.status === 'string' && ALLOWED_STATUSES.has(req.query.status as ProjectStatus)
          ? req.query.status
          : undefined;
      const projects = await listContentProjects(dbUser.id, workspace.id, status);
      res.json({ projects });
    } catch (error: unknown) {
      console.error('GET /api/projects error:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load content' });
    }
  });

  app.get('/api/projects/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { dbUser, workspace } = await resolveUserAndWorkspace(req);
      if (!workspace) {
        res.status(404).json({ error: 'Project workspace not found.' });
        return;
      }
      const projectId = String(req.params.id || '').trim();
      if (!isValidUuid(projectId)) {
        res.status(400).json({ error: 'Invalid content ID.' });
        return;
      }
      const project = await getContentProject(dbUser.id, workspace.id, projectId);
      if (!project) {
        res.status(404).json({ error: 'Content item not found.' });
        return;
      }
      res.json({ project });
    } catch (error: unknown) {
      console.error('GET /api/projects/:id error:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load content item' });
    }
  });

  app.patch('/api/projects/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { dbUser, workspace } = await resolveUserAndWorkspace(req);
      if (!workspace) {
        res.status(404).json({ error: 'Project workspace not found.' });
        return;
      }
      const projectId = String(req.params.id || '').trim();
      if (!isValidUuid(projectId)) {
        res.status(400).json({ error: 'Invalid content ID.' });
        return;
      }
      const {
        title,
        format,
        contentPillar,
        targetPersona,
        blueprintJson,
        socialCopy,
        status,
        scheduledFor,
        wordTimestamps,
        renderedMediaUrls,
        voiceoverUrl,
      } = req.body ?? {};

      const patch: Record<string, unknown> = {};
      if (typeof title === 'string' && title.trim()) patch.title = title.trim().slice(0, 160);
      if (typeof format === 'string' && ALLOWED_FORMATS.has(format as ProjectFormat)) patch.format = format;
      if (typeof contentPillar === 'string' && contentPillar.trim()) patch.contentPillar = contentPillar.trim();
      if (typeof targetPersona === 'string' && targetPersona.trim()) patch.targetPersona = targetPersona.trim();
      if (blueprintJson && typeof blueprintJson === 'object') {
        const bp = { ...(blueprintJson as Record<string, unknown>) };
        if (bp.voiceSettings !== undefined) bp.voiceSettings = sanitizeVoiceSettings(bp.voiceSettings);
        if (bp.musicSettings !== undefined) bp.musicSettings = sanitizeMusicSettings(bp.musicSettings);
        if (bp.videoSettings !== undefined) bp.videoSettings = sanitizeVideoSettings(bp.videoSettings);
        patch.blueprintJson = bp;
      }
      if (socialCopy && typeof socialCopy === 'object') patch.socialCopy = socialCopy;
      if (typeof status === 'string' && ALLOWED_STATUSES.has(status as ProjectStatus)) patch.status = status;
      if (scheduledFor === null) {
        patch.scheduledFor = null;
      } else if (typeof scheduledFor === 'string' && scheduledFor.trim()) {
        const dt = new Date(scheduledFor);
        if (!Number.isNaN(dt.getTime())) patch.scheduledFor = dt;
      }
      if (voiceoverUrl === null) {
        patch.voiceoverUrl = null;
      } else if (isSafeAudioDataUrl(voiceoverUrl)) {
        patch.voiceoverUrl = voiceoverUrl.trim();
      }
      if (Array.isArray(wordTimestamps)) {
        patch.wordTimestamps = wordTimestamps
          .slice(0, 500)
          .filter(
            (w): w is { word: string; startSec: number; endSec: number } =>
              Boolean(w) &&
              typeof w === 'object' &&
              typeof (w as { word?: unknown }).word === 'string' &&
              typeof (w as { startSec?: unknown }).startSec === 'number' &&
              typeof (w as { endSec?: unknown }).endSec === 'number' &&
              Number.isFinite((w as { startSec: number }).startSec) &&
              Number.isFinite((w as { endSec: number }).endSec),
          )
          .map((w) => ({
            word: w.word.slice(0, 60),
            startSec: w.startSec,
            endSec: w.endSec,
          }));
      }
      if (Array.isArray(renderedMediaUrls)) {
        const cleanUrls = renderedMediaUrls
          .slice(0, 20)
          .filter((u): u is string => typeof u === 'string' && isSafeAssetUrl(u))
          .map((u) => u.trim());
        patch.renderedMediaUrls = cleanUrls;
      }

      const updated = await updateContentProject(
        dbUser.id,
        workspace.id,
        projectId,
        patch,
      );
      if (!updated) {
        res.status(404).json({ error: 'Content item not found.' });
        return;
      }
      res.json({ project: updated });
    } catch (error: unknown) {
      console.error('PATCH /api/projects/:id error:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to update content item' });
    }
  });

  app.delete('/api/projects/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { dbUser, workspace } = await resolveUserAndWorkspace(req);
      if (!workspace) {
        res.status(404).json({ error: 'Project workspace not found.' });
        return;
      }
      const projectId = String(req.params.id || '').trim();
      if (!isValidUuid(projectId)) {
        res.status(400).json({ error: 'Invalid content ID.' });
        return;
      }
      const deleted = await deleteContentProject(dbUser.id, workspace.id, projectId);
      if (!deleted) {
        res.status(404).json({ error: 'Content item not found.' });
        return;
      }
      res.json({ deletedId: deleted.id });
    } catch (error: unknown) {
      console.error('DELETE /api/projects/:id error:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to delete content item' });
    }
  });

  // Core Studio Generation Pipeline (Project-Dynamic Blueprint + TTS Voiceover)
  app.post('/api/studio/generate', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { dbUser, workspace } = await resolveUserAndWorkspace(req);
      if (!workspace) {
        res.status(404).json({ error: 'Project workspace not found.' });
        return;
      }
      const {
        prompt,
        format = 'reel',
        uploadedFiles = [],
        attachedReferences = [],
        selectedVaultTags = [],
        preferredPillar,
        preferredPersona,
        generateVoiceover = true,
        voiceSettings,
        musicSettings,
        videoSettings,
        targetSocialAccountId,
        targetSocialPlatform,
      } = req.body ?? {};

      const cleanVoiceSettings = sanitizeVoiceSettings(voiceSettings) ?? DEFAULT_VOICE_SETTINGS;
      const cleanMusicSettings = sanitizeMusicSettings(musicSettings) ?? DEFAULT_MUSIC_SETTINGS;
      const cleanVideoSettings = sanitizeVideoSettings(videoSettings) ?? DEFAULT_VIDEO_SETTINGS;

      if (typeof prompt !== 'string' || prompt.trim().length < 5) {
        res.status(400).json({ error: 'Please describe the post or Reel you want Social Studio to create.' });
        return;
      }
      if (!ALLOWED_FORMATS.has(format)) {
        res.status(400).json({ error: 'Unsupported format selected.' });
        return;
      }

      const allVaultAssets = await listBrandAssets(dbUser.id, workspace.id);
      const selectedTagSet = new Set<string>(
        Array.isArray(selectedVaultTags) ? selectedVaultTags.map((t: unknown) => String(t).toLowerCase()) : [],
      );

      const orderedVault = [
        ...allVaultAssets.filter((a) => selectedTagSet.has(a.tag.toLowerCase())),
        ...allVaultAssets.filter((a) => !selectedTagSet.has(a.tag.toLowerCase())),
      ];

      const safeUploads: UploadedUiImage[] = [];
      if (Array.isArray(uploadedFiles)) {
        for (const f of uploadedFiles.slice(0, 6)) {
          if (
            f &&
            typeof f.dataUrl === 'string' &&
            /^data:image\/(png|jpeg|jpg|webp);base64,/i.test(f.dataUrl)
          ) {
            const [header, b64] = f.dataUrl.split(',');
            const mimeMatch = header.match(/^data:(image\/[a-z+]+);base64$/i);
            if (b64 && mimeMatch) {
              safeUploads.push({
                name: typeof f.name === 'string' ? f.name.slice(0, 80) : 'screenshot.png',
                mimeType: mimeMatch[1],
                base64Data: b64,
                dataUrl: f.dataUrl,
              });
            }
          }
        }
      }

      const safeReferences: Array<{
        kind: 'link' | 'text' | 'markdown' | 'file';
        name: string;
        url?: string;
        textContent?: string;
        mimeType?: string;
      }> = [];

      if (Array.isArray(attachedReferences)) {
        for (const ref of attachedReferences.slice(0, 8)) {
          if (!ref || typeof ref !== 'object') continue;
          const kind = ref.kind;
          if (kind !== 'link' && kind !== 'text' && kind !== 'markdown' && kind !== 'file') continue;
          const refName =
            typeof ref.name === 'string' && ref.name.trim() ? ref.name.trim().slice(0, 120) : 'Attachment';
          let safeUrl: string | undefined;
          if (typeof ref.url === 'string' && ref.url.trim()) {
            try {
              const parsed = new URL(ref.url.trim());
              if (parsed.protocol === 'https:') {
                safeUrl = parsed.toString();
              }
            } catch {
              // ignore invalid URL
            }
          }
          const safeText =
            typeof ref.textContent === 'string' && ref.textContent.trim()
              ? ref.textContent.trim().slice(0, 8000)
              : undefined;
          safeReferences.push({
            kind,
            name: refName,
            url: safeUrl,
            textContent: safeText,
            mimeType: typeof ref.mimeType === 'string' ? ref.mimeType.slice(0, 80) : undefined,
          });
        }
      }

      // Include pinned Brand Vault links/text/markdown/documents as AI context
      for (const a of allVaultAssets) {
        if (!selectedTagSet.has(a.tag.toLowerCase())) continue;
        if (a.assetType === 'link' || a.assetType === 'text_note' || a.assetType === 'document') {
          const meta = (a.metadata ?? {}) as Record<string, unknown>;
          const textContent =
            typeof meta.textContent === 'string' ? meta.textContent.slice(0, 6000) : undefined;
          const notes = typeof meta.notes === 'string' ? meta.notes.slice(0, 1000) : undefined;
          const linkUrl =
            a.assetType === 'link' && /^https:\/\//i.test(a.fileUrl) ? a.fileUrl : undefined;
          safeReferences.push({
            kind:
              a.assetType === 'link'
                ? 'link'
                : meta.uploadMode === 'markdown'
                  ? 'markdown'
                  : a.assetType === 'text_note'
                    ? 'text'
                    : 'file',
            name: `${a.name} (#${a.tag})`,
            url: linkUrl,
            textContent: textContent || notes,
            mimeType: typeof meta.mimeType === 'string' ? meta.mimeType : undefined,
          });
        }
      }

      const socialAccounts = await listSocialAccountAudits(dbUser.id, workspace.id);
      const safeTargetAccountId = isValidUuid(targetSocialAccountId)
        ? targetSocialAccountId.trim()
        : undefined;
      const safeTargetPlatform =
        typeof targetSocialPlatform === 'string' &&
        ALLOWED_SOCIAL_AUDIT_PLATFORMS.has(targetSocialPlatform as SocialAuditPlatform)
          ? (targetSocialPlatform as SocialAuditPlatform)
          : undefined;

      const antiDuplicationContext = buildAntiDuplicationPromptContext(socialAccounts, {
        targetAccountId: safeTargetAccountId,
        targetPlatform: safeTargetPlatform,
      });
      const duplicacyReport = computeDuplicacyAgainstHistory(prompt.trim(), socialAccounts, {
        accountId: safeTargetAccountId,
        platform: safeTargetPlatform,
      });

      const startedAt = Date.now();
      const generated = await generateProductionBlueprint({
        workspace: toPromptContext(workspace),
        prompt: prompt.trim(),
        format,
        uploadedImages: safeUploads,
        attachedReferences: safeReferences,
        vaultAssets: orderedVault.map((a) => ({
          id: a.id,
          name: a.name,
          assetType: a.assetType,
          tag: a.tag,
          fileUrl: a.fileUrl,
        })),
        preferredPillar: preferredPillar as ContentPillar | undefined,
        preferredPersona: preferredPersona as TargetPersona | undefined,
        voiceSettings: cleanVoiceSettings,
        musicSettings: cleanMusicSettings,
        videoSettings: cleanVideoSettings,
        antiDuplicationContext,
      });

      let voiceoverUrl: string | null = null;
      let wordTimestamps = buildWordTimestampsForScenes(generated.blueprint.reelScenes);
      let ttsWarning: string | undefined;

      if (generateVoiceover && (format === 'reel' || format === 'omnichannel_pack')) {
        const ttsResult = await synthesizeVoiceover(
          generated.blueprint.voiceoverScript,
          generated.blueprint.voiceStyle,
          generated.blueprint.reelScenes,
          cleanVoiceSettings,
        );
        voiceoverUrl = ttsResult.voiceoverUrl;
        wordTimestamps = ttsResult.wordTimestamps;
        ttsWarning = ttsResult.warning;
      }

      const saved = await createContentProject(dbUser.id, workspace.id, {
        title: generated.title,
        format,
        contentPillar: generated.contentPillar,
        targetPersona: generated.targetPersona,
        userPrompt: prompt.trim(),
        blueprintJson: generated.blueprint,
        voiceoverUrl,
        wordTimestamps,
        renderedMediaUrls: [],
        socialCopy: generated.socialCopy,
        status: 'draft',
      });

      res.status(201).json({
        project: saved,
        generationMs: Date.now() - startedAt,
        warning: ttsWarning,
        duplicacyReport,
      });
    } catch (error: unknown) {
      console.error('POST /api/studio/generate error:', error);
      const message = error instanceof Error ? error.message : 'Failed to generate studio blueprint';
      res.status(500).json({ error: message });
    }
  });

  // Regenerate Voiceover after inline script, language, voice, pitch, or custom voice edits
  app.post('/api/studio/voiceover', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { dbUser, workspace } = await resolveUserAndWorkspace(req);
      if (!workspace) {
        res.status(404).json({ error: 'Project workspace not found.' });
        return;
      }
      const { projectId, script, voiceStyle, voiceSettings } = req.body ?? {};
      if (typeof projectId !== 'string' || !projectId || !isValidUuid(projectId)) {
        res.status(400).json({ error: 'Valid projectId is required.' });
        return;
      }
      const existing = await getContentProject(dbUser.id, workspace.id, projectId);
      if (!existing) {
        res.status(404).json({ error: 'Content item not found.' });
        return;
      }

      const finalScript =
        typeof script === 'string' && script.trim()
          ? script.trim()
          : existing.blueprintJson.voiceoverScript;
      const finalStyle =
        typeof voiceStyle === 'string' && voiceStyle.trim()
          ? voiceStyle.trim()
          : existing.blueprintJson.voiceStyle;
      const cleanVoiceSettings =
        sanitizeVoiceSettings(voiceSettings) ??
        existing.blueprintJson.voiceSettings ??
        DEFAULT_VOICE_SETTINGS;

      const tts = await synthesizeVoiceover(
        finalScript,
        finalStyle,
        existing.blueprintJson.reelScenes,
        cleanVoiceSettings,
      );

      const updatedBlueprint = {
        ...existing.blueprintJson,
        voiceoverScript: finalScript,
        voiceStyle: finalStyle,
        voiceSettings: cleanVoiceSettings,
      };

      const updated = await updateContentProject(dbUser.id, workspace.id, projectId, {
        blueprintJson: updatedBlueprint,
        voiceoverUrl: tts.voiceoverUrl,
        wordTimestamps: tts.wordTimestamps,
      });

      res.json({
        project: updated,
        warning: tts.warning,
      });
    } catch (error: unknown) {
      console.error('POST /api/studio/voiceover error:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Voiceover generation failed' });
    }
  });

  // Voice Audition Preview (supports multilingual presets, gender, pitch & custom voice style match)
  app.post('/api/studio/voice-preview', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { voiceSettings, sampleText } = req.body ?? {};
      const cleanVoiceSettings = sanitizeVoiceSettings(voiceSettings) ?? DEFAULT_VOICE_SETTINGS;
      const cleanSampleText =
        typeof sampleText === 'string' && sampleText.trim()
          ? sampleText.trim().slice(0, 240)
          : undefined;
      const preview = await synthesizeVoicePreview(cleanVoiceSettings, cleanSampleText);
      res.json(preview);
    } catch (error: unknown) {
      console.error('POST /api/studio/voice-preview error:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Voice preview failed' });
    }
  });

  // Proactive AI Marketing Strategist ("What Should I Make Next?")
  app.get('/api/strategy/suggest-next', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { dbUser, workspace } = await resolveUserAndWorkspace(req);
      if (!workspace) {
        res.status(404).json({ error: 'Project workspace not found.' });
        return;
      }
      const [projects, analytics, vaultAssets, socialAccounts] = await Promise.all([
        listContentProjects(dbUser.id, workspace.id),
        listPostAnalytics(dbUser.id, workspace.id),
        listBrandAssets(dbUser.id, workspace.id),
        listSocialAccountAudits(dbUser.id, workspace.id),
      ]);

      const antiDuplicationContext = buildAntiDuplicationPromptContext(socialAccounts);

      const suggestions = await generateStrategySuggestions({
        workspace: toPromptContext(workspace),
        projects: projects.map((p) => ({
          title: p.title,
          format: p.format,
          contentPillar: p.contentPillar,
          targetPersona: p.targetPersona,
          status: p.status,
        })),
        analytics: analytics.map((a) => ({
          projectTitle: a.projectTitle,
          contentPillar: a.contentPillar,
          targetPersona: a.targetPersona,
          platform: a.platform,
          views: a.views,
          saves: a.saves,
          shares: a.shares,
          linkClicks: a.linkClicks,
        })),
        vaultTags: vaultAssets
          .filter((a) => a.assetType === 'ui_screenshot' || a.assetType === 'character_pose')
          .map((a) => a.tag),
        antiDuplicationContext,
      });

      res.json({ suggestions });
    } catch (error: unknown) {
      console.error('GET /api/strategy/suggest-next error:', error);
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to generate content recommendations',
      });
    }
  });

  // Hook & Trend Remixer
  app.post('/api/strategy/remix-hook', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { dbUser, workspace } = await resolveUserAndWorkspace(req);
      if (!workspace) {
        res.status(404).json({ error: 'Project workspace not found.' });
        return;
      }
      const defaultPersona = workspace.targetPersonas[0] || 'Core Audience';
      const { trendInput, targetFormat = 'reel', targetPersona = defaultPersona } = req.body ?? {};
      if (typeof trendInput !== 'string' || trendInput.trim().length < 4) {
        res.status(400).json({ error: 'Paste a viral hook, reel concept, or trend to remix.' });
        return;
      }
      const [poseAssets, socialAccounts] = await Promise.all([
        listBrandAssets(dbUser.id, workspace.id, 'character_pose'),
        listSocialAccountAudits(dbUser.id, workspace.id),
      ]);
      const antiDuplicationContext = buildAntiDuplicationPromptContext(socialAccounts);
      const remix = await remixViralHook({
        workspace: toPromptContext(workspace),
        trendInput: trendInput.trim(),
        targetFormat: ALLOWED_FORMATS.has(targetFormat) ? targetFormat : 'reel',
        targetPersona: String(targetPersona || defaultPersona),
        availablePoseTags: poseAssets.map((a) => a.tag),
        antiDuplicationContext,
      });
      res.json({ remix });
    } catch (error: unknown) {
      console.error('POST /api/strategy/remix-hook error:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Hook remix failed' });
    }
  });

  // Calendar endpoint
  app.get('/api/calendar', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { dbUser, workspace } = await resolveUserAndWorkspace(req);
      if (!workspace) {
        res.status(404).json({ error: 'Project workspace not found.' });
        return;
      }
      const projects = await listContentProjects(dbUser.id, workspace.id);
      res.json({ projects });
    } catch (error: unknown) {
      console.error('GET /api/calendar error:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load calendar' });
    }
  });

  // Performance Analytics & AI Learning Loop
  app.get('/api/analytics', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { dbUser, workspace } = await resolveUserAndWorkspace(req);
      if (!workspace) {
        res.status(404).json({ error: 'Project workspace not found.' });
        return;
      }
      const records = await listPostAnalytics(dbUser.id, workspace.id);
      res.json({ analytics: records });
    } catch (error: unknown) {
      console.error('GET /api/analytics error:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load analytics' });
    }
  });

  app.post('/api/analytics', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { dbUser, workspace } = await resolveUserAndWorkspace(req);
      if (!workspace) {
        res.status(404).json({ error: 'Project workspace not found.' });
        return;
      }
      const { projectId, platform, views = 0, saves = 0, shares = 0, linkClicks = 0, notes } = req.body ?? {};
      if (typeof projectId !== 'string' || !projectId) {
        res.status(400).json({ error: 'projectId is required.' });
        return;
      }
      if (!ALLOWED_PLATFORMS.has(platform)) {
        res.status(400).json({ error: 'Select Instagram, LinkedIn, X, or Facebook.' });
        return;
      }
      const record = await createPostAnalytics(dbUser.id, workspace.id, {
        projectId,
        platform,
        views: Number(views) || 0,
        saves: Number(saves) || 0,
        shares: Number(shares) || 0,
        linkClicks: Number(linkClicks) || 0,
        notes: typeof notes === 'string' ? notes.trim().slice(0, 500) : null,
      });
      if (!record) {
        res.status(404).json({ error: 'Content item not found.' });
        return;
      }
      res.status(201).json({ record });
    } catch (error: unknown) {
      console.error('POST /api/analytics error:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to log performance' });
    }
  });

  // Social Media API Connection Status (read-only booleans, never exposes tokens)
  app.get('/api/social/status', requireAuth, async (req: AuthRequest, res) => {
    try {
      await resolveDbUser(req);
      res.json({ platforms: getSocialPlatformStatuses() });
    } catch (error: unknown) {
      console.error('GET /api/social/status error:', error);
      res.status(500).json({ error: 'Failed to check social API configuration.' });
    }
  });

  // Target Persona Activity Logs (read + upsert, strictly scoped to active workspace)
  app.get('/api/social/activity-logs', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { dbUser, workspace } = await resolveUserAndWorkspace(req);
      if (!workspace) {
        res.status(404).json({ error: 'Project workspace not found.' });
        return;
      }
      const persona = typeof req.query.persona === 'string' ? req.query.persona : undefined;
      const platform =
        typeof req.query.platform === 'string' && ALLOWED_PLATFORMS.has(req.query.platform)
          ? req.query.platform
          : undefined;
      const logs = await listPersonaActivityLogs(dbUser.id, workspace.id, persona, platform);
      res.json({ logs });
    } catch (error: unknown) {
      console.error('GET /api/social/activity-logs error:', error);
      res.status(500).json({ error: 'Failed to load persona activity logs.' });
    }
  });

  app.post('/api/social/activity-logs', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { dbUser, workspace } = await resolveUserAndWorkspace(req);
      if (!workspace) {
        res.status(404).json({ error: 'Project workspace not found.' });
        return;
      }
      const { targetPersona, platform, dayOfWeek, hourOfDay, activityScore, sampleSize } =
        req.body ?? {};
      if (typeof targetPersona !== 'string' || !targetPersona.trim()) {
        res.status(400).json({ error: 'targetPersona is required.' });
        return;
      }
      if (!ALLOWED_PLATFORMS.has(platform)) {
        res.status(400).json({ error: 'Invalid social platform.' });
        return;
      }
      const dow = Number(dayOfWeek);
      const hour = Number(hourOfDay);
      const score = Number(activityScore);
      if (!Number.isInteger(dow) || dow < 0 || dow > 6) {
        res.status(400).json({ error: 'dayOfWeek must be 0 (Sun) through 6 (Sat).' });
        return;
      }
      if (!Number.isInteger(hour) || hour < 0 || hour > 23) {
        res.status(400).json({ error: 'hourOfDay must be 0 through 23.' });
        return;
      }
      if (!Number.isFinite(score) || score < 1 || score > 100) {
        res.status(400).json({ error: 'activityScore must be between 1 and 100.' });
        return;
      }

      const log = await upsertPersonaActivityLog(dbUser.id, workspace.id, {
        targetPersona: targetPersona.trim().slice(0, 60),
        platform: platform as SocialPlatform,
        dayOfWeek: dow,
        hourOfDay: hour,
        activityScore: score,
        sampleSize: Number(sampleSize) || 120,
      });
      res.status(201).json({ log });
    } catch (error: unknown) {
      console.error('POST /api/social/activity-logs error:', error);
      res.status(500).json({ error: 'Failed to save persona activity log.' });
    }
  });

  // Social API Publish History
  app.get('/api/social/publish-logs', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { dbUser, workspace } = await resolveUserAndWorkspace(req);
      if (!workspace) {
        res.status(404).json({ error: 'Project workspace not found.' });
        return;
      }
      const projectId = typeof req.query.projectId === 'string' ? req.query.projectId : undefined;
      const logs = await listSocialPublishLogs(dbUser.id, workspace.id, projectId);
      res.json({ logs });
    } catch (error: unknown) {
      console.error('GET /api/social/publish-logs error:', error);
      res.status(500).json({ error: 'Failed to load publish logs.' });
    }
  });

  // Compute top optimal posting times from Persona Activity Logs + collision avoidance
  app.post('/api/calendar/optimal-slots', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { dbUser, workspace } = await resolveUserAndWorkspace(req);
      if (!workspace) {
        res.status(404).json({ error: 'Project workspace not found.' });
        return;
      }
      const { projectId, targetPersona, platform = 'Instagram' } = req.body ?? {};
      const resolvedPlatform: SocialPlatform = ALLOWED_PLATFORMS.has(platform)
        ? (platform as SocialPlatform)
        : 'Instagram';

      let persona: TargetPersona =
        (targetPersona as TargetPersona) || workspace.targetPersonas[0] || 'Core Audience';
      if (typeof projectId === 'string' && projectId) {
        const proj = await getContentProject(dbUser.id, workspace.id, projectId);
        if (proj) persona = proj.targetPersona as TargetPersona;
      }

      const [logs, projects] = await Promise.all([
        listPersonaActivityLogs(dbUser.id, workspace.id),
        listContentProjects(dbUser.id, workspace.id),
      ]);

      const existingDates = projects
        .filter((p) => p.id !== projectId && p.scheduledFor && p.status === 'scheduled')
        .map((p) => new Date(p.scheduledFor!));

      const slots = computeOptimalSlots({
        targetPersona: persona,
        platform: resolvedPlatform,
        activityLogs: logs.map((l) => ({
          ...l,
          targetPersona: l.targetPersona as TargetPersona,
          platform: l.platform as SocialPlatform,
          updatedAt: l.updatedAt.toISOString(),
        })) as PersonaActivityLog[],
        existingScheduledDates: existingDates,
        count: 3,
      });

      res.json({ slots, targetPersona: persona, platform: resolvedPlatform });
    } catch (error: unknown) {
      console.error('POST /api/calendar/optimal-slots error:', error);
      res.status(500).json({ error: 'Failed to calculate optimal slots.' });
    }
  });

  // Auto-Schedule Approved Content
  app.post('/api/calendar/auto-schedule', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { dbUser, workspace } = await resolveUserAndWorkspace(req);
      if (!workspace) {
        res.status(404).json({ error: 'Project workspace not found.' });
        return;
      }
      const { projectId, platform = 'Instagram', pushImmediately = false } = req.body ?? {};
      const resolvedPlatform: SocialPlatform = ALLOWED_PLATFORMS.has(platform)
        ? (platform as SocialPlatform)
        : 'Instagram';

      const [logs, allProjects] = await Promise.all([
        listPersonaActivityLogs(dbUser.id, workspace.id),
        listContentProjects(dbUser.id, workspace.id),
      ]);

      const typedLogs = logs.map((l) => ({
        ...l,
        targetPersona: l.targetPersona as TargetPersona,
        platform: l.platform as SocialPlatform,
        updatedAt: l.updatedAt.toISOString(),
      })) as PersonaActivityLog[];

      const targets =
        typeof projectId === 'string' && projectId
          ? allProjects.filter((p) => p.id === projectId)
          : allProjects.filter((p) => p.status === 'approved');

      if (targets.length === 0) {
        res.status(400).json({
          error: projectId
            ? 'Content item not found.'
            : 'No posts are currently in "approved" state for this project. Approve one or more drafts first.',
        });
        return;
      }

      const occupiedDates = allProjects
        .filter((p) => p.scheduledFor && p.status === 'scheduled')
        .map((p) => new Date(p.scheduledFor!));

      const scheduledResults: Array<{
        projectId: string;
        title: string;
        scheduledFor: string;
        dayLabel: string;
        timeLabel: string;
        activityScore: number;
        reason: string;
      }> = [];

      const dispatchLogs: Array<{
        projectId: string;
        platform: SocialPlatform;
        status: string;
        message: string;
      }> = [];

      for (const proj of targets) {
        const bestSlots = computeOptimalSlots({
          targetPersona: proj.targetPersona as TargetPersona,
          platform: resolvedPlatform,
          activityLogs: typedLogs,
          existingScheduledDates: occupiedDates,
          count: 1,
        });
        const chosen = bestSlots[0];
        if (!chosen) continue;

        const chosenDate = new Date(chosen.scheduledFor);
        occupiedDates.push(chosenDate);

        const updated = await updateContentProject(dbUser.id, workspace.id, proj.id, {
          status: 'scheduled',
          scheduledFor: chosenDate,
        });

        scheduledResults.push({
          projectId: proj.id,
          title: proj.title,
          scheduledFor: chosen.scheduledFor,
          dayLabel: chosen.dayLabel,
          timeLabel: chosen.timeLabel,
          activityScore: chosen.activityScore,
          reason: chosen.reason,
        });

        if (pushImmediately && updated) {
          const outcome = await dispatchProjectToPlatformApi(
            updated as unknown as ContentProject,
            resolvedPlatform,
          );
          await createSocialPublishLog(dbUser.id, workspace.id, {
            projectId: proj.id,
            platform: resolvedPlatform,
            dispatchMode: 'auto_scheduler',
            status: outcome.status,
            externalPostId: outcome.externalPostId,
            message: outcome.message,
          });
          if (outcome.status === 'published') {
            await updateContentProject(dbUser.id, workspace.id, proj.id, { status: 'published' });
          }
          dispatchLogs.push({
            projectId: proj.id,
            platform: resolvedPlatform,
            status: outcome.status,
            message: outcome.message,
          });
        }
      }

      res.json({
        scheduledCount: scheduledResults.length,
        scheduled: scheduledResults,
        dispatchLogs,
      });
    } catch (error: unknown) {
      console.error('POST /api/calendar/auto-schedule error:', error);
      res.status(500).json({ error: 'Auto-scheduling failed.' });
    }
  });

  // Push an approved/scheduled item directly to Social Media APIs
  app.post('/api/social/push', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { dbUser, workspace } = await resolveUserAndWorkspace(req);
      if (!workspace) {
        res.status(404).json({ error: 'Project workspace not found.' });
        return;
      }
      const { projectId, platforms = ['Instagram'] } = req.body ?? {};
      if (typeof projectId !== 'string' || !projectId) {
        res.status(400).json({ error: 'projectId is required.' });
        return;
      }
      const proj = await getContentProject(dbUser.id, workspace.id, projectId);
      if (!proj) {
        res.status(404).json({ error: 'Content item not found.' });
        return;
      }

      const requestedPlatforms: SocialPlatform[] = (
        Array.isArray(platforms) ? platforms : [platforms]
      ).filter((p): p is SocialPlatform => ALLOWED_PLATFORMS.has(p));

      if (requestedPlatforms.length === 0) {
        res.status(400).json({ error: 'Select at least one valid social platform.' });
        return;
      }

      const outcomes = [];
      let anyPublished = false;

      for (const platform of requestedPlatforms) {
        const outcome = await dispatchProjectToPlatformApi(
          proj as unknown as ContentProject,
          platform,
        );
        if (outcome.status === 'published') anyPublished = true;

        await createSocialPublishLog(dbUser.id, workspace.id, {
          projectId: proj.id,
          platform,
          dispatchMode: 'manual_push',
          status: outcome.status,
          externalPostId: outcome.externalPostId,
          message: outcome.message,
        });
        outcomes.push(outcome);
      }

      if (anyPublished) {
        await updateContentProject(dbUser.id, workspace.id, proj.id, { status: 'published' });
      }

      res.json({
        projectId: proj.id,
        published: anyPublished,
        outcomes,
      });
    } catch (error: unknown) {
      console.error('POST /api/social/push error:', error);
      res.status(500).json({ error: 'Failed to push content to social APIs.' });
    }
  });

  // Run auto-dispatch for all due scheduled posts in active workspace
  app.post('/api/calendar/run-auto-dispatch', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { dbUser, workspace } = await resolveUserAndWorkspace(req);
      if (!workspace) {
        res.status(404).json({ error: 'Project workspace not found.' });
        return;
      }
      const { platform = 'LinkedIn' } = req.body ?? {};
      const resolvedPlatform: SocialPlatform = ALLOWED_PLATFORMS.has(platform)
        ? (platform as SocialPlatform)
        : 'LinkedIn';

      const scheduledProjects = await listContentProjects(dbUser.id, workspace.id, 'scheduled');
      const now = Date.now();
      const dueProjects = scheduledProjects.filter(
        (p) => p.scheduledFor && new Date(p.scheduledFor).getTime() <= now,
      );

      const results = [];
      for (const proj of dueProjects) {
        const outcome = await dispatchProjectToPlatformApi(
          proj as unknown as ContentProject,
          resolvedPlatform,
        );
        await createSocialPublishLog(dbUser.id, workspace.id, {
          projectId: proj.id,
          platform: resolvedPlatform,
          dispatchMode: 'auto_scheduler',
          status: outcome.status,
          externalPostId: outcome.externalPostId,
          message: outcome.message,
        });
        if (outcome.status === 'published') {
          await updateContentProject(dbUser.id, workspace.id, proj.id, { status: 'published' });
        }
        results.push({
          projectId: proj.id,
          title: proj.title,
          ...outcome,
        });
      }

      res.json({
        dueCount: dueProjects.length,
        results,
      });
    } catch (error: unknown) {
      console.error('POST /api/calendar/run-auto-dispatch error:', error);
      res.status(500).json({ error: 'Auto-dispatch run failed.' });
    }
  });

  // AI-Driven Post Performance Predictor (read saved + run live prediction)
  app.get('/api/studio/predictions/:projectId', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { dbUser, workspace } = await resolveUserAndWorkspace(req);
      if (!workspace) {
        res.status(404).json({ error: 'Project workspace not found.' });
        return;
      }
      const projectId = String(req.params.projectId || '').trim();
      if (!isValidUuid(projectId)) {
        res.status(400).json({ error: 'Invalid project ID.' });
        return;
      }
      const predictions = await listPerformancePredictions(
        dbUser.id,
        workspace.id,
        projectId,
      );
      res.json({ predictions });
    } catch (error: unknown) {
      console.error('GET /api/studio/predictions/:projectId error:', error);
      res.status(500).json({ error: 'Failed to load predictions.' });
    }
  });

  app.post('/api/studio/predict', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { dbUser, workspace } = await resolveUserAndWorkspace(req);
      if (!workspace) {
        res.status(404).json({ error: 'Project workspace not found.' });
        return;
      }
      const { projectId, platform = 'Instagram', blueprintOverride, socialCopyOverride } =
        req.body ?? {};

      if (!isValidUuid(projectId)) {
        res.status(400).json({ error: 'Valid projectId is required.' });
        return;
      }
      const resolvedPlatform: SocialPlatform = ALLOWED_PLATFORMS.has(platform)
        ? (platform as SocialPlatform)
        : 'Instagram';

      const project = await getContentProject(dbUser.id, workspace.id, projectId);
      if (!project) {
        res.status(404).json({ error: 'Content item not found.' });
        return;
      }

      const [historicalAnalytics, activityLogs] = await Promise.all([
        listPostAnalytics(dbUser.id, workspace.id),
        listPersonaActivityLogs(dbUser.id, workspace.id, project.targetPersona, resolvedPlatform),
      ]);

      const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      const topWindows = activityLogs
        .slice(0, 3)
        .map(
          (l) =>
            `${dayNames[l.dayOfWeek]} ${formatHourLabel(l.hourOfDay)} (${l.activityScore}/100)`,
        );

      const prediction = await predictPostPerformance({
        workspace: toPromptContext(workspace),
        title: project.title,
        format: project.format as ProjectFormat,
        contentPillar: project.contentPillar as ContentPillar,
        targetPersona: project.targetPersona as TargetPersona,
        platform: resolvedPlatform,
        blueprint:
          blueprintOverride && typeof blueprintOverride === 'object'
            ? blueprintOverride
            : project.blueprintJson,
        socialCopy:
          socialCopyOverride && typeof socialCopyOverride === 'object'
            ? socialCopyOverride
            : project.socialCopy,
        historicalAnalytics: historicalAnalytics.map((a) => ({
          projectTitle: a.projectTitle,
          contentPillar: a.contentPillar,
          targetPersona: a.targetPersona,
          platform: a.platform,
          views: a.views,
          saves: a.saves,
          shares: a.shares,
          linkClicks: a.linkClicks,
          notes: a.notes,
        })),
        topPersonaWindows: topWindows,
      });

      const saved = await createPerformancePrediction(dbUser.id, workspace.id, {
        projectId: project.id,
        platform: resolvedPlatform,
        ...prediction,
      });

      res.status(201).json({ prediction: saved });
    } catch (error: unknown) {
      console.error('POST /api/studio/predict error:', error);
      res.status(500).json({
        error:
          error instanceof Error
            ? error.message
            : 'Performance prediction failed. Please try again.',
      });
    }
  });

  // Segregated Public Social Account Audits & Anti-Duplication Intelligence
  app.get('/api/social-accounts', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { dbUser, workspace } = await resolveUserAndWorkspace(req);
      if (!workspace) {
        res.status(404).json({ error: 'Project workspace not found.' });
        return;
      }
      const platformQuery =
        typeof req.query.platform === 'string' &&
        ALLOWED_SOCIAL_AUDIT_PLATFORMS.has(req.query.platform as SocialAuditPlatform)
          ? (req.query.platform as SocialAuditPlatform)
          : undefined;
      const accounts = await listSocialAccountAudits(dbUser.id, workspace.id, platformQuery);
      const totalAnalyzedPosts = accounts.reduce((sum, a) => sum + a.posts.length, 0);
      const totalPublicPostsReported = accounts.reduce((sum, a) => sum + a.totalPublicPostsCount, 0);
      res.json({
        accounts,
        summary: {
          connectedAccounts: accounts.length,
          totalAnalyzedPosts,
          totalPublicPostsReported,
        },
      });
    } catch (error: unknown) {
      console.error('GET /api/social-accounts error:', error);
      res.status(500).json({ error: 'Failed to load connected social accounts.' });
    }
  });

  app.post('/api/social-accounts/extract', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { dbUser, workspace } = await resolveUserAndWorkspace(req);
      if (!workspace) {
        res.status(404).json({ error: 'Project workspace not found.' });
        return;
      }
      const { profileUrl, platform } = req.body ?? {};
      if (typeof profileUrl !== 'string' || !profileUrl.trim()) {
        res.status(400).json({ error: 'Enter a secure https:// social account or page link.' });
        return;
      }
      if (profileUrl.trim().length > 500) {
        res.status(400).json({ error: 'Social account URL is too long.' });
        return;
      }
      const expectedPlatform =
        typeof platform === 'string' && platform.trim()
          ? ALLOWED_SOCIAL_AUDIT_PLATFORMS.has(platform as SocialAuditPlatform)
            ? (platform as SocialAuditPlatform)
            : null
          : undefined;
      if (expectedPlatform === null) {
        res.status(400).json({ error: 'Unsupported social platform selected.' });
        return;
      }

      const extracted = await extractPublicSocialAccount({
        profileUrl: profileUrl.trim(),
        expectedPlatform,
        workspaceName: workspace.name,
      });

      const saved = await upsertSocialAccountAudit(dbUser.id, workspace.id, extracted);
      res.status(201).json({ account: saved });
    } catch (error: unknown) {
      if (error instanceof PrivateSocialAccountError) {
        res.status(422).json({ error: error.message, code: error.code });
        return;
      }
      const message =
        error instanceof Error ? error.message : 'Failed to extract public social account details.';
      const isClientError =
        /https|valid|domain|platform|private|single|handle|port|credentials|local|system page/i.test(
          message,
        );
      console.error('POST /api/social-accounts/extract error:', error);
      res.status(isClientError ? 400 : 500).json({ error: message });
    }
  });

  app.post('/api/social-accounts/:id/resync', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { dbUser, workspace } = await resolveUserAndWorkspace(req);
      if (!workspace) {
        res.status(404).json({ error: 'Project workspace not found.' });
        return;
      }
      const accountId = req.params.id;
      if (!isValidUuid(accountId)) {
        res.status(400).json({ error: 'Invalid social account ID.' });
        return;
      }
      const existing = await getSocialAccountAudit(dbUser.id, workspace.id, accountId);
      if (!existing) {
        res.status(404).json({ error: 'Connected social account not found.' });
        return;
      }
      const extracted = await extractPublicSocialAccount({
        profileUrl: existing.profileUrl,
        expectedPlatform: existing.platform,
        workspaceName: workspace.name,
      });
      const updated = await upsertSocialAccountAudit(dbUser.id, workspace.id, extracted);
      res.json({ account: updated });
    } catch (error: unknown) {
      if (error instanceof PrivateSocialAccountError) {
        res.status(422).json({ error: error.message, code: error.code });
        return;
      }
      console.error('POST /api/social-accounts/:id/resync error:', error);
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to re-sync social account.',
      });
    }
  });

  app.delete('/api/social-accounts/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { dbUser, workspace } = await resolveUserAndWorkspace(req);
      if (!workspace) {
        res.status(404).json({ error: 'Project workspace not found.' });
        return;
      }
      const accountId = req.params.id;
      if (!isValidUuid(accountId)) {
        res.status(400).json({ error: 'Invalid social account ID.' });
        return;
      }
      const deleted = await deleteSocialAccountAudit(dbUser.id, workspace.id, accountId);
      if (!deleted) {
        res.status(404).json({ error: 'Social account not found.' });
        return;
      }
      res.json({ deletedId: deleted.id });
    } catch (error: unknown) {
      console.error('DELETE /api/social-accounts/:id error:', error);
      res.status(500).json({ error: 'Failed to remove social account.' });
    }
  });

  app.post('/api/social-accounts/:id/posts/extract', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { dbUser, workspace } = await resolveUserAndWorkspace(req);
      if (!workspace) {
        res.status(404).json({ error: 'Project workspace not found.' });
        return;
      }
      const accountId = req.params.id;
      if (!isValidUuid(accountId)) {
        res.status(400).json({ error: 'Invalid social account ID.' });
        return;
      }
      const account = await getSocialAccountAudit(dbUser.id, workspace.id, accountId);
      if (!account) {
        res.status(404).json({ error: 'Connected social account not found.' });
        return;
      }
      const { postUrl } = req.body ?? {};
      if (typeof postUrl !== 'string' || !postUrl.trim() || postUrl.trim().length > 500) {
        res.status(400).json({ error: `Enter a valid https:// ${account.platform} post link.` });
        return;
      }

      const analyzed = await extractSinglePublicSocialPost({
        postUrl: postUrl.trim(),
        expectedPlatform: account.platform,
        accountHandle: account.handle,
      });

      const result = await addSocialAccountPost(dbUser.id, workspace.id, account.id, analyzed);
      if (!result) {
        res.status(404).json({ error: 'Social account not found.' });
        return;
      }
      res.status(201).json(result);
    } catch (error: unknown) {
      if (error instanceof PrivateSocialAccountError) {
        res.status(422).json({ error: error.message, code: error.code });
        return;
      }
      const message =
        error instanceof Error ? error.message : 'Failed to extract public social post.';
      const isClientError = /https|valid|domain|platform|private|handle|port|credentials|local/i.test(
        message,
      );
      console.error('POST /api/social-accounts/:id/posts/extract error:', error);
      res.status(isClientError ? 400 : 500).json({ error: message });
    }
  });

  app.delete('/api/social-accounts/:id/posts/:postId', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { dbUser, workspace } = await resolveUserAndWorkspace(req);
      if (!workspace) {
        res.status(404).json({ error: 'Project workspace not found.' });
        return;
      }
      const { id: accountId, postId } = req.params;
      if (!isValidUuid(accountId) || !isValidUuid(postId)) {
        res.status(400).json({ error: 'Invalid account or post ID.' });
        return;
      }
      const deleted = await deleteSocialAccountPost(dbUser.id, workspace.id, accountId, postId);
      if (!deleted) {
        res.status(404).json({ error: 'Analyzed post not found.' });
        return;
      }
      res.json({ deletedPostId: deleted.id });
    } catch (error: unknown) {
      console.error('DELETE /api/social-accounts/:id/posts/:postId error:', error);
      res.status(500).json({ error: 'Failed to remove analyzed post.' });
    }
  });

  app.post('/api/social-accounts/check-duplicacy', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { dbUser, workspace } = await resolveUserAndWorkspace(req);
      if (!workspace) {
        res.status(404).json({ error: 'Project workspace not found.' });
        return;
      }
      const { text, accountId, platform } = req.body ?? {};
      if (typeof text !== 'string' || !text.trim()) {
        res.status(400).json({ error: 'Provide a topic, hook, or brief to check for duplicates.' });
        return;
      }
      const safeAccountId = isValidUuid(accountId) ? accountId.trim() : undefined;
      const safePlatform =
        typeof platform === 'string' &&
        ALLOWED_SOCIAL_AUDIT_PLATFORMS.has(platform as SocialAuditPlatform)
          ? (platform as SocialAuditPlatform)
          : undefined;

      const accounts = await listSocialAccountAudits(dbUser.id, workspace.id);
      const report = computeDuplicacyAgainstHistory(text.trim().slice(0, 3000), accounts, {
        accountId: safeAccountId,
        platform: safePlatform,
      });
      res.json({ report });
    } catch (error: unknown) {
      console.error('POST /api/social-accounts/check-duplicacy error:', error);
      res.status(500).json({ error: 'Failed to check content duplicacy.' });
    }
  });

  // Catch unknown /api/* routes with JSON 404 instead of SPA HTML
  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Vite dev middleware or static production serving
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Social Studio server running on http://0.0.0.0:${PORT}`);
  });

  const gracefulShutdown = (signal: string) => {
    console.log(`Received ${signal}; shutting down Social Studio gracefully...`);
    server.close(async () => {
      try {
        await createPool().end();
      } catch {
        // pool may already be closed
      }
      process.exit(0);
    });
  };

  process.once('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.once('SIGINT', () => gracefulShutdown('SIGINT'));
}

startServer().catch((err) => {
  console.error('Failed to start Social Studio server:', err);
  process.exit(1);
});
