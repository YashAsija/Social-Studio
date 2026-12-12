import type {
  DuplicacyCheckResult,
  DuplicacyMatch,
  SocialAccountAudit,
  SocialAuditPlatform,
  SocialFormatBreakdown,
  SocialPostType,
} from '../types/studio.ts';

export interface SocialPlatformSpec {
  id: SocialAuditPlatform;
  label: string;
  shortLabel: string;
  allowedHosts: string[];
  profilePlaceholder: string;
  postPlaceholder: string;
  accentHex: string;
  supportedFormats: SocialPostType[];
}

export const SOCIAL_AUDIT_PLATFORMS: SocialPlatformSpec[] = [
  {
    id: 'Instagram',
    label: 'Instagram',
    shortLabel: 'Instagram',
    allowedHosts: ['instagram.com', 'www.instagram.com', 'm.instagram.com'],
    profilePlaceholder: 'instagram.com/yourhandle',
    postPlaceholder: 'instagram.com/reel/CODE or instagram.com/p/CODE',
    accentHex: '#E1306C',
    supportedFormats: ['reel', 'carousel', 'single_post'],
  },
  {
    id: 'LinkedIn',
    label: 'LinkedIn',
    shortLabel: 'LinkedIn',
    allowedHosts: ['linkedin.com', 'www.linkedin.com', 'm.linkedin.com'],
    profilePlaceholder: 'linkedin.com/company/yourbrand or linkedin.com/in/yourname',
    postPlaceholder: 'linkedin.com/posts/yourhandle_activity-...',
    accentHex: '#0A66C2',
    supportedFormats: ['single_post', 'carousel', 'video', 'article'],
  },
  {
    id: 'X',
    label: 'X (Twitter)',
    shortLabel: 'X',
    allowedHosts: ['x.com', 'www.x.com', 'mobile.x.com', 'twitter.com', 'www.twitter.com', 'mobile.twitter.com'],
    profilePlaceholder: 'x.com/yourhandle',
    postPlaceholder: 'x.com/yourhandle/status/123456789',
    accentHex: '#0F172A',
    supportedFormats: ['single_post', 'thread', 'video'],
  },
  {
    id: 'Facebook',
    label: 'Facebook',
    shortLabel: 'Facebook',
    allowedHosts: ['facebook.com', 'www.facebook.com', 'm.facebook.com', 'fb.com', 'www.fb.com'],
    profilePlaceholder: 'facebook.com/yourpage',
    postPlaceholder: 'facebook.com/yourpage/posts/... or facebook.com/reel/...',
    accentHex: '#1877F2',
    supportedFormats: ['single_post', 'reel', 'video', 'carousel'],
  },
  {
    id: 'YouTube',
    label: 'YouTube',
    shortLabel: 'YouTube',
    allowedHosts: ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be'],
    profilePlaceholder: 'youtube.com/@yourchannel',
    postPlaceholder: 'youtube.com/watch?v=... or youtube.com/shorts/...',
    accentHex: '#DC2626',
    supportedFormats: ['video', 'short'],
  },
  {
    id: 'TikTok',
    label: 'TikTok',
    shortLabel: 'TikTok',
    allowedHosts: ['tiktok.com', 'www.tiktok.com', 'm.tiktok.com'],
    profilePlaceholder: 'tiktok.com/@yourhandle',
    postPlaceholder: 'tiktok.com/@yourhandle/video/123456789',
    accentHex: '#111827',
    supportedFormats: ['video', 'reel', 'carousel'],
  },
  {
    id: 'Threads',
    label: 'Threads',
    shortLabel: 'Threads',
    allowedHosts: ['threads.net', 'www.threads.net', 'threads.com', 'www.threads.com'],
    profilePlaceholder: 'threads.net/@yourhandle',
    postPlaceholder: 'threads.net/@yourhandle/post/...',
    accentHex: '#1E293B',
    supportedFormats: ['single_post', 'thread', 'carousel', 'video'],
  },
];

export const ALLOWED_SOCIAL_AUDIT_PLATFORMS = new Set<SocialAuditPlatform>(
  SOCIAL_AUDIT_PLATFORMS.map((p) => p.id),
);

export const POST_TYPE_LABELS: Record<SocialPostType, string> = {
  reel: 'Reel',
  video: 'Video',
  carousel: 'Carousel',
  single_post: 'Post',
  short: 'Short',
  thread: 'Thread',
  article: 'Article',
  other: 'Other',
};

export function createEmptyFormatBreakdown(): SocialFormatBreakdown {
  return {
    reel: 0,
    video: 0,
    carousel: 0,
    single_post: 0,
    short: 0,
    thread: 0,
    article: 0,
    other: 0,
  };
}

export interface ParsedSocialUrl {
  platform: SocialAuditPlatform;
  normalizedUrl: string;
  handle: string;
  isPostUrl: boolean;
}

const RESERVED_PATH_SEGMENTS = new Set([
  'explore',
  'home',
  'login',
  'signup',
  'accounts',
  'settings',
  'notifications',
  'messages',
  'search',
  'hashtag',
  'hashtags',
  'directory',
  'privacy',
  'terms',
  'help',
  'about',
  'share',
  'sharer',
  'intent',
  'oauth',
]);

export function parseAndValidateSocialUrl(
  rawUrl: string,
  expectedPlatform?: SocialAuditPlatform,
): ParsedSocialUrl {
  const candidate = (rawUrl || '').trim();
  if (!candidate) {
    throw new Error('Enter a secure HTTPS social account or post URL.');
  }
  if (!/^https:\/\//i.test(candidate)) {
    throw new Error('Only secure HTTPS links starting with https:// are accepted.');
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new Error('Enter a valid HTTPS social profile or post URL.');
  }

  if (parsed.protocol !== 'https:') {
    throw new Error('Only secure HTTPS links starting with https:// are accepted.');
  }
  if (parsed.port && parsed.port !== '443') {
    throw new Error('Custom ports are not allowed in social links.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('Social URLs with embedded credentials are not allowed.');
  }

  const host = parsed.hostname.toLowerCase();
  const matchedSpec = SOCIAL_AUDIT_PLATFORMS.find((spec) => spec.allowedHosts.includes(host));
  if (!matchedSpec) {
    throw new Error(
      'Unsupported social link domain. Use an official public HTTPS URL for Instagram, LinkedIn, X, Facebook, YouTube, TikTok, or Threads.',
    );
  }

  if (expectedPlatform && matchedSpec.id !== expectedPlatform) {
    throw new Error(
      `This link belongs to ${matchedSpec.label}, not ${expectedPlatform}. Select ${matchedSpec.label} or paste a valid ${expectedPlatform} HTTPS link.`,
    );
  }

  const segments = parsed.pathname
    .split('/')
    .map((s) => s.trim())
    .filter(Boolean);

  if (segments.length === 0) {
    throw new Error(
      `Include the specific public account handle or page path (for example, https://${matchedSpec.profilePlaceholder}).`,
    );
  }

  const first = segments[0].toLowerCase();
  if (RESERVED_PATH_SEGMENTS.has(first)) {
    throw new Error(
      `That looks like a general ${matchedSpec.label} system page rather than a public account or post URL.`,
    );
  }

  let handle = '';
  let isPostUrl = false;

  switch (matchedSpec.id) {
    case 'Instagram': {
      if (['p', 'reel', 'reels', 'tv', 'stories'].includes(first)) {
        isPostUrl = true;
        handle = segments[1] ? `post_${segments[1]}` : 'instagram_post';
      } else {
        handle = segments[0].replace(/^@/, '');
        if (segments[1] && ['p', 'reel', 'reels', 'tv'].includes(segments[1].toLowerCase())) {
          isPostUrl = true;
        }
      }
      break;
    }
    case 'LinkedIn': {
      if (first === 'posts' || first === 'pulse' || first === 'feed') {
        isPostUrl = true;
        const postSlug = segments[1] || 'linkedin_post';
        handle = postSlug.split('_')[0] || postSlug;
      } else if (['company', 'in', 'school', 'showcase'].includes(first) && segments[1]) {
        handle = `${first}/${segments[1]}`;
        if (segments.includes('posts') || segments.includes('activity')) {
          isPostUrl = false; // profile posts tab is still an account URL
        }
      } else {
        handle = segments.slice(0, 2).join('/');
      }
      break;
    }
    case 'X': {
      if (first === 'i' && segments[1] === 'status') {
        isPostUrl = true;
        handle = segments[2] || 'x_post';
      } else {
        handle = segments[0].replace(/^@/, '');
        if (segments[1]?.toLowerCase() === 'status' && segments[2]) {
          isPostUrl = true;
        }
      }
      break;
    }
    case 'Facebook': {
      if (['reel', 'watch', 'photo', 'story.php', 'permalink.php'].includes(first)) {
        isPostUrl = true;
        handle = segments[1] || 'facebook_post';
      } else if (first === 'profile.php') {
        const idParam = parsed.searchParams.get('id');
        handle = idParam ? `id_${idParam}` : 'facebook_page';
      } else {
        handle = segments[0];
        if (
          segments[1] &&
          ['posts', 'videos', 'reel', 'photos', 'pfbid'].some((k) =>
            segments[1].toLowerCase().startsWith(k),
          ) &&
          segments.length >= 3
        ) {
          isPostUrl = true;
        }
      }
      break;
    }
    case 'YouTube': {
      if (host === 'youtu.be' || first === 'watch' || first === 'shorts' || first === 'live') {
        isPostUrl = true;
        handle = parsed.searchParams.get('v') || segments[1] || segments[0] || 'youtube_video';
      } else if (first.startsWith('@')) {
        handle = segments[0].replace(/^@/, '');
      } else if (['channel', 'c', 'user'].includes(first) && segments[1]) {
        handle = segments[1];
      } else {
        handle = segments[0].replace(/^@/, '');
      }
      break;
    }
    case 'TikTok': {
      handle = segments[0].replace(/^@/, '');
      if (segments[1]?.toLowerCase() === 'video' || segments[1]?.toLowerCase() === 'photo') {
        isPostUrl = true;
      }
      break;
    }
    case 'Threads': {
      handle = segments[0].replace(/^@/, '');
      if (segments[1]?.toLowerCase() === 'post' && segments[2]) {
        isPostUrl = true;
      }
      break;
    }
  }

  const cleanHandle = handle.trim().replace(/^@+/, '').slice(0, 80);
  if (!cleanHandle) {
    throw new Error(`Could not detect a valid handle or page name in the ${matchedSpec.label} URL.`);
  }

  // Strip tracking query parameters while preserving essential identifiers (e.g. YouTube v= or FB id=)
  const cleanUrl = new URL(parsed.origin + parsed.pathname.replace(/\/+$/, ''));
  for (const keepKey of ['v', 'id', 'story_fbid']) {
    const val = parsed.searchParams.get(keepKey);
    if (val) cleanUrl.searchParams.set(keepKey, val);
  }

  return {
    platform: matchedSpec.id,
    normalizedUrl: cleanUrl.toString(),
    handle: cleanHandle,
    isPostUrl,
  };
}

/**
 * Inspects fetched public page HTML/text for explicit private or protected account markers.
 */
export function detectPrivateAccountSignals(
  htmlOrText: string,
  platform: SocialAuditPlatform,
): { isPrivate: boolean; reason: string | null } {
  if (!htmlOrText) return { isPrivate: false, reason: null };
  const sample = htmlOrText.slice(0, 250_000);
  const lower = sample.toLowerCase();

  const patterns: Array<{ re: RegExp; reason: string; platforms?: SocialAuditPlatform[] }> = [
    {
      re: /this account is private/i,
      reason: `${platform} explicitly marks this account as private. Switch the account to Public to analyze its posts.`,
    },
    {
      re: /"is_private"\s*:\s*true/i,
      reason: `${platform} profile metadata indicates this account is set to Private.`,
    },
    {
      re: /these (posts|tweets) are protected/i,
      reason: 'This X account has protected (private) posts. Only public accounts can be analyzed.',
      platforms: ['X'],
    },
    {
      re: /only approved followers can see/i,
      reason: 'This account restricts posts to approved followers only. Only public accounts are supported.',
    },
    {
      re: /this profile is private/i,
      reason: 'This social profile is set to Private. Only public profiles and pages can be analyzed.',
    },
    {
      re: /"privateaccount"\s*:\s*true/i,
      reason: 'This TikTok account is set to Private. Only public accounts can be analyzed.',
      platforms: ['TikTok'],
    },
    {
      re: /this content isn['’]t available right now|this page isn['’]t available/i,
      reason: `This ${platform} page or post is unavailable or restricted to private viewers.`,
    },
  ];

  for (const p of patterns) {
    if (p.platforms && !p.platforms.includes(platform)) continue;
    if (p.re.test(lower) || p.re.test(sample)) {
      return { isPrivate: true, reason: p.reason };
    }
  }

  return { isPrivate: false, reason: null };
}

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'that',
  'with',
  'this',
  'from',
  'your',
  'you',
  'are',
  'our',
  'about',
  'how',
  'why',
  'what',
  'when',
  'where',
  'into',
  'out',
  'all',
  'new',
  'more',
  'get',
  'use',
  'make',
  'create',
  'post',
  'reel',
  'video',
  'carousel',
  'content',
  'brand',
  'can',
  'will',
  'just',
  'like',
  'their',
  'they',
  'have',
  'has',
  'was',
  'were',
  'been',
  'not',
  'but',
  'one',
  'two',
  'three',
  'top',
  'best',
  'tips',
  'guide',
]);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\u0900-\u097f\s]+/g, ' ')
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
}

function buildBigrams(tokens: string[]): Set<string> {
  const out = new Set<string>();
  for (let i = 0; i < tokens.length - 1; i++) {
    out.add(`${tokens[i]} ${tokens[i + 1]}`);
  }
  return out;
}

/**
 * Computes deterministic content similarity between a proposed prompt/title/topic
 * and all previously extracted public social posts (optionally filtered by accountId or platform).
 */
export function computeDuplicacyAgainstHistory(
  candidateText: string,
  accounts: SocialAccountAudit[],
  options?: {
    accountId?: string;
    platform?: SocialAuditPlatform;
  },
): DuplicacyCheckResult {
  const scopedAccounts = accounts.filter((acc) => {
    if (options?.accountId && acc.id !== options.accountId) return false;
    if (options?.platform && acc.platform !== options.platform) return false;
    return true;
  });

  const allPosts = scopedAccounts.flatMap((acc) =>
    acc.posts.map((post) => ({
      account: acc,
      post,
    })),
  );

  const cleanCandidate = (candidateText || '').trim();
  const candidateTokens = tokenize(cleanCandidate);
  const candidateSet = new Set(candidateTokens);
  const candidateBigrams = buildBigrams(candidateTokens);

  if (candidateSet.size === 0 || allPosts.length === 0) {
    return {
      hasPotentialDuplicate: false,
      riskLevel: 'none',
      maxSimilarityScore: 0,
      checkedPostsCount: allPosts.length,
      checkedAccountsCount: scopedAccounts.length,
      matches: [],
      freshAngleGuidance:
        allPosts.length === 0
          ? 'Connect and analyze a public social account to enable automatic anti-duplication checks.'
          : 'Enter a topic or brief to check against your published social history.',
    };
  }

  const matches: DuplicacyMatch[] = [];

  for (const { account, post } of allPosts) {
    const titleTokens = new Set(tokenize(post.title));
    const topicTokens = new Set(tokenize((post.topics || []).join(' ')));
    const fullTokensList = tokenize(`${post.title} ${post.description} ${post.contentContext} ${(post.topics || []).join(' ')}`);
    const fullSet = new Set(fullTokensList);
    const fullBigrams = buildBigrams(fullTokensList);

    const sharedAll: string[] = [];
    let titleHits = 0;
    let topicHits = 0;

    for (const tok of candidateSet) {
      if (fullSet.has(tok)) {
        sharedAll.push(tok);
      }
      if (titleTokens.has(tok)) {
        titleHits += 1;
      }
      if (topicTokens.has(tok)) {
        topicHits += 1;
      }
    }

    let bigramHits = 0;
    for (const bg of candidateBigrams) {
      if (fullBigrams.has(bg)) bigramHits += 1;
    }

    const candidateCoverage = sharedAll.length / Math.max(1, candidateSet.size);
    const titleOverlap = titleHits / Math.max(1, Math.min(candidateSet.size, titleTokens.size || 1));
    const topicOverlap = topicHits / Math.max(1, Math.min(candidateSet.size, topicTokens.size || 1));
    const bigramOverlap = candidateBigrams.size > 0 ? bigramHits / candidateBigrams.size : 0;

    // Exact or near-exact title containment boost
    const normCand = cleanCandidate.toLowerCase();
    const normTitle = post.title.toLowerCase();
    const directSubstringBoost =
      normTitle.length >= 10 && (normCand.includes(normTitle) || normTitle.includes(normCand))
        ? 0.28
        : 0;

    const rawScore =
      candidateCoverage * 0.44 +
      titleOverlap * 0.28 +
      topicOverlap * 0.16 +
      bigramOverlap * 0.22 +
      directSubstringBoost;

    const similarityScore = Math.min(99, Math.round(rawScore * 100));

    if (similarityScore >= 28 && sharedAll.length >= 2) {
      const matchedTopics = (post.topics || []).filter((t) => {
        const tToks = tokenize(t);
        return tToks.some((tok) => candidateSet.has(tok));
      });
      const overlappingTopics = Array.from(
        new Set([...matchedTopics, ...sharedAll.slice(0, 5)]),
      ).slice(0, 5);

      matches.push({
        postId: post.id,
        accountId: account.id,
        platform: account.platform,
        handle: account.handle,
        postType: post.postType,
        title: post.title,
        contentContext: post.contentContext,
        postUrl: post.postUrl,
        similarityScore,
        overlappingTopics,
        reason:
          similarityScore >= 65
            ? `High overlap with existing ${account.platform} ${POST_TYPE_LABELS[post.postType].toLowerCase()} "${post.title}" (${overlappingTopics.join(', ')}).`
            : `Related angle already covered on ${account.platform} (@${account.handle}) in "${post.title}".`,
      });
    }
  }

  matches.sort((a, b) => b.similarityScore - a.similarityScore);
  const topMatches = matches.slice(0, 5);
  const maxSimilarityScore = topMatches[0]?.similarityScore ?? 0;

  const riskLevel: DuplicacyCheckResult['riskLevel'] =
    maxSimilarityScore >= 65
      ? 'high'
      : maxSimilarityScore >= 42
        ? 'medium'
        : maxSimilarityScore >= 28
          ? 'low'
          : 'none';

  const hasPotentialDuplicate = riskLevel === 'high' || riskLevel === 'medium';

  const freshAngleGuidance =
    riskLevel === 'high'
      ? `Potential duplicate detected (${maxSimilarityScore}% match with "${topMatches[0].title}" on ${topMatches[0].platform}). Pivot to a fresh sub-topic, contrarian hook, behind-the-scenes proof, or a different audience persona so this handle never repeats itself.`
      : riskLevel === 'medium'
        ? `Moderate topic overlap (${maxSimilarityScore}% match). Studio AI will automatically steer away from "${topMatches[0].title}" and generate a distinct angle.`
        : riskLevel === 'low'
          ? `Light thematic overlap (${maxSimilarityScore}%). Safe to create — AI Director will keep the hook and narrative completely fresh.`
          : `All clear! No duplicate found across ${allPosts.length} analyzed public posts (${scopedAccounts.length} connected social ${scopedAccounts.length === 1 ? 'account' : 'accounts'}).`;

  return {
    hasPotentialDuplicate,
    riskLevel,
    maxSimilarityScore,
    checkedPostsCount: allPosts.length,
    checkedAccountsCount: scopedAccounts.length,
    matches: topMatches,
    freshAngleGuidance,
  };
}

/**
 * Formats extracted social account history into a strict Anti-Duplication Guard block
 * for Gemini AI Director, Strategist, and Hook Remixer prompts.
 */
export function buildAntiDuplicationPromptContext(
  accounts: SocialAccountAudit[],
  options?: {
    targetAccountId?: string;
    targetPlatform?: SocialAuditPlatform;
    maxPosts?: number;
  },
): string {
  if (!accounts || accounts.length === 0) return '';

  const maxPosts = options?.maxPosts ?? 36;
  const prioritized = [...accounts].sort((a, b) => {
    const aPriority =
      (options?.targetAccountId && a.id === options.targetAccountId ? 2 : 0) +
      (options?.targetPlatform && a.platform === options.targetPlatform ? 1 : 0);
    const bPriority =
      (options?.targetAccountId && b.id === options.targetAccountId ? 2 : 0) +
      (options?.targetPlatform && b.platform === options.targetPlatform ? 1 : 0);
    return bPriority - aPriority;
  });

  const accountSummaryLines = prioritized.map((acc) => {
    const bd = acc.formatBreakdown;
    const formatParts = Object.entries(bd)
      .filter(([, count]) => count > 0)
      .map(([k, count]) => `${count} ${POST_TYPE_LABELS[k as SocialPostType] || k}`);
    return `- ${acc.platform} (@${acc.handle}) [${acc.profileUrl}]: ${acc.totalPublicPostsCount} public posts (${formatParts.join(', ') || `${acc.posts.length} analyzed`}). Covered themes: ${acc.accountThemesSummary || acc.dedupeKeywords.slice(0, 8).join(', ') || 'General brand posts'}.`;
  });

  const postLines: string[] = [];
  for (const acc of prioritized) {
    for (const post of acc.posts) {
      if (postLines.length >= maxPosts) break;
      const metricBits: string[] = [];
      if (post.viewsCount !== null) metricBits.push(`${formatCompactCount(post.viewsCount)} views`);
      if (post.likesCount !== null) metricBits.push(`${formatCompactCount(post.likesCount)} likes`);
      if (post.commentsCount !== null) metricBits.push(`${formatCompactCount(post.commentsCount)} comments`);
      if (post.sharesCount !== null) metricBits.push(`${formatCompactCount(post.sharesCount)} shares`);
      const metricsStr = metricBits.length > 0 ? ` | Metrics: ${metricBits.join(', ')}` : '';
      const topicsStr = post.topics.length > 0 ? ` | Topics: ${post.topics.slice(0, 5).join(', ')}` : '';
      postLines.push(
        `  • [${acc.platform} @${acc.handle} | ${POST_TYPE_LABELS[post.postType]}] "${post.title}" — ${post.contentContext || post.description}${topicsStr}${metricsStr}`,
      );
    }
    if (postLines.length >= maxPosts) break;
  }

  return `
PUBLISHED SOCIAL ACCOUNTS & ANTI-DUPLICATION GUARD (STRICTLY ENFORCED):
The following public social handles and posts ALREADY EXIST for this project. You MUST NOT duplicate, recycle, or closely paraphrase any existing post's title, opening hook, core concept, or angle. Always create net-new, differentiated content that expands on what worked without repeating already-published posts.

Connected Public Handles (${prioritized.length}):
${accountSummaryLines.join('\n')}

Already-Published Posts to Avoid Duplicating (${postLines.length} indexed):
${postLines.length > 0 ? postLines.join('\n') : '  (No individual posts indexed yet — avoid generic repeats of account bio themes.)'}
`.trim();
}

export function formatCompactCount(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(1).replace(/\.0$/, '')}B`;
  if (abs >= 1_000_000) return `${(value / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (abs >= 1_000) return `${(value / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(Math.round(value));
}
