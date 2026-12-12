import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { CarouselSlideData, WorkspaceVisualContext } from '../types/studio.ts';

interface CarouselCanvasProps {
  slides: CarouselSlideData[];
  activeIndex: number;
  onChangeIndex: (index: number) => void;
  aspect: '4:5' | '1:1';
  brandContext: WorkspaceVisualContext;
}

function resolveHostImage(
  poseKey: string | undefined,
  brandContext: WorkspaceVisualContext,
): string | null {
  if (!poseKey || poseKey === 'none') return null;
  if (poseKey === 'narrator_avatar') return brandContext.narratorAvatarUrl || null;
  return brandContext.characterPoseMap?.[poseKey] || brandContext.narratorAvatarUrl || null;
}

export const CarouselCanvas: React.FC<CarouselCanvasProps> = ({
  slides,
  activeIndex,
  onChangeIndex,
  aspect,
  brandContext,
}) => {
  const safeIndex = Math.min(Math.max(0, activeIndex), Math.max(0, slides.length - 1));
  const slide = slides[safeIndex];

  if (!slide) {
    return (
      <div className="w-full aspect-[4/5] rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center text-sm text-slate-500">
        No slides in this blueprint yet.
      </div>
    );
  }

  const primaryColor = brandContext.primaryColor || '#2563EB';
  const darkColor = brandContext.darkColor || '#0B132B';
  const brandName = brandContext.name || 'Brand';
  const initials = brandName.slice(0, 2).toUpperCase();

  const isDark = slide.template === 'hook_cover' || slide.template === 'cta_card';
  const hostPoseUrl = resolveHostImage(slide.makPose, brandContext);

  return (
    <div className="flex flex-col gap-3 w-full">
      {/* Slide Frame */}
      <div
        className={`relative w-full overflow-hidden rounded-xl border transition-colors ${
          aspect === '1:1' ? 'aspect-square' : 'aspect-[4/5]'
        } ${isDark ? 'text-white border-white/15' : 'bg-white border-slate-200'}`}
        style={{
          backgroundColor: isDark ? darkColor : '#FFFFFF',
          color: isDark ? '#FFFFFF' : darkColor,
        }}
      >
        <div className="absolute inset-0 p-6 flex flex-col justify-between">
          {/* Top Brand Bar */}
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5 min-w-0">
              {brandContext.logoUrl ? (
                <img
                  src={brandContext.logoUrl}
                  alt={brandName}
                  className="w-7 h-7 rounded-lg object-contain bg-white border border-slate-200 p-0.5 shrink-0"
                />
              ) : (
                <div
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-white font-display font-bold text-[11px] shrink-0"
                  style={{ backgroundColor: primaryColor }}
                >
                  {initials}
                </div>
              )}
              <span
                className="font-display font-bold text-sm tracking-tight truncate"
                style={{ color: isDark ? '#FFFFFF' : darkColor }}
              >
                {brandName}
              </span>
            </div>
            <span
              className={`font-mono text-xs tabular-nums shrink-0 ${
                isDark ? 'text-slate-400' : 'text-slate-500'
              }`}
            >
              {String(safeIndex + 1).padStart(2, '0')} / {String(slides.length).padStart(2, '0')}
            </span>
          </div>

          {/* Main Slide Body by Template */}
          <div className="flex-1 flex flex-col justify-center gap-3.5 my-3 min-h-0">
            <div
              className="text-xs font-semibold tracking-wide"
              style={{ color: isDark ? '#93C5FD' : primaryColor }}
            >
              {slide.eyebrow}
            </div>

            <h3
              className={`font-display font-bold leading-tight tracking-tight ${
                slide.template === 'hook_cover' || slide.template === 'cta_card'
                  ? 'text-2xl sm:text-[26px]'
                  : 'text-xl'
              }`}
              style={{ color: isDark ? '#FFFFFF' : darkColor }}
            >
              {slide.headline}
            </h3>

            {slide.body && (
              <p
                className={`text-xs sm:text-[13px] leading-relaxed ${
                  isDark ? 'text-slate-300' : 'text-slate-600'
                }`}
              >
                {slide.body}
              </p>
            )}

            {/* Annotated Visual Frame */}
            {slide.uiImageUrl && (
              <div className="relative w-full flex-1 min-h-[150px] max-h-[220px] rounded-lg border border-slate-200 bg-slate-50 overflow-hidden">
                <img
                  src={slide.uiImageUrl}
                  alt={slide.headline}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain bg-white"
                />
                {slide.highlightBox && (
                  <div
                    className="absolute border-2 rounded-md pointer-events-none"
                    style={{
                      left: `${slide.highlightBox.x}%`,
                      top: `${slide.highlightBox.y}%`,
                      width: `${slide.highlightBox.width}%`,
                      height: `${slide.highlightBox.height}%`,
                      borderColor: primaryColor,
                      backgroundColor: `${primaryColor}1A`,
                    }}
                  >
                    {slide.highlightBox.label && (
                      <span
                        className="absolute -top-5 left-0 text-white text-[10px] font-semibold px-1.5 py-0.5 rounded whitespace-nowrap"
                        style={{ backgroundColor: primaryColor }}
                      >
                        {slide.highlightBox.label}
                      </span>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Structured Bullet Points */}
            {slide.bulletPoints && slide.bulletPoints.length > 0 && (
              <ul className="space-y-2 mt-1">
                {slide.bulletPoints.slice(0, 4).map((point, idx) => (
                  <li
                    key={idx}
                    className={`flex items-start gap-2.5 text-xs leading-snug ${
                      isDark ? 'text-slate-200' : 'text-slate-700'
                    }`}
                  >
                    <span
                      className="font-mono text-[11px] font-semibold mt-0.5 shrink-0"
                      style={{ color: isDark ? '#93C5FD' : primaryColor }}
                    >
                      0{idx + 1}
                    </span>
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            )}

            {/* CTA Button Preview */}
            {slide.template === 'cta_card' && (
              <div className="mt-2">
                <span
                  className="inline-block text-white font-display font-semibold text-xs px-4 py-2.5 rounded-lg"
                  style={{ backgroundColor: primaryColor }}
                >
                  {slide.ctaText || brandContext.defaultCta || `Visit ${brandName}`}
                </span>
              </div>
            )}
          </div>

          {/* Bottom Brand Footer + Optional Host Overlay */}
          <div
            className={`flex items-end justify-between pt-3 border-t ${
              isDark ? 'border-white/10' : 'border-slate-100'
            }`}
          >
            <div className="text-[11px] text-slate-400 truncate pr-2">
              {slide.template === 'cta_card'
                ? brandContext.tagline || brandContext.websiteUrl || brandName
                : brandContext.websiteUrl || brandContext.tagline || brandName}
            </div>
            {hostPoseUrl && (
              <div
                className={`w-14 h-14 rounded-xl overflow-hidden bg-white p-1 shrink-0 border ${
                  isDark ? 'border-white/25' : 'border-slate-200'
                }`}
              >
                <img
                  src={hostPoseUrl}
                  alt={brandContext.narratorName || 'Host'}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain"
                />
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Carousel Controls */}
      {slides.length > 1 && (
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onChangeIndex(Math.max(0, safeIndex - 1))}
            disabled={safeIndex === 0}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40 transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            Prev
          </button>

          <div className="flex items-center gap-1.5 overflow-x-auto">
            {slides.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                onClick={() => onChangeIndex(idx)}
                className={`px-2 py-1 text-xs font-mono tabular-nums rounded-md transition-colors cursor-pointer ${
                  idx === safeIndex
                    ? 'text-white font-semibold'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
                style={idx === safeIndex ? { backgroundColor: primaryColor } : undefined}
              >
                {idx + 1}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => onChangeIndex(Math.min(slides.length - 1, safeIndex + 1))}
            disabled={safeIndex === slides.length - 1}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40 transition-colors cursor-pointer"
          >
            Next
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
};
