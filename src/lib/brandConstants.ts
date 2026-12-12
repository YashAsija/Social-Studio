import type { AssetType, SocialPlatform } from '../types/studio.ts';

export const APP_NAME = 'Social Studio';
export const APP_TAGLINE = 'Multi-Brand AI Marketing & Content Production Studio';

export const STUDIO_TOKENS = {
  primaryBlue: '#2563EB',
  primaryBlueHover: '#1D4ED8',
  deepNavy: '#0B132B',
  pureWhite: '#FFFFFF',
  slate50: '#F8FAFC',
  slate100: '#F1F5F9',
  slate300: '#CBD5E1',
  slate600: '#475569',
} as const;

export const DEFAULT_CONTENT_PILLARS: string[] = [
  'Product & Value',
  'Educational Tips',
  'Behind the Scenes',
  'Customer Stories',
  'Thought Leadership',
];

export const DEFAULT_TARGET_PERSONAS: string[] = [
  'Founders',
  'Creators',
  'Marketing Teams',
  'Small Businesses',
];

export interface WorkspaceTemplatePreset {
  id: string;
  label: string;
  summary: string;
  industry: string;
  primaryColor: string;
  darkColor: string;
  tagline: string;
  brandVoice: string;
  brandGuardrails: string;
  defaultCta: string;
  contentPillars: string[];
  targetPersonas: string[];
}

export const WORKSPACE_TEMPLATES: WorkspaceTemplatePreset[] = [
  {
    id: 'blank',
    label: 'Blank Custom Project',
    summary: 'Start from scratch and define every persona, pillar, color, and asset yourself.',
    industry: 'Custom',
    primaryColor: '#2563EB',
    darkColor: '#0B132B',
    tagline: 'Your brand tagline here',
    brandVoice: 'Clear, helpful, authentic, and tailored to your audience.',
    brandGuardrails: 'Focus on one clear takeaway per post. Avoid empty hype or unverified claims.',
    defaultCta: 'Visit our website',
    contentPillars: ['Product & Value', 'Educational Tips', 'Customer Stories'],
    targetPersonas: ['Core Audience', 'Decision Makers'],
  },
  {
    id: 'saas',
    label: 'SaaS / Tech Product',
    summary: 'Built for product demos, feature walkthroughs, and B2B buyer education.',
    industry: 'SaaS & Software',
    primaryColor: '#2563EB',
    darkColor: '#0B132B',
    tagline: 'Work smarter with modern software',
    brandVoice: 'Crisp, practical, product-led, lightly witty about repetitive manual work.',
    brandGuardrails: 'Lead with real workflows and measurable time savings. Never make exaggerated guarantees.',
    defaultCta: 'Start free trial',
    contentPillars: ['Product Education', 'Workflow Demos', 'Audience Use Cases', 'Trust & Proof', 'Founder POV'],
    targetPersonas: ['Founders', 'Product Teams', 'Agencies', 'Operators'],
  },
  {
    id: 'd2c',
    label: 'E-Commerce / Consumer Brand',
    summary: 'Ideal for product drops, lifestyle storytelling, UGC hooks, and seasonal promos.',
    industry: 'E-Commerce & D2C',
    primaryColor: '#EA580C',
    darkColor: '#1C1917',
    tagline: 'Crafted for everyday rituals',
    brandVoice: 'Warm, sensory, relatable, energetic, and community-first.',
    brandGuardrails: 'Highlight real benefits, ingredients, or craftsmanship. Keep hooks punchy under 10 words.',
    defaultCta: 'Shop the collection',
    contentPillars: ['Product Spotlight', 'How to Use', 'Community & Reviews', 'Behind the Craft', 'Limited Drops'],
    targetPersonas: ['First-Time Buyers', 'Repeat Fans', 'Gift Shoppers'],
  },
  {
    id: 'creator',
    label: 'Creator / Personal Brand',
    summary: 'Tailored for solo founders, educators, coaches, and newsletter writers.',
    industry: 'Creator & Education',
    primaryColor: '#7C3AED',
    darkColor: '#111827',
    tagline: 'Practical lessons from building in public',
    brandVoice: 'First-person, conversational, candid, generous with real frameworks.',
    brandGuardrails: 'Share concrete examples and honest lessons. Skip generic motivational clichés.',
    defaultCta: 'Subscribe for weekly breakdowns',
    contentPillars: ['Actionable Frameworks', 'Building in Public', 'Contrarian Takes', 'Tool Breakdowns'],
    targetPersonas: ['Solo Builders', 'Aspiring Creators', 'Subscribers'],
  },
  {
    id: 'agency',
    label: 'Agency / B2B Services',
    summary: 'Designed for studios, consultants, and service firms winning inbound leads.',
    industry: 'Agency & Consulting',
    primaryColor: '#0F766E',
    darkColor: '#0F172A',
    tagline: 'Strategy and execution that compound',
    brandVoice: 'Authoritative, transparent, data-informed, and zero-fluff.',
    brandGuardrails: 'Back claims with clear process steps or anonymized case breakdowns. Never talk down to prospects.',
    defaultCta: 'Book a discovery call',
    contentPillars: ['Case Breakdowns', 'Playbooks & Audits', 'Industry Trends', 'Client FAQs'],
    targetPersonas: ['Marketing Leaders', 'CEOs & Founders', 'Growth Managers'],
  },
];

export interface SeedBrandAsset {
  name: string;
  assetType: AssetType;
  tag: string;
  fileUrl: string;
  metadata: Record<string, unknown>;
}

export const STARTER_AUDIO_ASSETS: SeedBrandAsset[] = [
  {
    name: 'Clean Product Pulse (112 BPM Stem)',
    assetType: 'audio_track',
    tag: 'audio_product_pulse',
    fileUrl: 'synth://product-pulse',
    metadata: { bpm: 112, durationSec: 30, mood: 'Crisp, upbeat product showcase' },
  },
  {
    name: 'Minimal Studio Groove (98 BPM Stem)',
    assetType: 'audio_track',
    tag: 'audio_studio_groove',
    fileUrl: 'synth://studio-groove',
    metadata: { bpm: 98, durationSec: 30, mood: 'Calm, confident narrator explainer' },
  },
];

export function buildDefaultActivityWindowsForPersonas(personas: string[]): Array<{
  targetPersona: string;
  platform: SocialPlatform;
  dayOfWeek: number;
  hourOfDay: number;
  activityScore: number;
  sampleSize: number;
}> {
  const templates: Array<{
    platform: SocialPlatform;
    dayOfWeek: number;
    hourOfDay: number;
    activityScore: number;
  }> = [
    { platform: 'Instagram', dayOfWeek: 2, hourOfDay: 18, activityScore: 92 },
    { platform: 'Instagram', dayOfWeek: 4, hourOfDay: 19, activityScore: 89 },
    { platform: 'LinkedIn', dayOfWeek: 2, hourOfDay: 10, activityScore: 94 },
    { platform: 'LinkedIn', dayOfWeek: 4, hourOfDay: 11, activityScore: 90 },
    { platform: 'X', dayOfWeek: 3, hourOfDay: 15, activityScore: 86 },
    { platform: 'Facebook', dayOfWeek: 5, hourOfDay: 13, activityScore: 82 },
  ];

  const rows: Array<{
    targetPersona: string;
    platform: SocialPlatform;
    dayOfWeek: number;
    hourOfDay: number;
    activityScore: number;
    sampleSize: number;
  }> = [];

  personas.forEach((persona, pIdx) => {
    templates.forEach((t, tIdx) => {
      rows.push({
        targetPersona: persona,
        platform: t.platform,
        dayOfWeek: (t.dayOfWeek + pIdx) % 7,
        hourOfDay: Math.min(21, Math.max(8, t.hourOfDay + ((pIdx + tIdx) % 3) - 1)),
        activityScore: Math.max(72, Math.min(97, t.activityScore - (pIdx % 3) * 2)),
        sampleSize: 180 + pIdx * 35 + tIdx * 20,
      });
    });
  });

  return rows;
}
