import dns from 'dns/promises';
import net from 'net';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type {
  SocialAuditPlatform,
  SocialFormatBreakdown,
  SocialPostType,
} from '../types/studio.ts';
import {
  createEmptyFormatBreakdown,
  detectPrivateAccountSignals,
  parseAndValidateSocialUrl,
} from '../lib/socialAuditUtils.ts';
import type { UpsertSocialAccountAuditInput } from '../db/repository.ts';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const FETCH_TIMEOUT_MS = 5500;
const MAX_REDIRECTS = 3;
const MAX_HTML_BYTES = 1_200_000;

const ALLOWED_POST_TYPES = new Set<SocialPostType>([
  'reel',
  'video',
  'carousel',
  'single_post',
  'short',
  'thread',
  'article',
  'other',
]);

export class PrivateSocialAccountError extends Error {
  readonly code = 'ACCOUNT_PRIVATE';
  readonly statusCode = 422;
  constructor(message: string) {
    super(message);
    this.name = 'PrivateSocialAccountError';
  }
}

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split('.').map((n) => Number(n));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127 || a >= 224) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  return false;
}

function isPrivateOrReservedIp(ip: string): boolean {
  const clean = ip.trim().toLowerCase();
  const ver = net.isIP(clean);
  if (ver === 4) return isPrivateIpv4(clean);
  if (ver === 6) {
    if (clean === '::1' || clean === '::') return true;
    if (clean.startsWith('fc') || clean.startsWith('fd')) return true;
    if (
      clean.startsWith('fe8') ||
      clean.startsWith('fe9') ||
      clean.startsWith('fea') ||
      clean.startsWith('feb')
    ) {
      return true;
    }
    if (clean.startsWith('::ffff:')) {
      const mapped = clean.slice('::ffff:'.length);
      if (net.isIP(mapped) === 4) return isPrivateIpv4(mapped);
    }
    return false;
  }
  return true;
}

async function assertPublicDnsForHost(hostname: string): Promise<void> {
  const host = hostname.toLowerCase();
  if (
    !host ||
    !host.includes('.') ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    throw new Error('Local or private network URLs cannot be accessed.');
  }
  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) {
      throw new Error('Private or loopback IP addresses cannot be accessed.');
    }
    return;
  }
  let resolved: Array<{ address: string }>;
  try {
    resolved = await dns.lookup(host, { all: true });
  } catch {
    throw new Error(`Could not resolve social domain "${host}".`);
  }
  if (!resolved || resolved.length === 0) {
    throw new Error(`No public DNS record found for "${host}".`);
  }
  for (const entry of resolved) {
    if (isPrivateOrReservedIp(entry.address)) {
      throw new Error('Target domain resolved to a private IP address and was blocked.');
    }
  }
}

function decodeEntities(input: string): string {
  return input
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractMeta(html: string, attrName: string, attrVal: string): string {
  const escaped = attrVal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const r1 = new RegExp(
    `<meta[^>]*${attrName}\\s*=\\s*["']${escaped}["'][^>]*content\\s*=\\s*["']([^"']+)["'][^>]*>`,
    'i',
  );
  const r2 = new RegExp(
    `<meta[^>]*content\\s*=\\s*["']([^"']+)["'][^>]*${attrName}\\s*=\\s*["']${escaped}["'][^>]*>`,
    'i',
  );
  const m = html.match(r1) || html.match(r2);
  return m?.[1] ? decodeEntities(m[1]) : '';
}

interface PageProbeResult {
  reachable: boolean;
  statusCode: number;
  finalUrl: string;
  title: string;
  metaDescription: string;
  ogTitle: string;
  ogDescription: string;
  jsonLdSnippets: string[];
  textExcerpt: string;
  privateSignal: { isPrivate: boolean; reason: string | null };
}

async function probePublicSocialPage(
  normalizedUrl: string,
  platform: SocialAuditPlatform,
): Promise<PageProbeResult> {
  let currentUrl = normalizedUrl;
  const parsedStart = new URL(currentUrl);
  await assertPublicDnsForHost(parsedStart.hostname);

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      const resp = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
        },
      });

      if (resp.status >= 300 && resp.status < 400) {
        const loc = resp.headers.get('location');
        if (!loc) break;
        const nextUrl = new URL(loc, currentUrl);
        if (nextUrl.protocol !== 'https:') {
          throw new Error('Blocked insecure redirect to non-HTTPS URL.');
        }
        await assertPublicDnsForHost(nextUrl.hostname);
        currentUrl = nextUrl.toString();
        continue;
      }

      const reader = resp.body?.getReader();
      let html = '';
      if (reader) {
        const chunks: Uint8Array[] = [];
        let total = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            total += value.byteLength;
            if (total > MAX_HTML_BYTES) {
              chunks.push(value.subarray(0, Math.max(0, value.byteLength - (total - MAX_HTML_BYTES))));
              reader.cancel().catch(() => undefined);
              break;
            }
            chunks.push(value);
          }
        }
        html = Buffer.concat(chunks).toString('utf8');
      } else {
        html = (await resp.text()).slice(0, MAX_HTML_BYTES);
      }

      const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      const title = titleMatch?.[1] ? decodeEntities(titleMatch[1]) : '';
      const metaDescription = extractMeta(html, 'name', 'description');
      const ogTitle = extractMeta(html, 'property', 'og:title');
      const ogDescription = extractMeta(html, 'property', 'og:description');

      const jsonLdSnippets: string[] = [];
      const ldRe = /<script[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
      let ldm: RegExpExecArray | null;
      while ((ldm = ldRe.exec(html)) !== null && jsonLdSnippets.length < 4) {
        jsonLdSnippets.push(ldm[1].trim().slice(0, 2000));
      }

      const privateSignal = detectPrivateAccountSignals(
        `${title} ${metaDescription} ${ogTitle} ${ogDescription} ${html.slice(0, 120_000)}`,
        platform,
      );

      const stripped = html
        .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
        .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, ' ')
        .replace(/<[^>]+>/g, ' ');
      const textExcerpt = decodeEntities(stripped).slice(0, 4500);

      return {
        reachable: resp.ok,
        statusCode: resp.status,
        finalUrl: currentUrl,
        title,
        metaDescription,
        ogTitle,
        ogDescription,
        jsonLdSnippets,
        textExcerpt,
        privateSignal,
      };
    } catch {
      return {
        reachable: false,
        statusCode: 0,
        finalUrl: currentUrl,
        title: '',
        metaDescription: '',
        ogTitle: '',
        ogDescription: '',
        jsonLdSnippets: [],
        textExcerpt: '',
        privateSignal: { isPrivate: false, reason: null },
      };
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    reachable: false,
    statusCode: 0,
    finalUrl: currentUrl,
    title: '',
    metaDescription: '',
    ogTitle: '',
    ogDescription: '',
    jsonLdSnippets: [],
    textExcerpt: '',
    privateSignal: { isPrivate: false, reason: null },
  };
}

function sanitizeOptionalInt(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n);
}

function sanitizeSafeHttpsUrl(val: unknown): string | null {
  if (typeof val !== 'string' || !val.trim()) return null;
  try {
    const u = new URL(val.trim());
    if (u.protocol !== 'https:' || u.username || u.password) return null;
    if (u.port && u.port !== '443') return null;
    return u.toString().slice(0, 500);
  } catch {
    return null;
  }
}

function computeMetricsVisibility(post: {
  likesCount: number | null;
  commentsCount: number | null;
  sharesCount: number | null;
  viewsCount: number | null;
}): 'visible' | 'partial' | 'hidden' {
  const present = [post.likesCount, post.commentsCount, post.sharesCount, post.viewsCount].filter(
    (v) => v !== null,
  ).length;
  if (present >= 3) return 'visible';
  if (present >= 1) return 'partial';
  return 'hidden';
}

function parseJsonStrict<T>(rawText: string): T {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  return JSON.parse(cleaned) as T;
}

/**
 * Extracts public account metrics, post count, format breakdown, and per-post
 * analysis (title, description, contentContext, topics, and visible likes/comments/shares/views)
 * strictly for PUBLIC social accounts.
 */
export async function extractPublicSocialAccount(params: {
  profileUrl: string;
  expectedPlatform?: SocialAuditPlatform;
  workspaceName?: string;
}): Promise<UpsertSocialAccountAuditInput> {
  const parsedUrl = parseAndValidateSocialUrl(params.profileUrl, params.expectedPlatform);

  if (parsedUrl.isPostUrl) {
    throw new Error(
      `That looks like a single ${parsedUrl.platform} post link. Paste the public account/page URL here, or add single post links inside a connected ${parsedUrl.platform} account.`,
    );
  }

  // Step 1: Safe public HTML/metadata probe (also enforces public DNS / SSRF guards)
  const probe = await probePublicSocialPage(parsedUrl.normalizedUrl, parsedUrl.platform);

  if (probe.privateSignal.isPrivate) {
    throw new PrivateSocialAccountError(
      probe.privateSignal.reason ||
        `This ${parsedUrl.platform} account appears to be private. Only public accounts/pages can be extracted.`,
    );
  }

  // Step 2: Grounded real-web research via Gemini 4 Hydrogen + Google Search + URL Context
  const researchPrompt = `
You are a Social Media Intelligence & Content Audit Researcher.
Investigate this PUBLIC ${parsedUrl.platform} social account/page thoroughly using Google Search and URL Context:
- Platform: ${parsedUrl.platform}
- Profile / Page URL: ${parsedUrl.normalizedUrl}
- Handle / Page Slug: ${parsedUrl.handle}
${params.workspaceName ? `- Brand Project Context: ${params.workspaceName}` : ''}

DIRECT PAGE METADATA PROBE (if returned by platform):
- HTTP Status: ${probe.statusCode || 'Unavailable'}
- Page Title: ${probe.title || 'None'}
- OG Title: ${probe.ogTitle || 'None'}
- Meta / OG Description: ${probe.metaDescription || probe.ogDescription || 'None'}
- JSON-LD Snippets: ${probe.jsonLdSnippets.join('\n') || 'None'}
- Visible Page Text Excerpt: ${probe.textExcerpt.slice(0, 2200) || 'None'}

TASKS:
1. VISIBILITY CHECK (CRITICAL): Verify whether this ${parsedUrl.platform} account/page is PUBLIC or PRIVATE/PROTECTED/NON-EXISTENT.
   - If the account is private, protected, or does not exist, clearly state PRIVATE or UNAVAILABLE.
2. ACCOUNT SUMMARY:
   - Extract the real displayName, bio/about text, followersCount (exact integer if publicly visible, else null), and totalPublicPostsCount (total number of public posts/videos/reels published on this account if publicly visible, else count of discovered public posts).
   - Estimate/extract the breakdown across formats (reels, videos, carousels, single posts, shorts, threads, articles) based on what is publicly observable.
3. PUBLIC POSTS DISCOVERY (up to 15 most notable/recent publicly indexed posts):
   - Search for publicly indexed posts, reels, videos, carousels, shorts, threads, or articles from "${parsedUrl.handle}" on ${parsedUrl.platform} (${parsedUrl.normalizedUrl}).
   - For EACH publicly found post, gather:
     * Direct HTTPS post URL (if found in search/page)
     * Post format type (reel, video, carousel, single_post, short, thread, article, other)
     * Exact topic/caption/subject so we can generate a clear Title, Description, and Anti-Duplication Content Context
     * Published date label (if visible, e.g. "Oct 2025" or "2 weeks ago", else null)
     * Engagement metrics ONLY if publicly visible (likes, comments, shares, views as numbers; use null if not publicly visible — NEVER fabricate metrics or fake posts!).
4. Summarize the account's recurring content themes and keywords so future Studio generations NEVER duplicate already-covered topics.
`.trim();

  let researchNotes = '';
  const groundingSources: Array<{ title: string; uri: string }> = [];

  try {
    const researchResp = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: researchPrompt,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        tools: [{ googleSearch: {} }, { urlContext: {} }],
      },
    });
    researchNotes = (researchResp.text ?? '').trim();

    const chunks = researchResp.candidates?.[0]?.groundingMetadata?.groundingChunks;
    if (Array.isArray(chunks)) {
      const seen = new Set<string>();
      for (const ch of chunks) {
        const uri = sanitizeSafeHttpsUrl(ch?.web?.uri);
        if (uri && !seen.has(uri)) {
          seen.add(uri);
          groundingSources.push({
            title: (ch?.web?.title || uri).trim().slice(0, 140),
            uri,
          });
          if (groundingSources.length >= 12) break;
        }
      }
    }
  } catch (groundErr) {
    console.warn('[SocialExtractor] Grounded research fallback to googleSearch only:', groundErr);
    const fallbackResp = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: researchPrompt,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        tools: [{ googleSearch: {} }],
      },
    });
    researchNotes = (fallbackResp.text ?? '').trim();
    const chunks = fallbackResp.candidates?.[0]?.groundingMetadata?.groundingChunks;
    if (Array.isArray(chunks)) {
      const seen = new Set<string>();
      for (const ch of chunks) {
        const uri = sanitizeSafeHttpsUrl(ch?.web?.uri);
        if (uri && !seen.has(uri)) {
          seen.add(uri);
          groundingSources.push({
            title: (ch?.web?.title || uri).trim().slice(0, 140),
            uri,
          });
          if (groundingSources.length >= 12) break;
        }
      }
    }
  }

  // Step 3: Convert grounded research + direct probe into strict structured JSON
  const structurePrompt = `
Convert the following grounded research and page metadata for the ${parsedUrl.platform} account "${parsedUrl.handle}" (${parsedUrl.normalizedUrl}) into strict JSON.

DIRECT METADATA PROBE:
- Title: ${probe.title || 'None'}
- OG Title: ${probe.ogTitle || 'None'}
- Description: ${probe.metaDescription || probe.ogDescription || 'None'}

GROUNDED RESEARCH FINDINGS:
${researchNotes.slice(0, 18000)}

VERIFIED GROUNDING URLS:
${groundingSources.map((s) => `- ${s.title}: ${s.uri}`).join('\n') || 'None'}

STRICT RULES:
1. visibilityStatus:
   - Set "private" ONLY if the research/probe confirmed the account is private, protected, or restricted to approved followers.
   - Set "limited" if the account is public but the platform login wall limited individual post discovery (keep any posts discovered via search/metadata).
   - Set "public" if the account and its posts are publicly accessible/indexed.
2. NEVER invent fake posts or fake engagement numbers:
   - For likesCount, commentsCount, sharesCount, viewsCount: return exact integer ONLY when publicly visible in the research/metadata; otherwise return null!
   - Only include posts that are actually evidenced in the research/metadata (up to 15 posts).
3. For every post included, generate:
   - title: crisp, clear 4-10 word editorial title summarizing the post's core hook/subject
   - description: 1-2 sentence factual description of what the post shows/says
   - contentContext: 1-2 sentence strategic anti-duplication context explaining the exact angle, format, and key takeaway already covered so future content does not repeat it
   - topics: 3-5 concise lowercase keyword/topic tags
   - postType: one of reel, video, carousel, single_post, short, thread, article, other
4. totalPublicPostsCount: integer representing the total public posts created on this account (if publicly shown on profile, use that exact number; otherwise use the number of discovered public posts).
5. formatBreakdown: integer counts per format type based on the account's public posts (at minimum reflecting the analyzed posts).
6. dedupeKeywords: 6-20 core topic/theme phrases already covered by this account.
`.trim();

  const structuredResp = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: structurePrompt,
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        required: [
          'visibilityStatus',
          'privateReason',
          'displayName',
          'bio',
          'followersCount',
          'totalPublicPostsCount',
          'formatBreakdown',
          'accountThemesSummary',
          'dedupeKeywords',
          'posts',
        ],
        properties: {
          visibilityStatus: {
            type: Type.STRING,
            enum: ['public', 'private', 'limited'],
          },
          privateReason: { type: Type.STRING, nullable: true },
          displayName: { type: Type.STRING },
          bio: { type: Type.STRING },
          followersCount: { type: Type.INTEGER, nullable: true },
          totalPublicPostsCount: { type: Type.INTEGER },
          formatBreakdown: {
            type: Type.OBJECT,
            required: ['reel', 'video', 'carousel', 'single_post', 'short', 'thread', 'article', 'other'],
            properties: {
              reel: { type: Type.INTEGER },
              video: { type: Type.INTEGER },
              carousel: { type: Type.INTEGER },
              single_post: { type: Type.INTEGER },
              short: { type: Type.INTEGER },
              thread: { type: Type.INTEGER },
              article: { type: Type.INTEGER },
              other: { type: Type.INTEGER },
            },
          },
          accountThemesSummary: { type: Type.STRING },
          dedupeKeywords: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          posts: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              required: [
                'postUrl',
                'postType',
                'title',
                'description',
                'contentContext',
                'topics',
                'publishedAtLabel',
                'likesCount',
                'commentsCount',
                'sharesCount',
                'viewsCount',
              ],
              properties: {
                postUrl: { type: Type.STRING, nullable: true },
                postType: {
                  type: Type.STRING,
                  enum: ['reel', 'video', 'carousel', 'single_post', 'short', 'thread', 'article', 'other'],
                },
                title: { type: Type.STRING },
                description: { type: Type.STRING },
                contentContext: { type: Type.STRING },
                topics: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                publishedAtLabel: { type: Type.STRING, nullable: true },
                likesCount: { type: Type.INTEGER, nullable: true },
                commentsCount: { type: Type.INTEGER, nullable: true },
                sharesCount: { type: Type.INTEGER, nullable: true },
                viewsCount: { type: Type.INTEGER, nullable: true },
              },
            },
          },
        },
      },
    },
  });

  const rawJson = (structuredResp.text ?? '{}').trim();
  const parsed = parseJsonStrict<{
    visibilityStatus?: 'public' | 'private' | 'limited';
    privateReason?: string | null;
    displayName?: string;
    bio?: string;
    followersCount?: number | null;
    totalPublicPostsCount?: number;
    formatBreakdown?: Partial<SocialFormatBreakdown>;
    accountThemesSummary?: string;
    dedupeKeywords?: string[];
    posts?: Array<{
      postUrl?: string | null;
      postType?: string;
      title?: string;
      description?: string;
      contentContext?: string;
      topics?: string[];
      publishedAtLabel?: string | null;
      likesCount?: number | null;
      commentsCount?: number | null;
      sharesCount?: number | null;
      viewsCount?: number | null;
    }>;
  }>(rawJson);

  if (parsed.visibilityStatus === 'private') {
    throw new PrivateSocialAccountError(
      (parsed.privateReason || '').trim() ||
        `This ${parsedUrl.platform} account (@${parsedUrl.handle}) is private or protected. Only public accounts/pages can be analyzed.`,
    );
  }

  const sanitizedPosts = (Array.isArray(parsed.posts) ? parsed.posts : [])
    .slice(0, 20)
    .filter((p) => p && typeof p.title === 'string' && p.title.trim().length >= 3)
    .map((p) => {
      const postType: SocialPostType =
        typeof p.postType === 'string' && ALLOWED_POST_TYPES.has(p.postType as SocialPostType)
          ? (p.postType as SocialPostType)
          : 'single_post';
      const likesCount = sanitizeOptionalInt(p.likesCount);
      const commentsCount = sanitizeOptionalInt(p.commentsCount);
      const sharesCount = sanitizeOptionalInt(p.sharesCount);
      const viewsCount = sanitizeOptionalInt(p.viewsCount);
      const topics = Array.isArray(p.topics)
        ? Array.from(
            new Set(
              p.topics
                .filter((t): t is string => typeof t === 'string')
                .map((t) => t.trim().toLowerCase().slice(0, 40))
                .filter(Boolean),
            ),
          ).slice(0, 6)
        : [];

      return {
        postUrl: sanitizeSafeHttpsUrl(p.postUrl),
        postType,
        title: (p.title || '').trim().slice(0, 180),
        description: (p.description || '').trim().slice(0, 900),
        contentContext: (p.contentContext || p.description || '').trim().slice(0, 900),
        topics,
        publishedAtLabel:
          typeof p.publishedAtLabel === 'string' && p.publishedAtLabel.trim()
            ? p.publishedAtLabel.trim().slice(0, 60)
            : null,
        likesCount,
        commentsCount,
        sharesCount,
        viewsCount,
        metricsVisibility: computeMetricsVisibility({
          likesCount,
          commentsCount,
          sharesCount,
          viewsCount,
        }),
        sourceMethod: 'account_scan' as const,
      };
    });

  // Ensure formatBreakdown is non-negative and at least accounts for analyzed posts
  const analyzedCounts = createEmptyFormatBreakdown();
  for (const post of sanitizedPosts) {
    analyzedCounts[post.postType] += 1;
  }

  const rawBd = parsed.formatBreakdown ?? {};
  const formatBreakdown: SocialFormatBreakdown = {
    reel: Math.max(analyzedCounts.reel, sanitizeOptionalInt(rawBd.reel) ?? 0),
    video: Math.max(analyzedCounts.video, sanitizeOptionalInt(rawBd.video) ?? 0),
    carousel: Math.max(analyzedCounts.carousel, sanitizeOptionalInt(rawBd.carousel) ?? 0),
    single_post: Math.max(analyzedCounts.single_post, sanitizeOptionalInt(rawBd.single_post) ?? 0),
    short: Math.max(analyzedCounts.short, sanitizeOptionalInt(rawBd.short) ?? 0),
    thread: Math.max(analyzedCounts.thread, sanitizeOptionalInt(rawBd.thread) ?? 0),
    article: Math.max(analyzedCounts.article, sanitizeOptionalInt(rawBd.article) ?? 0),
    other: Math.max(analyzedCounts.other, sanitizeOptionalInt(rawBd.other) ?? 0),
  };

  const breakdownSum = Object.values(formatBreakdown).reduce((a, b) => a + b, 0);
  const totalPublicPostsCount = Math.max(
    sanitizeOptionalInt(parsed.totalPublicPostsCount) ?? 0,
    sanitizedPosts.length,
    breakdownSum,
  );

  const dedupeKeywords = Array.from(
    new Set(
      [
        ...(Array.isArray(parsed.dedupeKeywords) ? parsed.dedupeKeywords : []),
        ...sanitizedPosts.flatMap((p) => p.topics),
      ]
        .filter((k): k is string => typeof k === 'string')
        .map((k) => k.trim().toLowerCase().slice(0, 48))
        .filter(Boolean),
    ),
  ).slice(0, 30);

  return {
    platform: parsedUrl.platform,
    profileUrl: parsedUrl.normalizedUrl,
    handle: parsedUrl.handle,
    displayName: (parsed.displayName || probe.ogTitle || parsedUrl.handle).trim().slice(0, 120),
    bio: (parsed.bio || probe.metaDescription || probe.ogDescription || '').trim().slice(0, 800),
    visibilityStatus: parsed.visibilityStatus === 'limited' ? 'limited' : 'public',
    followersCount: sanitizeOptionalInt(parsed.followersCount),
    totalPublicPostsCount,
    formatBreakdown,
    accountThemesSummary: (parsed.accountThemesSummary || '').trim().slice(0, 600),
    dedupeKeywords,
    groundingSources,
    posts: sanitizedPosts,
  };
}

/**
 * Extracts and analyzes a single PUBLIC social post/reel/video/carousel link
 * under a segregated social account.
 */
export async function extractSinglePublicSocialPost(params: {
  postUrl: string;
  expectedPlatform: SocialAuditPlatform;
  accountHandle: string;
}): Promise<{
  postUrl: string;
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
  sourceMethod: 'post_link';
}> {
  const parsedUrl = parseAndValidateSocialUrl(params.postUrl, params.expectedPlatform);
  const probe = await probePublicSocialPage(parsedUrl.normalizedUrl, params.expectedPlatform);

  if (probe.privateSignal.isPrivate) {
    throw new PrivateSocialAccountError(
      probe.privateSignal.reason ||
        `This ${params.expectedPlatform} post is private or unavailable. Only public posts can be analyzed.`,
    );
  }

  const researchPrompt = `
Analyze this single PUBLIC ${params.expectedPlatform} post URL belonging to @${params.accountHandle}:
- Post URL: ${parsedUrl.normalizedUrl}
- Page Title: ${probe.title || 'None'}
- OG Title: ${probe.ogTitle || 'None'}
- Meta / OG Description: ${probe.metaDescription || probe.ogDescription || 'None'}
- Visible Text Excerpt: ${probe.textExcerpt.slice(0, 2200) || 'None'}

Inspect the public post via Google Search / URL Context. Confirm it is public (not private/deleted), determine its format (reel, video, carousel, single_post, short, thread, article, other), summarize what the post is about, identify any publicly visible likes, comments, shares, views, and publish date (never fabricate metrics — use null if hidden).
`.trim();

  const researchResp = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: researchPrompt,
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      tools: [{ googleSearch: {} }, { urlContext: {} }],
    },
  });
  const researchNotes = (researchResp.text ?? '').trim();

  const structuredResp = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `
Convert this single public ${params.expectedPlatform} post analysis into strict JSON.
POST URL: ${parsedUrl.normalizedUrl}
DIRECT PROBE: ${probe.ogTitle || probe.title} — ${probe.ogDescription || probe.metaDescription}
RESEARCH NOTES:
${researchNotes.slice(0, 10000)}

Return isPrivate=true ONLY if confirmed private/protected/unavailable.
Never fabricate metrics — return null for any engagement metric not publicly visible.
`.trim(),
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        required: [
          'isPrivate',
          'postType',
          'title',
          'description',
          'contentContext',
          'topics',
          'publishedAtLabel',
          'likesCount',
          'commentsCount',
          'sharesCount',
          'viewsCount',
        ],
        properties: {
          isPrivate: { type: Type.BOOLEAN },
          postType: {
            type: Type.STRING,
            enum: ['reel', 'video', 'carousel', 'single_post', 'short', 'thread', 'article', 'other'],
          },
          title: { type: Type.STRING },
          description: { type: Type.STRING },
          contentContext: { type: Type.STRING },
          topics: { type: Type.ARRAY, items: { type: Type.STRING } },
          publishedAtLabel: { type: Type.STRING, nullable: true },
          likesCount: { type: Type.INTEGER, nullable: true },
          commentsCount: { type: Type.INTEGER, nullable: true },
          sharesCount: { type: Type.INTEGER, nullable: true },
          viewsCount: { type: Type.INTEGER, nullable: true },
        },
      },
    },
  });

  const parsed = parseJsonStrict<{
    isPrivate?: boolean;
    postType?: string;
    title?: string;
    description?: string;
    contentContext?: string;
    topics?: string[];
    publishedAtLabel?: string | null;
    likesCount?: number | null;
    commentsCount?: number | null;
    sharesCount?: number | null;
    viewsCount?: number | null;
  }>(structuredResp.text ?? '{}');

  if (parsed.isPrivate) {
    throw new PrivateSocialAccountError(
      `This ${params.expectedPlatform} post is private or unavailable. Only public posts can be extracted.`,
    );
  }

  const postType: SocialPostType =
    typeof parsed.postType === 'string' && ALLOWED_POST_TYPES.has(parsed.postType as SocialPostType)
      ? (parsed.postType as SocialPostType)
      : 'single_post';
  const likesCount = sanitizeOptionalInt(parsed.likesCount);
  const commentsCount = sanitizeOptionalInt(parsed.commentsCount);
  const sharesCount = sanitizeOptionalInt(parsed.sharesCount);
  const viewsCount = sanitizeOptionalInt(parsed.viewsCount);

  return {
    postUrl: parsedUrl.normalizedUrl,
    postType,
    title: (parsed.title || probe.ogTitle || `${params.expectedPlatform} Post`).trim().slice(0, 180),
    description: (parsed.description || probe.ogDescription || '').trim().slice(0, 900),
    contentContext: (parsed.contentContext || parsed.description || '').trim().slice(0, 900),
    topics: Array.isArray(parsed.topics)
      ? Array.from(
          new Set(
            parsed.topics
              .filter((t): t is string => typeof t === 'string')
              .map((t) => t.trim().toLowerCase().slice(0, 40))
              .filter(Boolean),
          ),
        ).slice(0, 6)
      : [],
    publishedAtLabel:
      typeof parsed.publishedAtLabel === 'string' && parsed.publishedAtLabel.trim()
        ? parsed.publishedAtLabel.trim().slice(0, 60)
        : null,
    likesCount,
    commentsCount,
    sharesCount,
    viewsCount,
    metricsVisibility: computeMetricsVisibility({
      likesCount,
      commentsCount,
      sharesCount,
      viewsCount,
    }),
    sourceMethod: 'post_link',
  };
}
