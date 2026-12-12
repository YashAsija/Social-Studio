import type {
  BgMusicSettings,
  PrebuiltVoiceName,
  VideoAspectRatio,
  VideoQuality,
  VideoSettings,
  VoiceEmotionTone,
  VoiceGender,
  VoiceLanguage,
  VoicePitch,
  VoiceSettings,
} from '../types/studio.ts';

export interface VoiceLanguageOption {
  id: VoiceLanguage;
  label: string;
  shortLabel: string;
  regionHint: string;
  scriptInstruction: string;
  sampleLine: string;
}

export const VOICE_LANGUAGES: VoiceLanguageOption[] = [
  {
    id: 'en-US',
    label: 'English (US)',
    shortLabel: 'EN-US',
    regionHint: 'Natural American English accent',
    scriptInstruction: 'Write the voiceover script, scene narrations, and kinetic captions in crisp modern US English.',
    sampleLine: 'Welcome to Social Studio. Turn your brand ideas into scroll-stopping videos in seconds.',
  },
  {
    id: 'en-IN',
    label: 'English (India)',
    shortLabel: 'EN-IN',
    regionHint: 'Warm, clear Indian English accent',
    scriptInstruction: 'Write the voiceover script, scene narrations, and kinetic captions in crisp, relatable Indian English.',
    sampleLine: 'Welcome to Social Studio. Create sharp, studio-grade reels and brand videos effortlessly.',
  },
  {
    id: 'hinglish',
    label: 'Hinglish',
    shortLabel: 'Hinglish',
    regionHint: 'Natural urban Indian Hindi + English mix',
    scriptInstruction:
      'Write the voiceover script, scene narrations, and kinetic captions in natural conversational Hinglish (Latin script mixing everyday Hindi and English seamlessly, e.g. "Ab apna content banana hua super easy!").',
    sampleLine: 'Namaste creators! Ab apne brand ke liye high-converting reels banana hua super easy.',
  },
  {
    id: 'hi-IN',
    label: 'Hindi (हिन्दी)',
    shortLabel: 'हिन्दी',
    regionHint: 'Natural conversational Hindi (Devanagari)',
    scriptInstruction:
      'Write the voiceover script, scene narrations, and kinetic captions in natural, clear conversational Hindi (Devanagari script). Keep hooks punchy and easy to read on screen.',
    sampleLine: 'नमस्ते! अब अपने ब्रांड के लिए शानदार वीडियो और रील बनाना हुआ बेहद आसान।',
  },
  {
    id: 'en-GB',
    label: 'English (UK)',
    shortLabel: 'EN-UK',
    regionHint: 'Polished modern British English accent',
    scriptInstruction: 'Write the voiceover script, scene narrations, and kinetic captions in articulate modern British English.',
    sampleLine: 'Welcome to Social Studio. Craft refined, compelling brand films for every channel.',
  },
];

export interface VoicePresetOption {
  id: string;
  name: string;
  language: VoiceLanguage;
  gender: VoiceGender;
  voiceName: PrebuiltVoiceName;
  defaultPitch: VoicePitch;
  vibe: string;
  stylePrompt: string;
}

export const VOICE_PRESETS: VoicePresetOption[] = [
  {
    id: 'us-maya-f',
    name: 'Maya',
    language: 'en-US',
    gender: 'female',
    voiceName: 'Kore',
    defaultPitch: 'normal',
    vibe: 'Warm & Crisp Storyteller',
    stylePrompt: 'Warm, confident American female creator with clear studio diction',
  },
  {
    id: 'us-alex-m',
    name: 'Alex',
    language: 'en-US',
    gender: 'male',
    voiceName: 'Puck',
    defaultPitch: 'normal',
    vibe: 'Upbeat Product Host',
    stylePrompt: 'Friendly, energetic American male host with crisp conversational pacing',
  },
  {
    id: 'us-marcus-m',
    name: 'Marcus',
    language: 'en-US',
    gender: 'male',
    voiceName: 'Charon',
    defaultPitch: 'low',
    vibe: 'Deep Cinematic Narrator',
    stylePrompt: 'Deep, authoritative American male narrator with cinematic gravitas',
  },
  {
    id: 'in-meera-f',
    name: 'Meera',
    language: 'en-IN',
    gender: 'female',
    voiceName: 'Zephyr',
    defaultPitch: 'normal',
    vibe: 'Bright Indian English Host',
    stylePrompt: 'Articulate, friendly Indian female speaker in natural Indian English accent',
  },
  {
    id: 'in-kabir-m',
    name: 'Kabir',
    language: 'en-IN',
    gender: 'male',
    voiceName: 'Puck',
    defaultPitch: 'normal',
    vibe: 'Modern Founder Voice',
    stylePrompt: 'Confident, engaging Indian male founder speaking crisp Indian English',
  },
  {
    id: 'hinglish-ananya-f',
    name: 'Ananya',
    language: 'hinglish',
    gender: 'female',
    voiceName: 'Zephyr',
    defaultPitch: 'high',
    vibe: 'Trendy Hinglish Creator',
    stylePrompt: 'Energetic young urban Indian female creator speaking natural Hinglish smoothly',
  },
  {
    id: 'hinglish-aarav-m',
    name: 'Aarav',
    language: 'hinglish',
    gender: 'male',
    voiceName: 'Fenrir',
    defaultPitch: 'normal',
    vibe: 'Punchy Hinglish Hook Host',
    stylePrompt: 'Charismatic urban Indian male reel creator speaking expressive Hinglish',
  },
  {
    id: 'hi-kavya-f',
    name: 'Kavya',
    language: 'hi-IN',
    gender: 'female',
    voiceName: 'Kore',
    defaultPitch: 'normal',
    vibe: 'Clear Conversational Hindi',
    stylePrompt: 'Warm, expressive Indian female narrator speaking natural Hindi (hi-IN) clearly',
  },
  {
    id: 'hi-rohan-m',
    name: 'Rohan',
    language: 'hi-IN',
    gender: 'male',
    voiceName: 'Charon',
    defaultPitch: 'low',
    vibe: 'Deep Storytelling Hindi',
    stylePrompt: 'Rich, resonant Indian male narrator speaking fluent Hindi (hi-IN) with warmth',
  },
  {
    id: 'uk-clara-f',
    name: 'Clara',
    language: 'en-GB',
    gender: 'female',
    voiceName: 'Kore',
    defaultPitch: 'normal',
    vibe: 'Polished Editorial UK',
    stylePrompt: 'Refined, modern British female narrator with clear RP British English accent',
  },
  {
    id: 'uk-oliver-m',
    name: 'Oliver',
    language: 'en-GB',
    gender: 'male',
    voiceName: 'Fenrir',
    defaultPitch: 'low',
    vibe: 'Sharp Documentary UK',
    stylePrompt: 'Articulate, poised British male speaker in modern UK English documentary tone',
  },
];

export const VOICE_PITCH_OPTIONS: Array<{
  id: VoicePitch;
  label: string;
  shortLabel: string;
  styleDirective: string;
  detuneCents: number;
  semitones: number;
}> = [
  {
    id: 'very_low',
    label: 'Very Low (Deep)',
    shortLabel: 'Very Low',
    styleDirective: 'very deep, bass-rich low vocal pitch',
    detuneCents: -250,
    semitones: -4,
  },
  {
    id: 'low',
    label: 'Low (Warm)',
    shortLabel: 'Low',
    styleDirective: 'warm, lower-than-average vocal pitch',
    detuneCents: -120,
    semitones: -2,
  },
  {
    id: 'normal',
    label: 'Natural',
    shortLabel: 'Natural',
    styleDirective: 'natural balanced vocal pitch',
    detuneCents: 0,
    semitones: 0,
  },
  {
    id: 'high',
    label: 'High (Bright)',
    shortLabel: 'High',
    styleDirective: 'bright, elevated energetic vocal pitch',
    detuneCents: 130,
    semitones: 2,
  },
  {
    id: 'very_high',
    label: 'Very High (Lively)',
    shortLabel: 'Very High',
    styleDirective: 'lively, crisp high-register vocal pitch',
    detuneCents: 240,
    semitones: 4,
  },
];

export interface VoiceEmotionToneOption {
  id: VoiceEmotionTone;
  label: string;
  directive: string;
  defaultWarmth: number;
  defaultEnergy: number;
  defaultIntensity: number;
}

export const VOICE_EMOTION_TONES: VoiceEmotionToneOption[] = [
  {
    id: 'neutral',
    label: 'Balanced',
    directive: 'balanced, clear editorial delivery',
    defaultWarmth: 55,
    defaultEnergy: 55,
    defaultIntensity: 45,
  },
  {
    id: 'warm',
    label: 'Warm & Friendly',
    directive: 'warm, welcoming, approachable conversational tone',
    defaultWarmth: 85,
    defaultEnergy: 58,
    defaultIntensity: 62,
  },
  {
    id: 'energetic',
    label: 'Energetic & Punchy',
    directive: 'high-energy, punchy, enthusiastic viral creator delivery',
    defaultWarmth: 65,
    defaultEnergy: 90,
    defaultIntensity: 80,
  },
  {
    id: 'confident',
    label: 'Confident & Bold',
    directive: 'assertive, poised, authoritative founder tone',
    defaultWarmth: 50,
    defaultEnergy: 72,
    defaultIntensity: 68,
  },
  {
    id: 'calm',
    label: 'Calm & Reassuring',
    directive: 'calm, composed, soothing and unhurried vocal tone',
    defaultWarmth: 75,
    defaultEnergy: 28,
    defaultIntensity: 45,
  },
  {
    id: 'cheerful',
    label: 'Upbeat & Cheerful',
    directive: 'smiling, bright, joyful upbeat delivery',
    defaultWarmth: 88,
    defaultEnergy: 80,
    defaultIntensity: 75,
  },
  {
    id: 'dramatic',
    label: 'Cinematic & Dramatic',
    directive: 'cinematic, suspenseful, emotionally compelling storytelling tone',
    defaultWarmth: 45,
    defaultEnergy: 68,
    defaultIntensity: 86,
  },
  {
    id: 'empathetic',
    label: 'Empathetic & Sincere',
    directive: 'sincere, heartfelt, empathetic human storytelling tone',
    defaultWarmth: 92,
    defaultEnergy: 42,
    defaultIntensity: 70,
  },
];

export const ALLOWED_PREBUILT_VOICES = new Set<PrebuiltVoiceName>([
  'Puck',
  'Charon',
  'Kore',
  'Fenrir',
  'Zephyr',
]);

export function pitchCategoryFromSemitones(semitones: number): VoicePitch {
  if (semitones <= -3) return 'very_low';
  if (semitones <= -1) return 'low';
  if (semitones >= 3) return 'very_high';
  if (semitones >= 1) return 'high';
  return 'normal';
}

export function semitonesFromPitchCategory(pitch: VoicePitch): number {
  return VOICE_PITCH_OPTIONS.find((p) => p.id === pitch)?.semitones ?? 0;
}

export const DEFAULT_VOICE_SETTINGS: VoiceSettings = {
  presetId: 'us-alex-m',
  voiceName: 'Puck',
  language: 'en-US',
  gender: 'male',
  pitch: 'normal',
  pitchSemitones: 0,
  speakingRate: 1,
  emotionTone: 'confident',
  emotionIntensity: 60,
  warmth: 62,
  energy: 65,
  customVoiceUrl: null,
  customVoiceName: null,
  customVoiceMode: 'ai_clone_style',
};

export type BgMusicCategory =
  | 'Tech & Business'
  | 'Viral & High-Energy'
  | 'Story & Emotion'
  | 'Lifestyle & Vlog'
  | 'Cinematic & Suspense'
  | 'Cultural & Niche';

export const BG_MUSIC_CATEGORIES: BgMusicCategory[] = [
  'Tech & Business',
  'Viral & High-Energy',
  'Story & Emotion',
  'Lifestyle & Vlog',
  'Cinematic & Suspense',
  'Cultural & Niche',
];

export interface BgMusicPreset {
  id: string;
  name: string;
  category: BgMusicCategory | 'Voice Only';
  reelType: string;
  bpm: number;
  mood: string;
  instruments: string;
  keySignature: string;
}

export const BG_MUSIC_PRESETS: BgMusicPreset[] = [
  {
    id: 'none',
    name: 'No Background Music',
    category: 'Voice Only',
    reelType: 'Voice Only',
    bpm: 0,
    mood: 'Pure voiceover & crisp silence',
    instruments: 'None (Voiceover only)',
    keySignature: '—',
  },
  // Tech & Business
  {
    id: 'product-pulse',
    name: 'Product Launch Pulse',
    category: 'Tech & Business',
    reelType: 'SaaS / Tech Demo',
    bpm: 118,
    mood: 'Crisp syncopated synth plucks + bright marimba + snaps',
    instruments: 'Pluck Synth · Marimba · Finger Snaps',
    keySignature: 'C Major',
  },
  {
    id: 'corporate-minimal',
    name: 'Corporate Clean Minimal',
    category: 'Tech & Business',
    reelType: 'LinkedIn / B2B Explainer',
    bpm: 108,
    mood: 'Refined wooden marimba + muted guitar + soft groove',
    instruments: 'Wooden Marimba · Muted Guitar · Shaker',
    keySignature: 'A Minor',
  },
  {
    id: 'cyber-synthwave',
    name: 'Neon Retro Synthwave',
    category: 'Tech & Business',
    reelType: 'AI / Coding / Gaming',
    bpm: 116,
    mood: 'Rolling 80s analog filter bass + gated snare + neon lead',
    instruments: 'Analog Saw Bass · Gated 80s Snare · Lead',
    keySignature: 'A Minor',
  },
  // Viral & High-Energy
  {
    id: 'upbeat-pop',
    name: 'Upbeat Pop Energy',
    category: 'Viral & High-Energy',
    reelType: 'Viral Hook / Launch Promo',
    bpm: 124,
    mood: 'Bouncy bright piano chords + disco hats + handclaps',
    instruments: 'Bright Piano · Octave Bass · Disco Hats',
    keySignature: 'G Major',
  },
  {
    id: 'funk-groove',
    name: 'Funky Slap Bass & Horns',
    category: 'Viral & High-Energy',
    reelType: 'Sale / Fashion / Bold Promo',
    bpm: 114,
    mood: 'Percussive slap bass + wah guitar chops + brass stabs',
    instruments: 'Slap Bass · Funk Guitar · Horn Section',
    keySignature: 'E Dorian',
  },
  {
    id: 'modern-hiphop',
    name: 'Modern Trap / Hip-Hop',
    category: 'Viral & High-Energy',
    reelType: 'D2C Drop / Streetwear',
    bpm: 92,
    mood: 'Heavy gliding 808 sub + 32nd triplet hat rolls + dark bells',
    instruments: 'Gliding 808 · Trap Rolls · Dark Bells',
    keySignature: 'E Minor',
  },
  {
    id: 'high-hype-gym',
    name: 'Phonk / Gym Beast Drive',
    category: 'Viral & High-Energy',
    reelType: 'Fitness / Sports / Transformation',
    bpm: 138,
    mood: 'Distorted 808 cowbell hook + slammed sidechain bass',
    instruments: '808 Cowbell · Overdriven Bass · Fast Hats',
    keySignature: 'F Minor',
  },
  {
    id: 'quirky-comedy',
    name: 'Quirky Pizzicato Comedy',
    category: 'Viral & High-Energy',
    reelType: 'Comedy / Skits / Memes / Hacks',
    bpm: 118,
    mood: 'Playful tiptoe pizzicato strings + xylophone + woodblocks',
    instruments: 'Pizzicato Strings · Xylophone · Woodblock',
    keySignature: 'C Major',
  },
  // Story & Emotion
  {
    id: 'emotional-piano',
    name: 'Emotional Felt Piano',
    category: 'Story & Emotion',
    reelType: 'Founder Story / Documentary',
    bpm: 72,
    mood: 'Heartfelt solo felt piano + warm cello swell (no drums)',
    instruments: 'Solo Felt Piano · Warm Cello · Hall Reverb',
    keySignature: 'F Major',
  },
  {
    id: 'lofi-creator',
    name: 'Lo-Fi Creator Chill',
    category: 'Story & Emotion',
    reelType: 'Tutorial / Study / Night Vlog',
    bpm: 82,
    mood: 'Dusty Rhodes 9th chords + swung boom-bap + vinyl crackle',
    instruments: 'Dusty Rhodes · Vinyl Crackle · Brush Drums',
    keySignature: 'F Maj9',
  },
  {
    id: 'ambient-focus',
    name: 'Ambient Focus Flow',
    category: 'Story & Emotion',
    reelType: 'Deep Dive / Science / Calm',
    bpm: 68,
    mood: 'Weightless ethereal strings + glass bell shimmer (no drums)',
    instruments: 'Ethereal Pads · Glass Bells · Stereo Echo',
    keySignature: 'Eb Major',
  },
  {
    id: 'podcast-bed',
    name: 'Warm Podcast Underscore',
    category: 'Story & Emotion',
    reelType: 'Talking Head / Opinion POV',
    bpm: 90,
    mood: 'Subtle low-mid Rhodes + upright bass (stays out of voice range)',
    instruments: 'Muted Rhodes · Upright Bass · Soft Brush',
    keySignature: 'C Maj7',
  },
  // Lifestyle & Vlog
  {
    id: 'acoustic-morning',
    name: 'Acoustic Morning Folk',
    category: 'Lifestyle & Vlog',
    reelType: 'Lifestyle / Travel / UGC',
    bpm: 104,
    mood: 'Strummed acoustic guitar + fingerpicked melody + cajon',
    instruments: 'Strummed Guitar · Folk Pluck · Cajon',
    keySignature: 'D Major',
  },
  {
    id: 'jazz-cafe',
    name: 'Swung Coffeehouse Jazz',
    category: 'Lifestyle & Vlog',
    reelType: 'Food / Cafe / Aesthetic Vlog',
    bpm: 96,
    mood: 'Walking upright bass + swung jazz Rhodes + vibraphone',
    instruments: 'Walking Bass · Jazz Rhodes · Brushed Ride',
    keySignature: 'Bb Major',
  },
  {
    id: 'luxury-lounge',
    name: 'Luxury Fashion Lounge',
    category: 'Lifestyle & Vlog',
    reelType: 'Beauty / Real Estate / Luxury',
    bpm: 116,
    mood: 'Silky deep house Rhodes + rubbery organ bass + sidechain',
    instruments: 'Deep House Rhodes · Organ Bass · Snaps',
    keySignature: 'Bb Minor',
  },
  // Cinematic & Suspense
  {
    id: 'cinematic-rise',
    name: 'Cinematic Epic Rise',
    category: 'Cinematic & Suspense',
    reelType: 'Brand Film / Trailer / Reveal',
    bpm: 86,
    mood: 'Swelling orchestral strings + heroic brass + Taiko war drums',
    instruments: 'Bowed Strings · Low Brass · Taiko Drums',
    keySignature: 'D Minor',
  },
  {
    id: 'mystery-suspense',
    name: 'Dark Tension & Mystery',
    category: 'Cinematic & Suspense',
    reelType: 'True Crime / Plot Twist / Alert',
    bpm: 76,
    mood: 'Eerie cello drone + sub heartbeat pulse + stereo sonar pings',
    instruments: 'Cello Drone · Heartbeat Sub · Sonar Pings',
    keySignature: 'C# Minor',
  },
  // Cultural & Niche
  {
    id: 'desi-fusion',
    name: 'Desi Sitar & Tabla Groove',
    category: 'Cultural & Niche',
    reelType: 'Hindi / Hinglish / Indian Festive',
    bpm: 108,
    mood: 'Expressive meend sitar + Keherwa tabla taal + tanpura drone',
    instruments: 'Sitar · Pitched Tabla · Tanpura Drone',
    keySignature: 'C Bhupali',
  },
];

export const DEFAULT_MUSIC_SETTINGS: BgMusicSettings = {
  presetId: 'product-pulse',
  customMusicUrl: null,
  customMusicName: null,
  volume: 0.22,
};

export interface AspectRatioOption {
  id: VideoAspectRatio;
  label: string;
  platformHint: string;
  wRatio: number;
  hRatio: number;
}

export const VIDEO_ASPECT_RATIOS: AspectRatioOption[] = [
  { id: '9:16', label: '9:16 Vertical', platformHint: 'Reels · Shorts · TikTok', wRatio: 9, hRatio: 16 },
  { id: '16:9', label: '16:9 Landscape', platformHint: 'YouTube · Web · LinkedIn', wRatio: 16, hRatio: 9 },
  { id: '1:1', label: '1:1 Square', platformHint: 'Feed Video · X · Facebook', wRatio: 1, hRatio: 1 },
  { id: '4:5', label: '4:5 Portrait', platformHint: 'Instagram · LinkedIn Feed', wRatio: 4, hRatio: 5 },
  { id: '4:3', label: '4:3 Classic', platformHint: 'Product Demo · Decks', wRatio: 4, hRatio: 3 },
];

export interface VideoQualityOption {
  id: VideoQuality;
  label: string;
  shortLabel: string;
  shortEdgePx: number;
  bitrateBps: number;
  badge: string;
}

export const VIDEO_QUALITY_PRESETS: VideoQualityOption[] = [
  { id: '480p', label: '480p SD (Fast Draft)', shortLabel: '480p', shortEdgePx: 480, bitrateBps: 2_500_000, badge: 'Draft' },
  { id: '720p', label: '720p HD (Social Fast)', shortLabel: '720p', shortEdgePx: 720, bitrateBps: 5_000_000, badge: 'HD' },
  { id: '1080p', label: '1080p Full HD (Recommended)', shortLabel: '1080p', shortEdgePx: 1080, bitrateBps: 8_500_000, badge: 'FHD' },
  { id: '1440p', label: '1440p 2K QHD (Pro Crisp)', shortLabel: '2K', shortEdgePx: 1440, bitrateBps: 14_000_000, badge: '2K' },
  { id: '2160p', label: '2160p 4K Ultra HD', shortLabel: '4K', shortEdgePx: 2160, bitrateBps: 22_000_000, badge: '4K' },
];

export const DEFAULT_VIDEO_SETTINGS: VideoSettings = {
  aspectRatio: '9:16',
  quality: '1080p',
  fps: 30,
};

function roundToEven(n: number): number {
  const rounded = Math.round(n);
  return rounded % 2 === 0 ? rounded : rounded + 1;
}

/**
 * Computes exact even pixel dimensions and bitrate for any aspect ratio + quality pair.
 */
export function getVideoDimensions(
  aspectRatio: VideoAspectRatio = '9:16',
  quality: VideoQuality = '1080p',
): { width: number; height: number; bitrateBps: number } {
  const ratio = VIDEO_ASPECT_RATIOS.find((r) => r.id === aspectRatio) ?? VIDEO_ASPECT_RATIOS[0];
  const qual = VIDEO_QUALITY_PRESETS.find((q) => q.id === quality) ?? VIDEO_QUALITY_PRESETS[2];

  const shortEdge = qual.shortEdgePx;
  if (ratio.wRatio < ratio.hRatio) {
    // Portrait (9:16, 4:5): width is short edge
    const width = roundToEven(shortEdge);
    const height = roundToEven((shortEdge * ratio.hRatio) / ratio.wRatio);
    return { width, height, bitrateBps: qual.bitrateBps };
  }
  if (ratio.wRatio > ratio.hRatio) {
    // Landscape (16:9, 4:3): height is short edge
    const height = roundToEven(shortEdge);
    const width = roundToEven((shortEdge * ratio.wRatio) / ratio.hRatio);
    return { width, height, bitrateBps: qual.bitrateBps };
  }
  // Square (1:1)
  const size = roundToEven(shortEdge);
  return { width: size, height: size, bitrateBps: qual.bitrateBps };
}

/**
 * Returns fixed Remotion preview composition dimensions (1080px base short-edge) so preview stays smooth while preserving true aspect ratio.
 */
export function getPreviewCompositionDimensions(aspectRatio: VideoAspectRatio = '9:16'): {
  width: number;
  height: number;
  cssAspectRatio: string;
} {
  const dims = getVideoDimensions(aspectRatio, '1080p');
  const ratio = VIDEO_ASPECT_RATIOS.find((r) => r.id === aspectRatio) ?? VIDEO_ASPECT_RATIOS[0];
  return {
    width: dims.width,
    height: dims.height,
    cssAspectRatio: `${ratio.wRatio} / ${ratio.hRatio}`,
  };
}

/**
 * Builds the combined Gemini TTS speechMetadata.style prompt honoring language/accent,
 * gender, fine-grained pitch (semitones), speaking speed, and emotional tone sliders.
 */
export function buildVoiceStyleDirective(
  voiceSettings?: Partial<VoiceSettings> | null,
  baseStyle?: string,
): { voiceName: PrebuiltVoiceName; style: string } {
  const preset =
    VOICE_PRESETS.find((p) => p.id === voiceSettings?.presetId) ??
    VOICE_PRESETS.find((p) => p.language === voiceSettings?.language && p.gender === voiceSettings?.gender) ??
    VOICE_PRESETS[1];

  const language = voiceSettings?.language ?? preset.language;
  const gender = voiceSettings?.gender ?? preset.gender;
  const rawPitch = voiceSettings?.pitch ?? preset.defaultPitch;
  const semitones =
    typeof voiceSettings?.pitchSemitones === 'number' && Number.isFinite(voiceSettings.pitchSemitones)
      ? Math.min(6, Math.max(-6, Number(voiceSettings.pitchSemitones.toFixed(1))))
      : semitonesFromPitchCategory(rawPitch);
  const derivedPitch =
    typeof voiceSettings?.pitchSemitones === 'number'
      ? pitchCategoryFromSemitones(semitones)
      : rawPitch;

  const speakingRate =
    typeof voiceSettings?.speakingRate === 'number' && Number.isFinite(voiceSettings.speakingRate)
      ? Math.min(1.4, Math.max(0.7, Number(voiceSettings.speakingRate.toFixed(2))))
      : 1;

  const emotionToneId = voiceSettings?.emotionTone ?? 'neutral';
  const emotionInfo =
    VOICE_EMOTION_TONES.find((e) => e.id === emotionToneId) ?? VOICE_EMOTION_TONES[0];
  const emotionIntensity =
    typeof voiceSettings?.emotionIntensity === 'number' && Number.isFinite(voiceSettings.emotionIntensity)
      ? Math.min(100, Math.max(0, Math.round(voiceSettings.emotionIntensity)))
      : emotionInfo.defaultIntensity;
  const warmth =
    typeof voiceSettings?.warmth === 'number' && Number.isFinite(voiceSettings.warmth)
      ? Math.min(100, Math.max(0, Math.round(voiceSettings.warmth)))
      : emotionInfo.defaultWarmth;
  const energy =
    typeof voiceSettings?.energy === 'number' && Number.isFinite(voiceSettings.energy)
      ? Math.min(100, Math.max(0, Math.round(voiceSettings.energy)))
      : emotionInfo.defaultEnergy;

  const rawVoiceName = voiceSettings?.voiceName ?? preset.voiceName;
  const voiceName: PrebuiltVoiceName = ALLOWED_PREBUILT_VOICES.has(rawVoiceName)
    ? rawVoiceName
    : preset.voiceName;

  const langInfo = VOICE_LANGUAGES.find((l) => l.id === language) ?? VOICE_LANGUAGES[0];
  const pitchInfo = VOICE_PITCH_OPTIONS.find((p) => p.id === derivedPitch) ?? VOICE_PITCH_OPTIONS[2];

  const pitchDetail =
    semitones === 0
      ? pitchInfo.styleDirective
      : `${pitchInfo.styleDirective} (${semitones > 0 ? '+' : ''}${semitones} semitones)`;

  const speedDirective =
    speakingRate <= 0.8
      ? `slow, deliberate speaking speed (${speakingRate.toFixed(2)}x)`
      : speakingRate < 0.95
        ? `slightly relaxed speaking pace (${speakingRate.toFixed(2)}x)`
        : speakingRate >= 1.25
          ? `fast, brisk high-tempo speaking speed (${speakingRate.toFixed(2)}x)`
          : speakingRate > 1.05
            ? `slightly brisk energetic speaking pace (${speakingRate.toFixed(2)}x)`
            : 'natural 1.0x conversational pacing';

  const intensityLabel =
    emotionIntensity >= 78
      ? 'vivid, highly expressive'
      : emotionIntensity >= 45
        ? 'moderately expressive'
        : 'subtle, understated';

  const warmthLabel =
    warmth >= 72
      ? 'very warm and inviting vocal texture'
      : warmth <= 32
        ? 'crisp, cool, objective studio tone'
        : 'balanced natural warmth';

  const energyLabel =
    energy >= 75
      ? 'high-energy dynamic emphasis'
      : energy <= 32
        ? 'calm, low-key relaxed energy'
        : 'steady confident energy';

  const parts = [
    `${gender === 'female' ? 'Female' : 'Male'} voice`,
    `${langInfo.label} (${langInfo.regionHint})`,
    pitchDetail,
    speedDirective,
    `${intensityLabel} ${emotionInfo.directive}`,
    warmthLabel,
    energyLabel,
    preset.stylePrompt,
  ];
  if (baseStyle && baseStyle.trim()) {
    parts.push(baseStyle.trim());
  }

  return {
    voiceName,
    style: parts.join(', '),
  };
}
