/**
 * Adaptive Real-Time Operation Timer & ETA Estimator
 *
 * Provides accurate wall-clock elapsed timing and self-calibrating ETA
 * calculations for every async workflow in Social Studio:
 * - AI generation (blueprints, voiceovers, voice auditions, trends, hooks)
 * - Media rendering & export (video reels, carousels, single posts, ZIP packs)
 * - URL & social account extraction (brand identity, public social posts)
 * - File uploads & downloads (voice, music, brand vault assets, media downloads)
 */

export type OperationKind =
  | 'generate_blueprint'
  | 'generate_voiceover'
  | 'voice_audition'
  | 'render_reel'
  | 'export_carousel_zip'
  | 'export_slide_png'
  | 'export_workspace_zip'
  | 'extract_brand_url'
  | 'extract_social_account'
  | 'upload_file'
  | 'download_file'
  | 'analyze_performance'
  | 'remix_hooks'
  | 'publish_social';

const DEFAULT_ESTIMATES_MS: Record<OperationKind, number> = {
  generate_blueprint: 7500,
  generate_voiceover: 4500,
  voice_audition: 3200,
  render_reel: 12000,
  export_carousel_zip: 2400,
  export_slide_png: 750,
  export_workspace_zip: 3000,
  extract_brand_url: 5200,
  extract_social_account: 7200,
  upload_file: 1200,
  download_file: 650,
  analyze_performance: 4200,
  remix_hooks: 4800,
  publish_social: 2500,
};

const STORAGE_KEY = 'social_studio_op_timings_v1';

type TimingMemory = Partial<Record<OperationKind, { avgMs: number; samples: number }>>;

function readTimingMemory(): TimingMemory {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeTimingMemory(mem: TimingMemory): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(mem));
  } catch {
    // Ignore storage quota / private mode restrictions
  }
}

/**
 * Returns a calibrated baseline duration in milliseconds for an operation,
 * optionally scaled by workload size (e.g., video seconds, slide count, or file bytes).
 */
export function getCalibratedEstimateMs(
  kind: OperationKind,
  overrideMs?: number,
): number {
  if (typeof overrideMs === 'number' && Number.isFinite(overrideMs) && overrideMs > 100) {
    return Math.round(overrideMs);
  }
  const mem = readTimingMemory();
  const entry = mem[kind];
  if (entry && entry.samples > 0 && Number.isFinite(entry.avgMs) && entry.avgMs > 100) {
    return Math.round(entry.avgMs);
  }
  return DEFAULT_ESTIMATES_MS[kind] ?? 5000;
}

/**
 * Records actual measured duration into an exponential moving average so
 * future ETA estimates self-calibrate to real device & API speed.
 */
export function recordOperationDuration(kind: OperationKind, elapsedMs: number): void {
  if (!Number.isFinite(elapsedMs) || elapsedMs < 50 || elapsedMs > 300_000) return;
  const mem = readTimingMemory();
  const prev = mem[kind];
  if (!prev || prev.samples <= 0) {
    mem[kind] = { avgMs: Math.round(elapsedMs), samples: 1 };
  } else {
    // Weight recent measurements higher (alpha = 0.45) for responsive accuracy
    const nextAvg = prev.avgMs * 0.55 + elapsedMs * 0.45;
    mem[kind] = { avgMs: Math.round(nextAvg), samples: Math.min(20, prev.samples + 1) };
  }
  writeTimingMemory(mem);
}

export interface EtaCalculationInput {
  elapsedMs: number;
  /** Baseline estimated total duration in ms (used before progress converges or for indeterminate tasks) */
  estimatedTotalMs: number;
  /** Optional known progress ratio from 0 to 1 (e.g., frames rendered, bytes uploaded, slides exported) */
  progressRatio?: number | null;
  /** Optional exact remaining milliseconds if directly known (e.g. real-time MediaRecorder duration) */
  exactRemainingMs?: number | null;
}

export interface EtaSnapshot {
  elapsedMs: number;
  remainingMs: number;
  estimatedTotalMs: number;
  progressPercent: number;
  isOvertime: boolean;
}

/**
 * Computes an accurate live ETA snapshot by blending real observed velocity
 * (when progressRatio is provided) with the calibrated prior estimate.
 */
export function computeLiveEta(input: EtaCalculationInput): EtaSnapshot {
  const elapsedMs = Math.max(0, input.elapsedMs);
  const priorTotalMs = Math.max(250, input.estimatedTotalMs);

  // 1. Direct exact remaining time (e.g. real-time video encoding clock)
  if (
    typeof input.exactRemainingMs === 'number' &&
    Number.isFinite(input.exactRemainingMs) &&
    input.exactRemainingMs >= 0
  ) {
    const remainingMs = Math.max(0, input.exactRemainingMs);
    const totalMs = Math.max(elapsedMs + remainingMs, 100);
    const pct =
      typeof input.progressRatio === 'number'
        ? Math.min(100, Math.max(0, Math.round(input.progressRatio * 100)))
        : Math.min(99, Math.round((elapsedMs / totalMs) * 100));
    return {
      elapsedMs,
      remainingMs,
      estimatedTotalMs: totalMs,
      progressPercent: pct,
      isOvertime: false,
    };
  }

  // 2. Determinate progress (e.g. slide 3/6, upload 48%, ZIP compression 72%)
  if (
    typeof input.progressRatio === 'number' &&
    Number.isFinite(input.progressRatio) &&
    input.progressRatio > 0
  ) {
    const p = Math.min(1, Math.max(0, input.progressRatio));
    if (p >= 0.999) {
      return {
        elapsedMs,
        remainingMs: 0,
        estimatedTotalMs: Math.max(elapsedMs, 100),
        progressPercent: 100,
        isOvertime: false,
      };
    }

    // Observed velocity estimate: elapsed / p = projected total
    const velocityTotalMs = elapsedMs > 180 ? elapsedMs / p : priorTotalMs;
    // Smoothly shift confidence from prior to live velocity as progress climbs from 0% -> 25%
    const velocityWeight = Math.min(0.92, Math.max(0, (p - 0.03) / 0.25));
    const blendedTotalMs = priorTotalMs * (1 - velocityWeight) + velocityTotalMs * velocityWeight;
    const remainingMs = Math.max(0, blendedTotalMs - elapsedMs);

    return {
      elapsedMs,
      remainingMs,
      estimatedTotalMs: Math.max(elapsedMs + remainingMs, 100),
      progressPercent: Math.min(99, Math.max(1, Math.round(p * 100))),
      isOvertime: false,
    };
  }

  // 3. Indeterminate / streaming operation (AI API, URL fetch, social extraction)
  if (elapsedMs < priorTotalMs * 0.92) {
    const remainingMs = Math.max(200, priorTotalMs - elapsedMs);
    const pct = Math.min(92, Math.max(4, Math.round((elapsedMs / priorTotalMs) * 100)));
    return {
      elapsedMs,
      remainingMs,
      estimatedTotalMs: priorTotalMs,
      progressPercent: pct,
      isOvertime: false,
    };
  }

  // Soft adaptive extension if an API call takes longer than historical average
  // (avoids freezing at "0s left" while giving realistic small remaining window)
  const overtimeMs = elapsedMs - priorTotalMs * 0.92;
  const softRemainingMs = Math.max(1000, Math.round(1800 + Math.min(4000, overtimeMs * 0.22)));
  const asymptoticPct = Math.min(97, Math.round(92 + 5 * (1 - Math.exp(-overtimeMs / 8000))));
  return {
    elapsedMs,
    remainingMs: softRemainingMs,
    estimatedTotalMs: elapsedMs + softRemainingMs,
    progressPercent: asymptoticPct,
    isOvertime: true,
  };
}

/**
 * Formats milliseconds into crisp human-readable clock strings (e.g. "0.8s", "4.2s", "1m 12s").
 */
export function formatDurationCompact(ms: number, decimals = 1): string {
  const safe = Math.max(0, Number.isFinite(ms) ? ms : 0);
  if (safe < 1000) {
    return `${(safe / 1000).toFixed(decimals)}s`;
  }
  const totalSec = safe / 1000;
  if (totalSec < 60) {
    return `${totalSec.toFixed(decimals)}s`;
  }
  const mins = Math.floor(totalSec / 60);
  const remSec = Math.round(totalSec - mins * 60);
  return `${mins}m ${String(remSec).padStart(2, '0')}s`;
}

/**
 * Formats ETA remaining clearly ("<1s left", "~4s left", "~1m 05s left").
 */
export function formatEtaLabel(remainingMs: number, isOvertime = false): string {
  const safe = Math.max(0, Number.isFinite(remainingMs) ? remainingMs : 0);
  if (safe <= 250) return 'Finishing...';
  if (safe < 1000) return isOvertime ? 'Finishing (<1s)...' : '<1s left';
  const sec = Math.ceil(safe / 1000);
  if (sec < 60) {
    return isOvertime ? `Finishing (~${sec}s)...` : `~${sec}s left`;
  }
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return `~${mins}m ${String(rem).padStart(2, '0')}s left`;
}

/**
 * Reads a File as a Data URL while emitting accurate real-time byte progress
 * for upload timers & ETAs.
 */
export function readFileAsDataUrlWithProgress(
  file: File,
  onProgress?: (ratio: number, loadedBytes: number, totalBytes: number) => void,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onprogress = (evt) => {
      if (evt.lengthComputable && evt.total > 0) {
        onProgress?.(Math.min(1, evt.loaded / evt.total), evt.loaded, evt.total);
      }
    };
    reader.onload = () => {
      onProgress?.(1, file.size, file.size);
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to read file as data URL.'));
      }
    };
    reader.onerror = () => reject(new Error('File reading failed.'));
    reader.readAsDataURL(file);
  });
}
