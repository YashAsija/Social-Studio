import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, Repeat, Volume2, VolumeX } from 'lucide-react';
import {
  extractAudioWaveform,
  formatTimeMMSS,
  type WaveformData,
} from '../lib/audioWaveform.ts';

export interface WaveformMarker {
  timeSec: number;
  label: string;
}

interface AudioWaveformVisualizerProps {
  audioUrl: string | null;
  label: string;
  sublabel?: string;
  variant?: 'voiceover' | 'music';
  volume?: number; // 0.0 - 1.0
  playbackRate?: number; // 0.70 - 1.40
  loop?: boolean;
  markers?: WaveformMarker[];
  compact?: boolean;
  externalAudioRef?: React.MutableRefObject<HTMLAudioElement | null>;
  onPlayStateChange?: (playing: boolean) => void;
}

export const AudioWaveformVisualizer: React.FC<AudioWaveformVisualizerProps> = ({
  audioUrl,
  label,
  sublabel,
  variant = 'voiceover',
  volume = 1,
  playbackRate = 1,
  loop = false,
  markers = [],
  compact = false,
  externalAudioRef,
  onPlayStateChange,
}) => {
  const [waveform, setWaveform] = useState<WaveformData | null>(null);
  const [loading, setLoading] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isLooping, setIsLooping] = useState(loop);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [hoverProgress, setHoverProgress] = useState<number | null>(null);
  const [canvasWidth, setCanvasWidth] = useState(320);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const isDraggingRef = useRef(false);
  const rafRef = useRef<number | null>(null);

  const canvasHeight = compact ? 48 : 66;
  const barCount = compact ? 72 : 104;

  // Keep external ref synced for synchronized multi-stem playback
  const setAudioNode = useCallback(
    (node: HTMLAudioElement | null) => {
      audioRef.current = node;
      if (externalAudioRef) {
        externalAudioRef.current = node;
      }
    },
    [externalAudioRef],
  );

  // Extract real waveform peaks whenever audioUrl changes
  useEffect(() => {
    let cancelled = false;
    if (!audioUrl) {
      setWaveform(null);
      setCurrentTime(0);
      setDuration(0);
      setIsPlaying(false);
      return;
    }

    setLoading(true);
    setCurrentTime(0);
    setIsPlaying(false);

    extractAudioWaveform(audioUrl, barCount)
      .then((data) => {
        if (!cancelled) {
          setWaveform(data);
          if (data.durationSec > 0) {
            setDuration((prev) => (prev > 0 ? prev : data.durationSec));
          }
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [audioUrl, barCount]);

  // Sync volume, mute, loop, and playbackRate onto the <audio> element
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = isMuted ? 0 : Math.min(1, Math.max(0, volume));
  }, [volume, isMuted]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.playbackRate = Math.min(1.4, Math.max(0.7, playbackRate || 1));
  }, [playbackRate]);

  useEffect(() => {
    setIsLooping(loop);
  }, [loop]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.loop = isLooping;
  }, [isLooping]);

  // Track container width responsively for crisp HiDPI canvas rendering
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateWidth = () => {
      const next = Math.max(160, Math.floor(el.clientWidth));
      setCanvasWidth(next);
    };
    updateWidth();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateWidth);
      ro.observe(el);
      return () => ro.disconnect();
    }
    return undefined;
  }, []);

  // Smooth playhead animation loop while playing
  useEffect(() => {
    if (!isPlaying) {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      return;
    }

    const tick = () => {
      const audio = audioRef.current;
      if (audio) {
        setCurrentTime(audio.currentTime);
        if (Number.isFinite(audio.duration) && audio.duration > 0) {
          setDuration(audio.duration);
        }
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);

    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [isPlaying]);

  const effectiveDuration = duration || waveform?.durationSec || 0;
  const progress =
    effectiveDuration > 0 ? Math.min(1, Math.max(0, currentTime / effectiveDuration)) : 0;

  // Render crisp mirrored waveform bars, scene markers, hover cursor & playhead onto canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1;
    canvas.width = Math.floor(canvasWidth * dpr);
    canvas.height = Math.floor(canvasHeight * dpr);

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, canvasWidth, canvasHeight);

    const peaks = waveform?.peaks ?? [];
    if (peaks.length === 0) return;

    const playedColor = variant === 'music' ? '#0D9488' : '#2563EB';
    const playedHighlight = variant === 'music' ? '#14B8A6' : '#3B82F6';
    const unplayedColor = variant === 'music' ? '#CBD5E1' : '#CBD5E1';
    const hoverTintColor = variant === 'music' ? '#5EEAD4' : '#93C5FD';

    // Gentle visual amplitude response to volume slider for music stems (never completely flat unless muted)
    const visualGain =
      variant === 'music'
        ? isMuted
          ? 0.2
          : 0.42 + Math.min(1, Math.max(0, volume)) * 0.58
        : isMuted
          ? 0.25
          : 1;

    const markerLaneH = markers.length > 0 && !compact ? 14 : 0;
    const drawHeight = canvasHeight - markerLaneH;
    const centerY = drawHeight / 2;

    // Subtle center axis hairline
    ctx.fillStyle = 'rgba(148, 163, 184, 0.22)';
    ctx.fillRect(0, Math.round(centerY), canvasWidth, 1);

    const totalBars = peaks.length;
    const slotW = canvasWidth / totalBars;
    const barW = Math.max(2, Math.min(5, slotW * 0.64));
    const maxBarH = Math.max(8, drawHeight - 8);

    for (let i = 0; i < totalBars; i++) {
      const barCenterRatio = (i + 0.5) / totalBars;
      const amp = peaks[i] * visualGain;
      const barH = Math.max(4, amp * maxBarH);
      const x = i * slotW + (slotW - barW) / 2;
      const y = centerY - barH / 2;

      const isPlayed = barCenterRatio <= progress;
      const isHoveredAhead =
        hoverProgress !== null && !isPlayed && barCenterRatio <= hoverProgress;
      const isHoveredBehind =
        hoverProgress !== null && isPlayed && barCenterRatio > hoverProgress;

      if (isPlayed) {
        ctx.fillStyle = isHoveredBehind ? playedHighlight : playedColor;
      } else if (isHoveredAhead) {
        ctx.fillStyle = hoverTintColor;
      } else {
        ctx.fillStyle = unplayedColor;
      }

      const radius = Math.min(barW / 2, 2);
      ctx.beginPath();
      ctx.roundRect(x, y, barW, barH, radius);
      ctx.fill();
    }

    // Scene boundary markers along bottom lane (for voiceover tracks)
    if (markers.length > 0 && effectiveDuration > 0 && !compact) {
      ctx.font = '600 9px "JetBrains Mono", monospace';
      ctx.textBaseline = 'bottom';
      for (const m of markers) {
        const ratio = Math.min(0.98, Math.max(0, m.timeSec / effectiveDuration));
        const mx = Math.round(ratio * canvasWidth);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.16)';
        ctx.fillRect(mx, 2, 1, drawHeight - 2);
        ctx.fillStyle = '#64748B';
        ctx.fillText(m.label, Math.min(canvasWidth - 22, mx + 3), canvasHeight - 1);
      }
    }

    // Hover scrub hairline
    if (hoverProgress !== null) {
      const hx = Math.round(hoverProgress * canvasWidth);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
      ctx.fillRect(hx, 0, 1, drawHeight);
    }

    // Active playhead cursor
    if (progress > 0 || isPlaying) {
      const px = Math.min(canvasWidth - 2, Math.max(0, Math.round(progress * canvasWidth)));
      ctx.fillStyle = '#0B132B';
      ctx.fillRect(px, 0, 2, drawHeight);
      ctx.beginPath();
      ctx.arc(px + 1, 4, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }, [
    waveform,
    canvasWidth,
    canvasHeight,
    progress,
    hoverProgress,
    variant,
    volume,
    isMuted,
    isPlaying,
    markers,
    effectiveDuration,
    compact,
  ]);

  const togglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !audioUrl) return;
    if (audio.paused) {
      audio.volume = isMuted ? 0 : Math.min(1, Math.max(0, volume));
      audio.playbackRate = Math.min(1.4, Math.max(0.7, playbackRate || 1));
      audio
        .play()
        .then(() => {
          setIsPlaying(true);
          onPlayStateChange?.(true);
        })
        .catch(() => {
          setIsPlaying(false);
          onPlayStateChange?.(false);
        });
    } else {
      audio.pause();
      setIsPlaying(false);
      onPlayStateChange?.(false);
    }
  }, [audioUrl, isMuted, volume, playbackRate, onPlayStateChange]);

  const seekToRatio = useCallback(
    (ratio: number) => {
      const audio = audioRef.current;
      const clamped = Math.min(1, Math.max(0, ratio));
      const targetDur =
        audio && Number.isFinite(audio.duration) && audio.duration > 0
          ? audio.duration
          : effectiveDuration;
      if (targetDur <= 0) return;
      const nextSec = clamped * targetDur;
      if (audio) {
        audio.currentTime = nextSec;
      }
      setCurrentTime(nextSec);
    },
    [effectiveDuration],
  );

  const ratioFromPointer = (clientX: number): number => {
    const el = canvasRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    return Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!audioUrl) return;
    isDraggingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    const ratio = ratioFromPointer(e.clientX);
    setHoverProgress(ratio);
    seekToRatio(ratio);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const ratio = ratioFromPointer(e.clientX);
    setHoverProgress(ratio);
    if (isDraggingRef.current) {
      seekToRatio(ratio);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (isDraggingRef.current) {
      isDraggingRef.current = false;
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLCanvasElement>) => {
    if (!audioUrl) return;
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      togglePlay();
    } else if (e.key === 'ArrowRight' && effectiveDuration > 0) {
      e.preventDefault();
      seekToRatio((currentTime + 1) / effectiveDuration);
    } else if (e.key === 'ArrowLeft' && effectiveDuration > 0) {
      e.preventDefault();
      seekToRatio((currentTime - 1) / effectiveDuration);
    }
  };

  if (!audioUrl) return null;

  const badgeTone =
    variant === 'music'
      ? 'bg-teal-50 text-teal-700 border-teal-200'
      : 'bg-blue-50 text-[#1D4ED8] border-blue-200';
  const playBtnTone =
    variant === 'music'
      ? 'bg-teal-600 hover:bg-teal-700 text-white'
      : 'bg-[#2563EB] hover:bg-[#1D4ED8] text-white';

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-2.5 space-y-2">
      <audio
        ref={setAudioNode}
        src={audioUrl}
        preload="metadata"
        loop={isLooping}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
        }}
        onPlay={() => {
          setIsPlaying(true);
          onPlayStateChange?.(true);
        }}
        onPause={() => {
          setIsPlaying(false);
          onPlayStateChange?.(false);
        }}
        onEnded={() => {
          if (!isLooping) {
            setIsPlaying(false);
            setCurrentTime(0);
            onPlayStateChange?.(false);
          }
        }}
        className="hidden"
      />

      {/* Top Transport & Metadata Row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={togglePlay}
            className={`w-9 h-9 sm:w-7 sm:h-7 rounded-full flex items-center justify-center shrink-0 transition-colors cursor-pointer ${playBtnTone}`}
            aria-label={isPlaying ? `Pause ${label}` : `Play ${label}`}
            title={isPlaying ? 'Pause' : 'Play'}
          >
            {isPlaying ? (
              <Pause className="w-3.5 h-3.5" />
            ) : (
              <Play className="w-3.5 h-3.5 ml-0.5" />
            )}
          </button>

          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-semibold text-[#0B132B] truncate">{label}</span>
              <span
                className={`text-[10px] font-medium px-1.5 py-0.5 rounded border shrink-0 ${badgeTone}`}
              >
                {variant === 'music' ? 'BG Stem' : 'Voiceover'}
              </span>
            </div>
            {sublabel && (
              <div className="text-[10px] text-slate-500 truncate">{sublabel}</div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span className="text-[11px] font-mono text-slate-600 tabular-nums">
            {formatTimeMMSS(currentTime)} / {formatTimeMMSS(effectiveDuration)}
          </span>

          {variant === 'music' && (
            <button
              type="button"
              onClick={() => setIsLooping((prev) => !prev)}
              className={`p-2 sm:p-1 rounded border transition-colors cursor-pointer ${
                isLooping
                  ? 'bg-teal-50 border-teal-300 text-teal-700'
                  : 'bg-slate-50 border-slate-200 text-slate-500 hover:text-slate-700'
              }`}
              title={isLooping ? 'Loop enabled' : 'Loop disabled'}
              aria-label="Toggle loop"
              aria-pressed={isLooping}
            >
              <Repeat className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsMuted((prev) => !prev)}
            className={`p-2 sm:p-1 rounded border transition-colors cursor-pointer ${
              isMuted
                ? 'bg-rose-50 border-rose-200 text-rose-600'
                : 'bg-slate-50 border-slate-200 text-slate-600 hover:text-[#0B132B]'
            }`}
            title={isMuted ? 'Unmute track' : 'Mute track'}
            aria-label={isMuted ? `Unmute ${label}` : `Mute ${label}`}
            aria-pressed={isMuted}
          >
            {isMuted ? (
              <VolumeX className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
            ) : (
              <Volume2 className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
            )}
          </button>
        </div>
      </div>

      {/* Interactive Scrubbable Waveform Canvas */}
      <div
        ref={containerRef}
        className="relative w-full rounded-md bg-slate-50 border border-slate-200/80 px-1.5 py-1 select-none"
      >
        {loading && !waveform ? (
          <div
            style={{ height: canvasHeight }}
            className="w-full flex items-center justify-center text-[11px] text-slate-400"
          >
            Analyzing audio waveform...
          </div>
        ) : (
          <canvas
            ref={canvasRef}
            role="slider"
            tabIndex={0}
            aria-label={`${label} waveform scrubber`}
            aria-valuemin={0}
            aria-valuemax={Math.round(effectiveDuration)}
            aria-valuenow={Math.round(currentTime)}
            aria-valuetext={`${formatTimeMMSS(currentTime)} of ${formatTimeMMSS(effectiveDuration)}`}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={() => {
              if (!isDraggingRef.current) setHoverProgress(null);
            }}
            onKeyDown={handleKeyDown}
            style={{ width: '100%', height: canvasHeight }}
            className="block cursor-pointer touch-none focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30 rounded"
          />
        )}

        {hoverProgress !== null && effectiveDuration > 0 && (
          <div
            style={{
              left: `${Math.min(92, Math.max(8, hoverProgress * 100))}%`,
            }}
            className="pointer-events-none absolute top-1 -translate-x-1/2 px-1.5 py-0.5 rounded bg-[#0B132B]/90 text-[10px] font-mono text-white tabular-nums"
          >
            {formatTimeMMSS(hoverProgress * effectiveDuration)}
          </div>
        )}
      </div>
    </div>
  );
};
