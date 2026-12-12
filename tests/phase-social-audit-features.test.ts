import 'dotenv/config';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ALLOWED_SOCIAL_AUDIT_PLATFORMS,
  SOCIAL_AUDIT_PLATFORMS,
  buildAntiDuplicationPromptContext,
  computeDuplicacyAgainstHistory,
  createEmptyFormatBreakdown,
  detectPrivateAccountSignals,
  formatCompactCount,
  parseAndValidateSocialUrl,
} from '../src/lib/socialAuditUtils.ts';
import {
  addSocialAccountPost,
  createWorkspace,
  deleteSocialAccountAudit,
  deleteSocialAccountPost,
  deleteWorkspace,
  getOrCreateUser,
  getSocialAccountAudit,
  listSocialAccountAudits,
  upsertSocialAccountAudit,
} from '../src/db/repository.ts';
import type { SocialAccountAudit } from '../src/types/studio.ts';

const BASE_URL = 'http://127.0.0.1:3000';

describe('Feature Tests: Segregated Public Social Accounts & Anti-Duplication', () => {
  it('validates strict HTTPS social URLs across all 7 platforms and enforces platform segregation', () => {
    assert.equal(SOCIAL_AUDIT_PLATFORMS.length, 7);
    assert.equal(ALLOWED_SOCIAL_AUDIT_PLATFORMS.size, 7);

    const ig = parseAndValidateSocialUrl('https://www.instagram.com/nike/', 'Instagram');
    assert.equal(ig.platform, 'Instagram');
    assert.equal(ig.handle, 'nike');
    assert.equal(ig.isPostUrl, false);

    const igReel = parseAndValidateSocialUrl('https://instagram.com/reel/C8abc123/', 'Instagram');
    assert.equal(igReel.platform, 'Instagram');
    assert.equal(igReel.isPostUrl, true);

    const li = parseAndValidateSocialUrl('https://www.linkedin.com/company/stripe/', 'LinkedIn');
    assert.equal(li.platform, 'LinkedIn');
    assert.equal(li.handle, 'company/stripe');
    assert.equal(li.isPostUrl, false);

    const yt = parseAndValidateSocialUrl('https://www.youtube.com/@mkbhd', 'YouTube');
    assert.equal(yt.platform, 'YouTube');
    assert.equal(yt.handle, 'mkbhd');
    assert.equal(yt.isPostUrl, false);

    const ytShort = parseAndValidateSocialUrl('https://www.youtube.com/shorts/abc123xyz', 'YouTube');
    assert.equal(ytShort.platform, 'YouTube');
    assert.equal(ytShort.isPostUrl, true);

    const xProfile = parseAndValidateSocialUrl('https://x.com/vercel', 'X');
    assert.equal(xProfile.platform, 'X');
    assert.equal(xProfile.handle, 'vercel');
    assert.equal(xProfile.isPostUrl, false);

    const fbPage = parseAndValidateSocialUrl('https://www.facebook.com/nasa', 'Facebook');
    assert.equal(fbPage.platform, 'Facebook');
    assert.equal(fbPage.handle, 'nasa');

    const tiktok = parseAndValidateSocialUrl('https://www.tiktok.com/@duolingo', 'TikTok');
    assert.equal(tiktok.platform, 'TikTok');
    assert.equal(tiktok.handle, 'duolingo');

    const threads = parseAndValidateSocialUrl('https://www.threads.net/@zuck', 'Threads');
    assert.equal(threads.platform, 'Threads');
    assert.equal(threads.handle, 'zuck');

    // Enforce cross-platform segregation (reject mismatched platform URLs)
    assert.throws(
      () => parseAndValidateSocialUrl('https://www.youtube.com/@mkbhd', 'Instagram'),
      /belongs to YouTube, not Instagram/i,
    );

    // Block insecure HTTP, non-social domains, system pages, custom ports, and credentials
    const rejected = [
      'http://instagram.com/nike',
      'javascript:alert(1)',
      'https://evil.example.com/instagram.com/nike',
      'https://instagram.com:8443/nike',
      'https://user:pass@instagram.com/nike',
      'https://instagram.com/login',
      'https://instagram.com/',
      'https://127.0.0.1/nike',
    ];
    for (const bad of rejected) {
      assert.throws(() => parseAndValidateSocialUrl(bad), `Expected rejection for: ${bad}`);
    }
  });

  it('detects private or protected social accounts and blocks private extraction', () => {
    const igPrivate = detectPrivateAccountSignals(
      '<html><body><h2>This Account is Private</h2><p>Follow to see their photos and videos.</p></body></html>',
      'Instagram',
    );
    assert.equal(igPrivate.isPrivate, true);
    assert.ok(igPrivate.reason && igPrivate.reason.includes('private'));

    const igJsonPrivate = detectPrivateAccountSignals('{"user":{"is_private":true}}', 'Instagram');
    assert.equal(igJsonPrivate.isPrivate, true);

    const xProtected = detectPrivateAccountSignals('These posts are protected', 'X');
    assert.equal(xProtected.isPrivate, true);

    const tiktokPrivate = detectPrivateAccountSignals('{"privateAccount":true}', 'TikTok');
    assert.equal(tiktokPrivate.isPrivate, true);

    const publicHtml = detectPrivateAccountSignals(
      '<html><title>Nike (@nike) • Instagram photos and videos</title><body>1,240 Posts</body></html>',
      'Instagram',
    );
    assert.equal(publicHtml.isPrivate, false);
    assert.equal(publicHtml.reason, null);
  });

  it('flags duplicate ideas accurately, supports per-handle scoping, and builds AI anti-duplication guard context', () => {
    const mockAccounts: SocialAccountAudit[] = [
      {
        id: 'acc-ig-1',
        workspaceId: 'ws-1',
        platform: 'Instagram',
        profileUrl: 'https://www.instagram.com/acmeroasters',
        handle: 'acmeroasters',
        displayName: 'Acme Roasters',
        bio: 'Small-batch specialty coffee',
        visibilityStatus: 'public',
        followersCount: 18400,
        totalPublicPostsCount: 42,
        analyzedPostsCount: 2,
        formatBreakdown: { ...createEmptyFormatBreakdown(), reel: 20, carousel: 12, single_post: 10 },
        accountThemesSummary: 'Espresso dialing tips and pour-over bloom ratios',
        dedupeKeywords: ['espresso', 'dialing', 'grind', 'pour-over', 'bloom'],
        groundingSources: [],
        lastSyncedAt: new Date().toISOString(),
        createdAt: new Date().toISOString(),
        posts: [
          {
            id: 'post-ig-1',
            accountId: 'acc-ig-1',
            workspaceId: 'ws-1',
            platform: 'Instagram',
            postUrl: 'https://www.instagram.com/reel/abc123',
            postType: 'reel',
            title: '3 Espresso Grind Size Mistakes Ruining Your Morning Shot',
            description: 'Shows channeling from coarse grind, bitter extraction from overly fine grind, and the 28-second golden ratio.',
            contentContext: 'Already covered espresso grind size calibration and 28-second extraction troubleshooting for home baristas.',
            topics: ['espresso', 'grind size', 'extraction', 'morning shot'],
            publishedAtLabel: '2 weeks ago',
            likesCount: 4200,
            commentsCount: 185,
            sharesCount: 610,
            viewsCount: 94500,
            metricsVisibility: 'visible',
            sourceMethod: 'account_scan',
            createdAt: new Date().toISOString(),
          },
        ],
      },
      {
        id: 'acc-li-1',
        workspaceId: 'ws-1',
        platform: 'LinkedIn',
        profileUrl: 'https://www.linkedin.com/company/acmeroasters',
        handle: 'company/acmeroasters',
        displayName: 'Acme Roasters B2B',
        bio: 'Direct-trade wholesale coffee partner',
        visibilityStatus: 'public',
        followersCount: 5400,
        totalPublicPostsCount: 19,
        analyzedPostsCount: 1,
        formatBreakdown: { ...createEmptyFormatBreakdown(), carousel: 8, single_post: 11 },
        accountThemesSummary: 'Direct-trade farmer pricing transparency and wholesale cafe margins',
        dedupeKeywords: ['wholesale', 'direct-trade', 'cafe margins'],
        groundingSources: [],
        lastSyncedAt: new Date().toISOString(),
        createdAt: new Date().toISOString(),
        posts: [
          {
            id: 'post-li-1',
            accountId: 'acc-li-1',
            workspaceId: 'ws-1',
            platform: 'LinkedIn',
            postUrl: 'https://www.linkedin.com/posts/acmeroasters_wholesale-margins',
            postType: 'carousel',
            title: 'How Direct-Trade Coffee Sourcing Improves Wholesale Cafe Margins',
            description: '5-slide financial breakdown comparing distributor markups against direct farm contracts.',
            contentContext: 'Already covered wholesale cafe profit margins and direct-trade sourcing economics.',
            topics: ['direct-trade', 'wholesale', 'cafe margins', 'sourcing'],
            publishedAtLabel: '1 month ago',
            likesCount: 310,
            commentsCount: 42,
            sharesCount: 28,
            viewsCount: null,
            metricsVisibility: 'visible',
            sourceMethod: 'account_scan',
            createdAt: new Date().toISOString(),
          },
        ],
      },
    ];

    // High duplicate match against Instagram reel
    const dupCheck = computeDuplicacyAgainstHistory(
      'Make a reel about espresso grind size mistakes ruining your morning shot extraction',
      mockAccounts,
    );
    assert.equal(dupCheck.hasPotentialDuplicate, true);
    assert.equal(dupCheck.riskLevel, 'high');
    assert.ok(dupCheck.maxSimilarityScore >= 65);
    assert.equal(dupCheck.matches[0]?.postId, 'post-ig-1');

    // Segregated scope: checking same espresso prompt ONLY against LinkedIn handle should show no duplicate
    const liScoped = computeDuplicacyAgainstHistory(
      'Make a reel about espresso grind size mistakes ruining your morning shot extraction',
      mockAccounts,
      { accountId: 'acc-li-1' },
    );
    assert.equal(liScoped.hasPotentialDuplicate, false);
    assert.equal(liScoped.checkedAccountsCount, 1);

    // Completely fresh topic should be All Clear across all accounts
    const freshCheck = computeDuplicacyAgainstHistory(
      'Cold brew nitro keg maintenance checklist for summer outdoor music festivals',
      mockAccounts,
    );
    assert.equal(freshCheck.hasPotentialDuplicate, false);
    assert.equal(freshCheck.riskLevel, 'none');

    // Prompt guard includes both segregated accounts, format breakdown, and visible metrics
    const guardPrompt = buildAntiDuplicationPromptContext(mockAccounts, {
      targetAccountId: 'acc-ig-1',
    });
    assert.ok(guardPrompt.includes('ANTI-DUPLICATION GUARD'));
    assert.ok(guardPrompt.includes('Instagram (@acmeroasters)'));
    assert.ok(guardPrompt.includes('3 Espresso Grind Size Mistakes'));
    assert.ok(guardPrompt.includes('94.5K views'));
    assert.ok(guardPrompt.includes('LinkedIn (@company/acmeroasters)'));

    // Compact number formatter handles visible & hidden metrics cleanly
    assert.equal(formatCompactCount(94500), '94.5K');
    assert.equal(formatCompactCount(1_250_000), '1.3M');
    assert.equal(formatCompactCount(null), '—');
  });

  it('persists segregated social accounts & posts in Cloud SQL, supports resync & single-post links, and cascades cleanly on delete', async () => {
    const testUid = `social-audit-e2e-${Date.now()}`;
    const dbUser = await getOrCreateUser(testUid, `${testUid}@test.local`, 'Social Audit Tester');
    const ws = await createWorkspace(dbUser.id, {
      name: 'Audit Test Brand',
      industry: 'SaaS',
      contentPillars: ['Product Tips'],
      targetPersonas: ['Founders'],
    });

    try {
      // 1. Save segregated Instagram public account
      const igSaved = await upsertSocialAccountAudit(dbUser.id, ws.id, {
        platform: 'Instagram',
        profileUrl: 'https://www.instagram.com/audittestbrand',
        handle: 'audittestbrand',
        displayName: 'Audit Test Brand',
        bio: 'Public SaaS creator channel',
        visibilityStatus: 'public',
        followersCount: 12400,
        totalPublicPostsCount: 18,
        formatBreakdown: { ...createEmptyFormatBreakdown(), reel: 10, carousel: 5, single_post: 3 },
        accountThemesSummary: 'SaaS onboarding tips and workflow reels',
        dedupeKeywords: ['onboarding', 'saas', 'workflow'],
        groundingSources: [{ title: 'Instagram Profile', uri: 'https://www.instagram.com/audittestbrand' }],
        posts: [
          {
            postUrl: 'https://www.instagram.com/reel/XYZ001',
            postType: 'reel',
            title: '3 Onboarding Bottlenecks Killing Trial Conversion',
            description: 'Walkthrough of frictionless signup flows.',
            contentContext: 'Covers signup friction and trial-to-paid onboarding steps.',
            topics: ['onboarding', 'trial conversion', 'saas'],
            publishedAtLabel: '3 days ago',
            likesCount: 840,
            commentsCount: 34,
            sharesCount: 92,
            viewsCount: 18200,
            metricsVisibility: 'visible',
            sourceMethod: 'account_scan',
          },
        ],
      });

      // 2. Save segregated YouTube public channel
      const ytSaved = await upsertSocialAccountAudit(dbUser.id, ws.id, {
        platform: 'YouTube',
        profileUrl: 'https://www.youtube.com/@audittestbrand',
        handle: 'audittestbrand',
        displayName: 'Audit Test Brand YT',
        bio: 'Deep product demos',
        visibilityStatus: 'public',
        followersCount: 6200,
        totalPublicPostsCount: 9,
        formatBreakdown: { ...createEmptyFormatBreakdown(), video: 6, short: 3 },
        accountThemesSummary: 'Product walkthroughs and founder interviews',
        dedupeKeywords: ['demo', 'product walkthrough'],
        groundingSources: [],
        posts: [
          {
            postUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
            postType: 'video',
            title: 'Full Product Demo: Automating Weekly Reports',
            description: 'End-to-end 8 minute tutorial.',
            contentContext: 'Covers automated weekly KPI report generation.',
            topics: ['weekly reports', 'automation', 'demo'],
            publishedAtLabel: '1 week ago',
            likesCount: 410,
            commentsCount: 27,
            sharesCount: null,
            viewsCount: 11900,
            metricsVisibility: 'visible',
            sourceMethod: 'account_scan',
          },
        ],
      });

      // Verify platform segregation filtering in DB
      const allAccounts = await listSocialAccountAudits(dbUser.id, ws.id);
      assert.equal(allAccounts.length, 2);

      const igOnly = await listSocialAccountAudits(dbUser.id, ws.id, 'Instagram');
      assert.equal(igOnly.length, 1);
      assert.equal(igOnly[0].platform, 'Instagram');
      assert.equal(igOnly[0].posts.length, 1);

      const ytOnly = await listSocialAccountAudits(dbUser.id, ws.id, 'YouTube');
      assert.equal(ytOnly.length, 1);
      assert.equal(ytOnly[0].platform, 'YouTube');

      // 3. Add a single public post link to Instagram account
      const addedPost = await addSocialAccountPost(dbUser.id, ws.id, igSaved.id, {
        postUrl: 'https://www.instagram.com/p/CAROUSEL99',
        postType: 'carousel',
        title: 'Pricing Page Teardown: 5 Visual Trust Signals',
        description: 'Annotated pricing cards breakdown.',
        contentContext: 'Covers SaaS pricing page social proof and tier anchoring.',
        topics: ['pricing page', 'trust signals'],
        publishedAtLabel: '5 days ago',
        likesCount: 520,
        commentsCount: 19,
        sharesCount: 45,
        viewsCount: null,
        metricsVisibility: 'visible',
        sourceMethod: 'post_link',
      });
      assert.ok(addedPost);
      assert.equal(addedPost.account.posts.length, 2);

      // 4. Re-syncing Instagram account replaces account_scan posts while preserving post_link posts!
      const resynced = await upsertSocialAccountAudit(dbUser.id, ws.id, {
        platform: 'Instagram',
        profileUrl: 'https://www.instagram.com/audittestbrand',
        handle: 'audittestbrand',
        displayName: 'Audit Test Brand',
        bio: 'Updated bio',
        visibilityStatus: 'public',
        followersCount: 12900,
        totalPublicPostsCount: 20,
        formatBreakdown: { ...createEmptyFormatBreakdown(), reel: 12, carousel: 5, single_post: 3 },
        accountThemesSummary: 'Updated themes',
        dedupeKeywords: ['onboarding', 'pricing page'],
        groundingSources: [],
        posts: [
          {
            postUrl: 'https://www.instagram.com/reel/XYZ002',
            postType: 'reel',
            title: 'Updated Scan Post',
            description: 'Freshly scanned reel.',
            contentContext: 'Fresh context.',
            topics: ['fresh'],
            publishedAtLabel: 'today',
            likesCount: 150,
            commentsCount: 8,
            sharesCount: 12,
            viewsCount: 3100,
            metricsVisibility: 'visible',
            sourceMethod: 'account_scan',
          },
        ],
      });
      assert.equal(resynced.posts.length, 2);
      assert.ok(resynced.posts.some((p) => p.sourceMethod === 'post_link'));
      assert.ok(resynced.posts.some((p) => p.title === 'Updated Scan Post'));

      // 5. Delete single post & delete account
      const deletedPost = await deleteSocialAccountPost(
        dbUser.id,
        ws.id,
        igSaved.id,
        addedPost.post.id,
      );
      assert.ok(deletedPost);
      const afterPostDelete = await getSocialAccountAudit(dbUser.id, ws.id, igSaved.id);
      assert.equal(afterPostDelete?.posts.length, 1);

      const deletedAcc = await deleteSocialAccountAudit(dbUser.id, ws.id, ytSaved.id);
      assert.ok(deletedAcc);
      const remaining = await listSocialAccountAudits(dbUser.id, ws.id);
      assert.equal(remaining.length, 1);
    } finally {
      // Cleanup workspace (cascades all social_account_audits and social_account_posts)
      await deleteWorkspace(dbUser.id, ws.id);
    }
  });

  it('enforces authentication on all live /api/social-accounts endpoints', async () => {
    const routes: Array<{ method: string; path: string; body?: unknown }> = [
      { method: 'GET', path: '/api/social-accounts' },
      { method: 'POST', path: '/api/social-accounts/extract', body: { profileUrl: 'https://instagram.com/nike' } },
      { method: 'POST', path: '/api/social-accounts/check-duplicacy', body: { text: 'test brief' } },
      { method: 'DELETE', path: '/api/social-accounts/00000000-0000-0000-0000-000000000000' },
    ];

    for (const r of routes) {
      const resp = await fetch(`${BASE_URL}${r.path}`, {
        method: r.method,
        headers: r.body ? { 'Content-Type': 'application/json' } : undefined,
        body: r.body ? JSON.stringify(r.body) : undefined,
      });
      assert.equal(resp.status, 401, `Expected 401 Unauthorized for ${r.method} ${r.path}`);
    }
  });
});
