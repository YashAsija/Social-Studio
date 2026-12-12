import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type {
  BgMusicSettings,
  BrandWorkspace,
  ContentPillar,
  HookRemixResult,
  PrebuiltVoiceName,
  ProductionBlueprint,
  ProjectFormat,
  ReelScene,
  SocialCopy,
  StrategySuggestion,
  TargetPersona,
  VideoSettings,
  VoiceSettings,
  WordTimestamp,
} from '../types/studio.ts';
import {
  DEFAULT_CONTENT_PILLARS,
  DEFAULT_TARGET_PERSONAS,
} from '../lib/brandConstants.ts';
import {
  ALLOWED_PREBUILT_VOICES,
  buildVoiceStyleDirective,
  VIDEO_ASPECT_RATIOS,
  VOICE_LANGUAGES,
} from '../lib/studioMediaPresets.ts';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

export interface WorkspacePromptContext {
  name: string;
  tagline: string;
  websiteUrl: string;
  industry: string;
  description: string;
  primaryColor: string;
  darkColor: string;
  logoUrl?: string | null;
  narratorName: string;
  narratorRole: string;
  narratorAvatarUrl?: string | null;
  brandVoice: string;
  brandGuardrails: string;
  defaultCta: string;
  contentPillars: string[];
  targetPersonas: string[];
}

function getEffectivePillars(workspace: WorkspacePromptContext): string[] {
  const clean = (workspace.contentPillars || []).map((p) => p.trim()).filter(Boolean);
  return clean.length > 0 ? clean : DEFAULT_CONTENT_PILLARS;
}

function getEffectivePersonas(workspace: WorkspacePromptContext): string[] {
  const clean = (workspace.targetPersonas || []).map((p) => p.trim()).filter(Boolean);
  return clean.length > 0 ? clean : DEFAULT_TARGET_PERSONAS;
}

export function buildWorkspaceSystemPrompt(workspace: WorkspacePromptContext): string {
  const pillars = getEffectivePillars(workspace);
  const personas = getEffectivePersonas(workspace);
  const hasNarrator = Boolean(workspace.narratorName.trim());

  const narratorSection = hasNarrator
    ? `Narrator / Host Persona: ${workspace.narratorName.trim()}${
        workspace.narratorRole.trim() ? ` (${workspace.narratorRole.trim()})` : ''
      }. When writing voiceovers or personality-driven scenes, speak authentically in this host's voice while keeping ${workspace.name} clearly leading the final brand outro.`
    : `Narrator / Host: No separate mascot or character host is defined for this project. Write voiceovers and copy directly in ${workspace.name}'s brand voice without inventing fictional characters.`;

  return `
You are the AI Marketing Director & Creative Producer for the brand project "${workspace.name}"${
    workspace.websiteUrl ? ` (${workspace.websiteUrl})` : ''
  }.

PROJECT BRAND CONTEXT:
- Brand / Project Name: ${workspace.name}
- Industry / Category: ${workspace.industry || 'Custom'}
- Tagline: ${workspace.tagline || 'Not specified'}
- Description & Offer: ${workspace.description || 'User-defined brand project in Social Studio.'}
- Primary Accent Color: ${workspace.primaryColor} | Deep Contrast Color: ${workspace.darkColor}
- Default Call-to-Action: ${workspace.defaultCta || 'Visit our website'}
- ${narratorSection}

VOICE & TONE:
${workspace.brandVoice || 'Clear, helpful, engaging, and native to each social platform.'}

BRAND GUARDRAILS:
${workspace.brandGuardrails || 'Focus on one clear takeaway per post. Avoid empty hype, exaggerated guarantees, or mocking the audience.'}

CONTENT PILLARS (always select one exact value from this list):
${pillars.map((p) => `- ${p}`).join('\n')}

TARGET PERSONAS (always select one exact value from this list):
${personas.map((p) => `- ${p}`).join('\n')}
`.trim();
}

export interface UploadedUiImage {
  name: string;
  mimeType: string;
  base64Data: string;
  dataUrl: string;
}

export interface StudioReferenceInput {
  kind: 'link' | 'text' | 'markdown' | 'file';
  name: string;
  url?: string;
  textContent?: string;
  mimeType?: string;
}

export interface VaultAssetSummary {
  id: string;
  name: string;
  assetType: string;
  tag: string;
  fileUrl: string;
}

export interface GeneratedStudioOutput {
  title: string;
  contentPillar: ContentPillar;
  targetPersona: TargetPersona;
  blueprint: ProductionBlueprint;
  socialCopy: SocialCopy;
}

function estimateWavDurationSeconds(base64Wav: string, fallbackDurationSec: number): number {
  try {
    const buf = Buffer.from(base64Wav, 'base64');
    if (buf.length > 44 && buf.toString('ascii', 0, 4) === 'RIFF') {
      const byteRate = buf.readUInt32LE(28);
      if (byteRate > 0) {
        const dataBytes = buf.length - 44;
        const duration = dataBytes / byteRate;
        if (duration > 1 && duration < 120) {
          return Number(duration.toFixed(2));
        }
      }
    }
  } catch {
    // fallback below
  }
  return fallbackDurationSec;
}

export function buildWordTimestampsForScenes(
  scenes: ReelScene[],
  totalDurationSec?: number,
): WordTimestamp[] {
  const wordsWithScene: Array<{ word: string; sceneId: string; sceneDur: number }> = [];
  let sumSceneDur = 0;

  for (const scene of scenes) {
    const dur = Math.max(1.5, scene.durationSec || 3.5);
    sumSceneDur += dur;
    const rawWords = (scene.narration || scene.captionText || scene.headline)
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    for (const w of rawWords) {
      wordsWithScene.push({ word: w, sceneId: scene.id, sceneDur: dur });
    }
  }

  if (wordsWithScene.length === 0) return [];

  const targetTotal = totalDurationSec && totalDurationSec > 1 ? totalDurationSec : sumSceneDur;
  const timestamps: WordTimestamp[] = [];

  let cursor = 0;
  for (const scene of scenes) {
    const sceneWords = wordsWithScene.filter((item) => item.sceneId === scene.id);
    const sceneWeight =
      (Math.max(1.5, scene.durationSec || 3.5) / Math.max(1, sumSceneDur)) * targetTotal;
    if (sceneWords.length === 0) {
      cursor += sceneWeight;
      continue;
    }
    const totalChars = sceneWords.reduce((acc, w) => acc + Math.max(2, w.word.length), 0);
    for (const item of sceneWords) {
      const wordDur = (Math.max(2, item.word.length) / Math.max(1, totalChars)) * sceneWeight;
      const startSec = Number(cursor.toFixed(3));
      const endSec = Number((cursor + wordDur).toFixed(3));
      timestamps.push({
        word: item.word,
        startSec,
        endSec,
        sceneId: scene.id,
      });
      cursor += wordDur;
    }
  }

  return timestamps;
}

function parseAudioDataUrl(
  dataUrl?: string | null,
): { mimeType: string; base64Data: string } | null {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const match = dataUrl.trim().match(/^data:(audio\/[a-z0-9.+-]+)(?:;[a-z0-9=._-]+)*;base64,([a-z0-9+/=\s]+)$/i);
  if (!match) return null;
  return {
    mimeType: match[1].toLowerCase(),
    base64Data: match[2].replace(/\s+/g, ''),
  };
}

async function analyzeCustomVoiceSample(
  base64Audio: string,
  mimeType: string,
): Promise<{ profileDescription: string; suggestedBaseVoice: PrebuiltVoiceName }> {
  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType,
              data: base64Audio,
            },
          },
          {
            text: 'Listen closely to this speaker voice sample. Return a concise voice design description (max 35 words) capturing vocal gender, natural accent/language cadence, pitch register, warmth/texture, and speaking energy so a TTS voice design model can replicate this speaker style accurately. Also pick the closest base voice from: Puck (energetic male), Charon (deep male), Fenrir (bold male), Kore (warm female), Zephyr (bright female).',
          },
        ],
      },
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          required: ['profileDescription', 'suggestedBaseVoice'],
          properties: {
            profileDescription: { type: Type.STRING },
            suggestedBaseVoice: {
              type: Type.STRING,
              enum: ['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr'],
            },
          },
        },
      },
    });
    const raw = (response.text ?? '').trim();
    const parsed = JSON.parse(raw) as {
      profileDescription?: string;
      suggestedBaseVoice?: PrebuiltVoiceName;
    };
    const baseVoice: PrebuiltVoiceName =
      parsed.suggestedBaseVoice && ALLOWED_PREBUILT_VOICES.has(parsed.suggestedBaseVoice)
        ? parsed.suggestedBaseVoice
        : 'Puck';
    return {
      profileDescription:
        (parsed.profileDescription || '').trim().slice(0, 260) ||
        'Natural expressive custom speaker voice matching the reference recording',
      suggestedBaseVoice: baseVoice,
    };
  } catch (error) {
    console.warn('[AI Director] Custom voice sample analysis fallback:', error);
    return {
      profileDescription: 'Natural expressive custom speaker voice matching the uploaded sample',
      suggestedBaseVoice: 'Puck',
    };
  }
}

export async function synthesizeVoiceover(
  script: string,
  voiceStyle: string,
  scenes: ReelScene[],
  voiceSettings?: Partial<VoiceSettings> | null,
): Promise<{
  voiceoverUrl: string | null;
  wordTimestamps: WordTimestamp[];
  durationSec: number;
  warning?: string;
}> {
  const cleanScript = script.trim();
  const fallbackDuration = scenes.reduce((acc, s) => acc + (s.durationSec || 3.5), 0) || 15;

  // Mode 1: Direct uploaded custom voice narration track
  const customAudio = parseAudioDataUrl(voiceSettings?.customVoiceUrl);
  if (customAudio && voiceSettings?.customVoiceMode === 'direct') {
    const durationSec =
      customAudio.mimeType === 'audio/wav' || customAudio.mimeType === 'audio/x-wav'
        ? estimateWavDurationSeconds(customAudio.base64Data, fallbackDuration)
        : fallbackDuration;
    return {
      voiceoverUrl: voiceSettings.customVoiceUrl!,
      wordTimestamps: buildWordTimestampsForScenes(scenes, durationSec),
      durationSec,
    };
  }

  if (!cleanScript) {
    return {
      voiceoverUrl: null,
      wordTimestamps: buildWordTimestampsForScenes(scenes, fallbackDuration),
      durationSec: fallbackDuration,
    };
  }

  const directive = buildVoiceStyleDirective(voiceSettings, voiceStyle);
  let selectedVoiceName: PrebuiltVoiceName = directive.voiceName;
  let finalStylePrompt = directive.style;
  let primaryModel: 'gemini-3.8-flash-lite-tts' | 'gemini-3.8-flash-tts' = 'gemini-3.8-flash-lite-tts';

  // Mode 2: Custom uploaded voice sample analyzed & matched via Gemini Voice Design TTS
  if (customAudio && voiceSettings?.customVoiceMode !== 'direct') {
    const customProfile = await analyzeCustomVoiceSample(
      customAudio.base64Data,
      customAudio.mimeType,
    );
    selectedVoiceName = customProfile.suggestedBaseVoice;
    finalStylePrompt = `Match custom speaker voice profile: ${customProfile.profileDescription}. ${directive.style}`;
    primaryModel = 'gemini-3.8-flash-tts';
  }

  const runTtsRequest = async (model: 'gemini-3.8-flash-lite-tts' | 'gemini-3.8-flash-tts') =>
    ttsAi.models.generateContent({
      model,
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: cleanScript,
              speechMetadata: {
                style: finalStylePrompt || 'Friendly, confident, clear modern brand narrator',
              },
            },
          ],
        },
      ],
      config: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: selectedVoiceName },
          },
        },
      },
    });

  try {
    let response;
    try {
      response = await runTtsRequest(primaryModel);
    } catch (primaryErr) {
      if (primaryModel === 'gemini-3.8-flash-tts') {
        console.warn('[AI Director] Voice design TTS fallback to flash-lite:', primaryErr);
        response = await runTtsRequest('gemini-3.8-flash-lite-tts');
      } else {
        throw primaryErr;
      }
    }

    const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;

    if (!base64Audio) {
      return {
        voiceoverUrl: null,
        wordTimestamps: buildWordTimestampsForScenes(scenes, fallbackDuration),
        durationSec: fallbackDuration,
        warning: 'Voiceover audio was empty; using timed kinetic captions.',
      };
    }

    const actualDuration = estimateWavDurationSeconds(base64Audio, fallbackDuration);
    const wordTimestamps = buildWordTimestampsForScenes(scenes, actualDuration);

    return {
      voiceoverUrl: `data:audio/wav;base64,${base64Audio}`,
      wordTimestamps,
      durationSec: actualDuration,
    };
  } catch (error) {
    console.error('[AI Director] TTS synthesis warning:', error);
    return {
      voiceoverUrl: null,
      wordTimestamps: buildWordTimestampsForScenes(scenes, fallbackDuration),
      durationSec: fallbackDuration,
      warning: 'Voiceover synthesis unavailable right now; preview ready with synced captions.',
    };
  }
}

export async function synthesizeVoicePreview(
  voiceSettings?: Partial<VoiceSettings> | null,
  customText?: string,
): Promise<{ audioUrl: string | null; warning?: string }> {
  const customAudio = parseAudioDataUrl(voiceSettings?.customVoiceUrl);
  if (customAudio && voiceSettings?.customVoiceMode === 'direct') {
    return { audioUrl: voiceSettings.customVoiceUrl! };
  }

  const langInfo =
    VOICE_LANGUAGES.find((l) => l.id === voiceSettings?.language) ?? VOICE_LANGUAGES[0];
  const sampleText =
    typeof customText === 'string' && customText.trim().length >= 4
      ? customText.trim().slice(0, 240)
      : langInfo.sampleLine;

  const result = await synthesizeVoiceover(sampleText, '', [], voiceSettings);
  return {
    audioUrl: result.voiceoverUrl,
    warning: result.warning,
  };
}

export async function generateProductionBlueprint(params: {
  workspace: WorkspacePromptContext;
  prompt: string;
  format: ProjectFormat;
  uploadedImages: UploadedUiImage[];
  attachedReferences?: StudioReferenceInput[];
  vaultAssets: VaultAssetSummary[];
  preferredPillar?: ContentPillar;
  preferredPersona?: TargetPersona;
  voiceSettings?: VoiceSettings;
  musicSettings?: BgMusicSettings;
  videoSettings?: VideoSettings;
  antiDuplicationContext?: string;
}): Promise<GeneratedStudioOutput> {
  const { workspace } = params;
  const pillars = getEffectivePillars(workspace);
  const personas = getEffectivePersonas(workspace);

  const visualVaultAssets = params.vaultAssets.filter(
    (a) => a.assetType === 'ui_screenshot' || a.assetType === 'logo',
  );
  const availableUiTags = visualVaultAssets.map((a) => `${a.tag} (${a.name})`).join(', ');

  const characterPoseAssets = params.vaultAssets.filter(
    (a) => a.assetType === 'character_pose',
  );
  const allowedPoseTags: string[] = [
    ...characterPoseAssets.map((a) => a.tag),
    ...(workspace.narratorAvatarUrl ? ['narrator_avatar'] : []),
    'none',
  ];
  const uniquePoseTags = Array.from(new Set(allowedPoseTags));

  const uploadedSummary =
    params.uploadedImages.length > 0
      ? `The user uploaded ${params.uploadedImages.length} custom visual/screenshot(s): ${params.uploadedImages
          .map((img, i) => `uploaded_${i + 1} (${img.name})`)
          .join(', ')}. Prefer referencing these uploaded tags ("uploaded_1", "uploaded_2", etc.) in showcase scenes and annotated slides where relevant, and inspect the attached images closely to place accurate percentage highlight boxes (x, y, width, height) and zoom origins over real elements.`
      : visualVaultAssets.length > 0
        ? `No new screenshots were uploaded for this run. Select the most relevant uiAssetTag from this project's Brand Vault: ${availableUiTags}.`
        : `No visual screenshots are in this project's vault yet. Set uiAssetTag to "none" — the studio will render crisp typographic motion scenes and cards using ${workspace.name}'s brand colors.`;

  const referenceBlock =
    params.attachedReferences && params.attachedReferences.length > 0
      ? `\n- Attached Reference Assets (Links, TXT, Markdown & Files — incorporate key facts/messaging accurately):\n${params.attachedReferences
          .slice(0, 8)
          .map((ref, idx) => {
            const parts = [`  ${idx + 1}. [${ref.kind.toUpperCase()}] ${ref.name}`];
            if (ref.url) parts.push(`URL: ${ref.url}`);
            if (ref.mimeType) parts.push(`Type: ${ref.mimeType}`);
            if (ref.textContent)
              parts.push(`Content:\n"""\n${ref.textContent.slice(0, 3500)}\n"""`);
            return parts.join(' | ');
          })
          .join('\n')}`
      : '';

  const slideCountRule =
    params.format === 'single_post'
      ? 'Generate exactly 1 high-impact slide in carouselSlides (template "annotated_ui" if a visual exists, or "hook_cover").'
      : 'Generate 5 to 6 concise, swipe-worthy slides in carouselSlides covering hook_cover, problem_frame, annotated_ui, feature_breakdown, and cta_card.';

  const outroLabel = [workspace.name, workspace.tagline, workspace.websiteUrl]
    .filter(Boolean)
    .join(' — ');

  const poseInstruction =
    uniquePoseTags.length > 1
      ? `Assign makPose from this project's available host/character overlays: ${uniquePoseTags
          .map((t) => `"${t}"`)
          .join(', ')}.`
      : `Set makPose to "none" and makPosition to "hidden" (this project has no character overlay assets uploaded).`;

  const selectedLang =
    VOICE_LANGUAGES.find((l) => l.id === params.voiceSettings?.language) ?? VOICE_LANGUAGES[0];
  const selectedRatio =
    VIDEO_ASPECT_RATIOS.find((r) => r.id === params.videoSettings?.aspectRatio) ??
    VIDEO_ASPECT_RATIOS[0];

  const dedupeSection = params.antiDuplicationContext?.trim()
    ? `\n\n${params.antiDuplicationContext.trim()}\n`
    : '';

  const userDirective = `
Create a complete, ready-to-produce social marketing blueprint for "${workspace.name}" based on the following brief:
- User Brief: ${params.prompt}
- Requested Format: ${params.format}
- Target Video Aspect Ratio: ${selectedRatio.label} (${selectedRatio.id} — ${selectedRatio.platformHint})
- Voice & Caption Language: ${selectedLang.label} (${selectedLang.regionHint})
${params.preferredPillar ? `- Preferred Content Pillar: ${params.preferredPillar}` : ''}
${params.preferredPersona ? `- Preferred Target Persona: ${params.preferredPersona}` : ''}
- Visual Assets Context: ${uploadedSummary}${referenceBlock}${dedupeSection}

Requirements:
1. Video / Reel Scenes: Always generate 4 to 5 crisp ${selectedRatio.label} (${selectedRatio.id}) scenes totaling 14 to 22 seconds.
   - Scene 1 must be a scroll-stopping hook (2.5-4s).
   - Middle scenes must highlight the core value, demo, or story with cameraFocus (scale 1.12-1.35, originX/originY 20-80), optional highlightBox (x, y, width, height in 0-100%, concise label), and optional cursorTarget.
   - Final scene must be a clean brand outro (${outroLabel || workspace.name}, CTA: "${workspace.defaultCta || 'Learn more'}").
   - ${poseInstruction}
2. Carousel / Post Slides: ${slideCountRule}
3. Voiceover Script & Language: ${selectedLang.scriptInstruction} Combine scene narrations into one natural, spoken voiceover script matching ${
    workspace.narratorName ? workspace.narratorName : workspace.name
  }'s voice (35 to 65 words, crisp conversational pacing, no stage directions or markdown).
4. Cross-Platform Social Copy: Write tailored, native copy for Instagram, LinkedIn, X (under 270 chars), and Facebook, plus 5 targeted hashtags relevant to ${workspace.name} and its audience.
5. Strictly respect all Brand Guardrails and Context defined for ${workspace.name}.
6. Anti-Duplication Rule: If published social account history is provided above, ensure the title, hookLine, conceptSummary, script, and slides are 100% net-new and DO NOT duplicate any existing public post. Confirm uniqueness clearly inside brandCheckNotes.
`.trim();

  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
  for (const img of params.uploadedImages.slice(0, 6)) {
    if (img.base64Data && img.mimeType.startsWith('image/')) {
      parts.push({
        inlineData: {
          mimeType: img.mimeType,
          data: img.base64Data,
        },
      });
    }
  }
  parts.push({ text: userDirective });

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: { parts },
    config: {
      systemInstruction: buildWorkspaceSystemPrompt(workspace),
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        required: ['title', 'contentPillar', 'targetPersona', 'blueprint', 'socialCopy'],
        properties: {
          title: { type: Type.STRING },
          contentPillar: { type: Type.STRING, enum: pillars },
          targetPersona: { type: Type.STRING, enum: personas },
          blueprint: {
            type: Type.OBJECT,
            required: [
              'hookLine',
              'conceptSummary',
              'voiceoverScript',
              'voiceStyle',
              'musicMood',
              'totalDurationSec',
              'brandCheckNotes',
              'reelScenes',
              'carouselSlides',
            ],
            properties: {
              hookLine: { type: Type.STRING },
              conceptSummary: { type: Type.STRING },
              voiceoverScript: { type: Type.STRING },
              voiceStyle: { type: Type.STRING },
              musicMood: { type: Type.STRING },
              totalDurationSec: { type: Type.NUMBER },
              brandCheckNotes: { type: Type.STRING },
              reelScenes: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  required: [
                    'id',
                    'order',
                    'durationSec',
                    'sceneType',
                    'headline',
                    'narration',
                    'captionText',
                    'uiAssetTag',
                    'makPose',
                    'makPosition',
                    'cameraFocus',
                  ],
                  properties: {
                    id: { type: Type.STRING },
                    order: { type: Type.INTEGER },
                    durationSec: { type: Type.NUMBER },
                    sceneType: {
                      type: Type.STRING,
                      enum: ['hook', 'ui_demo', 'benefit', 'outro'],
                    },
                    headline: { type: Type.STRING },
                    narration: { type: Type.STRING },
                    captionText: { type: Type.STRING },
                    uiAssetTag: { type: Type.STRING },
                    makPose: {
                      type: Type.STRING,
                      enum: uniquePoseTags,
                    },
                    makPosition: {
                      type: Type.STRING,
                      enum: ['bottom-right', 'bottom-left', 'center', 'hidden'],
                    },
                    cameraFocus: {
                      type: Type.OBJECT,
                      required: ['scale', 'originX', 'originY'],
                      properties: {
                        scale: { type: Type.NUMBER },
                        originX: { type: Type.NUMBER },
                        originY: { type: Type.NUMBER },
                      },
                    },
                    highlightBox: {
                      type: Type.OBJECT,
                      required: ['x', 'y', 'width', 'height', 'label'],
                      properties: {
                        x: { type: Type.NUMBER },
                        y: { type: Type.NUMBER },
                        width: { type: Type.NUMBER },
                        height: { type: Type.NUMBER },
                        label: { type: Type.STRING },
                      },
                    },
                    cursorTarget: {
                      type: Type.OBJECT,
                      required: ['x', 'y'],
                      properties: {
                        x: { type: Type.NUMBER },
                        y: { type: Type.NUMBER },
                      },
                    },
                  },
                },
              },
              carouselSlides: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  required: [
                    'id',
                    'slideNumber',
                    'template',
                    'eyebrow',
                    'headline',
                    'body',
                    'makPose',
                  ],
                  properties: {
                    id: { type: Type.STRING },
                    slideNumber: { type: Type.INTEGER },
                    template: {
                      type: Type.STRING,
                      enum: [
                        'hook_cover',
                        'problem_frame',
                        'annotated_ui',
                        'feature_breakdown',
                        'cta_card',
                      ],
                    },
                    eyebrow: { type: Type.STRING },
                    headline: { type: Type.STRING },
                    body: { type: Type.STRING },
                    calloutBadge: { type: Type.STRING },
                    uiAssetTag: { type: Type.STRING },
                    makPose: {
                      type: Type.STRING,
                      enum: uniquePoseTags,
                    },
                    highlightBox: {
                      type: Type.OBJECT,
                      required: ['x', 'y', 'width', 'height', 'label'],
                      properties: {
                        x: { type: Type.NUMBER },
                        y: { type: Type.NUMBER },
                        width: { type: Type.NUMBER },
                        height: { type: Type.NUMBER },
                        label: { type: Type.STRING },
                      },
                    },
                    bulletPoints: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                    ctaText: { type: Type.STRING },
                  },
                },
              },
            },
          },
          socialCopy: {
            type: Type.OBJECT,
            required: ['instagram', 'linkedin', 'x', 'facebook', 'hashtags'],
            properties: {
              instagram: { type: Type.STRING },
              linkedin: { type: Type.STRING },
              x: { type: Type.STRING },
              facebook: { type: Type.STRING },
              hashtags: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
          },
        },
      },
    },
  });

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new Error('AI returned an empty blueprint response.');
  }

  const parsed = JSON.parse(rawText) as GeneratedStudioOutput;

  // Hydrate visual URLs strictly from uploaded images or this workspace's own Brand Vault
  const vaultByTag = new Map<string, string>();
  let fallbackVisualUrl: string | undefined = params.uploadedImages[0]?.dataUrl;
  let workspaceLogoUrl: string | undefined = workspace.logoUrl || undefined;

  for (const asset of params.vaultAssets) {
    if (asset.assetType === 'ui_screenshot' || asset.assetType === 'logo') {
      vaultByTag.set(asset.tag.toLowerCase(), asset.fileUrl);
      if (asset.assetType === 'ui_screenshot' && !fallbackVisualUrl) {
        fallbackVisualUrl = asset.fileUrl;
      }
      if (asset.assetType === 'logo' && !workspaceLogoUrl) {
        workspaceLogoUrl = asset.fileUrl;
      }
    }
  }
  params.uploadedImages.forEach((img, idx) => {
    vaultByTag.set(`uploaded_${idx + 1}`, img.dataUrl);
  });

  const resolveImage = (tag?: string, isOutro?: boolean): string | undefined => {
    if (isOutro) {
      return workspaceLogoUrl;
    }
    if (!tag || tag.toLowerCase() === 'none') {
      return fallbackVisualUrl;
    }
    const exact = vaultByTag.get(tag.toLowerCase());
    if (exact) return exact;
    for (const [k, v] of vaultByTag.entries()) {
      if (k.includes(tag.toLowerCase()) || tag.toLowerCase().includes(k)) {
        return v;
      }
    }
    return fallbackVisualUrl;
  };

  parsed.blueprint.reelScenes = (parsed.blueprint.reelScenes || []).map((scene, idx) => ({
    ...scene,
    id: scene.id || `scene-${idx + 1}`,
    order: idx + 1,
    durationSec: Math.min(8, Math.max(2, Number(scene.durationSec) || 3.5)),
    uiImageUrl: resolveImage(scene.uiAssetTag, scene.sceneType === 'outro'),
    cameraFocus: {
      scale: Math.min(1.5, Math.max(1.0, Number(scene.cameraFocus?.scale) || 1.12)),
      originX: Math.min(90, Math.max(10, Number(scene.cameraFocus?.originX) || 50)),
      originY: Math.min(90, Math.max(10, Number(scene.cameraFocus?.originY) || 50)),
    },
  }));

  parsed.blueprint.carouselSlides = (parsed.blueprint.carouselSlides || []).map((slide, idx) => ({
    ...slide,
    id: slide.id || `slide-${idx + 1}`,
    slideNumber: idx + 1,
    uiImageUrl:
      slide.template === 'annotated_ui' || (slide.uiAssetTag && slide.uiAssetTag !== 'none')
        ? resolveImage(slide.uiAssetTag, false)
        : undefined,
  }));

  parsed.blueprint.totalDurationSec = Number(
    parsed.blueprint.reelScenes.reduce((acc, s) => acc + s.durationSec, 0).toFixed(1),
  );
  if (params.voiceSettings) {
    parsed.blueprint.voiceSettings = params.voiceSettings;
  }
  if (params.musicSettings) {
    parsed.blueprint.musicSettings = params.musicSettings;
  }
  if (params.videoSettings) {
    parsed.blueprint.videoSettings = params.videoSettings;
  }

  return parsed;
}

export async function generateStrategySuggestions(params: {
  workspace: WorkspacePromptContext;
  projects: Array<{
    title: string;
    format: string;
    contentPillar: string;
    targetPersona: string;
    status: string;
  }>;
  analytics: Array<{
    projectTitle?: string;
    contentPillar?: string;
    targetPersona?: string;
    platform: string;
    views: number;
    saves: number;
    shares: number;
    linkClicks: number;
  }>;
  vaultTags: string[];
  antiDuplicationContext?: string;
}): Promise<StrategySuggestion[]> {
  const { workspace } = params;
  const pillars = getEffectivePillars(workspace);
  const personas = getEffectivePersonas(workspace);

  const pillarCounts: Record<string, number> = {};
  const personaCounts: Record<string, number> = {};
  for (const p of pillars) pillarCounts[p] = 0;
  for (const p of personas) personaCounts[p] = 0;

  for (const proj of params.projects) {
    if (proj.contentPillar in pillarCounts) pillarCounts[proj.contentPillar] += 1;
    if (proj.targetPersona in personaCounts) personaCounts[proj.targetPersona] += 1;
  }

  const dedupeBlock = params.antiDuplicationContext?.trim()
    ? `\n\n${params.antiDuplicationContext.trim()}\n`
    : '';

  const prompt = `
Analyze the "${workspace.name}" content library and performance log, then recommend exactly 4 distinct, non-repetitive, high-converting content pieces to produce next.

Current Pillar Coverage: ${JSON.stringify(pillarCounts)}
Current Persona Coverage: ${JSON.stringify(personaCounts)}
Recent Content Pieces: ${JSON.stringify(params.projects.slice(0, 12))}
Recent Performance Analytics: ${JSON.stringify(params.analytics.slice(0, 12))}
Available Project Vault Asset Tags: ${params.vaultTags.length > 0 ? params.vaultTags.join(', ') : 'None uploaded yet'}${dedupeBlock}

Rules:
- Prioritize under-served Content Pillars and Target Personas while building on winning formats from analytics.
- NEVER recommend topics, hooks, or angles that duplicate any already-published public post listed in the Anti-Duplication Guard above.
- Mix formats across the 4 suggestions (include at least one "reel", one "carousel", one "single_post" or "omnichannel_pack").
- Every suggestion must include a sharp, non-gimmicky hook tailored to "${workspace.name}", a clear 1-sentence rationale tied to coverage/performance, a complete ready-to-run Studio prompt, and matching recommendedAssetTags (empty array if no vault tags exist yet).
`.trim();

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      systemInstruction: buildWorkspaceSystemPrompt(workspace),
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          required: [
            'id',
            'title',
            'hook',
            'format',
            'contentPillar',
            'targetPersona',
            'rationale',
            'prompt',
            'recommendedAssetTags',
          ],
          properties: {
            id: { type: Type.STRING },
            title: { type: Type.STRING },
            hook: { type: Type.STRING },
            format: {
              type: Type.STRING,
              enum: ['reel', 'carousel', 'single_post', 'omnichannel_pack'],
            },
            contentPillar: { type: Type.STRING, enum: pillars },
            targetPersona: { type: Type.STRING, enum: personas },
            rationale: { type: Type.STRING },
            prompt: { type: Type.STRING },
            recommendedAssetTags: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
          },
        },
      },
    },
  });

  const text = (response.text ?? '[]').trim();
  const list = JSON.parse(text) as StrategySuggestion[];
  return list.slice(0, 4).map((item, idx) => ({
    ...item,
    id: item.id || `suggestion-${idx + 1}`,
  }));
}

export async function remixViralHook(params: {
  workspace: WorkspacePromptContext;
  trendInput: string;
  targetFormat: ProjectFormat;
  targetPersona: TargetPersona;
  availablePoseTags?: string[];
  antiDuplicationContext?: string;
}): Promise<HookRemixResult> {
  const { workspace } = params;
  const pillars = getEffectivePillars(workspace);
  const poseEnum = Array.from(
    new Set([
      ...(params.availablePoseTags || []),
      ...(workspace.narratorAvatarUrl ? ['narrator_avatar'] : []),
      'none',
    ]),
  );

  const dedupeBlock = params.antiDuplicationContext?.trim()
    ? `\n\n${params.antiDuplicationContext.trim()}\n`
    : '';

  const prompt = `
Adapt the following viral reel structure, trend, or hook concept into "${workspace.name}"'s authentic brand voice${
    workspace.narratorName ? ` (hosted by ${workspace.narratorName})` : ''
  }.

Viral Trend / Reference Hook:
"${params.trendInput}"

Target Format: ${params.targetFormat}
Target Persona: ${params.targetPersona}${dedupeBlock}

Return:
- originalStructure: concise 1-sentence breakdown of why the structure works
- brandAngle: how "${workspace.name}" translates it into a compelling, authentic content angle without clichés, empty promises, or duplicating any already-published social post listed above
- hookOptions: 3 distinct opening hooks with openingVisual, characterPose (from ${poseEnum.join(', ')}), and pillar
- readyPrompt: a complete, high-craft studio prompt ready to launch in Social Studio
`.trim();

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      systemInstruction: buildWorkspaceSystemPrompt(workspace),
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        required: ['originalStructure', 'brandAngle', 'hookOptions', 'readyPrompt'],
        properties: {
          originalStructure: { type: Type.STRING },
          brandAngle: { type: Type.STRING },
          hookOptions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              required: ['hook', 'openingVisual', 'characterPose', 'pillar'],
              properties: {
                hook: { type: Type.STRING },
                openingVisual: { type: Type.STRING },
                characterPose: {
                  type: Type.STRING,
                  enum: poseEnum,
                },
                pillar: { type: Type.STRING, enum: pillars },
              },
            },
          },
          readyPrompt: { type: Type.STRING },
        },
      },
    },
  });

  const text = (response.text ?? '{}').trim();
  return JSON.parse(text) as HookRemixResult;
}

export interface PredictionOutput {
  engagementScore: number;
  confidenceLevel: 'High' | 'Medium' | 'Directional';
  estimatedViewsRange: string;
  estimatedSavesRange: string;
  estimatedClicksRange: string;
  historicalBenchmarkSummary: string;
  strengths: string[];
  optimizationTips: Array<{
    category: 'hook' | 'visual_pacing' | 'social_copy' | 'cta' | 'timing';
    impact: 'High' | 'Medium';
    suggestion: string;
    suggestedReplacement?: string;
    targetField?: 'hookLine' | 'instagram' | 'linkedin' | 'x' | 'facebook';
  }>;
}

export async function predictPostPerformance(params: {
  workspace: WorkspacePromptContext;
  title: string;
  format: ProjectFormat;
  contentPillar: ContentPillar;
  targetPersona: TargetPersona;
  platform: 'Instagram' | 'LinkedIn' | 'X' | 'Facebook';
  blueprint: ProductionBlueprint;
  socialCopy: SocialCopy;
  historicalAnalytics: Array<{
    projectTitle?: string;
    contentPillar?: string;
    targetPersona?: string;
    platform: string;
    views: number;
    saves: number;
    shares: number;
    linkClicks: number;
    notes?: string | null;
  }>;
  topPersonaWindows: string[];
}): Promise<PredictionOutput> {
  const { workspace } = params;
  const totalLogs = params.historicalAnalytics.length;
  const avgViews =
    totalLogs > 0
      ? Math.round(params.historicalAnalytics.reduce((s, r) => s + r.views, 0) / totalLogs)
      : 0;
  const avgSaves =
    totalLogs > 0
      ? Math.round(params.historicalAnalytics.reduce((s, r) => s + r.saves, 0) / totalLogs)
      : 0;
  const avgClicks =
    totalLogs > 0
      ? Math.round(params.historicalAnalytics.reduce((s, r) => s + r.linkClicks, 0) / totalLogs)
      : 0;
  const avgSaveRate = avgViews > 0 ? Number(((avgSaves / avgViews) * 100).toFixed(2)) : 0;

  const samePillarLogs = params.historicalAnalytics.filter(
    (a) => a.contentPillar === params.contentPillar,
  );
  const samePersonaLogs = params.historicalAnalytics.filter(
    (a) => a.targetPersona === params.targetPersona,
  );

  const platformKey = params.platform.toLowerCase() as 'instagram' | 'linkedin' | 'x' | 'facebook';
  const copyForPlatform = params.socialCopy[platformKey] || '';

  const prompt = `
Evaluate this "${workspace.name}" content production BEFORE publishing on ${params.platform} and predict its engagement performance against this project's historical analytics.

CANDIDATE CONTENT BLUEPRINT:
- Title: ${params.title}
- Format: ${params.format}
- Content Pillar: ${params.contentPillar}
- Target Persona: ${params.targetPersona}
- Hook Line: ${params.blueprint.hookLine}
- Total Duration: ${params.blueprint.totalDurationSec}s (${params.blueprint.reelScenes.length} scenes)
- Scene Headlines & Pacing: ${JSON.stringify(
    params.blueprint.reelScenes.map((s) => ({
      order: s.order,
      type: s.sceneType,
      durationSec: s.durationSec,
      headline: s.headline,
      hasHighlightBox: Boolean(s.highlightBox),
      overlayPose: s.makPose,
    })),
  )}
- Carousel Slides (${params.blueprint.carouselSlides.length}): ${JSON.stringify(
    params.blueprint.carouselSlides.map((sl) => ({
      slide: sl.slideNumber,
      template: sl.template,
      headline: sl.headline,
    })),
  )}
- Voiceover Script: ${params.blueprint.voiceoverScript}
- Target Platform (${params.platform}) Copy:
"""
${copyForPlatform}
"""
- Hashtags: ${(params.socialCopy.hashtags || []).join(' ')}

PROJECT HISTORICAL ANALYTICS (${totalLogs} logged posts):
- Overall Averages: ${avgViews} views, ${avgSaves} saves (${avgSaveRate}% save rate), ${avgClicks} link clicks
- Same Pillar (${params.contentPillar}) Records: ${JSON.stringify(samePillarLogs.slice(0, 6))}
- Same Persona (${params.targetPersona}) Records: ${JSON.stringify(samePersonaLogs.slice(0, 6))}
- Recent All Records: ${JSON.stringify(params.historicalAnalytics.slice(0, 10))}
- Top Activity Windows for ${params.targetPersona} on ${params.platform}: ${params.topPersonaWindows.join('; ') || 'Weekday mornings & evenings'}

INSTRUCTIONS:
1. Score engagementScore strictly between 35 and 98 (be realistic and critical — do not inflate scores if the hook is weak, copy is generic, or pacing drags).
2. Set confidenceLevel: "High" if >= 6 historical records exist, "Medium" if 2-5 records exist, or "Directional" if <= 1 record exists.
3. Ground estimatedViewsRange, estimatedSavesRange, and estimatedClicksRange cleanly against the historical baseline (or realistic industry benchmarks for "${workspace.industry}" if 0 logs exist yet).
4. Provide 3 concise strengths and 3-4 concrete, high-impact optimizationTips BEFORE publishing.
   - For tips targeting "hook" or "social_copy", include a ready-to-apply "suggestedReplacement" and set "targetField" ("hookLine" or "${platformKey}") so the creator can apply the improvement in 1 click!
   - Strictly respect "${workspace.name}"'s brand voice and guardrails.
`.trim();

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      systemInstruction: buildWorkspaceSystemPrompt(workspace),
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        required: [
          'engagementScore',
          'confidenceLevel',
          'estimatedViewsRange',
          'estimatedSavesRange',
          'estimatedClicksRange',
          'historicalBenchmarkSummary',
          'strengths',
          'optimizationTips',
        ],
        properties: {
          engagementScore: { type: Type.INTEGER },
          confidenceLevel: {
            type: Type.STRING,
            enum: ['High', 'Medium', 'Directional'],
          },
          estimatedViewsRange: { type: Type.STRING },
          estimatedSavesRange: { type: Type.STRING },
          estimatedClicksRange: { type: Type.STRING },
          historicalBenchmarkSummary: { type: Type.STRING },
          strengths: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          optimizationTips: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              required: ['category', 'impact', 'suggestion'],
              properties: {
                category: {
                  type: Type.STRING,
                  enum: ['hook', 'visual_pacing', 'social_copy', 'cta', 'timing'],
                },
                impact: {
                  type: Type.STRING,
                  enum: ['High', 'Medium'],
                },
                suggestion: { type: Type.STRING },
                suggestedReplacement: { type: Type.STRING },
                targetField: {
                  type: Type.STRING,
                  enum: ['hookLine', 'instagram', 'linkedin', 'x', 'facebook'],
                },
              },
            },
          },
        },
      },
    },
  });

  const text = (response.text ?? '{}').trim();
  const parsed = JSON.parse(text) as PredictionOutput;
  return {
    ...parsed,
    engagementScore: Math.min(99, Math.max(10, Math.round(Number(parsed.engagementScore) || 72))),
    strengths: (parsed.strengths || []).slice(0, 4),
    optimizationTips: (parsed.optimizationTips || []).slice(0, 5),
  };
}

export type { BrandWorkspace };
