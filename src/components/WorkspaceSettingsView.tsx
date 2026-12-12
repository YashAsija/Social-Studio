import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Check,
  Download,
  FolderPlus,
  Globe,
  Layers,
  Loader2,
  Palette,
  Plus,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  UserCircle2,
  Users,
  X,
} from 'lucide-react';
import type {
  BrandWorkspace,
  ExtractedBrandIdentity,
  WorkspaceExportBundle,
} from '../types/studio.ts';
import { WORKSPACE_TEMPLATES, type WorkspaceTemplatePreset } from '../lib/brandConstants.ts';
import { exportWorkspaceZipPackage } from '../lib/mediaExporter.ts';
import {
  BrandIdentityExtractorCard,
  type ApplyExtractedOptions,
} from './BrandIdentityExtractorCard.tsx';
import { HttpsUrlInput } from './HttpsUrlInput.tsx';
import { OperationTimerBar, useOperationTimer } from './OperationTimerBar.tsx';
import { readFileAsDataUrlWithProgress } from '../lib/operationTimer.ts';
import {
  SPRING_CARD,
  SPRING_SNAPPY,
  SUBTLE_CARD_HOVER,
  SUBTLE_CARD_TAP,
  WORKSPACE_CARD_HOVER,
  WORKSPACE_CARD_TAP,
} from '../lib/motionPresets.ts';

interface WorkspaceSettingsViewProps {
  workspaces: BrandWorkspace[];
  activeWorkspace: BrandWorkspace;
  apiFetch: <T>(url: string, init?: RequestInit) => Promise<T>;
  onSelectWorkspace: (workspaceId: string) => void;
  onWorkspacesChange: (workspaces: BrandWorkspace[], nextActiveId?: string) => void;
  openCreateInitially?: boolean;
  onConsumeCreateFlag?: () => void;
}

const MAX_BRAND_IMAGE_BYTES = 3 * 1024 * 1024;

export const WorkspaceSettingsView: React.FC<WorkspaceSettingsViewProps> = ({
  workspaces,
  activeWorkspace,
  apiFetch,
  onSelectWorkspace,
  onWorkspacesChange,
  openCreateInitially = false,
  onConsumeCreateFlag,
}) => {
  // Editor form state synchronized with activeWorkspace
  const [name, setName] = useState(activeWorkspace.name);
  const [industry, setIndustry] = useState(activeWorkspace.industry);
  const [tagline, setTagline] = useState(activeWorkspace.tagline);
  const [websiteUrl, setWebsiteUrl] = useState(activeWorkspace.websiteUrl);
  const [description, setDescription] = useState(activeWorkspace.description);
  const [primaryColor, setPrimaryColor] = useState(activeWorkspace.primaryColor);
  const [darkColor, setDarkColor] = useState(activeWorkspace.darkColor);
  const [logoUrl, setLogoUrl] = useState<string | null>(activeWorkspace.logoUrl);
  const [narratorName, setNarratorName] = useState(activeWorkspace.narratorName);
  const [narratorRole, setNarratorRole] = useState(activeWorkspace.narratorRole);
  const [narratorAvatarUrl, setNarratorAvatarUrl] = useState<string | null>(
    activeWorkspace.narratorAvatarUrl,
  );
  const [brandVoice, setBrandVoice] = useState(activeWorkspace.brandVoice);
  const [brandGuardrails, setBrandGuardrails] = useState(activeWorkspace.brandGuardrails);
  const [defaultCta, setDefaultCta] = useState(activeWorkspace.defaultCta);
  const [contentPillars, setContentPillars] = useState<string[]>(activeWorkspace.contentPillars);
  const [targetPersonas, setTargetPersonas] = useState<string[]>(activeWorkspace.targetPersonas);

  const [newPillarInput, setNewPillarInput] = useState('');
  const [newPersonaInput, setNewPersonaInput] = useState('');

  const [saving, setSaving] = useState(false);
  const [savedFeedback, setSavedFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Create New Project panel
  const [showCreatePanel, setShowCreatePanel] = useState(openCreateInitially);
  const [createName, setCreateName] = useState('');
  const [createWebsite, setCreateWebsite] = useState('');
  const [createDescription, setCreateDescription] = useState('');
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('blank');
  const [creating, setCreating] = useState(false);

  // Delete confirmation & ZIP export
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [exportingWorkspaceId, setExportingWorkspaceId] = useState<string | null>(null);
  const [exportStage, setExportStage] = useState<string>('');
  const workspaceOpTimer = useOperationTimer();

  useEffect(() => {
    if (openCreateInitially) {
      setShowCreatePanel(true);
      onConsumeCreateFlag?.();
    }
  }, [openCreateInitially, onConsumeCreateFlag]);

  useEffect(() => {
    setName(activeWorkspace.name);
    setIndustry(activeWorkspace.industry);
    setTagline(activeWorkspace.tagline);
    setWebsiteUrl(activeWorkspace.websiteUrl);
    setDescription(activeWorkspace.description);
    setPrimaryColor(activeWorkspace.primaryColor);
    setDarkColor(activeWorkspace.darkColor);
    setLogoUrl(activeWorkspace.logoUrl);
    setNarratorName(activeWorkspace.narratorName);
    setNarratorRole(activeWorkspace.narratorRole);
    setNarratorAvatarUrl(activeWorkspace.narratorAvatarUrl);
    setBrandVoice(activeWorkspace.brandVoice);
    setBrandGuardrails(activeWorkspace.brandGuardrails);
    setDefaultCta(activeWorkspace.defaultCta);
    setContentPillars(activeWorkspace.contentPillars || []);
    setTargetPersonas(activeWorkspace.targetPersonas || []);
    setErrorMsg(null);
    setSavedFeedback(null);
  }, [activeWorkspace]);

  const handleAddPillar = () => {
    const clean = newPillarInput.trim();
    if (!clean) return;
    if (contentPillars.some((p) => p.toLowerCase() === clean.toLowerCase())) {
      setNewPillarInput('');
      return;
    }
    if (contentPillars.length >= 12) {
      setErrorMsg('Maximum 12 content pillars per project.');
      return;
    }
    setContentPillars((prev) => [...prev, clean]);
    setNewPillarInput('');
  };

  const handleRemovePillar = (pillar: string) => {
    if (contentPillars.length <= 1) {
      setErrorMsg('Keep at least one Content Pillar.');
      return;
    }
    setContentPillars((prev) => prev.filter((p) => p !== pillar));
  };

  const handleAddPersona = () => {
    const clean = newPersonaInput.trim();
    if (!clean) return;
    if (targetPersonas.some((p) => p.toLowerCase() === clean.toLowerCase())) {
      setNewPersonaInput('');
      return;
    }
    if (targetPersonas.length >= 12) {
      setErrorMsg('Maximum 12 target personas per project.');
      return;
    }
    setTargetPersonas((prev) => [...prev, clean]);
    setNewPersonaInput('');
  };

  const handleRemovePersona = (persona: string) => {
    if (targetPersonas.length <= 1) {
      setErrorMsg('Keep at least one Target Persona.');
      return;
    }
    setTargetPersonas((prev) => prev.filter((p) => p !== persona));
  };

  const handleUploadImage = async (
    e: React.ChangeEvent<HTMLInputElement>,
    target: 'logo' | 'avatar',
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErrorMsg('Please select an image file (PNG, JPG, WebP, or SVG).');
      return;
    }
    if (file.size > MAX_BRAND_IMAGE_BYTES) {
      setErrorMsg('Image must be under 3 MB.');
      return;
    }
    workspaceOpTimer.start(
      'upload_file',
      `Uploading ${target === 'logo' ? 'brand logo' : 'host avatar'} "${file.name}"`,
      {
        estimatedTotalMs: Math.max(400, Math.round((file.size / (1024 * 1024)) * 350)),
        stage: `Reading ${(file.size / 1024).toFixed(0)} KB image...`,
        progressRatio: 0.1,
      },
    );
    try {
      setErrorMsg(null);
      const dataUrl = await readFileAsDataUrlWithProgress(file, (ratio) => {
        workspaceOpTimer.update({
          progressRatio: ratio,
          stage: `Uploaded ${Math.round(ratio * 100)}% of ${file.name}`,
        });
      });
      if (target === 'logo') setLogoUrl(dataUrl);
      else setNarratorAvatarUrl(dataUrl);
      workspaceOpTimer.finish(`Uploaded ${file.name}`);
    } catch (err) {
      workspaceOpTimer.clear();
      setErrorMsg(err instanceof Error ? err.message : 'Image upload failed.');
    }
  };

  const handleSaveWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setErrorMsg('Project name is required.');
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    setSavedFeedback(null);
    try {
      const res = await apiFetch<{ workspace: BrandWorkspace }>(
        `/api/workspaces/${activeWorkspace.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            name: name.trim(),
            industry: industry.trim(),
            tagline: tagline.trim(),
            websiteUrl: websiteUrl.trim(),
            description: description.trim(),
            primaryColor,
            darkColor,
            logoUrl,
            narratorName: narratorName.trim(),
            narratorRole: narratorRole.trim(),
            narratorAvatarUrl,
            brandVoice: brandVoice.trim(),
            brandGuardrails: brandGuardrails.trim(),
            defaultCta: defaultCta.trim(),
            contentPillars,
            targetPersonas,
          }),
        },
      );
      const updatedList = workspaces.map((w) =>
        w.id === res.workspace.id ? res.workspace : w,
      );
      onWorkspacesChange(updatedList, res.workspace.id);
      setSavedFeedback('Project brand context saved. AI Director, Vault & Studio now use these settings.');
      setTimeout(() => setSavedFeedback(null), 4000);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save project settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createName.trim()) {
      setErrorMsg('Enter a name for the new project.');
      return;
    }
    const preset: WorkspaceTemplatePreset =
      WORKSPACE_TEMPLATES.find((t) => t.id === selectedTemplateId) || WORKSPACE_TEMPLATES[0];

    setCreating(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch<{ workspace: BrandWorkspace }>('/api/workspaces', {
        method: 'POST',
        body: JSON.stringify({
          name: createName.trim(),
          websiteUrl: createWebsite.trim(),
          description: createDescription.trim(),
          industry: preset.industry,
          tagline: preset.tagline,
          primaryColor: preset.primaryColor,
          darkColor: preset.darkColor,
          brandVoice: preset.brandVoice,
          brandGuardrails: preset.brandGuardrails,
          defaultCta: preset.defaultCta,
          contentPillars: preset.contentPillars,
          targetPersonas: preset.targetPersonas,
        }),
      });
      const nextList = [...workspaces, res.workspace];
      onWorkspacesChange(nextList, res.workspace.id);
      setCreateName('');
      setCreateWebsite('');
      setCreateDescription('');
      setSelectedTemplateId('blank');
      setShowCreatePanel(false);
      setSavedFeedback(`Created "${res.workspace.name}" with isolated personas, assets, and calendar.`);
      setTimeout(() => setSavedFeedback(null), 4500);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create project.');
    } finally {
      setCreating(false);
    }
  };

  const handleDeleteWorkspace = async (workspaceId: string) => {
    setDeletingId(workspaceId);
    setErrorMsg(null);
    try {
      const res = await apiFetch<{ deletedId: string; workspaces: BrandWorkspace[] }>(
        `/api/workspaces/${workspaceId}`,
        { method: 'DELETE' },
      );
      const nextActive =
        workspaceId === activeWorkspace.id ? res.workspaces[0]?.id : activeWorkspace.id;
      onWorkspacesChange(res.workspaces, nextActive);
      setConfirmDeleteId(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete project.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleExportWorkspaceZip = async (ws: BrandWorkspace) => {
    setExportingWorkspaceId(ws.id);
    setExportStage('Fetching workspace data...');
    setErrorMsg(null);
    setSavedFeedback(null);
    workspaceOpTimer.start(
      'export_workspace_zip',
      `Exporting & Downloading "${ws.name}" Workspace ZIP`,
      { stage: 'Fetching workspace config, assets & templates...', progressRatio: 0.06 },
    );
    try {
      const bundle = await apiFetch<WorkspaceExportBundle>(
        `/api/workspaces/${ws.id}/export`,
      );
      workspaceOpTimer.update({ progressRatio: 0.22, stage: 'Building ZIP archive...' });
      const result = await exportWorkspaceZipPackage(bundle, (stage, ratio) => {
        setExportStage(stage);
        workspaceOpTimer.update({
          stage,
          progressRatio: typeof ratio === 'number' ? 0.22 + ratio * 0.78 : undefined,
        });
      });
      workspaceOpTimer.finish(`Downloaded ${result.filename}`);
      setSavedFeedback(
        `Exported "${ws.name}" (${result.assetCount} asset(s), ${result.templateCount} project template(s)) as ${result.filename}.`,
      );
      setTimeout(() => setSavedFeedback(null), 5500);
    } catch (err) {
      workspaceOpTimer.clear();
      setErrorMsg(err instanceof Error ? err.message : 'Failed to export workspace ZIP.');
    } finally {
      setExportingWorkspaceId(null);
      setExportStage('');
    }
  };

  const handleApplyExtractedIdentity = async (
    extracted: ExtractedBrandIdentity,
    options: ApplyExtractedOptions,
  ) => {
    const nextName =
      options.applyIdentityAndContext && extracted.name ? extracted.name : name;
    const nextIndustry =
      options.applyIdentityAndContext && extracted.industry ? extracted.industry : industry;
    const nextTagline =
      options.applyIdentityAndContext && extracted.tagline ? extracted.tagline : tagline;
    const nextWebsiteUrl =
      options.applyIdentityAndContext && extracted.websiteUrl
        ? extracted.websiteUrl
        : websiteUrl;
    const nextDescription =
      options.applyIdentityAndContext && extracted.description
        ? extracted.description
        : description;
    const nextPrimaryColor = options.applyColorsAndLogo
      ? extracted.primaryColor
      : primaryColor;
    const nextDarkColor = options.applyColorsAndLogo ? extracted.darkColor : darkColor;
    const nextLogoUrl = options.useUploadedImageAsLogo && options.uploadedImageDataUrl
      ? options.uploadedImageDataUrl
      : options.applyColorsAndLogo && extracted.logoUrl
        ? extracted.logoUrl
        : logoUrl;
    const nextNarratorName =
      options.applyIdentityAndContext && extracted.narratorName
        ? extracted.narratorName
        : narratorName;
    const nextNarratorRole =
      options.applyIdentityAndContext && extracted.narratorRole
        ? extracted.narratorRole
        : narratorRole;
    const nextBrandVoice =
      options.applyVoiceAndGuardrails && extracted.brandVoice
        ? extracted.brandVoice
        : brandVoice;
    const nextBrandGuardrails =
      options.applyVoiceAndGuardrails && extracted.brandGuardrails
        ? extracted.brandGuardrails
        : brandGuardrails;
    const nextDefaultCta =
      options.applyVoiceAndGuardrails && extracted.defaultCta
        ? extracted.defaultCta
        : defaultCta;
    const nextPillars =
      options.applyPersonasAndPillars && extracted.contentPillars.length > 0
        ? extracted.contentPillars
        : contentPillars;
    const nextPersonas =
      options.applyPersonasAndPillars && extracted.targetPersonas.length > 0
        ? extracted.targetPersonas
        : targetPersonas;

    setName(nextName);
    setIndustry(nextIndustry);
    setTagline(nextTagline);
    setWebsiteUrl(nextWebsiteUrl);
    setDescription(nextDescription);
    setPrimaryColor(nextPrimaryColor);
    setDarkColor(nextDarkColor);
    setLogoUrl(nextLogoUrl);
    setNarratorName(nextNarratorName);
    setNarratorRole(nextNarratorRole);
    setBrandVoice(nextBrandVoice);
    setBrandGuardrails(nextBrandGuardrails);
    setDefaultCta(nextDefaultCta);
    setContentPillars(nextPillars);
    setTargetPersonas(nextPersonas);

    if (!options.saveImmediately) {
      setSavedFeedback(
        'Extracted brand identity applied to the editor below. Review any fields and click "Save Project Context".',
      );
      setTimeout(() => setSavedFeedback(null), 5000);
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch<{ workspace: BrandWorkspace }>(
        `/api/workspaces/${activeWorkspace.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            name: nextName.trim() || activeWorkspace.name,
            industry: nextIndustry.trim(),
            tagline: nextTagline.trim(),
            websiteUrl: nextWebsiteUrl.trim(),
            description: nextDescription.trim(),
            primaryColor: nextPrimaryColor,
            darkColor: nextDarkColor,
            logoUrl: nextLogoUrl,
            narratorName: nextNarratorName.trim(),
            narratorRole: nextNarratorRole.trim(),
            narratorAvatarUrl,
            brandVoice: nextBrandVoice.trim(),
            brandGuardrails: nextBrandGuardrails.trim(),
            defaultCta: nextDefaultCta.trim(),
            contentPillars: nextPillars,
            targetPersonas: nextPersonas,
          }),
        },
      );
      const updatedList = workspaces.map((w) =>
        w.id === res.workspace.id ? res.workspace : w,
      );
      onWorkspacesChange(updatedList, res.workspace.id);
      setSavedFeedback(
        `Extracted brand identity applied & saved to "${res.workspace.name}". Studio, AI Director, and previews updated.`,
      );
      setTimeout(() => setSavedFeedback(null), 5000);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Applied to form, but saving failed.',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-[1320px] mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      {/* Header Row */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div className="min-w-0">
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0B132B] tracking-tight">
            Projects &amp; Brand Context
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Each project keeps its own completely separate brand voice, personas, content pillars, assets, posts, calendar, and analytics.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={exportingWorkspaceId !== null}
            onClick={() => handleExportWorkspaceZip(activeWorkspace)}
            className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-lg border border-slate-300 bg-white text-[#0B132B] text-xs sm:text-sm font-semibold hover:bg-slate-50 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
          >
            {exportingWorkspaceId === activeWorkspace.id ? (
              <Loader2 className="w-4 h-4 animate-spin text-[#2563EB]" />
            ) : (
              <Download className="w-4 h-4 text-[#2563EB]" />
            )}
            {exportingWorkspaceId === activeWorkspace.id
              ? exportStage || 'Exporting ZIP...'
              : 'Export Workspace ZIP'}
          </button>
          <button
            type="button"
            onClick={() => setShowCreatePanel((v) => !v)}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#2563EB] text-white text-xs sm:text-sm font-semibold hover:bg-[#1D4ED8] transition-colors cursor-pointer whitespace-nowrap"
          >
            <FolderPlus className="w-4 h-4" />
            {showCreatePanel ? 'Close New Project' : 'New Project'}
          </button>
        </div>
      </div>

      {/* Live Export / Upload Timer Banner */}
      {(workspaceOpTimer.activeOp || workspaceOpTimer.lastCompleted) && (
        <OperationTimerBar
          operation={workspaceOpTimer.activeOp}
          completed={workspaceOpTimer.lastCompleted}
          tone="teal"
        />
      )}

      {/* Feedback / Error Banners */}
      {errorMsg && (
        <div className="p-3.5 rounded-lg border border-red-200 bg-red-50 text-red-700 text-sm flex items-center justify-between gap-3">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-red-500 hover:text-red-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
      {savedFeedback && (
        <div className="p-3.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 text-sm flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{savedFeedback}</span>
        </div>
      )}

      {/* Create New Project Drawer */}
      <AnimatePresence>
        {showCreatePanel && (
          <motion.form
            initial={{ opacity: 0, y: -8, scale: 0.99 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.99 }}
            transition={{ type: 'spring', stiffness: 360, damping: 28 }}
            onSubmit={handleCreateProject}
            className="rounded-xl border border-blue-200 bg-blue-50/40 p-5 space-y-5"
          >
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-bold text-[#0B132B]">
                Create a Separate Brand Project
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Start completely blank or pick a starter preset — you can customize every persona, pillar, color, and asset afterward.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowCreatePanel(false)}
              className="p-1.5 text-slate-500 hover:text-slate-700 rounded-md hover:bg-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Project / Brand Name *
              </label>
              <input
                type="text"
                required
                value={createName}
                onChange={(e) => setCreateName(e.target.value)}
                placeholder="e.g., Acme Analytics, Lumina Coffee, Alex Writes"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Website URL (optional)
              </label>
              <HttpsUrlInput
                value={createWebsite}
                onChange={setCreateWebsite}
                placeholder="acme.io"
                ariaLabel="New project website URL"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Short Context / What This Project Does (optional)
            </label>
            <textarea
              rows={2}
              value={createDescription}
              onChange={(e) => setCreateDescription(e.target.value)}
              placeholder="Briefly describe your product, audience, or offer so the AI Director understands your context from day one..."
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-2">
              Starter Template (fully editable)
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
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
                    className={`text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                      active
                        ? 'border-[#2563EB] bg-white ring-2 ring-[#2563EB]/20'
                        : 'border-slate-200 bg-white/80 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-2 mb-1">
                      <span
                        className="w-3 h-3 rounded-sm shrink-0"
                        style={{ backgroundColor: tpl.primaryColor }}
                      />
                      <span className="text-xs font-bold text-[#0B132B] leading-tight">
                        {tpl.label}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 leading-snug">{tpl.summary}</p>
                  </motion.button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setShowCreatePanel(false)}
              className="px-3.5 py-2 text-xs font-semibold text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] rounded-lg hover:bg-[#1D4ED8] disabled:opacity-60 cursor-pointer"
            >
              {creating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
              Create &amp; Switch Project
            </button>
          </div>
          </motion.form>
        )}
      </AnimatePresence>

      {/* Existing Projects Strip */}
      <div>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 mb-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Your Projects ({workspaces.length})
          </h2>
          <span className="text-xs text-slate-500">
            Click any project to switch all Studio views into that project&apos;s isolated data
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {workspaces.map((ws, idx) => {
            const isActive = ws.id === activeWorkspace.id;
            const isConfirming = confirmDeleteId === ws.id;
            return (
              <motion.div
                key={ws.id}
                layout
                initial={{ opacity: 0, y: 14, scale: 0.985 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{
                  ...SPRING_CARD,
                  delay: Math.min(idx * 0.045, 0.24),
                }}
                whileHover={WORKSPACE_CARD_HOVER}
                whileTap={WORKSPACE_CARD_TAP}
                className={`relative rounded-xl border p-4 transition-colors will-change-transform ${
                  isActive
                    ? 'border-[#2563EB] bg-white shadow-sm'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                {isActive && (
                  <motion.div
                    layoutId="active-workspace-card-ring"
                    transition={SPRING_SNAPPY}
                    aria-hidden="true"
                    className="pointer-events-none absolute -inset-px rounded-xl ring-2 ring-[#2563EB]/25"
                  />
                )}
                <div className="flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => onSelectWorkspace(ws.id)}
                    className="flex items-center gap-3 text-left min-w-0 flex-1 cursor-pointer"
                  >
                    {ws.logoUrl ? (
                      <img
                        src={ws.logoUrl}
                        alt={ws.name}
                        className="w-10 h-10 rounded-lg object-contain border border-slate-200 bg-white p-1 shrink-0"
                      />
                    ) : (
                      <div
                        className="w-10 h-10 rounded-lg flex items-center justify-center text-white font-display font-bold text-sm shrink-0"
                        style={{ backgroundColor: ws.primaryColor || '#2563EB' }}
                      >
                        {ws.name.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-display font-bold text-sm text-[#0B132B] truncate">
                          {ws.name}
                        </span>
                        {isActive && (
                          <span className="text-[10px] font-semibold uppercase tracking-wide text-[#2563EB] bg-blue-50 border border-blue-200 px-1.5 py-0.5 rounded">
                            Active
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 truncate mt-0.5">
                        {ws.industry || 'Custom'} · {ws.targetPersonas.length} personas ·{' '}
                        {ws.contentPillars.length} pillars
                      </p>
                    </div>
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={exportingWorkspaceId !== null}
                      onClick={() => handleExportWorkspaceZip(ws)}
                      title={`Export ${ws.name} as ZIP package`}
                      aria-label={`Export ${ws.name} as ZIP package`}
                      className="p-1.5 text-slate-400 hover:text-[#2563EB] rounded-md hover:bg-blue-50 disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      {exportingWorkspaceId === ws.id ? (
                        <Loader2 className="w-4 h-4 animate-spin text-[#2563EB]" />
                      ) : (
                        <Download className="w-4 h-4" />
                      )}
                    </button>
                    {workspaces.length > 1 && !isConfirming && (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(ws.id)}
                        title="Delete project"
                        aria-label="Delete project"
                        className="p-1.5 text-slate-400 hover:text-red-600 rounded-md hover:bg-red-50 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {isConfirming && (
                  <div className="mt-3 pt-3 border-t border-red-100 flex items-center justify-between gap-2 text-xs">
                    <span className="text-red-700 font-medium">
                      Delete project &amp; all its assets/posts?
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-2 py-1 rounded border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={deletingId === ws.id}
                        onClick={() => handleDeleteWorkspace(ws.id)}
                        className="px-2 py-1 rounded bg-red-600 text-white font-semibold hover:bg-red-700 disabled:opacity-50 cursor-pointer"
                      >
                        {deletingId === ws.id ? 'Deleting...' : 'Delete'}
                      </button>
                    </div>
                  </div>
                )}
              </motion.div>
            );
          })}
        </div>
      </div>

      {/* Auto-Extract Visual & Brand Identity (Website / Image / PDF) */}
      <BrandIdentityExtractorCard
        apiFetch={apiFetch}
        onApplyExtracted={handleApplyExtractedIdentity}
        savingWorkspace={saving}
      />

      {/* Active Project Brand Context Editor */}
      <form onSubmit={handleSaveWorkspace} className="space-y-6">
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span
                className="w-3.5 h-3.5 rounded-sm"
                style={{ backgroundColor: primaryColor }}
              />
              <h2 className="font-display text-base font-bold text-[#0B132B]">
                Editing Active Project: {activeWorkspace.name}
              </h2>
            </div>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0B132B] text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-60 transition-colors cursor-pointer"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              Save Project Context
            </button>
          </div>

          <div className="p-5 space-y-8">
            {/* Section 1: Core Brand Identity */}
            <section className="space-y-4">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <Globe className="w-3.5 h-3.5 text-[#2563EB]" />
                Core Brand Identity &amp; Offer
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Project / Brand Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Industry / Category
                  </label>
                  <input
                    type="text"
                    value={industry}
                    onChange={(e) => setIndustry(e.target.value)}
                    placeholder="e.g., B2B SaaS, Specialty Coffee, Fitness Coaching"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Website URL
                  </label>
                  <HttpsUrlInput
                    value={websiteUrl}
                    onChange={setWebsiteUrl}
                    placeholder="yourbrand.com"
                    ariaLabel="Active project website URL"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Brand Tagline / Positioning Line
                  </label>
                  <input
                    type="text"
                    value={tagline}
                    onChange={(e) => setTagline(e.target.value)}
                    placeholder="Shown on Reel outros, Carousel footers, and brand positioning"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Default Call-to-Action (CTA)
                  </label>
                  <input
                    type="text"
                    value={defaultCta}
                    onChange={(e) => setDefaultCta(e.target.value)}
                    placeholder="e.g., Start free trial, Book a demo, Shop now"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Product / Brand Description &amp; Key Differentiators
                </label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe your product features, key benefits, pricing model, or unique story. The AI Director injects this context into every generated Reel, Carousel, caption, and prediction for this project."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
                />
              </div>
            </section>

            {/* Section 2: Visual Brand Kit & Optional Host/Narrator */}
            <section className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-6 border-t border-slate-200">
              {/* Visual Palette & Logo */}
              <div className="space-y-4">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <Palette className="w-3.5 h-3.5 text-[#2563EB]" />
                  Visual Identity (Colors &amp; Logo)
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Primary Accent Color
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={primaryColor}
                        onChange={(e) => setPrimaryColor(e.target.value.toUpperCase())}
                        className="w-10 h-9 rounded border border-slate-300 cursor-pointer p-0.5 bg-white"
                      />
                      <input
                        type="text"
                        value={primaryColor}
                        onChange={(e) => setPrimaryColor(e.target.value.toUpperCase())}
                        className="flex-1 px-2.5 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Dark Surface Color
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={darkColor}
                        onChange={(e) => setDarkColor(e.target.value.toUpperCase())}
                        className="w-10 h-9 rounded border border-slate-300 cursor-pointer p-0.5 bg-white"
                      />
                      <input
                        type="text"
                        value={darkColor}
                        onChange={(e) => setDarkColor(e.target.value.toUpperCase())}
                        className="flex-1 px-2.5 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Project Brand Logo (rendered on Reels &amp; Carousels)
                  </label>
                  <div className="flex items-center gap-3 p-3 rounded-lg border border-slate-200 bg-slate-50">
                    {logoUrl ? (
                      <img
                        src={logoUrl}
                        alt="Project logo"
                        className="w-12 h-12 rounded-lg object-contain bg-white border border-slate-200 p-1"
                      />
                    ) : (
                      <div
                        className="w-12 h-12 rounded-lg flex items-center justify-center text-white font-display font-bold text-sm"
                        style={{ backgroundColor: primaryColor }}
                      >
                        {name.slice(0, 2).toUpperCase() || 'BR'}
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-medium text-slate-700">
                        {logoUrl ? 'Custom logo uploaded' : 'Using auto-generated monogram'}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        PNG, SVG, WebP, or JPG up to 3 MB
                      </p>
                    </div>
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      Upload
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => handleUploadImage(e, 'logo')}
                        className="hidden"
                      />
                    </label>
                    {logoUrl && (
                      <button
                        type="button"
                        onClick={() => setLogoUrl(null)}
                        className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                        title="Remove logo"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Optional Narrator / Host / Mascot */}
              <div className="space-y-4">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <UserCircle2 className="w-3.5 h-3.5 text-[#2563EB]" />
                  Optional Narrator / Host / Character
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Host / Character Name (optional)
                    </label>
                    <input
                      type="text"
                      value={narratorName}
                      onChange={(e) => setNarratorName(e.target.value)}
                      placeholder="Leave blank for pure brand voice"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Host Role / Personality
                    </label>
                    <input
                      type="text"
                      value={narratorRole}
                      onChange={(e) => setNarratorRole(e.target.value)}
                      placeholder="e.g., Founder, Product Coach, Brand Mascot"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Default Host Avatar Overlay (optional)
                  </label>
                  <div className="flex items-center gap-3 p-3 rounded-lg border border-slate-200 bg-slate-50">
                    {narratorAvatarUrl ? (
                      <img
                        src={narratorAvatarUrl}
                        alt="Host avatar"
                        className="w-12 h-12 rounded-lg object-cover bg-white border border-slate-200"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-lg bg-slate-200 flex items-center justify-center text-slate-500">
                        <UserCircle2 className="w-6 h-6" />
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-medium text-slate-700">
                        {narratorAvatarUrl ? 'Host avatar active' : 'No host overlay (clean visual frames)'}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        You can also upload multiple Character / Host Poses in this project&apos;s Asset Vault.
                      </p>
                    </div>
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      Upload
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => handleUploadImage(e, 'avatar')}
                        className="hidden"
                      />
                    </label>
                    {narratorAvatarUrl && (
                      <button
                        type="button"
                        onClick={() => setNarratorAvatarUrl(null)}
                        className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                        title="Remove avatar"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </section>

            {/* Section 3: Custom Target Personas & Content Pillars */}
            <section className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-6 border-t border-slate-200">
              {/* Target Personas */}
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <Users className="w-3.5 h-3.5 text-[#2563EB]" />
                  Target Personas ({targetPersonas.length})
                </div>
                <p className="text-xs text-slate-500">
                  Used across Studio generation, AI Strategist recommendations, and Auto-Scheduler audience windows for this project.
                </p>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newPersonaInput}
                    onChange={(e) => setNewPersonaInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddPersona();
                      }
                    }}
                    placeholder="Add persona (e.g., SaaS CTOs, Home Baristas)..."
                    className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
                  />
                  <button
                    type="button"
                    onClick={handleAddPersona}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-slate-100 text-slate-800 text-xs font-semibold hover:bg-slate-200 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {targetPersonas.map((persona) => (
                    <span
                      key={persona}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-medium text-slate-800"
                    >
                      {persona}
                      <button
                        type="button"
                        onClick={() => handleRemovePersona(persona)}
                        className="text-slate-400 hover:text-red-600 cursor-pointer"
                        title={`Remove ${persona}`}
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              </div>

              {/* Content Pillars */}
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <Layers className="w-3.5 h-3.5 text-[#2563EB]" />
                  Content Pillars ({contentPillars.length})
                </div>
                <p className="text-xs text-slate-500">
                  Defines the strategic content mix tracked on your Dashboard and used by the AI Strategist.
                </p>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newPillarInput}
                    onChange={(e) => setNewPillarInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddPillar();
                      }
                    }}
                    placeholder="Add content pillar (e.g., Product Demos, Founder POV)..."
                    className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
                  />
                  <button
                    type="button"
                    onClick={handleAddPillar}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-slate-100 text-slate-800 text-xs font-semibold hover:bg-slate-200 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {contentPillars.map((pillar) => (
                    <span
                      key={pillar}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-medium text-slate-800"
                    >
                      {pillar}
                      <button
                        type="button"
                        onClick={() => handleRemovePillar(pillar)}
                        className="text-slate-400 hover:text-red-600 cursor-pointer"
                        title={`Remove ${pillar}`}
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            </section>

            {/* Section 4: Brand Voice & Guardrails */}
            <section className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-6 border-t border-slate-200">
              <div>
                <label className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                  <Sparkles className="w-3.5 h-3.5 text-[#2563EB]" />
                  Brand Voice &amp; Tone
                </label>
                <textarea
                  rows={4}
                  value={brandVoice}
                  onChange={(e) => setBrandVoice(e.target.value)}
                  placeholder="How should captions, hooks, and voiceovers sound? (e.g., Crisp, friendly, lightly witty, practical, zero buzzwords)"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
                />
              </div>

              <div>
                <label className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#2563EB]" />
                  Brand Guardrails &amp; Rules
                </label>
                <textarea
                  rows={4}
                  value={brandGuardrails}
                  onChange={(e) => setBrandGuardrails(e.target.value)}
                  placeholder="What claims, words, or topics should the AI strictly avoid or emphasize?"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
                />
              </div>
            </section>
          </div>
        </div>
      </form>
    </div>
  );
};
