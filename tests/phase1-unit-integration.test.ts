import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import {
  formatFileSize,
  getFileExtension,
  isRenderableAudioUrl,
  isRenderableImageUrl,
  isRenderableVideoUrl,
  isSafeHttpUrl,
  normalizeSafeHttpUrl,
  parseSafeMarkdownBlocks,
  slugifyTag,
} from '../src/lib/assetUtils.ts';
import {
  buildDefaultActivityWindowsForPersonas,
  WORKSPACE_TEMPLATES,
} from '../src/lib/brandConstants.ts';
import {
  computeOptimalSlots,
  dispatchProjectToPlatformApi,
  formatHourLabel,
  getSocialPlatformStatuses,
} from '../src/services/socialPublisher.ts';
import {
  buildWordTimestampsForScenes,
  buildWorkspaceSystemPrompt,
} from '../src/services/aiDirector.ts';
import { extractBrandIdentityFromWebsite } from '../src/services/brandExtractor.ts';
import {
  BG_MUSIC_CATEGORIES,
  BG_MUSIC_PRESETS,
  VIDEO_ASPECT_RATIOS,
  VIDEO_QUALITY_PRESETS,
  VOICE_EMOTION_TONES,
  VOICE_LANGUAGES,
  VOICE_PRESETS,
  buildVoiceStyleDirective,
  getVideoDimensions,
  pitchCategoryFromSemitones,
  semitonesFromPitchCategory,
} from '../src/lib/studioMediaPresets.ts';
import { SUPPORTED_MUSIC_PRESET_IDS, getMusicPresetDataUrl } from '../src/lib/musicSynth.ts';
import {
  STARTER_DEFAULT_DESCRIPTION,
  WORKSPACE_CARD_HOVER,
  computeWorkflowProgress,
  isStarterUnconfiguredWorkspace,
} from '../src/lib/motionPresets.ts';
import {
  extractAudioWaveform,
  extractWavPeaksFromDataUrl,
  formatTimeMMSS,
} from '../src/lib/audioWaveform.ts';
import {
  computeLiveEta,
  formatDurationCompact,
  formatEtaLabel,
  getCalibratedEstimateMs,
} from '../src/lib/operationTimer.ts';
import type { ContentProject, PersonaActivityLog, ReelScene } from '../src/types/studio.ts';

describe('Unit Tests: assetUtils', () => {
  it('enforces strict HTTPS-only URLs in isSafeHttpUrl and normalizeSafeHttpUrl', () => {
    assert.equal(isSafeHttpUrl('https://socialstudio.app'), true);
    assert.equal(isSafeHttpUrl('https://sub.brand.io/assets/logo.png?v=1'), true);

    assert.equal(isSafeHttpUrl('http://socialstudio.app'), false);
    assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
    assert.equal(isSafeHttpUrl('data:text/html,<script>alert(1)</script>'), false);
    assert.equal(isSafeHttpUrl('file:///etc/passwd'), false);
    assert.equal(isSafeHttpUrl(''), false);
    assert.equal(isSafeHttpUrl('not a url'), false);

    assert.equal(normalizeSafeHttpUrl('  https://brand.co/about  '), 'https://brand.co/about');
    assert.equal(normalizeSafeHttpUrl('http://brand.co'), null);
    assert.equal(normalizeSafeHttpUrl('brand.co'), null);
    assert.equal(normalizeSafeHttpUrl('javascript:void(0)'), null);
  });

  it('validates renderable image, video, and audio URLs safely', () => {
    assert.equal(isRenderableImageUrl('/src/assets/sample.png'), true);
    assert.equal(isRenderableImageUrl('data:image/png;base64,iVBORw0KGgo='), true);
    assert.equal(isRenderableImageUrl('https://cdn.example.com/hero.webp'), true);
    assert.equal(isRenderableImageUrl('http://cdn.example.com/hero.webp'), false);
    assert.equal(isRenderableImageUrl('javascript:alert(1)'), false);

    assert.equal(isRenderableVideoUrl('data:video/mp4;base64,AAAA'), true);
    assert.equal(isRenderableVideoUrl('https://cdn.example.com/reel.mp4', 'video/mp4'), true);
    assert.equal(isRenderableVideoUrl('http://cdn.example.com/reel.mp4', 'video/mp4'), false);

    assert.equal(isRenderableAudioUrl('data:audio/wav;base64,UklGRg=='), true);
    assert.equal(isRenderableAudioUrl('https://cdn.example.com/stem.mp3', 'audio/mpeg'), true);
    assert.equal(isRenderableAudioUrl('http://cdn.example.com/stem.mp3', 'audio/mpeg'), false);
  });

  it('formats file sizes, extensions, and asset tags accurately', () => {
    assert.equal(formatFileSize(0), '');
    assert.equal(formatFileSize(-10), '');
    assert.equal(formatFileSize(512), '512 B');
    assert.equal(formatFileSize(2048), '2.0 KB');
    assert.equal(formatFileSize(3 * 1024 * 1024), '3.00 MB');

    assert.equal(getFileExtension('Brand-Deck.PDF'), 'pdf');
    assert.equal(getFileExtension('archive.tar.gz'), 'gz');
    assert.equal(getFileExtension('README'), '');
    assert.equal(getFileExtension('trailing.'), '');

    assert.equal(slugifyTag('Hero Banner — Q4!'), 'hero_banner_q4');
    assert.equal(slugifyTag('   '), 'custom_asset');
    assert.ok(slugifyTag('a'.repeat(100)).length <= 48);
  });

  it('parses Markdown into safe structured blocks without HTML execution', () => {
    const md = [
      '# Brand Guide',
      '## Voice & Tone',
      '### Guardrails',
      '> Stay clear and direct.',
      '- First item',
      '* Second item',
      '```ts',
      'const x = "<script>alert(1)</script>";',
      '```',
      'Plain paragraph line one',
      'continued on line two.',
    ].join('\n');

    const blocks = parseSafeMarkdownBlocks(md);
    assert.deepEqual(
      blocks.map((b) => b.type),
      ['h1', 'h2', 'h3', 'quote', 'ul', 'code', 'p'],
    );
    assert.equal(blocks[0]?.content, 'Brand Guide');
    assert.equal(blocks[3]?.content, 'Stay clear and direct.');
    assert.deepEqual(blocks[4]?.items, ['First item', 'Second item']);
    assert.ok(blocks[5]?.content.includes('<script>'));
    assert.equal(blocks[6]?.content, 'Plain paragraph line one continued on line two.');
  });
});

describe('Unit Tests: brandConstants', () => {
  it('validates starter workspace templates and generates valid activity windows', () => {
    const ids = new Set<string>();
    for (const tpl of WORKSPACE_TEMPLATES) {
      assert.ok(!ids.has(tpl.id), `Duplicate template id: ${tpl.id}`);
      ids.add(tpl.id);
      assert.match(tpl.primaryColor, /^#[0-9A-F]{6}$/i);
      assert.match(tpl.darkColor, /^#[0-9A-F]{6}$/i);
      assert.ok(tpl.contentPillars.length >= 3);
      assert.ok(tpl.targetPersonas.length >= 2);
    }

    const windows = buildDefaultActivityWindowsForPersonas(['Founders', 'Designers']);
    assert.equal(windows.length, 12);
    for (const w of windows) {
      assert.ok(w.dayOfWeek >= 0 && w.dayOfWeek <= 6);
      assert.ok(w.hourOfDay >= 8 && w.hourOfDay <= 21);
      assert.ok(w.activityScore >= 72 && w.activityScore <= 97);
      assert.ok(w.sampleSize > 0);
    }
  });
});

describe('Unit Tests: socialPublisher scheduling & status', () => {
  it('formats 24-hour values and negative wrap values cleanly', () => {
    assert.equal(formatHourLabel(0), '12:00 AM');
    assert.equal(formatHourLabel(9), '9:00 AM');
    assert.equal(formatHourLabel(12), '12:00 PM');
    assert.equal(formatHourLabel(18), '6:00 PM');
    assert.equal(formatHourLabel(-1), '11:00 PM');
  });

  it('computes optimal slots respecting future buffer, collisions, and fallback', () => {
    const now = new Date('2026-06-01T10:00:00.000Z'); // Monday
    const logs: PersonaActivityLog[] = [
      {
        id: 'log-1',
        workspaceId: 'ws-test-1',
        targetPersona: 'Founders',
        platform: 'LinkedIn',
        dayOfWeek: 2, // Tuesday
        hourOfDay: 10,
        activityScore: 95,
        sampleSize: 240,
        updatedAt: now.toISOString(),
      },
      {
        id: 'log-2',
        workspaceId: 'ws-test-1',
        targetPersona: 'Founders',
        platform: 'LinkedIn',
        dayOfWeek: 4, // Thursday
        hourOfDay: 11,
        activityScore: 91,
        sampleSize: 210,
        updatedAt: now.toISOString(),
      },
    ];

    const slots = computeOptimalSlots({
      targetPersona: 'Founders',
      platform: 'LinkedIn',
      activityLogs: logs,
      existingScheduledDates: [],
      count: 3,
      now,
    });

    assert.equal(slots.length, 3);
    for (const slot of slots) {
      assert.equal(slot.platform, 'LinkedIn');
      assert.ok(new Date(slot.scheduledFor).getTime() > now.getTime() + 45 * 60 * 1000);
    }

    // Colliding with Tuesday 10:00 local should demote that slot behind Thursday 11:00
    const collidingDate = new Date(slots[0].scheduledFor);
    const avoidedSlots = computeOptimalSlots({
      targetPersona: 'Founders',
      platform: 'LinkedIn',
      activityLogs: logs,
      existingScheduledDates: [collidingDate],
      count: 2,
      now,
    });
    assert.notEqual(avoidedSlots[0]?.scheduledFor, collidingDate.toISOString());

    // Fallback when no activity logs exist at all
    const fallbackSlots = computeOptimalSlots({
      targetPersona: 'Unknown Persona',
      platform: 'Instagram',
      activityLogs: [],
      existingScheduledDates: [],
      count: 2,
      now,
    });
    assert.equal(fallbackSlots.length, 2);
    assert.equal(fallbackSlots[0]?.activityScore, 80);
  });

  it('reports status metadata for all 4 social platforms', () => {
    const statuses = getSocialPlatformStatuses();
    assert.deepEqual(
      statuses.map((s) => s.platform),
      ['Instagram', 'LinkedIn', 'X', 'Facebook'],
    );
    for (const st of statuses) {
      assert.equal(typeof st.configured, 'boolean');
      assert.ok(st.requiredEnvVars.length >= 1);
    }
  });
});

describe('Unit Tests: aiDirector helpers', () => {
  it('computes monotonic word timestamps aligned to scene and total durations', () => {
    assert.deepEqual(buildWordTimestampsForScenes([]), []);

    const scenes: ReelScene[] = [
      {
        id: 'scene-1',
        order: 1,
        durationSec: 4,
        sceneType: 'hook',
        headline: 'Stop guessing',
        narration: 'Stop guessing your brand colors',
        captionText: 'Stop guessing',
        uiAssetTag: 'none',
        makPose: 'none',
        makPosition: 'hidden',
        cameraFocus: { scale: 1.1, originX: 50, originY: 50 },
      },
      {
        id: 'scene-2',
        order: 2,
        durationSec: 6,
        sceneType: 'outro',
        headline: 'Try Social Studio',
        narration: '',
        captionText: 'Try Social Studio today',
        uiAssetTag: 'none',
        makPose: 'none',
        makPosition: 'hidden',
        cameraFocus: { scale: 1.0, originX: 50, originY: 50 },
      },
    ];

    const timestamps = buildWordTimestampsForScenes(scenes, 10);
    assert.equal(timestamps.length, 9);
    assert.equal(timestamps[0]?.startSec, 0);
    assert.ok(Math.abs((timestamps[timestamps.length - 1]?.endSec ?? 0) - 10) < 0.05);
    for (let i = 1; i < timestamps.length; i++) {
      assert.ok(timestamps[i].startSec >= timestamps[i - 1].endSec - 0.002);
      assert.ok(timestamps[i].endSec > timestamps[i].startSec);
    }
  });

  it('builds workspace system prompts cleanly with and without a narrator', () => {
    const promptWithNarrator = buildWorkspaceSystemPrompt({
      name: 'Acme Roasters',
      tagline: 'Freshly roasted weekly',
      websiteUrl: 'https://acmeroasters.example',
      industry: 'Specialty Coffee',
      description: 'Direct-trade espresso and pour-over beans.',
      primaryColor: '#EA580C',
      darkColor: '#1C1917',
      narratorName: 'Maya',
      narratorRole: 'Head Roaster',
      brandVoice: 'Warm and craft-focused',
      brandGuardrails: 'Never exaggerate origin claims',
      defaultCta: 'Shop fresh roasts',
      contentPillars: ['Brew Guides', 'Origin Stories'],
      targetPersonas: ['Home Baristas'],
    });
    assert.ok(promptWithNarrator.includes('Acme Roasters'));
    assert.ok(promptWithNarrator.includes('Maya (Head Roaster)'));
    assert.ok(promptWithNarrator.includes('- Brew Guides'));

    const promptNoNarrator = buildWorkspaceSystemPrompt({
      name: 'Plain Brand',
      tagline: '',
      websiteUrl: '',
      industry: 'Custom',
      description: '',
      primaryColor: '#2563EB',
      darkColor: '#0B132B',
      narratorName: '',
      narratorRole: '',
      brandVoice: '',
      brandGuardrails: '',
      defaultCta: '',
      contentPillars: [],
      targetPersonas: [],
    });
    assert.ok(promptNoNarrator.includes('No separate mascot or character host is defined'));
  });
});

describe('Integration Tests: brandExtractor HTTPS & network boundaries', () => {
  it('blocks non-HTTPS URLs, custom ports, embedded credentials, and private/loopback targets', async () => {
    const blockedUrls = [
      '',
      'example.com',
      'http://example.com',
      'ftp://example.com/brand',
      'https://example.com:8443',
      'https://user:pass@example.com',
      'https://localhost/admin',
      'https://sub.localhost',
      'https://127.0.0.1/status',
      'https://169.254.169.254/latest/meta-data',
      'https://10.0.0.1/internal',
      'https://192.168.1.1/router',
      'https://172.16.0.10/private',
      'https://metadata.google.internal/computeMetadata/v1/',
    ];

    for (const url of blockedUrls) {
      await assert.rejects(
        () => extractBrandIdentityFromWebsite(url),
        (err: unknown) => err instanceof Error && err.message.length > 0,
        `Expected blocked URL to throw: ${url}`,
      );
    }
  });
});

describe('Integration Tests: socialPublisher dispatch & ZIP export bundle', () => {
  it('returns requires_credentials safely when platform API tokens are unset', async () => {
    const nowIso = new Date().toISOString();
    const sampleProject: ContentProject = {
      id: 'proj-test-1',
      workspaceId: 'ws-test-1',
      title: 'Launch Teaser',
      format: 'reel',
      contentPillar: 'Product & Value',
      targetPersona: 'Founders',
      userPrompt: 'Create launch teaser',
      blueprintJson: {
        hookLine: 'Launch faster',
        conceptSummary: 'Summary',
        voiceoverScript: 'Script',
        voiceStyle: 'Friendly',
        musicMood: 'Upbeat',
        totalDurationSec: 15,
        brandCheckNotes: 'Clear',
        reelScenes: [],
        carouselSlides: [],
      },
      voiceoverUrl: null,
      wordTimestamps: [],
      renderedMediaUrls: [],
      socialCopy: {
        instagram: 'IG caption',
        linkedin: 'LinkedIn caption',
        x: 'X caption',
        facebook: 'FB caption',
        hashtags: ['#SocialStudio'],
      },
      status: 'draft',
      scheduledFor: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const platforms = ['LinkedIn', 'X', 'Facebook', 'Instagram'] as const;
    for (const platform of platforms) {
      const outcome = await dispatchProjectToPlatformApi(sampleProject, platform);
      assert.equal(outcome.platform, platform);
      assert.equal(outcome.status, 'requires_credentials');
      assert.equal(outcome.externalPostId, null);
      assert.ok(outcome.message.length > 10);
    }
  });

  it('packs and unpacks a complete workspace ZIP export archive losslessly', async () => {
    const zip = new JSZip();
    const configPayload = {
      name: 'Nova Studio',
      primaryColor: '#2563EB',
      contentPillars: ['Product & Value'],
      targetPersonas: ['Founders'],
    };
    zip.file('workspace-config.json', JSON.stringify(configPayload, null, 2));
    zip.folder('assets')?.file('manifest.json', JSON.stringify([{ tag: 'logo_main' }]));
    zip.folder('templates')?.file('sample-project.json', JSON.stringify({ title: 'Welcome Reel' }));

    const buffer = await zip.generateAsync({ type: 'nodebuffer' });
    assert.ok(buffer.byteLength > 100);

    const unpacked = await JSZip.loadAsync(buffer);
    const parsedConfig = JSON.parse(await unpacked.file('workspace-config.json')!.async('string'));
    assert.equal(parsedConfig.name, 'Nova Studio');
    assert.equal(parsedConfig.primaryColor, '#2563EB');
    assert.ok(unpacked.file('assets/manifest.json'));
    assert.ok(unpacked.file('templates/sample-project.json'));
  });
});

describe('Unit Tests: studioMediaPresets & musicSynth', () => {
  it('supports Hindi, Hinglish, English (India), English (US), and English (UK) with both genders and pitch directives', () => {
    const langIds = VOICE_LANGUAGES.map((l) => l.id);
    assert.deepEqual(langIds.sort(), ['en-GB', 'en-IN', 'en-US', 'hi-IN', 'hinglish']);

    for (const lang of VOICE_LANGUAGES) {
      const female = VOICE_PRESETS.some((p) => p.language === lang.id && p.gender === 'female');
      const male = VOICE_PRESETS.some((p) => p.language === lang.id && p.gender === 'male');
      assert.ok(female && male, `Expected both female and male voices for ${lang.id}`);
    }

    const hindiDeep = buildVoiceStyleDirective({
      language: 'hi-IN',
      gender: 'male',
      pitch: 'very_low',
      presetId: 'hi-rohan-m',
      voiceName: 'Charon',
    });
    assert.equal(hindiDeep.voiceName, 'Charon');
    assert.ok(hindiDeep.style.includes('Hindi'));
    assert.ok(hindiDeep.style.includes('Male voice'));
    assert.ok(hindiDeep.style.includes('very deep'));

    const hinglishHigh = buildVoiceStyleDirective({
      language: 'hinglish',
      gender: 'female',
      pitch: 'very_high',
      presetId: 'hinglish-ananya-f',
      voiceName: 'Zephyr',
    });
    assert.equal(hinglishHigh.voiceName, 'Zephyr');
    assert.ok(hinglishHigh.style.includes('Hinglish'));
    assert.ok(hinglishHigh.style.includes('Female voice'));
    assert.ok(hinglishHigh.style.includes('high-register'));
  });

  it('provides 18 distinct multi-genre background music presets across 6 categories and synthesizes unique stereo WAVs', () => {
    const playable = BG_MUSIC_PRESETS.filter((p) => p.id !== 'none');
    assert.equal(playable.length, 18);
    assert.equal(SUPPORTED_MUSIC_PRESET_IDS.length, 18);
    assert.equal(BG_MUSIC_CATEGORIES.length, 6);
    assert.equal(getMusicPresetDataUrl('none'), null);

    // Every preset must belong to a valid category, declare distinct instruments, and render a valid stereo WAV
    const fingerprints: Record<string, number[]> = {};
    for (const preset of playable) {
      assert.ok(preset.instruments && preset.instruments.length > 4, `${preset.id} needs instruments`);
      assert.ok(
        BG_MUSIC_CATEGORIES.includes(preset.category as (typeof BG_MUSIC_CATEGORIES)[number]),
        `${preset.id} has valid category`,
      );
      const url = getMusicPresetDataUrl(preset.id);
      assert.ok(url && url.startsWith('data:audio/wav;base64,'), `${preset.id} must produce WAV data URL`);
      const rawBuf = Buffer.from(url.split(',')[1], 'base64');
      assert.equal(rawBuf.toString('ascii', 0, 4), 'RIFF');
      assert.equal(rawBuf.toString('ascii', 8, 12), 'WAVE');
      assert.ok(rawBuf.length > 100_000, `${preset.id} WAV too short`);

      const peaks = extractWavPeaksFromDataUrl(url, 32);
      assert.ok(peaks && peaks.peaks.length === 32);
      fingerprints[preset.id] = peaks.peaks;
    }

    // Verify contrasting genres produce genuinely different waveform envelopes (not identical templates)
    const pairs: Array<[string, string]> = [
      ['emotional-piano', 'high-hype-gym'],
      ['desi-fusion', 'quirky-comedy'],
      ['mystery-suspense', 'upbeat-pop'],
      ['acoustic-morning', 'cyber-synthwave'],
      ['jazz-cafe', 'cinematic-rise'],
    ];
    for (const [a, b] of pairs) {
      const pa = fingerprints[a];
      const pb = fingerprints[b];
      let meanAbsDiff = 0;
      for (let i = 0; i < pa.length; i += 1) {
        meanAbsDiff += Math.abs(pa[i] - pb[i]);
      }
      meanAbsDiff /= pa.length;
      assert.ok(
        meanAbsDiff > 0.04,
        `Expected ${a} and ${b} to have distinct waveform profiles (meanAbsDiff=${meanAbsDiff.toFixed(4)})`,
      );
    }
  });

  it('computes accurate adaptive live ETA snapshots for exact, determinate, and indeterminate operations', () => {
    // 1. Direct exact remaining time (e.g. real-time video encoding clock)
    const exact = computeLiveEta({
      elapsedMs: 4200,
      estimatedTotalMs: 12000,
      progressRatio: 0.42,
      exactRemainingMs: 5800,
    });
    assert.equal(exact.remainingMs, 5800);
    assert.equal(exact.progressPercent, 42);
    assert.equal(exact.isOvertime, false);

    // 2. Determinate progress converges smoothly from velocity
    const det = computeLiveEta({
      elapsedMs: 2000,
      estimatedTotalMs: 8000,
      progressRatio: 0.5,
    });
    assert.equal(det.progressPercent, 50);
    assert.ok(det.remainingMs >= 1800 && det.remainingMs <= 2600, `Unexpected det remainingMs: ${det.remainingMs}`);

    // 3. Indeterminate overtime never freezes at 0s
    const over = computeLiveEta({
      elapsedMs: 12000,
      estimatedTotalMs: 7000,
      progressRatio: null,
    });
    assert.equal(over.isOvertime, true);
    assert.ok(over.remainingMs >= 1000);
    assert.ok(over.progressPercent >= 92 && over.progressPercent <= 97);

    assert.equal(formatDurationCompact(4250), '4.3s');
    assert.equal(formatDurationCompact(65000), '1m 05s');
    assert.equal(formatEtaLabel(3400), '~4s left');
    assert.equal(formatEtaLabel(200), 'Finishing...');
    assert.ok(getCalibratedEstimateMs('render_reel') > 1000);
  });

  it('computes exact even dimensions and escalating bitrates for all 5 aspect ratios x 5 quality tiers', () => {
    assert.equal(VIDEO_ASPECT_RATIOS.length, 5);
    assert.equal(VIDEO_QUALITY_PRESETS.length, 5);

    assert.deepEqual(getVideoDimensions('9:16', '1080p'), {
      width: 1080,
      height: 1920,
      bitrateBps: 8_500_000,
    });
    assert.deepEqual(getVideoDimensions('16:9', '1080p'), {
      width: 1920,
      height: 1080,
      bitrateBps: 8_500_000,
    });
    assert.deepEqual(getVideoDimensions('16:9', '2160p'), {
      width: 3840,
      height: 2160,
      bitrateBps: 22_000_000,
    });
    assert.deepEqual(getVideoDimensions('1:1', '720p'), {
      width: 720,
      height: 720,
      bitrateBps: 5_000_000,
    });

    for (const ratio of VIDEO_ASPECT_RATIOS) {
      let prevBitrate = 0;
      for (const q of VIDEO_QUALITY_PRESETS) {
        const dims = getVideoDimensions(ratio.id, q.id);
        assert.equal(dims.width % 2, 0, `${ratio.id} ${q.id} width must be even`);
        assert.equal(dims.height % 2, 0, `${ratio.id} ${q.id} height must be even`);
        assert.ok(dims.bitrateBps > prevBitrate, 'Bitrate must scale with quality');
        prevBitrate = dims.bitrateBps;
      }
    }
  });

  it('maps fine-grained pitch semitones, speaking speed, and emotional tone sliders into TTS directives', () => {
    assert.equal(VOICE_EMOTION_TONES.length, 8);
    assert.equal(pitchCategoryFromSemitones(-4), 'very_low');
    assert.equal(pitchCategoryFromSemitones(-1.5), 'low');
    assert.equal(pitchCategoryFromSemitones(0), 'normal');
    assert.equal(pitchCategoryFromSemitones(2), 'high');
    assert.equal(pitchCategoryFromSemitones(4.5), 'very_high');
    assert.equal(semitonesFromPitchCategory('very_low'), -4);
    assert.equal(semitonesFromPitchCategory('very_high'), 4);

    const fineTuned = buildVoiceStyleDirective({
      language: 'en-IN',
      gender: 'female',
      presetId: 'in-meera-f',
      voiceName: 'Zephyr',
      pitchSemitones: -3.5,
      speakingRate: 1.25,
      emotionTone: 'dramatic',
      emotionIntensity: 90,
      warmth: 25,
      energy: 85,
    });
    assert.equal(fineTuned.voiceName, 'Zephyr');
    assert.ok(fineTuned.style.includes('-3.5 semitones'));
    assert.ok(fineTuned.style.includes('1.25x'));
    assert.ok(fineTuned.style.includes('vivid, highly expressive'));
    assert.ok(fineTuned.style.includes('cinematic, suspenseful'));
    assert.ok(fineTuned.style.includes('crisp, cool, objective studio tone'));
    assert.ok(fineTuned.style.includes('high-energy dynamic emphasis'));

    // Extreme values are safely clamped to supported ranges
    const clamped = buildVoiceStyleDirective({
      pitchSemitones: 24,
      speakingRate: 0.2,
      emotionTone: 'empathetic',
      emotionIntensity: 150,
      warmth: 95,
      energy: 10,
    });
    assert.ok(clamped.style.includes('+6 semitones'));
    assert.ok(clamped.style.includes('0.70x'));
    assert.ok(clamped.style.includes('very warm and inviting'));
    assert.ok(clamped.style.includes('calm, low-key relaxed energy'));
  });
});

describe('Unit Tests: audioWaveform peak extraction & formatting', () => {
  it('extracts normalized waveform peaks and duration from generated WAV stems', async () => {
    const stemUrl = getMusicPresetDataUrl('product-pulse');
    assert.ok(stemUrl, 'Expected product-pulse WAV stem');

    const syncWaveform = extractWavPeaksFromDataUrl(stemUrl, 72);
    assert.ok(syncWaveform, 'Expected fast-path WAV waveform extraction to succeed');
    assert.equal(syncWaveform.peaks.length, 72);
    assert.ok(syncWaveform.durationSec > 1, `Expected positive duration, got ${syncWaveform.durationSec}`);
    assert.ok(syncWaveform.sampleRate >= 8000);

    let minPeak = Infinity;
    let maxPeak = -Infinity;
    for (const p of syncWaveform.peaks) {
      assert.ok(p >= 0.08 && p <= 1, `Peak out of bounds: ${p}`);
      if (p < minPeak) minPeak = p;
      if (p > maxPeak) maxPeak = p;
    }
    assert.ok(maxPeak > minPeak, 'Expected dynamic amplitude variation across waveform bars');

    const asyncWaveform = await extractAudioWaveform(stemUrl, 72);
    assert.deepEqual(asyncWaveform, syncWaveform);

    assert.equal(extractWavPeaksFromDataUrl('not-a-wav-url'), null);
    assert.equal(extractWavPeaksFromDataUrl('data:audio/mpeg;base64,AAAA'), null);
  });

  it('formats audio timestamps cleanly in M:SS format', () => {
    assert.equal(formatTimeMMSS(0), '0:00');
    assert.equal(formatTimeMMSS(-5), '0:00');
    assert.equal(formatTimeMMSS(Number.NaN), '0:00');
    assert.equal(formatTimeMMSS(7.9), '0:07');
    assert.equal(formatTimeMMSS(65.2), '1:05');
    assert.equal(formatTimeMMSS(125), '2:05');
  });
});

describe('Unit Tests: Onboarding & Guided Workflow Progress + Motion Presets', () => {
  it('detects untouched starter workspaces and computes live 5-step workflow completion accurately', () => {
    const nowIso = new Date().toISOString();
    const starterWs = {
      id: 'ws-starter',
      name: 'My First Project',
      tagline: 'Clear, engaging stories for your audience',
      websiteUrl: '',
      industry: 'Custom',
      description: STARTER_DEFAULT_DESCRIPTION,
      primaryColor: '#2563EB',
      darkColor: '#0B132B',
      logoUrl: null,
      narratorName: '',
      narratorRole: '',
      narratorAvatarUrl: null,
      brandVoice: 'Clear',
      brandGuardrails: 'Authentic',
      defaultCta: 'Learn more',
      contentPillars: ['Product & Value'],
      targetPersonas: ['Founders'],
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    assert.equal(isStarterUnconfiguredWorkspace(starterWs), true);
    assert.ok(WORKSPACE_CARD_HOVER.y < 0, 'Workspace card hover must lift upward');
    assert.ok(WORKSPACE_CARD_HOVER.scale > 1, 'Workspace card hover must apply subtle scale elevation');

    const emptyProgress = computeWorkflowProgress(starterWs, [], [], [], []);
    assert.equal(emptyProgress.completedCount, 0);
    assert.equal(emptyProgress.totalCount, 5);
    assert.equal(emptyProgress.nextRecommendedStepId, 'brand');
    assert.equal(emptyProgress.steps.filter((s) => s.optional).length, 4);

    const configuredWs = {
      ...starterWs,
      name: 'Lumina Coffee',
      industry: 'Specialty Coffee',
      websiteUrl: 'https://luminacoffee.example',
    };
    assert.equal(isStarterUnconfiguredWorkspace(configuredWs), false);

    const partialProgress = computeWorkflowProgress(
      configuredWs,
      [],
      [
        {
          id: 'asset-synth',
          workspaceId: configuredWs.id,
          name: 'Synth',
          assetType: 'audio_track',
          tag: 'audio_synth',
          fileUrl: 'synth://product-pulse',
          metadata: {},
          createdAt: nowIso,
        },
        {
          id: 'asset-real',
          workspaceId: configuredWs.id,
          name: 'Product Hero',
          assetType: 'ui_screenshot',
          tag: 'product_hero',
          fileUrl: 'https://cdn.luminacoffee.example/hero.png',
          metadata: {},
          createdAt: nowIso,
        },
      ],
      [],
      [],
    );
    assert.equal(partialProgress.completedCount, 2);
    assert.equal(partialProgress.userVaultAssetsCount, 1);
    assert.equal(partialProgress.nextRecommendedStepId, 'socials');
  });
});



