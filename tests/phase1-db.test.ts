import 'dotenv/config';
import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { eq } from 'drizzle-orm';
import { createPool, db } from '../src/db/index.ts';
import {
  brandAssets,
  brandWorkspaces,
  contentProjects,
  performancePredictions,
  personaActivityLogs,
  postAnalytics,
  socialPublishLogs,
  users,
} from '../src/db/schema.ts';
import {
  createBrandAsset,
  createContentProject,
  createPerformancePrediction,
  createPostAnalytics,
  createSocialPublishLog,
  createWorkspace,
  deleteBrandAsset,
  deleteContentProject,
  deleteWorkspace,
  getContentProject,
  getOrCreateUser,
  getWorkspace,
  listBrandAssets,
  listContentProjects,
  listPerformancePredictions,
  listPersonaActivityLogs,
  listPostAnalytics,
  listSocialPublishLogs,
  listWorkspaces,
  updateBrandAsset,
  updateContentProject,
  updateWorkspace,
  upsertPersonaActivityLog,
} from '../src/db/repository.ts';

const RUN_TAG = `phase1-test-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const createdUserIds: number[] = [];

after(async () => {
  try {
    for (const userId of createdUserIds) {
      await db.delete(users).where(eq(users.id, userId));
    }
  } finally {
    await createPool().end();
  }
});

describe('Database Testing: Cloud SQL PostgreSQL CRUD, Isolation & Cascade Integrity', () => {
  it('verifies full CRUD lifecycle, workspace/tenant isolation, metric clamping, and ON DELETE CASCADE', async () => {
    // 1. User upsert & idempotency
    const userA = await getOrCreateUser(`${RUN_TAG}-user-a`, `${RUN_TAG}-a@example.test`, 'Test User A');
    const userB = await getOrCreateUser(`${RUN_TAG}-user-b`, `${RUN_TAG}-b@example.test`, 'Test User B');
    createdUserIds.push(userA.id, userB.id);

    const userAUpdated = await getOrCreateUser(
      `${RUN_TAG}-user-a`,
      `${RUN_TAG}-a@example.test`,
      'Test User A Renamed',
    );
    assert.equal(userAUpdated.id, userA.id);
    assert.equal(userAUpdated.displayName, 'Test User A Renamed');

    // 2. Workspace creation auto-seeds starter audio assets & persona activity windows
    const wsA1 = await createWorkspace(userA.id, {
      name: 'Brand Alpha',
      industry: 'SaaS & Software',
      websiteUrl: 'https://alpha.example.com',
      primaryColor: '#2563EB',
      darkColor: '#0B132B',
      contentPillars: ['Product Demos', 'Customer Proof'],
      targetPersonas: ['Founders', 'Operators'],
    });
    const wsA2 = await createWorkspace(userA.id, {
      name: 'Brand Beta',
      industry: 'Specialty Coffee',
      websiteUrl: 'https://beta.example.com',
      primaryColor: '#EA580C',
      darkColor: '#1C1917',
      contentPillars: ['Brew Guides'],
      targetPersonas: ['Home Baristas'],
    });

    const userAWorkspaces = await listWorkspaces(userA.id);
    assert.equal(userAWorkspaces.length, 2);

    // Tenant isolation: User B cannot read or update User A's workspace
    assert.equal(await getWorkspace(userB.id, wsA1.id), null);
    assert.equal(await updateWorkspace(userB.id, wsA1.id, { name: 'Hijacked' }), null);

    // Starter audio stems & activity windows seeded for wsA1
    const seededAssets = await listBrandAssets(userA.id, wsA1.id);
    assert.equal(seededAssets.length, 2);
    const seededActivity = await listPersonaActivityLogs(userA.id, wsA1.id);
    assert.equal(seededActivity.length, 12); // 2 personas * 6 templates

    // Updating workspace with a new persona auto-seeds activity windows for the new persona
    const updatedWs = await updateWorkspace(userA.id, wsA1.id, {
      tagline: 'Ship twice as fast',
      targetPersonas: ['Founders', 'Operators', 'Designers'],
    });
    assert.equal(updatedWs?.tagline, 'Ship twice as fast');
    const designersLogs = await listPersonaActivityLogs(userA.id, wsA1.id, 'Designers');
    assert.equal(designersLogs.length, 6);

    // 3. Brand Asset CRUD + workspace isolation
    const customAsset = await createBrandAsset(userA.id, wsA1.id, {
      name: 'Dashboard Hero Screenshot',
      assetType: 'ui_screenshot',
      tag: 'dashboard_hero',
      fileUrl: 'https://cdn.example.com/dashboard.png',
      metadata: { width: 1440, height: 900 },
    });
    assert.equal(customAsset.workspaceId, wsA1.id);

    // Asset in wsA1 must NOT appear in wsA2
    const wsA2Screenshots = await listBrandAssets(userA.id, wsA2.id, 'ui_screenshot');
    assert.equal(wsA2Screenshots.length, 0);

    const updatedAsset = await updateBrandAsset(userA.id, wsA1.id, customAsset.id, {
      name: 'Dashboard Hero v2',
    });
    assert.equal(updatedAsset?.name, 'Dashboard Hero v2');

    // Cross-workspace update/delete must return null
    assert.equal(await updateBrandAsset(userA.id, wsA2.id, customAsset.id, { name: 'Wrong' }), null);
    assert.equal(await deleteBrandAsset(userB.id, wsA1.id, customAsset.id), null);

    // 4. Content Project CRUD
    const project = await createContentProject(userA.id, wsA1.id, {
      title: 'Q3 Workflow Reel',
      format: 'reel',
      contentPillar: 'Product Demos',
      targetPersona: 'Founders',
      userPrompt: 'Show automated reporting in 15 seconds',
      blueprintJson: {
        hookLine: 'Stop building reports manually',
        conceptSummary: 'Quick workflow walkthrough',
        voiceoverScript: 'Here is how teams automate weekly reports.',
        voiceStyle: 'Crisp and clear',
        musicMood: 'Upbeat',
        totalDurationSec: 15,
        brandCheckNotes: 'On brand',
        reelScenes: [],
        carouselSlides: [],
      },
      socialCopy: {
        instagram: 'Automate your weekly reports.',
        linkedin: 'How modern ops teams save 4 hours a week.',
        x: 'Stop building manual reports.',
        facebook: 'Automate your weekly reports.',
        hashtags: ['#Automation'],
      },
      status: 'draft',
    });

    assert.equal((await getContentProject(userA.id, wsA1.id, project.id))?.title, 'Q3 Workflow Reel');
    assert.equal(await getContentProject(userA.id, wsA2.id, project.id), null);

    const scheduledProject = await updateContentProject(userA.id, wsA1.id, project.id, {
      status: 'scheduled',
      scheduledFor: new Date('2026-07-01T15:00:00.000Z'),
    });
    assert.equal(scheduledProject?.status, 'scheduled');
    assert.equal((await listContentProjects(userA.id, wsA1.id, 'scheduled')).length, 1);

    // 5. Analytics, Activity Logs, Publish Logs & Predictions
    // Cross-workspace analytics insert must be rejected (null)
    assert.equal(
      await createPostAnalytics(userA.id, wsA2.id, {
        projectId: project.id,
        platform: 'LinkedIn',
        views: 1000,
        saves: 50,
        shares: 20,
        linkClicks: 35,
      }),
      null,
    );

    // Negative metrics must clamp to 0
    const analyticsRow = await createPostAnalytics(userA.id, wsA1.id, {
      projectId: project.id,
      platform: 'LinkedIn',
      views: -500,
      saves: 42.9,
      shares: 10,
      linkClicks: 19,
      notes: 'Strong founder saves',
    });
    assert.ok(analyticsRow);
    assert.equal(analyticsRow.views, 0);
    assert.equal(analyticsRow.saves, 42);
    const joinedAnalytics = await listPostAnalytics(userA.id, wsA1.id);
    assert.equal(joinedAnalytics.length, 1);
    assert.equal(joinedAnalytics[0]?.projectTitle, 'Q3 Workflow Reel');

    // Persona activity upsert clamps score to [1, 100] and updates existing slot in place
    const upserted1 = await upsertPersonaActivityLog(userA.id, wsA1.id, {
      targetPersona: 'Founders',
      platform: 'X',
      dayOfWeek: 1,
      hourOfDay: 14,
      activityScore: 150,
      sampleSize: 300,
    });
    assert.equal(upserted1.activityScore, 100);
    const upserted2 = await upsertPersonaActivityLog(userA.id, wsA1.id, {
      targetPersona: 'Founders',
      platform: 'X',
      dayOfWeek: 1,
      hourOfDay: 14,
      activityScore: 88,
      sampleSize: 320,
    });
    assert.equal(upserted2.id, upserted1.id);
    assert.equal(upserted2.activityScore, 88);

    const pubLog = await createSocialPublishLog(userA.id, wsA1.id, {
      projectId: project.id,
      platform: 'LinkedIn',
      dispatchMode: 'manual_push',
      status: 'requires_credentials',
      externalPostId: null,
      message: 'Credentials not configured in test',
    });
    assert.ok(pubLog);
    assert.equal((await listSocialPublishLogs(userA.id, wsA1.id, project.id)).length, 1);

    const pred = await createPerformancePrediction(userA.id, wsA1.id, {
      projectId: project.id,
      platform: 'LinkedIn',
      engagementScore: 84,
      confidenceLevel: 'Medium',
      estimatedViewsRange: '2,400–4,100',
      estimatedSavesRange: '90–160',
      estimatedClicksRange: '45–85',
      historicalBenchmarkSummary: 'Above workspace average',
      strengths: ['Sharp opening hook'],
      optimizationTips: [
        { category: 'cta', impact: 'Medium', suggestion: 'Tighten closing CTA' },
      ],
    });
    assert.ok(pred);
    assert.equal((await listPerformancePredictions(userA.id, wsA1.id, project.id)).length, 1);

    // 6. Cascade deletion verification on workspace delete
    const deletedWs = await deleteWorkspace(userA.id, wsA1.id);
    assert.equal(deletedWs?.id, wsA1.id);

    const [remAssets, remProjects, remAnalytics, remActivity, remPubLogs, remPreds] =
      await Promise.all([
        db.select().from(brandAssets).where(eq(brandAssets.workspaceId, wsA1.id)),
        db.select().from(contentProjects).where(eq(contentProjects.workspaceId, wsA1.id)),
        db.select().from(postAnalytics).where(eq(postAnalytics.workspaceId, wsA1.id)),
        db.select().from(personaActivityLogs).where(eq(personaActivityLogs.workspaceId, wsA1.id)),
        db.select().from(socialPublishLogs).where(eq(socialPublishLogs.workspaceId, wsA1.id)),
        db.select().from(performancePredictions).where(eq(performancePredictions.workspaceId, wsA1.id)),
      ]);

    assert.equal(remAssets.length, 0);
    assert.equal(remProjects.length, 0);
    assert.equal(remAnalytics.length, 0);
    assert.equal(remActivity.length, 0);
    assert.equal(remPubLogs.length, 0);
    assert.equal(remPreds.length, 0);

    // Also verify wsA2 remains intact until user cleanup
    assert.equal((await db.select().from(brandWorkspaces).where(eq(brandWorkspaces.id, wsA2.id))).length, 1);

    // Verify explicit single-item delete paths work too
    const tempProject = await createContentProject(userA.id, wsA2.id, {
      title: 'Temp Project',
      format: 'single_post',
      contentPillar: 'Brew Guides',
      targetPersona: 'Home Baristas',
      userPrompt: 'Temp',
      blueprintJson: {
        hookLine: 'Hook',
        conceptSummary: 'Summary',
        voiceoverScript: 'Script',
        voiceStyle: 'Warm',
        musicMood: 'Calm',
        totalDurationSec: 10,
        brandCheckNotes: 'Ok',
        reelScenes: [],
        carouselSlides: [],
      },
      socialCopy: { instagram: 'A', linkedin: 'B', x: 'C', facebook: 'D', hashtags: [] },
    });
    assert.equal((await deleteContentProject(userA.id, wsA2.id, tempProject.id))?.id, tempProject.id);
    assert.equal(await getContentProject(userA.id, wsA2.id, tempProject.id), null);
  });
});
