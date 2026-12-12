import { relations } from 'drizzle-orm';
import {
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import type {
  OptimizationTip,
  ProductionBlueprint,
  SocialCopy,
  SocialFormatBreakdown,
  WordTimestamp,
} from '../types/studio.ts';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const brandWorkspaces = pgTable('brand_workspaces', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  tagline: text('tagline').default('').notNull(),
  websiteUrl: text('website_url').default('').notNull(),
  industry: text('industry').default('General').notNull(),
  description: text('description').default('').notNull(),
  primaryColor: text('primary_color').default('#2563EB').notNull(),
  darkColor: text('dark_color').default('#0B132B').notNull(),
  logoUrl: text('logo_url'),
  narratorName: text('narrator_name').default('').notNull(),
  narratorRole: text('narrator_role').default('').notNull(),
  narratorAvatarUrl: text('narrator_avatar_url'),
  brandVoice: text('brand_voice')
    .default('Clear, helpful, authentic, and engaging.')
    .notNull(),
  brandGuardrails: text('brand_guardrails')
    .default('Keep one clear idea per post. Avoid empty hype or unverified claims.')
    .notNull(),
  defaultCta: text('default_cta').default('Learn more at our website').notNull(),
  contentPillars: jsonb('content_pillars').$type<string[]>().default([]).notNull(),
  targetPersonas: jsonb('target_personas').$type<string[]>().default([]).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const brandAssets = pgTable('brand_assets', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  workspaceId: uuid('workspace_id').references(() => brandWorkspaces.id, {
    onDelete: 'cascade',
  }),
  name: text('name').notNull(),
  assetType: text('asset_type').notNull(),
  tag: text('tag').notNull(),
  fileUrl: text('file_url').notNull(),
  metadata: jsonb('metadata').$type<Record<string, unknown>>().default({}).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const contentProjects = pgTable('content_projects', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  workspaceId: uuid('workspace_id').references(() => brandWorkspaces.id, {
    onDelete: 'cascade',
  }),
  title: text('title').notNull(),
  format: text('format').notNull(),
  contentPillar: text('content_pillar').notNull(),
  targetPersona: text('target_persona').notNull(),
  userPrompt: text('user_prompt').notNull(),
  blueprintJson: jsonb('blueprint_json').$type<ProductionBlueprint>().notNull(),
  voiceoverUrl: text('voiceover_url'),
  wordTimestamps: jsonb('word_timestamps').$type<WordTimestamp[]>().default([]).notNull(),
  renderedMediaUrls: jsonb('rendered_media_urls').$type<string[]>().default([]).notNull(),
  socialCopy: jsonb('social_copy').$type<SocialCopy>().notNull(),
  status: text('status').default('draft').notNull(),
  scheduledFor: timestamp('scheduled_for', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const postAnalytics = pgTable('post_analytics', {
  id: uuid('id').defaultRandom().primaryKey(),
  projectId: uuid('project_id')
    .references(() => contentProjects.id, { onDelete: 'cascade' })
    .notNull(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  workspaceId: uuid('workspace_id').references(() => brandWorkspaces.id, {
    onDelete: 'cascade',
  }),
  platform: text('platform').notNull(),
  views: integer('views').default(0).notNull(),
  saves: integer('saves').default(0).notNull(),
  shares: integer('shares').default(0).notNull(),
  linkClicks: integer('link_clicks').default(0).notNull(),
  notes: text('notes'),
  recordedAt: timestamp('recorded_at', { withTimezone: true }).defaultNow().notNull(),
});

export const personaActivityLogs = pgTable('persona_activity_logs', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  workspaceId: uuid('workspace_id').references(() => brandWorkspaces.id, {
    onDelete: 'cascade',
  }),
  targetPersona: text('target_persona').notNull(),
  platform: text('platform').notNull(),
  dayOfWeek: integer('day_of_week').notNull(),
  hourOfDay: integer('hour_of_day').notNull(),
  activityScore: integer('activity_score').notNull(),
  sampleSize: integer('sample_size').default(120).notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const socialPublishLogs = pgTable('social_publish_logs', {
  id: uuid('id').defaultRandom().primaryKey(),
  projectId: uuid('project_id')
    .references(() => contentProjects.id, { onDelete: 'cascade' })
    .notNull(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  workspaceId: uuid('workspace_id').references(() => brandWorkspaces.id, {
    onDelete: 'cascade',
  }),
  platform: text('platform').notNull(),
  dispatchMode: text('dispatch_mode').notNull(),
  status: text('status').notNull(),
  externalPostId: text('external_post_id'),
  message: text('message').notNull(),
  dispatchedAt: timestamp('dispatched_at', { withTimezone: true }).defaultNow().notNull(),
});

export const performancePredictions = pgTable('performance_predictions', {
  id: uuid('id').defaultRandom().primaryKey(),
  projectId: uuid('project_id')
    .references(() => contentProjects.id, { onDelete: 'cascade' })
    .notNull(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  workspaceId: uuid('workspace_id').references(() => brandWorkspaces.id, {
    onDelete: 'cascade',
  }),
  platform: text('platform').notNull(),
  engagementScore: integer('engagement_score').notNull(),
  confidenceLevel: text('confidence_level').notNull(),
  estimatedViewsRange: text('estimated_views_range').notNull(),
  estimatedSavesRange: text('estimated_saves_range').notNull(),
  estimatedClicksRange: text('estimated_clicks_range').notNull(),
  historicalBenchmarkSummary: text('historical_benchmark_summary').notNull(),
  strengths: jsonb('strengths').$type<string[]>().default([]).notNull(),
  optimizationTips: jsonb('optimization_tips').$type<OptimizationTip[]>().default([]).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const socialAccountAudits = pgTable('social_account_audits', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  workspaceId: uuid('workspace_id')
    .references(() => brandWorkspaces.id, { onDelete: 'cascade' })
    .notNull(),
  platform: text('platform').notNull(),
  profileUrl: text('profile_url').notNull(),
  handle: text('handle').notNull(),
  displayName: text('display_name').default('').notNull(),
  bio: text('bio').default('').notNull(),
  visibilityStatus: text('visibility_status').default('public').notNull(),
  followersCount: integer('followers_count'),
  totalPublicPostsCount: integer('total_public_posts_count').default(0).notNull(),
  formatBreakdown: jsonb('format_breakdown')
    .$type<SocialFormatBreakdown>()
    .default({
      reel: 0,
      video: 0,
      carousel: 0,
      single_post: 0,
      short: 0,
      thread: 0,
      article: 0,
      other: 0,
    })
    .notNull(),
  accountThemesSummary: text('account_themes_summary').default('').notNull(),
  dedupeKeywords: jsonb('dedupe_keywords').$type<string[]>().default([]).notNull(),
  groundingSources: jsonb('grounding_sources')
    .$type<Array<{ title: string; uri: string }>>()
    .default([])
    .notNull(),
  lastSyncedAt: timestamp('last_synced_at', { withTimezone: true }).defaultNow().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const socialAccountPosts = pgTable('social_account_posts', {
  id: uuid('id').defaultRandom().primaryKey(),
  accountId: uuid('account_id')
    .references(() => socialAccountAudits.id, { onDelete: 'cascade' })
    .notNull(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  workspaceId: uuid('workspace_id')
    .references(() => brandWorkspaces.id, { onDelete: 'cascade' })
    .notNull(),
  platform: text('platform').notNull(),
  postUrl: text('post_url'),
  postType: text('post_type').default('single_post').notNull(),
  title: text('title').notNull(),
  description: text('description').default('').notNull(),
  contentContext: text('content_context').default('').notNull(),
  topics: jsonb('topics').$type<string[]>().default([]).notNull(),
  publishedAtLabel: text('published_at_label'),
  likesCount: integer('likes_count'),
  commentsCount: integer('comments_count'),
  sharesCount: integer('shares_count'),
  viewsCount: integer('views_count'),
  metricsVisibility: text('metrics_visibility').default('hidden').notNull(),
  sourceMethod: text('source_method').default('account_scan').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  workspaces: many(brandWorkspaces),
  brandAssets: many(brandAssets),
  contentProjects: many(contentProjects),
  postAnalytics: many(postAnalytics),
  personaActivityLogs: many(personaActivityLogs),
  socialPublishLogs: many(socialPublishLogs),
  performancePredictions: many(performancePredictions),
  socialAccountAudits: many(socialAccountAudits),
  socialAccountPosts: many(socialAccountPosts),
}));

export const brandWorkspacesRelations = relations(brandWorkspaces, ({ one, many }) => ({
  owner: one(users, {
    fields: [brandWorkspaces.userId],
    references: [users.id],
  }),
  brandAssets: many(brandAssets),
  contentProjects: many(contentProjects),
  postAnalytics: many(postAnalytics),
  personaActivityLogs: many(personaActivityLogs),
  socialPublishLogs: many(socialPublishLogs),
  performancePredictions: many(performancePredictions),
  socialAccountAudits: many(socialAccountAudits),
  socialAccountPosts: many(socialAccountPosts),
}));

export const brandAssetsRelations = relations(brandAssets, ({ one }) => ({
  owner: one(users, {
    fields: [brandAssets.userId],
    references: [users.id],
  }),
  workspace: one(brandWorkspaces, {
    fields: [brandAssets.workspaceId],
    references: [brandWorkspaces.id],
  }),
}));

export const contentProjectsRelations = relations(contentProjects, ({ one, many }) => ({
  owner: one(users, {
    fields: [contentProjects.userId],
    references: [users.id],
  }),
  workspace: one(brandWorkspaces, {
    fields: [contentProjects.workspaceId],
    references: [brandWorkspaces.id],
  }),
  analytics: many(postAnalytics),
  publishLogs: many(socialPublishLogs),
  predictions: many(performancePredictions),
}));

export const postAnalyticsRelations = relations(postAnalytics, ({ one }) => ({
  project: one(contentProjects, {
    fields: [postAnalytics.projectId],
    references: [contentProjects.id],
  }),
  owner: one(users, {
    fields: [postAnalytics.userId],
    references: [users.id],
  }),
  workspace: one(brandWorkspaces, {
    fields: [postAnalytics.workspaceId],
    references: [brandWorkspaces.id],
  }),
}));

export const personaActivityLogsRelations = relations(personaActivityLogs, ({ one }) => ({
  owner: one(users, {
    fields: [personaActivityLogs.userId],
    references: [users.id],
  }),
  workspace: one(brandWorkspaces, {
    fields: [personaActivityLogs.workspaceId],
    references: [brandWorkspaces.id],
  }),
}));

export const socialPublishLogsRelations = relations(socialPublishLogs, ({ one }) => ({
  project: one(contentProjects, {
    fields: [socialPublishLogs.projectId],
    references: [contentProjects.id],
  }),
  owner: one(users, {
    fields: [socialPublishLogs.userId],
    references: [users.id],
  }),
  workspace: one(brandWorkspaces, {
    fields: [socialPublishLogs.workspaceId],
    references: [brandWorkspaces.id],
  }),
}));

export const performancePredictionsRelations = relations(performancePredictions, ({ one }) => ({
  project: one(contentProjects, {
    fields: [performancePredictions.projectId],
    references: [contentProjects.id],
  }),
  owner: one(users, {
    fields: [performancePredictions.userId],
    references: [users.id],
  }),
  workspace: one(brandWorkspaces, {
    fields: [performancePredictions.workspaceId],
    references: [brandWorkspaces.id],
  }),
}));

export const socialAccountAuditsRelations = relations(socialAccountAudits, ({ one, many }) => ({
  owner: one(users, {
    fields: [socialAccountAudits.userId],
    references: [users.id],
  }),
  workspace: one(brandWorkspaces, {
    fields: [socialAccountAudits.workspaceId],
    references: [brandWorkspaces.id],
  }),
  posts: many(socialAccountPosts),
}));

export const socialAccountPostsRelations = relations(socialAccountPosts, ({ one }) => ({
  account: one(socialAccountAudits, {
    fields: [socialAccountPosts.accountId],
    references: [socialAccountAudits.id],
  }),
  owner: one(users, {
    fields: [socialAccountPosts.userId],
    references: [users.id],
  }),
  workspace: one(brandWorkspaces, {
    fields: [socialAccountPosts.workspaceId],
    references: [brandWorkspaces.id],
  }),
}));

