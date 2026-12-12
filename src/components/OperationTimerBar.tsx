import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Clock, Loader2 } from 'lucide-react';
import {
  type OperationKind,
  computeLiveEta,
  formatDurationCompact,
  formatEtaLabel,
  getCalibratedEstimateMs,
  recordOperationDuration,
} from '../lib/operationTimer.ts';

export interface ActiveOperationState {
  id: string;
  kind: OperationKind;
  label: string;
  stage?: string;
  startedAt: number;
  estimatedTotalMs: number;
  /** Determinate progress from 0 to 1 when known */
  progressRatio?: number | null;
  /** Exact remaining milliseconds when directly measurable (e.g. real-time video encoding) */
  exactRemainingMs?: number | null;
}

export interface CompletedOperationState {
  label: string;
  durationMs: number;
  finishedAt: number;
}

/**
 * Hook that manages a live operation timer (start, updateStage/Progress, finish, clear)
 * with automatic duration calibration for accurate future ETAs.
 */
export function useOperationTimer() {
  const [activeOp, setActiveOp] = useState<ActiveOperationState | null>(null);
  const [lastCompleted, setLastCompleted] = useState<CompletedOperationState | null>(null);
  const activeOpRef = useRef<ActiveOperationState | null>(null);

  const start = useCallback(
    (
      kind: OperationKind,
      label: string,
      opts?: { estimatedTotalMs?: number; stage?: string; progressRatio?: number | null },
    ) => {
      const startedAt = performance.now();
      const estimatedTotalMs = getCalibratedEstimateMs(kind, opts?.estimatedTotalMs);
      const id = `${kind}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const next: ActiveOperationState = {
        id,
        kind,
        label,
        stage: opts?.stage,
        startedAt,
        estimatedTotalMs,
        progressRatio: opts?.progressRatio ?? null,
        exactRemainingMs: null,
      };
      activeOpRef.current = next;
      setLastCompleted(null);
      setActiveOp(next);
      return { id, startedAt };
    },
    [],
  );

  const update = useCallback(
    (patch: {
      label?: string;
      stage?: string;
      progressRatio?: number | null;
      exactRemainingMs?: number | null;
      estimatedTotalMs?: number;
    }) => {
      setActiveOp((prev) => {
        if (!prev) return prev;
        const next = { ...prev, ...patch };
        activeOpRef.current = next;
        return next;
      });
    },
    [],
  );

  const finish = useCallback((completedLabel?: string) => {
    const current = activeOpRef.current;
    activeOpRef.current = null;
    setActiveOp(null);
    if (!current) return 0;
    const finalDurationMs = Math.max(10, Math.round(performance.now() - current.startedAt));
    recordOperationDuration(current.kind, finalDurationMs);
    setLastCompleted({
      label: completedLabel || current.label,
      durationMs: finalDurationMs,
      finishedAt: Date.now(),
    });
    return finalDurationMs;
  }, []);

  const clear = useCallback(() => {
    activeOpRef.current = null;
    setActiveOp(null);
  }, []);

  return useMemo(
    () => ({
      activeOp,
      lastCompleted,
      start,
      update,
      finish,
      clear,
    }),
    [activeOp, lastCompleted, start, update, finish, clear],
  );
}

interface OperationTimerBarProps {
  operation: ActiveOperationState | null;
  completed?: CompletedOperationState | null;
  compact?: boolean;
  className?: string;
  tone?: 'blue' | 'teal' | 'slate';
}

export const OperationTimerBar: React.FC<OperationTimerBarProps> = ({
  operation,
  completed,
  compact = false,
  className = '',
  tone = 'blue',
}) => {
  const [now, setNow] = useState<number>(() => performance.now());

  useEffect(() => {
    if (!operation) return;
    setNow(performance.now());
    const timer = window.setInterval(() => {
      setNow(performance.now());
    }, 100);
    return () => window.clearInterval(timer);
  }, [operation]);

  if (!operation && !completed) return null;

  if (!operation && completed) {
    return (
      <div
        className={`flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/75 px-3 py-1.5 text-xs text-emerald-800 ${className}`}
        role="status"
      >
        <span className="inline-flex items-center gap-1.5 font-medium truncate">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          <span className="truncate">{completed.label}</span>
        </span>
        <span className="font-mono text-[11px] font-semibold tabular-nums shrink-0">
          Done in {formatDurationCompact(completed.durationMs)}
        </span>
      </div>
    );
  }

  if (!operation) return null;

  const eta = computeLiveEta({
    elapsedMs: Math.max(0, now - operation.startedAt),
    estimatedTotalMs: operation.estimatedTotalMs,
    progressRatio: operation.progressRatio,
    exactRemainingMs: operation.exactRemainingMs,
  });

  const barColors =
    tone === 'teal'
      ? {
          wrap: 'border-teal-200 bg-teal-50/70 text-teal-950',
          bar: 'bg-teal-600',
          track: 'bg-teal-100',
          accent: 'text-teal-700',
          spinner: 'text-teal-600',
        }
      : tone === 'slate'
        ? {
            wrap: 'border-slate-200 bg-slate-50 text-[#0B132B]',
            bar: 'bg-[#0B132B]',
            track: 'bg-slate-200',
            accent: 'text-slate-700',
            spinner: 'text-[#0B132B]',
          }
        : {
            wrap: 'border-blue-200 bg-blue-50/75 text-[#0B132B]',
            bar: 'bg-[#2563EB]',
            track: 'bg-blue-100',
            accent: 'text-[#1D4ED8]',
            spinner: 'text-[#2563EB]',
          };

  return (
    <div
      className={`rounded-xl border ${barColors.wrap} ${compact ? 'px-3 py-2 space-y-1.5' : 'px-3.5 py-2.5 space-y-2'} ${className}`}
      role="status"
      aria-live="polite"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Loader2 className={`w-3.5 h-3.5 animate-spin shrink-0 ${barColors.spinner}`} />
          <div className="min-w-0">
            <span className="text-xs font-semibold truncate block">{operation.label}</span>
            {operation.stage && (
              <span className="text-[11px] text-slate-600 truncate block">{operation.stage}</span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2.5 text-[11px] font-mono tabular-nums shrink-0">
          <span className="inline-flex items-center gap-1 text-slate-600" title="Elapsed time">
            <Clock className="w-3 h-3" />
            {formatDurationCompact(eta.elapsedMs)}
          </span>
          <span className="text-slate-300">|</span>
          <span className={`font-semibold ${barColors.accent}`} title="Estimated time remaining">
            {formatEtaLabel(eta.remainingMs, eta.isOvertime)}
          </span>
          <span className="font-semibold text-[#0B132B] min-w-[32px] text-right">
            {eta.progressPercent}%
          </span>
        </div>
      </div>

      <div className={`w-full h-1.5 rounded-full overflow-hidden ${barColors.track}`}>
        <div
          className={`h-full rounded-full transition-all duration-150 ${barColors.bar}`}
          style={{ width: `${Math.max(3, eta.progressPercent)}%` }}
        />
      </div>
    </div>
  );
};
