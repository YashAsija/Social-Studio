import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Player } from '@remotion/player';
import {
  AlertTriangle,
  Calendar,
  Check,
  Copy,
  Download,
  File,
  FileCode2,
  FileText,
  Film,
  Globe,
  ImagePlus,
  Layers,
  Link2,
  Mic,
  Play,
  Plus,
  QrCode,
  Save,
  Send,
  ShieldCheck,
  Sparkles,
  Square,
  Upload,
  Volume2,
  X,
  Zap,
} from 'lucide-react';
import type {
  BgMusicSettings,
  BrandAsset,
  BrandWorkspace,
  CarouselSlideData,
  CharacterPoseKey,
  ContentPillar,
  ContentProject,
  OptimalSlotCandidate,
  OptimizationTip,
  ProjectFormat,
  ReelScene,
  SocialAccountAudit,
  SocialPlatform,
  StrategySuggestion,
  StudioReferenceAttachment,
  TargetPersona,
  VideoSettings,
  VoiceSettings,
  WorkspaceVisualContext,
} from '../types/studio.ts';
import { PerformancePredictorPanel } from './PerformancePredictorPanel.tsx';
import { StudioProductionControls } from './StudioProductionControls.tsx';
import { AudioWaveformVisualizer, type WaveformMarker } from './AudioWaveformVisualizer.tsx';
import {
  DEFAULT_CONTENT_PILLARS,
  DEFAULT_TARGET_PERSONAS,
} from '../lib/brandConstants.ts';
import {
  BG_MUSIC_PRESETS,
  DEFAULT_MUSIC_SETTINGS,
  DEFAULT_VIDEO_SETTINGS,
  DEFAULT_VOICE_SETTINGS,
  VOICE_EMOTION_TONES,
  VOICE_LANGUAGES,
  getPreviewCompositionDimensions,
  getVideoDimensions,
} from '../lib/studioMediaPresets.ts';
import {
  POST_TYPE_LABELS,
  computeDuplicacyAgainstHistory,
} from '../lib/socialAuditUtils.ts';
import { getMusicPresetDataUrl } from '../lib/musicSynth.ts';
import { ReelMaster, calculateReelTotalFrames } from '../remotion/ReelMaster.tsx';
import { CarouselCanvas } from './CarouselCanvas.tsx';
import { HttpsUrlInput } from './HttpsUrlInput.tsx';
import {
  exportProjectZipPack,
  exportReelVideoFile,
  generateMobileHandoffQr,
  renderSlideToPngBlob,
  triggerDownload,
} from '../lib/mediaExporter.ts';
import { authFetch } from '../lib/firebase.ts';
import { OperationTimerBar, useOperationTimer } from './OperationTimerBar.tsx';
import { readFileAsDataUrlWithProgress } from '../lib/operationTimer.ts';
import {
  MAX_TEXT_CHARS,
  MAX_UPLOAD_BYTES,
  formatFileSize,
  getFileExtension,
  isTextLikeFile,
  normalizeSafeHttpUrl,
} from '../lib/assetUtils.ts';

interface StudioViewProps {
  workspace: BrandWorkspace;
  activeProject: ContentProject | null;
  vaultAssets: BrandAsset[];
  socialAccounts?: SocialAccountAudit[];
  suggestions: StrategySuggestion[];
  draftPrompt: string;
  draftFormat: ProjectFormat;
  draftPersona?: TargetPersona;
  draftPillar?: ContentPillar;
  draftVaultTags: string[];
  draftTargetSocialAccountId?: string;
  onProjectSaved: (project: ContentProject) => void;
  onSelectSuggestion: (suggestion: StrategySuggestion) => void;
  onOpenSocialAccounts?: () => void;
  onNotify: (message: string, tone?: 'info' | 'error') => void;
}

const FORMAT_OPTIONS: Array<{ id: ProjectFormat; label: string; ratio: string }> = [
  { id: 'reel', label: 'Video / Reel', ratio: 'Multi' },
  { id: 'carousel', label: 'Carousel', ratio: '4:5' },
  { id: 'single_post', label: 'Single Post', ratio: '1:1' },
  { id: 'omnichannel_pack', label: 'Omnichannel Pack', ratio: 'All' },
];

type CopyPlatform = 'instagram' | 'linkedin' | 'x' | 'facebook';

export const StudioView: React.FC<StudioViewProps> = ({
  workspace,
  activeProject,
  vaultAssets,
  socialAccounts = [],
  suggestions,
  draftPrompt,
  draftFormat,
  draftPersona,
  draftPillar,
  draftVaultTags,
  draftTargetSocialAccountId,
  onProjectSaved,
  onSelectSuggestion,
  onOpenSocialAccounts,
  onNotify,
}) => {
  const [prompt, setPrompt] = useState(draftPrompt);
  const [format, setFormat] = useState<ProjectFormat>(draftFormat);
  const [selectedPillar, setSelectedPillar] = useState<ContentPillar | ''>(draftPillar ?? '');
  const [selectedPersona, setSelectedPersona] = useState<TargetPersona | ''>(draftPersona ?? '');
  const [selectedVaultTags, setSelectedVaultTags] = useState<string[]>(draftVaultTags);
  const [targetSocialAccountId, setTargetSocialAccountId] = useState<string>(
    draftTargetSocialAccountId ?? '',
  );
  const [attachments, setAttachments] = useState<StudioReferenceAttachment[]>([]);
  const [attachMode, setAttachMode] = useState<'file' | 'link' | 'text' | 'markdown'>('file');
  const [linkDraftUrl, setLinkDraftUrl] = useState('');
  const [linkDraftLabel, setLinkDraftLabel] = useState('');
  const [textDraftTitle, setTextDraftTitle] = useState('');
  const [textDraftBody, setTextDraftBody] = useState('');
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [synthesizingVoice, setSynthesizingVoice] = useState(false);
  const composerTimer = useOperationTimer();
  const voiceoverTimer = useOperationTimer();
  const exportTimer = useOperationTimer();
  const [composerVoiceSettings, setComposerVoiceSettings] =
    useState<VoiceSettings>(DEFAULT_VOICE_SETTINGS);
  const [composerMusicSettings, setComposerMusicSettings] =
    useState<BgMusicSettings>(DEFAULT_MUSIC_SETTINGS);
  const [composerVideoSettings, setComposerVideoSettings] =
    useState<VideoSettings>(DEFAULT_VIDEO_SETTINGS);

  const [workingProject, setWorkingProject] = useState<ContentProject | null>(activeProject);
  const [previewMode, setPreviewMode] = useState<'reel' | 'carousel'>(
    activeProject?.format === 'carousel' || activeProject?.format === 'single_post'
      ? 'carousel'
      : 'reel',
  );

  useEffect(() => {
    setTargetSocialAccountId(draftTargetSocialAccountId ?? '');
  }, [draftTargetSocialAccountId]);

  const totalIndexedSocialPosts = useMemo(
    () => socialAccounts.reduce((sum, acc) => sum + acc.posts.length, 0),
    [socialAccounts],
  );

  const liveBriefDedupeReport = useMemo(() => {
    if (totalIndexedSocialPosts === 0 || prompt.trim().length < 8) return null;
    return computeDuplicacyAgainstHistory(prompt, socialAccounts, {
      accountId: targetSocialAccountId || undefined,
    });
  }, [prompt, socialAccounts, targetSocialAccountId, totalIndexedSocialPosts]);
  const [activeSlideIndex, setActiveSlideIndex] = useState(0);
  const [copyTab, setCopyTab] = useState<CopyPlatform>('instagram');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [exportingVideoPct, setExportingVideoPct] = useState<number | null>(null);
  const [exportingZip, setExportingZip] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [scheduleDate, setScheduleDate] = useState<string>('');
  const [showScheduleBar, setShowScheduleBar] = useState(false);
  const [optimalSlots, setOptimalSlots] = useState<OptimalSlotCandidate[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [pushingPlatform, setPushingPlatform] = useState(false);
  const [isMixPlaying, setIsMixPlaying] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const voiceStemAudioRef = useRef<HTMLAudioElement | null>(null);
  const musicStemAudioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    setPrompt(draftPrompt);
  }, [draftPrompt]);

  useEffect(() => {
    setFormat(draftFormat);
  }, [draftFormat]);

  useEffect(() => {
    setSelectedPillar(draftPillar ?? '');
  }, [draftPillar]);

  useEffect(() => {
    setSelectedPersona(draftPersona ?? '');
  }, [draftPersona]);

  useEffect(() => {
    setSelectedVaultTags(draftVaultTags);
  }, [draftVaultTags]);

  useEffect(() => {
    setWorkingProject(activeProject);
    setActiveSlideIndex(0);
    if (activeProject) {
      setPreviewMode(
        activeProject.format === 'carousel' || activeProject.format === 'single_post'
          ? 'carousel'
          : 'reel',
      );
      if (activeProject.scheduledFor) {
        setScheduleDate(new Date(activeProject.scheduledFor).toISOString().slice(0, 16));
      } else {
        const tomorrow = new Date(Date.now() + 86400000);
        tomorrow.setHours(11, 0, 0, 0);
        setScheduleDate(tomorrow.toISOString().slice(0, 16));
      }
    }
  }, [activeProject]);

  useEffect(() => {
    setOptimalSlots([]);
    setQrDataUrl(null);
    setAttachments([]);
  }, [workspace.id]);

  const contentPillars = useMemo(
    () =>
      workspace.contentPillars.length > 0
        ? workspace.contentPillars
        : DEFAULT_CONTENT_PILLARS,
    [workspace.contentPillars],
  );

  const targetPersonas = useMemo(
    () =>
      workspace.targetPersonas.length > 0
        ? workspace.targetPersonas
        : DEFAULT_TARGET_PERSONAS,
    [workspace.targetPersonas],
  );

  const brandContext = useMemo<WorkspaceVisualContext>(() => {
    const characterPoseMap: Record<string, string> = {};
    for (const asset of vaultAssets) {
      if (asset.assetType === 'character_pose' && asset.fileUrl) {
        characterPoseMap[asset.tag] = asset.fileUrl;
      }
    }
    return {
      name: workspace.name,
      tagline: workspace.tagline,
      websiteUrl: workspace.websiteUrl,
      primaryColor: workspace.primaryColor,
      darkColor: workspace.darkColor,
      logoUrl: workspace.logoUrl,
      narratorName: workspace.narratorName,
      narratorAvatarUrl: workspace.narratorAvatarUrl,
      defaultCta: workspace.defaultCta,
      characterPoseMap,
    };
  }, [workspace, vaultAssets]);

  const characterPoseOptions = useMemo<Array<{ value: CharacterPoseKey; label: string }>>(() => {
    const opts: Array<{ value: CharacterPoseKey; label: string }> = [
      { value: 'none', label: 'No Overlay' },
    ];
    if (workspace.narratorAvatarUrl) {
      opts.push({
        value: 'narrator_avatar',
        label: workspace.narratorName ? `${workspace.narratorName} (Avatar)` : 'Host Avatar',
      });
    }
    for (const asset of vaultAssets) {
      if (asset.assetType === 'character_pose') {
        opts.push({ value: asset.tag, label: asset.name });
      }
    }
    return opts;
  }, [workspace.narratorAvatarUrl, workspace.narratorName, vaultAssets]);

  const uiVaultAssets = useMemo(
    () => vaultAssets.filter((a) => a.assetType === 'ui_screenshot' || a.assetType === 'logo'),
    [vaultAssets],
  );

  const pinnableVaultAssets = useMemo(
    () =>
      vaultAssets.filter(
        (a) =>
          a.assetType === 'ui_screenshot' ||
          a.assetType === 'logo' ||
          a.assetType === 'link' ||
          a.assetType === 'text_note' ||
          a.assetType === 'document',
      ),
    [vaultAssets],
  );

  const handleFilesSelected = async (files: FileList | null) => {
    if (!files) return;
    const remainingSlots = Math.max(0, 8 - attachments.length);
    const incoming = Array.from(files).slice(0, remainingSlots);
    if (incoming.length === 0) return;

    const totalBytes = incoming.reduce((sum, f) => sum + f.size, 0);
    composerTimer.start(
      'upload_file',
      `Uploading ${incoming.length === 1 ? `"${incoming[0].name}"` : `${incoming.length} files`}`,
      {
        estimatedTotalMs: Math.max(400, Math.round((totalBytes / (1024 * 1024)) * 350)),
        stage: `Reading ${formatFileSize(totalBytes)}...`,
        progressRatio: 0.08,
      },
    );

    let processed = 0;
    for (const file of incoming) {
      if (file.size > MAX_UPLOAD_BYTES) {
        onNotify(`"${file.name}" exceeds the 10 MB limit.`, 'error');
        processed += 1;
        continue;
      }

      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const ext = getFileExtension(file.name);

      if (/^image\/(png|jpeg|jpg|webp)$/i.test(file.type)) {
        try {
          const result = await readFileAsDataUrlWithProgress(file, (ratio) => {
            composerTimer.update({
              progressRatio: (processed + ratio) / incoming.length,
              stage: `Uploading image ${file.name} (${Math.round(ratio * 100)}%)...`,
            });
          });
          setAttachments((prev) => [
            ...prev.slice(0, 7),
            {
              id,
              kind: 'image',
              name: file.name,
              mimeType: file.type,
              sizeBytes: file.size,
              dataUrl: result,
            },
          ]);
        } catch {
          onNotify(`Could not read "${file.name}".`, 'error');
        }
        processed += 1;
        continue;
      }

      if (isTextLikeFile(file) && file.size <= 300_000) {
        try {
          const textContent = await file.text();
          setAttachments((prev) => [
            ...prev.slice(0, 7),
            {
              id,
              kind: ext === 'md' || ext === 'markdown' ? 'markdown' : 'text',
              name: file.name,
              mimeType: file.type || 'text/plain',
              sizeBytes: file.size,
              textContent: textContent.slice(0, MAX_TEXT_CHARS),
            },
          ]);
        } catch {
          onNotify(`Could not read "${file.name}".`, 'error');
        }
        processed += 1;
        composerTimer.update({
          progressRatio: processed / incoming.length,
          stage: `Loaded ${file.name}`,
        });
        continue;
      }

      setAttachments((prev) => [
        ...prev.slice(0, 7),
        {
          id,
          kind: 'file',
          name: file.name,
          mimeType: file.type || (ext ? `.${ext} file` : 'application/octet-stream'),
          sizeBytes: file.size,
        },
      ]);
      processed += 1;
      composerTimer.update({
        progressRatio: processed / incoming.length,
        stage: `Attached ${file.name}`,
      });
    }

    composerTimer.finish(
      `Uploaded ${incoming.length === 1 ? incoming[0].name : `${incoming.length} files`}`,
    );
  };

  const handleAttachLink = () => {
    const normalized = normalizeSafeHttpUrl(linkDraftUrl);
    if (!normalized) {
      onNotify('Enter a valid secure https:// URL.', 'error');
      return;
    }
    let fallbackName = normalized;
    try {
      fallbackName = new URL(normalized).hostname.replace(/^www\./, '');
    } catch {
      // keep full URL
    }
    setAttachments((prev) => [
      ...prev.slice(0, 7),
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        kind: 'link',
        name: linkDraftLabel.trim() || fallbackName,
        url: normalized,
      },
    ]);
    setLinkDraftUrl('');
    setLinkDraftLabel('');
  };

  const handleAttachTextOrMarkdown = () => {
    const body = textDraftBody.trim();
    if (!body) {
      onNotify(`Enter ${attachMode === 'markdown' ? 'Markdown' : 'text'} content first.`, 'error');
      return;
    }
    const kind = attachMode === 'markdown' ? 'markdown' : 'text';
    setAttachments((prev) => [
      ...prev.slice(0, 7),
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        kind,
        name:
          textDraftTitle.trim() ||
          (kind === 'markdown' ? 'brief-notes.md' : 'brief-notes.txt'),
        mimeType: kind === 'markdown' ? 'text/markdown' : 'text/plain',
        sizeBytes: new Blob([body]).size,
        textContent: body.slice(0, MAX_TEXT_CHARS),
      },
    ]);
    setTextDraftTitle('');
    setTextDraftBody('');
  };

  const toggleVaultTag = (tag: string) => {
    setSelectedVaultTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
    );
  };

  const handleGenerate = async () => {
    if (prompt.trim().length < 5) {
      onNotify('Enter a short creative brief before generating.', 'error');
      return;
    }
    setGenerating(true);
    const includesVoice = format === 'reel' || format === 'omnichannel_pack';
    const formatLabel =
      format === 'reel'
        ? 'Video / Reel'
        : format === 'carousel'
          ? 'Carousel'
          : format === 'single_post'
            ? 'Single Post'
            : 'Omnichannel Pack';
    composerTimer.start(
      'generate_blueprint',
      `Generating ${formatLabel}${includesVoice ? ' & AI Voiceover' : ''}`,
      {
        stage: includesVoice
          ? 'Writing scenes, social copy, and synthesizing voiceover track...'
          : 'Generating slides, visual layout, and multi-platform copy...',
      },
    );
    try {
      const imageUploads = attachments
        .filter((a) => a.kind === 'image' && a.dataUrl)
        .map((a) => ({ name: a.name, dataUrl: a.dataUrl! }));

      const referenceAttachments = attachments
        .filter((a) => a.kind !== 'image')
        .map((a) => ({
          kind: a.kind,
          name: a.name,
          url: a.url,
          textContent: a.textContent,
          mimeType: a.mimeType,
        }));

      const targetAccountObj = socialAccounts.find((a) => a.id === targetSocialAccountId);
      const res = await authFetch('/api/studio/generate', {
        method: 'POST',
        body: JSON.stringify({
          prompt: prompt.trim(),
          format,
          uploadedFiles: imageUploads,
          attachedReferences: referenceAttachments,
          selectedVaultTags,
          preferredPillar: selectedPillar || undefined,
          preferredPersona: selectedPersona || undefined,
          generateVoiceover: includesVoice,
          voiceSettings: composerVoiceSettings,
          musicSettings: composerMusicSettings,
          videoSettings: composerVideoSettings,
          targetSocialAccountId: targetAccountObj?.id,
          targetSocialPlatform: targetAccountObj?.platform,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Generation failed.');

      const project = data.project as ContentProject;
      setWorkingProject(project);
      onProjectSaved(project);
      setPreviewMode(
        format === 'carousel' || format === 'single_post' ? 'carousel' : 'reel',
      );
      setActiveSlideIndex(0);
      composerTimer.finish(`${formatLabel} ready`);
      if (data.warning) {
        onNotify(data.warning, 'info');
      } else {
        onNotify(`Blueprint generated in ${((data.generationMs || 2500) / 1000).toFixed(1)}s.`);
      }
    } catch (err) {
      composerTimer.clear();
      onNotify(err instanceof Error ? err.message : 'Generation failed.', 'error');
    } finally {
      setGenerating(false);
    }
  };

  const updateScene = (sceneId: string, patch: Partial<ReelScene>) => {
    if (!workingProject) return;
    const nextScenes = workingProject.blueprintJson.reelScenes.map((s) =>
      s.id === sceneId ? { ...s, ...patch } : s,
    );
    const totalDurationSec = Number(
      nextScenes.reduce((sum, s) => sum + (s.durationSec || 3.5), 0).toFixed(1),
    );
    setWorkingProject({
      ...workingProject,
      blueprintJson: {
        ...workingProject.blueprintJson,
        reelScenes: nextScenes,
        totalDurationSec,
      },
    });
  };

  const updateSlide = (slideId: string, patch: Partial<CarouselSlideData>) => {
    if (!workingProject) return;
    const nextSlides = workingProject.blueprintJson.carouselSlides.map((sl) =>
      sl.id === slideId ? { ...sl, ...patch } : sl,
    );
    setWorkingProject({
      ...workingProject,
      blueprintJson: {
        ...workingProject.blueprintJson,
        carouselSlides: nextSlides,
      },
    });
  };

  const activeVoiceSettings: VoiceSettings =
    workingProject?.blueprintJson.voiceSettings ?? composerVoiceSettings;
  const activeMusicSettings: BgMusicSettings =
    workingProject?.blueprintJson.musicSettings ?? composerMusicSettings;
  const activeVideoSettings: VideoSettings =
    workingProject?.blueprintJson.videoSettings ?? composerVideoSettings;

  const updateWorkingMediaSettings = (patch: {
    voiceSettings?: VoiceSettings;
    musicSettings?: BgMusicSettings;
    videoSettings?: VideoSettings;
  }) => {
    if (!workingProject) return;
    const nextVoiceoverUrl =
      patch.voiceSettings?.customVoiceUrl && patch.voiceSettings.customVoiceMode === 'direct'
        ? patch.voiceSettings.customVoiceUrl
        : workingProject.voiceoverUrl;
    setWorkingProject({
      ...workingProject,
      voiceoverUrl: nextVoiceoverUrl,
      blueprintJson: {
        ...workingProject.blueprintJson,
        ...(patch.voiceSettings ? { voiceSettings: patch.voiceSettings } : {}),
        ...(patch.musicSettings ? { musicSettings: patch.musicSettings } : {}),
        ...(patch.videoSettings ? { videoSettings: patch.videoSettings } : {}),
      },
    });
  };

  const resolvedBgMusicUrl = useMemo(() => {
    if (activeMusicSettings.presetId === 'none') return null;
    if (activeMusicSettings.presetId === 'custom') {
      return activeMusicSettings.customMusicUrl || null;
    }
    return getMusicPresetDataUrl(activeMusicSettings.presetId);
  }, [activeMusicSettings.presetId, activeMusicSettings.customMusicUrl]);

  const directVoicePlaybackRate = useMemo(() => {
    if (activeVoiceSettings.customVoiceUrl && activeVoiceSettings.customVoiceMode === 'direct') {
      return Math.min(1.4, Math.max(0.7, activeVoiceSettings.speakingRate ?? 1));
    }
    return 1;
  }, [
    activeVoiceSettings.customVoiceUrl,
    activeVoiceSettings.customVoiceMode,
    activeVoiceSettings.speakingRate,
  ]);

  const voiceoverSceneMarkers = useMemo<WaveformMarker[]>(() => {
    const scenes = workingProject?.blueprintJson.reelScenes ?? [];
    let cursor = 0;
    return scenes.map((sc, idx) => {
      const marker: WaveformMarker = {
        timeSec: cursor,
        label: `S${idx + 1}`,
      };
      cursor += Math.max(1.5, sc.durationSec || 3.5);
      return marker;
    });
  }, [workingProject?.blueprintJson.reelScenes]);

  const activeMusicPresetInfo = useMemo(
    () => BG_MUSIC_PRESETS.find((m) => m.id === activeMusicSettings.presetId) ?? BG_MUSIC_PRESETS[0],
    [activeMusicSettings.presetId],
  );

  const activeVoiceSublabel = useMemo(() => {
    const lang =
      VOICE_LANGUAGES.find((l) => l.id === activeVoiceSettings.language)?.shortLabel ??
      activeVoiceSettings.language;
    const tone =
      VOICE_EMOTION_TONES.find((e) => e.id === (activeVoiceSettings.emotionTone ?? 'confident'))
        ?.label ?? 'Balanced';
    const rate = (activeVoiceSettings.speakingRate ?? 1).toFixed(2);
    const st = activeVoiceSettings.pitchSemitones ?? 0;
    const stText = `${st > 0 ? '+' : ''}${st.toFixed(1)} st`;
    return `${lang} · ${stText} · ${rate}x · ${tone}`;
  }, [activeVoiceSettings]);

  const handleToggleMixPreview = () => {
    const voiceEl = voiceStemAudioRef.current;
    const musicEl = musicStemAudioRef.current;
    if (isMixPlaying) {
      voiceEl?.pause();
      musicEl?.pause();
      setIsMixPlaying(false);
      return;
    }
    if (voiceEl) {
      voiceEl.currentTime = 0;
      voiceEl.playbackRate = directVoicePlaybackRate;
      voiceEl.volume = 1;
    }
    if (musicEl) {
      musicEl.currentTime = 0;
      musicEl.volume = Math.min(1, Math.max(0, activeMusicSettings.volume));
    }
    Promise.all([
      voiceEl ? voiceEl.play().catch(() => undefined) : Promise.resolve(),
      musicEl ? musicEl.play().catch(() => undefined) : Promise.resolve(),
    ]).then(() => {
      setIsMixPlaying(true);
    });
  };

  const previewDims = useMemo(
    () => getPreviewCompositionDimensions(activeVideoSettings.aspectRatio),
    [activeVideoSettings.aspectRatio],
  );
  const exportDims = useMemo(
    () => getVideoDimensions(activeVideoSettings.aspectRatio, activeVideoSettings.quality),
    [activeVideoSettings.aspectRatio, activeVideoSettings.quality],
  );

  const handleSaveProjectEdits = async () => {
    if (!workingProject) return;
    setSaving(true);
    try {
      const res = await authFetch(`/api/projects/${workingProject.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title: workingProject.title,
          blueprintJson: workingProject.blueprintJson,
          socialCopy: workingProject.socialCopy,
          status: workingProject.status,
          voiceoverUrl: workingProject.voiceoverUrl,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Save failed.');
      setWorkingProject(data.project);
      onProjectSaved(data.project);
      onNotify('Project edits saved to Cloud SQL.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not save edits.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSynthesizeVoiceover = async () => {
    if (!workingProject) return;
    setSynthesizingVoice(true);
    voiceoverTimer.start(
      'generate_voiceover',
      'Synthesizing Voiceover Audio',
      { stage: `Rendering ${activeVoiceSublabel} narration & aligning timestamps...` },
    );
    try {
      const combinedScript =
        workingProject.blueprintJson.voiceoverScript ||
        workingProject.blueprintJson.reelScenes.map((s) => s.narration).join(' ');

      const res = await authFetch('/api/studio/voiceover', {
        method: 'POST',
        body: JSON.stringify({
          projectId: workingProject.id,
          script: combinedScript,
          voiceStyle: workingProject.blueprintJson.voiceStyle,
          voiceSettings: activeVoiceSettings,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Voiceover synthesis failed.');
      setWorkingProject(data.project);
      onProjectSaved(data.project);
      voiceoverTimer.finish('Voiceover synthesized & synced');
      onNotify(
        data.warning ||
          `${workspace.narratorName || workspace.name} voiceover synthesized and synced.`,
      );
    } catch (err) {
      voiceoverTimer.clear();
      onNotify(err instanceof Error ? err.message : 'Voiceover failed.', 'error');
    } finally {
      setSynthesizingVoice(false);
    }
  };

  const handleScheduleProject = async () => {
    if (!workingProject || !scheduleDate) return;
    setSaving(true);
    try {
      const res = await authFetch(`/api/projects/${workingProject.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: 'scheduled',
          scheduledFor: new Date(scheduleDate).toISOString(),
          blueprintJson: workingProject.blueprintJson,
          socialCopy: workingProject.socialCopy,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not schedule.');
      setWorkingProject(data.project);
      onProjectSaved(data.project);
      setShowScheduleBar(false);
      onNotify('Scheduled to your Social Calendar.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Schedule failed.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCopyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      onNotify('Clipboard unavailable in this browser context.', 'error');
    }
  };

  const handleExportZip = async () => {
    if (!workingProject) return;
    setExportingZip(true);
    const slideCount = workingProject.blueprintJson.carouselSlides?.length || 1;
    exportTimer.start(
      'export_carousel_zip',
      `Exporting ${workingProject.format === 'single_post' ? 'Post' : 'Carousel'} ZIP Pack (${slideCount} slides)`,
      {
        estimatedTotalMs: Math.max(900, slideCount * 380 + 550),
        stage: 'Preparing slide renderer...',
        progressRatio: 0.05,
      },
    );
    try {
      const res = await exportProjectZipPack(workingProject, brandContext, (ratio, stage) => {
        exportTimer.update({ progressRatio: ratio, stage });
      });
      exportTimer.finish(`Downloaded ${res.filename}`);
      onNotify('Exported full ZIP pack (1080px PNG slides + social copy + audio).');
    } catch (err) {
      exportTimer.clear();
      onNotify(err instanceof Error ? err.message : 'ZIP export failed.', 'error');
    } finally {
      setExportingZip(false);
    }
  };

  const handleExportCurrentSlidePng = async () => {
    if (!workingProject) return;
    const slides = workingProject.blueprintJson.carouselSlides || [];
    const slide = slides[activeSlideIndex];
    if (!slide) return;
    exportTimer.start(
      'export_slide_png',
      `Rendering & Downloading Slide ${slide.slideNumber} PNG`,
      {
        estimatedTotalMs: 700,
        stage: 'Compositing 1080px high-res canvas...',
        progressRatio: 0.2,
      },
    );
    try {
      const blob = await renderSlideToPngBlob(
        slide,
        slides.length,
        workingProject.format === 'single_post' ? '1:1' : '4:5',
        brandContext,
      );
      exportTimer.update({ progressRatio: 0.9, stage: 'Starting PNG download...' });
      triggerDownload(blob, `social-studio-slide-${slide.slideNumber}.png`);
      exportTimer.finish(`Downloaded Slide ${slide.slideNumber} PNG`);
      onNotify(`Downloaded crisp 1080px PNG for Slide ${slide.slideNumber}.`);
    } catch (err) {
      exportTimer.clear();
      onNotify(err instanceof Error ? err.message : 'PNG export failed.', 'error');
    }
  };

  const handleExportReelVideo = async () => {
    if (!workingProject) return;
    const totalDurationSec =
      (workingProject.blueprintJson.reelScenes || []).reduce(
        (sum, s) => sum + (s.durationSec || 3.5),
        0,
      ) || 10;
    setExportingVideoPct(1);
    exportTimer.start(
      'render_reel',
      `Rendering ${activeVideoSettings.aspectRatio} · ${activeVideoSettings.quality} Video (${activeVideoSettings.fps}fps)`,
      {
        estimatedTotalMs: Math.round((totalDurationSec + 1.0) * 1000),
        stage: 'Preloading visuals & decoding audio tracks...',
        progressRatio: 0.02,
      },
    );
    try {
      const result = await exportReelVideoFile(
        workingProject.blueprintJson,
        brandContext,
        workingProject.voiceoverUrl,
        workingProject.wordTimestamps || [],
        workingProject.title,
        (pct, detail) => {
          setExportingVideoPct(pct);
          exportTimer.update({
            progressRatio: pct / 100,
            stage: detail?.stage,
            exactRemainingMs:
              typeof detail?.remainingSec === 'number'
                ? Math.max(0, Math.round(detail.remainingSec * 1000))
                : null,
          });
        },
        {
          aspectRatio: activeVideoSettings.aspectRatio,
          quality: activeVideoSettings.quality,
          fps: activeVideoSettings.fps,
          bgMusicUrl: resolvedBgMusicUrl,
          bgMusicVolume: activeMusicSettings.volume,
          voicePlaybackRate: directVoicePlaybackRate,
        },
      );
      exportTimer.finish(`Downloaded ${result.filename}`);
      onNotify(
        `Exported ${activeVideoSettings.aspectRatio} · ${activeVideoSettings.quality} (${exportDims.width}×${exportDims.height}) video successfully.`,
      );
    } catch (err) {
      exportTimer.clear();
      onNotify(err instanceof Error ? err.message : 'Video export failed.', 'error');
    } finally {
      setExportingVideoPct(null);
    }
  };

  const handleShowQr = async () => {
    if (!workingProject) return;
    try {
      const url = await generateMobileHandoffQr(workingProject, workspace.name);
      setQrDataUrl(url);
    } catch {
      onNotify('Could not generate QR handoff.', 'error');
    }
  };

  const totalReelFrames = workingProject
    ? calculateReelTotalFrames(workingProject.blueprintJson, activeVideoSettings.fps)
    : activeVideoSettings.fps * 10;

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-5 sm:py-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
        {/* CENTER PANEL (55% -> 7 of 12 columns) */}
        <div className="lg:col-span-7 space-y-6 min-w-0">
          {/* Compact Top "Next Best Content" Strip */}
          {suggestions.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-medium text-slate-500">
                Suggested Next Briefs
              </div>
              <div className="flex gap-2.5 overflow-x-auto pb-1">
                {suggestions.slice(0, 4).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => onSelectSuggestion(s)}
                    className="text-left min-w-[210px] max-w-[260px] p-3 rounded-lg border border-slate-200 bg-slate-50/70 hover:bg-white hover:border-[#2563EB]/50 transition-colors shrink-0 cursor-pointer"
                  >
                    <div className="text-[11px] font-medium text-[#2563EB] truncate">
                      {s.contentPillar} · {s.targetPersona}
                    </div>
                    <div className="text-xs font-semibold text-[#0B132B] mt-0.5 line-clamp-2">
                      {s.title}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Prompt & Screenshot Dropzone Composer */}
          <section className="p-4 sm:p-5 rounded-xl border border-slate-200 bg-white space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-base font-bold text-[#0B132B]">
                Prompt-to-Asset Brief
              </h2>

              {/* Segmented Format Control */}
              <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg max-w-full">
                {FORMAT_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setFormat(opt.id)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      format === opt.id
                        ? 'bg-white text-[#0B132B] shadow-xs'
                        : 'text-slate-600 hover:text-[#0B132B]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              rows={3}
              placeholder={`Describe the campaign, story, or product workflow for ${workspace.name}. Example: Highlight our newest feature for ${targetPersonas[0] || 'our target audience'} with a punchy 3-step visual breakdown.`}
              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#0B132B] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
            />

            {/* Optional Pillar & Persona Steering */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <select
                value={selectedPillar}
                onChange={(e) => setSelectedPillar(e.target.value as ContentPillar | '')}
                className="px-3 py-2 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-[#2563EB]"
              >
                <option value="">Auto-select Content Pillar</option>
                {contentPillars.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
              <select
                value={selectedPersona}
                onChange={(e) => setSelectedPersona(e.target.value as TargetPersona | '')}
                className="px-3 py-2 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-[#2563EB]"
              >
                <option value="">Auto-select Target Persona</option>
                {targetPersonas.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            {/* Anti-Duplication Social Handle Guard */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#0B132B]">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>
                    {socialAccounts.length > 0
                      ? `Anti-Duplication Guard Active · ${totalIndexedSocialPosts} public posts indexed across ${socialAccounts.length} ${socialAccounts.length === 1 ? 'handle' : 'handles'}`
                      : 'Anti-Duplication Guard · Connect public social handles to prevent repeat content'}
                  </span>
                </div>
                {onOpenSocialAccounts && (
                  <button
                    type="button"
                    onClick={onOpenSocialAccounts}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#2563EB] hover:underline cursor-pointer"
                  >
                    <Globe className="w-3 h-3" />
                    <span>{socialAccounts.length > 0 ? 'Manage Handles' : 'Connect Social Handles'}</span>
                  </button>
                )}
              </div>

              {socialAccounts.length > 0 && (
                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                  <select
                    aria-label="Target social handle for anti-duplication"
                    value={targetSocialAccountId}
                    onChange={(e) => setTargetSocialAccountId(e.target.value)}
                    className="flex-1 px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-[#2563EB]"
                  >
                    <option value="">
                      Guard against ALL connected handles ({totalIndexedSocialPosts} posts)
                    </option>
                    {socialAccounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        Prioritize {acc.platform} · @{acc.handle} ({acc.posts.length} posts)
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {liveBriefDedupeReport && liveBriefDedupeReport.hasPotentialDuplicate && (
                <div
                  role="status"
                  className={`p-2.5 rounded-lg border text-[11px] space-y-1 ${
                    liveBriefDedupeReport.riskLevel === 'high'
                      ? 'bg-red-50 border-red-200 text-red-900'
                      : 'bg-amber-50 border-amber-200 text-amber-900'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 font-semibold">
                    <span className="inline-flex items-center gap-1">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      {liveBriefDedupeReport.riskLevel === 'high'
                        ? 'High Duplicate Risk with Existing Public Post'
                        : 'Topic Overlap Detected with Existing Public Post'}
                    </span>
                    <span className="font-mono">{liveBriefDedupeReport.maxSimilarityScore}%</span>
                  </div>
                  {liveBriefDedupeReport.matches[0] && (
                    <div className="text-[11px] opacity-90">
                      Matches <strong>{liveBriefDedupeReport.matches[0].platform}</strong> (@
                      {liveBriefDedupeReport.matches[0].handle}{' '}
                      {POST_TYPE_LABELS[liveBriefDedupeReport.matches[0].postType]}): &ldquo;
                      {liveBriefDedupeReport.matches[0].title}&rdquo;. AI Director will automatically
                      steer toward a fresh, non-duplicate angle.
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Multi-Format Asset Attachment Zone (Any File, Link, TXT, Markdown) + Vault Picker */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-medium text-slate-600">
                  Attach Source Assets ({attachments.length}/8)
                </div>
                <div className="flex flex-wrap items-center gap-1 p-0.5 bg-slate-100 rounded-lg max-w-full">
                  {(
                    [
                      { id: 'file', label: 'Any File', icon: Upload },
                      { id: 'link', label: 'Link', icon: Link2 },
                      { id: 'text', label: 'TXT', icon: FileText },
                      { id: 'markdown', label: 'Markdown', icon: FileCode2 },
                    ] as const
                  ).map((mode) => {
                    const Icon = mode.icon;
                    return (
                      <button
                        key={mode.id}
                        type="button"
                        onClick={() => setAttachMode(mode.id)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                          attachMode === mode.id
                            ? 'bg-white text-[#0B132B] shadow-xs'
                            : 'text-slate-600 hover:text-[#0B132B]'
                        }`}
                      >
                        <Icon className="w-3 h-3" />
                        {mode.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {attachMode === 'file' && (
                <div
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    handleFilesSelected(e.dataTransfer.files);
                  }}
                  className="rounded-lg border border-dashed border-slate-300 bg-slate-50/70 px-4 py-3.5 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3">
                    <Upload className="w-4 h-4 text-slate-500 shrink-0" />
                    <div className="text-xs text-slate-600">
                      Drop any file (UI screenshots, .txt, .md, .csv, .json, PDF, audio, video — Gemini inspects images &amp; text automatically)
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-3 py-1.5 text-xs font-medium text-[#0B132B] bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Browse Any File
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    onChange={(e) => {
                      handleFilesSelected(e.target.files);
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                </div>
              )}

              {attachMode === 'link' && (
                <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/70 grid grid-cols-1 sm:grid-cols-12 gap-2 items-start">
                  <HttpsUrlInput
                    size="sm"
                    value={linkDraftUrl}
                    onChange={setLinkDraftUrl}
                    onEnter={handleAttachLink}
                    onInsecureAttempt={(msg) => onNotify(msg, 'error')}
                    placeholder={workspace.websiteUrl || 'example.com/product-page'}
                    className="sm:col-span-6"
                    ariaLabel="Reference HTTPS URL"
                  />
                  <input
                    type="text"
                    value={linkDraftLabel}
                    onChange={(e) => setLinkDraftLabel(e.target.value)}
                    placeholder="Label (optional)"
                    className="sm:col-span-4 px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#2563EB]"
                  />
                  <button
                    type="button"
                    onClick={handleAttachLink}
                    className="sm:col-span-2 inline-flex items-center justify-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#0B132B] hover:bg-slate-800 rounded-lg cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add
                  </button>
                </div>
              )}

              {(attachMode === 'text' || attachMode === 'markdown') && (
                <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/70 space-y-2">
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={textDraftTitle}
                      onChange={(e) => setTextDraftTitle(e.target.value)}
                      placeholder={
                        attachMode === 'markdown'
                          ? 'Title (e.g. feature-launch.md)'
                          : 'Title (e.g. script-notes.txt)'
                      }
                      className="flex-1 px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#2563EB]"
                    />
                    <button
                      type="button"
                      onClick={handleAttachTextOrMarkdown}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#0B132B] hover:bg-slate-800 rounded-lg cursor-pointer whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Attach {attachMode === 'markdown' ? '.md' : '.txt'}
                    </button>
                  </div>
                  <textarea
                    rows={3}
                    value={textDraftBody}
                    onChange={(e) => setTextDraftBody(e.target.value.slice(0, MAX_TEXT_CHARS))}
                    placeholder={
                      attachMode === 'markdown'
                        ? 'Paste Markdown product specs, changelog bullets, or talking points...'
                        : 'Paste plain text notes, testimonials, or voiceover copy...'
                    }
                    className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#2563EB]"
                  />
                </div>
              )}

              {attachments.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {attachments.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center gap-2 pr-2 pl-1.5 py-1 rounded-lg border border-slate-200 bg-white"
                    >
                      {item.kind === 'image' && item.dataUrl ? (
                        <img
                          src={item.dataUrl}
                          alt={item.name}
                          className="w-7 h-7 rounded object-cover"
                        />
                      ) : (
                        <div className="w-7 h-7 rounded bg-slate-100 text-[#2563EB] flex items-center justify-center shrink-0">
                          {item.kind === 'link' ? (
                            <Link2 className="w-3.5 h-3.5" />
                          ) : item.kind === 'markdown' ? (
                            <FileCode2 className="w-3.5 h-3.5" />
                          ) : item.kind === 'text' ? (
                            <FileText className="w-3.5 h-3.5" />
                          ) : (
                            <File className="w-3.5 h-3.5" />
                          )}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="text-xs text-[#0B132B] font-medium max-w-[140px] truncate">
                          {item.name}
                        </div>
                        <div className="text-[10px] font-mono text-slate-400 uppercase">
                          {item.kind}
                          {item.sizeBytes ? ` · ${formatFileSize(item.sizeBytes)}` : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setAttachments((prev) => prev.filter((f) => f.id !== item.id))
                        }
                        className="text-slate-400 hover:text-slate-700 cursor-pointer"
                        aria-label="Remove attachment"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* Vault Asset Selector (UI Screens, Links, TXT/MD, Documents) */}
              <div className="space-y-1.5">
                <div className="text-xs text-slate-500">
                  Or pin tagged assets from Brand Vault (UI screens, links, TXT/Markdown, files):
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {pinnableVaultAssets.map((asset) => {
                    const active = selectedVaultTags.includes(asset.tag);
                    const Icon =
                      asset.assetType === 'link'
                        ? Link2
                        : asset.assetType === 'text_note'
                          ? FileText
                          : asset.assetType === 'document'
                            ? File
                            : ImagePlus;
                    return (
                      <button
                        key={asset.id}
                        type="button"
                        onClick={() => toggleVaultTag(asset.tag)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                          active
                            ? 'bg-[#2563EB]/10 border-[#2563EB] text-[#1D4ED8] font-medium'
                            : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                        }`}
                      >
                        <Icon className="w-3 h-3" />
                        {asset.tag}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Voice, BG Music, Aspect Ratio & Quality Selector for Generation */}
            <StudioProductionControls
              voiceSettings={composerVoiceSettings}
              musicSettings={composerMusicSettings}
              videoSettings={composerVideoSettings}
              onVoiceChange={setComposerVoiceSettings}
              onMusicChange={setComposerMusicSettings}
              onVideoChange={setComposerVideoSettings}
              vaultAssets={vaultAssets}
              defaultExpanded={false}
              compactHeader
              onNotify={onNotify}
            />

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-100">
              <div className="text-xs text-slate-500 truncate">
                Brand Context active · {workspace.name}
                {workspace.narratorName ? ` · ${workspace.narratorName}` : ''}
              </div>
              <button
                type="button"
                onClick={handleGenerate}
                disabled={generating || prompt.trim().length < 5}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <Sparkles className={`w-3.5 h-3.5 ${generating ? 'animate-spin' : ''}`} />
                {generating ? 'Producing Blueprint & Voiceover...' : 'Generate Production'}
              </button>
            </div>

            {(composerTimer.activeOp || composerTimer.lastCompleted) && (
              <OperationTimerBar
                operation={composerTimer.activeOp}
                completed={composerTimer.lastCompleted}
                tone="blue"
              />
            )}
          </section>

          {/* Inline Storyboard / Slide Editor */}
          {workingProject ? (
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <input
                    type="text"
                    value={workingProject.title}
                    onChange={(e) =>
                      setWorkingProject({ ...workingProject, title: e.target.value })
                    }
                    className="w-full font-display text-lg font-bold text-[#0B132B] bg-transparent border-b border-transparent hover:border-slate-300 focus:border-[#2563EB] focus:outline-none pb-0.5"
                  />
                  <div className="text-xs text-slate-500 mt-1">
                    {workingProject.contentPillar} · {workingProject.targetPersona} ·{' '}
                    <span className="font-mono tabular-nums">
                      {workingProject.blueprintJson.totalDurationSec}s
                    </span>{' '}
                    · {workingProject.blueprintJson.carouselSlides.length} slides
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleSaveProjectEdits}
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {saving ? 'Saving...' : 'Save Edits'}
                  </button>
                </div>
              </div>

              {/* Live Voice, BG Music, Aspect Ratio & Quality Controls */}
              <StudioProductionControls
                voiceSettings={activeVoiceSettings}
                musicSettings={activeMusicSettings}
                videoSettings={activeVideoSettings}
                onVoiceChange={(next) => updateWorkingMediaSettings({ voiceSettings: next })}
                onMusicChange={(next) => updateWorkingMediaSettings({ musicSettings: next })}
                onVideoChange={(next) => updateWorkingMediaSettings({ videoSettings: next })}
                vaultAssets={vaultAssets}
                sampleScriptText={workingProject.blueprintJson.voiceoverScript}
                defaultExpanded={false}
                compactHeader={false}
                onNotify={onNotify}
              />

              {/* Voiceover Script & TTS Control */}
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#0B132B]">
                    <Mic className="w-3.5 h-3.5 text-[#2563EB]" />
                    {workspace.narratorName
                      ? `${workspace.narratorName} Voiceover Script`
                      : 'Voiceover Script'}
                  </div>
                  <button
                    type="button"
                    onClick={handleSynthesizeVoiceover}
                    disabled={synthesizingVoice}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#2563EB] bg-white border border-[#2563EB]/30 rounded-lg hover:bg-blue-50 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                    {synthesizingVoice
                      ? 'Synthesizing Audio...'
                      : activeVoiceSettings.customVoiceUrl &&
                          activeVoiceSettings.customVoiceMode === 'direct'
                        ? 'Apply Custom Voice Track'
                        : workingProject.voiceoverUrl
                          ? 'Regenerate Voiceover'
                          : 'Synthesize Voiceover'}
                  </button>
                </div>

                <textarea
                  value={workingProject.blueprintJson.voiceoverScript}
                  onChange={(e) =>
                    setWorkingProject({
                      ...workingProject,
                      blueprintJson: {
                        ...workingProject.blueprintJson,
                        voiceoverScript: e.target.value,
                      },
                    })
                  }
                  rows={2}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 leading-relaxed focus:outline-none focus:border-[#2563EB]"
                />

                {(voiceoverTimer.activeOp || voiceoverTimer.lastCompleted) && (
                  <OperationTimerBar
                    operation={voiceoverTimer.activeOp}
                    completed={voiceoverTimer.lastCompleted}
                    compact
                    tone="blue"
                  />
                )}

                {/* Interactive Audio Stems & Waveform Visualizer Deck */}
                {(workingProject.voiceoverUrl || resolvedBgMusicUrl) && (
                  <div className="space-y-2.5 pt-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        Interactive Audio Waveforms (Click or drag to scrub)
                      </span>
                      {workingProject.voiceoverUrl && resolvedBgMusicUrl && (
                        <button
                          type="button"
                          onClick={handleToggleMixPreview}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer ${
                            isMixPlaying
                              ? 'bg-[#0B132B] text-white'
                              : 'bg-white border border-slate-300 text-[#0B132B] hover:border-[#2563EB] hover:text-[#2563EB]'
                          }`}
                        >
                          {isMixPlaying ? (
                            <>
                              <Square className="w-3 h-3" />
                              Stop Stem Mix
                            </>
                          ) : (
                            <>
                              <Play className="w-3 h-3" />
                              Play Mixed Stems
                            </>
                          )}
                        </button>
                      )}
                    </div>

                    {workingProject.voiceoverUrl && (
                      <AudioWaveformVisualizer
                        audioUrl={workingProject.voiceoverUrl}
                        label={
                          activeVoiceSettings.customVoiceUrl &&
                          activeVoiceSettings.customVoiceMode === 'direct'
                            ? activeVoiceSettings.customVoiceName || 'Custom Voiceover Track'
                            : `${workspace.narratorName || workspace.name} Voiceover`
                        }
                        sublabel={activeVoiceSublabel}
                        variant="voiceover"
                        playbackRate={directVoicePlaybackRate}
                        markers={voiceoverSceneMarkers}
                        externalAudioRef={voiceStemAudioRef}
                        onPlayStateChange={(playing) => {
                          if (!playing && isMixPlaying) {
                            musicStemAudioRef.current?.pause();
                            setIsMixPlaying(false);
                          }
                        }}
                      />
                    )}

                    {resolvedBgMusicUrl && (
                      <AudioWaveformVisualizer
                        audioUrl={resolvedBgMusicUrl}
                        label={
                          activeMusicSettings.presetId === 'custom'
                            ? activeMusicSettings.customMusicName || 'Custom BG Music'
                            : activeMusicPresetInfo.name
                        }
                        sublabel={
                          activeMusicSettings.presetId === 'custom'
                            ? `Custom stem · Volume ${Math.round(activeMusicSettings.volume * 100)}%`
                            : `${activeMusicPresetInfo.reelType} · ${activeMusicPresetInfo.bpm} BPM · Volume ${Math.round(activeMusicSettings.volume * 100)}%`
                        }
                        variant="music"
                        volume={activeMusicSettings.volume}
                        loop
                        externalAudioRef={musicStemAudioRef}
                      />
                    )}
                  </div>
                )}
              </div>

              {/* Editor Mode Switch: Reel Scenes vs Carousel Slides */}
              <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setPreviewMode('reel')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      previewMode === 'reel'
                        ? 'bg-white text-[#0B132B] shadow-xs'
                        : 'text-slate-600 hover:text-[#0B132B]'
                    }`}
                  >
                    <Film className="w-3.5 h-3.5" />
                    Reel Scenes ({workingProject.blueprintJson.reelScenes.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewMode('carousel')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      previewMode === 'carousel'
                        ? 'bg-white text-[#0B132B] shadow-xs'
                        : 'text-slate-600 hover:text-[#0B132B]'
                    }`}
                  >
                    <Layers className="w-3.5 h-3.5" />
                    Carousel Slides ({workingProject.blueprintJson.carouselSlides.length})
                  </button>
                </div>
                <span className="text-xs text-slate-500">
                  Live edits update preview instantly
                </span>
              </div>

              {/* Scene-by-Scene Editor Cards */}
              {previewMode === 'reel' ? (
                <div className="space-y-3">
                  {workingProject.blueprintJson.reelScenes.map((scene) => (
                    <div
                      key={scene.id}
                      className="p-4 rounded-xl border border-slate-200 bg-white space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs font-medium text-slate-500">
                          <span className="font-mono font-semibold text-[#0B132B]">
                            Scene 0{scene.order}
                          </span>{' '}
                          · {scene.sceneType}
                        </div>
                        <div className="flex items-center gap-2">
                          <label className="text-xs text-slate-500 flex items-center gap-1">
                            Duration
                            <input
                              type="number"
                              min={2}
                              max={8}
                              step={0.5}
                              value={scene.durationSec}
                              onChange={(e) =>
                                updateScene(scene.id, {
                                  durationSec: Math.max(2, Number(e.target.value) || 3),
                                })
                              }
                              className="w-14 px-2 py-1 text-xs font-mono tabular-nums border border-slate-200 rounded-md"
                            />
                            s
                          </label>

                          <select
                            value={scene.makPose}
                            onChange={(e) =>
                              updateScene(scene.id, {
                                makPose: e.target.value as CharacterPoseKey,
                              })
                            }
                            className="px-2 py-1 text-xs border border-slate-200 rounded-md bg-slate-50 text-slate-700"
                          >
                            {characterPoseOptions.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] font-medium text-slate-500 mb-1">
                            On-Screen Headline
                          </label>
                          <input
                            type="text"
                            value={scene.headline}
                            onChange={(e) =>
                              updateScene(scene.id, { headline: e.target.value })
                            }
                            className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#2563EB]"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-500 mb-1">
                            Kinetic Caption Line
                          </label>
                          <input
                            type="text"
                            value={scene.captionText}
                            onChange={(e) =>
                              updateScene(scene.id, { captionText: e.target.value })
                            }
                            className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#2563EB]"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-[11px] font-medium text-slate-500 mb-1">
                            Visual / Screen Asset
                          </label>
                          <select
                            value={scene.uiAssetTag || 'none'}
                            onChange={(e) => {
                              const tag = e.target.value;
                              if (tag === 'none') {
                                updateScene(scene.id, {
                                  uiAssetTag: 'none',
                                  uiImageUrl: undefined,
                                });
                                return;
                              }
                              const match = uiVaultAssets.find((a) => a.tag === tag);
                              updateScene(scene.id, {
                                uiAssetTag: tag,
                                uiImageUrl: match ? match.fileUrl : scene.uiImageUrl,
                              });
                            }}
                            className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50"
                          >
                            <option value="none">No visual (typographic card)</option>
                            {uiVaultAssets.map((a) => (
                              <option key={a.id} value={a.tag}>
                                {a.name}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-[11px] font-medium text-slate-500 mb-1">
                            Camera Zoom ({scene.cameraFocus.scale.toFixed(2)}x)
                          </label>
                          <input
                            type="range"
                            min={1}
                            max={1.45}
                            step={0.05}
                            value={scene.cameraFocus.scale}
                            onChange={(e) =>
                              updateScene(scene.id, {
                                cameraFocus: {
                                  ...scene.cameraFocus,
                                  scale: Number(e.target.value),
                                },
                              })
                            }
                            className="w-full accent-[#2563EB]"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-medium text-slate-500 mb-1">
                            Highlight Label
                          </label>
                          <input
                            type="text"
                            value={scene.highlightBox?.label ?? ''}
                            placeholder="None"
                            onChange={(e) => {
                              const val = e.target.value;
                              updateScene(scene.id, {
                                highlightBox: val
                                  ? {
                                      x: scene.highlightBox?.x ?? 18,
                                      y: scene.highlightBox?.y ?? 35,
                                      width: scene.highlightBox?.width ?? 42,
                                      height: scene.highlightBox?.height ?? 28,
                                      label: val,
                                    }
                                  : undefined,
                              });
                            }}
                            className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#2563EB]"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="space-y-3">
                  {workingProject.blueprintJson.carouselSlides.map((slide, idx) => (
                    <div
                      key={slide.id}
                      onClick={() => setActiveSlideIndex(idx)}
                      className={`p-4 rounded-xl border bg-white space-y-3 transition-colors cursor-pointer ${
                        idx === activeSlideIndex
                          ? 'border-[#2563EB]'
                          : 'border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-xs font-medium text-slate-500">
                          <span className="font-mono font-semibold text-[#0B132B]">
                            Slide 0{slide.slideNumber}
                          </span>{' '}
                          · {slide.template.replace('_', ' ')}
                        </div>
                        <select
                          value={slide.makPose}
                          onChange={(e) =>
                            updateSlide(slide.id, { makPose: e.target.value as CharacterPoseKey })
                          }
                          className="px-2 py-1 text-xs border border-slate-200 rounded-md bg-slate-50 text-slate-700"
                        >
                          {characterPoseOptions.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] font-medium text-slate-500 mb-1">
                            Eyebrow
                          </label>
                          <input
                            type="text"
                            value={slide.eyebrow}
                            onChange={(e) =>
                              updateSlide(slide.id, { eyebrow: e.target.value })
                            }
                            className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#2563EB]"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-500 mb-1">
                            Headline
                          </label>
                          <input
                            type="text"
                            value={slide.headline}
                            onChange={(e) =>
                              updateSlide(slide.id, { headline: e.target.value })
                            }
                            className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#2563EB]"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] font-medium text-slate-500 mb-1">
                          Body Copy
                        </label>
                        <textarea
                          value={slide.body}
                          rows={2}
                          onChange={(e) =>
                            updateSlide(slide.id, { body: e.target.value })
                          }
                          className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#2563EB]"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          ) : (
            <div className="p-10 rounded-xl border border-slate-200 bg-slate-50/70 text-center space-y-2">
              <div className="font-display text-base font-bold text-[#0B132B]">
                Ready to produce your next {workspace.name} asset
              </div>
              <p className="text-xs text-slate-600 max-w-md mx-auto">
                Enter a brief above or click a suggested card to generate a live Remotion 9:16 Reel, a 4:5 Carousel, voiceover narration, and platform copy tailored to {workspace.name}.
              </p>
            </div>
          )}
        </div>

        {/* RIGHT PANEL (45% -> 5 of 12 columns, Sticky Live Preview Stage on lg+) */}
        <div className="lg:col-span-5 lg:sticky lg:top-20 space-y-5 min-w-0">
          <div className="p-4 sm:p-5 rounded-xl border border-slate-200 bg-white space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
              <div className="min-w-0">
                <h3 className="font-display text-sm font-bold text-[#0B132B]">
                  Live Preview Stage
                </h3>
                <div className="text-xs text-slate-500 break-words">
                  {previewMode === 'reel'
                    ? `${exportDims.width}×${exportDims.height} · ${activeVideoSettings.aspectRatio} · ${activeVideoSettings.quality} · ${activeVideoSettings.fps}fps`
                    : workingProject?.format === 'single_post'
                      ? '1080×1080 Square Post'
                      : '1080×1350 Minimalist Carousel'}
                </div>
              </div>

              {workingProject && (
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0">
                  <button
                    type="button"
                    onClick={() => setPreviewMode('reel')}
                    className={`px-2.5 py-1.5 sm:py-1 text-xs font-medium rounded-md cursor-pointer ${
                      previewMode === 'reel'
                        ? 'bg-white text-[#0B132B] shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    {activeVideoSettings.aspectRatio}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewMode('carousel')}
                    className={`px-2.5 py-1.5 sm:py-1 text-xs font-medium rounded-md cursor-pointer ${
                      previewMode === 'carousel'
                        ? 'bg-white text-[#0B132B] shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    {workingProject.format === 'single_post' ? '1:1' : '4:5'}
                  </button>
                </div>
              )}
            </div>

            {workingProject ? (
              previewMode === 'reel' ? (
                <div
                  className={`w-full mx-auto rounded-xl overflow-hidden border border-slate-200 bg-[#0B132B] ${
                    activeVideoSettings.aspectRatio === '16:9' ||
                    activeVideoSettings.aspectRatio === '4:3'
                      ? 'max-w-full'
                      : activeVideoSettings.aspectRatio === '1:1' ||
                          activeVideoSettings.aspectRatio === '4:5'
                        ? 'max-w-[360px]'
                        : 'max-w-[300px]'
                  }`}
                >
                  <Player
                    key={`${workingProject.id}-${activeVideoSettings.aspectRatio}-${activeVideoSettings.fps}`}
                    component={ReelMaster}
                    inputProps={{
                      blueprint: workingProject.blueprintJson,
                      brandContext,
                      voiceoverUrl: workingProject.voiceoverUrl,
                      voicePlaybackRate: directVoicePlaybackRate,
                      bgMusicUrl: resolvedBgMusicUrl,
                      bgMusicVolume: activeMusicSettings.volume,
                      wordTimestamps: workingProject.wordTimestamps || [],
                      projectTitle: workingProject.title,
                    }}
                    durationInFrames={totalReelFrames}
                    compositionWidth={previewDims.width}
                    compositionHeight={previewDims.height}
                    fps={activeVideoSettings.fps}
                    controls
                    loop
                    style={{
                      width: '100%',
                      aspectRatio: previewDims.cssAspectRatio,
                    }}
                  />
                </div>
              ) : (
                <div className="w-full max-w-[360px] mx-auto">
                  <CarouselCanvas
                    slides={workingProject.blueprintJson.carouselSlides || []}
                    activeIndex={activeSlideIndex}
                    onChangeIndex={setActiveSlideIndex}
                    aspect={workingProject.format === 'single_post' ? '1:1' : '4:5'}
                    brandContext={brandContext}
                  />
                </div>
              )
            ) : (
              <div
                style={{ aspectRatio: previewDims.cssAspectRatio }}
                className={`w-full mx-auto rounded-xl border border-dashed border-slate-300 bg-slate-50 flex flex-col items-center justify-center p-6 text-center gap-2 ${
                  activeVideoSettings.aspectRatio === '16:9' ||
                  activeVideoSettings.aspectRatio === '4:3'
                    ? 'max-w-full'
                    : activeVideoSettings.aspectRatio === '1:1' ||
                        activeVideoSettings.aspectRatio === '4:5'
                      ? 'max-w-[360px]'
                      : 'max-w-[300px]'
                }`}
              >
                <Film className="w-6 h-6 text-slate-400" />
                <div className="text-xs font-medium text-slate-600">
                  Live {activeVideoSettings.aspectRatio} preview hydrates automatically after generation
                </div>
              </div>
            )}

            {/* Primary Export & Schedule Action Bar */}
            {workingProject && (
              <div className="space-y-3 pt-3 border-t border-slate-100">
                <div className="flex flex-wrap items-center gap-2">
                  {previewMode === 'reel' ? (
                    <button
                      type="button"
                      onClick={handleExportReelVideo}
                      disabled={exportingVideoPct !== null}
                      className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      {exportingVideoPct !== null
                        ? `Rendering ${activeVideoSettings.quality} (${exportingVideoPct}%)...`
                        : `Export ${activeVideoSettings.aspectRatio} · ${activeVideoSettings.quality} Video`}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleExportCurrentSlidePng}
                      className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Export Slide PNG
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleExportZip}
                    disabled={exportingZip}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-[#0B132B] bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {exportingZip ? 'Zipping...' : 'ZIP Pack'}
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowScheduleBar((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Calendar className="w-3.5 h-3.5" />
                    Schedule
                  </button>

                  <button
                    type="button"
                    onClick={handleShowQr}
                    className="p-2.5 text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
                    title="Mobile QR Handoff"
                  >
                    <QrCode className="w-3.5 h-3.5" />
                  </button>
                </div>

                {(exportTimer.activeOp || exportTimer.lastCompleted) && (
                  <OperationTimerBar
                    operation={exportTimer.activeOp}
                    completed={exportTimer.lastCompleted}
                    tone="teal"
                  />
                )}

                {showScheduleBar && (
                  <div className="space-y-3 p-3 rounded-lg bg-slate-50 border border-slate-200">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-[#0B132B]">
                        Schedule or Auto-Pick Persona Peak
                      </span>
                      <button
                        type="button"
                        onClick={async () => {
                          if (!workingProject) return;
                          setLoadingSlots(true);
                          try {
                            const platformMap: Record<CopyPlatform, SocialPlatform> = {
                              instagram: 'Instagram',
                              linkedin: 'LinkedIn',
                              x: 'X',
                              facebook: 'Facebook',
                            };
                            const res = await authFetch('/api/calendar/optimal-slots', {
                              method: 'POST',
                              body: JSON.stringify({
                                projectId: workingProject.id,
                                targetPersona: workingProject.targetPersona,
                                platform: platformMap[copyTab],
                              }),
                            });
                            const data = await res.json();
                            if (!res.ok) throw new Error(data.error || 'Could not find slots.');
                            setOptimalSlots(data.slots || []);
                            if (data.slots?.[0]?.scheduledFor) {
                              setScheduleDate(
                                new Date(data.slots[0].scheduledFor).toISOString().slice(0, 16),
                              );
                            }
                          } catch (err) {
                            onNotify(
                              err instanceof Error ? err.message : 'Optimal slot lookup failed.',
                              'error',
                            );
                          } finally {
                            setLoadingSlots(false);
                          }
                        }}
                        disabled={loadingSlots}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#2563EB] hover:text-[#1D4ED8] cursor-pointer whitespace-nowrap"
                      >
                        <Zap className="w-3 h-3" />
                        {loadingSlots ? 'Finding peak...' : 'Find Optimal Persona Times'}
                      </button>
                    </div>

                    {optimalSlots.length > 0 && (
                      <div className="space-y-1.5">
                        {optimalSlots.map((slot, idx) => (
                          <button
                            key={slot.scheduledFor}
                            type="button"
                            onClick={() =>
                              setScheduleDate(
                                new Date(slot.scheduledFor).toISOString().slice(0, 16),
                              )
                            }
                            className="w-full text-left px-2.5 py-2 rounded-md bg-white border border-slate-200 hover:border-[#2563EB] transition-colors cursor-pointer"
                          >
                            <div className="flex items-center justify-between text-xs font-medium text-[#0B132B]">
                              <span>
                                0{idx + 1}. {slot.dayLabel} · {slot.timeLabel}
                              </span>
                              <span className="font-mono text-[11px] text-[#2563EB] tabular-nums">
                                {slot.activityScore}/100
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              {slot.reason}
                            </div>
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="datetime-local"
                        value={scheduleDate}
                        onChange={(e) => setScheduleDate(e.target.value)}
                        className="flex-1 min-w-0 sm:min-w-[170px] px-2.5 py-2 sm:py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                      />
                      <button
                        type="button"
                        onClick={handleScheduleProject}
                        disabled={saving}
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-[#0B132B] hover:bg-slate-800 rounded-md cursor-pointer whitespace-nowrap"
                      >
                        Confirm Slot
                      </button>
                      <button
                        type="button"
                        disabled={pushingPlatform}
                        onClick={async () => {
                          if (!workingProject) return;
                          setPushingPlatform(true);
                          try {
                            const platformMap: Record<CopyPlatform, SocialPlatform> = {
                              instagram: 'Instagram',
                              linkedin: 'LinkedIn',
                              x: 'X',
                              facebook: 'Facebook',
                            };
                            const targetPlatform = platformMap[copyTab];
                            const res = await authFetch('/api/social/push', {
                              method: 'POST',
                              body: JSON.stringify({
                                projectId: workingProject.id,
                                platforms: [targetPlatform],
                              }),
                            });
                            const data = await res.json();
                            if (!res.ok) throw new Error(data.error || 'Push failed.');
                            const outcome = data.outcomes?.[0];
                            if (outcome?.status === 'published') {
                              const updated = { ...workingProject, status: 'published' as const };
                              setWorkingProject(updated);
                              onProjectSaved(updated);
                              onNotify(`Published to ${targetPlatform} API.`);
                            } else {
                              onNotify(
                                outcome?.message || `Dispatch recorded for ${targetPlatform}.`,
                                outcome?.status === 'failed' ? 'error' : 'info',
                              );
                            }
                          } catch (err) {
                            onNotify(
                              err instanceof Error ? err.message : 'Push failed.',
                              'error',
                            );
                          } finally {
                            setPushingPlatform(false);
                          }
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 rounded-md cursor-pointer whitespace-nowrap"
                      >
                        <Send className="w-3 h-3" />
                        {pushingPlatform ? 'Pushing...' : 'Push API'}
                      </button>
                    </div>
                  </div>
                )}

                {qrDataUrl && (
                  <div className="flex items-center justify-between gap-4 p-3 rounded-lg bg-slate-50 border border-slate-200">
                    <div className="space-y-1">
                      <div className="text-xs font-semibold text-[#0B132B]">
                        Mobile Handoff QR
                      </div>
                      <p className="text-[11px] text-slate-600">
                        Scan on your phone to grab caption &amp; hashtags for instant Reels posting.
                      </p>
                      <button
                        type="button"
                        onClick={() => setQrDataUrl(null)}
                        className="text-[11px] font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
                      >
                        Dismiss
                      </button>
                    </div>
                    <img
                      src={qrDataUrl}
                      alt="Mobile QR Handoff"
                      className="w-24 h-24 rounded-md border border-slate-200 bg-white p-1 shrink-0"
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Platform Copywriter Tabs */}
          {workingProject && (
            <div className="p-5 rounded-xl border border-slate-200 bg-white space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-sm font-bold text-[#0B132B]">
                  Cross-Platform Copy
                </h3>
                <button
                  type="button"
                  onClick={() =>
                    handleCopyText(
                      copyTab,
                      `${workingProject.socialCopy[copyTab]}\n\n${workingProject.socialCopy.hashtags.join(' ')}`,
                    )
                  }
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2563EB] hover:text-[#1D4ED8] cursor-pointer"
                >
                  {copiedKey === copyTab ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      Copy Post
                    </>
                  )}
                </button>
              </div>

              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                {(
                  [
                    ['instagram', 'Instagram'],
                    ['linkedin', 'LinkedIn'],
                    ['x', 'X'],
                    ['facebook', 'Facebook'],
                  ] as Array<[CopyPlatform, string]>
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setCopyTab(key)}
                    className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      copyTab === key
                        ? 'bg-white text-[#0B132B] shadow-xs'
                        : 'text-slate-600 hover:text-[#0B132B]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <textarea
                value={workingProject.socialCopy[copyTab]}
                onChange={(e) =>
                  setWorkingProject({
                    ...workingProject,
                    socialCopy: {
                      ...workingProject.socialCopy,
                      [copyTab]: e.target.value,
                    },
                  })
                }
                rows={5}
                className="w-full rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs text-slate-700 leading-relaxed focus:outline-none focus:bg-white focus:border-[#2563EB]"
              />

              <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                <div className="truncate">
                  {workingProject.socialCopy.hashtags.join(' ')}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    handleCopyText('tags', workingProject.socialCopy.hashtags.join(' '))
                  }
                  className="text-xs font-medium text-slate-600 hover:text-[#0B132B] whitespace-nowrap cursor-pointer shrink-0"
                >
                  {copiedKey === 'tags' ? 'Copied tags' : 'Copy tags'}
                </button>
              </div>
            </div>
          )}

          {/* AI Pre-Publish Performance Predictor */}
          {workingProject && (
            <PerformancePredictorPanel
              project={workingProject}
              defaultPlatform={
                copyTab === 'linkedin'
                  ? 'LinkedIn'
                  : copyTab === 'x'
                    ? 'X'
                    : copyTab === 'facebook'
                      ? 'Facebook'
                      : 'Instagram'
              }
              onApplyTip={(tip: OptimizationTip) => {
                if (!tip.suggestedReplacement || !tip.targetField) return;
                if (tip.targetField === 'hookLine') {
                  const nextScenes = workingProject.blueprintJson.reelScenes.map((s, idx) =>
                    idx === 0 ? { ...s, headline: tip.suggestedReplacement! } : s,
                  );
                  const nextSlides = workingProject.blueprintJson.carouselSlides.map((sl, idx) =>
                    idx === 0 ? { ...sl, headline: tip.suggestedReplacement! } : sl,
                  );
                  setWorkingProject({
                    ...workingProject,
                    blueprintJson: {
                      ...workingProject.blueprintJson,
                      hookLine: tip.suggestedReplacement,
                      reelScenes: nextScenes,
                      carouselSlides: nextSlides,
                    },
                  });
                  onNotify('Applied improved hook to Scene 1 & Slide 1. Click Save Edits to persist.');
                } else {
                  setWorkingProject({
                    ...workingProject,
                    socialCopy: {
                      ...workingProject.socialCopy,
                      [tip.targetField]: tip.suggestedReplacement,
                    },
                  });
                  setCopyTab(tip.targetField);
                  onNotify(`Applied optimized ${tip.targetField} copy. Click Save Edits to persist.`);
                }
              }}
              onNotify={onNotify}
            />
          )}
        </div>
      </div>
    </div>
  );
};
