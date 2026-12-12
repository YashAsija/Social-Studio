import dns from 'dns/promises';
import net from 'net';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type { ExtractedBrandIdentity } from '../types/studio.ts';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const HEX6_RE = /^#[0-9A-F]{6}$/;
const MAX_REDIRECTS = 3;
const FETCH_TIMEOUT_MS = 6000;
const MAX_HTML_BYTES = 1_500_000;
const MAX_CSS_BYTES = 250_000;

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split('.').map((n) => Number(n));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // link-local / cloud metadata 169.254.169.254
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmark
  if (a >= 224) return true; // multicast / reserved
  return false;
}

function isPrivateOrReservedIp(ip: string): boolean {
  const clean = ip.trim().toLowerCase();
  const ver = net.isIP(clean);
  if (ver === 4) return isPrivateIpv4(clean);
  if (ver === 6) {
    if (clean === '::1' || clean === '::') return true;
    if (clean.startsWith('fc') || clean.startsWith('fd')) return true; // ULA fc00::/7
    if (clean.startsWith('fe8') || clean.startsWith('fe9') || clean.startsWith('fea') || clean.startsWith('feb')) {
      return true; // link-local fe80::/10
    }
    if (clean.startsWith('::ffff:')) {
      const mapped = clean.slice('::ffff:'.length);
      if (net.isIP(mapped) === 4) return isPrivateIpv4(mapped);
    }
    return false;
  }
  return true;
}

async function assertPublicHttpsUrl(rawUrl: string): Promise<URL> {
  const candidate = rawUrl.trim();
  if (!candidate) {
    throw new Error('Enter a secure HTTPS website URL (e.g. https://yourbrand.com).');
  }
  if (!/^https:\/\//i.test(candidate)) {
    throw new Error('Only secure HTTPS links starting with https:// are accepted.');
  }
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new Error('Please enter a valid HTTPS website URL (e.g. https://yourbrand.com).');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('Only secure HTTPS links starting with https:// are accepted.');
  }
  if (parsed.port && parsed.port !== '443') {
    throw new Error('Custom ports are not allowed for website extraction.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('Website URLs with embedded credentials are not allowed.');
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    !host.includes('.') ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    throw new Error('Local or private network URLs cannot be fetched.');
  }

  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) {
      throw new Error('Private or loopback IP addresses cannot be fetched.');
    }
    return parsed;
  }

  let resolved: Array<{ address: string }>;
  try {
    resolved = await dns.lookup(host, { all: true });
  } catch {
    throw new Error(`Could not resolve domain "${host}". Check the URL and try again.`);
  }

  if (!resolved || resolved.length === 0) {
    throw new Error(`No public DNS record found for "${host}".`);
  }

  for (const entry of resolved) {
    if (isPrivateOrReservedIp(entry.address)) {
      throw new Error('That URL resolves to a private network address and cannot be accessed.');
    }
  }

  return parsed;
}

async function safeFetchPublicText(
  rawUrl: string,
  maxBytes: number,
  acceptHeader: string,
): Promise<{ finalUrl: string; contentType: string; text: string }> {
  let currentUrl = (await assertPublicHttpsUrl(rawUrl)).toString();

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
            'Mozilla/5.0 (compatible; SocialStudioBrandExtractor/1.0; +https://socialstudio.app)',
          Accept: acceptHeader,
        },
      });

      if (resp.status >= 300 && resp.status < 400) {
        const location = resp.headers.get('location');
        if (!location) {
          throw new Error('Website returned an empty redirect.');
        }
        const nextUrl = new URL(location, currentUrl).toString();
        if (!/^https:\/\//i.test(nextUrl)) {
          throw new Error('Blocked insecure redirect to a non-HTTPS website.');
        }
        currentUrl = (await assertPublicHttpsUrl(nextUrl)).toString();
        continue;
      }

      if (!resp.ok) {
        throw new Error(`Website responded with HTTP ${resp.status}.`);
      }

      const contentType = (resp.headers.get('content-type') || '').toLowerCase();
      const reader = resp.body?.getReader();
      if (!reader) {
        const text = (await resp.text()).slice(0, maxBytes);
        return { finalUrl: currentUrl, contentType, text };
      }

      const chunks: Uint8Array[] = [];
      let total = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          total += value.byteLength;
          if (total > maxBytes) {
            chunks.push(value.subarray(0, Math.max(0, value.byteLength - (total - maxBytes))));
            reader.cancel().catch(() => undefined);
            break;
          }
          chunks.push(value);
        }
      }

      const merged = Buffer.concat(chunks);
      return {
        finalUrl: currentUrl,
        contentType,
        text: merged.toString('utf8'),
      };
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new Error('Website took too long to respond (timed out after 9 seconds).');
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  throw new Error('Too many redirects while fetching the website.');
}

function normalizeHexColor(raw: string | null | undefined, fallback: string): string {
  if (!raw || typeof raw !== 'string') return fallback;
  let cleaned = raw.trim().toUpperCase();
  if (!cleaned.startsWith('#')) cleaned = `#${cleaned}`;
  if (/^#[0-9A-F]{3}$/.test(cleaned)) {
    cleaned = `#${cleaned[1]}${cleaned[1]}${cleaned[2]}${cleaned[2]}${cleaned[3]}${cleaned[3]}`;
  }
  return HEX6_RE.test(cleaned) ? cleaned : fallback;
}

function rgbToHex(r: number, g: number, b: number): string | null {
  if ([r, g, b].some((n) => !Number.isFinite(n) || n < 0 || n > 255)) return null;
  const hex = [r, g, b]
    .map((n) => Math.round(n).toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
  return `#${hex}`;
}

function decodeHtmlEntities(input: string): string {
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

function extractMetaContent(html: string, attrName: string, attrValue: string): string {
  const escapedVal = attrValue.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re1 = new RegExp(
    `<meta[^>]*${attrName}\\s*=\\s*["']${escapedVal}["'][^>]*content\\s*=\\s*["']([^"']+)["'][^>]*>`,
    'i',
  );
  const re2 = new RegExp(
    `<meta[^>]*content\\s*=\\s*["']([^"']+)["'][^>]*${attrName}\\s*=\\s*["']${escapedVal}["'][^>]*>`,
    'i',
  );
  const m = html.match(re1) || html.match(re2);
  return m?.[1] ? decodeHtmlEntities(m[1]) : '';
}

function extractColorSignalsFromCss(cssText: string): {
  namedVars: string[];
  topHexColors: string[];
} {
  const namedVars: string[] = [];
  const varRe =
    /(--[a-z0-9_-]*(?:primary|brand|accent|theme|surface|bg|background|dark|ink|foreground|secondary)[a-z0-9_-]*)\s*:\s*([^;}{]{2,40})/gi;
  let vm: RegExpExecArray | null;
  while ((vm = varRe.exec(cssText)) !== null && namedVars.length < 30) {
    namedVars.push(`${vm[1]}: ${vm[2].trim()}`);
  }

  const freq = new Map<string, number>();
  const addHex = (hex: string, weight = 1) => {
    const h = normalizeHexColor(hex, '');
    if (!h) return;
    freq.set(h, (freq.get(h) || 0) + weight);
  };

  const hexRe = /#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/g;
  let hm: RegExpExecArray | null;
  while ((hm = hexRe.exec(cssText)) !== null) {
    addHex(`#${hm[1]}`, 1);
  }

  const rgbRe = /rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/gi;
  let rm: RegExpExecArray | null;
  while ((rm = rgbRe.exec(cssText)) !== null) {
    const h = rgbToHex(Number(rm[1]), Number(rm[2]), Number(rm[3]));
    if (h) addHex(h, 1);
  }

  const topHexColors = Array.from(freq.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 18)
    .map(([hex]) => hex);

  return { namedVars, topHexColors };
}

function resolveSafeHttpsUrl(relativeOrAbs: string, baseUrl: string): string | null {
  if (!relativeOrAbs || !relativeOrAbs.trim()) return null;
  try {
    const u = new URL(relativeOrAbs.trim(), baseUrl);
    if (u.protocol !== 'https:') return null;
    if (u.username || u.password) return null;
    if (u.port && u.port !== '443') return null;
    return u.toString();
  } catch {
    return null;
  }
}

interface WebsiteSignals {
  finalUrl: string;
  title: string;
  siteName: string;
  metaDescription: string;
  themeColor: string;
  logoCandidateUrl: string | null;
  headings: string[];
  jsonLdSummary: string;
  namedCssVars: string[];
  topHexColors: string[];
  bodyExcerpt: string;
}

async function harvestWebsiteSignals(rawUrl: string): Promise<WebsiteSignals> {
  const { finalUrl, text: html } = await safeFetchPublicText(
    rawUrl,
    MAX_HTML_BYTES,
    'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8',
  );

  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch?.[1] ? decodeHtmlEntities(titleMatch[1]) : '';
  const siteName =
    extractMetaContent(html, 'property', 'og:site_name') ||
    extractMetaContent(html, 'name', 'application-name');
  const metaDescription =
    extractMetaContent(html, 'name', 'description') ||
    extractMetaContent(html, 'property', 'og:description') ||
    extractMetaContent(html, 'name', 'twitter:description');
  const themeColorRaw = extractMetaContent(html, 'name', 'theme-color');
  const themeColor = normalizeHexColor(themeColorRaw, '');

  // Extract best logo/icon candidate (apple-touch-icon -> icon -> og:image)
  const iconLinks: string[] = [];
  const linkTagRe = /<link\b[^>]*>/gi;
  let lm: RegExpExecArray | null;
  const stylesheetUrls: string[] = [];
  while ((lm = linkTagRe.exec(html)) !== null) {
    const tag = lm[0];
    const relMatch = tag.match(/rel\s*=\s*["']([^"']+)["']/i);
    const hrefMatch = tag.match(/href\s*=\s*["']([^"']+)["']/i);
    if (!relMatch || !hrefMatch) continue;
    const rel = relMatch[1].toLowerCase();
    const href = hrefMatch[1];
    if (rel.includes('apple-touch-icon')) {
      const resolved = resolveSafeHttpsUrl(href, finalUrl);
      if (resolved) iconLinks.unshift(resolved);
    } else if (rel.includes('icon')) {
      const resolved = resolveSafeHttpsUrl(href, finalUrl);
      if (resolved) iconLinks.push(resolved);
    } else if (rel.includes('stylesheet') && stylesheetUrls.length < 2) {
      const resolved = resolveSafeHttpsUrl(href, finalUrl);
      if (resolved) stylesheetUrls.push(resolved);
    }
  }
  const ogImage = resolveSafeHttpsUrl(extractMetaContent(html, 'property', 'og:image'), finalUrl);
  const logoCandidateUrl = iconLinks[0] || ogImage || null;

  // Gather inline styles + up to 2 external CSS files for authentic brand color extraction
  const inlineStyles: string[] = [];
  const styleRe = /<style\b[^>]*>([\s\S]*?)<\/style>/gi;
  let sm: RegExpExecArray | null;
  while ((sm = styleRe.exec(html)) !== null && inlineStyles.length < 12) {
    inlineStyles.push(sm[1].slice(0, 60_000));
  }

  const fetchedCss: string[] = [];
  for (const cssUrl of stylesheetUrls) {
    try {
      const cssResp = await safeFetchPublicText(cssUrl, MAX_CSS_BYTES, 'text/css,*/*;q=0.5');
      fetchedCss.push(cssResp.text);
    } catch {
      // Ignore stylesheet fetch failure; inline styles and HTML still provide context
    }
  }

  const combinedCss = [...inlineStyles, ...fetchedCss].join('\n');
  const { namedVars, topHexColors } = extractColorSignalsFromCss(combinedCss);
  if (themeColor && !topHexColors.includes(themeColor)) {
    topHexColors.unshift(themeColor);
  }

  // Extract JSON-LD snippets
  const jsonLdParts: string[] = [];
  const ldRe = /<script[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let ldm: RegExpExecArray | null;
  while ((ldm = ldRe.exec(html)) !== null && jsonLdParts.length < 3) {
    jsonLdParts.push(ldm[1].trim().slice(0, 1500));
  }

  // Extract headings H1-H3
  const headings: string[] = [];
  const hRe = /<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/gi;
  let hm: RegExpExecArray | null;
  while ((hm = hRe.exec(html)) !== null && headings.length < 18) {
    const clean = decodeHtmlEntities(hm[1].replace(/<[^>]+>/g, ' '));
    if (clean.length >= 3 && clean.length <= 180) {
      headings.push(clean);
    }
  }

  // Strip scripts, styles, SVGs, and tags to extract clean visible text
  const stripped = html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');
  const bodyExcerpt = decodeHtmlEntities(stripped).slice(0, 6500);

  return {
    finalUrl,
    title,
    siteName,
    metaDescription,
    themeColor,
    logoCandidateUrl,
    headings,
    jsonLdSummary: jsonLdParts.join('\n').slice(0, 2500),
    namedCssVars: namedVars,
    topHexColors,
    bodyExcerpt,
  };
}

const EXTRACTION_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  required: [
    'name',
    'industry',
    'tagline',
    'taglineDetected',
    'description',
    'websiteUrl',
    'primaryColor',
    'darkColor',
    'surfaceColor',
    'extractedPalette',
    'defaultCta',
    'brandVoice',
    'brandGuardrails',
    'contentPillars',
    'targetPersonas',
    'narratorName',
    'narratorRole',
    'summary',
  ],
  properties: {
    name: { type: Type.STRING, description: 'Brand, product, or company name' },
    industry: { type: Type.STRING, description: 'Specific industry or category (e.g., B2B SaaS, Specialty Coffee, Fintech)' },
    tagline: { type: Type.STRING, description: 'Exact brand tagline/slogan found in the source, or concise positioning line if none explicitly stated' },
    taglineDetected: { type: Type.BOOLEAN, description: 'True if an explicit tagline or hero positioning slogan was found in the source' },
    description: { type: Type.STRING, description: '2-4 sentence brand description covering what the brand offers, core value proposition, and key differentiators' },
    websiteUrl: { type: Type.STRING, description: 'Website domain or handle if present in source, else empty string' },
    primaryColor: { type: Type.STRING, description: 'Primary brand accent hex color in #RRGGBB format' },
    darkColor: { type: Type.STRING, description: 'Deep dark contrast/surface hex color in #RRGGBB format suitable for dark slides & typography' },
    surfaceColor: { type: Type.STRING, description: 'Main background/surface hex color in #RRGGBB format (light or dark surface used by the brand)' },
    extractedPalette: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'Up to 5 distinct hex colors (#RRGGBB) observed in the brand visual identity',
    },
    defaultCta: { type: Type.STRING, description: 'Primary call-to-action phrase spotted or recommended (e.g., Start free trial, Shop now)' },
    brandVoice: { type: Type.STRING, description: 'Clear description of the brand voice, tone, and writing style inferred from the source' },
    brandGuardrails: { type: Type.STRING, description: 'Practical brand guardrails, key proof points to emphasize, and claims/styles to avoid' },
    contentPillars: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: '4-5 tailored social media content pillars for this brand',
    },
    targetPersonas: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: '3-5 specific target audience personas for this brand',
    },
    narratorName: { type: Type.STRING, description: 'Named brand mascot, founder host, or character if explicitly present; otherwise empty string' },
    narratorRole: { type: Type.STRING, description: 'Role of the narrator/mascot if present; otherwise empty string' },
    summary: { type: Type.STRING, description: '1-sentence plain-English summary of what was extracted' },
  },
};

const EXTRACTOR_SYSTEM_INSTRUCTION = `
You are an expert Brand Strategist, Visual Identity Designer, and Marketing Analyst.
Your job is to inspect a brand's Website content, Brand Image/Screenshot/Logo, or PDF Brand Deck/Brochure and extract a complete, accurate, ready-to-use brand profile.

RULES:
1. Extract REAL facts strictly grounded in the provided source (never fabricate fake features or unrelated companies).
2. Colors MUST be valid 6-digit uppercase hex codes (#RRGGBB):
   - primaryColor: The signature brand accent color (button/CTA/logo highlight). Avoid dull pure gray unless the brand is strictly monochrome.
   - darkColor: A deep dark contrast color (#0B132B, #111827, #1C1917, etc.) matching the brand's visual temperature for dark cards & high-contrast typography.
   - surfaceColor: The primary background/surface color observed (e.g., #FFFFFF, #F8FAFC, #FAF7F2, or dark surface if dark-mode native).
   - extractedPalette: 3 to 5 distinct hex swatches representing the brand's actual palette.
3. Tagline detection:
   - If the website, image, or PDF contains an explicit tagline, slogan, or hero headline positioning line, extract it verbatim and set taglineDetected = true.
   - If no explicit tagline is present, craft a sharp 4-8 word positioning line grounded in the brand's offer and set taglineDetected = false.
4. Extract a rich, specific brand description & product context (what they sell/build, key benefits, audience, and differentiators).
5. Infer brandVoice, brandGuardrails, defaultCta, 4-5 contentPillars, and 3-5 targetPersonas tailored specifically to this brand.
6. Only populate narratorName and narratorRole if a real mascot, persona, or named founder/host clearly appears in the source; otherwise return empty strings "".
`.trim();

function safeParseJsonObject(rawText: string): Partial<ExtractedBrandIdentity> {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    const parsed = JSON.parse(cleaned);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Partial<ExtractedBrandIdentity>;
    }
  } catch {
    // fall through to clean error
  }
  throw new Error('Could not parse extracted brand details from the source. Please try again.');
}

function sanitizeExtractedResult(
  raw: Partial<ExtractedBrandIdentity>,
  sourceType: 'website' | 'image' | 'pdf',
  fallbackWebsiteUrl = '',
  logoUrl: string | null = null,
): ExtractedBrandIdentity {
  const primaryColor = normalizeHexColor(raw.primaryColor, '#2563EB');
  const darkColor = normalizeHexColor(raw.darkColor, '#0B132B');
  const surfaceColor = normalizeHexColor(raw.surfaceColor, '#F8FAFC');

  const rawPalette = Array.isArray(raw.extractedPalette) ? raw.extractedPalette : [];
  const paletteSet = new Set<string>();
  paletteSet.add(primaryColor);
  paletteSet.add(darkColor);
  paletteSet.add(surfaceColor);
  for (const hex of rawPalette) {
    const clean = normalizeHexColor(hex, '');
    if (clean) paletteSet.add(clean);
    if (paletteSet.size >= 5) break;
  }

  const cleanList = (arr: unknown, fallback: string[], max = 8): string[] => {
    if (!Array.isArray(arr)) return fallback;
    const out = arr
      .filter((x): x is string => typeof x === 'string')
      .map((s) => s.trim().slice(0, 60))
      .filter(Boolean);
    const deduped = Array.from(new Set(out));
    return deduped.length > 0 ? deduped.slice(0, max) : fallback;
  };

  const safeLogoUrl = logoUrl && /^https:\/\//i.test(logoUrl) ? logoUrl : null;
  const rawWebsite = (fallbackWebsiteUrl || raw.websiteUrl || '').trim();
  const safeWebsiteUrl = /^http:\/\//i.test(rawWebsite)
    ? rawWebsite.replace(/^http:\/\//i, 'https://').slice(0, 200)
    : rawWebsite.slice(0, 200);

  return {
    sourceType,
    name: (raw.name || '').trim().slice(0, 100) || 'Extracted Brand',
    industry: (raw.industry || '').trim().slice(0, 80) || 'General',
    tagline: (raw.tagline || '').trim().slice(0, 180),
    taglineDetected: Boolean(raw.taglineDetected),
    description: (raw.description || '').trim().slice(0, 2000),
    websiteUrl: safeWebsiteUrl,
    primaryColor,
    darkColor,
    surfaceColor,
    extractedPalette: Array.from(paletteSet),
    logoUrl: safeLogoUrl,
    defaultCta: (raw.defaultCta || '').trim().slice(0, 160),
    brandVoice: (raw.brandVoice || '').trim().slice(0, 1500),
    brandGuardrails: (raw.brandGuardrails || '').trim().slice(0, 1500),
    contentPillars: cleanList(raw.contentPillars, [
      'Product & Value',
      'Educational Tips',
      'Customer Stories',
      'Behind the Scenes',
    ]),
    targetPersonas: cleanList(raw.targetPersonas, ['Core Customers', 'Decision Makers']),
    narratorName: (raw.narratorName || '').trim().slice(0, 80),
    narratorRole: (raw.narratorRole || '').trim().slice(0, 160),
    summary:
      (raw.summary || '').trim().slice(0, 300) ||
      `Extracted brand identity, colors, and messaging context from ${sourceType}.`,
  };
}

export async function extractBrandIdentityFromWebsite(
  rawUrl: string,
): Promise<ExtractedBrandIdentity> {
  const signals = await harvestWebsiteSignals(rawUrl);

  const prompt = `
Analyze this website's real HTML metadata, CSS color tokens, headings, and visible copy to extract its complete brand identity.

WEBSITE URL: ${signals.finalUrl}
PAGE TITLE: ${signals.title || 'None'}
OG SITE NAME: ${signals.siteName || 'None'}
META DESCRIPTION: ${signals.metaDescription || 'None'}
META THEME-COLOR: ${signals.themeColor || 'None'}
CSS COLOR VARIABLES FOUND:
${signals.namedCssVars.length > 0 ? signals.namedCssVars.join('\n') : 'None'}

TOP HEX COLORS EXTRACTED FROM STYLESHEETS:
${signals.topHexColors.length > 0 ? signals.topHexColors.join(', ') : 'None'}

HEADINGS (H1-H3):
${signals.headings.length > 0 ? signals.headings.map((h) => `- ${h}`).join('\n') : 'None'}

JSON-LD STRUCTURED DATA:
${signals.jsonLdSummary || 'None'}

VISIBLE PAGE COPY EXCERPT:
${signals.bodyExcerpt || 'None'}
`.trim();

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      systemInstruction: EXTRACTOR_SYSTEM_INSTRUCTION,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: EXTRACTION_RESPONSE_SCHEMA,
    },
  });

  const text = (response.text ?? '{}').trim();
  const parsed = safeParseJsonObject(text);

  let safeOriginUrl = signals.finalUrl;
  try {
    const u = new URL(signals.finalUrl);
    safeOriginUrl = `https://${u.hostname.replace(/^www\./, '')}`;
  } catch {
    // keep validated https finalUrl
  }

  return sanitizeExtractedResult(
    parsed,
    'website',
    safeOriginUrl,
    signals.logoCandidateUrl,
  );
}

export async function extractBrandIdentityFromFile(params: {
  mimeType: string;
  base64Data: string;
  fileName?: string;
}): Promise<ExtractedBrandIdentity> {
  const isPdf = params.mimeType === 'application/pdf';
  const sourceType: 'image' | 'pdf' = isPdf ? 'pdf' : 'image';

  const textPrompt = isPdf
    ? `Carefully read and visually inspect this PDF document (${params.fileName || 'brand-document.pdf'}). Extract the exact primary brand accent hex color, dark contrast color, surface color, full palette, brand name, category/industry, any explicit tagline/slogan (verbatim if visible), rich brand description & product context, CTA, brand voice, guardrails, target personas, and content pillars.`
    : `Visually inspect this brand image/screenshot/logo (${params.fileName || 'brand-image'}). Sample and identify the exact dominant primary brand accent hex color, dark contrast color, background/surface color, full palette, brand name, category/industry, any visible tagline/slogan (verbatim if visible), brand description & context, CTA, brand voice, guardrails, target personas, and content pillars.`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: {
      parts: [
        {
          inlineData: {
            mimeType: params.mimeType,
            data: params.base64Data,
          },
        },
        { text: textPrompt },
      ],
    },
    config: {
      systemInstruction: EXTRACTOR_SYSTEM_INSTRUCTION,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: EXTRACTION_RESPONSE_SCHEMA,
    },
  });

  const text = (response.text ?? '{}').trim();
  const parsed = safeParseJsonObject(text);

  return sanitizeExtractedResult(parsed, sourceType, '', null);
}
