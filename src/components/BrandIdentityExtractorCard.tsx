import React, { useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Check,
  FileText,
  Globe,
  Image as ImageIcon,
  Loader2,
  Lock,
  Palette,
  Sparkles,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import type { ExtractedBrandIdentity } from '../types/studio.ts';
import { HttpsUrlInput } from './HttpsUrlInput.tsx';
import { OperationTimerBar, useOperationTimer } from './OperationTimerBar.tsx';
import { readFileAsDataUrlWithProgress } from '../lib/operationTimer.ts';

export interface ApplyExtractedOptions {
  applyColorsAndLogo: boolean;
  applyIdentityAndContext: boolean;
  applyVoiceAndGuardrails: boolean;
  applyPersonasAndPillars: boolean;
  useUploadedImageAsLogo: boolean;
  uploadedImageDataUrl?: string | null;
  saveImmediately?: boolean;
}

interface BrandIdentityExtractorCardProps {
  apiFetch: <T>(url: string, init?: RequestInit) => Promise<T>;
  onApplyExtracted: (
    extracted: ExtractedBrandIdentity,
    options: ApplyExtractedOptions,
  ) => void | Promise<void>;
  savingWorkspace?: boolean;
}

type ExtractMode = 'website' | 'image' | 'pdf';

const MAX_FILE_BYTES = 10 * 1024 * 1024;

const SPRING_SOFT = { type: 'spring' as const, stiffness: 380, damping: 30, mass: 0.85 };

export const BrandIdentityExtractorCard: React.FC<BrandIdentityExtractorCardProps> = ({
  apiFetch,
  onApplyExtracted,
  savingWorkspace = false,
}) => {
  const [mode, setMode] = useState<ExtractMode>('website');
  const [websiteInput, setWebsiteInput] = useState('');
  const [selectedFile, setSelectedFile] = useState<{
    name: string;
    mimeType: string;
    size: number;
    dataUrl: string;
  } | null>(null);
  const [extracting, setExtracting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ExtractedBrandIdentity | null>(null);
  const [logoImgFailed, setLogoImgFailed] = useState(false);
  const opTimer = useOperationTimer();

  // Selective apply checkboxes
  const [applyColorsAndLogo, setApplyColorsAndLogo] = useState(true);
  const [applyIdentityAndContext, setApplyIdentityAndContext] = useState(true);
  const [applyVoiceAndGuardrails, setApplyVoiceAndGuardrails] = useState(true);
  const [applyPersonasAndPillars, setApplyPersonasAndPillars] = useState(true);
  const [useUploadedImageAsLogo, setUseUploadedImageAsLogo] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const validateHttpsWebsiteUrl = (raw: string): string | null => {
    const trimmed = raw.trim();
    if (!trimmed) {
      return 'Enter a secure HTTPS website URL (e.g. https://yourbrand.com).';
    }
    if (!/^https:\/\//i.test(trimmed)) {
      return 'Only secure HTTPS links starting with https:// are accepted.';
    }
    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      return 'Enter a valid HTTPS website URL (e.g. https://yourbrand.com).';
    }
    if (parsed.protocol !== 'https:' || !parsed.hostname || !parsed.hostname.includes('.')) {
      return 'Enter a valid public HTTPS website URL (e.g. https://yourbrand.com).';
    }
    if (parsed.port && parsed.port !== '443') {
      return 'Custom ports are not allowed for website extraction.';
    }
    if (parsed.username || parsed.password) {
      return 'Website URLs with embedded credentials are not allowed.';
    }
    return null;
  };

  const trimmedWebsite = websiteInput.trim();

  const handleModeSwitch = (next: ExtractMode) => {
    setMode(next);
    setError(null);
    if (next !== 'website') {
      setSelectedFile(null);
    }
  };

  const handleFilePicked = async (file: File | null | undefined) => {
    if (!file) return;
    setError(null);
    const isPdf =
      file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    const isImage = /^image\/(png|jpeg|jpg|webp|gif)$/i.test(file.type);

    if (mode === 'pdf' && !isPdf) {
      setError('Please upload a PDF document (.pdf).');
      return;
    }
    if (mode === 'image' && !isImage) {
      setError('Please upload a PNG, JPG, WebP, or GIF image.');
      return;
    }

    if (file.size > MAX_FILE_BYTES) {
      setError('File must be under 10 MB.');
      return;
    }

    opTimer.start('upload_file', `Uploading "${file.name}"`, {
      estimatedTotalMs: Math.max(400, Math.round((file.size / (1024 * 1024)) * 380)),
      stage: `Reading ${(file.size / 1024).toFixed(0)} KB ${isPdf ? 'PDF' : 'image'}...`,
      progressRatio: 0.08,
    });
    try {
      const dataUrl = await readFileAsDataUrlWithProgress(file, (ratio) => {
        opTimer.update({
          progressRatio: ratio,
          stage: `Uploaded ${Math.round(ratio * 100)}% of ${file.name}`,
        });
      });
      setSelectedFile({
        name: file.name,
        mimeType: isPdf ? 'application/pdf' : file.type,
        size: file.size,
        dataUrl,
      });
      opTimer.finish(`Uploaded "${file.name}"`);
    } catch (err) {
      opTimer.clear();
      setError(err instanceof Error ? err.message : 'Failed to load file.');
    }
  };

  const handleExtract = async () => {
    setError(null);
    if (mode === 'website') {
      const validationErr = validateHttpsWebsiteUrl(websiteInput);
      if (validationErr) {
        setError(validationErr);
        return;
      }
    } else if (!selectedFile) {
      setError(
        mode === 'pdf'
          ? 'Select a PDF brand deck, brochure, or one-pager first.'
          : 'Select a brand screenshot, logo, or visual image first.',
      );
      return;
    }

    setExtracting(true);
    opTimer.start(
      'extract_brand_url',
      mode === 'website'
        ? 'Extracting Brand Identity from Website'
        : mode === 'pdf'
          ? `Extracting Brand Identity from PDF "${selectedFile!.name}"`
          : `Extracting Brand Identity from Image "${selectedFile!.name}"`,
      {
        stage:
          mode === 'website'
            ? 'Fetching HTML/CSS palette tokens, logo, tagline & brand voice...'
            : 'Sampling palette colors, brand context, personas & guardrails...',
      },
    );
    try {
      const payload =
        mode === 'website'
          ? { sourceType: 'website', websiteUrl: websiteInput.trim() }
          : {
              sourceType: mode,
              fileDataUrl: selectedFile!.dataUrl,
              fileName: selectedFile!.name,
            };

      const res = await apiFetch<{ extracted: ExtractedBrandIdentity }>(
        '/api/workspaces/extract-brand',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        },
      );

      setLogoImgFailed(false);
      setResult(res.extracted);
      setApplyColorsAndLogo(true);
      setApplyIdentityAndContext(true);
      setApplyVoiceAndGuardrails(true);
      setApplyPersonasAndPillars(true);
      setUseUploadedImageAsLogo(false);
      opTimer.finish(`Extracted identity for "${res.extracted.name}"`);
    } catch (err) {
      opTimer.clear();
      setError(err instanceof Error ? err.message : 'Brand extraction failed.');
    } finally {
      setExtracting(false);
    }
  };

  const handleApply = async (saveImmediately: boolean) => {
    if (!result) return;
    await onApplyExtracted(result, {
      applyColorsAndLogo,
      applyIdentityAndContext,
      applyVoiceAndGuardrails,
      applyPersonasAndPillars,
      useUploadedImageAsLogo: mode === 'image' && useUploadedImageAsLogo,
      uploadedImageDataUrl: mode === 'image' ? selectedFile?.dataUrl ?? null : null,
      saveImmediately,
    });
  };

  const MODES: Array<{
    id: ExtractMode;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'website', label: 'Website Link', icon: Globe },
    { id: 'image', label: 'Image', icon: ImageIcon },
    { id: 'pdf', label: 'PDF Document', icon: FileText },
  ];

  return (
    <div className="rounded-xl border border-blue-200/80 bg-gradient-to-br from-blue-50/50 via-white to-slate-50/70 p-4 sm:p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2563EB]">
            <Wand2 className="w-3.5 h-3.5" />
            Auto-Extract Visual &amp; Brand Identity
          </div>
          <p className="text-xs text-slate-600 mt-0.5">
            Drop a website link, brand image/screenshot, or PDF deck to automatically extract primary &amp; surface colors, tagline, category, description, voice, personas, and pillars.
          </p>
        </div>

        {/* Source Mode Switcher */}
        <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 self-start sm:self-auto shrink-0">
          {MODES.map((m) => {
            const Icon = m.icon;
            const active = mode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => handleModeSwitch(m.id)}
                className={`relative inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  active ? 'text-[#0B132B]' : 'text-slate-600 hover:text-[#0B132B]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="extractor-mode-pill"
                    transition={SPRING_SOFT}
                    className="absolute inset-0 rounded-md bg-white shadow-xs"
                  />
                )}
                <Icon className="w-3.5 h-3.5 relative z-10" />
                <span className="relative z-10">{m.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Input Area */}
      {mode === 'website' ? (
        <div className="space-y-1.5">
          <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-start">
            <HttpsUrlInput
              value={websiteInput}
              onChange={(val) => {
                setWebsiteInput(val);
                if (error) setError(null);
              }}
              onEnter={handleExtract}
              onInsecureAttempt={(msg) => setError(msg)}
              placeholder="yourbrand.com"
              className="flex-1"
              inputClassName="py-2.5"
              ariaLabel="Website link to extract brand identity"
            />
            <button
              type="button"
              disabled={extracting || !trimmedWebsite}
              onClick={handleExtract}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {extracting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              {extracting ? 'Scanning Website...' : 'Extract Identity'}
            </button>
          </div>
          <p className="text-[11px] flex items-center gap-1 text-slate-500">
            <Lock className="w-3 h-3 shrink-0 text-emerald-600" />
            <span>
              <span className="font-mono font-semibold text-emerald-700">https://</span> is locked — enter the website domain or page path after it to extract brand details.
            </span>
          </p>
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              handleFilePicked(e.dataTransfer.files?.[0]);
            }}
            className="flex-1 flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-lg border border-dashed border-slate-300 bg-white"
          >
            <div className="flex items-center gap-3 min-w-0">
              {selectedFile && mode === 'image' ? (
                <img
                  src={selectedFile.dataUrl}
                  alt={selectedFile.name}
                  className="w-10 h-10 rounded-md object-cover border border-slate-200 shrink-0"
                />
              ) : (
                <div className="w-9 h-9 rounded-lg bg-blue-50 text-[#2563EB] flex items-center justify-center shrink-0">
                  {mode === 'pdf' ? (
                    <FileText className="w-4 h-4" />
                  ) : (
                    <ImageIcon className="w-4 h-4" />
                  )}
                </div>
              )}
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#0B132B] truncate">
                  {selectedFile
                    ? selectedFile.name
                    : mode === 'pdf'
                      ? 'Drop a brand guidelines PDF, brochure, or pitch deck'
                      : 'Drop a website screenshot, logo, or brand poster'}
                </div>
                <div className="text-[11px] text-slate-500">
                  {selectedFile
                    ? `${(selectedFile.size / 1024).toFixed(0)} KB · Ready to extract`
                    : mode === 'pdf'
                      ? 'PDF up to 10 MB'
                      : 'PNG, JPG, WebP, or GIF up to 10 MB'}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-300 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                {selectedFile ? 'Change' : 'Browse'}
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept={mode === 'pdf' ? 'application/pdf,.pdf' : 'image/png,image/jpeg,image/webp,image/gif'}
                onChange={(e) => {
                  handleFilePicked(e.target.files?.[0]);
                  e.target.value = '';
                }}
                className="hidden"
              />
            </div>
          </div>

          <button
            type="button"
            disabled={extracting || !selectedFile}
            onClick={handleExtract}
            className="inline-flex items-center justify-center gap-2 px-4 py-3 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {extracting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            {extracting
              ? mode === 'pdf'
                ? 'Analyzing PDF...'
                : 'Analyzing Image...'
              : 'Extract Identity'}
          </button>
        </div>
      )}

      {(opTimer.activeOp || opTimer.lastCompleted) && (
        <OperationTimerBar
          operation={opTimer.activeOp}
          completed={opTimer.lastCompleted}
          compact
          tone="blue"
        />
      )}

      {error && (
        <div className="p-3 rounded-lg border border-red-200 bg-red-50 text-xs text-red-700 flex items-center justify-between gap-2">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-red-500 hover:text-red-700 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Extracted Brand Kit Preview */}
      <AnimatePresence>
        {result && (
          <motion.div
            initial={{ opacity: 0, y: 10, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.985 }}
            transition={SPRING_SOFT}
            className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4 shadow-xs"
          >
            <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-3 min-w-0">
                {result.logoUrl && /^https:\/\//i.test(result.logoUrl) && !logoImgFailed ? (
                  <img
                    src={result.logoUrl}
                    alt={result.name}
                    referrerPolicy="no-referrer"
                    onError={() => setLogoImgFailed(true)}
                    className="w-11 h-11 rounded-lg object-contain border border-slate-200 bg-white p-1 shrink-0"
                  />
                ) : (
                  <div
                    className="w-11 h-11 rounded-lg flex items-center justify-center text-white font-display font-bold text-sm shrink-0"
                    style={{ backgroundColor: result.primaryColor }}
                  >
                    {result.name.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-display text-base font-bold text-[#0B132B]">
                      {result.name}
                    </span>
                    <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-slate-100 text-slate-700">
                      {result.industry}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 mt-0.5">{result.summary}</p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setResult(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-md cursor-pointer"
                aria-label="Dismiss extracted preview"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Extracted Swatches */}
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <Palette className="w-3.5 h-3.5 text-[#2563EB]" />
                Extracted Color System
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {[
                  { label: 'Primary Accent', hex: result.primaryColor },
                  { label: 'Dark Contrast', hex: result.darkColor },
                  { label: 'Surface Color', hex: result.surfaceColor },
                ].map((sw) => (
                  <div
                    key={sw.label}
                    className="flex items-center gap-2.5 p-2.5 rounded-lg border border-slate-200 bg-slate-50/70"
                  >
                    <span
                      className="w-7 h-7 rounded-md border border-slate-300/80 shrink-0"
                      style={{ backgroundColor: sw.hex }}
                    />
                    <div className="min-w-0">
                      <div className="text-[11px] font-medium text-slate-600">{sw.label}</div>
                      <div className="font-mono text-xs font-semibold text-[#0B132B]">
                        {sw.hex}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              {result.extractedPalette.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="text-[11px] text-slate-500 mr-1">Full palette:</span>
                  {result.extractedPalette.map((hex) => (
                    <span
                      key={hex}
                      className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border border-slate-200 bg-white text-[11px] font-mono text-slate-700"
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full border border-slate-300"
                        style={{ backgroundColor: hex }}
                      />
                      {hex}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Extracted Tagline & Description */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-700">Tagline</span>
                  <span
                    className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                      result.taglineDetected
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : 'bg-blue-50 text-[#2563EB] border border-blue-200'
                    }`}
                  >
                    {result.taglineDetected ? 'Auto-identified from source' : 'Inferred positioning'}
                  </span>
                </div>
                <p className="text-[#0B132B] font-medium">
                  {result.tagline || 'No tagline found'}
                </p>
                {result.defaultCta && (
                  <div className="text-[11px] text-slate-500 pt-1">
                    CTA: <span className="font-semibold text-slate-700">{result.defaultCta}</span>
                  </div>
                )}
              </div>

              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                <div className="font-semibold text-slate-700">Brand Description &amp; Context</div>
                <p className="text-slate-600 leading-relaxed line-clamp-4">
                  {result.description}
                </p>
              </div>
            </div>

            {/* Extracted Personas & Pillars preview */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="space-y-1.5">
                <div className="font-semibold text-slate-700">
                  Target Personas ({result.targetPersonas.length})
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {result.targetPersonas.map((p) => (
                    <span
                      key={p}
                      className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px]"
                    >
                      {p}
                    </span>
                  ))}
                </div>
              </div>
              <div className="space-y-1.5">
                <div className="font-semibold text-slate-700">
                  Content Pillars ({result.contentPillars.length})
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {result.contentPillars.map((p) => (
                    <span
                      key={p}
                      className="px-2 py-0.5 rounded-md bg-blue-50 text-[#1D4ED8] text-[11px]"
                    >
                      {p}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            {/* Selective Apply Checkboxes */}
            <div className="pt-3 border-t border-slate-100 space-y-3">
              <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-slate-700">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={applyColorsAndLogo}
                    onChange={(e) => setApplyColorsAndLogo(e.target.checked)}
                    className="rounded accent-[#2563EB]"
                  />
                  Colors &amp; Logo
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={applyIdentityAndContext}
                    onChange={(e) => setApplyIdentityAndContext(e.target.checked)}
                    className="rounded accent-[#2563EB]"
                  />
                  Name, Category, Tagline &amp; Description
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={applyVoiceAndGuardrails}
                    onChange={(e) => setApplyVoiceAndGuardrails(e.target.checked)}
                    className="rounded accent-[#2563EB]"
                  />
                  Voice, CTA &amp; Guardrails
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={applyPersonasAndPillars}
                    onChange={(e) => setApplyPersonasAndPillars(e.target.checked)}
                    className="rounded accent-[#2563EB]"
                  />
                  Personas &amp; Pillars
                </label>
                {mode === 'image' && selectedFile && (
                  <label className="inline-flex items-center gap-1.5 cursor-pointer text-[#2563EB] font-medium">
                    <input
                      type="checkbox"
                      checked={useUploadedImageAsLogo}
                      onChange={(e) => setUseUploadedImageAsLogo(e.target.checked)}
                      className="rounded accent-[#2563EB]"
                    />
                    Also set uploaded image as Project Logo
                  </label>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => handleApply(false)}
                  className="px-3.5 py-2 text-xs font-semibold text-[#0B132B] bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
                >
                  Apply to Form
                </button>
                <button
                  type="button"
                  disabled={savingWorkspace}
                  onClick={() => handleApply(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                >
                  {savingWorkspace ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Check className="w-3.5 h-3.5" />
                  )}
                  Apply &amp; Save Project
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
