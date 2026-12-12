import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  ArrowLeftRight,
  BarChart3,
  Briefcase,
  Calendar,
  Check,
  ChevronDown,
  Clapperboard,
  Compass,
  Download,
  FolderOpen,
  Globe,
  Layers,
  LayoutDashboard,
  Loader2,
  LogOut,
  Plus,
  Sparkles,
  Trash2,
  User as UserIcon,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  authFetch,
  createGuestAccount,
  createNamedAccount,
  getActiveAccount,
  listLocalAccounts,
  mergeRemoteAccounts,
  removeLocalAccount,
  setActiveWorkspaceId as setClientWorkspaceId,
  signOutAccount,
  switchToAccount,
  type LocalAccount,
} from './lib/firebase.ts';
import type {
  BrandAsset,
  BrandWorkspace,
  ContentPillar,
  ContentProject,
  PostAnalyticsRecord,
  ProjectFormat,
  SocialAccountAudit,
  StrategySuggestion,
  TargetPersona,
  WorkspaceExportBundle,
} from './types/studio.ts';
import { APP_NAME, APP_TAGLINE } from './lib/brandConstants.ts';
import { exportWorkspaceZipPackage } from './lib/mediaExporter.ts';
import {
  SPRING_CARD,
  SPRING_SNAPPY,
  STAGGER_CONTAINER_VARIANTS,
  STAGGER_ITEM_VARIANTS,
  VIEW_TRANSITION_VARIANTS,
  WORKSPACE_CARD_HOVER,
  WORKSPACE_CARD_TAP,
  isStarterUnconfiguredWorkspace,
} from './lib/motionPresets.ts';
import { SocialStudioLogo } from './components/SocialStudioLogo.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { StudioView } from './components/StudioView.tsx';
import { BrandVaultView } from './components/BrandVaultView.tsx';
import { AnalyticsView, CalendarView } from './components/CalendarAnalyticsView.tsx';
import { WorkspaceSettingsView } from './components/WorkspaceSettingsView.tsx';
import { SocialAccountsView } from './components/SocialAccountsView.tsx';
import { WorkflowGuideView } from './components/WorkflowGuideView.tsx';
import { FirstProjectOnboardingModal } from './components/FirstProjectOnboardingModal.tsx';
import { OperationTimerBar, useOperationTimer } from './components/OperationTimerBar.tsx';

type NavTab =
  | 'workflow'
  | 'dashboard'
  | 'studio'
  | 'accounts'
  | 'vault'
  | 'calendar'
  | 'analytics'
  | 'projects';

const ACTIVE_WORKSPACE_STORAGE_KEY = 'social_studio_active_workspace_id';
const ONBOARDING_COMPLETED_PREFIX = 'social_studio_onboarding_done_';

const NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'workflow', label: 'Workflow', shortLabel: 'Guide', icon: Compass },
  { id: 'dashboard', label: 'Dashboard', shortLabel: 'Home', icon: LayoutDashboard },
  { id: 'studio', label: 'Create Studio', shortLabel: 'Studio', icon: Clapperboard },
  { id: 'accounts', label: 'Social Accounts', shortLabel: 'Socials', icon: Globe },
  { id: 'vault', label: 'Brand Vault', shortLabel: 'Vault', icon: FolderOpen },
  { id: 'calendar', label: 'Calendar', shortLabel: 'Calendar', icon: Calendar },
  { id: 'analytics', label: 'Analytics', shortLabel: 'Stats', icon: BarChart3 },
  { id: 'projects', label: 'Projects & Brand', shortLabel: 'Brand', icon: Briefcase },
];

function getUserInitials(user: LocalAccount | null): string {
  const source = user?.displayName?.trim() || user?.email?.trim() || '';
  if (!source) return '';
  const parts = source.split(/[\s@._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export default function App() {
  const [user, setUser] = useState<LocalAccount | null>(null);
  const [accounts, setAccounts] = useState<LocalAccount[]>([]);
  const [authReady, setAuthReady] = useState(false);
  const [newAccountName, setNewAccountName] = useState('');
  const [newAccountEmail, setNewAccountEmail] = useState('');
  const [menuNewAccountName, setMenuNewAccountName] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<NavTab>('workflow');
  const [workspaces, setWorkspaces] = useState<BrandWorkspace[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string | null>(null);
  const [workspaceMenuOpen, setWorkspaceMenuOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [avatarImgFailed, setAvatarImgFailed] = useState(false);
  const [openCreateWorkspace, setOpenCreateWorkspace] = useState(false);
  const [showOnboardingModal, setShowOnboardingModal] = useState(false);
  const [exportingWorkspaceZip, setExportingWorkspaceZip] = useState(false);
  const globalExportTimer = useOperationTimer();
  const workspaceMenuRef = useRef<HTMLDivElement | null>(null);
  const desktopAccountMenuRef = useRef<HTMLDivElement | null>(null);
  const mobileAccountMenuRef = useRef<HTMLDivElement | null>(null);

  const [vaultAssets, setVaultAssets] = useState<BrandAsset[]>([]);
  const [projects, setProjects] = useState<ContentProject[]>([]);
  const [analytics, setAnalytics] = useState<PostAnalyticsRecord[]>([]);
  const [socialAccounts, setSocialAccounts] = useState<SocialAccountAudit[]>([]);
  const [suggestions, setSuggestions] = useState<StrategySuggestion[]>([]);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);
  const [dataLoading, setDataLoading] = useState(false);
  const [bootstrapError, setBootstrapError] = useState<string | null>(null);
  const [bootstrapRetryTick, setBootstrapRetryTick] = useState(0);

  const [activeProject, setActiveProject] = useState<ContentProject | null>(null);
  const [draftPrompt, setDraftPrompt] = useState('');
  const [draftFormat, setDraftFormat] = useState<ProjectFormat>('reel');
  const [draftPillar, setDraftPillar] = useState<ContentPillar | undefined>(undefined);
  const [draftPersona, setDraftPersona] = useState<TargetPersona | undefined>(undefined);
  const [draftVaultTags, setDraftVaultTags] = useState<string[]>([]);
  const [draftTargetSocialAccountId, setDraftTargetSocialAccountId] = useState<string | undefined>(
    undefined,
  );

  const [toast, setToast] = useState<{ message: string; tone: 'info' | 'error' } | null>(null);

  const activeWorkspace = useMemo(
    () => workspaces.find((w) => w.id === activeWorkspaceId) ?? workspaces[0] ?? null,
    [workspaces, activeWorkspaceId],
  );

  const notify = useCallback((message: string, tone: 'info' | 'error' = 'info') => {
    setToast({ message, tone });
    setTimeout(() => {
      setToast((curr) => (curr?.message === message ? null : curr));
    }, 4200);
  }, []);

  const apiFetchJson = useCallback(async <T,>(url: string, init?: RequestInit): Promise<T> => {
    const res = await authFetch(url, init);
    const text = await res.text();
    let data: Record<string, unknown> = {};
    if (text) {
      try {
        data = JSON.parse(text) as Record<string, unknown>;
      } catch {
        if (!res.ok) {
          throw new Error(`Request failed (${res.status}). Please try again.`);
        }
        throw new Error('Unexpected response from server. Please try again.');
      }
    }
    if (!res.ok) {
      throw new Error(
        (typeof data.error === 'string' && data.error) || `Request failed (${res.status}).`,
      );
    }
    return data as T;
  }, []);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      const target = event.target as Node;
      if (workspaceMenuRef.current && !workspaceMenuRef.current.contains(target)) {
        setWorkspaceMenuOpen(false);
      }
      const inDesktopAccount =
        desktopAccountMenuRef.current && desktopAccountMenuRef.current.contains(target);
      const inMobileAccount =
        mobileAccountMenuRef.current && mobileAccountMenuRef.current.contains(target);
      if (!inDesktopAccount && !inMobileAccount) {
        setAccountMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setWorkspaceMenuOpen(false);
        setAccountMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  useEffect(() => {
    setAvatarImgFailed(false);
  }, [user?.uid, user?.photoURL]);

  useEffect(() => {
    const localList = listLocalAccounts();
    const active = getActiveAccount();
    setAccounts(localList);
    setUser(active);
    setAuthReady(true);

    fetch('/api/accounts')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { accounts?: LocalAccount[] } | null) => {
        if (data?.accounts && Array.isArray(data.accounts) && data.accounts.length > 0) {
          setAccounts(mergeRemoteAccounts(data.accounts));
        }
      })
      .catch(() => {
        // ignore if DB is not connected yet
      });
  }, []);

  const loadWorkspaceData = useCallback(
    async (explicitWorkspaceId?: string) => {
      const targetId = explicitWorkspaceId ?? activeWorkspaceId;
      if (!targetId) return;
      setClientWorkspaceId(targetId);
      setDataLoading(true);
      try {
        const [vaultRes, projRes, analyticsRes, socialRes] = await Promise.all([
          authFetch('/api/vault'),
          authFetch('/api/projects'),
          authFetch('/api/analytics'),
          authFetch('/api/social-accounts'),
        ]);

        const [vaultData, projData, analyticsData, socialData] = await Promise.all([
          vaultRes.json(),
          projRes.json(),
          analyticsRes.json(),
          socialRes.json(),
        ]);

        if (vaultRes.ok) setVaultAssets(vaultData.assets || []);
        if (projRes.ok) {
          const list = (projData.projects || []) as ContentProject[];
          setProjects(list);
          setActiveProject((curr) => {
            if (curr && list.some((p) => p.id === curr.id)) {
              return list.find((p) => p.id === curr.id) ?? null;
            }
            return list[0] ?? null;
          });
        }
        if (analyticsRes.ok) setAnalytics(analyticsData.analytics || []);
        if (socialRes.ok) setSocialAccounts(socialData.accounts || []);
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Failed to load project workspace.', 'error');
      } finally {
        setDataLoading(false);
      }
    },
    [activeWorkspaceId, notify],
  );

  const loadSuggestions = useCallback(
    async (explicitWorkspaceId?: string) => {
      const targetId = explicitWorkspaceId ?? activeWorkspaceId;
      if (!targetId) return;
      setClientWorkspaceId(targetId);
      setLoadingSuggestions(true);
      try {
        const res = await authFetch('/api/strategy/suggest-next');
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Could not load AI strategist ideas.');
        setSuggestions(data.suggestions || []);
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Strategy refresh failed.', 'error');
      } finally {
        setLoadingSuggestions(false);
      }
    },
    [activeWorkspaceId, notify],
  );

  // Bootstrap user & brand workspaces on sign-in or account switch
  useEffect(() => {
    if (!user) return;
    let cancelled = false;

    const bootstrap = async () => {
      // Clear any previous account's in-memory state when switching users
      setClientWorkspaceId(null);
      setWorkspaces([]);
      setActiveWorkspaceId(null);
      setVaultAssets([]);
      setProjects([]);
      setAnalytics([]);
      setSocialAccounts([]);
      setSuggestions([]);
      setActiveProject(null);
      setBootstrapError(null);
      setDataLoading(true);
      try {
        const res = await authFetch('/api/me');
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Could not load your account.');
        if (cancelled) return;

        const wsList = (data.workspaces || []) as BrandWorkspace[];
        setWorkspaces(wsList);

        const savedId =
          typeof window !== 'undefined'
            ? window.localStorage.getItem(ACTIVE_WORKSPACE_STORAGE_KEY)
            : null;
        const chosen = wsList.find((w) => w.id === savedId) ?? wsList[0] ?? null;

        if (chosen) {
          setClientWorkspaceId(chosen.id);
          setActiveWorkspaceId(chosen.id);
          if (typeof window !== 'undefined') {
            window.localStorage.setItem(ACTIVE_WORKSPACE_STORAGE_KEY, chosen.id);
          }

          // Pop up first-project creation right after sign-in/sign-up if not yet completed
          const onboardingKey = `${ONBOARDING_COMPLETED_PREFIX}${user.uid}`;
          const alreadyCompleted =
            typeof window !== 'undefined' && window.localStorage.getItem(onboardingKey) === '1';
          const needsFirstProjectPopup =
            !alreadyCompleted ||
            (wsList.length === 1 && isStarterUnconfiguredWorkspace(chosen) && !alreadyCompleted);

          if (needsFirstProjectPopup) {
            setActiveTab('workflow');
            setShowOnboardingModal(true);
          }

          await loadWorkspaceData(chosen.id);
          if (!cancelled) {
            loadSuggestions(chosen.id);
          }
        }
      } catch (err) {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : 'Failed to initialize Social Studio.';
          setBootstrapError(msg);
          notify(msg, 'error');
        }
      } finally {
        if (!cancelled) setDataLoading(false);
      }
    };

    bootstrap();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.uid, bootstrapRetryTick]);

  const handleSelectWorkspace = useCallback(
    async (workspaceId: string) => {
      setWorkspaceMenuOpen(false);
      if (workspaceId === activeWorkspaceId) return;

      setClientWorkspaceId(workspaceId);
      setActiveWorkspaceId(workspaceId);
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(ACTIVE_WORKSPACE_STORAGE_KEY, workspaceId);
      }

      // Reset transient per-workspace studio state so projects never bleed into one another
      setActiveProject(null);
      setDraftPrompt('');
      setDraftPillar(undefined);
      setDraftPersona(undefined);
      setDraftVaultTags([]);
      setDraftTargetSocialAccountId(undefined);
      setVaultAssets([]);
      setProjects([]);
      setAnalytics([]);
      setSocialAccounts([]);
      setSuggestions([]);

      const targetName = workspaces.find((w) => w.id === workspaceId)?.name;
      if (targetName) {
        notify(`Switched active project to ${targetName}.`);
      }

      await loadWorkspaceData(workspaceId);
      loadSuggestions(workspaceId);
    },
    [activeWorkspaceId, workspaces, loadWorkspaceData, loadSuggestions, notify],
  );

  const handleWorkspacesChange = useCallback(
    async (updatedList: BrandWorkspace[], nextActiveId?: string) => {
      setWorkspaces(updatedList);
      const targetId =
        nextActiveId ??
        (activeWorkspaceId && updatedList.some((w) => w.id === activeWorkspaceId)
          ? activeWorkspaceId
          : updatedList[0]?.id ?? null);

      if (!targetId) return;

      const switched = targetId !== activeWorkspaceId;
      setClientWorkspaceId(targetId);
      setActiveWorkspaceId(targetId);
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(ACTIVE_WORKSPACE_STORAGE_KEY, targetId);
      }

      if (switched) {
        setActiveProject(null);
        setDraftPrompt('');
        setDraftPillar(undefined);
        setDraftPersona(undefined);
        setDraftVaultTags([]);
        setDraftTargetSocialAccountId(undefined);
        setVaultAssets([]);
        setProjects([]);
        setAnalytics([]);
        setSocialAccounts([]);
        setSuggestions([]);
      }

      await loadWorkspaceData(targetId);
      loadSuggestions(targetId);
    },
    [activeWorkspaceId, loadWorkspaceData, loadSuggestions],
  );

  const handleQuickExportActiveWorkspace = useCallback(async () => {
    if (!activeWorkspace || exportingWorkspaceZip) return;
    setWorkspaceMenuOpen(false);
    setExportingWorkspaceZip(true);
    globalExportTimer.start(
      'export_workspace_zip',
      `Exporting "${activeWorkspace.name}" Workspace ZIP`,
      { stage: 'Fetching workspace config, assets & templates...', progressRatio: 0.08 },
    );
    try {
      const bundle = await apiFetchJson<WorkspaceExportBundle>(
        `/api/workspaces/${activeWorkspace.id}/export`,
      );
      globalExportTimer.update({ progressRatio: 0.22, stage: 'Packaging ZIP archive...' });
      const result = await exportWorkspaceZipPackage(bundle, (stage, ratio) => {
        globalExportTimer.update({
          stage,
          progressRatio: typeof ratio === 'number' ? 0.22 + ratio * 0.78 : undefined,
        });
      });
      globalExportTimer.finish(`Downloaded ${result.filename}`);
      notify(
        `Exported "${activeWorkspace.name}" ZIP (${result.assetCount} assets, ${result.templateCount} templates).`,
      );
    } catch (err) {
      globalExportTimer.clear();
      notify(
        err instanceof Error ? err.message : 'Failed to export workspace ZIP.',
        'error',
      );
    } finally {
      setExportingWorkspaceZip(false);
    }
  }, [activeWorkspace, exportingWorkspaceZip, apiFetchJson, notify, globalExportTimer]);

  const resetSessionData = useCallback(() => {
    setClientWorkspaceId(null);
    setWorkspaces([]);
    setActiveWorkspaceId(null);
    setVaultAssets([]);
    setProjects([]);
    setAnalytics([]);
    setSocialAccounts([]);
    setSuggestions([]);
    setActiveProject(null);
    setShowOnboardingModal(false);
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(ACTIVE_WORKSPACE_STORAGE_KEY);
    }
  }, []);

  const activateAccount = useCallback(
    (account: LocalAccount, toastMsg?: string) => {
      resetSessionData();
      setAccounts(listLocalAccounts());
      setUser(account);
      setAccountMenuOpen(false);
      setAuthError(null);
      if (toastMsg) {
        notify(toastMsg);
      }
    },
    [resetSessionData, notify],
  );

  const handleContinueAsGuest = () => {
    const guest = createGuestAccount();
    activateAccount(guest, `Entered as ${guest.displayName} (isolated workspace).`);
  };

  const handleCreateAccount = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newAccountName.trim();
    if (!trimmed) {
      setAuthError('Please enter an account name.');
      return;
    }
    const created = createNamedAccount(trimmed, newAccountEmail);
    setNewAccountName('');
    setNewAccountEmail('');
    activateAccount(created, `Created & switched to "${created.displayName}".`);
  };

  const handleSelectExistingAccount = (uid: string) => {
    const target = switchToAccount(uid);
    if (!target) return;
    activateAccount(target, `Switched to "${target.displayName}".`);
  };

  const handleDeleteLocalAccount = (uid: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const next = removeLocalAccount(uid);
    setAccounts(next);
    if (user?.uid === uid) {
      resetSessionData();
      setUser(null);
    }
  };

  const handleCreateAccountFromMenu = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = menuNewAccountName.trim();
    if (!trimmed) return;
    const created = createNamedAccount(trimmed);
    setMenuNewAccountName('');
    activateAccount(created, `Created & switched to "${created.displayName}".`);
  };

  const handleLogOut = async () => {
    setAccountMenuOpen(false);
    resetSessionData();
    signOutAccount();
    setUser(null);
  };

  const markOnboardingSeen = useCallback(() => {
    if (user?.uid && typeof window !== 'undefined') {
      window.localStorage.setItem(`${ONBOARDING_COMPLETED_PREFIX}${user.uid}`, '1');
    }
  }, [user?.uid]);

  const handleOnboardingCompleteToWorkflow = useCallback(
    async (updatedWorkspaces: BrandWorkspace[], nextActiveId: string) => {
      markOnboardingSeen();
      setShowOnboardingModal(false);
      await handleWorkspacesChange(updatedWorkspaces, nextActiveId);
      setActiveTab('workflow');
      const savedName = updatedWorkspaces.find((w) => w.id === nextActiveId)?.name;
      notify(
        savedName
          ? `Project "${savedName}" is ready! Follow the workflow below or jump straight into Studio.`
          : 'Project saved! Follow the workflow below or jump straight into Studio.',
      );
    },
    [markOnboardingSeen, handleWorkspacesChange, notify],
  );

  const handleOnboardingSkipToStudio = useCallback(() => {
    markOnboardingSeen();
    setShowOnboardingModal(false);
    setActiveProject(null);
    setActiveTab('studio');
    notify('Skipped setup — you can create content right away and add brand details anytime.');
  }, [markOnboardingSeen, notify]);

  const handleOnboardingDismissToWorkflow = useCallback(() => {
    markOnboardingSeen();
    setShowOnboardingModal(false);
    setActiveTab('workflow');
  }, [markOnboardingSeen]);

  const handleLaunchSuggestion = (s: StrategySuggestion) => {
    setDraftPrompt(s.prompt);
    setDraftFormat(s.format);
    setDraftPillar(s.contentPillar);
    setDraftPersona(s.targetPersona);
    setDraftVaultTags(s.recommendedAssetTags || []);
    setActiveTab('studio');
    notify('Brief loaded into Studio with matched Brand Vault assets.');
  };

  const handleOpenProject = (proj: ContentProject) => {
    setActiveProject(proj);
    setDraftPrompt(proj.userPrompt);
    setDraftFormat(proj.format);
    setDraftPillar(proj.contentPillar);
    setDraftPersona(proj.targetPersona);
    setActiveTab('studio');
  };

  const handleProjectSaved = (saved: ContentProject) => {
    setActiveProject(saved);
    setProjects((prev) => {
      const exists = prev.some((p) => p.id === saved.id);
      if (exists) return prev.map((p) => (p.id === saved.id ? saved : p));
      return [saved, ...prev];
    });
  };

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white text-sm text-slate-500">
        Loading {APP_NAME}...
      </div>
    );
  }

  if (!user) {
    return (
      <MotionConfig reducedMotion="user">
        <div className="min-h-screen bg-white flex flex-col">
          <header className="min-h-16 px-4 sm:px-8 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <SocialStudioLogo size="md" />
            <div className="text-xs text-slate-500 hidden sm:block">
              {APP_TAGLINE}
            </div>
          </header>

          <main className="flex-1 flex items-center justify-center px-4 sm:px-6 py-8 sm:py-12">
            <div className="max-w-5xl w-full grid grid-cols-1 md:grid-cols-12 gap-8 lg:gap-10 items-center">
              <motion.div
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={SPRING_CARD}
                className="md:col-span-7 space-y-5 sm:space-y-6"
              >
                <div className="text-xs font-semibold text-[#2563EB]">
                  Multi-Brand AI Content Director &amp; Production Studio
                </div>
                <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-[#0B132B] leading-[1.08]">
                  Run every brand&apos;s social studio from one workspace.
                </h1>
                <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
                  Create separate projects with their own target personas, content pillars, brand colors, logos, voice guidelines, and asset vaults. Turn any brief into 9:16 Reels, 4:5 Carousels, cross-platform copy, pre-publish performance scores, and auto-scheduled posts.
                </p>

                <div className="pt-1 space-y-5">
                  <div className="flex flex-wrap items-center gap-3">
                    <motion.button
                      type="button"
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.97 }}
                      transition={SPRING_SNAPPY}
                      onClick={handleContinueAsGuest}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg transition-colors cursor-pointer"
                    >
                      <UserIcon className="w-4 h-4" />
                      Continue as Guest
                    </motion.button>
                  </div>

                  <form
                    onSubmit={handleCreateAccount}
                    className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3"
                  >
                    <div className="text-xs font-semibold text-[#0B132B] flex items-center gap-1.5">
                      <UserPlus className="w-3.5 h-3.5 text-[#2563EB]" />
                      Create a Separate Account (Segregated Data)
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        value={newAccountName}
                        onChange={(e) => setNewAccountName(e.target.value)}
                        placeholder="Account name (e.g. Client A, Personal)"
                        className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#2563EB]"
                      />
                      <input
                        type="text"
                        value={newAccountEmail}
                        onChange={(e) => setNewAccountEmail(e.target.value)}
                        placeholder="Optional label / email"
                        className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#2563EB]"
                      />
                    </div>
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0B132B] hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Create Account &amp; Enter
                    </button>
                  </form>

                  {accounts.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-xs font-semibold text-slate-600">
                        Existing Accounts ({accounts.length})
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {accounts.map((acc) => (
                          <div
                            key={acc.uid}
                            role="button"
                            tabIndex={0}
                            onClick={() => handleSelectExistingAccount(acc.uid)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                handleSelectExistingAccount(acc.uid);
                              }
                            }}
                            className="p-2.5 rounded-xl border border-slate-200 bg-white hover:border-[#2563EB]/50 hover:bg-blue-50/30 flex items-center justify-between gap-2 transition-colors cursor-pointer"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span className="w-7 h-7 rounded-full bg-[#0B132B] text-white text-[10px] font-semibold flex items-center justify-center shrink-0">
                                {getUserInitials(acc) || <UserIcon className="w-3.5 h-3.5" />}
                              </span>
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-[#0B132B] truncate flex items-center gap-1.5">
                                  <span className="truncate">{acc.displayName}</span>
                                  {acc.isGuest && (
                                    <span className="px-1.5 py-0.5 text-[9px] font-medium rounded bg-slate-100 text-slate-600 shrink-0">
                                      Guest
                                    </span>
                                  )}
                                </div>
                                <div className="text-[10px] text-slate-500 truncate">{acc.email}</div>
                              </div>
                            </div>
                            <button
                              type="button"
                              title="Remove account from this browser"
                              onClick={(e) => handleDeleteLocalAccount(acc.uid, e)}
                              className="p-1 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {authError && <p className="text-xs text-red-600">{authError}</p>}
                </div>
              </motion.div>

              <motion.div
                variants={STAGGER_CONTAINER_VARIANTS}
                initial="hidden"
                animate="visible"
                className="md:col-span-5 p-5 sm:p-6 rounded-2xl border border-slate-200 bg-slate-50/80 space-y-4"
              >
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200">
                  <SocialStudioLogo size="sm" />
                  <span className="text-[11px] font-mono text-slate-500">Isolated Workspaces</span>
                </div>

                <div className="space-y-3">
                  {[
                    {
                      icon: Briefcase,
                      title: 'Separate Brand Projects',
                      desc: 'Every project keeps its own assets, personas, content pillars, voice rules, calendar, and analytics.',
                    },
                    {
                      icon: Layers,
                      title: 'Reels, Carousels & Omnichannel Packs',
                      desc: 'Upload images, links, TXT, Markdown, or any file to drive live Remotion Reels, 1080px slides, and voiceovers.',
                    },
                    {
                      icon: Users,
                      title: 'Persona Peak Auto-Scheduler & Predictor',
                      desc: "Score posts before publishing and auto-schedule into your custom personas' highest-engagement hours.",
                    },
                  ].map((feat) => {
                    const Icon = feat.icon;
                    return (
                      <motion.div
                        key={feat.title}
                        variants={STAGGER_ITEM_VARIANTS}
                        whileHover={WORKSPACE_CARD_HOVER}
                        whileTap={WORKSPACE_CARD_TAP}
                        className="p-3.5 rounded-xl bg-white border border-slate-200 hover:border-[#2563EB]/35 flex items-start gap-3 transition-colors"
                      >
                        <div className="w-8 h-8 rounded-lg bg-[#2563EB]/10 text-[#2563EB] flex items-center justify-center shrink-0">
                          <Icon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#0B132B]">{feat.title}</div>
                          <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                            {feat.desc}
                          </p>
                        </div>
                      </motion.div>
                    );
                  })}
                </div>
              </motion.div>
            </div>
          </main>
        </div>
      </MotionConfig>
    );
  }

  const userInitials = getUserInitials(user);

  const renderAccountAvatar = (size: 'sm' | 'md' = 'md') => {
    const dim = size === 'sm' ? 'w-7 h-7 text-[10px]' : 'w-8 h-8 text-xs';
    if (user?.photoURL && !avatarImgFailed) {
      return (
        <img
          src={user.photoURL}
          alt={user.displayName || user.email || 'Account'}
          referrerPolicy="no-referrer"
          onError={() => setAvatarImgFailed(true)}
          className={`${dim} rounded-full object-cover border border-slate-200 shrink-0`}
        />
      );
    }
    return (
      <span
        className={`${dim} rounded-full bg-[#0B132B] text-white font-semibold flex items-center justify-center shrink-0`}
      >
        {userInitials || <UserIcon className="w-3.5 h-3.5" />}
      </span>
    );
  };

  const renderAccountMenuContent = () => (
    <>
      <div className="px-3 py-2.5 border-b border-slate-100 flex items-center gap-2.5">
        {renderAccountAvatar('md')}
        <div className="min-w-0">
          <div className="text-xs font-semibold text-[#0B132B] truncate flex items-center gap-1.5">
            <span className="truncate">{user?.displayName || 'Workspace Account'}</span>
            {user?.isGuest && (
              <span className="px-1.5 py-0.5 text-[9px] font-medium rounded bg-slate-100 text-slate-600 shrink-0">
                Guest
              </span>
            )}
          </div>
          {user?.email && (
            <div className="text-[11px] text-slate-500 truncate">{user.email}</div>
          )}
        </div>
      </div>

      {accounts.length > 1 && (
        <div className="p-1.5 border-b border-slate-100 max-h-44 overflow-y-auto space-y-0.5">
          <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Switch Account
          </div>
          {accounts.map((acc) => {
            const isCurrent = acc.uid === user?.uid;
            return (
              <button
                key={acc.uid}
                type="button"
                role="menuitem"
                onClick={() => {
                  if (!isCurrent) handleSelectExistingAccount(acc.uid);
                }}
                className={`w-full px-2 py-1.5 rounded-lg text-left text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                  isCurrent
                    ? 'bg-blue-50 text-[#2563EB] font-semibold'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                <span className="truncate flex items-center gap-1.5 min-w-0">
                  <span className="truncate">{acc.displayName}</span>
                  {acc.isGuest && (
                    <span className="px-1 py-0.5 text-[9px] rounded bg-slate-100 text-slate-500 shrink-0">
                      Guest
                    </span>
                  )}
                </span>
                {isCurrent && <Check className="w-3.5 h-3.5 shrink-0" />}
              </button>
            );
          })}
        </div>
      )}

      <form onSubmit={handleCreateAccountFromMenu} className="p-2 border-b border-slate-100 flex gap-1.5">
        <input
          type="text"
          value={menuNewAccountName}
          onChange={(e) => setMenuNewAccountName(e.target.value)}
          placeholder="New account name..."
          className="flex-1 min-w-0 px-2 py-1 text-xs border border-slate-200 rounded-md focus:outline-none focus:border-[#2563EB]"
        />
        <button
          type="submit"
          title="Create & switch to new account"
          className="px-2 py-1 text-xs font-semibold text-white bg-[#0B132B] hover:bg-slate-800 rounded-md cursor-pointer shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
      </form>

      <div className="p-1.5 flex flex-col gap-0.5">
        <button
          type="button"
          role="menuitem"
          onClick={handleContinueAsGuest}
          className="w-full px-2.5 py-2 rounded-lg text-left text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-[#0B132B] flex items-center gap-2 transition-colors cursor-pointer"
        >
          <UserPlus className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />
          <span>New guest account</span>
        </button>

        <button
          type="button"
          role="menuitem"
          onClick={handleLogOut}
          className="w-full px-2.5 py-2 rounded-lg text-left text-xs font-medium text-slate-600 hover:bg-slate-50 flex items-center gap-2 transition-colors cursor-pointer"
        >
          <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />
          <span>All accounts / Exit</span>
        </button>
      </div>
    </>
  );

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen min-h-[100dvh] flex flex-col bg-white text-[#0B132B]">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:px-3 focus:py-2 focus:rounded-lg focus:bg-[#0B132B] focus:text-white focus:text-xs focus:font-semibold"
        >
          Skip to main content
        </a>
        {/* Unified Full-Width Top Bar (seamlessly merges with the left sidebar corner) */}
        <header className="h-14 px-3 sm:px-5 border-b border-slate-200 bg-white/95 backdrop-blur-xs sticky top-0 z-30 flex items-center justify-between gap-2 sm:gap-4 w-full">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <motion.button
              type="button"
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.97 }}
              transition={SPRING_SNAPPY}
              onClick={() => setActiveTab('dashboard')}
              className="cursor-pointer rounded-lg focus:outline-none shrink-0 flex items-center"
              title={`${APP_NAME} Home`}
            >
              <SocialStudioLogo iconOnly size="sm" className="sm:hidden" />
              <SocialStudioLogo size="sm" className="hidden sm:inline-flex" />
            </motion.button>

            <span className="text-slate-300 select-none shrink-0">/</span>

            {/* Active Project / Workspace Switcher */}
            {activeWorkspace && (
              <div className="relative min-w-0" ref={workspaceMenuRef}>
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.01 }}
                  whileTap={{ scale: 0.98 }}
                  transition={SPRING_SNAPPY}
                  onClick={() => setWorkspaceMenuOpen((prev) => !prev)}
                  aria-label={`Switch active brand project (${activeWorkspace.name})`}
                  aria-expanded={workspaceMenuOpen}
                  aria-haspopup="menu"
                  className="inline-flex items-center gap-1.5 sm:gap-2 px-2 sm:px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-[#0B132B] transition-colors cursor-pointer max-w-[148px] sm:max-w-[220px]"
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: activeWorkspace.primaryColor || '#2563EB' }}
                  />
                  <span className="truncate">{activeWorkspace.name}</span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-slate-500 shrink-0 transition-transform duration-150 ${
                      workspaceMenuOpen ? 'rotate-180' : ''
                    }`}
                  />
                </motion.button>

                <AnimatePresence>
                  {workspaceMenuOpen && (
                    <motion.div
                      role="menu"
                      initial={{ opacity: 0, y: -6, scale: 0.97 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -6, scale: 0.97 }}
                      transition={SPRING_SNAPPY}
                      className="absolute left-0 mt-1.5 w-64 sm:w-72 max-w-[calc(100vw-1.5rem)] rounded-xl border border-slate-200 bg-white shadow-lg py-1.5 z-40 origin-top-left"
                    >
                      <div className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        Your Brand Projects ({workspaces.length})
                      </div>
                      <div className="max-h-60 overflow-y-auto">
                        {workspaces.map((ws) => {
                          const selected = ws.id === activeWorkspace.id;
                          return (
                            <button
                              key={ws.id}
                              type="button"
                              onClick={() => handleSelectWorkspace(ws.id)}
                              className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer ${
                                selected
                                  ? 'bg-blue-50/70 text-[#0B132B] font-semibold'
                                  : 'text-slate-700 hover:bg-slate-50'
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className="w-2.5 h-2.5 rounded-full shrink-0"
                                  style={{ backgroundColor: ws.primaryColor || '#2563EB' }}
                                />
                                <div className="min-w-0">
                                  <div className="truncate">{ws.name}</div>
                                  {ws.industry && (
                                    <div className="text-[10px] text-slate-400 truncate">
                                      {ws.industry}
                                    </div>
                                  )}
                                </div>
                              </div>
                              {selected && <Check className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />}
                            </button>
                          );
                        })}
                      </div>
                      <div className="border-t border-slate-100 mt-1 pt-1 px-2 flex flex-col gap-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            setWorkspaceMenuOpen(false);
                            setShowOnboardingModal(true);
                          }}
                          className="w-full px-2 py-1.5 rounded-md text-left text-xs font-semibold text-[#2563EB] hover:bg-blue-50 flex items-center gap-1.5 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Quick Setup / New Project
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setWorkspaceMenuOpen(false);
                            setActiveTab('workflow');
                          }}
                          className="w-full px-2 py-1.5 rounded-md text-left text-xs text-slate-600 hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer"
                        >
                          <Compass className="w-3.5 h-3.5 text-[#2563EB]" />
                          Guided Workflow Checklist
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setWorkspaceMenuOpen(false);
                            setOpenCreateWorkspace(false);
                            setActiveTab('projects');
                          }}
                          className="w-full px-2 py-1.5 rounded-md text-left text-xs text-slate-600 hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          Edit Brand Context &amp; Personas
                        </button>
                        <button
                          type="button"
                          disabled={exportingWorkspaceZip}
                          onClick={handleQuickExportActiveWorkspace}
                          className="w-full px-2 py-1.5 rounded-md text-left text-xs text-slate-700 hover:bg-slate-50 disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
                        >
                          {exportingWorkspaceZip ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#2563EB]" />
                          ) : (
                            <Download className="w-3.5 h-3.5 text-[#2563EB]" />
                          )}
                          {exportingWorkspaceZip
                            ? 'Exporting Workspace ZIP...'
                            : 'Export Active Workspace (ZIP)'}
                        </button>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <motion.button
              type="button"
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.96 }}
              transition={SPRING_SNAPPY}
              onClick={() => {
                setActiveProject(null);
                setDraftPrompt('');
                setActiveTab('studio');
              }}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">New Production</span>
              <span className="sm:hidden">New</span>
            </motion.button>

            {/* Mobile Account Button & Popover (<md; Left Rail handles Account on md+) */}
            <div className="relative md:hidden" ref={mobileAccountMenuRef}>
              <motion.button
                type="button"
                whileTap={{ scale: 0.94 }}
                transition={SPRING_SNAPPY}
                onClick={() => setAccountMenuOpen((prev) => !prev)}
                title={user.email || 'Account options'}
                aria-label="Account options"
                aria-expanded={accountMenuOpen}
                aria-haspopup="menu"
                className={`p-0.5 rounded-full border transition-colors cursor-pointer shrink-0 flex items-center justify-center ${
                  accountMenuOpen
                    ? 'border-[#2563EB] ring-2 ring-[#2563EB]/20'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                {renderAccountAvatar('sm')}
              </motion.button>

              <AnimatePresence>
                {accountMenuOpen && (
                  <motion.div
                    role="menu"
                    initial={{ opacity: 0, y: -6, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -6, scale: 0.96 }}
                    transition={SPRING_SNAPPY}
                    className="absolute right-0 top-full mt-2 w-64 max-w-[calc(100vw-1.5rem)] rounded-xl border border-slate-200 bg-white shadow-lg z-50 origin-top-right overflow-hidden"
                  >
                    {renderAccountMenuContent()}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </header>

        {/* Shell Body: Merged Left Sidebar (md+) + Active Viewport */}
        <div className="flex flex-1 min-w-0">
          {/* Left Navigation Rail (md+ only, directly merged under Top Bar with NO duplicate logo) */}
          <aside className="hidden md:flex w-16 shrink-0 border-r border-slate-200 bg-[#F8FAFC] flex-col items-center py-3 justify-between sticky top-14 h-[calc(100dvh-3.5rem)] z-20">
            <nav className="flex flex-col items-center gap-1.5 lg:gap-2 overflow-y-auto no-scrollbar py-0.5" aria-label="Primary navigation">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <motion.button
                    key={item.id}
                    type="button"
                    whileHover={{ scale: 1.06 }}
                    whileTap={{ scale: 0.94 }}
                    transition={SPRING_SNAPPY}
                    onClick={() => setActiveTab(item.id)}
                    title={item.label}
                    aria-label={item.label}
                    aria-current={isActive ? 'page' : undefined}
                    className={`relative w-10 h-10 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                      isActive
                        ? 'text-white'
                        : 'text-slate-500 hover:text-[#0B132B] hover:bg-slate-200/70'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="sidebar-active-pill"
                        transition={SPRING_SNAPPY}
                        className="absolute inset-0 rounded-lg bg-[#2563EB] shadow-xs"
                      />
                    )}
                    <Icon className="relative z-10 w-[18px] h-[18px]" />
                  </motion.button>
                );
              })}
            </nav>

            {/* Account Button with Switch Account & Log Out Popover */}
            <div className="relative" ref={desktopAccountMenuRef}>
              <motion.button
                type="button"
                whileHover={{ scale: 1.06 }}
                whileTap={{ scale: 0.94 }}
                transition={SPRING_SNAPPY}
                onClick={() => setAccountMenuOpen((prev) => !prev)}
                title={user.email ? `Account (${user.email})` : 'Account options'}
                aria-label="Account options"
                aria-expanded={accountMenuOpen}
                aria-haspopup="menu"
                className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                  accountMenuOpen
                    ? 'bg-blue-50 ring-2 ring-[#2563EB]/30'
                    : 'hover:bg-slate-200/70'
                }`}
              >
                {renderAccountAvatar('md')}
              </motion.button>

              <AnimatePresence>
                {accountMenuOpen && (
                  <motion.div
                    role="menu"
                    initial={{ opacity: 0, x: -6, scale: 0.96 }}
                    animate={{ opacity: 1, x: 0, scale: 1 }}
                    exit={{ opacity: 0, x: -6, scale: 0.96 }}
                    transition={SPRING_SNAPPY}
                    className="absolute left-full bottom-0 ml-2.5 w-64 rounded-xl border border-slate-200 bg-white shadow-lg z-50 origin-bottom-left overflow-hidden"
                  >
                    {renderAccountMenuContent()}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </aside>

          {/* Active View Viewport */}
          <main
            id="main-content"
            tabIndex={-1}
            className="flex-1 min-w-0 bg-white pb-[calc(4.75rem+env(safe-area-inset-bottom))] md:pb-0 focus:outline-none"
          >
            <AnimatePresence mode="wait">
              <motion.div
                key={`${activeWorkspace?.id ?? 'loading'}-${activeTab}`}
                variants={VIEW_TRANSITION_VARIANTS}
                initial="initial"
                animate="animate"
                exit="exit"
              >
                {!activeWorkspace ||
                (dataLoading &&
                  projects.length === 0 &&
                  vaultAssets.length === 0 &&
                  activeTab !== 'projects' &&
                  activeTab !== 'workflow') ? (
                  <div className="max-w-[1320px] mx-auto px-4 sm:px-6 py-16 text-sm text-slate-500">
                    {bootstrapError && !dataLoading ? (
                      <div className="max-w-md space-y-3">
                        <div className="text-sm font-semibold text-red-600">
                          Could not load your {APP_NAME} workspace
                        </div>
                        <p className="text-xs text-slate-600">{bootstrapError}</p>
                        <button
                          type="button"
                          onClick={() => setBootstrapRetryTick((t) => t + 1)}
                          className="px-3.5 py-2 rounded-lg text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] cursor-pointer"
                        >
                          Retry
                        </button>
                      </div>
                    ) : (
                      <>Loading your {APP_NAME} workspace...</>
                    )}
                  </div>
                ) : activeTab === 'workflow' ? (
                  <WorkflowGuideView
                    workspace={activeWorkspace}
                    socialAccounts={socialAccounts}
                    vaultAssets={vaultAssets}
                    projects={projects}
                    analytics={analytics}
                    onOpenProjectSetupModal={() => setShowOnboardingModal(true)}
                    onNavigateTab={(tab) => setActiveTab(tab)}
                    onQuickCreateFormat={(fmt) => {
                      setActiveProject(null);
                      setDraftFormat(fmt);
                      setActiveTab('studio');
                    }}
                  />
                ) : activeTab === 'projects' ? (
                  <WorkspaceSettingsView
                    workspaces={workspaces}
                    activeWorkspace={activeWorkspace}
                    apiFetch={apiFetchJson}
                    onSelectWorkspace={handleSelectWorkspace}
                    onWorkspacesChange={handleWorkspacesChange}
                    openCreateInitially={openCreateWorkspace}
                    onConsumeCreateFlag={() => setOpenCreateWorkspace(false)}
                  />
                ) : activeTab === 'dashboard' ? (
                  <DashboardView
                    workspace={activeWorkspace}
                    projects={projects}
                    analytics={analytics}
                    suggestions={suggestions}
                    loadingSuggestions={loadingSuggestions}
                    onRefreshSuggestions={() => loadSuggestions()}
                    onLaunchSuggestion={handleLaunchSuggestion}
                    onOpenProject={handleOpenProject}
                    onOpenWorkspaceSettings={() => setActiveTab('projects')}
                    onLaunchRemixPrompt={(prompt, format, persona) => {
                      setDraftPrompt(prompt);
                      setDraftFormat(format);
                      setDraftPersona(persona);
                      setActiveTab('studio');
                      notify('Remixed brief loaded into Studio.');
                    }}
                  />
                ) : activeTab === 'studio' ? (
                  <StudioView
                    workspace={activeWorkspace}
                    activeProject={activeProject}
                    vaultAssets={vaultAssets}
                    socialAccounts={socialAccounts}
                    suggestions={suggestions}
                    draftPrompt={draftPrompt}
                    draftFormat={draftFormat}
                    draftPillar={draftPillar}
                    draftPersona={draftPersona}
                    draftVaultTags={draftVaultTags}
                    draftTargetSocialAccountId={draftTargetSocialAccountId}
                    onProjectSaved={handleProjectSaved}
                    onSelectSuggestion={handleLaunchSuggestion}
                    onOpenSocialAccounts={() => setActiveTab('accounts')}
                    onNotify={notify}
                  />
                ) : activeTab === 'accounts' ? (
                  <SocialAccountsView
                    workspace={activeWorkspace}
                    accounts={socialAccounts}
                    onRefreshAccounts={() => loadWorkspaceData()}
                    onLaunchFreshBrief={(brief, fmt, accountId) => {
                      setActiveProject(null);
                      setDraftPrompt(brief);
                      setDraftFormat(fmt);
                      setDraftTargetSocialAccountId(accountId);
                      setActiveTab('studio');
                      notify('Fresh brief loaded into Studio with Anti-Duplication Guard active.');
                    }}
                    onNotify={notify}
                  />
                ) : activeTab === 'vault' ? (
                  <BrandVaultView
                    workspace={activeWorkspace}
                    assets={vaultAssets}
                    onRefreshAssets={() => loadWorkspaceData()}
                    onUseAssetInStudio={(tag) => {
                      setDraftVaultTags((prev) => (prev.includes(tag) ? prev : [...prev, tag]));
                      setActiveTab('studio');
                      notify(`Pinned "${tag}" to your Studio brief.`);
                    }}
                    onNotify={notify}
                  />
                ) : activeTab === 'calendar' ? (
                  <CalendarView
                    workspace={activeWorkspace}
                    projects={projects}
                    onRefreshProjects={() => loadWorkspaceData()}
                    onOpenProject={handleOpenProject}
                    onNotify={notify}
                  />
                ) : (
                  <AnalyticsView
                    workspace={activeWorkspace}
                    projects={projects}
                    analytics={analytics}
                    onRefreshAnalytics={() => loadWorkspaceData()}
                    onNotify={notify}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          </main>
        </div>

        {/* Mobile Bottom Navigation Bar (<768px) with safe-area padding & gliding active indicator */}
        <nav
          aria-label="Mobile navigation"
          className="md:hidden fixed bottom-0 inset-x-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur-md flex items-center justify-between overflow-x-auto no-scrollbar gap-0.5 px-1.5 pt-1.5 pb-safe"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <motion.button
                key={item.id}
                type="button"
                whileTap={{ scale: 0.93 }}
                transition={SPRING_SNAPPY}
                onClick={() => setActiveTab(item.id)}
                aria-label={item.label}
                aria-current={isActive ? 'page' : undefined}
                className={`relative flex-1 min-w-[52px] min-h-[44px] shrink-0 flex flex-col items-center justify-center gap-0.5 py-1 px-1 rounded-lg transition-colors cursor-pointer ${
                  isActive ? 'text-[#2563EB] font-semibold' : 'text-slate-500'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="mobile-nav-active"
                    transition={SPRING_SNAPPY}
                    className="absolute inset-0 rounded-lg bg-blue-50/80"
                  />
                )}
                <Icon className="relative z-10 w-[18px] h-[18px]" />
                <span className="relative z-10 text-[10px] leading-tight truncate max-w-full">
                  {item.shortLabel}
                </span>
              </motion.button>
            );
          })}
        </nav>

        {/* First-Project Onboarding Modal (after sign-in / sign-up or on demand) */}
        <FirstProjectOnboardingModal
          open={showOnboardingModal}
          userName={user.displayName || user.email}
          workspaces={workspaces}
          activeWorkspace={activeWorkspace}
          apiFetch={apiFetchJson}
          onCompleteToWorkflow={handleOnboardingCompleteToWorkflow}
          onSkipToStudio={handleOnboardingSkipToStudio}
          onDismissToWorkflow={handleOnboardingDismissToWorkflow}
        />

        {/* Global Live Export / Download Timer Overlay */}
        <AnimatePresence>
          {globalExportTimer.activeOp && (
            <motion.div
              initial={{ opacity: 0, y: 16, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.97 }}
              transition={SPRING_SNAPPY}
              className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] md:bottom-5 left-3 right-3 sm:left-5 sm:right-auto sm:w-[400px] z-50 shadow-lg rounded-xl"
            >
              <OperationTimerBar operation={globalExportTimer.activeOp} tone="teal" />
            </motion.div>
          )}
        </AnimatePresence>

        {/* Subtle Responsive Toast Feedback */}
        <AnimatePresence>
          {toast && (
            <motion.div
              role="status"
              aria-live="polite"
              initial={{ opacity: 0, y: 14, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.97 }}
              transition={SPRING_SNAPPY}
              className={`fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] md:bottom-5 left-3 right-3 sm:left-auto sm:right-5 sm:max-w-md z-50 px-4 py-2.5 rounded-lg text-xs font-medium shadow-md border ${
                toast.tone === 'error'
                  ? 'bg-red-50 border-red-200 text-red-800'
                  : 'bg-[#0B132B] border-[#1E3A8A] text-white'
              }`}
            >
              {toast.message}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}


