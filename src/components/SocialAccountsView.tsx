import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Eye,
  Film,
  Globe,
  Heart,
  Layers,
  Loader2,
  Lock,
  MessageCircle,
  Plus,
  RefreshCw,
  Search,
  Share2,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  BrandWorkspace,
  DuplicacyCheckResult,
  ProjectFormat,
  SocialAccountAudit,
  SocialAccountPost,
  SocialAuditPlatform,
  SocialPostType,
} from '../types/studio.ts';
import {
  POST_TYPE_LABELS,
  SOCIAL_AUDIT_PLATFORMS,
  computeDuplicacyAgainstHistory,
  formatCompactCount,
  parseAndValidateSocialUrl,
} from '../lib/socialAuditUtils.ts';
import { motion } from 'motion/react';
import { HttpsUrlInput } from './HttpsUrlInput.tsx';
import { OperationTimerBar, useOperationTimer } from './OperationTimerBar.tsx';
import { authFetch } from '../lib/firebase.ts';
import {
  SPRING_CARD,
  SPRING_SNAPPY,
  SUBTLE_CARD_HOVER,
} from '../lib/motionPresets.ts';

interface SocialAccountsViewProps {
  workspace: BrandWorkspace;
  accounts: SocialAccountAudit[];
  onRefreshAccounts: () => Promise<void> | void;
  onLaunchFreshBrief: (prompt: string, format: ProjectFormat, targetAccountId?: string) => void;
  onNotify: (message: string, tone?: 'info' | 'error') => void;
}

const POST_TYPE_BADGE_STYLES: Record<SocialPostType, string> = {
  reel: 'bg-pink-50 text-pink-700 border-pink-200',
  video: 'bg-red-50 text-red-700 border-red-200',
  carousel: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  single_post: 'bg-sky-50 text-sky-700 border-sky-200',
  short: 'bg-amber-50 text-amber-800 border-amber-200',
  thread: 'bg-slate-100 text-slate-700 border-slate-200',
  article: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  other: 'bg-slate-50 text-slate-600 border-slate-200',
};

export const SocialAccountsView: React.FC<SocialAccountsViewProps> = ({
  workspace,
  accounts,
  onRefreshAccounts,
  onLaunchFreshBrief,
  onNotify,
}) => {
  const [selectedPlatform, setSelectedPlatform] = useState<SocialAuditPlatform>('Instagram');
  const [profileUrlInput, setProfileUrlInput] = useState('');
  const [extractingAccount, setExtractingAccount] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);

  const [selectedAccountIdByPlatform, setSelectedAccountIdByPlatform] = useState<
    Partial<Record<SocialAuditPlatform, string>>
  >({});

  const [singlePostUrl, setSinglePostUrl] = useState('');
  const [extractingPost, setExtractingPost] = useState(false);
  const [singlePostError, setSinglePostError] = useState<string | null>(null);

  const [resyncingAccountId, setResyncingAccountId] = useState<string | null>(null);
  const [confirmDeleteAccountId, setConfirmDeleteAccountId] = useState<string | null>(null);
  const [deletingAccountId, setDeletingAccountId] = useState<string | null>(null);
  const [deletingPostId, setDeletingPostId] = useState<string | null>(null);

  const [postTypeFilter, setPostTypeFilter] = useState<'all' | SocialPostType>('all');
  const [postSearch, setPostSearch] = useState('');

  // Anti-duplication pre-check sandbox
  const [dedupeTestText, setDedupeTestText] = useState('');
  const [dedupeScopeAccountId, setDedupeScopeAccountId] = useState<string>('all');

  const activePlatformSpec = useMemo(
    () => SOCIAL_AUDIT_PLATFORMS.find((p) => p.id === selectedPlatform) ?? SOCIAL_AUDIT_PLATFORMS[0],
    [selectedPlatform],
  );

  const platformAccounts = useMemo(
    () => accounts.filter((a) => a.platform === selectedPlatform),
    [accounts, selectedPlatform],
  );

  const activeAccount = useMemo(() => {
    if (platformAccounts.length === 0) return null;
    const savedId = selectedAccountIdByPlatform[selectedPlatform];
    return platformAccounts.find((a) => a.id === savedId) ?? platformAccounts[0];
  }, [platformAccounts, selectedAccountIdByPlatform, selectedPlatform]);

  const totals = useMemo(() => {
    const totalPublicPosts = accounts.reduce((sum, a) => sum + a.totalPublicPostsCount, 0);
    const totalAnalyzed = accounts.reduce((sum, a) => sum + a.posts.length, 0);
    const platformCount = new Set(accounts.map((a) => a.platform)).size;
    return { totalPublicPosts, totalAnalyzed, platformCount };
  }, [accounts]);

  const filteredPosts = useMemo(() => {
    if (!activeAccount) return [];
    const q = postSearch.trim().toLowerCase();
    return activeAccount.posts.filter((p) => {
      if (postTypeFilter !== 'all' && p.postType !== postTypeFilter) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.contentContext.toLowerCase().includes(q) ||
        p.topics.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [activeAccount, postTypeFilter, postSearch]);

  const liveDedupeReport: DuplicacyCheckResult | null = useMemo(() => {
    if (!dedupeTestText.trim()) return null;
    return computeDuplicacyAgainstHistory(dedupeTestText, accounts, {
      accountId: dedupeScopeAccountId !== 'all' ? dedupeScopeAccountId : undefined,
    });
  }, [dedupeTestText, accounts, dedupeScopeAccountId]);

  const accountExtractTimer = useOperationTimer();
  const postExtractTimer = useOperationTimer();

  const handleExtractAccount = async () => {
    setExtractError(null);
    const trimmed = profileUrlInput.trim();
    if (!trimmed) {
      setExtractError(`Enter a public https:// ${activePlatformSpec.label} account or page URL.`);
      return;
    }

    try {
      const parsed = parseAndValidateSocialUrl(trimmed, selectedPlatform);
      if (parsed.isPostUrl) {
        setExtractError(
          `That looks like a single ${activePlatformSpec.label} post link. Paste the public account/page profile URL first, then add individual post links below.`,
        );
        return;
      }
    } catch (err) {
      setExtractError(err instanceof Error ? err.message : 'Invalid HTTPS social account URL.');
      return;
    }

    setExtractingAccount(true);
    accountExtractTimer.start(
      'extract_social_account',
      `Extracting public ${activePlatformSpec.label} account & posts`,
      {
        stage: 'Verifying public accessibility, post counts, context & visible metrics...',
      },
    );
    try {
      const res = await authFetch('/api/social-accounts/extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          profileUrl: trimmed,
          platform: selectedPlatform,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not extract public social account.');
      }

      const saved = data.account as SocialAccountAudit;
      setProfileUrlInput('');
      setSelectedAccountIdByPlatform((prev) => ({
        ...prev,
        [saved.platform]: saved.id,
      }));
      await onRefreshAccounts();
      accountExtractTimer.finish(
        `Extracted @${saved.handle} (${saved.posts.length} posts analyzed)`,
      );
      onNotify(
        `Extracted ${saved.platform} @${saved.handle}: ${saved.totalPublicPostsCount} public posts reported, ${saved.posts.length} analyzed for anti-duplication.`,
      );
    } catch (err) {
      accountExtractTimer.clear();
      const msg = err instanceof Error ? err.message : 'Extraction failed.';
      setExtractError(msg);
      onNotify(msg, 'error');
    } finally {
      setExtractingAccount(false);
    }
  };

  const handleResyncAccount = async (account: SocialAccountAudit) => {
    setResyncingAccountId(account.id);
    accountExtractTimer.start(
      'extract_social_account',
      `Re-syncing public ${account.platform} @${account.handle}`,
      { stage: 'Refreshing public post counts, new posts & engagement metrics...' },
    );
    try {
      const res = await authFetch(`/api/social-accounts/${account.id}/resync`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Re-sync failed.');
      await onRefreshAccounts();
      accountExtractTimer.finish(`Re-synced @${account.handle}`);
      onNotify(
        `Re-synced ${account.platform} @${account.handle} (${data.account?.posts?.length ?? 0} posts indexed).`,
      );
    } catch (err) {
      accountExtractTimer.clear();
      onNotify(err instanceof Error ? err.message : 'Failed to re-sync account.', 'error');
    } finally {
      setResyncingAccountId(null);
    }
  };

  const handleDeleteAccount = async (account: SocialAccountAudit) => {
    setDeletingAccountId(account.id);
    try {
      const res = await authFetch(`/api/social-accounts/${account.id}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete social account.');
      setConfirmDeleteAccountId(null);
      await onRefreshAccounts();
      onNotify(`Removed ${account.platform} @${account.handle} from ${workspace.name}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Delete failed.', 'error');
    } finally {
      setDeletingAccountId(null);
    }
  };

  const handleExtractSinglePost = async () => {
    if (!activeAccount) return;
    setSinglePostError(null);
    const trimmed = singlePostUrl.trim();
    if (!trimmed) {
      setSinglePostError(`Paste a public https:// ${activeAccount.platform} post, reel, or video link.`);
      return;
    }

    try {
      parseAndValidateSocialUrl(trimmed, activeAccount.platform);
    } catch (err) {
      setSinglePostError(err instanceof Error ? err.message : 'Invalid HTTPS post link.');
      return;
    }

    setExtractingPost(true);
    postExtractTimer.start(
      'extract_social_account',
      `Analyzing public ${activeAccount.platform} post link`,
      {
        estimatedTotalMs: 4800,
        stage: 'Extracting title, description, content context & visible metrics...',
      },
    );
    try {
      const res = await authFetch(`/api/social-accounts/${activeAccount.id}/posts/extract`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ postUrl: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not extract public post.');
      setSinglePostUrl('');
      await onRefreshAccounts();
      postExtractTimer.finish(`Analyzed "${data.post?.title || 'public post'}"`);
      onNotify(`Analyzed & indexed "${data.post?.title || 'public post'}" under @${activeAccount.handle}.`);
    } catch (err) {
      postExtractTimer.clear();
      const msg = err instanceof Error ? err.message : 'Single post extraction failed.';
      setSinglePostError(msg);
      onNotify(msg, 'error');
    } finally {
      setExtractingPost(false);
    }
  };

  const handleDeletePost = async (accountId: string, post: SocialAccountPost) => {
    setDeletingPostId(post.id);
    try {
      const res = await authFetch(`/api/social-accounts/${accountId}/posts/${post.id}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not remove post.');
      await onRefreshAccounts();
      onNotify(`Removed "${post.title}" from anti-duplication index.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to remove post.', 'error');
    } finally {
      setDeletingPostId(null);
    }
  };

  const handleCreateFreshFollowUp = (account: SocialAccountAudit, post: SocialAccountPost) => {
    const targetFmt: ProjectFormat =
      post.postType === 'carousel'
        ? 'carousel'
        : post.postType === 'single_post' || post.postType === 'thread' || post.postType === 'article'
          ? 'single_post'
          : 'reel';
    const brief = `Create a fresh, non-duplicate follow-up for ${account.platform} (@${account.handle}) that builds on the audience interest from "${post.title}" without repeating its hook or core points. Explore a brand-new practical angle or myth-busting takeaway.`;
    onLaunchFreshBrief(brief, targetFmt, account.id);
  };

  return (
    <div className="max-w-[1320px] mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      {/* Header & Workspace Anti-Duplication Summary */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-slate-200">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2563EB]">
            <ShieldCheck className="w-4 h-4" />
            <span>Segregated Public Social Intelligence &amp; Anti-Duplication Memory</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0B132B]">
            Social Accounts · {workspace.name}
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 max-w-2xl">
            Connect each public social handle via its HTTPS link to extract total public posts, format breakdowns (Reels, Carousels, Posts, Videos, Shorts), post-by-post titles, descriptions, content context, and visible engagement metrics. Studio AI automatically checks this memory so you never create duplicate content for any handle.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3 shrink-0">
          <div className="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Public Handles
            </div>
            <div className="text-lg sm:text-xl font-bold text-[#0B132B] mt-0.5 tabular-nums">
              {accounts.length}
            </div>
            <div className="text-[10px] text-slate-500">
              {totals.platformCount} {totals.platformCount === 1 ? 'platform' : 'platforms'}
            </div>
          </div>

          <div className="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Public Posts
            </div>
            <div className="text-lg sm:text-xl font-bold text-[#0B132B] mt-0.5 tabular-nums">
              {formatCompactCount(totals.totalPublicPosts)}
            </div>
            <div className="text-[10px] text-slate-500">across accounts</div>
          </div>

          <div className="col-span-2 sm:col-span-1 px-3.5 py-2.5 rounded-xl border border-emerald-200 bg-emerald-50/60">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-700">
              Dedupe Index
            </div>
            <div className="text-lg sm:text-xl font-bold text-emerald-900 mt-0.5 tabular-nums">
              {totals.totalAnalyzed}
            </div>
            <div className="text-[10px] text-emerald-700">posts analyzed</div>
          </div>
        </div>
      </div>

      {/* Segregated Platform Selector Tabs */}
      <div className="space-y-2">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          Segregated by Social Platform (Choose a platform to extract &amp; inspect its public handles)
        </div>
        <div
          role="tablist"
          aria-label="Social platforms"
          className="flex flex-wrap gap-2"
        >
          {SOCIAL_AUDIT_PLATFORMS.map((spec) => {
            const countForPlatform = accounts.filter((a) => a.platform === spec.id).length;
            const postsForPlatform = accounts
              .filter((a) => a.platform === spec.id)
              .reduce((sum, a) => sum + a.posts.length, 0);
            const isSelected = selectedPlatform === spec.id;
            return (
              <motion.button
                key={spec.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                whileHover={{ y: -2, scale: 1.015 }}
                whileTap={{ scale: 0.96 }}
                transition={SPRING_SNAPPY}
                onClick={() => {
                  setSelectedPlatform(spec.id);
                  setExtractError(null);
                  setSinglePostError(null);
                  setPostTypeFilter('all');
                  setPostSearch('');
                }}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-[#0B132B] text-white border-[#0B132B] shadow-xs'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: spec.accentHex }}
                />
                <span>{spec.label}</span>
                {countForPlatform > 0 && (
                  <span
                    className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono ${
                      isSelected
                        ? 'bg-white/15 text-white'
                        : 'bg-blue-50 text-[#2563EB]'
                    }`}
                  >
                    {countForPlatform} · {postsForPlatform}
                  </span>
                )}
              </motion.button>
            );
          })}
        </div>
      </div>

      {/* Extract Public Account Card (Scoped strictly to selectedPlatform) */}
      <section className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[#0B132B] flex items-center gap-2">
              <Globe className="w-4 h-4 text-[#2563EB]" />
              <span>Connect &amp; Extract Public {activePlatformSpec.label} Account</span>
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Paste your public {activePlatformSpec.label} profile or page URL after <span className="font-mono text-emerald-700 font-semibold">https://</span>. We verify the account is public, count its public posts &amp; formats, and analyze every discoverable post.
            </p>
          </div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] font-medium text-emerald-800 shrink-0 self-start sm:self-center">
            <Lock className="w-3 h-3 shrink-0" />
            <span>Public Accounts Only · HTTPS Locked</span>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <HttpsUrlInput
            value={profileUrlInput}
            onChange={(val) => {
              setProfileUrlInput(val);
              setExtractError(null);
            }}
            placeholder={activePlatformSpec.profilePlaceholder}
            ariaLabel={`Public ${activePlatformSpec.label} account HTTPS URL`}
            onEnter={handleExtractAccount}
            onInsecureAttempt={(msg) => setExtractError(msg)}
            disabled={extractingAccount}
            className="flex-1"
          />

          <button
            type="button"
            onClick={handleExtractAccount}
            disabled={extractingAccount || !profileUrlInput.trim()}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {extractingAccount ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Verifying &amp; Analyzing...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5" />
                <span>Extract Public {activePlatformSpec.shortLabel} Data</span>
              </>
            )}
          </button>
        </div>

        {(accountExtractTimer.activeOp || accountExtractTimer.lastCompleted) && (
          <OperationTimerBar
            operation={accountExtractTimer.activeOp}
            completed={accountExtractTimer.lastCompleted}
            tone="blue"
          />
        )}

        {extractError && (
          <div
            role="alert"
            className="p-3 rounded-xl border border-amber-200 bg-amber-50 text-xs text-amber-900 flex items-start gap-2"
          >
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <span>{extractError}</span>
          </div>
        )}
      </section>

      {/* Main Two-Column Area: Segregated Account Inspector + Anti-Duplication Pre-Check */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 8 Cols: Segregated Platform Account Details & Analyzed Posts */}
        <div className="lg:col-span-8 space-y-5">
          {platformAccounts.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center space-y-2.5">
              <div className="w-11 h-11 rounded-xl bg-blue-50 text-[#2563EB] flex items-center justify-center mx-auto">
                <Layers className="w-5 h-5" />
              </div>
              <h3 className="text-sm font-bold text-[#0B132B]">
                No public {activePlatformSpec.label} handle connected yet
              </h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
                Paste your public {activePlatformSpec.label} link above (e.g.{' '}
                <span className="font-mono text-slate-700">
                  https://{activePlatformSpec.profilePlaceholder}
                </span>
                ) to automatically inspect public posts, generate titles &amp; content context, capture visible likes/comments/shares/views, and prevent duplicate ideas for {workspace.name}.
              </p>
            </div>
          ) : (
            <>
              {/* Account Switcher within this platform (if multiple handles connected) */}
              {platformAccounts.length > 1 && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-semibold text-slate-500">
                    Connected {activePlatformSpec.label} Handles:
                  </span>
                  {platformAccounts.map((acc) => {
                    const selected = activeAccount?.id === acc.id;
                    return (
                      <button
                        key={acc.id}
                        type="button"
                        onClick={() => {
                          setSelectedAccountIdByPlatform((prev) => ({
                            ...prev,
                            [selectedPlatform]: acc.id,
                          }));
                          setPostTypeFilter('all');
                          setPostSearch('');
                        }}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                          selected
                            ? 'bg-blue-50 border-[#2563EB] text-[#1D4ED8]'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        @{acc.handle} ({acc.posts.length})
                      </button>
                    );
                  })}
                </div>
              )}

              {activeAccount && (
                <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
                  {/* Account Summary Header */}
                  <div className="p-4 sm:p-5 border-b border-slate-200 bg-slate-50/50 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: activePlatformSpec.accentHex }}
                          />
                          <h3 className="text-base font-bold text-[#0B132B] truncate">
                            {activeAccount.displayName || `@${activeAccount.handle}`}
                          </h3>
                          <span className="text-xs font-mono text-slate-500">
                            @{activeAccount.handle}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                              activeAccount.visibilityStatus === 'public'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-amber-50 text-amber-800 border-amber-200'
                            }`}
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            {activeAccount.visibilityStatus === 'public'
                              ? 'Public Verified'
                              : 'Public (Limited Web Access)'}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
                          <a
                            href={activeAccount.profileUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[#2563EB] hover:underline truncate max-w-full"
                          >
                            <span className="truncate">{activeAccount.profileUrl}</span>
                            <ExternalLink className="w-3 h-3 shrink-0" />
                          </a>
                          <span>
                            Synced {new Date(activeAccount.lastSyncedAt).toLocaleDateString()}
                          </span>
                        </div>

                        {activeAccount.bio && (
                          <p className="text-xs text-slate-600 leading-relaxed pt-1">
                            {activeAccount.bio}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleResyncAccount(activeAccount)}
                          disabled={resyncingAccountId === activeAccount.id}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-xs font-semibold text-slate-700 cursor-pointer"
                        >
                          <RefreshCw
                            className={`w-3.5 h-3.5 ${
                              resyncingAccountId === activeAccount.id ? 'animate-spin' : ''
                            }`}
                          />
                          <span>Re-sync</span>
                        </button>

                        {confirmDeleteAccountId === activeAccount.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleDeleteAccount(activeAccount)}
                              disabled={deletingAccountId === activeAccount.id}
                              className="px-2.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
                            >
                              {deletingAccountId === activeAccount.id ? 'Removing...' : 'Confirm'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteAccountId(null)}
                              className="px-2 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-600 hover:bg-slate-50 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteAccountId(activeAccount.id)}
                            aria-label={`Remove ${activeAccount.handle}`}
                            className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-red-50 hover:text-red-600 hover:border-red-200 text-slate-500 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Account Metrics & Format Breakdown */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      <div className="p-2.5 rounded-xl bg-white border border-slate-200">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                          Total Public Posts
                        </div>
                        <div className="text-base font-bold text-[#0B132B] mt-0.5">
                          {formatCompactCount(activeAccount.totalPublicPostsCount)}
                        </div>
                      </div>
                      <div className="p-2.5 rounded-xl bg-white border border-slate-200">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                          Analyzed Posts
                        </div>
                        <div className="text-base font-bold text-[#2563EB] mt-0.5">
                          {activeAccount.posts.length}
                        </div>
                      </div>
                      <div className="p-2.5 rounded-xl bg-white border border-slate-200">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                          Followers
                        </div>
                        <div className="text-base font-bold text-[#0B132B] mt-0.5">
                          {activeAccount.followersCount !== null
                            ? formatCompactCount(activeAccount.followersCount)
                            : 'Not visible'}
                        </div>
                      </div>
                      <div className="p-2.5 rounded-xl bg-white border border-slate-200">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                          Format Split
                        </div>
                        <div className="text-[11px] font-medium text-slate-700 mt-1 flex flex-wrap gap-x-2 gap-y-0.5">
                          {Object.entries(activeAccount.formatBreakdown)
                            .filter(([, count]) => count > 0)
                            .map(([k, count]) => (
                              <span key={k}>
                                <strong className="text-[#0B132B]">{count}</strong>{' '}
                                {POST_TYPE_LABELS[k as SocialPostType] || k}
                              </span>
                            ))}
                          {Object.values(activeAccount.formatBreakdown).every((c) => c === 0) && (
                            <span className="text-slate-400">No formats parsed yet</span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Account Themes & Covered Dedupe Keywords */}
                    {(activeAccount.accountThemesSummary ||
                      activeAccount.dedupeKeywords.length > 0) && (
                      <div className="p-3 rounded-xl bg-white border border-slate-200 space-y-2">
                        <div className="text-[11px] font-semibold text-[#0B132B]">
                          Extracted Account Context &amp; Covered Themes (Used to Prevent Duplicates)
                        </div>
                        {activeAccount.accountThemesSummary && (
                          <p className="text-xs text-slate-600 leading-relaxed">
                            {activeAccount.accountThemesSummary}
                          </p>
                        )}
                        {activeAccount.dedupeKeywords.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {activeAccount.dedupeKeywords.slice(0, 16).map((kw) => (
                              <span
                                key={kw}
                                className="px-2 py-0.5 rounded-md bg-slate-100 text-[10px] font-medium text-slate-700"
                              >
                                #{kw}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Add Specific Public Post Link Under This Account */}
                    <div className="p-3 rounded-xl bg-white border border-slate-200 space-y-2">
                      <div className="text-[11px] font-semibold text-[#0B132B] flex items-center gap-1.5">
                        <Plus className="w-3.5 h-3.5 text-[#2563EB]" />
                        <span>Analyze &amp; Add a Specific Public {activeAccount.platform} Post / Reel / Carousel Link</span>
                      </div>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <HttpsUrlInput
                          value={singlePostUrl}
                          onChange={(val) => {
                            setSinglePostUrl(val);
                            setSinglePostError(null);
                          }}
                          size="sm"
                          placeholder={activePlatformSpec.postPlaceholder}
                          ariaLabel={`Public ${activeAccount.platform} post HTTPS URL`}
                          onEnter={handleExtractSinglePost}
                          onInsecureAttempt={(msg) => setSinglePostError(msg)}
                          disabled={extractingPost}
                          className="flex-1"
                        />
                        <button
                          type="button"
                          onClick={handleExtractSinglePost}
                          disabled={extractingPost || !singlePostUrl.trim()}
                          className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0B132B] hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                        >
                          {extractingPost ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              <span>Analyzing...</span>
                            </>
                          ) : (
                            <span>Analyze Post</span>
                          )}
                        </button>
                      </div>
                      {(postExtractTimer.activeOp || postExtractTimer.lastCompleted) && (
                        <OperationTimerBar
                          operation={postExtractTimer.activeOp}
                          completed={postExtractTimer.lastCompleted}
                          compact
                          tone="slate"
                        />
                      )}
                      {singlePostError && (
                        <p role="alert" className="text-[11px] text-amber-800 font-medium">
                          {singlePostError}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Filter & Search Bar for Extracted Posts */}
                  <div className="px-4 sm:px-5 py-3 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-white">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setPostTypeFilter('all')}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                          postTypeFilter === 'all'
                            ? 'bg-[#0B132B] text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        All ({activeAccount.posts.length})
                      </button>
                      {(['reel', 'video', 'carousel', 'single_post', 'short', 'thread', 'article'] as SocialPostType[]).map(
                        (pt) => {
                          const cnt = activeAccount.posts.filter((p) => p.postType === pt).length;
                          if (cnt === 0) return null;
                          return (
                            <button
                              key={pt}
                              type="button"
                              onClick={() => setPostTypeFilter(pt)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                                postTypeFilter === pt
                                  ? 'bg-[#2563EB] text-white'
                                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                              }`}
                            >
                              {POST_TYPE_LABELS[pt]} ({cnt})
                            </button>
                          );
                        },
                      )}
                    </div>

                    <div className="relative w-full sm:w-56">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={postSearch}
                        onChange={(e) => setPostSearch(e.target.value)}
                        placeholder="Search analyzed posts..."
                        className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 text-xs text-[#0B132B] placeholder:text-slate-400 focus:outline-none focus:border-[#2563EB]"
                      />
                    </div>
                  </div>

                  {/* Extracted Posts List */}
                  <div className="divide-y divide-slate-200">
                    {filteredPosts.length === 0 ? (
                      <div className="p-6 text-center text-xs text-slate-500">
                        {activeAccount.posts.length === 0
                          ? `This ${activeAccount.platform} account is connected, but the platform limited automated post-grid discovery. Paste any public ${activeAccount.platform} post or reel link above to analyze and index it immediately.`
                          : 'No analyzed posts match your current filter.'}
                      </div>
                    ) : (
                      filteredPosts.map((post, postIdx) => (
                        <motion.article
                          key={post.id}
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          whileHover={SUBTLE_CARD_HOVER}
                          transition={{
                            ...SPRING_CARD,
                            delay: Math.min(postIdx * 0.035, 0.2),
                          }}
                          className="p-4 sm:p-5 space-y-3 bg-white hover:bg-slate-50/40 transition-colors"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="space-y-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-semibold ${
                                    POST_TYPE_BADGE_STYLES[post.postType]
                                  }`}
                                >
                                  <Film className="w-3 h-3" />
                                  {POST_TYPE_LABELS[post.postType]}
                                </span>
                                {post.publishedAtLabel && (
                                  <span className="text-[11px] text-slate-400">
                                    {post.publishedAtLabel}
                                  </span>
                                )}
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 font-medium">
                                  {post.sourceMethod === 'post_link' ? 'Direct Link' : 'Account Scan'}
                                </span>
                                {post.postUrl && /^https:\/\//i.test(post.postUrl) && (
                                  <a
                                    href={post.postUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-0.5 text-[11px] text-[#2563EB] hover:underline"
                                  >
                                    <span>View Post</span>
                                    <ExternalLink className="w-3 h-3" />
                                  </a>
                                )}
                              </div>
                              <h4 className="text-sm font-bold text-[#0B132B] leading-snug">
                                {post.title}
                              </h4>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleCreateFreshFollowUp(activeAccount, post)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-blue-200 bg-blue-50/70 hover:bg-blue-100 text-[11px] font-semibold text-[#1D4ED8] cursor-pointer"
                              >
                                <Sparkles className="w-3 h-3" />
                                <span className="hidden sm:inline">Fresh Follow-Up</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeletePost(activeAccount.id, post)}
                                disabled={deletingPostId === post.id}
                                aria-label={`Delete post ${post.title}`}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {post.description && (
                            <div className="space-y-0.5">
                              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                Description
                              </div>
                              <p className="text-xs text-slate-700 leading-relaxed">
                                {post.description}
                              </p>
                            </div>
                          )}

                          {post.contentContext && (
                            <div className="p-2.5 rounded-xl bg-blue-50/50 border border-blue-100 space-y-0.5">
                              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#2563EB]">
                                Content Context (Anti-Duplication Memory)
                              </div>
                              <p className="text-xs text-slate-700 leading-relaxed">
                                {post.contentContext}
                              </p>
                            </div>
                          )}

                          {/* Engagement Metrics & Topics Footer */}
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
                            <div className="flex flex-wrap items-center gap-3 text-xs">
                              <span
                                className="inline-flex items-center gap-1 text-slate-600"
                                title="Public likes"
                              >
                                <Heart className="w-3.5 h-3.5 text-rose-500" />
                                <span className="font-semibold text-[#0B132B]">
                                  {formatCompactCount(post.likesCount)}
                                </span>
                                <span className="text-[10px] text-slate-400">likes</span>
                              </span>

                              <span
                                className="inline-flex items-center gap-1 text-slate-600"
                                title="Public comments"
                              >
                                <MessageCircle className="w-3.5 h-3.5 text-sky-500" />
                                <span className="font-semibold text-[#0B132B]">
                                  {formatCompactCount(post.commentsCount)}
                                </span>
                                <span className="text-[10px] text-slate-400">comments</span>
                              </span>

                              <span
                                className="inline-flex items-center gap-1 text-slate-600"
                                title="Public shares"
                              >
                                <Share2 className="w-3.5 h-3.5 text-emerald-500" />
                                <span className="font-semibold text-[#0B132B]">
                                  {formatCompactCount(post.sharesCount)}
                                </span>
                                <span className="text-[10px] text-slate-400">shares</span>
                              </span>

                              <span
                                className="inline-flex items-center gap-1 text-slate-600"
                                title="Public views"
                              >
                                <Eye className="w-3.5 h-3.5 text-violet-500" />
                                <span className="font-semibold text-[#0B132B]">
                                  {formatCompactCount(post.viewsCount)}
                                </span>
                                <span className="text-[10px] text-slate-400">views</span>
                              </span>

                              {post.metricsVisibility === 'hidden' && (
                                <span className="text-[10px] text-slate-400 italic">
                                  Metrics hidden on public page
                                </span>
                              )}
                            </div>

                            {post.topics.length > 0 && (
                              <div className="flex flex-wrap gap-1">
                                {post.topics.map((topic) => (
                                  <span
                                    key={topic}
                                    className="px-2 py-0.5 rounded-md bg-slate-100 text-[10px] font-medium text-slate-600"
                                  >
                                    {topic}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        </motion.article>
                      ))
                    )}
                  </div>

                  {/* Verified Grounding Sources */}
                  {activeAccount.groundingSources.length > 0 && (
                    <div className="px-4 sm:px-5 py-3 border-t border-slate-200 bg-slate-50/50 space-y-1.5">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        Verified Public Sources Inspected ({activeAccount.groundingSources.length})
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {activeAccount.groundingSources.slice(0, 6).map((src) => (
                          <a
                            key={src.uri}
                            href={src.uri}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-slate-200 text-[10px] text-slate-600 hover:text-[#2563EB] hover:border-blue-200 max-w-[220px]"
                          >
                            <span className="truncate">{src.title}</span>
                            <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                          </a>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* Right 4 Cols: Anti-Duplication Checker & Cross-Account Segregation Overview */}
        <aside className="lg:col-span-4 space-y-5">
          {/* Live Anti-Duplication Pre-Check */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3.5">
            <div className="flex items-start gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[#0B132B]">Anti-Duplication Guard</h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Test any upcoming post, Reel, or carousel idea before producing it. Studio AI also runs this guard automatically on every generation.
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <label
                htmlFor="dedupe-scope-select"
                className="block text-[11px] font-semibold text-slate-600"
              >
                Check Against Handle
              </label>
              <select
                id="dedupe-scope-select"
                value={dedupeScopeAccountId}
                onChange={(e) => setDedupeScopeAccountId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs text-[#0B132B] focus:outline-none focus:border-[#2563EB]"
              >
                <option value="all">
                  All Connected Handles ({accounts.length} accounts · {totals.totalAnalyzed} posts)
                </option>
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.platform} · @{acc.handle} ({acc.posts.length} posts)
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="dedupe-idea-textarea"
                className="block text-[11px] font-semibold text-slate-600"
              >
                Planned Topic, Hook, or Brief
              </label>
              <textarea
                id="dedupe-idea-textarea"
                rows={3}
                value={dedupeTestText}
                onChange={(e) => setDedupeTestText(e.target.value)}
                placeholder="e.g., 5 onboarding mistakes SaaS founders make in week one..."
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs text-[#0B132B] placeholder:text-slate-400 focus:outline-none focus:border-[#2563EB] resize-none"
              />
            </div>

            {liveDedupeReport && (
              <div
                className={`p-3 rounded-xl border text-xs space-y-2 ${
                  liveDedupeReport.riskLevel === 'high'
                    ? 'bg-red-50 border-red-200 text-red-900'
                    : liveDedupeReport.riskLevel === 'medium'
                      ? 'bg-amber-50 border-amber-200 text-amber-900'
                      : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                }`}
              >
                <div className="flex items-center justify-between gap-2 font-bold">
                  <span>
                    {liveDedupeReport.riskLevel === 'high'
                      ? 'High Duplicate Risk'
                      : liveDedupeReport.riskLevel === 'medium'
                        ? 'Moderate Overlap'
                        : 'Unique Angle — Safe to Create'}
                  </span>
                  <span className="font-mono">{liveDedupeReport.maxSimilarityScore}% match</span>
                </div>
                <p className="text-[11px] leading-relaxed">{liveDedupeReport.freshAngleGuidance}</p>

                {liveDedupeReport.matches.length > 0 && (
                  <div className="space-y-1.5 pt-1 border-t border-black/10">
                    <div className="text-[10px] font-semibold uppercase tracking-wider opacity-75">
                      Closest Existing Public Posts
                    </div>
                    {liveDedupeReport.matches.slice(0, 3).map((m) => (
                      <div
                        key={m.postId}
                        className="p-2 rounded-lg bg-white/80 border border-black/10 text-[11px] space-y-0.5"
                      >
                        <div className="flex items-center justify-between gap-2 font-semibold text-[#0B132B]">
                          <span className="truncate">{m.title}</span>
                          <span className="font-mono text-[10px] shrink-0">
                            {m.similarityScore}%
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {m.platform} · @{m.handle} · {POST_TYPE_LABELS[m.postType]}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() =>
                    onLaunchFreshBrief(
                      dedupeTestText.trim(),
                      'reel',
                      dedupeScopeAccountId !== 'all' ? dedupeScopeAccountId : undefined,
                    )
                  }
                  className="w-full mt-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0B132B] hover:bg-slate-800 text-white text-[11px] font-semibold cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>
                    {liveDedupeReport.hasPotentialDuplicate
                      ? 'Open in Studio (Auto-Pivot to Fresh Angle)'
                      : 'Launch Unique Brief in Studio'}
                  </span>
                </button>
              </div>
            )}
          </div>

          {/* All Segregated Accounts Summary Matrix */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              All Connected Handles ({accounts.length})
            </h3>

            {accounts.length === 0 ? (
              <p className="text-xs text-slate-500 leading-relaxed">
                Each social platform you extract appears here segregated by handle, keeping your project context organized across Instagram, LinkedIn, X, Facebook, YouTube, TikTok, and Threads.
              </p>
            ) : (
              <div className="space-y-2">
                {accounts.map((acc) => {
                  const spec =
                    SOCIAL_AUDIT_PLATFORMS.find((p) => p.id === acc.platform) ??
                    SOCIAL_AUDIT_PLATFORMS[0];
                  const isActive = activeAccount?.id === acc.id;
                  return (
                    <button
                      key={acc.id}
                      type="button"
                      onClick={() => {
                        setSelectedPlatform(acc.platform);
                        setSelectedAccountIdByPlatform((prev) => ({
                          ...prev,
                          [acc.platform]: acc.id,
                        }));
                      }}
                      className={`w-full p-2.5 rounded-xl border text-left transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                        isActive
                          ? 'bg-blue-50/70 border-[#2563EB]'
                          : 'bg-slate-50/60 border-slate-200 hover:bg-slate-100/80'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: spec.accentHex }}
                          />
                          <span className="text-xs font-bold text-[#0B132B] truncate">
                            {acc.platform} · @{acc.handle}
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-500 mt-0.5">
                          {formatCompactCount(acc.totalPublicPostsCount)} public posts ·{' '}
                          {acc.posts.length} analyzed
                        </div>
                      </div>
                      <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded shrink-0">
                        Public
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
};
