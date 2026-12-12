import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  Clapperboard,
  FolderPlus,
  Globe,
  Loader2,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  BrandWorkspace,
  ExtractedBrandIdentity,
} from '../types/studio.ts';
import { WORKSPACE_TEMPLATES, type WorkspaceTemplatePreset } from '../lib/brandConstants.ts';
import {
  MODAL_BACKDROP_VARIANTS,
  MODAL_SURFACE_VARIANTS,
  SPRING_CARD,
  SPRING_SNAPPY,
  SUBTLE_CARD_HOVER,
  SUBTLE_CARD_TAP,
  isStarterUnconfiguredWorkspace,
} from '../lib/motionPresets.ts';
import { HttpsUrlInput } from './HttpsUrlInput.tsx';
import { OperationTimerBar, useOperationTimer } from './OperationTimerBar.tsx';

interface FirstProjectOnboardingModalProps {
  open: boolean;
  userName?: string | null;
  workspaces: BrandWorkspace[];
  activeWorkspace: BrandWorkspace | null;
  apiFetch: <T>(url: string, init?: RequestInit) => Promise<T>;
  onCompleteToWorkflow: (updatedWorkspaces: BrandWorkspace[], activeId: string) => void;
  onSkipToStudio: () => void;
  onDismissToWorkflow: () => void;
}

export const FirstProjectOnboardingModal: React.FC<FirstProjectOnboardingModalProps> = ({
  open,
  userName,
  workspaces,
  activeWorkspace,
  apiFetch,
  onCompleteToWorkflow,
  onSkipToStudio,
  onDismissToWorkflow,
}) => {
  const isEditingStarter =
    workspaces.length === 1 && isStarterUnconfiguredWorkspace(activeWorkspace);

  const [projectName, setProjectName] = useState('');
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('blank');
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [industry, setIndustry] = useState('');
  const [description, setDescription] = useState('');
  const [brandVoice, setBrandVoice] = useState('');
  const [targetAudience, setTargetAudience] = useState('');
  const [showOptionalDetails, setShowOptionalDetails] = useState(false);

  const [extractedBrand, setExtractedBrand] = useState<ExtractedBrandIdentity | null>(null);
  const [extracting, setExtracting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const extractTimer = useOperationTimer();

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    setExtractedBrand(null);
    if (isEditingStarter && activeWorkspace) {
      setProjectName('');
      setWebsiteUrl('');
      setIndustry('');
      setDescription('');
      setBrandVoice('');
      setTargetAudience('');
      setSelectedTemplateId('blank');
      setShowOptionalDetails(false);
    } else {
      setProjectName('');
      setWebsiteUrl('');
      setIndustry('');
      setDescription('');
      setBrandVoice('');
      setTargetAudience('');
      setSelectedTemplateId('blank');
      setShowOptionalDetails(false);
    }
  }, [open, isEditingStarter, activeWorkspace]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving && !extracting) {
        onDismissToWorkflow();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, saving, extracting, onDismissToWorkflow]);

  const handleAutoFillFromWebsite = async () => {
    const cleanUrl = websiteUrl.trim();
    if (!cleanUrl) {
      setErrorMsg('Enter an HTTPS website URL first to auto-fill project details.');
      return;
    }
    setExtracting(true);
    setErrorMsg(null);
    extractTimer.start('extract_brand_url', 'Extracting brand details from website', {
      stage: 'Reading website metadata, colors, audience & brand voice...',
    });
    try {
      const res = await apiFetch<{ extracted: ExtractedBrandIdentity }>(
        '/api/workspaces/extract-brand',
        {
          method: 'POST',
          body: JSON.stringify({ mode: 'url', url: cleanUrl }),
        },
      );
      const ext = res.extracted;
      setExtractedBrand(ext);
      if (ext.name && !projectName.trim()) setProjectName(ext.name);
      if (ext.industry) setIndustry(ext.industry);
      if (ext.description) setDescription(ext.description);
      if (ext.brandVoice) setBrandVoice(ext.brandVoice);
      if (ext.targetPersonas?.length) setTargetAudience(ext.targetPersonas.join(', '));
      setShowOptionalDetails(true);
      extractTimer.finish(`Auto-filled details for ${ext.name || 'your brand'}`);
    } catch (err) {
      extractTimer.clear();
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Could not extract from that URL. You can type your project details manually or skip.',
      );
    } finally {
      setExtracting(false);
    }
  };

  const handleSaveProject = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = projectName.trim();
    if (!cleanName) {
      setErrorMsg('Give your project a short name (or click "Skip & create content now" below).');
      return;
    }

    setSaving(true);
    setErrorMsg(null);

    const tpl: WorkspaceTemplatePreset =
      WORKSPACE_TEMPLATES.find((t) => t.id === selectedTemplateId) ?? WORKSPACE_TEMPLATES[0];

    const customPersonas = targetAudience
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 12);

    const payload = {
      name: cleanName,
      industry: industry.trim() || extractedBrand?.industry || tpl.industry,
      tagline: extractedBrand?.tagline || tpl.tagline,
      websiteUrl: websiteUrl.trim() || extractedBrand?.websiteUrl || '',
      description: description.trim() || extractedBrand?.description || tpl.summary,
      primaryColor: extractedBrand?.primaryColor || tpl.primaryColor,
      darkColor: extractedBrand?.darkColor || tpl.darkColor,
      logoUrl: extractedBrand?.logoUrl || null,
      narratorName: extractedBrand?.narratorName || '',
      narratorRole: extractedBrand?.narratorRole || '',
      brandVoice: brandVoice.trim() || extractedBrand?.brandVoice || tpl.brandVoice,
      brandGuardrails: extractedBrand?.brandGuardrails || tpl.brandGuardrails,
      defaultCta: extractedBrand?.defaultCta || tpl.defaultCta,
      contentPillars:
        extractedBrand?.contentPillars && extractedBrand.contentPillars.length > 0
          ? extractedBrand.contentPillars
          : tpl.contentPillars,
      targetPersonas:
        customPersonas.length > 0
          ? customPersonas
          : extractedBrand?.targetPersonas && extractedBrand.targetPersonas.length > 0
            ? extractedBrand.targetPersonas
            : tpl.targetPersonas,
    };

    try {
      if (isEditingStarter && activeWorkspace) {
        const res = await apiFetch<{ workspace: BrandWorkspace }>(
          `/api/workspaces/${activeWorkspace.id}`,
          {
            method: 'PATCH',
            body: JSON.stringify(payload),
          },
        );
        const updated = workspaces.map((w) =>
          w.id === res.workspace.id ? res.workspace : w,
        );
        onCompleteToWorkflow(updated, res.workspace.id);
      } else {
        const res = await apiFetch<{ workspace: BrandWorkspace }>('/api/workspaces', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onCompleteToWorkflow([...workspaces, res.workspace], res.workspace.id);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save project. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const firstName = userName?.trim().split(/\s+/)[0] || '';

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-labelledby="onboarding-project-title"
          variants={MODAL_BACKDROP_VARIANTS}
          initial="hidden"
          animate="visible"
          exit="exit"
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-[#0B132B]/55 backdrop-blur-xs overflow-y-auto"
          onClick={(e) => {
            if (e.target === e.currentTarget && !saving && !extracting) {
              onDismissToWorkflow();
            }
          }}
        >
          <motion.div
            variants={MODAL_SURFACE_VARIANTS}
            initial="hidden"
            animate="visible"
            exit="exit"
            className="w-full max-w-2xl max-h-[92dvh] flex flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden my-auto"
          >
            {/* Modal Header */}
            <div className="px-4 sm:px-6 pt-4 sm:pt-5 pb-3.5 sm:pb-4 border-b border-slate-200 flex items-start justify-between gap-3 sm:gap-4 shrink-0">
              <div className="space-y-1 min-w-0">
                <div className="text-xs font-semibold text-[#2563EB] flex items-center gap-1.5">
                  <FolderPlus className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {firstName ? `Welcome, ${firstName}` : 'Welcome to Social Studio'} · Quick Start
                  </span>
                </div>
                <h2
                  id="onboarding-project-title"
                  className="font-display text-lg sm:text-2xl font-bold tracking-tight text-[#0B132B]"
                >
                  {isEditingStarter ? 'Create your first project' : 'Set up a new brand project'}
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  Add a project name and any details you have right now. Everything else is completely optional — next, we&apos;ll show you a simple step-by-step workflow.
                </p>
              </div>
              <motion.button
                type="button"
                whileHover={{ scale: 1.06 }}
                whileTap={{ scale: 0.94 }}
                transition={SPRING_SNAPPY}
                onClick={onDismissToWorkflow}
                disabled={saving || extracting}
                aria-label="Close project setup"
                className="min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 flex items-center justify-center p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </motion.button>
            </div>

            <form onSubmit={handleSaveProject} className="p-4 sm:p-6 space-y-5 flex-1 overflow-y-auto">
              {/* Optional 1-click website auto-fill */}
              <div className="p-3.5 sm:p-4 rounded-xl border border-slate-200 bg-slate-50/80 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0B132B]">
                    <Globe className="w-3.5 h-3.5 text-[#2563EB]" />
                    <span>Have a website? Auto-fill your project in 1 click</span>
                  </div>
                  <span className="text-[11px] text-slate-500">Optional</span>
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <HttpsUrlInput
                    value={websiteUrl}
                    onChange={(val) => {
                      setWebsiteUrl(val);
                      setErrorMsg(null);
                    }}
                    placeholder="yourbrand.com"
                    ariaLabel="Optional project website URL for auto-fill"
                    onEnter={handleAutoFillFromWebsite}
                    disabled={extracting || saving}
                    className="flex-1"
                  />
                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.015 }}
                    whileTap={{ scale: 0.97 }}
                    transition={SPRING_SNAPPY}
                    onClick={handleAutoFillFromWebsite}
                    disabled={extracting || saving || !websiteUrl.trim()}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0B132B] bg-white border border-slate-300 hover:bg-slate-100 disabled:opacity-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {extracting ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#2563EB]" />
                        <span>Extracting...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-3.5 h-3.5 text-[#2563EB]" />
                        <span>Auto-Fill Details</span>
                      </>
                    )}
                  </motion.button>
                </div>
                {(extractTimer.activeOp || extractTimer.lastCompleted) && (
                  <OperationTimerBar
                    operation={extractTimer.activeOp}
                    completed={extractTimer.lastCompleted}
                    compact
                    tone="blue"
                  />
                )}
              </div>

              {/* Core Project Name */}
              <div className="space-y-1.5">
                <label
                  htmlFor="onboarding-project-name"
                  className="block text-xs font-semibold text-[#0B132B]"
                >
                  Project or Brand Name
                </label>
                <input
                  id="onboarding-project-name"
                  type="text"
                  autoFocus
                  value={projectName}
                  onChange={(e) => {
                    setProjectName(e.target.value);
                    setErrorMsg(null);
                  }}
                  placeholder="e.g., Lumina Coffee, Acme SaaS, Alex Fitness"
                  className="w-full px-3.5 py-2.5 text-sm text-[#0B132B] bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
                />
              </div>

              {/* Starter Template Selector */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#0B132B]">
                    Choose a starting style
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Optional · Fully editable later
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {WORKSPACE_TEMPLATES.map((tpl) => {
                    const active = selectedTemplateId === tpl.id;
                    return (
                      <motion.button
                        key={tpl.id}
                        type="button"
                        whileHover={SUBTLE_CARD_HOVER}
                        whileTap={SUBTLE_CARD_TAP}
                        transition={SPRING_CARD}
                        onClick={() => setSelectedTemplateId(tpl.id)}
                        className={`relative text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                          active
                            ? 'border-[#2563EB] bg-blue-50/40 ring-2 ring-[#2563EB]/20'
                            : 'border-slate-200 bg-white hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-2.5 h-2.5 rounded-sm shrink-0"
                              style={{ backgroundColor: tpl.primaryColor }}
                            />
                            <span className="text-xs font-bold text-[#0B132B] truncate">
                              {tpl.label}
                            </span>
                          </div>
                          {active && <Check className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />}
                        </div>
                        <p className="text-[11px] text-slate-600 leading-snug line-clamp-2">
                          {tpl.summary}
                        </p>
                      </motion.button>
                    );
                  })}
                </div>
              </div>

              {/* Collapsible Optional Details */}
              <div className="border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => setShowOptionalDetails((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2563EB] hover:text-[#1D4ED8] cursor-pointer"
                >
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform duration-150 ${
                      showOptionalDetails ? 'rotate-180' : ''
                    }`}
                  />
                  <span>
                    {showOptionalDetails
                      ? 'Hide optional details'
                      : 'Add optional details (industry, description, brand voice, audience)'}
                  </span>
                </button>

                <AnimatePresence initial={false}>
                  {showOptionalDetails && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                      className="overflow-hidden"
                    >
                      <div className="pt-3.5 space-y-3.5">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-medium text-slate-700 mb-1">
                              Industry / Niche (optional)
                            </label>
                            <input
                              type="text"
                              value={industry}
                              onChange={(e) => setIndustry(e.target.value)}
                              placeholder="e.g., Specialty Coffee, B2B SaaS, Fitness"
                              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-slate-700 mb-1">
                              Target Audience (optional, comma-separated)
                            </label>
                            <input
                              type="text"
                              value={targetAudience}
                              onChange={(e) => setTargetAudience(e.target.value)}
                              placeholder="e.g., Founders, Creators, Busy Parents"
                              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">
                            What does this project offer? (optional)
                          </label>
                          <textarea
                            rows={2}
                            value={description}
                            onChange={(e) => setDescription(e.target.value)}
                            placeholder="One or two sentences about your product, service, or channel topic..."
                            className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">
                            Brand Tone / Voice (optional)
                          </label>
                          <input
                            type="text"
                            value={brandVoice}
                            onChange={(e) => setBrandVoice(e.target.value)}
                            placeholder="e.g., Friendly, crisp, witty, zero jargon"
                            className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
                          />
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {errorMsg && (
                <div className="p-3 rounded-lg border border-red-200 bg-red-50 text-red-700 text-xs">
                  {errorMsg}
                </div>
              )}

              {/* Footer Actions: Primary Save -> Workflow + Direct Create Escape Hatch */}
              <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.015 }}
                  whileTap={{ scale: 0.97 }}
                  transition={SPRING_SNAPPY}
                  onClick={onSkipToStudio}
                  disabled={saving || extracting}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200/80 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Clapperboard className="w-3.5 h-3.5 text-[#2563EB]" />
                  <span>Skip setup &amp; create content now</span>
                </motion.button>

                <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2">
                  <button
                    type="button"
                    onClick={onDismissToWorkflow}
                    disabled={saving || extracting}
                    className="px-3.5 py-2.5 text-xs font-medium text-slate-600 hover:text-[#0B132B] hover:bg-slate-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  >
                    See workflow first
                  </button>
                  <motion.button
                    type="submit"
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.97 }}
                    transition={SPRING_SNAPPY}
                    disabled={saving || extracting}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {saving ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Saving Project...</span>
                      </>
                    ) : (
                      <>
                        <span>Save Project &amp; Open Workflow</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </>
                    )}
                  </motion.button>
                </div>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
