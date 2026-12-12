export type ProjectFormat = 'reel' | 'carousel' | 'single_post' | 'omnichannel_pack';

export type ContentPillar = string;

export type TargetPersona = string;

export type ProjectStatus = 'suggested' | 'draft' | 'approved' | 'scheduled' | 'published';

export type AssetType =
  | 'logo'
  | 'character_pose'
  | 'ui_screenshot'
  | 'screen_recording'
  | 'audio_track'
  | 'link'
  | 'text_note'
  | 'document';

export type AssetUploadMode = 'file' | 'link' | 'text' | 'markdown';

export interface BrandWorkspace {
  id: string;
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

export interface WorkspaceVisualContext {
  name: string;
  tagline: string;
  websiteUrl: string;
  primaryColor: string;
  darkColor: string;
  logoUrl?: string | null;
  narratorName?: string;
  narratorAvatarUrl?: string | null;
  defaultCta?: string;
  characterPoseMap?: Record<string, string>;
}

export interface StudioReferenceAttachment {
  id: string;
  kind: 'image' | 'link' | 'text' | 'markdown' | 'file';
  name: string;
  mimeType?: string;
  sizeBytes?: number;
  dataUrl?: string;
  url?: string;
  textContent?: string;
}

export type CharacterPoseKey = string;

export type CarouselTemplateType =
  | 'hook_cover'
  | 'problem_frame'
  | 'annotated_ui'
  | 'feature_breakdown'
  | 'cta_card';

export interface HighlightBox {
  x: number; // percentage 0-100
  y: number; // percentage 0-100
  width: number; // percentage 5-90
  height: number; // percentage 5-90
  label: string;
}

export interface CameraFocus {
  scale: number; // 1.0 - 1.55
  originX: number; // percentage 0-100
  originY: number; // percentage 0-100
}

export interface ReelScene {
  id: string;
  order: number;
  durationSec: number; // 2 - 7s
  sceneType: 'hook' | 'ui_demo' | 'benefit' | 'outro';
  headline: string;
  narration: string;
  captionText: string;
  uiAssetTag: string;
  uiImageUrl?: string;
  makPose: CharacterPoseKey;
  makPosition: 'bottom-right' | 'bottom-left' | 'center' | 'hidden';
  cameraFocus: CameraFocus;
  highlightBox?: HighlightBox;
  cursorTarget?: { x: number; y: number };
}

export interface CarouselSlideData {
  id: string;
  slideNumber: number;
  template: CarouselTemplateType;
  eyebrow: string;
  headline: string;
  body: string;
  calloutBadge?: string;
  uiAssetTag?: string;
  uiImageUrl?: string;
  makPose: CharacterPoseKey;
  highlightBox?: HighlightBox;
  bulletPoints?: string[];
  ctaText?: string;
}

export interface SocialCopy {
  instagram: string;
  linkedin: string;
  x: string;
  facebook: string;
  hashtags: string[];
}

export interface WordTimestamp {
  word: string;
  startSec: number;
  endSec: number;
  sceneId: string;
}

export type VoiceLanguage = 'en-US' | 'en-IN' | 'en-GB' | 'hi-IN' | 'hinglish';

export type VoiceGender = 'female' | 'male';

export type VoicePitch = 'very_low' | 'low' | 'normal' | 'high' | 'very_high';

export type VoiceEmotionTone =
  | 'neutral'
  | 'warm'
  | 'energetic'
  | 'confident'
  | 'calm'
  | 'dramatic'
  | 'cheerful'
  | 'empathetic';

export type PrebuiltVoiceName = 'Puck' | 'Charon' | 'Kore' | 'Fenrir' | 'Zephyr';

export type CustomVoiceMode = 'ai_clone_style' | 'direct';

export interface VoiceSettings {
  presetId: string;
  voiceName: PrebuiltVoiceName;
  language: VoiceLanguage;
  gender: VoiceGender;
  pitch: VoicePitch;
  pitchSemitones?: number; // -6.0 to +6.0 semitones
  speakingRate?: number; // 0.70 to 1.40x
  emotionTone?: VoiceEmotionTone;
  emotionIntensity?: number; // 0 - 100
  warmth?: number; // 0 - 100
  energy?: number; // 0 - 100
  customVoiceUrl?: string | null;
  customVoiceName?: string | null;
  customVoiceMode?: CustomVoiceMode;
}

export interface BgMusicSettings {
  presetId: string; // 'none', preset id, or 'custom'
  customMusicUrl?: string | null;
  customMusicName?: string | null;
  volume: number; // 0.0 - 1.0
}

export type VideoAspectRatio = '9:16' | '16:9' | '1:1' | '4:5' | '4:3';

export type VideoQuality = '480p' | '720p' | '1080p' | '1440p' | '2160p';

export interface VideoSettings {
  aspectRatio: VideoAspectRatio;
  quality: VideoQuality;
  fps: 30 | 60;
}

export interface ProductionBlueprint {
  hookLine: string;
  conceptSummary: string;
  voiceoverScript: string;
  voiceStyle: string;
  musicMood: string;
  totalDurationSec: number;
  brandCheckNotes: string;
  reelScenes: ReelScene[];
  carouselSlides: CarouselSlideData[];
  voiceSettings?: VoiceSettings;
  musicSettings?: BgMusicSettings;
  videoSettings?: VideoSettings;
}

export interface BrandAsset {
  id: string;
  workspaceId: string | null;
  name: string;
  assetType: AssetType;
  tag: string;
  fileUrl: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface ContentProject {
  id: string;
  workspaceId: string | null;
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
  scheduledFor: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PostAnalyticsRecord {
  id: string;
  workspaceId: string | null;
  projectId: string;
  projectTitle?: string;
  contentPillar?: string;
  targetPersona?: string;
  platform: SocialPlatform;
  views: number;
  saves: number;
  shares: number;
  linkClicks: number;
  notes: string | null;
  recordedAt: string;
}

export interface StrategySuggestion {
  id: string;
  title: string;
  hook: string;
  format: ProjectFormat;
  contentPillar: ContentPillar;
  targetPersona: TargetPersona;
  rationale: string;
  prompt: string;
  recommendedAssetTags: string[];
}

export interface HookRemixResult {
  originalStructure: string;
  brandAngle: string;
  hookOptions: Array<{
    hook: string;
    openingVisual: string;
    characterPose: string;
    pillar: string;
  }>;
  readyPrompt: string;
}

export type SocialPlatform = 'Instagram' | 'LinkedIn' | 'X' | 'Facebook';

export interface PersonaActivityLog {
  id: string;
  workspaceId: string | null;
  targetPersona: TargetPersona;
  platform: SocialPlatform;
  dayOfWeek: number; // 0 = Sun .. 6 = Sat
  hourOfDay: number; // 0 .. 23
  activityScore: number; // 1 .. 100
  sampleSize: number;
  updatedAt: string;
}

export interface OptimalSlotCandidate {
  scheduledFor: string; // ISO string
  dayLabel: string;
  timeLabel: string;
  platform: SocialPlatform;
  activityScore: number;
  reason: string;
}

export interface SocialPlatformStatus {
  platform: SocialPlatform;
  configured: boolean;
  requiredEnvVars: string[];
}

export interface SocialPublishLog {
  id: string;
  workspaceId: string | null;
  projectId: string;
  projectTitle?: string;
  platform: SocialPlatform;
  dispatchMode: 'auto_scheduler' | 'manual_push';
  status: 'published' | 'queued' | 'requires_credentials' | 'failed';
  externalPostId: string | null;
  message: string;
  dispatchedAt: string;
}

export interface OptimizationTip {
  category: 'hook' | 'visual_pacing' | 'social_copy' | 'cta' | 'timing';
  impact: 'High' | 'Medium';
  suggestion: string;
  suggestedReplacement?: string;
  targetField?: 'hookLine' | 'instagram' | 'linkedin' | 'x' | 'facebook';
}

export interface PerformancePrediction {
  id: string;
  workspaceId: string | null;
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
  createdAt: string;
}

export interface ExportedProjectTemplate {
  id: string;
  title: string;
  format: ProjectFormat;
  status: ProjectStatus;
  contentPillar: ContentPillar;
  targetPersona: TargetPersona;
  userPrompt: string;
  scheduledFor: string | null;
  blueprintJson: ProductionBlueprint;
  socialCopy: SocialCopy;
  voiceoverUrl: string | null;
  wordTimestamps: WordTimestamp[];
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceExportBundle {
  exportVersion: string;
  exportedAt: string;
  appName: string;
  workspace: Omit<BrandWorkspace, 'userId'>;
  assets: BrandAsset[];
  projectTemplates: ExportedProjectTemplate[];
  personaActivityLogs: PersonaActivityLog[];
  analytics: PostAnalyticsRecord[];
  publishLogs: SocialPublishLog[];
}

export interface ExtractedBrandIdentity {
  sourceType: 'website' | 'image' | 'pdf';
  name: string;
  industry: string;
  tagline: string;
  taglineDetected: boolean;
  description: string;
  websiteUrl: string;
  primaryColor: string;
  darkColor: string;
  surfaceColor: string;
  extractedPalette: string[];
  logoUrl: string | null;
  defaultCta: string;
  brandVoice: string;
  brandGuardrails: string;
  contentPillars: string[];
  targetPersonas: string[];
  narratorName: string;
  narratorRole: string;
  summary: string;
}

export type SocialAuditPlatform =
  | 'Instagram'
  | 'LinkedIn'
  | 'X'
  | 'Facebook'
  | 'YouTube'
  | 'TikTok'
  | 'Threads';

export type SocialPostType =
  | 'reel'
  | 'video'
  | 'carousel'
  | 'single_post'
  | 'short'
  | 'thread'
  | 'article'
  | 'other';

export interface SocialFormatBreakdown {
  reel: number;
  video: number;
  carousel: number;
  single_post: number;
  short: number;
  thread: number;
  article: number;
  other: number;
}

export interface SocialAccountPost {
  id: string;
  accountId: string;
  workspaceId: string | null;
  platform: SocialAuditPlatform;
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
  sourceMethod: 'account_scan' | 'post_link';
  createdAt: string;
}

export interface SocialAccountAudit {
  id: string;
  workspaceId: string | null;
  platform: SocialAuditPlatform;
  profileUrl: string;
  handle: string;
  displayName: string;
  bio: string;
  visibilityStatus: 'public' | 'private' | 'limited';
  followersCount: number | null;
  totalPublicPostsCount: number;
  analyzedPostsCount: number;
  formatBreakdown: SocialFormatBreakdown;
  accountThemesSummary: string;
  dedupeKeywords: string[];
  groundingSources: Array<{ title: string; uri: string }>;
  lastSyncedAt: string;
  createdAt: string;
  posts: SocialAccountPost[];
}

export interface DuplicacyMatch {
  postId: string;
  accountId: string;
  platform: SocialAuditPlatform;
  handle: string;
  postType: SocialPostType;
  title: string;
  contentContext: string;
  postUrl: string | null;
  similarityScore: number; // 0 - 100
  overlappingTopics: string[];
  reason: string;
}

export interface DuplicacyCheckResult {
  hasPotentialDuplicate: boolean;
  riskLevel: 'none' | 'low' | 'medium' | 'high';
  maxSimilarityScore: number;
  checkedPostsCount: number;
  checkedAccountsCount: number;
  matches: DuplicacyMatch[];
  freshAngleGuidance: string;
}
