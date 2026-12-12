import React, { useEffect, useState } from 'react';
import { Check, Gauge, Sparkles, Wand2 } from 'lucide-react';
import type {
  ContentProject,
  OptimizationTip,
  PerformancePrediction,
  SocialPlatform,
} from '../types/studio.ts';
import { authFetch } from '../lib/firebase.ts';
import { OperationTimerBar, useOperationTimer } from './OperationTimerBar.tsx';

interface PerformancePredictorPanelProps {
  project: ContentProject;
  defaultPlatform: SocialPlatform;
  onApplyTip: (tip: OptimizationTip) => void;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}

const PLATFORMS: SocialPlatform[] = ['Instagram', 'LinkedIn', 'X', 'Facebook'];

function getScoreTier(score: number): { label: string; colorClass: string } {
  if (score >= 82) return { label: 'High Potential', colorClass: 'text-emerald-700' };
  if (score >= 66) return { label: 'Solid Baseline', colorClass: 'text-[#2563EB]' };
  return { label: 'Needs Polish', colorClass: 'text-amber-700' };
}

export const PerformancePredictorPanel: React.FC<PerformancePredictorPanelProps> = ({
  project,
  defaultPlatform,
  onApplyTip,
  onNotify,
}) => {
  const [platform, setPlatform] = useState<SocialPlatform>(defaultPlatform);
  const [predictions, setPredictions] = useState<PerformancePrediction[]>([]);
  const [loading, setLoading] = useState(false);
  const [appliedTipIdx, setAppliedTipIdx] = useState<number | null>(null);
  const predictTimer = useOperationTimer();

  useEffect(() => {
    setPlatform(defaultPlatform);
  }, [defaultPlatform]);

  useEffect(() => {
    let active = true;
    setPredictions([]);
    setAppliedTipIdx(null);

    authFetch(`/api/studio/predictions/${project.id}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !Array.isArray(data?.predictions)) return;
        setPredictions(data.predictions as PerformancePrediction[]);
      })
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, [project.id]);

  const prediction =
    predictions.find((p) => p.platform === platform) ?? predictions[0] ?? null;

  const handlePredict = async () => {
    setLoading(true);
    setAppliedTipIdx(null);
    predictTimer.start('analyze_performance', `Forecasting ${platform} Performance`, {
      stage: 'Scoring hook retention, caption clarity & persona alignment...',
    });
    try {
      const res = await authFetch('/api/studio/predict', {
        method: 'POST',
        body: JSON.stringify({
          projectId: project.id,
          platform,
          blueprintOverride: project.blueprintJson,
          socialCopyOverride: project.socialCopy,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Prediction failed.');
      const nextPred = data.prediction as PerformancePrediction;
      setPredictions((prev) => [nextPred, ...prev.filter((p) => p.id !== nextPred.id)]);
      predictTimer.finish(`${platform} forecast ready (${nextPred.engagementScore}/100)`);
      onNotify(`Engagement forecast generated for ${platform}.`);
    } catch (err) {
      predictTimer.clear();
      onNotify(err instanceof Error ? err.message : 'Prediction failed.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const tier = prediction ? getScoreTier(prediction.engagementScore) : null;

  return (
    <div className="p-5 rounded-xl border border-slate-200 bg-white space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <Gauge className="w-4 h-4 text-[#2563EB]" />
            <h3 className="font-display text-sm font-bold text-[#0B132B]">
              Pre-Publish Performance Predictor
            </h3>
          </div>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Benchmarks your live blueprint &amp; copy against historical analytics
          </p>
        </div>

        <button
          type="button"
          onClick={handlePredict}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0B132B] hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
        >
          <Sparkles className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          {loading ? 'Analyzing...' : prediction ? 'Re-Score' : 'Predict Score'}
        </button>
      </div>

      {/* Platform Selector */}
      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
        {PLATFORMS.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => setPlatform(p)}
            className={`flex-1 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              platform === p
                ? 'bg-white text-[#0B132B] shadow-xs'
                : 'text-slate-600 hover:text-[#0B132B]'
            }`}
          >
            {p}
          </button>
        ))}
      </div>

      {(predictTimer.activeOp || predictTimer.lastCompleted) && (
        <OperationTimerBar
          operation={predictTimer.activeOp}
          completed={predictTimer.lastCompleted}
          compact
          tone="slate"
        />
      )}

      {prediction ? (
        <div className="space-y-4 pt-1">
          {/* Score & Ranges */}
          <div className="flex items-baseline justify-between gap-4 pb-3 border-b border-slate-100">
            <div>
              <div className="text-[11px] text-slate-500">
                Estimated Engagement · {prediction.confidenceLevel} Confidence
              </div>
              <div className="flex items-baseline gap-2.5 mt-0.5">
                <span className="font-mono text-3xl font-bold tabular-nums text-[#0B132B]">
                  {prediction.engagementScore}
                </span>
                <span className="font-mono text-xs text-slate-400">/ 100</span>
                {tier && (
                  <span className={`text-xs font-semibold ${tier.colorClass}`}>
                    {tier.label}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3 text-xs">
            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
              <div className="text-[11px] text-slate-500">Est. Views</div>
              <div className="font-mono font-semibold tabular-nums text-[#0B132B] mt-0.5">
                {prediction.estimatedViewsRange}
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
              <div className="text-[11px] text-slate-500">Est. Saves</div>
              <div className="font-mono font-semibold tabular-nums text-[#2563EB] mt-0.5">
                {prediction.estimatedSavesRange}
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
              <div className="text-[11px] text-slate-500">Est. Clicks</div>
              <div className="font-mono font-semibold tabular-nums text-[#0B132B] mt-0.5">
                {prediction.estimatedClicksRange}
              </div>
            </div>
          </div>

          {/* Historical Benchmark */}
          <p className="text-xs text-slate-600 leading-relaxed">
            {prediction.historicalBenchmarkSummary}
          </p>

          {/* Strengths */}
          {prediction.strengths.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-500">
                What Works Well
              </div>
              <ul className="space-y-1 text-xs text-slate-700">
                {prediction.strengths.map((s, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="font-mono text-[11px] text-[#2563EB] mt-0.5">
                      0{idx + 1}
                    </span>
                    <span>{s}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Actionable Optimization Tips */}
          {prediction.optimizationTips.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-slate-100">
              <div className="text-[11px] font-semibold text-slate-500">
                Pre-Publish Optimization Tips
              </div>
              <div className="space-y-2">
                {prediction.optimizationTips.map((tip, idx) => (
                  <div
                    key={idx}
                    className="p-3 rounded-lg bg-slate-50 border border-slate-200/80 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                      <span className="capitalize font-medium text-[#0B132B]">
                        {tip.category.replace('_', ' ')} · {tip.impact} impact
                      </span>
                      {tip.suggestedReplacement && tip.targetField && (
                        <button
                          type="button"
                          onClick={() => {
                            onApplyTip(tip);
                            setAppliedTipIdx(idx);
                          }}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#2563EB] hover:text-[#1D4ED8] cursor-pointer whitespace-nowrap"
                        >
                          {appliedTipIdx === idx ? (
                            <>
                              <Check className="w-3 h-3" />
                              Applied
                            </>
                          ) : (
                            <>
                              <Wand2 className="w-3 h-3" />
                              Apply Tip
                            </>
                          )}
                        </button>
                      )}
                    </div>
                    <p className="text-xs text-slate-700 leading-snug">
                      {tip.suggestion}
                    </p>
                    {tip.suggestedReplacement && (
                      <div className="text-[11px] text-slate-600 bg-white border border-slate-200 rounded-md px-2.5 py-1.5">
                        &ldquo;{tip.suggestedReplacement}&rdquo;
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="p-4 rounded-lg bg-slate-50 border border-slate-100 text-xs text-slate-600">
          Run the predictor before publishing to get a calibrated engagement score, projected views/saves, and 1-click copy or hook improvements benchmarked against your analytics history.
        </div>
      )}
    </div>
  );
};
