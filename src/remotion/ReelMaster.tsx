import React from 'react';
import {
  AbsoluteFill,
  Audio,
  Img,
  Sequence,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import type {
  ProductionBlueprint,
  ReelScene,
  WordTimestamp,
  WorkspaceVisualContext,
} from '../types/studio.ts';

export interface ReelMasterProps {
  blueprint: ProductionBlueprint;
  brandContext: WorkspaceVisualContext;
  voiceoverUrl?: string | null;
  voicePlaybackRate?: number;
  bgMusicUrl?: string | null;
  bgMusicVolume?: number;
  wordTimestamps?: WordTimestamp[];
  projectTitle?: string;
}

function resolveCharacterPoseUrl(
  poseKey: string | undefined,
  brandContext: WorkspaceVisualContext,
): string | null {
  if (!poseKey || poseKey === 'none') return null;
  if (poseKey === 'narrator_avatar') {
    return brandContext.narratorAvatarUrl || null;
  }
  return brandContext.characterPoseMap?.[poseKey] || brandContext.narratorAvatarUrl || null;
}

const SceneFrame: React.FC<{
  scene: ReelScene;
  sceneStartSec: number;
  wordTimestamps: WordTimestamp[];
  brandContext: WorkspaceVisualContext;
}> = ({ scene, sceneStartSec, wordTimestamps, brandContext }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames, width, height } = useVideoConfig();
  const currentGlobalSec = sceneStartSec + frame / fps;

  const isLandscape = width > height;
  const isSquare = width === height;
  const isCompactVertical = !isLandscape && height / Math.max(1, width) < 1.5; // 1:1 or 4:5
  const s = Math.min(width, height) / 1080;
  const px = (n: number) => Math.round(n * s);

  const primaryColor = brandContext.primaryColor || '#2563EB';
  const darkColor = brandContext.darkColor || '#0B132B';
  const brandName = brandContext.name || 'Brand';
  const initials = brandName.slice(0, 2).toUpperCase();

  const enterSpring = spring({
    frame,
    fps,
    config: { damping: 18, stiffness: 140, mass: 0.8 },
  });

  const uiZoom = interpolate(
    frame,
    [0, Math.max(1, durationInFrames - 1)],
    [1.0, scene.cameraFocus?.scale ?? 1.18],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' },
  );

  const highlightReveal = spring({
    frame: Math.max(0, frame - Math.round(fps * 0.35)),
    fps,
    config: { damping: 16, stiffness: 180 },
  });

  const cursorMove = spring({
    frame: Math.max(0, frame - Math.round(fps * 0.25)),
    fps,
    config: { damping: 20, stiffness: 90 },
  });

  const hostFloatY = Math.sin(frame / 9) * px(6);
  const hostPoseUrl = resolveCharacterPoseUrl(scene.makPose, brandContext);

  const sceneWords = wordTimestamps.filter((w) => w.sceneId === scene.id);
  const fallbackWords = (scene.captionText || scene.headline).split(/\s+/).filter(Boolean);

  let activeWordIndex = -1;
  if (sceneWords.length > 0) {
    activeWordIndex = sceneWords.findIndex(
      (w) => currentGlobalSec >= w.startSec && currentGlobalSec <= w.endSec + 0.15,
    );
    if (
      activeWordIndex === -1 &&
      currentGlobalSec > (sceneWords[sceneWords.length - 1]?.endSec ?? 0)
    ) {
      activeWordIndex = sceneWords.length - 1;
    }
  } else {
    activeWordIndex = Math.min(
      fallbackWords.length - 1,
      Math.floor((frame / Math.max(1, durationInFrames)) * fallbackWords.length),
    );
  }

  const displayWords = sceneWords.length > 0 ? sceneWords.map((w) => w.word) : fallbackWords;
  const windowSize = isLandscape ? 6 : 5;
  const windowStart =
    activeWordIndex >= 0 ? Math.floor(activeWordIndex / windowSize) * windowSize : 0;
  const visibleSlice = displayWords.slice(windowStart, windowStart + windowSize);

  const isOutro = scene.sceneType === 'outro';
  const isHook = scene.sceneType === 'hook';

  if (isOutro) {
    return (
      <AbsoluteFill
        style={{
          backgroundColor: darkColor,
          padding: isLandscape ? px(64) : isCompactVertical ? px(56) : px(72),
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          fontFamily: '"Plus Jakarta Sans", sans-serif',
        }}
      >
        {/* Top Brand Mark */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: px(20),
            opacity: enterSpring,
            transform: `translateY(${(1 - enterSpring) * px(24)}px)`,
          }}
        >
          {brandContext.logoUrl ? (
            <div
              style={{
                width: px(74),
                height: px(74),
                borderRadius: px(18),
                backgroundColor: '#FFFFFF',
                padding: px(8),
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                overflow: 'hidden',
              }}
            >
              <Img
                src={brandContext.logoUrl}
                style={{ width: '100%', height: '100%', objectFit: 'contain' }}
              />
            </div>
          ) : (
            <div
              style={{
                width: px(70),
                height: px(70),
                borderRadius: px(18),
                backgroundColor: primaryColor,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontFamily: '"Space Grotesk", sans-serif',
                fontWeight: 700,
                fontSize: px(28),
                color: '#FFFFFF',
              }}
            >
              {initials}
            </div>
          )}
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <span
              style={{
                fontFamily: '"Space Grotesk", sans-serif',
                fontWeight: 700,
                fontSize: px(42),
                color: '#FFFFFF',
                letterSpacing: -1,
              }}
            >
              {brandName}
            </span>
            {brandContext.websiteUrl && (
              <span style={{ fontSize: px(22), color: '#94A3B8', fontWeight: 500 }}>
                {brandContext.websiteUrl}
              </span>
            )}
          </div>
        </div>

        {/* Central Brand Promise */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: isCompactVertical ? px(22) : px(30),
            opacity: enterSpring,
            transform: `scale(${0.95 + enterSpring * 0.05})`,
            maxWidth: isLandscape ? '78%' : '100%',
          }}
        >
          <div
            style={{
              fontFamily: '"Space Grotesk", sans-serif',
              fontSize: isLandscape ? px(66) : isSquare ? px(58) : px(72),
              lineHeight: 1.06,
              fontWeight: 700,
              color: '#FFFFFF',
              letterSpacing: -2,
            }}
          >
            {brandContext.tagline || scene.headline || brandName}
          </div>
          {scene.headline && brandContext.tagline && (
            <p
              style={{
                fontSize: isCompactVertical ? px(28) : px(32),
                lineHeight: 1.38,
                color: '#CBD5E1',
                margin: 0,
                maxWidth: px(840),
              }}
            >
              {scene.headline}
            </p>
          )}
          <div
            style={{
              display: 'inline-flex',
              alignSelf: 'flex-start',
              backgroundColor: primaryColor,
              color: '#FFFFFF',
              padding: `${px(20)}px ${px(40)}px`,
              borderRadius: px(16),
              fontFamily: '"Space Grotesk", sans-serif',
              fontWeight: 700,
              fontSize: px(30),
            }}
          >
            {brandContext.defaultCta ||
              (brandContext.websiteUrl ? `Visit ${brandContext.websiteUrl}` : `Follow ${brandName}`)}
          </div>
        </div>

        {/* Bottom Footer + Optional Host Overlay */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderTop: '2px solid rgba(255,255,255,0.12)',
            paddingTop: px(28),
          }}
        >
          <div style={{ color: '#94A3B8', fontSize: px(24), fontWeight: 500 }}>
            {brandContext.narratorName
              ? `Hosted by ${brandContext.narratorName} · ${brandName}`
              : brandContext.websiteUrl || brandName}
          </div>
          {hostPoseUrl && (
            <div
              style={{
                width: px(140),
                height: px(140),
                borderRadius: px(30),
                backgroundColor: '#FFFFFF',
                padding: px(10),
                boxShadow: '0 18px 40px rgba(0,0,0,0.35)',
                transform: `translateY(${hostFloatY}px)`,
                overflow: 'hidden',
              }}
            >
              <Img
                src={hostPoseUrl}
                style={{ width: '100%', height: '100%', objectFit: 'contain' }}
              />
            </div>
          )}
        </div>
      </AbsoluteFill>
    );
  }

  const brandHeaderBlock = (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: px(14) }}>
        {brandContext.logoUrl ? (
          <div
            style={{
              width: px(44),
              height: px(44),
              borderRadius: px(10),
              backgroundColor: '#FFFFFF',
              padding: px(4),
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              border: '1px solid rgba(148,163,184,0.3)',
            }}
          >
            <Img
              src={brandContext.logoUrl}
              style={{ width: '100%', height: '100%', objectFit: 'contain' }}
            />
          </div>
        ) : (
          <div
            style={{
              width: px(42),
              height: px(42),
              borderRadius: px(10),
              backgroundColor: primaryColor,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontFamily: '"Space Grotesk", sans-serif',
              fontWeight: 700,
              fontSize: px(18),
              color: '#FFFFFF',
            }}
          >
            {initials}
          </div>
        )}
        <span
          style={{
            fontFamily: '"Space Grotesk", sans-serif',
            fontSize: px(28),
            fontWeight: 700,
            color: isHook ? '#FFFFFF' : darkColor,
            letterSpacing: -0.5,
          }}
        >
          {brandName}
        </span>
      </div>
      <span
        style={{
          fontFamily: '"JetBrains Mono", monospace',
          fontSize: px(20),
          color: isHook ? '#94A3B8' : '#475569',
        }}
      >
        0{scene.order}
      </span>
    </div>
  );

  const visualStageBlock = (
    <div
      style={{
        position: 'relative',
        flex: 1,
        borderRadius: px(24),
        backgroundColor: scene.uiImageUrl
          ? '#FFFFFF'
          : isHook
            ? 'rgba(255,255,255,0.06)'
            : '#FFFFFF',
        border: isHook ? '3px solid rgba(255,255,255,0.16)' : '2px solid #CBD5E1',
        overflow: 'hidden',
        boxShadow: isHook
          ? '0 24px 60px rgba(0,0,0,0.4)'
          : '0 20px 50px rgba(11,19,43,0.08)',
      }}
    >
      {scene.uiImageUrl ? (
        <div
          style={{
            width: '100%',
            height: '100%',
            position: 'relative',
            transformOrigin: `${scene.cameraFocus?.originX ?? 50}% ${scene.cameraFocus?.originY ?? 50}%`,
            transform: `scale(${uiZoom})`,
          }}
        >
          <Img
            src={scene.uiImageUrl}
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'contain',
              backgroundColor: '#FFFFFF',
            }}
          />

          {scene.highlightBox && (
            <div
              style={{
                position: 'absolute',
                left: `${scene.highlightBox.x}%`,
                top: `${scene.highlightBox.y}%`,
                width: `${scene.highlightBox.width}%`,
                height: `${scene.highlightBox.height}%`,
                border: `${px(5)}px solid ${primaryColor}`,
                borderRadius: px(14),
                backgroundColor: `${primaryColor}1A`,
                boxShadow: `0 0 0 ${px(6)}px ${primaryColor}28`,
                opacity: highlightReveal,
                transform: `scale(${0.92 + highlightReveal * 0.08})`,
              }}
            >
              {scene.highlightBox.label && (
                <div
                  style={{
                    position: 'absolute',
                    top: -px(42),
                    left: 0,
                    backgroundColor: primaryColor,
                    color: '#FFFFFF',
                    padding: `${px(6)}px ${px(16)}px`,
                    borderRadius: px(10),
                    fontSize: px(20),
                    fontWeight: 700,
                    whiteSpace: 'nowrap',
                    fontFamily: '"Space Grotesk", sans-serif',
                  }}
                >
                  {scene.highlightBox.label}
                </div>
              )}
            </div>
          )}

          {scene.cursorTarget && (
            <div
              style={{
                position: 'absolute',
                left: `${interpolate(cursorMove, [0, 1], [15, scene.cursorTarget.x])}%`,
                top: `${interpolate(cursorMove, [0, 1], [85, scene.cursorTarget.y])}%`,
                transform: 'translate(-20%, -20%)',
                pointerEvents: 'none',
              }}
            >
              <div
                style={{
                  width: px(50),
                  height: px(50),
                  borderRadius: '50%',
                  border: `${px(4)}px solid ${primaryColor}`,
                  opacity: interpolate(cursorMove, [0.7, 1], [0, 0.45], {
                    extrapolateLeft: 'clamp',
                    extrapolateRight: 'clamp',
                  }),
                  transform: `scale(${interpolate(cursorMove, [0.7, 1], [0.4, 1.35], {
                    extrapolateLeft: 'clamp',
                    extrapolateRight: 'clamp',
                  })})`,
                  position: 'absolute',
                  top: -px(16),
                  left: -px(16),
                }}
              />
              <svg width={px(42)} height={px(42)} viewBox="0 0 24 24" fill="none">
                <path
                  d="M4 3L11.2 20.5L13.8 13.8L20.5 11.2L4 3Z"
                  fill={darkColor}
                  stroke="#FFFFFF"
                  strokeWidth="2"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
          )}
        </div>
      ) : (
        <div
          style={{
            width: '100%',
            height: '100%',
            padding: isCompactVertical ? px(40) : px(56),
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            gap: px(24),
          }}
        >
          <div
            style={{
              width: px(84),
              height: px(9),
              borderRadius: px(5),
              backgroundColor: primaryColor,
            }}
          />
          <div
            style={{
              fontFamily: '"Plus Jakarta Sans", sans-serif',
              fontSize: isCompactVertical ? px(32) : px(38),
              lineHeight: 1.35,
              fontWeight: 600,
              color: isHook ? '#E2E8F0' : '#334155',
            }}
          >
            {scene.narration || scene.captionText}
          </div>
          {scene.highlightBox?.label && (
            <div
              style={{
                alignSelf: 'flex-start',
                backgroundColor: primaryColor,
                color: '#FFFFFF',
                padding: `${px(10)}px ${px(22)}px`,
                borderRadius: px(12),
                fontFamily: '"Space Grotesk", sans-serif',
                fontSize: px(24),
                fontWeight: 700,
              }}
            >
              {scene.highlightBox.label}
            </div>
          )}
        </div>
      )}

      {/* Optional Picture-in-Picture Host / Character Overlay */}
      {hostPoseUrl && scene.makPosition !== 'hidden' && (
        <div
          style={{
            position: 'absolute',
            bottom: px(20),
            right: scene.makPosition === 'bottom-left' ? undefined : px(20),
            left: scene.makPosition === 'bottom-left' ? px(20) : undefined,
            width: isCompactVertical ? px(150) : px(196),
            height: isCompactVertical ? px(150) : px(196),
            borderRadius: px(36),
            backgroundColor: '#FFFFFF',
            border: `${px(4)}px solid ${primaryColor}`,
            boxShadow: '0 22px 45px rgba(11, 19, 43, 0.24)',
            padding: px(12),
            transform: `translateY(${(1 - enterSpring) * px(36) + hostFloatY}px)`,
            overflow: 'hidden',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Img
            src={hostPoseUrl}
            style={{ width: '100%', height: '100%', objectFit: 'contain' }}
          />
        </div>
      )}
    </div>
  );

  const captionStripBlock = (
    <div
      style={{
        backgroundColor: isHook ? 'rgba(255,255,255,0.08)' : darkColor,
        borderRadius: px(20),
        padding: isCompactVertical || isLandscape ? `${px(20)}px ${px(24)}px` : `${px(26)}px ${px(32)}px`,
        minHeight: isCompactVertical || isLandscape ? px(112) : px(148),
        display: 'flex',
        alignItems: 'center',
        justifyContent: isLandscape ? 'flex-start' : 'center',
        flexWrap: 'wrap',
        gap: `${px(8)}px ${px(12)}px`,
      }}
    >
      {visibleSlice.map((word, idx) => {
        const globalIdx = windowStart + idx;
        const isCurrent = globalIdx === activeWordIndex;
        return (
          <span
            key={`${word}-${globalIdx}`}
            style={{
              fontFamily: '"Space Grotesk", sans-serif',
              fontWeight: 700,
              fontSize: isLandscape ? px(34) : isCompactVertical ? px(36) : px(42),
              lineHeight: 1.15,
              color: isCurrent ? '#FFFFFF' : '#CBD5E1',
              backgroundColor: isCurrent ? primaryColor : 'transparent',
              padding: isCurrent ? `${px(4)}px ${px(12)}px` : `${px(4)}px ${px(2)}px`,
              borderRadius: px(10),
              transform: isCurrent ? 'scale(1.06)' : 'scale(1)',
            }}
          >
            {word}
          </span>
        );
      })}
    </div>
  );

  // LANDSCAPE LAYOUT (16:9, 4:3): Editorial 2-column split (Left narrative + captions, Right visual stage)
  if (isLandscape) {
    return (
      <AbsoluteFill
        style={{
          backgroundColor: isHook ? darkColor : '#F8FAFC',
          padding: px(52),
          display: 'flex',
          flexDirection: 'row',
          gap: px(44),
          fontFamily: '"Plus Jakarta Sans", sans-serif',
        }}
      >
        {/* Left Narrative Column */}
        <div
          style={{
            width: '44%',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: px(24),
          }}
        >
          {brandHeaderBlock}

          <div
            style={{
              opacity: enterSpring,
              transform: `translateY(${(1 - enterSpring) * px(22)}px)`,
            }}
          >
            <div
              style={{
                fontFamily: '"Space Grotesk", sans-serif',
                fontSize: isHook ? px(60) : px(48),
                lineHeight: 1.08,
                fontWeight: 700,
                color: isHook ? '#FFFFFF' : darkColor,
                letterSpacing: -1.5,
              }}
            >
              {scene.headline}
            </div>
          </div>

          {captionStripBlock}
        </div>

        {/* Right Visual Stage Column */}
        <div style={{ flex: 1, display: 'flex' }}>{visualStageBlock}</div>
      </AbsoluteFill>
    );
  }

  // PORTRAIT (9:16, 4:5) & SQUARE (1:1) LAYOUT
  return (
    <AbsoluteFill
      style={{
        backgroundColor: isHook ? darkColor : '#F8FAFC',
        padding: isCompactVertical ? px(40) : px(52),
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        gap: isCompactVertical ? px(20) : px(28),
        fontFamily: '"Plus Jakarta Sans", sans-serif',
      }}
    >
      {brandHeaderBlock}

      <div
        style={{
          opacity: enterSpring,
          transform: `translateY(${(1 - enterSpring) * px(22)}px)`,
        }}
      >
        <div
          style={{
            fontFamily: '"Space Grotesk", sans-serif',
            fontSize: isCompactVertical ? (isHook ? px(50) : px(42)) : isHook ? px(68) : px(52),
            lineHeight: 1.08,
            fontWeight: 700,
            color: isHook ? '#FFFFFF' : darkColor,
            letterSpacing: -1.5,
          }}
        >
          {scene.headline}
        </div>
      </div>

      {visualStageBlock}

      {captionStripBlock}
    </AbsoluteFill>
  );
};

export const ReelMaster: React.FC<ReelMasterProps> = ({
  blueprint,
  brandContext,
  voiceoverUrl,
  voicePlaybackRate = 1,
  bgMusicUrl,
  bgMusicVolume = 0.22,
  wordTimestamps = [],
}) => {
  const { fps } = useVideoConfig();
  const scenes = blueprint.reelScenes || [];
  const safeMusicVol = Math.min(1, Math.max(0, Number(bgMusicVolume) || 0));
  const safeVoiceRate = Math.min(1.4, Math.max(0.7, Number(voicePlaybackRate) || 1));

  let cumulativeFrames = 0;
  let cumulativeSec = 0;

  return (
    <AbsoluteFill style={{ backgroundColor: brandContext.darkColor || '#0B132B' }}>
      {voiceoverUrl && <Audio src={voiceoverUrl} playbackRate={safeVoiceRate} />}
      {bgMusicUrl && safeMusicVol > 0 && (
        <Audio src={bgMusicUrl} volume={safeMusicVol} loop />
      )}
      {scenes.map((scene) => {
        const startFrame = cumulativeFrames;
        const startSec = cumulativeSec;
        const durationInFrames = Math.max(
          Math.round(fps * 1.5),
          Math.round((scene.durationSec || 3.5) * fps),
        );
        cumulativeFrames += durationInFrames;
        cumulativeSec += scene.durationSec || 3.5;

        return (
          <Sequence
            key={scene.id}
            from={startFrame}
            durationInFrames={durationInFrames}
          >
            <SceneFrame
              scene={scene}
              sceneStartSec={startSec}
              wordTimestamps={wordTimestamps}
              brandContext={brandContext}
            />
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};

export function calculateReelTotalFrames(blueprint: ProductionBlueprint, fps = 30): number {
  const scenes = blueprint.reelScenes || [];
  if (scenes.length === 0) return fps * 10;
  return scenes.reduce(
    (sum, s) => sum + Math.max(Math.round(fps * 1.5), Math.round((s.durationSec || 3.5) * fps)),
    0,
  );
}
