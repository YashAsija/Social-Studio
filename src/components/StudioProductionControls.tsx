import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Film,
  Loader2,
  Mic,
  Music,
  Play,
  RotateCcw,
  Sliders,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import type {
  BgMusicSettings,
  BrandAsset,
  VideoAspectRatio,
  VideoQuality,
  VideoSettings,
  VoiceEmotionTone,
  VoiceGender,
  VoiceLanguage,
  VoicePitch,
  VoiceSettings,
} from '../types/studio.ts';
import {
  BG_MUSIC_CATEGORIES,
  BG_MUSIC_PRESETS,
  type BgMusicCategory,
  VIDEO_ASPECT_RATIOS,
  VIDEO_QUALITY_PRESETS,
  VOICE_EMOTION_TONES,
  VOICE_LANGUAGES,
  VOICE_PITCH_OPTIONS,
  VOICE_PRESETS,
  getVideoDimensions,
  pitchCategoryFromSemitones,
  semitonesFromPitchCategory,
} from '../lib/studioMediaPresets.ts';
import { getMusicPresetDataUrl } from '../lib/musicSynth.ts';
import { AudioWaveformVisualizer } from './AudioWaveformVisualizer.tsx';
import { OperationTimerBar, useOperationTimer } from './OperationTimerBar.tsx';
import { readFileAsDataUrlWithProgress } from '../lib/operationTimer.ts';
import { authFetch } from '../lib/firebase.ts';
import { MAX_UPLOAD_BYTES } from '../lib/assetUtils.ts';

interface StudioProductionControlsProps {
  voiceSettings: VoiceSettings;
  musicSettings: BgMusicSettings;
  videoSettings: VideoSettings;
  onVoiceChange: (next: VoiceSettings) => void;
  onMusicChange: (next: BgMusicSettings) => void;
  onVideoChange: (next: VideoSettings) => void;
  vaultAssets?: BrandAsset[];
  sampleScriptText?: string;
  defaultExpanded?: boolean;
  compactHeader?: boolean;
  onNotify: (message: string, tone?: 'info' | 'error') => void;
}

type ControlsTab = 'voice' | 'music' | 'video';

export const StudioProductionControls: React.FC<StudioProductionControlsProps> = ({
  voiceSettings,
  musicSettings,
  videoSettings,
  onVoiceChange,
  onMusicChange,
  onVideoChange,
  vaultAssets = [],
  sampleScriptText,
  defaultExpanded = false,
  compactHeader = true,
  onNotify,
}) => {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [activeTab, setActiveTab] = useState<ControlsTab>('voice');
  const [genderFilter, setGenderFilter] = useState<'all' | VoiceGender>('all');
  const [musicCategoryFilter, setMusicCategoryFilter] = useState<'all' | BgMusicCategory>('all');
  const [previewingVoiceId, setPreviewingVoiceId] = useState<string | null>(null);
  const [playingVoiceId, setPlayingVoiceId] = useState<string | null>(null);
  const [playingMusicId, setPlayingMusicId] = useState<string | null>(null);
  const [auditionPreviewUrl, setAuditionPreviewUrl] = useState<string | null>(null);
  const [auditionPreviewLabel, setAuditionPreviewLabel] = useState<string>('');
  const voiceOpTimer = useOperationTimer();
  const musicOpTimer = useOperationTimer();

  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);
  const customVoiceInputRef = useRef<HTMLInputElement | null>(null);
  const customMusicInputRef = useRef<HTMLInputElement | null>(null);

  const stopAudioPreview = () => {
    if (audioPlayerRef.current) {
      audioPlayerRef.current.pause();
      audioPlayerRef.current.currentTime = 0;
      audioPlayerRef.current = null;
    }
    setPlayingVoiceId(null);
    setPlayingMusicId(null);
  };

  useEffect(() => {
    return () => {
      if (audioPlayerRef.current) {
        audioPlayerRef.current.pause();
        audioPlayerRef.current = null;
      }
    };
  }, []);

  const vaultAudioAssets = useMemo(
    () =>
      vaultAssets.filter(
        (a) => a.assetType === 'audio_track' && a.fileUrl?.startsWith('data:audio/'),
      ),
    [vaultAssets],
  );

  const filteredVoicePresets = useMemo(() => {
    return VOICE_PRESETS.filter((preset) => {
      if (preset.language !== voiceSettings.language) return false;
      if (genderFilter !== 'all' && preset.gender !== genderFilter) return false;
      return true;
    });
  }, [voiceSettings.language, genderFilter]);

  const activeLanguageInfo =
    VOICE_LANGUAGES.find((l) => l.id === voiceSettings.language) ?? VOICE_LANGUAGES[0];
  const activeVoicePreset =
    VOICE_PRESETS.find((p) => p.id === voiceSettings.presetId) ??
    VOICE_PRESETS.find((p) => p.language === voiceSettings.language) ??
    VOICE_PRESETS[0];

  const pitchSemitones =
    typeof voiceSettings.pitchSemitones === 'number' && Number.isFinite(voiceSettings.pitchSemitones)
      ? voiceSettings.pitchSemitones
      : semitonesFromPitchCategory(voiceSettings.pitch);
  const speakingRate =
    typeof voiceSettings.speakingRate === 'number' && Number.isFinite(voiceSettings.speakingRate)
      ? voiceSettings.speakingRate
      : 1;
  const activeEmotionTone =
    VOICE_EMOTION_TONES.find((e) => e.id === (voiceSettings.emotionTone ?? 'confident')) ??
    VOICE_EMOTION_TONES[0];
  const emotionIntensity =
    typeof voiceSettings.emotionIntensity === 'number'
      ? voiceSettings.emotionIntensity
      : activeEmotionTone.defaultIntensity;
  const warmth =
    typeof voiceSettings.warmth === 'number'
      ? voiceSettings.warmth
      : activeEmotionTone.defaultWarmth;
  const energy =
    typeof voiceSettings.energy === 'number'
      ? voiceSettings.energy
      : activeEmotionTone.defaultEnergy;

  const activeMusicPreset =
    BG_MUSIC_PRESETS.find((m) => m.id === musicSettings.presetId) ?? BG_MUSIC_PRESETS[0];

  const filteredMusicPresets = useMemo(() => {
    if (musicCategoryFilter === 'all') return BG_MUSIC_PRESETS;
    return BG_MUSIC_PRESETS.filter(
      (preset) => preset.id === 'none' || preset.category === musicCategoryFilter,
    );
  }, [musicCategoryFilter]);

  const activeMusicWaveformUrl = useMemo(() => {
    if (musicSettings.presetId === 'none') return null;
    if (musicSettings.presetId === 'custom') {
      return musicSettings.customMusicUrl || null;
    }
    return getMusicPresetDataUrl(musicSettings.presetId);
  }, [musicSettings.presetId, musicSettings.customMusicUrl]);

  const activeDims = useMemo(
    () => getVideoDimensions(videoSettings.aspectRatio, videoSettings.quality),
    [videoSettings.aspectRatio, videoSettings.quality],
  );

  const handleLanguageSelect = (lang: VoiceLanguage) => {
    const match =
      VOICE_PRESETS.find((p) => p.language === lang && p.gender === voiceSettings.gender) ??
      VOICE_PRESETS.find((p) => p.language === lang) ??
      VOICE_PRESETS[0];
    onVoiceChange({
      ...voiceSettings,
      language: lang,
      presetId: match.id,
      voiceName: match.voiceName,
      gender: match.gender,
    });
  };

  const handlePresetSelect = (presetId: string) => {
    const preset = VOICE_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    onVoiceChange({
      ...voiceSettings,
      presetId: preset.id,
      voiceName: preset.voiceName,
      language: preset.language,
      gender: preset.gender,
    });
  };

  const handlePitchSelect = (pitch: VoicePitch) => {
    const semitones = semitonesFromPitchCategory(pitch);
    onVoiceChange({ ...voiceSettings, pitch, pitchSemitones: semitones });
  };

  const handlePitchSemitonesChange = (semitones: number) => {
    const clamped = Math.min(6, Math.max(-6, Number(semitones.toFixed(1))));
    onVoiceChange({
      ...voiceSettings,
      pitchSemitones: clamped,
      pitch: pitchCategoryFromSemitones(clamped),
    });
  };

  const handleEmotionToneSelect = (toneId: VoiceEmotionTone) => {
    const opt = VOICE_EMOTION_TONES.find((e) => e.id === toneId) ?? VOICE_EMOTION_TONES[0];
    onVoiceChange({
      ...voiceSettings,
      emotionTone: opt.id,
      emotionIntensity: opt.defaultIntensity,
      warmth: opt.defaultWarmth,
      energy: opt.defaultEnergy,
    });
  };

  const handleResetFineTuning = () => {
    onVoiceChange({
      ...voiceSettings,
      pitch: 'normal',
      pitchSemitones: 0,
      speakingRate: 1,
      emotionTone: 'confident',
      emotionIntensity: 60,
      warmth: 62,
      energy: 65,
    });
  };

  const handleCustomVoiceFile = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    if (!file.type.startsWith('audio/')) {
      onNotify('Please upload an audio file (.mp3, .wav, .m4a, .ogg, or .webm).', 'error');
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      onNotify('Custom voice audio must be 10 MB or smaller.', 'error');
      return;
    }
    const sizeKb = Math.max(1, Math.round(file.size / 1024));
    voiceOpTimer.start('upload_file', `Uploading custom voice "${file.name}"`, {
      estimatedTotalMs: Math.max(450, Math.round((file.size / (1024 * 1024)) * 380)),
      stage: `Reading ${sizeKb} KB audio sample...`,
      progressRatio: 0.05,
    });
    try {
      const dataUrl = await readFileAsDataUrlWithProgress(file, (ratio, loaded, total) => {
        voiceOpTimer.update({
          progressRatio: ratio,
          stage: `Uploaded ${Math.round(loaded / 1024)} / ${Math.max(1, Math.round(total / 1024))} KB`,
        });
      });
      if (dataUrl.startsWith('data:audio/')) {
        onVoiceChange({
          ...voiceSettings,
          customVoiceUrl: dataUrl,
          customVoiceName: file.name,
          customVoiceMode: voiceSettings.customVoiceMode ?? 'ai_clone_style',
        });
        voiceOpTimer.finish(`Uploaded "${file.name}"`);
        onNotify(`Custom voice "${file.name}" attached.`);
      } else {
        voiceOpTimer.clear();
        onNotify('Unsupported audio format.', 'error');
      }
    } catch {
      voiceOpTimer.clear();
      onNotify('Could not read uploaded voice file.', 'error');
    }
  };

  const handleCustomMusicFile = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    if (!file.type.startsWith('audio/')) {
      onNotify('Please upload an audio track (.mp3, .wav, .m4a, .ogg, or .webm).', 'error');
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      onNotify('Background music track must be 10 MB or smaller.', 'error');
      return;
    }
    const sizeKb = Math.max(1, Math.round(file.size / 1024));
    musicOpTimer.start('upload_file', `Uploading background track "${file.name}"`, {
      estimatedTotalMs: Math.max(450, Math.round((file.size / (1024 * 1024)) * 380)),
      stage: `Loading ${sizeKb} KB audio track...`,
      progressRatio: 0.05,
    });
    try {
      const dataUrl = await readFileAsDataUrlWithProgress(file, (ratio, loaded, total) => {
        musicOpTimer.update({
          progressRatio: ratio,
          stage: `Uploaded ${Math.round(loaded / 1024)} / ${Math.max(1, Math.round(total / 1024))} KB`,
        });
      });
      if (dataUrl.startsWith('data:audio/')) {
        onMusicChange({
          ...musicSettings,
          presetId: 'custom',
          customMusicUrl: dataUrl,
          customMusicName: file.name,
        });
        musicOpTimer.finish(`Uploaded "${file.name}"`);
        onNotify(`Custom background music "${file.name}" selected.`);
      } else {
        musicOpTimer.clear();
        onNotify('Unsupported audio format.', 'error');
      }
    } catch {
      musicOpTimer.clear();
      onNotify('Could not read uploaded music file.', 'error');
    }
  };

  const playAudioUrl = (url: string, kind: 'voice' | 'music', id: string, volume = 1) => {
    stopAudioPreview();
    const audio = new Audio(url);
    audio.volume = Math.min(1, Math.max(0.05, volume));
    audio.onended = () => {
      setPlayingVoiceId(null);
      setPlayingMusicId(null);
      audioPlayerRef.current = null;
    };
    audio.onerror = () => {
      setPlayingVoiceId(null);
      setPlayingMusicId(null);
      audioPlayerRef.current = null;
      onNotify('Could not play audio preview in this browser.', 'error');
    };
    audioPlayerRef.current = audio;
    if (kind === 'voice') setPlayingVoiceId(id);
    else setPlayingMusicId(id);
    audio.play().catch(() => {
      setPlayingVoiceId(null);
      setPlayingMusicId(null);
    });
  };

  const handlePreviewVoice = async (
    targetSettings: VoiceSettings,
    previewKey: string,
    useCurrentScript = false,
  ) => {
    if (playingVoiceId === previewKey) {
      stopAudioPreview();
      return;
    }
    stopAudioPreview();
    setPreviewingVoiceId(previewKey);
    const presetObj = VOICE_PRESETS.find((p) => p.id === targetSettings.presetId);
    voiceOpTimer.start(
      'voice_audition',
      `Generating voice audition (${presetObj?.name || targetSettings.voiceName})`,
      { stage: 'Synthesizing pitch, speed & emotional delivery...' },
    );
    try {
      const res = await authFetch('/api/studio/voice-preview', {
        method: 'POST',
        body: JSON.stringify({
          voiceSettings: targetSettings,
          sampleText:
            useCurrentScript && sampleScriptText ? sampleScriptText.slice(0, 220) : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Voice preview failed.');
      if (!data.audioUrl) {
        voiceOpTimer.clear();
        onNotify(data.warning || 'Voice preview audio unavailable right now.', 'info');
        return;
      }
      setAuditionPreviewUrl(data.audioUrl);
      setAuditionPreviewLabel(
        targetSettings.customVoiceUrl
          ? `Audition · ${targetSettings.customVoiceName || 'Custom Voice'}`
          : `Audition · ${presetObj?.name || targetSettings.voiceName} (${
              targetSettings.speakingRate?.toFixed(2) ?? '1.00'
            }x)`,
      );
      voiceOpTimer.finish(`Audition ready (${presetObj?.name || targetSettings.voiceName})`);
      playAudioUrl(data.audioUrl, 'voice', previewKey, 1);
    } catch (err) {
      voiceOpTimer.clear();
      onNotify(err instanceof Error ? err.message : 'Voice preview failed.', 'error');
    } finally {
      setPreviewingVoiceId(null);
    }
  };

  const handlePreviewMusic = (presetId: string, customUrl?: string | null) => {
    if (playingMusicId === presetId) {
      stopAudioPreview();
      return;
    }
    const url = presetId === 'custom' ? customUrl || null : getMusicPresetDataUrl(presetId);
    if (!url) return;
    playAudioUrl(url, 'music', presetId, Math.max(0.35, musicSettings.volume));
  };

  const voiceSummaryLabel = voiceSettings.customVoiceUrl
    ? `Custom (${voiceSettings.customVoiceName || 'Voice'} · ${
        voiceSettings.customVoiceMode === 'direct' ? 'Direct' : 'AI Style'
      })`
    : `${activeLanguageInfo.shortLabel} · ${activeVoicePreset.name} (${speakingRate.toFixed(2)}x · ${activeEmotionTone.label.split(' ')[0]})`;

  const musicSummaryLabel =
    musicSettings.presetId === 'custom' && musicSettings.customMusicUrl
      ? `${musicSettings.customMusicName || 'Custom Track'} (${Math.round(musicSettings.volume * 100)}%)`
      : musicSettings.presetId === 'none'
        ? 'No BG Music'
        : `${activeMusicPreset.name} (${Math.round(musicSettings.volume * 100)}%)`;

  const videoSummaryLabel = `${videoSettings.aspectRatio} · ${videoSettings.quality} · ${videoSettings.fps}fps`;

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 overflow-hidden">
      {/* Compact Always-Visible Summary Header */}
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className={`w-full flex flex-wrap items-center justify-between gap-2 px-3.5 ${
          compactHeader ? 'py-2.5' : 'py-3'
        } bg-white hover:bg-slate-50/80 transition-colors cursor-pointer text-left`}
        aria-expanded={expanded}
      >
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0B132B]">
            <Sliders className="w-3.5 h-3.5 text-[#2563EB]" />
            Voice, Music &amp; Video Format
          </span>
          <span className="hidden sm:inline text-slate-300">|</span>
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md truncate max-w-full sm:max-w-[230px]">
            <Mic className="w-3 h-3 text-[#2563EB] shrink-0" />
            {voiceSummaryLabel}
          </span>
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md truncate max-w-full sm:max-w-[190px]">
            <Music className="w-3 h-3 text-teal-600 shrink-0" />
            {musicSummaryLabel}
          </span>
          <span className="inline-flex items-center gap-1 text-[11px] font-mono font-medium text-[#1D4ED8] bg-blue-50 px-2 py-0.5 rounded-md">
            <Film className="w-3 h-3 shrink-0" />
            {videoSummaryLabel}
          </span>
        </div>

        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#2563EB] shrink-0">
          {expanded ? 'Hide' : 'Customize'}
          {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </span>
      </button>

      {expanded && (
        <div className="p-3.5 sm:p-4 border-t border-slate-200 space-y-4">
          {/* Sub-Tab Bar */}
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
            {(
              [
                { id: 'voice', label: 'Voice & Fine-Tuning', icon: Mic },
                { id: 'music', label: 'BG Music & Stems', icon: Music },
                { id: 'video', label: 'Aspect Ratio & Quality', icon: Film },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex-1 min-w-[100px] sm:min-w-[125px] min-h-[38px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    activeTab === tab.id
                      ? 'bg-white text-[#0B132B] shadow-xs'
                      : 'text-slate-600 hover:text-[#0B132B]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* TAB 1: MULTILINGUAL VOICE SELECTOR + FINE-GRAINED PITCH/SPEED/EMOTION SLIDERS + CUSTOM VOICE */}
          {activeTab === 'voice' && (
            <div className="space-y-4">
              {/* Language Selector */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Voice Language &amp; Accent
                  </label>
                  <span className="text-[11px] text-slate-500">{activeLanguageInfo.regionHint}</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {VOICE_LANGUAGES.map((lang) => {
                    const active = voiceSettings.language === lang.id;
                    return (
                      <button
                        key={lang.id}
                        type="button"
                        onClick={() => handleLanguageSelect(lang.id)}
                        className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                          active
                            ? 'bg-[#2563EB] text-white border-[#2563EB]'
                            : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        {lang.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Gender Filter + Voice Presets Grid */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Voice Artist ({activeLanguageInfo.label})
                  </label>
                  <div className="flex items-center gap-1 p-0.5 bg-white border border-slate-200 rounded-lg">
                    {(['all', 'female', 'male'] as const).map((g) => (
                      <button
                        key={g}
                        type="button"
                        onClick={() => setGenderFilter(g)}
                        className={`px-2 py-0.5 text-[11px] font-medium rounded-md capitalize cursor-pointer ${
                          genderFilter === g
                            ? 'bg-[#0B132B] text-white'
                            : 'text-slate-600 hover:text-[#0B132B]'
                        }`}
                      >
                        {g}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {filteredVoicePresets.map((preset) => {
                    const isSelected =
                      !voiceSettings.customVoiceUrl && voiceSettings.presetId === preset.id;
                    const isLoading = previewingVoiceId === preset.id;
                    const isPlaying = playingVoiceId === preset.id;
                    return (
                      <div
                        key={preset.id}
                        onClick={() =>
                          onVoiceChange({
                            ...voiceSettings,
                            presetId: preset.id,
                            voiceName: preset.voiceName,
                            language: preset.language,
                            gender: preset.gender,
                            customVoiceUrl: null,
                            customVoiceName: null,
                          })
                        }
                        className={`p-2.5 rounded-lg border transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                          isSelected
                            ? 'bg-blue-50/70 border-[#2563EB]'
                            : 'bg-white border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-semibold text-[#0B132B] truncate">
                              {preset.name}
                            </span>
                            <span className="text-[10px] font-medium uppercase px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                              {preset.gender}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500 truncate mt-0.5">
                            {preset.vibe}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handlePresetSelect(preset.id);
                            void handlePreviewVoice(
                              {
                                ...voiceSettings,
                                presetId: preset.id,
                                voiceName: preset.voiceName,
                                language: preset.language,
                                gender: preset.gender,
                                customVoiceUrl: null,
                                customVoiceName: null,
                              },
                              preset.id,
                            );
                          }}
                          disabled={isLoading}
                          className={`p-1.5 rounded-md border shrink-0 cursor-pointer transition-colors ${
                            isPlaying
                              ? 'bg-[#2563EB] text-white border-[#2563EB]'
                              : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-[#2563EB] hover:text-[#2563EB]'
                          }`}
                          title={`Preview ${preset.name}`}
                          aria-label={`Preview ${preset.name}`}
                        >
                          {isLoading ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : isPlaying ? (
                            <Square className="w-3.5 h-3.5" />
                          ) : (
                            <Play className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Fine-Grained Voice Pitch, Speed & Emotional Tone Sliders */}
              <div className="p-3.5 rounded-lg border border-slate-200 bg-white space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-[#0B132B]">
                      Fine-Grained Voice Delivery Controls
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Dial in exact pitch semitones, speaking speed, and emotional expression
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleResetFineTuning}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:text-[#0B132B] bg-slate-100 hover:bg-slate-200/70 rounded-md transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Reset Tuning
                  </button>
                </div>

                {/* Pitch & Speed Sliders */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Fine Pitch Slider + Quick Presets */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <label htmlFor="voice-pitch-slider" className="font-semibold text-[#0B132B]">
                        Vocal Pitch
                      </label>
                      <span className="font-mono text-[11px] font-semibold text-[#2563EB] tabular-nums">
                        {pitchSemitones > 0 ? `+${pitchSemitones.toFixed(1)}` : pitchSemitones.toFixed(1)} st
                      </span>
                    </div>
                    <input
                      id="voice-pitch-slider"
                      type="range"
                      min={-6}
                      max={6}
                      step={0.5}
                      value={pitchSemitones}
                      onChange={(e) => handlePitchSemitonesChange(Number(e.target.value))}
                      className="w-full accent-[#2563EB] cursor-pointer"
                      aria-label="Fine-grained vocal pitch in semitones"
                    />
                    <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono">
                      <span>-6 st Deep</span>
                      <span>0 st Natural</span>
                      <span>+6 st Bright</span>
                    </div>
                    <div className="grid grid-cols-3 sm:grid-cols-5 gap-1 pt-0.5">
                      {VOICE_PITCH_OPTIONS.map((opt) => {
                        const active = voiceSettings.pitch === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => handlePitchSelect(opt.id)}
                            className={`py-1.5 sm:py-1 px-1 text-[10px] font-medium rounded border transition-colors cursor-pointer text-center ${
                              active
                                ? 'bg-[#0B132B] text-white border-[#0B132B]'
                                : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-slate-300'
                            }`}
                          >
                            {opt.shortLabel}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Fine Speaking Speed Slider */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <label htmlFor="voice-speed-slider" className="font-semibold text-[#0B132B]">
                        Speaking Speed
                      </label>
                      <span className="font-mono text-[11px] font-semibold text-[#2563EB] tabular-nums">
                        {speakingRate.toFixed(2)}x
                      </span>
                    </div>
                    <input
                      id="voice-speed-slider"
                      type="range"
                      min={0.7}
                      max={1.4}
                      step={0.05}
                      value={speakingRate}
                      onChange={(e) =>
                        onVoiceChange({
                          ...voiceSettings,
                          speakingRate: Number(Number(e.target.value).toFixed(2)),
                        })
                      }
                      className="w-full accent-[#2563EB] cursor-pointer"
                      aria-label="Fine-grained speaking speed"
                    />
                    <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono">
                      <span>0.70x Slow</span>
                      <span>1.00x Normal</span>
                      <span>1.40x Fast</span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 pt-0.5">
                      {[
                        { val: 0.85, label: '0.85x' },
                        { val: 1.0, label: '1.0x' },
                        { val: 1.15, label: '1.15x' },
                        { val: 1.3, label: '1.3x' },
                      ].map((sp) => (
                        <button
                          key={sp.val}
                          type="button"
                          onClick={() =>
                            onVoiceChange({ ...voiceSettings, speakingRate: sp.val })
                          }
                          className={`py-1.5 sm:py-1 px-1 text-[10px] font-mono font-medium rounded border transition-colors cursor-pointer text-center ${
                            Math.abs(speakingRate - sp.val) < 0.02
                              ? 'bg-[#0B132B] text-white border-[#0B132B]'
                              : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-slate-300'
                          }`}
                        >
                          {sp.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Emotional Tone Presets + 3 Fine-Grained Emotion Sliders */}
                <div className="pt-3 border-t border-slate-100 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      Emotional Tone Profile
                    </span>
                    <span className="text-[11px] font-medium text-[#2563EB]">
                      {activeEmotionTone.label}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {VOICE_EMOTION_TONES.map((tone) => {
                      const active = activeEmotionTone.id === tone.id;
                      return (
                        <button
                          key={tone.id}
                          type="button"
                          onClick={() => handleEmotionToneSelect(tone.id)}
                          className={`px-2.5 py-1 text-[11px] font-medium rounded-lg border transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#2563EB] text-white border-[#2563EB]'
                              : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-slate-300'
                          }`}
                        >
                          {tone.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 pt-1">
                    {/* Expressiveness / Intensity */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <label
                          htmlFor="voice-emotion-intensity-slider"
                          className="font-semibold text-slate-700"
                        >
                          Expressiveness
                        </label>
                        <span className="font-mono text-[#2563EB] tabular-nums">
                          {emotionIntensity}%
                        </span>
                      </div>
                      <input
                        id="voice-emotion-intensity-slider"
                        type="range"
                        min={0}
                        max={100}
                        step={5}
                        value={emotionIntensity}
                        onChange={(e) =>
                          onVoiceChange({
                            ...voiceSettings,
                            emotionIntensity: Number(e.target.value),
                          })
                        }
                        className="w-full accent-[#2563EB] cursor-pointer"
                        aria-label="Emotional expressiveness intensity"
                      />
                      <div className="flex justify-between text-[10px] text-slate-400">
                        <span>Subtle</span>
                        <span>Vivid</span>
                      </div>
                    </div>

                    {/* Warmth */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <label
                          htmlFor="voice-warmth-slider"
                          className="font-semibold text-slate-700"
                        >
                          Warmth
                        </label>
                        <span className="font-mono text-[#2563EB] tabular-nums">{warmth}%</span>
                      </div>
                      <input
                        id="voice-warmth-slider"
                        type="range"
                        min={0}
                        max={100}
                        step={5}
                        value={warmth}
                        onChange={(e) =>
                          onVoiceChange({
                            ...voiceSettings,
                            warmth: Number(e.target.value),
                          })
                        }
                        className="w-full accent-[#2563EB] cursor-pointer"
                        aria-label="Vocal warmth"
                      />
                      <div className="flex justify-between text-[10px] text-slate-400">
                        <span>Crisp</span>
                        <span>Warm</span>
                      </div>
                    </div>

                    {/* Delivery Energy */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <label
                          htmlFor="voice-energy-slider"
                          className="font-semibold text-slate-700"
                        >
                          Energy
                        </label>
                        <span className="font-mono text-[#2563EB] tabular-nums">{energy}%</span>
                      </div>
                      <input
                        id="voice-energy-slider"
                        type="range"
                        min={0}
                        max={100}
                        step={5}
                        value={energy}
                        onChange={(e) =>
                          onVoiceChange({
                            ...voiceSettings,
                            energy: Number(e.target.value),
                          })
                        }
                        className="w-full accent-[#2563EB] cursor-pointer"
                        aria-label="Vocal delivery energy"
                      />
                      <div className="flex justify-between text-[10px] text-slate-400">
                        <span>Calm</span>
                        <span>Punchy</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Upload Custom Voice Section */}
              <div className="p-3 rounded-lg border border-slate-200 bg-white space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-[#0B132B] flex items-center gap-1.5">
                      <Upload className="w-3.5 h-3.5 text-[#2563EB]" />
                      Upload Custom Voice
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Upload a short voice recording (.mp3, .wav, .m4a, .webm) to speak your script in your voice style or use directly.
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => customVoiceInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0B132B] bg-slate-50 border border-slate-300 rounded-lg hover:bg-slate-100 cursor-pointer whitespace-nowrap"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      {voiceSettings.customVoiceUrl ? 'Replace Voice' : 'Upload Voice'}
                    </button>
                    <input
                      ref={customVoiceInputRef}
                      type="file"
                      accept="audio/*"
                      onChange={(e) => {
                        handleCustomVoiceFile(e.target.files);
                        e.target.value = '';
                      }}
                      className="hidden"
                    />
                  </div>
                </div>

                {voiceSettings.customVoiceUrl && (
                  <div className="p-2.5 rounded-lg bg-blue-50/60 border border-[#2563EB]/30 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs font-medium text-[#0B132B] truncate">
                        Uploaded: {voiceSettings.customVoiceName || 'custom-voice-sample'}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onVoiceChange({
                            ...voiceSettings,
                            customVoiceUrl: null,
                            customVoiceName: null,
                          })
                        }
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-600 hover:text-rose-700 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        Remove
                      </button>
                    </div>

                    <AudioWaveformVisualizer
                      audioUrl={voiceSettings.customVoiceUrl}
                      label={voiceSettings.customVoiceName || 'Custom Voice Sample'}
                      sublabel={
                        voiceSettings.customVoiceMode === 'direct'
                          ? `Direct Track · ${speakingRate.toFixed(2)}x playback`
                          : 'Reference sample for AI voice style match'
                      }
                      variant="voiceover"
                      playbackRate={
                        voiceSettings.customVoiceMode === 'direct' ? speakingRate : 1
                      }
                      compact
                    />

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          onVoiceChange({ ...voiceSettings, customVoiceMode: 'ai_clone_style' })
                        }
                        className={`p-2 rounded-lg border text-left transition-colors cursor-pointer ${
                          voiceSettings.customVoiceMode !== 'direct'
                            ? 'bg-white border-[#2563EB] text-[#0B132B]'
                            : 'bg-white/60 border-slate-200 text-slate-600'
                        }`}
                      >
                        <div className="text-[11px] font-semibold flex items-center gap-1">
                          <Sparkles className="w-3 h-3 text-[#2563EB]" />
                          Speak Script in My Voice Style
                        </div>
                        <div className="text-[10px] text-slate-500 mt-0.5">
                          Matches your voice sample to narrate any reel/video script text
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onVoiceChange({ ...voiceSettings, customVoiceMode: 'direct' })
                        }
                        className={`p-2 rounded-lg border text-left transition-colors cursor-pointer ${
                          voiceSettings.customVoiceMode === 'direct'
                            ? 'bg-white border-[#2563EB] text-[#0B132B]'
                            : 'bg-white/60 border-slate-200 text-slate-600'
                        }`}
                      >
                        <div className="text-[11px] font-semibold flex items-center gap-1">
                          <Volume2 className="w-3 h-3 text-[#2563EB]" />
                          Use Recording Directly
                        </div>
                        <div className="text-[10px] text-slate-500 mt-0.5">
                          Places your exact uploaded recording onto the timeline
                        </div>
                      </button>
                    </div>
                  </div>
                )}

                {auditionPreviewUrl && (
                  <AudioWaveformVisualizer
                    audioUrl={auditionPreviewUrl}
                    label={auditionPreviewLabel || 'Voice Audition Preview'}
                    sublabel={`${activeLanguageInfo.label} · ${pitchSemitones >= 0 ? '+' : ''}${pitchSemitones.toFixed(1)} st · ${activeEmotionTone.label}`}
                    variant="voiceover"
                    compact
                  />
                )}

                {(voiceOpTimer.activeOp || voiceOpTimer.lastCompleted) && (
                  <OperationTimerBar
                    operation={voiceOpTimer.activeOp}
                    completed={voiceOpTimer.lastCompleted}
                    compact
                    tone="blue"
                  />
                )}

                <div className="flex items-center justify-end pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      void handlePreviewVoice(voiceSettings, 'active-voice-setup', true)
                    }
                    disabled={previewingVoiceId === 'active-voice-setup'}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#2563EB] bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {previewingVoiceId === 'active-voice-setup' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : playingVoiceId === 'active-voice-setup' ? (
                      <Square className="w-3.5 h-3.5" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5" />
                    )}
                    {playingVoiceId === 'active-voice-setup'
                      ? 'Stop Audition'
                      : 'Audition Voice, Speed & Emotion'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: BACKGROUND MUSIC SELECTOR + LIVE STEM WAVEFORM VISUALIZER */}
          {activeTab === 'music' && (
            <div className="space-y-4">
              {/* Volume + Upload Row */}
              <div className="p-3 rounded-lg border border-slate-200 bg-white flex flex-wrap items-center justify-between gap-3">
                <div className="flex-1 min-w-[200px] space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#0B132B]">Background Music Volume</span>
                    <span className="font-mono text-teal-700 font-semibold tabular-nums">
                      {Math.round(musicSettings.volume * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={2}
                    value={Math.round(musicSettings.volume * 100)}
                    onChange={(e) =>
                      onMusicChange({
                        ...musicSettings,
                        volume: Number(e.target.value) / 100,
                      })
                    }
                    className="w-full accent-teal-600 cursor-pointer"
                    aria-label="Background music volume"
                  />
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => customMusicInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0B132B] hover:bg-slate-800 rounded-lg cursor-pointer whitespace-nowrap"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Upload Custom Music
                  </button>
                  <input
                    ref={customMusicInputRef}
                    type="file"
                    accept="audio/*"
                    onChange={(e) => {
                      void handleCustomMusicFile(e.target.files);
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                </div>
              </div>

              {(musicOpTimer.activeOp || musicOpTimer.lastCompleted) && (
                <OperationTimerBar
                  operation={musicOpTimer.activeOp}
                  completed={musicOpTimer.lastCompleted}
                  compact
                  tone="teal"
                />
              )}

              {/* Live Interactive Background Music Stem Waveform Visualizer */}
              {activeMusicWaveformUrl && (
                <AudioWaveformVisualizer
                  audioUrl={activeMusicWaveformUrl}
                  label={
                    musicSettings.presetId === 'custom'
                      ? musicSettings.customMusicName || 'Custom Background Stem'
                      : activeMusicPreset.name
                  }
                  sublabel={
                    musicSettings.presetId === 'custom'
                      ? `Custom uploaded stem · Volume ${Math.round(musicSettings.volume * 100)}%`
                      : `${activeMusicPreset.instruments} · ${activeMusicPreset.bpm} BPM · ${activeMusicPreset.keySignature} · Vol ${Math.round(musicSettings.volume * 100)}%`
                  }
                  variant="music"
                  volume={musicSettings.volume}
                  loop
                />
              )}

              {/* Active Custom Uploaded Music Card */}
              {musicSettings.customMusicUrl && (
                <div
                  onClick={() => onMusicChange({ ...musicSettings, presetId: 'custom' })}
                  className={`p-3 rounded-lg border flex flex-wrap items-center justify-between gap-2 cursor-pointer ${
                    musicSettings.presetId === 'custom'
                      ? 'bg-teal-50/70 border-teal-500'
                      : 'bg-white border-slate-200'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#0B132B] truncate">
                      Custom Track: {musicSettings.customMusicName || 'Uploaded Audio'}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Looped cleanly underneath voiceover &amp; mixed into exported video
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handlePreviewMusic('custom', musicSettings.customMusicUrl);
                      }}
                      className={`p-1.5 rounded-md border cursor-pointer ${
                        playingMusicId === 'custom'
                          ? 'bg-teal-600 text-white border-teal-600'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-teal-600'
                      }`}
                      aria-label="Preview custom music"
                    >
                      {playingMusicId === 'custom' ? (
                        <Square className="w-3.5 h-3.5" />
                      ) : (
                        <Play className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        stopAudioPreview();
                        onMusicChange({
                          ...musicSettings,
                          presetId: 'none',
                          customMusicUrl: null,
                          customMusicName: null,
                        });
                      }}
                      className="p-1.5 rounded-md border border-slate-200 bg-white text-rose-600 hover:bg-rose-50 cursor-pointer"
                      aria-label="Remove custom music"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {/* Optional Brand Vault Audio Tracks */}
              {vaultAudioAssets.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    From Brand Vault Audio
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {vaultAudioAssets.map((asset) => {
                      const active =
                        musicSettings.presetId === 'custom' &&
                        musicSettings.customMusicUrl === asset.fileUrl;
                      return (
                        <button
                          key={asset.id}
                          type="button"
                          onClick={() =>
                            onMusicChange({
                              ...musicSettings,
                              presetId: 'custom',
                              customMusicUrl: asset.fileUrl,
                              customMusicName: asset.name,
                            })
                          }
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-lg border cursor-pointer ${
                            active
                              ? 'bg-teal-50 border-teal-500 text-teal-800 font-medium'
                              : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                          }`}
                        >
                          <Music className="w-3 h-3" />
                          {asset.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* 18 Distinct Multi-Genre Studio Presets + Category Filter */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Built-In Music Library ({BG_MUSIC_PRESETS.length - 1} Distinct Genres &amp; Content Moods)
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Click play to audition · Each genre has its own instruments &amp; arrangement
                  </div>
                </div>

                {/* Content Genre Category Filter */}
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setMusicCategoryFilter('all')}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors cursor-pointer ${
                      musicCategoryFilter === 'all'
                        ? 'bg-[#0B132B] text-white border-[#0B132B]'
                        : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    All Genres ({BG_MUSIC_PRESETS.length - 1})
                  </button>
                  {BG_MUSIC_CATEGORIES.map((category) => {
                    const count = BG_MUSIC_PRESETS.filter((p) => p.category === category).length;
                    const active = musicCategoryFilter === category;
                    return (
                      <button
                        key={category}
                        type="button"
                        onClick={() => setMusicCategoryFilter(category)}
                        className={`px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors cursor-pointer ${
                          active
                            ? 'bg-teal-700 text-white border-teal-700'
                            : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        {category} ({count})
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-[300px] overflow-y-auto pr-0.5">
                  {filteredMusicPresets.map((preset) => {
                    const active = musicSettings.presetId === preset.id;
                    const isPlaying = playingMusicId === preset.id;
                    return (
                      <div
                        key={preset.id}
                        onClick={() => {
                          stopAudioPreview();
                          onMusicChange({
                            ...musicSettings,
                            presetId: preset.id,
                          });
                        }}
                        className={`p-2.5 rounded-lg border transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                          active
                            ? 'bg-teal-50/75 border-teal-500 ring-1 ring-teal-500/20'
                            : 'bg-white border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="text-xs font-semibold text-[#0B132B] truncate">
                              {preset.name}
                            </span>
                          </div>
                          <div className="text-[11px] text-teal-700 font-medium truncate">
                            {preset.reelType}
                            {preset.bpm > 0 ? ` · ${preset.bpm} BPM` : ''}
                          </div>
                          <div className="text-[10px] text-slate-600 font-medium truncate mt-0.5">
                            {preset.instruments}
                          </div>
                          <div className="text-[10px] text-slate-500 truncate">
                            {preset.mood}
                          </div>
                        </div>

                        {preset.id !== 'none' && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onMusicChange({
                                ...musicSettings,
                                presetId: preset.id,
                              });
                              handlePreviewMusic(preset.id);
                            }}
                            className={`p-1.5 rounded-md border shrink-0 cursor-pointer transition-colors ${
                              isPlaying
                                ? 'bg-teal-600 text-white border-teal-600'
                                : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-teal-600 hover:text-teal-700'
                            }`}
                            title={`Preview ${preset.name}`}
                            aria-label={`Preview ${preset.name}`}
                          >
                            {isPlaying ? (
                              <Square className="w-3.5 h-3.5" />
                            ) : (
                              <Play className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: ASPECT RATIO + VIDEO QUALITY + FPS */}
          {activeTab === 'video' && (
            <div className="space-y-4">
              {/* Aspect Ratio Selector */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Video / Reel Aspect Ratio
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                  {VIDEO_ASPECT_RATIOS.map((ratio) => {
                    const active = videoSettings.aspectRatio === ratio.id;
                    const maxIcon = 24;
                    const boxW =
                      ratio.wRatio >= ratio.hRatio
                        ? maxIcon
                        : Math.max(11, Math.round((maxIcon * ratio.wRatio) / ratio.hRatio));
                    const boxH =
                      ratio.hRatio >= ratio.wRatio
                        ? maxIcon
                        : Math.max(11, Math.round((maxIcon * ratio.hRatio) / ratio.wRatio));
                    return (
                      <button
                        key={ratio.id}
                        type="button"
                        onClick={() =>
                          onVideoChange({
                            ...videoSettings,
                            aspectRatio: ratio.id as VideoAspectRatio,
                          })
                        }
                        className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer flex flex-col gap-1.5 ${
                          active
                            ? 'bg-blue-50/70 border-[#2563EB]'
                            : 'bg-white border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <div className="h-7 flex items-center">
                          <div
                            style={{ width: boxW, height: boxH }}
                            className={`rounded-[3px] border-2 ${
                              active
                                ? 'border-[#2563EB] bg-[#2563EB]/15'
                                : 'border-slate-400 bg-slate-100'
                            }`}
                          />
                        </div>
                        <div>
                          <div className="text-xs font-semibold text-[#0B132B]">{ratio.label}</div>
                          <div className="text-[10px] text-slate-500 leading-tight mt-0.5">
                            {ratio.platformHint}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Quality & FPS Selector */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-8 space-y-1.5">
                  <label className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Export Resolution &amp; Quality
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-1.5">
                    {VIDEO_QUALITY_PRESETS.map((q) => {
                      const active = videoSettings.quality === q.id;
                      return (
                        <button
                          key={q.id}
                          type="button"
                          onClick={() =>
                            onVideoChange({
                              ...videoSettings,
                              quality: q.id as VideoQuality,
                            })
                          }
                          className={`py-2 px-1.5 rounded-lg border text-center transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#2563EB] text-white border-[#2563EB]'
                              : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                          }`}
                        >
                          <div className="text-xs font-bold">{q.shortLabel}</div>
                          <div
                            className={`text-[10px] ${active ? 'text-blue-100' : 'text-slate-400'}`}
                          >
                            {q.badge}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="sm:col-span-4 space-y-1.5">
                  <label className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Frame Rate
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {([30, 60] as const).map((fpsVal) => {
                      const active = videoSettings.fps === fpsVal;
                      return (
                        <button
                          key={fpsVal}
                          type="button"
                          onClick={() => onVideoChange({ ...videoSettings, fps: fpsVal })}
                          className={`py-2 px-2 rounded-lg border text-center transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#0B132B] text-white border-[#0B132B]'
                              : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                          }`}
                        >
                          <div className="text-xs font-bold">{fpsVal} fps</div>
                          <div
                            className={`text-[10px] ${active ? 'text-slate-300' : 'text-slate-400'}`}
                          >
                            {fpsVal === 30 ? 'Standard' : 'Smooth'}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Exact Output Spec Summary */}
              <div className="px-3 py-2 rounded-lg bg-white border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-slate-600 font-medium">
                  Output Video Specification
                </span>
                <span className="font-mono font-semibold text-[#0B132B] tabular-nums">
                  {activeDims.width} × {activeDims.height} px ·{' '}
                  {(activeDims.bitrateBps / 1_000_000).toFixed(1)} Mbps · {videoSettings.fps} fps
                </span>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
