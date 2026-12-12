import React, { useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  File,
  FileCode2,
  FileText,
  Film,
  Link2,
  Music,
  Plus,
  Search,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import type { AssetType, AssetUploadMode, BrandAsset, BrandWorkspace } from '../types/studio.ts';
import { authFetch } from '../lib/firebase.ts';
import {
  MAX_TEXT_CHARS,
  MAX_UPLOAD_BYTES,
  downloadAssetSafely,
  formatFileSize,
  getFileExtension,
  inferAssetTypeFromFile,
  isRenderableAudioUrl,
  isRenderableImageUrl,
  isRenderableVideoUrl,
  isSafeHttpUrl,
  isTextLikeFile,
  normalizeSafeHttpUrl,
  parseSafeMarkdownBlocks,
  slugifyTag,
} from '../lib/assetUtils.ts';
import { HttpsUrlInput } from './HttpsUrlInput.tsx';
import { OperationTimerBar, useOperationTimer } from './OperationTimerBar.tsx';
import { readFileAsDataUrlWithProgress } from '../lib/operationTimer.ts';
import {
  SPRING_CARD,
  WORKSPACE_CARD_HOVER,
  WORKSPACE_CARD_TAP,
} from '../lib/motionPresets.ts';

interface BrandVaultViewProps {
  workspace: BrandWorkspace;
  assets: BrandAsset[];
  onRefreshAssets: () => void;
  onUseAssetInStudio: (tag: string) => void;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}

const ASSET_FILTERS: Array<{ id: 'all' | AssetType; label: string }> = [
  { id: 'all', label: 'All Assets' },
  { id: 'ui_screenshot', label: 'Visuals & Screens' },
  { id: 'character_pose', label: 'Character / Host Poses' },
  { id: 'logo', label: 'Logos' },
  { id: 'link', label: 'Links' },
  { id: 'text_note', label: 'TXT & Markdown' },
  { id: 'document', label: 'Documents & Files' },
  { id: 'audio_track', label: 'Audio Stems' },
];

const UPLOAD_MODES: Array<{
  id: AssetUploadMode;
  label: string;
  hint: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'file', label: 'Any File', hint: 'Images, PDF, video, audio, CSV, JSON, DOCX, ZIP…', icon: Upload },
  { id: 'link', label: 'Link / URL', hint: 'Docs, Loom, Figma, web pages, media URLs', icon: Link2 },
  { id: 'text', label: 'Text (.txt)', hint: 'Plain text scripts, notes, product specs', icon: FileText },
  { id: 'markdown', label: 'Markdown (.md)', hint: 'Structured briefs, changelogs, brand guides', icon: FileCode2 },
];

const ASSET_TYPE_LABELS: Record<AssetType, string> = {
  ui_screenshot: 'Visual / Screenshot',
  character_pose: 'Character / Host Pose',
  logo: 'Brand Logo',
  screen_recording: 'Screen Recording / Video',
  audio_track: 'Audio Stem',
  link: 'Web Link',
  text_note: 'TXT / Markdown',
  document: 'Document / File',
};

const SafeMarkdownRenderer: React.FC<{ content: string }> = ({ content }) => {
  const blocks = useMemo(() => parseSafeMarkdownBlocks(content), [content]);
  return (
    <div className="space-y-3 text-xs text-slate-700 leading-relaxed">
      {blocks.map((block, idx) => {
        if (block.type === 'h1') {
          return (
            <h1 key={idx} className="font-display text-base font-bold text-[#0B132B]">
              {block.content}
            </h1>
          );
        }
        if (block.type === 'h2') {
          return (
            <h2 key={idx} className="font-display text-sm font-bold text-[#0B132B] pt-1">
              {block.content}
            </h2>
          );
        }
        if (block.type === 'h3') {
          return (
            <h3 key={idx} className="font-semibold text-xs text-[#0B132B]">
              {block.content}
            </h3>
          );
        }
        if (block.type === 'quote') {
          return (
            <blockquote
              key={idx}
              className="border-l-2 border-[#2563EB] pl-3 italic text-slate-600"
            >
              {block.content}
            </blockquote>
          );
        }
        if (block.type === 'code') {
          return (
            <pre
              key={idx}
              className="p-3 rounded-lg bg-[#0B132B] text-slate-100 font-mono text-[11px] overflow-x-auto whitespace-pre"
            >
              {block.content}
            </pre>
          );
        }
        if (block.type === 'ul' && block.items) {
          return (
            <ul key={idx} className="list-disc pl-5 space-y-1">
              {block.items.map((item, i) => (
                <li key={i}>{item}</li>
              ))}
            </ul>
          );
        }
        return <p key={idx}>{block.content}</p>;
      })}
    </div>
  );
};

export const BrandVaultView: React.FC<BrandVaultViewProps> = ({
  workspace,
  assets,
  onRefreshAssets,
  onUseAssetInStudio,
  onNotify,
}) => {
  const [filter, setFilter] = useState<'all' | AssetType>('all');
  const [search, setSearch] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);

  // Multi-format upload state
  const [uploadMode, setUploadMode] = useState<AssetUploadMode>('file');
  const [name, setName] = useState('');
  const [tag, setTag] = useState('');
  const [assetType, setAssetType] = useState<AssetType>('ui_screenshot');

  // File upload state
  const [fileUrl, setFileUrl] = useState('');
  const [fileName, setFileName] = useState('');
  const [fileMime, setFileMime] = useState('');
  const [fileSize, setFileSize] = useState<number>(0);
  const [extractedFileText, setExtractedFileText] = useState('');
  const [dragging, setDragging] = useState(false);

  // Link upload state
  const [linkUrl, setLinkUrl] = useState('');
  const [linkNotes, setLinkNotes] = useState('');

  // Text / Markdown upload state
  const [textContent, setTextContent] = useState('');
  const [markdownTab, setMarkdownTab] = useState<'write' | 'preview'>('write');

  const [submitting, setSubmitting] = useState(false);
  const [playingAudioId, setPlayingAudioId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [previewAsset, setPreviewAsset] = useState<BrandAsset | null>(null);
  const vaultOpTimer = useOperationTimer();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textFileInputRef = useRef<HTMLInputElement | null>(null);

  const filtered = useMemo(() => {
    return assets.filter((a) => {
      if (filter !== 'all' && a.assetType !== filter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const meta = (a.metadata ?? {}) as Record<string, unknown>;
        const metaText = typeof meta.textContent === 'string' ? meta.textContent.toLowerCase() : '';
        const metaNotes = typeof meta.notes === 'string' ? meta.notes.toLowerCase() : '';
        const metaFile = typeof meta.fileName === 'string' ? meta.fileName.toLowerCase() : '';
        return (
          a.name.toLowerCase().includes(q) ||
          a.tag.toLowerCase().includes(q) ||
          a.fileUrl.toLowerCase().includes(q) ||
          metaFile.includes(q) ||
          metaNotes.includes(q) ||
          metaText.includes(q)
        );
      }
      return true;
    });
  }, [assets, filter, search]);

  const resetForm = () => {
    setName('');
    setTag('');
    setFileUrl('');
    setFileName('');
    setFileMime('');
    setFileSize(0);
    setExtractedFileText('');
    setLinkUrl('');
    setLinkNotes('');
    setTextContent('');
    setMarkdownTab('write');
  };

  const handleModeChange = (mode: AssetUploadMode) => {
    setUploadMode(mode);
    if (mode === 'link') {
      setAssetType('link');
    } else if (mode === 'text' || mode === 'markdown') {
      setAssetType('text_note');
    } else if (assetType === 'link' || assetType === 'text_note') {
      setAssetType('ui_screenshot');
    }
  };

  const handleAnyFileRead = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_UPLOAD_BYTES) {
      onNotify(
        `File "${file.name}" is too large (${formatFileSize(file.size)}). Max size is 10 MB.`,
        'error',
      );
      return;
    }

    const ext = getFileExtension(file.name);
    const inferredType = inferAssetTypeFromFile(file);
    setAssetType(inferredType);
    setFileName(file.name);
    setFileSize(file.size);

    // Neutralize active HTML MIME types so uploaded HTML files are stored safely as downloadable text/binary
    const rawMime = file.type || 'application/octet-stream';
    const safeMime =
      rawMime === 'text/html' || rawMime === 'application/xhtml+xml'
        ? 'application/octet-stream'
        : rawMime;
    setFileMime(safeMime);

    const baseName = file.name.replace(/\.[^/.]+$/, '') || file.name;
    if (!name.trim()) setName(baseName);
    if (!tag.trim()) setTag(slugifyTag(baseName));

    vaultOpTimer.start('upload_file', `Reading "${file.name}"`, {
      estimatedTotalMs: Math.max(400, Math.round((file.size / (1024 * 1024)) * 380)),
      stage: `Loading ${formatFileSize(file.size)}...`,
      progressRatio: 0.08,
    });

    try {
      const [rawDataUrl, textPreview] = await Promise.all([
        readFileAsDataUrlWithProgress(file, (ratio, loaded, total) => {
          vaultOpTimer.update({
            progressRatio: ratio,
            stage: `Read ${formatFileSize(loaded)} / ${formatFileSize(total)} (${Math.round(ratio * 100)}%)`,
          });
        }),
        isTextLikeFile(file) && file.size <= 300_000 ? file.text().catch(() => '') : Promise.resolve(''),
      ]);

      let encoded = rawDataUrl;
      if (/^data:(text\/html|application\/xhtml\+xml)/i.test(encoded)) {
        encoded = encoded.replace(
          /^data:(text\/html|application\/xhtml\+xml)/i,
          'data:application/octet-stream',
        );
      }
      setFileUrl(encoded);
      setExtractedFileText(textPreview ? textPreview.slice(0, MAX_TEXT_CHARS) : '');
      vaultOpTimer.finish(`Ready to save "${file.name}"`);

      if (ext === 'md' || ext === 'markdown') {
        onNotify(`Loaded Markdown file "${file.name}" (${formatFileSize(file.size)}).`);
      }
    } catch {
      vaultOpTimer.clear();
      onNotify(`Could not read "${file.name}".`, 'error');
    }
  };

  const handleLoadTextOrMarkdownFile = (file: File | undefined) => {
    if (!file) return;
    if (file.size > 500_000) {
      onNotify('Text/Markdown file exceeds 500 KB inline limit. Upload via "Any File" instead.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setTextContent(reader.result.slice(0, MAX_TEXT_CHARS));
        const baseName = file.name.replace(/\.[^/.]+$/, '') || file.name;
        if (!name.trim()) setName(baseName);
        if (!tag.trim()) setTag(slugifyTag(baseName));
        setFileName(file.name);
      }
    };
    reader.readAsText(file);
  };

  const handleLinkInputChange = (val: string) => {
    setLinkUrl(val);
    const normalized = normalizeSafeHttpUrl(val);
    if (normalized) {
      try {
        const parsed = new URL(normalized);
        const hostLabel = parsed.hostname.replace(/^www\./, '');
        const lastSegment = parsed.pathname.split('/').filter(Boolean).pop();
        if (!name.trim()) {
          setName(lastSegment ? `${hostLabel} — ${lastSegment}` : hostLabel);
        }
        if (!tag.trim()) {
          setTag(slugifyTag(lastSegment || hostLabel));
        }
      } catch {
        // ignore partial typing
      }
    }
  };

  const handleCreateAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !tag.trim()) {
      onNotify('Provide both an asset name and a tag.', 'error');
      return;
    }

    let payloadFileUrl = '';
    let payloadAssetType: AssetType = assetType;
    let payloadMetadata: Record<string, unknown> = {
      source: 'manual_upload',
      uploadMode,
    };

    if (uploadMode === 'file') {
      if (!fileUrl) {
        onNotify('Select or drop a file to upload.', 'error');
        return;
      }
      payloadFileUrl = fileUrl;
      payloadMetadata = {
        ...payloadMetadata,
        fileName: fileName || name.trim(),
        mimeType: fileMime || 'application/octet-stream',
        fileExtension: getFileExtension(fileName || ''),
        fileSize,
        ...(extractedFileText ? { textContent: extractedFileText } : {}),
      };
    } else if (uploadMode === 'link') {
      const normalized = normalizeSafeHttpUrl(linkUrl);
      if (!normalized) {
        onNotify('Enter a valid secure https:// URL.', 'error');
        return;
      }
      payloadFileUrl = normalized;
      payloadAssetType = assetType === 'ui_screenshot' && isRenderableImageUrl(normalized) ? 'ui_screenshot' : 'link';
      payloadMetadata = {
        ...payloadMetadata,
        linkUrl: normalized,
        notes: linkNotes.trim() || undefined,
      };
    } else {
      const trimmedText = textContent.trim();
      if (!trimmedText) {
        onNotify(`Enter ${uploadMode === 'markdown' ? 'Markdown' : 'text'} content before saving.`, 'error');
        return;
      }
      const ext = uploadMode === 'markdown' ? 'md' : 'txt';
      payloadFileUrl = uploadMode === 'markdown' ? 'inline://markdown' : 'inline://text';
      payloadAssetType = 'text_note';
      payloadMetadata = {
        ...payloadMetadata,
        fileName: fileName || `${slugifyTag(name)}.${ext}`,
        mimeType: uploadMode === 'markdown' ? 'text/markdown' : 'text/plain',
        fileExtension: ext,
        fileSize: new Blob([trimmedText]).size,
        textContent: trimmedText.slice(0, MAX_TEXT_CHARS),
      };
    }

    setSubmitting(true);
    vaultOpTimer.start('upload_file', `Uploading "${name.trim()}" to Brand Vault`, {
      estimatedTotalMs: Math.max(850, Math.round((payloadFileUrl.length / 500_000) * 600)),
      stage: 'Transferring & persisting asset to Cloud SQL...',
    });
    try {
      const res = await authFetch('/api/vault', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          tag: tag.trim(),
          assetType: payloadAssetType,
          fileUrl: payloadFileUrl,
          metadata: payloadMetadata,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Upload failed.');
      vaultOpTimer.finish(`Saved "${name.trim()}" to Vault`);
      resetForm();
      setShowAddForm(false);
      onRefreshAssets();
      onNotify(`Saved asset to ${workspace.name}'s Asset Vault.`);
    } catch (err) {
      vaultOpTimer.clear();
      onNotify(err instanceof Error ? err.message : 'Upload failed.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      const res = await authFetch(`/api/vault/${id}`, { method: 'DELETE' });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Delete failed.');
      }
      if (previewAsset?.id === id) setPreviewAsset(null);
      onRefreshAssets();
      onNotify('Asset removed from vault.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not delete asset.', 'error');
    }
  };

  const handleCopy = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      onNotify('Clipboard unavailable in this browser context.', 'error');
    }
  };

  const playSynthStem = (asset: BrandAsset) => {
    if (playingAudioId === asset.id) {
      setPlayingAudioId(null);
      return;
    }
    setPlayingAudioId(asset.id);
    try {
      const ctx = new AudioContext();
      const notes = asset.tag.includes('groove')
        ? [261.63, 329.63, 392.0, 329.63, 293.66, 392.0]
        : [329.63, 392.0, 493.88, 523.25, 392.0, 523.25];
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.value = freq;
        const start = ctx.currentTime + i * 0.28;
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.exponentialRampToValueAtTime(0.11, start + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.25);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.26);
      });
      setTimeout(() => {
        setPlayingAudioId(null);
        ctx.close().catch(() => undefined);
      }, notes.length * 290 + 150);
    } catch {
      setPlayingAudioId(null);
    }
  };

  const textWordCount = useMemo(() => {
    const trimmed = textContent.trim();
    return trimmed ? trimmed.split(/\s+/).length : 0;
  }, [textContent]);

  return (
    <div className="max-w-[1320px] mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6 sm:space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-slate-200">
        <div className="min-w-0">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0B132B]">
            Asset Vault · {workspace.name}
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Store isolated visuals, product screens, character/host poses, logos, web links, plain text (.txt), Markdown (.md), audio stems, and any file for {workspace.name}.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowAddForm((prev) => !prev)}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          Upload Asset
        </button>
      </div>

      <AnimatePresence initial={false}>
        {showAddForm && (
          <motion.form
            initial={{ opacity: 0, y: -8, scale: 0.99 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.99 }}
            transition={{ type: 'spring', stiffness: 380, damping: 30 }}
            onSubmit={handleCreateAsset}
            className="p-4 sm:p-5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-5"
          >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="font-display text-sm font-bold text-[#0B132B]">
                Add Asset to Vault
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                Choose an upload format — files, URLs, TXT, or Markdown can all be pinned directly into Studio briefs.
              </div>
            </div>

            {/* 4-Format Upload Mode Selector */}
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
              {UPLOAD_MODES.map((m) => {
                const Icon = m.icon;
                const active = uploadMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => handleModeChange(m.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-white text-[#0B132B] shadow-xs'
                        : 'text-slate-600 hover:text-[#0B132B]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {m.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Core Asset Identity Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                Asset Name
              </label>
              <input
                type="text"
                placeholder={
                  uploadMode === 'link'
                    ? 'e.g. Product Launch Landing Page'
                    : uploadMode === 'markdown'
                      ? 'e.g. Q2 Launch Messaging Guide'
                      : uploadMode === 'text'
                        ? 'e.g. Customer Testimonial Notes'
                        : 'e.g. Hero Visual, Product Screen, or Deck PDF'
                }
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#2563EB]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                Studio Tag
              </label>
              <input
                type="text"
                placeholder="e.g. product_hero_v1"
                value={tag}
                onChange={(e) => setTag(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#2563EB]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                Vault Category
              </label>
              <select
                value={assetType}
                onChange={(e) => setAssetType(e.target.value as AssetType)}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#2563EB]"
              >
                <option value="ui_screenshot">Visual / Screenshot</option>
                <option value="character_pose">Character / Host Pose</option>
                <option value="logo">Brand Logo</option>
                <option value="screen_recording">Screen Recording / Video</option>
                <option value="audio_track">Audio Track / Stem</option>
                <option value="link">Web Link / Reference URL</option>
                <option value="text_note">Text / Markdown Note</option>
                <option value="document">Document / Any File</option>
              </select>
            </div>
          </div>

          {/* Mode-Specific Upload Input */}
          {uploadMode === 'file' && (
            <div className="space-y-3">
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  handleAnyFileRead(e.dataTransfer.files?.[0]);
                }}
                className={`rounded-xl border border-dashed p-5 transition-colors flex flex-col sm:flex-row items-center justify-between gap-4 ${
                  dragging
                    ? 'border-[#2563EB] bg-blue-50/50'
                    : 'border-slate-300 bg-white'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-lg bg-slate-100 text-[#0B132B] flex items-center justify-center shrink-0">
                    <Upload className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#0B132B] truncate">
                      {fileName ? fileName : 'Drop any file here or browse from your device'}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {fileName
                        ? `${fileMime || 'application/octet-stream'} · ${formatFileSize(fileSize)}${extractedFileText ? ' · Text extracted for AI Studio' : ''}`
                        : 'Supports all file types: PNG, JPG, SVG, MP4, MP3, PDF, TXT, MD, CSV, JSON, DOCX, ZIP (up to 10 MB)'}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#0B132B] bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {fileUrl ? 'Replace File' : 'Browse Any File'}
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    onChange={(e) => handleAnyFileRead(e.target.files?.[0])}
                    className="hidden"
                  />
                </div>
              </div>

              {fileUrl && isRenderableImageUrl(fileUrl, fileMime) && (
                <div className="flex items-center gap-3 p-2.5 rounded-lg border border-slate-200 bg-white">
                  <img
                    src={fileUrl}
                    alt="Upload preview"
                    className="h-14 w-20 rounded object-contain border border-slate-100 bg-slate-50"
                  />
                  <div className="text-xs text-slate-600">
                    Image preview ready for Remotion Reels &amp; Carousel slides.
                  </div>
                </div>
              )}

              {extractedFileText && (
                <div className="p-3 rounded-lg border border-slate-200 bg-white space-y-1">
                  <div className="text-[11px] font-medium text-slate-500">
                    Extracted Text Preview (automatically available to AI Studio)
                  </div>
                  <pre className="text-[11px] font-mono text-slate-700 whitespace-pre-wrap line-clamp-4">
                    {extractedFileText}
                  </pre>
                </div>
              )}
            </div>
          )}

          {uploadMode === 'link' && (
            <div className="space-y-3 p-4 rounded-xl border border-slate-200 bg-white">
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  External URL (HTTPS only)
                </label>
                <HttpsUrlInput
                  size="sm"
                  value={linkUrl}
                  onChange={handleLinkInputChange}
                  onInsecureAttempt={(msg) => onNotify(msg, 'error')}
                  placeholder="yourbrand.com/docs/launch-notes"
                  ariaLabel="External HTTPS asset URL"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Context Notes for AI Director (optional)
                </label>
                <textarea
                  rows={2}
                  placeholder="Summarize key points, stats, or talking points from this link so Social Studio can reference them when pinned..."
                  value={linkNotes}
                  onChange={(e) => setLinkNotes(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#2563EB]"
                />
              </div>
            </div>
          )}

          {(uploadMode === 'text' || uploadMode === 'markdown') && (
            <div className="space-y-3 p-4 rounded-xl border border-slate-200 bg-white">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-[#0B132B]">
                    {uploadMode === 'markdown' ? 'Markdown (.md) Editor' : 'Plain Text (.txt) Editor'}
                  </span>
                  <span className="text-[11px] font-mono tabular-nums text-slate-500">
                    {textWordCount} words · {textContent.length.toLocaleString()} chars
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  {uploadMode === 'markdown' && (
                    <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-md">
                      <button
                        type="button"
                        onClick={() => setMarkdownTab('write')}
                        className={`px-2.5 py-1 text-[11px] font-medium rounded cursor-pointer ${
                          markdownTab === 'write'
                            ? 'bg-white text-[#0B132B] shadow-xs'
                            : 'text-slate-600'
                        }`}
                      >
                        Write
                      </button>
                      <button
                        type="button"
                        onClick={() => setMarkdownTab('preview')}
                        className={`px-2.5 py-1 text-[11px] font-medium rounded cursor-pointer ${
                          markdownTab === 'preview'
                            ? 'bg-white text-[#0B132B] shadow-xs'
                            : 'text-slate-600'
                        }`}
                      >
                        Preview
                      </button>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => textFileInputRef.current?.click()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-md hover:bg-slate-100 cursor-pointer"
                  >
                    <Upload className="w-3 h-3" />
                    Load .{uploadMode === 'markdown' ? 'md' : 'txt'} File
                  </button>
                  <input
                    ref={textFileInputRef}
                    type="file"
                    accept={uploadMode === 'markdown' ? '.md,.markdown,.txt,text/*' : '.txt,.md,.csv,.json,text/*'}
                    onChange={(e) => handleLoadTextOrMarkdownFile(e.target.files?.[0])}
                    className="hidden"
                  />
                </div>
              </div>

              {uploadMode === 'markdown' && markdownTab === 'preview' ? (
                <div className="min-h-[140px] max-h-[280px] overflow-y-auto p-3.5 rounded-lg border border-slate-200 bg-slate-50/60">
                  {textContent.trim() ? (
                    <SafeMarkdownRenderer content={textContent} />
                  ) : (
                    <div className="text-xs text-slate-400">
                      Nothing to preview yet. Switch to Write to compose Markdown.
                    </div>
                  )}
                </div>
              ) : (
                <textarea
                  rows={6}
                  value={textContent}
                  onChange={(e) => setTextContent(e.target.value.slice(0, MAX_TEXT_CHARS))}
                  placeholder={
                    uploadMode === 'markdown'
                      ? '# Campaign Messaging Brief\n\n- Core benefit #1\n- Proof point or customer quote\n\n> Brand positioning takeaway'
                      : 'Paste plain text scripts, customer testimonials, pricing bullet points, or feature notes...'
                  }
                  className="w-full px-3 py-2.5 text-xs font-mono text-[#0B132B] bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#2563EB]"
                />
              )}
            </div>
          )}

          {(vaultOpTimer.activeOp || vaultOpTimer.lastCompleted) && (
            <OperationTimerBar
              operation={vaultOpTimer.activeOp}
              completed={vaultOpTimer.lastCompleted}
              compact
              tone="blue"
            />
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                resetForm();
                setShowAddForm(false);
              }}
              className="px-3 py-2 text-xs font-medium text-slate-600 hover:text-[#0B132B] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0B132B] hover:bg-slate-800 disabled:opacity-50 rounded-lg cursor-pointer"
            >
              {submitting ? 'Saving...' : 'Save to Vault'}
            </button>
          </div>
        </motion.form>
        )}
      </AnimatePresence>

      {/* Filter Tabs & Search */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
          {ASSET_FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                filter === f.id
                  ? 'bg-white text-[#0B132B] shadow-xs'
                  : 'text-slate-600 hover:text-[#0B132B]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by tag, name, or text..."
            className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#2563EB]"
          />
        </div>
      </div>

      {/* Asset Grid */}
      {filtered.length === 0 ? (
        <div className="p-10 text-center rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-500">
          No brand assets match this filter.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtered.map((asset, idx) => {
            const meta = (asset.metadata ?? {}) as Record<string, unknown>;
            const metaMime = typeof meta.mimeType === 'string' ? meta.mimeType : undefined;
            const metaFileName = typeof meta.fileName === 'string' ? meta.fileName : undefined;
            const metaExt = typeof meta.fileExtension === 'string' ? meta.fileExtension : '';
            const metaSize = typeof meta.fileSize === 'number' ? meta.fileSize : undefined;
            const metaText = typeof meta.textContent === 'string' ? meta.textContent : undefined;
            const metaNotes = typeof meta.notes === 'string' ? meta.notes : undefined;
            const metaMode = typeof meta.uploadMode === 'string' ? meta.uploadMode : undefined;

            const isSynthAudio = asset.fileUrl.startsWith('synth://');
            const isUploadedAudio = isRenderableAudioUrl(asset.fileUrl, metaMime);
            const isVideo = isRenderableVideoUrl(asset.fileUrl, metaMime);
            const isImage =
              asset.assetType !== 'link' &&
              asset.assetType !== 'text_note' &&
              isRenderableImageUrl(asset.fileUrl, metaMime);
            const isLink = asset.assetType === 'link' && isSafeHttpUrl(asset.fileUrl);
            const isTextOrMd =
              asset.assetType === 'text_note' ||
              asset.fileUrl === 'inline://text' ||
              asset.fileUrl === 'inline://markdown';

            let linkHost = '';
            if (isLink) {
              try {
                linkHost = new URL(asset.fileUrl).hostname.replace(/^www\./, '');
              } catch {
                linkHost = 'External link';
              }
            }

            return (
              <motion.div
                key={asset.id}
                layout
                initial={{ opacity: 0, y: 14, scale: 0.985 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                whileHover={WORKSPACE_CARD_HOVER}
                whileTap={WORKSPACE_CARD_TAP}
                transition={{
                  ...SPRING_CARD,
                  delay: Math.min(idx * 0.04, 0.24),
                }}
                className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-white overflow-hidden hover:border-[#2563EB]/40 transition-colors will-change-transform"
              >
                <div className="aspect-[4/3] bg-slate-50 border-b border-slate-100 flex items-center justify-center p-4 overflow-hidden">
                  {isSynthAudio ? (
                    <div className="flex flex-col items-center gap-3 text-center">
                      <div className="w-12 h-12 rounded-xl bg-[#0B132B] text-white flex items-center justify-center">
                        <Music className="w-5 h-5" />
                      </div>
                      <button
                        type="button"
                        onClick={() => playSynthStem(asset)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#2563EB] bg-white border border-slate-200 rounded-lg hover:bg-blue-50 cursor-pointer"
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                        {playingAudioId === asset.id ? 'Playing Preview...' : 'Audition Stem'}
                      </button>
                    </div>
                  ) : isUploadedAudio ? (
                    <div className="w-full flex flex-col items-center gap-3 px-2">
                      <div className="w-11 h-11 rounded-xl bg-[#0B132B] text-white flex items-center justify-center">
                        <Music className="w-5 h-5" />
                      </div>
                      <audio controls src={asset.fileUrl} className="w-full h-9" />
                    </div>
                  ) : isVideo ? (
                    <video
                      controls
                      src={asset.fileUrl}
                      className="w-full h-full object-contain rounded-lg bg-[#0B132B]"
                    />
                  ) : isImage ? (
                    <img
                      src={asset.fileUrl}
                      alt={asset.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-contain"
                    />
                  ) : isLink ? (
                    <div className="w-full h-full flex flex-col justify-between p-3 rounded-lg bg-white border border-slate-200">
                      <div className="flex items-center gap-2 text-[#2563EB]">
                        <Link2 className="w-4 h-4 shrink-0" />
                        <span className="text-xs font-semibold truncate">{linkHost}</span>
                      </div>
                      <div className="text-[11px] font-mono text-slate-600 break-all line-clamp-3">
                        {asset.fileUrl}
                      </div>
                      {metaNotes ? (
                        <p className="text-[11px] text-slate-500 line-clamp-2">{metaNotes}</p>
                      ) : (
                        <div className="text-[11px] text-slate-400">External reference URL</div>
                      )}
                    </div>
                  ) : isTextOrMd ? (
                    <div className="w-full h-full flex flex-col justify-between p-3 rounded-lg bg-white border border-slate-200 overflow-hidden">
                      <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-100">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0B132B]">
                          {metaMode === 'markdown' || metaExt === 'md' ? (
                            <FileCode2 className="w-3.5 h-3.5 text-[#2563EB]" />
                          ) : (
                            <FileText className="w-3.5 h-3.5 text-[#2563EB]" />
                          )}
                          <span>{metaMode === 'markdown' || metaExt === 'md' ? 'Markdown (.md)' : 'Plain Text (.txt)'}</span>
                        </div>
                        {metaSize ? (
                          <span className="text-[11px] font-mono tabular-nums text-slate-400">
                            {formatFileSize(metaSize)}
                          </span>
                        ) : null}
                      </div>
                      <pre className="text-[11px] font-mono text-slate-600 whitespace-pre-wrap line-clamp-5 flex-1 pt-2 overflow-hidden">
                        {metaText || 'Empty note'}
                      </pre>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center justify-center gap-2 text-center p-3">
                      <div className="w-12 h-12 rounded-xl bg-white border border-slate-200 text-[#0B132B] flex items-center justify-center">
                        {asset.assetType === 'screen_recording' ? (
                          <Film className="w-5 h-5 text-[#2563EB]" />
                        ) : (
                          <File className="w-5 h-5 text-[#2563EB]" />
                        )}
                      </div>
                      <div className="text-xs font-mono font-semibold uppercase text-[#0B132B]">
                        {metaExt ? `.${metaExt}` : 'FILE'}
                      </div>
                      <div className="text-[11px] text-slate-500 max-w-[200px] truncate">
                        {metaFileName || metaMime || 'Uploaded file'}
                      </div>
                      {metaSize ? (
                        <div className="text-[11px] font-mono tabular-nums text-slate-400">
                          {formatFileSize(metaSize)}
                        </div>
                      ) : null}
                    </div>
                  )}
                </div>

                <div className="p-4 space-y-3">
                  <div>
                    <div className="text-xs font-mono text-[#2563EB]">{asset.tag}</div>
                    <div className="text-sm font-semibold text-[#0B132B] mt-0.5 truncate">
                      {asset.name}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5 flex items-center gap-2">
                      <span>{ASSET_TYPE_LABELS[asset.assetType] || asset.assetType.replace('_', ' ')}</span>
                      {metaSize ? (
                        <span className="font-mono tabular-nums text-slate-400">
                          · {formatFileSize(metaSize)}
                        </span>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => onUseAssetInStudio(asset.tag)}
                        className="text-xs font-semibold text-[#2563EB] hover:text-[#1D4ED8] cursor-pointer"
                      >
                        Use in Studio
                      </button>

                      {isLink && (
                        <a
                          href={asset.fileUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-[#0B132B]"
                        >
                          <ExternalLink className="w-3 h-3" />
                          Open
                        </a>
                      )}

                      {metaText && (
                        <button
                          type="button"
                          onClick={() => setPreviewAsset(asset)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-[#0B132B] cursor-pointer"
                        >
                          <Eye className="w-3 h-3" />
                          Read
                        </button>
                      )}

                      {!isLink && !isSynthAudio && (asset.fileUrl.startsWith('data:') || metaText) && (
                        <button
                          type="button"
                          onClick={() => {
                            const downloadName =
                              metaFileName ||
                              `${asset.tag}${metaExt ? `.${metaExt}` : isTextOrMd ? '.txt' : ''}`;
                            vaultOpTimer.start('download_file', `Downloading "${downloadName}"`, {
                              estimatedTotalMs: 450,
                              stage: 'Preparing file download...',
                              progressRatio: 0.4,
                            });
                            downloadAssetSafely({
                              fileName: downloadName,
                              fileUrl: asset.fileUrl,
                              textContent: metaText,
                              mimeType: metaMime,
                            });
                            const elapsedMs = vaultOpTimer.finish(`Downloaded "${downloadName}"`);
                            onNotify(
                              `Downloaded "${downloadName}" (${(Math.max(50, elapsedMs) / 1000).toFixed(2)}s).`,
                            );
                          }}
                          className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-[#0B132B] cursor-pointer"
                          title="Download file"
                        >
                          <Download className="w-3 h-3" />
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      {isLink && (
                        <button
                          type="button"
                          onClick={() => handleCopy(asset.id, asset.fileUrl)}
                          className="text-slate-400 hover:text-[#0B132B] transition-colors cursor-pointer"
                          aria-label="Copy link"
                          title="Copy link"
                        >
                          {copiedId === asset.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDelete(asset.id)}
                        className="text-slate-400 hover:text-red-600 transition-colors cursor-pointer"
                        aria-label="Delete asset"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}

      {/* Safe Text / Markdown Reader Modal */}
      <AnimatePresence>
        {previewAsset && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="fixed inset-0 z-50 bg-[#0B132B]/50 flex items-center justify-center p-4"
            onClick={() => setPreviewAsset(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ type: 'spring', stiffness: 400, damping: 30 }}
              className="w-full max-w-2xl max-h-[82vh] flex flex-col rounded-xl bg-white border border-slate-200 shadow-xl overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="text-xs font-mono text-[#2563EB]">{previewAsset.tag}</div>
                <div className="font-display text-base font-bold text-[#0B132B] truncate">
                  {previewAsset.name}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    handleCopy(
                      `modal-${previewAsset.id}`,
                      String((previewAsset.metadata as Record<string, unknown>)?.textContent || ''),
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  {copiedId === `modal-${previewAsset.id}` ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      Copy Text
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewAsset(null)}
                  className="p-1.5 text-slate-400 hover:text-[#0B132B] cursor-pointer"
                  aria-label="Close preview"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-5 overflow-y-auto flex-1 bg-slate-50/50">
              {((previewAsset.metadata as Record<string, unknown>)?.uploadMode === 'markdown' ||
                (previewAsset.metadata as Record<string, unknown>)?.fileExtension === 'md') ? (
                <SafeMarkdownRenderer
                  content={String(
                    (previewAsset.metadata as Record<string, unknown>)?.textContent || '',
                  )}
                />
              ) : (
                <pre className="text-xs font-mono text-slate-700 whitespace-pre-wrap leading-relaxed">
                  {String((previewAsset.metadata as Record<string, unknown>)?.textContent || '')}
                </pre>
              )}
            </div>
          </motion.div>
        </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
