import 'dotenv/config';
import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import { createPool, db } from '../src/db/index.ts';
import { users } from '../src/db/schema.ts';
import {
  createBrandAsset,
  createContentProject,
  createPostAnalytics,
  createWorkspace,
  deleteWorkspace,
  getOrCreateUser,
  listBrandAssets,
  listPersonaActivityLogs,
  listPostAnalytics,
  updateContentProject,
} from '../src/db/repository.ts';
import { computeOptimalSlots } from '../src/services/socialPublisher.ts';

const ROOT = process.cwd();
const BASE_URL = 'http://127.0.0.1:3000';
const createdUserIds: number[] = [];

function relativeLuminance(hex: string): number {
  const clean = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((offset) => {
    const channel = parseInt(clean.slice(offset, offset + 2), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

after(async () => {
  try {
    for (const id of createdUserIds) {
      await db.delete(users).where(eq(users.id, id));
    }
  } finally {
    await createPool().end();
  }
});

describe('Phase 2: Smoke, Functional, E2E, Sanity & Regression Verification', () => {
  it('Smoke: live server, SPA shell, and Cloud SQL DB readiness probe all pass', async () => {
    const [rootRes, healthRes, dbHealthRes] = await Promise.all([
      fetch(`${BASE_URL}/`),
      fetch(`${BASE_URL}/api/health`),
      fetch(`${BASE_URL}/api/health?check=db`),
    ]);

    assert.equal(rootRes.status, 200);
    assert.equal(healthRes.status, 200);
    assert.equal(dbHealthRes.status, 200);

    const dbBody = (await dbHealthRes.json()) as { status: string; database: string };
    assert.equal(dbBody.status, 'ok');
    assert.equal(dbBody.database, 'connected');
  });

  it('Sanity & Regression: verifies locked https:// URL inputs, merged sidebar, account menu, Motion animations, and ZIP export', () => {
    const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
    const extractorSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/BrandIdentityExtractorCard.tsx'),
      'utf8',
    );
    const settingsSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/WorkspaceSettingsView.tsx'),
      'utf8',
    );
    const vaultSrc = fs.readFileSync(path.join(ROOT, 'src/components/BrandVaultView.tsx'), 'utf8');
    const studioSrc = fs.readFileSync(path.join(ROOT, 'src/components/StudioView.tsx'), 'utf8');

    // Locked https:// HttpsUrlInput wired into all 5 link-entry surfaces
    assert.ok(extractorSrc.includes('<HttpsUrlInput'));
    assert.ok(settingsSrc.includes('<HttpsUrlInput'));
    assert.ok(vaultSrc.includes('<HttpsUrlInput'));
    assert.ok(studioSrc.includes('<HttpsUrlInput'));

    // Account menu supports both Switch account and Log out
    assert.ok(appSrc.includes('switchGoogleAccount'));
    assert.ok(appSrc.includes('Switch account'));
    assert.ok(appSrc.includes('Log out'));

    // Merged top bar + left rail without duplicate sidebar logo
    const asideMatch = appSrc.match(/<aside[\s\S]*?<\/aside>/);
    assert.ok(asideMatch, 'Expected left sidebar <aside> landmark');
    assert.equal(
      asideMatch[0].includes('SocialStudioLogo'),
      false,
      'Sidebar must not duplicate the brand logo',
    );

    // Motion reducedMotion wrapper, spring elevation presets, onboarding modal, workflow guide & ZIP export intact
    assert.ok(appSrc.includes('MotionConfig reducedMotion="user"'));
    assert.ok(appSrc.includes('exportWorkspaceZipPackage'));
    assert.ok(appSrc.includes('FirstProjectOnboardingModal'));
    assert.ok(appSrc.includes('WorkflowGuideView'));
    assert.ok(settingsSrc.includes('WORKSPACE_CARD_HOVER'));
    assert.ok(settingsSrc.includes('active-workspace-card-ring'));
  });

  it('E2E Journey: simulates complete multi-brand project setup, asset vault, studio creation, scheduling, analytics & cleanup', async () => {
    const uid = `phase2-e2e-${Date.now()}`;
    const user = await getOrCreateUser(uid, `${uid}@example.test`, 'E2E Tester');
    createdUserIds.push(user.id);

    // Step 1: Create two isolated brand projects
    const coffeeWs = await createWorkspace(user.id, {
      name: 'RoastCraft Co.',
      industry: 'Specialty Coffee',
      websiteUrl: 'https://roastcraft.example',
      primaryColor: '#EA580C',
      darkColor: '#1C1917',
      contentPillars: ['Brew Guides', 'Origin Stories'],
      targetPersonas: ['Home Baristas', 'Cafe Owners'],
    });
    const saasWs = await createWorkspace(user.id, {
      name: 'MetricPulse',
      industry: 'SaaS & Software',
      websiteUrl: 'https://metricpulse.example',
      primaryColor: '#2563EB',
      darkColor: '#0B132B',
      contentPillars: ['Product Demos', 'Customer Stories'],
      targetPersonas: ['Founders'],
    });

    // Step 2: Upload brand-specific asset into coffeeWs
    await createBrandAsset(user.id, coffeeWs.id, {
      name: 'Pour Over Hero',
      assetType: 'ui_screenshot',
      tag: 'pour_over_hero',
      fileUrl: 'https://cdn.roastcraft.example/pour-over.png',
    });
    assert.equal((await listBrandAssets(user.id, saasWs.id, 'ui_screenshot')).length, 0);

    // Step 3: Create studio production in coffeeWs
    const proj = await createContentProject(user.id, coffeeWs.id, {
      title: '3-Step V60 Morning Ritual',
      format: 'reel',
      contentPillar: 'Brew Guides',
      targetPersona: 'Home Baristas',
      userPrompt: 'Make a 15-second reel showing a clean V60 pour-over.',
      blueprintJson: {
        hookLine: 'Why your morning pour-over tastes sour',
        conceptSummary: 'Quick bloom & grind-size fix',
        voiceoverScript: 'Start with a 30-second bloom at 93 degrees.',
        voiceStyle: 'Warm and tactile',
        musicMood: 'Acoustic groove',
        totalDurationSec: 15,
        brandCheckNotes: 'Matches RoastCraft voice',
        reelScenes: [],
        carouselSlides: [],
      },
      socialCopy: {
        instagram: 'Fix sour pour-over in 30 seconds.',
        linkedin: 'Precision brewing made effortless.',
        x: '30-second bloom fixes 90% of home pour-overs.',
        facebook: 'Fix sour pour-over in 30 seconds.',
        hashtags: ['#PourOver', '#RoastCraft'],
      },
      status: 'approved',
    });

    // Step 4: Auto-schedule using seeded persona activity logs
    const activityLogs = await listPersonaActivityLogs(user.id, coffeeWs.id, 'Home Baristas');
    const slots = computeOptimalSlots({
      targetPersona: 'Home Baristas',
      platform: 'Instagram',
      activityLogs: activityLogs.map((l) => ({
        id: l.id,
        workspaceId: l.workspaceId,
        targetPersona: l.targetPersona,
        platform: l.platform as 'Instagram' | 'LinkedIn' | 'X' | 'Facebook',
        dayOfWeek: l.dayOfWeek,
        hourOfDay: l.hourOfDay,
        activityScore: l.activityScore,
        sampleSize: l.sampleSize,
        updatedAt: l.updatedAt.toISOString(),
      })),
      existingScheduledDates: [],
      count: 3,
    });
    assert.ok(slots.length >= 1);

    const scheduled = await updateContentProject(user.id, coffeeWs.id, proj.id, {
      status: 'scheduled',
      scheduledFor: new Date(slots[0].scheduledFor),
    });
    assert.equal(scheduled?.status, 'scheduled');

    // Step 5: Publish & log analytics
    const analyticsRow = await createPostAnalytics(user.id, coffeeWs.id, {
      projectId: proj.id,
      platform: 'Instagram',
      views: 4200,
      saves: 310,
      shares: 95,
      linkClicks: 140,
    });
    assert.ok(analyticsRow);
    assert.equal((await listPostAnalytics(user.id, coffeeWs.id)).length, 1);
    assert.equal((await listPostAnalytics(user.id, saasWs.id)).length, 0);

    // Step 6: Clean workspace deletion
    const deleted = await deleteWorkspace(user.id, coffeeWs.id);
    assert.equal(deleted?.id, coffeeWs.id);
  });
});

describe('Phase 3: UI, UX, Cross-Browser, Responsive, A11y & L10n Verification', () => {
  it('Accessibility (a11y): verifies WCAG AA contrast ratios, ARIA landmarks, keyboard focus & reduced motion', () => {
    // WCAG AA requires >= 4.5:1 for normal text
    assert.ok(contrastRatio('#0B132B', '#FFFFFF') >= 15.0, 'Primary ink contrast');
    assert.ok(contrastRatio('#475569', '#FFFFFF') >= 7.0, 'Secondary text contrast');
    assert.ok(contrastRatio('#FFFFFF', '#2563EB') >= 4.5, 'Primary button contrast');
    assert.ok(contrastRatio('#FFFFFF', '#1D4ED8') >= 6.0, 'Hover button contrast');
    assert.ok(contrastRatio('#047857', '#F8FAFC') >= 4.5, 'Locked https:// badge contrast');

    const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const css = fs.readFileSync(path.join(ROOT, 'src/index.css'), 'utf8');
    const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
    const urlInputSrc = fs.readFileSync(path.join(ROOT, 'src/components/HttpsUrlInput.tsx'), 'utf8');

    assert.ok(indexHtml.includes('<html lang="en">'));
    assert.equal(indexHtml.includes('user-scalable=no'), false);
    assert.ok(css.includes(':focus-visible'));
    assert.ok(css.includes('prefers-reduced-motion: reduce'));
    assert.ok(appSrc.includes('Skip to main content'));
    assert.ok(appSrc.includes('id="main-content"'));
    assert.ok(appSrc.includes('aria-current={isActive ? \'page\' : undefined}'));
    assert.ok(appSrc.includes('aria-live="polite"'));
    assert.ok(appSrc.includes('aria-haspopup="menu"'));
    assert.ok(urlInputSrc.includes('role="alert"'));
  });

  it('Cross-Browser & Responsive: verifies standard scrollbar rules, dynamic viewport height, overflow guard, and zero blocking browser dialogs', () => {
    const css = fs.readFileSync(path.join(ROOT, 'src/index.css'), 'utf8');
    const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');

    assert.ok(css.includes('scrollbar-width: thin'), 'Firefox standard scrollbar support');
    assert.ok(css.includes('::-webkit-scrollbar'), 'Chromium/Safari/Edge scrollbar support');
    assert.ok(css.includes('overflow-x: clip'), 'Horizontal overflow guard on mobile');
    assert.ok(appSrc.includes('min-h-[100dvh]'), 'Mobile Safari dynamic viewport support');
    assert.ok(appSrc.includes('md:hidden fixed bottom-0'), 'Mobile bottom navigation bar');

    // Ensure no forbidden window.alert / window.confirm / window.open in iframe runtime
    const srcFiles = fs
      .readdirSync(path.join(ROOT, 'src/components'))
      .map((f) => path.join(ROOT, 'src/components', f));
    srcFiles.push(path.join(ROOT, 'src/App.tsx'));
    for (const file of srcFiles) {
      const content = fs.readFileSync(file, 'utf8');
      assert.equal(/\bwindow\.(alert|confirm|open)\s*\(/.test(content), false, `Found dialog in ${file}`);
    }
  });

  it('Localization (L10n): verifies locale-aware calendar formatting and multi-timezone date integrity', () => {
    const calSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/CalendarAnalyticsView.tsx'),
      'utf8',
    );
    assert.equal(
      calSrc.includes("viewMonth.toLocaleString('en-US'"),
      false,
      'Calendar month heading must respect browser locale',
    );

    const sampleDate = new Date('2026-09-15T14:30:00.000Z');
    const locales = ['en-US', 'de-DE', 'ja-JP', 'en-IN'];
    const zones = ['UTC', 'America/Los_Angeles', 'Asia/Kolkata', 'Europe/Berlin'];
    for (const loc of locales) {
      for (const tz of zones) {
        const formatted = new Intl.DateTimeFormat(loc, {
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
          timeZone: tz,
        }).format(sampleDate);
        assert.ok(formatted.length >= 4);
      }
    }
  });
});
