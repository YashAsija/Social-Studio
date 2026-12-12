import JSZip from 'jszip';
import QRCode from 'qrcode';
import type {
  CarouselSlideData,
  ContentProject,
  ProductionBlueprint,
  VideoAspectRatio,
  VideoQuality,
  WordTimestamp,
  WorkspaceExportBundle,
  WorkspaceVisualContext,
} from '../types/studio.ts';
import { getVideoDimensions } from './studioMediaPresets.ts';

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function resolveHostPoseUrl(
  poseKey: string | undefined,
  brandContext: WorkspaceVisualContext,
): string | null {
  if (!poseKey || poseKey === 'none') return null;
  if (poseKey === 'narrator_avatar') return brandContext.narratorAvatarUrl || null;
  return brandContext.characterPoseMap?.[poseKey] || brandContext.narratorAvatarUrl || null;
}

export async function renderSlideToPngBlob(
  slide: CarouselSlideData,
  totalSlides: number,
  aspect: '4:5' | '1:1' = '4:5',
  brandContext: WorkspaceVisualContext,
  preloadedImages?: Map<string, HTMLImageElement | null>,
): Promise<Blob> {
  const width = 1080;
  const height = aspect === '1:1' ? 1080 : 1350;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  const getCachedImage = async (src: string): Promise<HTMLImageElement | null> => {
    if (preloadedImages?.has(src)) return preloadedImages.get(src) ?? null;
    const loaded = await loadImage(src);
    preloadedImages?.set(src, loaded);
    return loaded;
  };

  const primaryColor = brandContext.primaryColor || '#2563EB';
  const darkColor = brandContext.darkColor || '#0B132B';
  const brandName = brandContext.name || 'Brand';
  const initials = brandName.slice(0, 2).toUpperCase();

  const isDark = slide.template === 'hook_cover' || slide.template === 'cta_card';
  ctx.fillStyle = isDark ? darkColor : '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  const pad = 76;

  // Top Brand Mark (Logo or Monogram)
  if (brandContext.logoUrl) {
    const logoImg = await getCachedImage(brandContext.logoUrl);
    if (logoImg) {
      drawRoundedRect(ctx, pad, 64, 52, 52, 13);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.save();
      drawRoundedRect(ctx, pad + 4, 68, 44, 44, 10);
      ctx.clip();
      ctx.drawImage(logoImg, pad + 4, 68, 44, 44);
      ctx.restore();
    }
  } else {
    drawRoundedRect(ctx, pad, 64, 52, 52, 13);
    ctx.fillStyle = primaryColor;
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 22px "Space Grotesk", sans-serif';
    const tw = ctx.measureText(initials).width;
    ctx.fillText(initials, pad + (52 - tw) / 2, 98);
  }

  ctx.fillStyle = isDark ? '#FFFFFF' : darkColor;
  ctx.font = '700 32px "Space Grotesk", sans-serif';
  ctx.fillText(brandName, pad + 68, 100);

  ctx.fillStyle = isDark ? '#94A3B8' : '#64748B';
  ctx.font = '500 24px "JetBrains Mono", monospace';
  const counterText = `${String(slide.slideNumber).padStart(2, '0')} / ${String(totalSlides).padStart(2, '0')}`;
  ctx.fillText(counterText, width - pad - ctx.measureText(counterText).width, 98);

  // Eyebrow
  let y = 195;
  ctx.fillStyle = isDark ? '#93C5FD' : primaryColor;
  ctx.font = '600 24px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(slide.eyebrow || brandName, pad, y);
  y += 58;

  // Headline
  ctx.fillStyle = isDark ? '#FFFFFF' : darkColor;
  ctx.font = isDark
    ? '700 62px "Space Grotesk", sans-serif'
    : '700 50px "Space Grotesk", sans-serif';
  const headlineLines = wrapText(ctx, slide.headline, width - pad * 2);
  const lineH = isDark ? 72 : 60;
  for (const line of headlineLines.slice(0, 4)) {
    ctx.fillText(line, pad, y);
    y += lineH;
  }

  // Body
  if (slide.body) {
    y += 12;
    ctx.fillStyle = isDark ? '#CBD5E1' : '#475569';
    ctx.font = '400 28px "Plus Jakarta Sans", sans-serif';
    const bodyLines = wrapText(ctx, slide.body, width - pad * 2);
    for (const line of bodyLines.slice(0, 4)) {
      ctx.fillText(line, pad, y);
      y += 42;
    }
  }

  // Annotated Visual Frame
  if (slide.uiImageUrl) {
    y += 28;
    const boxW = width - pad * 2;
    const boxH = Math.min(480, height - y - 240);
    if (boxH > 180) {
      drawRoundedRect(ctx, pad, y, boxW, boxH, 20);
      ctx.fillStyle = '#F8FAFC';
      ctx.fill();
      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = 2;
      ctx.stroke();

      const uiImg = await getCachedImage(slide.uiImageUrl);
      if (uiImg) {
        ctx.save();
        drawRoundedRect(ctx, pad + 2, y + 2, boxW - 4, boxH - 4, 18);
        ctx.clip();
        const scale = Math.min((boxW - 20) / uiImg.width, (boxH - 20) / uiImg.height);
        const dw = uiImg.width * scale;
        const dh = uiImg.height * scale;
        ctx.drawImage(uiImg, pad + (boxW - dw) / 2, y + (boxH - dh) / 2, dw, dh);
        ctx.restore();
      }

      if (slide.highlightBox) {
        const hx = pad + (slide.highlightBox.x / 100) * boxW;
        const hy = y + (slide.highlightBox.y / 100) * boxH;
        const hw = (slide.highlightBox.width / 100) * boxW;
        const hh = (slide.highlightBox.height / 100) * boxH;
        drawRoundedRect(ctx, hx, hy, hw, hh, 12);
        ctx.fillStyle = `${primaryColor}1F`;
        ctx.fill();
        ctx.strokeStyle = primaryColor;
        ctx.lineWidth = 5;
        ctx.stroke();
        if (slide.highlightBox.label) {
          ctx.font = '700 22px "Space Grotesk", sans-serif';
          const tw = ctx.measureText(slide.highlightBox.label).width + 24;
          drawRoundedRect(ctx, hx, hy - 40, tw, 34, 8);
          ctx.fillStyle = primaryColor;
          ctx.fill();
          ctx.fillStyle = '#FFFFFF';
          ctx.fillText(slide.highlightBox.label, hx + 12, hy - 16);
        }
      }
      y += boxH + 24;
    }
  }

  // Bullet Points
  if (slide.bulletPoints && slide.bulletPoints.length > 0) {
    y += 28;
    for (let i = 0; i < Math.min(4, slide.bulletPoints.length); i++) {
      ctx.fillStyle = isDark ? '#93C5FD' : primaryColor;
      ctx.font = '600 26px "JetBrains Mono", monospace';
      ctx.fillText(`0${i + 1}`, pad, y);

      ctx.fillStyle = isDark ? '#E2E8F0' : '#1E293B';
      ctx.font = '500 28px "Plus Jakarta Sans", sans-serif';
      const bLines = wrapText(ctx, slide.bulletPoints[i], width - pad * 2 - 64);
      for (const bl of bLines.slice(0, 2)) {
        ctx.fillText(bl, pad + 56, y);
        y += 40;
      }
      y += 18;
    }
  }

  // CTA Button
  if (slide.template === 'cta_card') {
    const ctaText = slide.ctaText || brandContext.defaultCta || `Visit ${brandName}`;
    ctx.font = '700 30px "Space Grotesk", sans-serif';
    const ctaW = Math.min(width - pad * 2, ctx.measureText(ctaText).width + 72);
    const btnY = Math.min(y + 32, height - 310);
    drawRoundedRect(ctx, pad, btnY, ctaW, 74, 14);
    ctx.fillStyle = primaryColor;
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(ctaText, pad + 36, btnY + 47);
  }

  // Footer Hairline
  ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.14)' : '#E2E8F0';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(pad, height - 196);
  ctx.lineTo(width - pad, height - 196);
  ctx.stroke();

  const footerText =
    slide.template === 'cta_card'
      ? [brandContext.tagline, brandContext.websiteUrl].filter(Boolean).join(' · ') || brandName
      : brandContext.websiteUrl || brandContext.tagline || brandName;

  ctx.fillStyle = isDark ? '#94A3B8' : '#64748B';
  ctx.font = '500 24px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(footerText, pad, height - 102);

  // Optional Host / Character Pose Thumbnail
  const hostUrl = resolveHostPoseUrl(slide.makPose, brandContext);
  if (hostUrl) {
    const hostImg = await getCachedImage(hostUrl);
    if (hostImg) {
      const box = 148;
      const mx = width - pad - box;
      const my = height - 176;
      drawRoundedRect(ctx, mx, my, box, box, 26);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.strokeStyle = isDark ? primaryColor : '#CBD5E1';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.save();
      drawRoundedRect(ctx, mx + 6, my + 6, box - 12, box - 12, 20);
      ctx.clip();
      ctx.drawImage(hostImg, mx + 8, my + 8, box - 16, box - 16);
      ctx.restore();
    }
  }

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('PNG export failed'))),
      'image/png',
    );
  });
}

export interface ExportProgressDetail {
  percent: number;
  stage: string;
  elapsedSec?: number;
  totalSec?: number;
  remainingSec?: number;
}

export async function exportProjectZipPack(
  project: ContentProject,
  brandContext: WorkspaceVisualContext,
  onProgress?: (progressRatio: number, stage: string) => void,
): Promise<{ filename: string; slideCount: number }> {
  const zip = new JSZip();
  const slides = project.blueprintJson.carouselSlides || [];
  const aspect: '4:5' | '1:1' = project.format === 'single_post' ? '1:1' : '4:5';

  // Preload shared brand & slide images once in parallel
  onProgress?.(0.08, `Preloading visuals for ${slides.length} slide(s)...`);
  const imageCache = new Map<string, HTMLImageElement | null>();
  const uniqueUrls = new Set<string>();
  if (brandContext.logoUrl) uniqueUrls.add(brandContext.logoUrl);
  for (const s of slides) {
    if (s.uiImageUrl) uniqueUrls.add(s.uiImageUrl);
    const host = resolveHostPoseUrl(s.makPose, brandContext);
    if (host) uniqueUrls.add(host);
  }
  await Promise.all(
    Array.from(uniqueUrls).map(async (u) => {
      imageCache.set(u, await loadImage(u));
    }),
  );

  // Render all slides in parallel for maximum speed
  let renderedCount = 0;
  const totalSlides = Math.max(1, slides.length);
  onProgress?.(0.18, `Rendering ${slides.length} high-res slide PNG(s)...`);
  const renderedSlides = await Promise.all(
    slides.map(async (slide, idx) => {
      const blob = await renderSlideToPngBlob(slide, slides.length, aspect, brandContext, imageCache);
      renderedCount += 1;
      onProgress?.(
        0.18 + (renderedCount / totalSlides) * 0.54,
        `Rendered slide ${renderedCount} of ${slides.length}...`,
      );
      return { idx, blob };
    }),
  );

  for (const { idx, blob } of renderedSlides) {
    // PNGs are already compressed; STORE avoids redundant CPU overhead
    zip.file(`slides/slide-${String(idx + 1).padStart(2, '0')}.png`, blob, {
      compression: 'STORE',
    });
  }

  const copyText = [
    `BRAND PROJECT: ${brandContext.name}`,
    `CONTENT TITLE: ${project.title}`,
    `PILLAR: ${project.contentPillar} | PERSONA: ${project.targetPersona}`,
    '',
    '=== INSTAGRAM ===',
    project.socialCopy.instagram,
    '',
    '=== LINKEDIN ===',
    project.socialCopy.linkedin,
    '',
    '=== X (TWITTER) ===',
    project.socialCopy.x,
    '',
    '=== FACEBOOK ===',
    project.socialCopy.facebook,
    '',
    '=== HASHTAGS ===',
    project.socialCopy.hashtags.join(' '),
    '',
    '=== VOICEOVER SCRIPT ===',
    project.blueprintJson.voiceoverScript,
  ].join('\n');

  zip.file('social-copy.txt', copyText);
  zip.file('blueprint.json', JSON.stringify(project.blueprintJson, null, 2));

  if (project.voiceoverUrl && project.voiceoverUrl.startsWith('data:audio/wav;base64,')) {
    const b64 = project.voiceoverUrl.split(',')[1];
    if (b64) {
      zip.file('voiceover.wav', b64, { base64: true, compression: 'DEFLATE', compressionOptions: { level: 3 } });
    }
  }

  onProgress?.(0.76, 'Packaging ZIP bundle...');
  const zipBlob = await zip.generateAsync(
    {
      type: 'blob',
      compression: 'DEFLATE',
      compressionOptions: { level: 3 },
    },
    (meta) => {
      onProgress?.(0.76 + (meta.percent / 100) * 0.22, `Compressing ZIP (${Math.round(meta.percent)}%)...`);
    },
  );
  const slug = project.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
  const filename = `social-studio-${slug || 'pack'}.zip`;
  onProgress?.(0.99, `Downloading ${filename}...`);
  triggerDownload(zipBlob, filename);
  onProgress?.(1, 'Download started');
  return { filename, slideCount: slides.length };
}

export interface ExportVideoOptions {
  aspectRatio?: VideoAspectRatio;
  quality?: VideoQuality;
  fps?: 30 | 60;
  bgMusicUrl?: string | null;
  bgMusicVolume?: number;
  voicePlaybackRate?: number;
}

export async function exportReelVideoFile(
  blueprint: ProductionBlueprint,
  brandContext: WorkspaceVisualContext,
  voiceoverUrl: string | null,
  wordTimestamps: WordTimestamp[],
  projectTitle: string,
  onProgress?: (pct: number, detail?: ExportProgressDetail) => void,
  options?: ExportVideoOptions,
): Promise<{ filename: string; durationSec: number }> {
  const aspectRatio: VideoAspectRatio =
    options?.aspectRatio ?? blueprint.videoSettings?.aspectRatio ?? '9:16';
  const quality: VideoQuality =
    options?.quality ?? blueprint.videoSettings?.quality ?? '1080p';
  const fps: 30 | 60 = options?.fps ?? blueprint.videoSettings?.fps ?? 30;
  const bgMusicUrl = options?.bgMusicUrl ?? null;
  const bgMusicVolume = Math.min(
    1,
    Math.max(0, options?.bgMusicVolume ?? blueprint.musicSettings?.volume ?? 0.22),
  );
  const voicePlaybackRate = Math.min(
    1.4,
    Math.max(0.7, Number(options?.voicePlaybackRate) || 1),
  );

  const { width, height, bitrateBps } = getVideoDimensions(aspectRatio, quality);
  const isLandscape = width > height;
  const isCompactVertical = !isLandscape && height / Math.max(1, width) < 1.5;
  const scale = Math.min(width, height) / 720;
  const px = (n: number) => Math.round(n * scale);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  const primaryColor = brandContext.primaryColor || '#2563EB';
  const darkColor = brandContext.darkColor || '#0B132B';
  const brandName = brandContext.name || 'Brand';
  const initials = brandName.slice(0, 2).toUpperCase();

  const scenes = blueprint.reelScenes || [];
  if (scenes.length === 0) throw new Error('No scenes available to export.');

  const totalSec = scenes.reduce((acc, s) => acc + (s.durationSec || 3.5), 0);
  onProgress?.(2, {
    percent: 2,
    stage: `Preloading visuals & decoding audio stems (${aspectRatio} ${quality})...`,
    elapsedSec: 0,
    totalSec,
    remainingSec: totalSec + 0.8,
  });

  // Pre-group word timestamps by sceneId once outside the render loop for smooth 60fps
  const wordsBySceneId = new Map<string, WordTimestamp[]>();
  for (const w of wordTimestamps) {
    const arr = wordsBySceneId.get(w.sceneId);
    if (arr) arr.push(w);
    else wordsBySceneId.set(w.sceneId, [w]);
  }

  // Preload all scene visuals, brand logo, and optional host poses
  const imageCache = new Map<string, HTMLImageElement | null>();
  const urls = new Set<string>();
  if (brandContext.logoUrl) urls.add(brandContext.logoUrl);
  for (const s of scenes) {
    if (s.uiImageUrl) urls.add(s.uiImageUrl);
    const poseUrl = resolveHostPoseUrl(s.makPose, brandContext);
    if (poseUrl) urls.add(poseUrl);
  }

  const canvasStream = canvas.captureStream(fps);
  const activeAudioSources: AudioBufferSourceNode[] = [];

  const hasVoice = Boolean(voiceoverUrl && voiceoverUrl.startsWith('data:audio/'));
  const hasMusic = Boolean(bgMusicUrl && bgMusicUrl.startsWith('data:audio/') && bgMusicVolume > 0);

  // Run image preloading and audio track decoding concurrently for faster export startup
  const imagePreloadPromise = Promise.all(
    Array.from(urls).map(async (u) => {
      imageCache.set(u, await loadImage(u));
    }),
  );

  const audioDecodePromise: Promise<AudioContext | null> = (async () => {
    if (!hasVoice && !hasMusic) return null;
    let localAudioCtx: AudioContext | null = null;
    try {
      localAudioCtx = new AudioContext();
      const dest = localAudioCtx.createMediaStreamDestination();

      const loadTrack = async (
        url: string,
        gainVal: number,
        loop: boolean,
        playbackRate = 1,
      ) => {
        if (!localAudioCtx) return;
        const resp = await fetch(url);
        const arrBuf = await resp.arrayBuffer();
        const decoded = await localAudioCtx.decodeAudioData(arrBuf);
        const src = localAudioCtx.createBufferSource();
        src.buffer = decoded;
        src.loop = loop;
        src.playbackRate.value = playbackRate;
        const gainNode = localAudioCtx.createGain();
        gainNode.gain.value = gainVal;
        src.connect(gainNode);
        gainNode.connect(dest);
        activeAudioSources.push(src);
      };

      const tasks: Promise<void>[] = [];
      if (hasVoice && voiceoverUrl) {
        tasks.push(loadTrack(voiceoverUrl, 1.0, false, voicePlaybackRate).catch(() => undefined));
      }
      if (hasMusic && bgMusicUrl) {
        tasks.push(loadTrack(bgMusicUrl, bgMusicVolume, true, 1).catch(() => undefined));
      }
      await Promise.all(tasks);

      if (activeAudioSources.length > 0) {
        dest.stream.getAudioTracks().forEach((track) => canvasStream.addTrack(track));
      }
      return localAudioCtx;
    } catch {
      // Continue silently with video track if audio decode fails
      return localAudioCtx;
    }
  })();

  const [, audioCtx] = await Promise.all([imagePreloadPromise, audioDecodePromise]);

  const preferredMime = MediaRecorder.isTypeSupported('video/mp4;codecs=avc1')
    ? 'video/mp4;codecs=avc1'
    : MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
      ? 'video/webm;codecs=vp9,opus'
      : 'video/webm';

  const recorder = new MediaRecorder(canvasStream, {
    mimeType: preferredMime,
    videoBitsPerSecond: bitrateBps,
  });

  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  const recordingFinished = new Promise<Blob>((resolve) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: preferredMime }));
  });

  recorder.start(250);
  if (activeAudioSources.length > 0 && audioCtx) {
    await audioCtx.resume();
    activeAudioSources.forEach((src) => src.start());
  }

  const startTime = performance.now();
  let lastProgressReportAt = 0;

  await new Promise<void>((resolve) => {
    const drawTick = () => {
      const nowMs = performance.now();
      const elapsedSec = (nowMs - startTime) / 1000;
      if (elapsedSec >= totalSec) {
        onProgress?.(98, {
          percent: 98,
          stage: 'Finalizing encoded video stream...',
          elapsedSec: totalSec,
          totalSec,
          remainingSec: 0.3,
        });
        resolve();
        return;
      }

      let acc = 0;
      let activeScene = scenes[scenes.length - 1];
      let activeSceneIndex = scenes.length;
      let sceneLocalSec = 0;
      for (let sIdx = 0; sIdx < scenes.length; sIdx += 1) {
        const s = scenes[sIdx];
        const dur = s.durationSec || 3.5;
        if (elapsedSec < acc + dur) {
          activeScene = s;
          activeSceneIndex = sIdx + 1;
          sceneLocalSec = elapsedSec - acc;
          break;
        }
        acc += dur;
      }

      if (nowMs - lastProgressReportAt >= 120) {
        lastProgressReportAt = nowMs;
        const pct = Math.min(97, Math.max(4, Math.round(4 + (elapsedSec / totalSec) * 93)));
        onProgress?.(pct, {
          percent: pct,
          stage: `Rendering Scene ${activeSceneIndex}/${scenes.length} · ${elapsedSec.toFixed(1)}s / ${totalSec.toFixed(1)}s (${quality} ${fps}fps)`,
          elapsedSec,
          totalSec,
          remainingSec: Math.max(0.2, totalSec - elapsedSec + 0.25),
        });
      }

      const progress = Math.min(1, sceneLocalSec / Math.max(0.5, activeScene.durationSec || 3.5));
      const isDark = activeScene.sceneType === 'hook' || activeScene.sceneType === 'outro';
      const pad = isCompactVertical ? px(32) : px(40);

      ctx.fillStyle = isDark ? darkColor : '#F8FAFC';
      ctx.fillRect(0, 0, width, height);

      // Brand Header
      const logoImg = brandContext.logoUrl ? imageCache.get(brandContext.logoUrl) : null;
      const logoSize = px(34);
      if (logoImg) {
        drawRoundedRect(ctx, pad, pad, logoSize, logoSize, px(8));
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
        ctx.save();
        drawRoundedRect(ctx, pad + px(3), pad + px(3), logoSize - px(6), logoSize - px(6), px(5));
        ctx.clip();
        ctx.drawImage(logoImg, pad + px(3), pad + px(3), logoSize - px(6), logoSize - px(6));
        ctx.restore();
      } else {
        drawRoundedRect(ctx, pad, pad, logoSize, logoSize, px(8));
        ctx.fillStyle = primaryColor;
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `700 ${px(15)}px "Space Grotesk", sans-serif`;
        const iw = ctx.measureText(initials).width;
        ctx.fillText(initials, pad + (logoSize - iw) / 2, pad + px(22));
      }

      ctx.fillStyle = isDark ? '#FFFFFF' : darkColor;
      ctx.font = `700 ${px(23)}px "Space Grotesk", sans-serif`;
      ctx.fillText(brandName, pad + logoSize + px(12), pad + px(24));

      // Compute caption text for active frame (using pre-indexed map for zero per-frame allocation)
      const sceneWords = wordsBySceneId.get(activeScene.id) ?? [];
      const activeIdx =
        sceneWords.length > 0
          ? sceneWords.findIndex((w) => elapsedSec >= w.startSec && elapsedSec <= w.endSec + 0.15)
          : -1;
      const captionWindow = isLandscape ? 6 : 5;
      const captionStr =
        sceneWords.length > 0
          ? sceneWords
              .slice(
                Math.max(0, Math.floor(Math.max(0, activeIdx) / captionWindow) * captionWindow),
                Math.max(0, Math.floor(Math.max(0, activeIdx) / captionWindow) * captionWindow) +
                  captionWindow,
              )
              .map((w) => w.word)
              .join(' ')
          : activeScene.captionText;

      if (activeScene.sceneType === 'outro') {
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `700 ${px(44)}px "Space Grotesk", sans-serif`;
        const maxTagW = isLandscape ? width * 0.72 : width - pad * 2;
        const tagLines = wrapText(ctx, brandContext.tagline || activeScene.headline || brandName, maxTagW);
        let ty = Math.round(height * 0.36);
        for (const tl of tagLines.slice(0, 3)) {
          ctx.fillText(tl, pad, ty);
          ty += px(54);
        }

        const ctaLabel =
          brandContext.defaultCta ||
          (brandContext.websiteUrl ? `Visit ${brandContext.websiteUrl}` : `Follow ${brandName}`);
        ctx.font = `700 ${px(22)}px "Space Grotesk", sans-serif`;
        const btnW = Math.min(width - pad * 2, ctx.measureText(ctaLabel).width + px(56));
        drawRoundedRect(ctx, pad, ty + px(24), btnW, px(60), px(12));
        ctx.fillStyle = primaryColor;
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(ctaLabel, pad + px(28), ty + px(62));
      } else {
        // Compute geometry for Landscape 2-column vs Portrait/Square vertical stack
        const leftColW = isLandscape ? Math.round((width - pad * 3) * 0.43) : width - pad * 2;
        const stageX = isLandscape ? pad * 2 + leftColW : pad;
        const stageW = isLandscape ? width - stageX - pad : width - pad * 2;

        // Headline
        ctx.fillStyle = isDark ? '#FFFFFF' : darkColor;
        const headFontSize = isLandscape ? px(36) : isCompactVertical ? px(32) : px(40);
        ctx.font = `700 ${headFontSize}px "Space Grotesk", sans-serif`;
        const hLines = wrapText(ctx, activeScene.headline, leftColW);
        let hy = isLandscape ? Math.round(height * 0.32) : pad + logoSize + px(58);
        for (const l of hLines.slice(0, 3)) {
          ctx.fillText(l, pad, hy);
          hy += Math.round(headFontSize * 1.18);
        }

        const capH = isLandscape ? px(116) : isCompactVertical ? px(96) : px(136);
        const capY = height - pad - capH;
        const stageY = isLandscape ? pad : hy + px(16);
        const stageH = isLandscape ? height - pad * 2 : Math.max(px(160), capY - stageY - px(20));

        // Visual Stage Card
        const uiImg = activeScene.uiImageUrl ? imageCache.get(activeScene.uiImageUrl) : null;
        drawRoundedRect(ctx, stageX, stageY, stageW, stageH, px(20));
        ctx.fillStyle = uiImg ? '#FFFFFF' : isDark ? 'rgba(255,255,255,0.06)' : '#FFFFFF';
        ctx.fill();
        ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.18)' : '#CBD5E1';
        ctx.lineWidth = Math.max(2, px(2));
        ctx.stroke();

        if (uiImg) {
          ctx.save();
          drawRoundedRect(ctx, stageX + 2, stageY + 2, stageW - 4, stageH - 4, px(18));
          ctx.clip();
          const zoom = 1 + ((activeScene.cameraFocus?.scale ?? 1.15) - 1) * progress;
          const baseScale = Math.min((stageW - px(20)) / uiImg.width, (stageH - px(20)) / uiImg.height);
          const dw = uiImg.width * baseScale * zoom;
          const dh = uiImg.height * baseScale * zoom;
          const ox = (activeScene.cameraFocus?.originX ?? 50) / 100;
          const oy = (activeScene.cameraFocus?.originY ?? 50) / 100;
          const drawX = stageX + stageW * ox - dw * ox;
          const drawY = stageY + stageH * oy - dh * oy;
          ctx.drawImage(uiImg, drawX, drawY, dw, dh);
          ctx.restore();

          if (activeScene.highlightBox && progress > 0.15) {
            const hx = stageX + (activeScene.highlightBox.x / 100) * stageW;
            const hyBox = stageY + (activeScene.highlightBox.y / 100) * stageH;
            const hw = (activeScene.highlightBox.width / 100) * stageW;
            const hh = (activeScene.highlightBox.height / 100) * stageH;
            drawRoundedRect(ctx, hx, hyBox, hw, hh, px(10));
            ctx.fillStyle = `${primaryColor}1F`;
            ctx.fill();
            ctx.strokeStyle = primaryColor;
            ctx.lineWidth = Math.max(3, px(4));
            ctx.stroke();
          }
        } else {
          // Clean typographic motion frame when no screenshot is attached
          drawRoundedRect(ctx, stageX + px(36), stageY + Math.round(stageH * 0.28), px(64), px(7), px(4));
          ctx.fillStyle = primaryColor;
          ctx.fill();

          ctx.fillStyle = isDark ? '#E2E8F0' : '#334155';
          ctx.font = `600 ${px(26)}px "Plus Jakarta Sans", sans-serif`;
          const bodyLines = wrapText(
            ctx,
            activeScene.narration || activeScene.captionText,
            stageW - px(72),
          );
          let by = stageY + Math.round(stageH * 0.38);
          for (const bl of bodyLines.slice(0, 6)) {
            ctx.fillText(bl, stageX + px(36), by);
            by += px(38);
          }
        }

        // Optional Host PiP inside Visual Stage
        const hostUrl = resolveHostPoseUrl(activeScene.makPose, brandContext);
        const hostImg = hostUrl ? imageCache.get(hostUrl) : null;
        if (hostImg && activeScene.makPosition !== 'hidden') {
          const pipSize = isCompactVertical ? px(104) : px(132);
          const mx =
            activeScene.makPosition === 'bottom-left'
              ? stageX + px(16)
              : stageX + stageW - pipSize - px(16);
          const my = stageY + stageH - pipSize - px(16) + Math.sin(elapsedSec * 5) * px(4);
          drawRoundedRect(ctx, mx, my, pipSize, pipSize, px(22));
          ctx.fillStyle = '#FFFFFF';
          ctx.fill();
          ctx.strokeStyle = primaryColor;
          ctx.lineWidth = Math.max(3, px(4));
          ctx.stroke();
          ctx.save();
          drawRoundedRect(ctx, mx + px(5), my + px(5), pipSize - px(10), pipSize - px(10), px(18));
          ctx.clip();
          ctx.drawImage(hostImg, mx + px(6), my + px(6), pipSize - px(12), pipSize - px(12));
          ctx.restore();
        }

        // Kinetic Caption Bar
        const capW = isLandscape ? leftColW : width - pad * 2;
        drawRoundedRect(ctx, pad, capY, capW, capH, px(18));
        ctx.fillStyle = isDark ? 'rgba(255,255,255,0.09)' : darkColor;
        ctx.fill();

        ctx.fillStyle = '#FFFFFF';
        const capFont = isLandscape ? px(24) : isCompactVertical ? px(24) : px(29);
        ctx.font = `700 ${capFont}px "Space Grotesk", sans-serif`;
        const capLines = wrapText(ctx, captionStr, capW - px(40));
        let cy = capY + Math.round(capH / 2) - ((Math.min(2, capLines.length) - 1) * px(18)) + px(8);
        for (const cl of capLines.slice(0, 2)) {
          const cw = ctx.measureText(cl).width;
          const drawX = isLandscape ? pad + px(20) : pad + (capW - cw) / 2;
          ctx.fillText(cl, drawX, cy);
          cy += Math.round(capFont * 1.28);
        }
      }

      requestAnimationFrame(drawTick);
    };
    requestAnimationFrame(drawTick);
  });

  for (const src of activeAudioSources) {
    try {
      src.stop();
    } catch {
      // ignore
    }
  }
  recorder.stop();
  const videoBlob = await recordingFinished;
  if (audioCtx) {
    await audioCtx.close().catch(() => undefined);
  }

  const ext = preferredMime.includes('mp4') ? 'mp4' : 'webm';
  const slug = projectTitle
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
  const ratioSlug = aspectRatio.replace(':', 'x');
  const filename = `social-studio-${slug || 'video'}-${ratioSlug}-${quality}.${ext}`;
  onProgress?.(100, {
    percent: 100,
    stage: `Downloading ${filename}...`,
    elapsedSec: totalSec,
    totalSec,
    remainingSec: 0,
  });
  triggerDownload(videoBlob, filename);
  return { filename, durationSec: totalSec };
}

export async function generateMobileHandoffQr(
  project: ContentProject,
  brandName = 'Social Studio',
): Promise<string> {
  const payload = [
    `${brandName} · ${project.title}`,
    `Format: ${project.format} | ${project.contentPillar}`,
    '',
    project.socialCopy.instagram.slice(0, 260),
    '',
    project.socialCopy.hashtags.join(' '),
  ].join('\n');

  return QRCode.toDataURL(payload, {
    width: 240,
    margin: 2,
    color: {
      dark: '#0B132B',
      light: '#FFFFFF',
    },
  });
}

export function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function sanitizeZipSegment(raw: string, fallback = 'item', maxLen = 48): string {
  const cleaned = String(raw || '')
    .toLowerCase()
    .replace(/\.\./g, '')
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^[-._]+|[-._]+$/g, '')
    .slice(0, maxLen);
  return cleaned || fallback;
}

function parseBase64DataUrl(
  dataUrl: string | null | undefined,
): { mime: string; base64: string } | null {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const match = dataUrl.match(/^data:([^;]+);base64,([\s\S]+)$/i);
  if (!match) return null;
  return { mime: match[1].toLowerCase(), base64: match[2].replace(/\s+/g, '') };
}

function extensionForMime(mime: string, fallback = 'bin'): string {
  const map: Record<string, string> = {
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/jpg': 'jpg',
    'image/webp': 'webp',
    'image/gif': 'gif',
    'image/svg+xml': 'svg',
    'audio/wav': 'wav',
    'audio/mpeg': 'mp3',
    'audio/mp3': 'mp3',
    'audio/ogg': 'ogg',
    'video/mp4': 'mp4',
    'video/webm': 'webm',
    'application/pdf': 'pdf',
    'text/plain': 'txt',
    'text/markdown': 'md',
    'text/csv': 'csv',
    'application/json': 'json',
  };
  return map[mime.toLowerCase()] || fallback;
}

export async function exportWorkspaceZipPackage(
  bundle: WorkspaceExportBundle,
  onProgress?: (stage: string, progressRatio?: number) => void,
): Promise<{ filename: string; assetCount: number; templateCount: number }> {
  const zip = new JSZip();
  const ws = bundle.workspace;
  const wsSlug = sanitizeZipSegment(ws.name, 'brand-workspace', 40);
  const dateStamp = new Date(bundle.exportedAt || Date.now()).toISOString().slice(0, 10);

  onProgress?.('Packaging brand configuration...', 0.1);

  // 1. Brand Media (Logo & Optional Narrator Avatar)
  const brandMediaFiles: { logoPath?: string; narratorAvatarPath?: string } = {};
  const logoParsed = parseBase64DataUrl(ws.logoUrl);
  if (logoParsed) {
    const ext = extensionForMime(logoParsed.mime, 'png');
    const logoPath = `brand-media/logo.${ext}`;
    zip.file(logoPath, logoParsed.base64, { base64: true });
    brandMediaFiles.logoPath = logoPath;
  }

  const avatarParsed = parseBase64DataUrl(ws.narratorAvatarUrl);
  if (avatarParsed) {
    const ext = extensionForMime(avatarParsed.mime, 'png');
    const avatarPath = `brand-media/narrator-avatar.${ext}`;
    zip.file(avatarPath, avatarParsed.base64, { base64: true });
    brandMediaFiles.narratorAvatarPath = avatarPath;
  }

  // 2. Workspace Config JSON
  const workspaceConfig = {
    exportVersion: bundle.exportVersion,
    exportedAt: bundle.exportedAt,
    appName: bundle.appName || 'Social Studio',
    workspace: {
      id: ws.id,
      name: ws.name,
      slug: wsSlug,
      industry: ws.industry,
      tagline: ws.tagline,
      websiteUrl: ws.websiteUrl,
      description: ws.description,
      palette: {
        primaryColor: ws.primaryColor,
        darkColor: ws.darkColor,
      },
      narrator: {
        name: ws.narratorName,
        role: ws.narratorRole,
        avatarPath: brandMediaFiles.narratorAvatarPath ?? null,
        avatarExternalUrl: !avatarParsed && ws.narratorAvatarUrl ? ws.narratorAvatarUrl : null,
      },
      logoPath: brandMediaFiles.logoPath ?? null,
      logoExternalUrl: !logoParsed && ws.logoUrl ? ws.logoUrl : null,
      brandVoice: ws.brandVoice,
      brandGuardrails: ws.brandGuardrails,
      defaultCta: ws.defaultCta,
      contentPillars: ws.contentPillars,
      targetPersonas: ws.targetPersonas,
      createdAt: ws.createdAt,
      updatedAt: ws.updatedAt,
    },
  };
  zip.file('workspace-config.json', JSON.stringify(workspaceConfig, null, 2));

  // 3. Brand Vault Assets (Files, Images, Audio, Links, TXT, Markdown)
  onProgress?.(`Packaging ${bundle.assets.length} vault asset(s)...`, 0.25);
  const usedPaths = new Set<string>();
  const ensureUniquePath = (dir: string, base: string, ext: string): string => {
    let candidate = `${dir}/${base}.${ext}`;
    let counter = 2;
    while (usedPaths.has(candidate)) {
      candidate = `${dir}/${base}-${counter}.${ext}`;
      counter += 1;
    }
    usedPaths.add(candidate);
    return candidate;
  };

  const assetManifest: Array<Record<string, unknown>> = [];
  const bookmarkLinks: Array<{ name: string; tag: string; url: string; notes?: string }> = [];

  for (const asset of bundle.assets) {
    const categoryDir = `assets/${sanitizeZipSegment(asset.assetType, 'other', 24)}`;
    const baseName = sanitizeZipSegment(asset.tag || asset.name, 'asset', 44);
    const meta = (asset.metadata || {}) as Record<string, unknown>;
    const parsedData = parseBase64DataUrl(asset.fileUrl);

    let archivePath: string | null = null;
    if (parsedData) {
      const metaExt =
        typeof meta.fileExtension === 'string'
          ? sanitizeZipSegment(meta.fileExtension, '', 10)
          : '';
      const ext = metaExt || extensionForMime(parsedData.mime, 'bin');
      archivePath = ensureUniquePath(categoryDir, baseName, ext);
      const isAlreadyCompressed = /^(png|jpg|jpeg|webp|gif|mp3|mp4|webm|ogg)$/i.test(ext);
      zip.file(archivePath, parsedData.base64, {
        base64: true,
        compression: isAlreadyCompressed ? 'STORE' : 'DEFLATE',
        compressionOptions: isAlreadyCompressed ? undefined : { level: 3 },
      });
    } else if (
      (asset.fileUrl === 'inline://text' || asset.fileUrl === 'inline://markdown') &&
      typeof meta.textContent === 'string'
    ) {
      const ext = asset.fileUrl === 'inline://markdown' ? 'md' : 'txt';
      archivePath = ensureUniquePath(categoryDir, baseName, ext);
      zip.file(archivePath, meta.textContent);
    } else if (asset.assetType === 'link' || /^https?:\/\//i.test(asset.fileUrl || '')) {
      const url = typeof meta.linkUrl === 'string' ? meta.linkUrl : asset.fileUrl;
      bookmarkLinks.push({
        name: asset.name,
        tag: asset.tag,
        url,
        notes: typeof meta.notes === 'string' ? meta.notes : undefined,
      });
    }

    assetManifest.push({
      id: asset.id,
      name: asset.name,
      assetType: asset.assetType,
      tag: asset.tag,
      archivePath,
      externalOrReferenceUrl: parsedData ? null : asset.fileUrl,
      metadata: {
        ...meta,
        // Avoid duplicating huge inline text bodies in the manifest when saved as a file
        textContent: archivePath ? undefined : meta.textContent,
      },
      createdAt: asset.createdAt,
    });
  }

  zip.file('assets/manifest.json', JSON.stringify(assetManifest, null, 2));

  if (bookmarkLinks.length > 0) {
    zip.file('assets/links/bookmarks.json', JSON.stringify(bookmarkLinks, null, 2));
    const linksMd = [
      `# ${ws.name} — Saved Reference Links`,
      '',
      ...bookmarkLinks.map(
        (l) => `- **${l.name}** (\`${l.tag}\`): ${l.url}${l.notes ? ` — ${l.notes}` : ''}`,
      ),
      '',
    ].join('\n');
    zip.file('assets/links/bookmarks.md', linksMd);
  }

  // 4. Content Project Templates & Reusable Blueprints
  onProgress?.(`Packaging ${bundle.projectTemplates.length} project template(s)...`, 0.48);
  const templateIndex: Array<Record<string, unknown>> = [];

  for (let i = 0; i < bundle.projectTemplates.length; i++) {
    const tpl = bundle.projectTemplates[i];
    const num = String(i + 1).padStart(2, '0');
    const folderSlug = sanitizeZipSegment(tpl.title, `template-${num}`, 40);
    const folder = `project-templates/${num}-${folderSlug}`;

    let voiceoverPath: string | null = null;
    const voParsed = parseBase64DataUrl(tpl.voiceoverUrl);
    if (voParsed) {
      const ext = extensionForMime(voParsed.mime, 'wav');
      voiceoverPath = `${folder}/voiceover.${ext}`;
      zip.file(voiceoverPath, voParsed.base64, { base64: true });
    }

    // Strip embedded data URLs from scene/slide copies in template.json to keep JSON crisp
    const cleanTemplate = {
      id: tpl.id,
      title: tpl.title,
      format: tpl.format,
      status: tpl.status,
      contentPillar: tpl.contentPillar,
      targetPersona: tpl.targetPersona,
      userPrompt: tpl.userPrompt,
      scheduledFor: tpl.scheduledFor,
      voiceoverPath,
      blueprint: tpl.blueprintJson,
      socialCopy: tpl.socialCopy,
      wordTimestamps: tpl.wordTimestamps,
      createdAt: tpl.createdAt,
      updatedAt: tpl.updatedAt,
    };
    zip.file(`${folder}/template.json`, JSON.stringify(cleanTemplate, null, 2));

    const copyMd = [
      `# ${tpl.title}`,
      '',
      `- **Format:** ${tpl.format}`,
      `- **Status:** ${tpl.status}`,
      `- **Content Pillar:** ${tpl.contentPillar}`,
      `- **Target Persona:** ${tpl.targetPersona}`,
      tpl.scheduledFor ? `- **Scheduled For:** ${tpl.scheduledFor}` : '',
      '',
      '## Original Brief / Prompt',
      tpl.userPrompt,
      '',
      '## Voiceover Script',
      tpl.blueprintJson?.voiceoverScript || '_None_',
      '',
      '## Instagram Copy',
      tpl.socialCopy?.instagram || '',
      '',
      '## LinkedIn Copy',
      tpl.socialCopy?.linkedin || '',
      '',
      '## X (Twitter) Copy',
      tpl.socialCopy?.x || '',
      '',
      '## Facebook Copy',
      tpl.socialCopy?.facebook || '',
      '',
      '## Hashtags',
      (tpl.socialCopy?.hashtags || []).join(' '),
      '',
    ]
      .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
      .join('\n');
    zip.file(`${folder}/copy.md`, copyMd);

    templateIndex.push({
      order: i + 1,
      id: tpl.id,
      title: tpl.title,
      format: tpl.format,
      status: tpl.status,
      contentPillar: tpl.contentPillar,
      targetPersona: tpl.targetPersona,
      folder,
      hasVoiceover: Boolean(voiceoverPath),
      sceneCount: tpl.blueprintJson?.reelScenes?.length || 0,
      slideCount: tpl.blueprintJson?.carouselSlides?.length || 0,
    });
  }

  zip.file('project-templates/index.json', JSON.stringify(templateIndex, null, 2));

  // 5. Persona Activity Windows, Analytics & Publish History
  zip.file(
    'schedule-and-analytics/persona-activity-windows.json',
    JSON.stringify(bundle.personaActivityLogs || [], null, 2),
  );
  zip.file(
    'schedule-and-analytics/analytics.json',
    JSON.stringify(bundle.analytics || [], null, 2),
  );
  zip.file(
    'schedule-and-analytics/publish-logs.json',
    JSON.stringify(bundle.publishLogs || [], null, 2),
  );

  // 6. Top-level README.md
  const readme = [
    `# ${ws.name} — Social Studio Workspace Export`,
    '',
    `Exported on **${dateStamp}** from **Social Studio**.`,
    '',
    '## Brand Summary',
    `- **Industry:** ${ws.industry || 'Custom'}`,
    ws.tagline ? `- **Tagline:** ${ws.tagline}` : '',
    ws.websiteUrl ? `- **Website / Handle:** ${ws.websiteUrl}` : '',
    `- **Brand Colors:** Primary \`${ws.primaryColor}\` · Dark Contrast \`${ws.darkColor}\``,
    ws.narratorName
      ? `- **Narrator / Host:** ${ws.narratorName}${ws.narratorRole ? ` (${ws.narratorRole})` : ''}`
      : '',
    ws.defaultCta ? `- **Default CTA:** ${ws.defaultCta}` : '',
    '',
    '## Content Pillars',
    ...(ws.contentPillars || []).map((p) => `- ${p}`),
    '',
    '## Target Personas',
    ...(ws.targetPersonas || []).map((p) => `- ${p}`),
    '',
    '## Package Contents',
    `- \`workspace-config.json\` — Full brand identity, voice, guardrails, colors, pillars & personas.`,
    `- \`brand-media/\` — Exported brand logo & host avatar (when uploaded).`,
    `- \`assets/\` — ${bundle.assets.length} Brand Vault asset(s) (original binary files, .txt/.md notes, saved links, and \`manifest.json\`).`,
    `- \`project-templates/\` — ${bundle.projectTemplates.length} reusable content blueprint(s) with scenes, carousel slides, copy, and voiceover audio.`,
    `- \`schedule-and-analytics/\` — Persona peak posting windows (${bundle.personaActivityLogs.length}), analytics (${bundle.analytics.length}), and API dispatch logs (${bundle.publishLogs.length}).`,
    '',
  ]
    .filter(Boolean)
    .join('\n');
  zip.file('README.md', readme);

  onProgress?.('Compressing ZIP archive...', 0.6);
  const blob = await zip.generateAsync(
    {
      type: 'blob',
      compression: 'DEFLATE',
      compressionOptions: { level: 3 },
    },
    (meta) => {
      onProgress?.(
        `Compressing ZIP archive (${Math.round(meta.percent)}%)...`,
        0.6 + (meta.percent / 100) * 0.37,
      );
    },
  );

  const filename = `social-studio-workspace-${wsSlug}-${dateStamp}.zip`;
  onProgress?.(`Downloading ${filename}...`, 0.99);
  triggerDownload(blob, filename);
  onProgress?.('Export complete', 1);

  return {
    filename,
    assetCount: bundle.assets.length,
    templateCount: bundle.projectTemplates.length,
  };
}

