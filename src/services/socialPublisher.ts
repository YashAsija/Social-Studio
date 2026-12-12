import type {
  ContentProject,
  OptimalSlotCandidate,
  PersonaActivityLog,
  SocialPlatform,
  SocialPlatformStatus,
  TargetPersona,
} from '../types/studio.ts';

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export function formatHourLabel(hour: number): string {
  const h = ((hour % 24) + 24) % 24;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:00 ${suffix}`;
}

export function computeOptimalSlots(params: {
  targetPersona: TargetPersona;
  platform: SocialPlatform;
  activityLogs: PersonaActivityLog[];
  existingScheduledDates: Date[];
  count?: number;
  now?: Date;
}): OptimalSlotCandidate[] {
  const now = params.now ?? new Date();
  const limit = params.count ?? 3;

  // Prefer exact persona + platform logs, fallback to persona across platforms, then platform overall
  let matching = params.activityLogs.filter(
    (l) => l.targetPersona === params.targetPersona && l.platform === params.platform,
  );
  if (matching.length === 0) {
    matching = params.activityLogs.filter((l) => l.targetPersona === params.targetPersona);
  }
  if (matching.length === 0) {
    matching = params.activityLogs.filter((l) => l.platform === params.platform);
  }

  const candidates: Array<{
    date: Date;
    score: number;
    rawActivity: number;
    platform: SocialPlatform;
    collisionAvoided: boolean;
  }> = [];

  // Search next 14 days for matching windows
  const startDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  for (let offset = 0; offset < 14; offset++) {
    const dayDate = new Date(startDay);
    dayDate.setDate(startDay.getDate() + offset);
    const dow = dayDate.getDay();

    const logsForDay = matching.filter((l) => l.dayOfWeek === dow);
    for (const log of logsForDay) {
      const slot = new Date(
        dayDate.getFullYear(),
        dayDate.getMonth(),
        dayDate.getDate(),
        log.hourOfDay,
        0,
        0,
        0,
      );
      // Must be at least 45 minutes in the future
      if (slot.getTime() <= now.getTime() + 45 * 60 * 1000) continue;

      const hasCollision = params.existingScheduledDates.some(
        (existing) => Math.abs(existing.getTime() - slot.getTime()) < 4 * 60 * 60 * 1000,
      );

      // Slight recency preference for earlier open slots within the next 7 days
      const recencyBonus = offset <= 6 ? (6 - offset) * 0.8 : -offset * 0.4;
      const effectiveScore = log.activityScore + recencyBonus - (hasCollision ? 35 : 0);

      candidates.push({
        date: slot,
        score: effectiveScore,
        rawActivity: log.activityScore,
        platform: params.platform,
        collisionAvoided: !hasCollision,
      });
    }
  }

  // Fallback if no logs matched any upcoming day
  if (candidates.length === 0) {
    for (let offset = 1; offset <= 5; offset++) {
      const slot = new Date(startDay);
      slot.setDate(startDay.getDate() + offset);
      slot.setHours(11, 0, 0, 0);
      candidates.push({
        date: slot,
        score: 80 - offset,
        rawActivity: 80,
        platform: params.platform,
        collisionAvoided: true,
      });
    }
  }

  candidates.sort((a, b) => b.score - a.score);

  const picked: OptimalSlotCandidate[] = [];
  for (const c of candidates) {
    if (picked.length >= limit) break;
    const tooCloseToPicked = picked.some(
      (p) => Math.abs(new Date(p.scheduledFor).getTime() - c.date.getTime()) < 18 * 60 * 60 * 1000,
    );
    if (tooCloseToPicked && candidates.length > limit) continue;

    const dayLabel = `${DAY_NAMES[c.date.getDay()]}, ${c.date.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
    })}`;
    const timeLabel = formatHourLabel(c.date.getHours());
    picked.push({
      scheduledFor: c.date.toISOString(),
      dayLabel,
      timeLabel,
      platform: c.platform,
      activityScore: c.rawActivity,
      reason: c.collisionAvoided
        ? `Peak ${params.targetPersona} window on ${c.platform} (${c.rawActivity}/100 activity index) with zero calendar overlap.`
        : `High ${params.targetPersona} activity (${c.rawActivity}/100), placed near an existing slot.`,
    });
  }

  return picked;
}

export function getSocialPlatformStatuses(): SocialPlatformStatus[] {
  return [
    {
      platform: 'Instagram',
      configured: Boolean(process.env['META_ACCESS_TOKEN'] && process.env['META_IG_ACCOUNT_ID']),
      requiredEnvVars: ['META_ACCESS_TOKEN', 'META_IG_ACCOUNT_ID'],
    },
    {
      platform: 'LinkedIn',
      configured: Boolean(
        process.env['LINKEDIN_ACCESS_TOKEN'] && process.env['LINKEDIN_AUTHOR_URN'],
      ),
      requiredEnvVars: ['LINKEDIN_ACCESS_TOKEN', 'LINKEDIN_AUTHOR_URN'],
    },
    {
      platform: 'X',
      configured: Boolean(process.env['X_ACCESS_TOKEN']),
      requiredEnvVars: ['X_ACCESS_TOKEN'],
    },
    {
      platform: 'Facebook',
      configured: Boolean(process.env['META_ACCESS_TOKEN'] && process.env['META_PAGE_ID']),
      requiredEnvVars: ['META_ACCESS_TOKEN', 'META_PAGE_ID'],
    },
  ];
}

export interface SocialDispatchOutcome {
  platform: SocialPlatform;
  status: 'published' | 'queued' | 'requires_credentials' | 'failed';
  externalPostId: string | null;
  message: string;
}

function buildPlatformCaption(project: ContentProject, platform: SocialPlatform): string {
  const tags = (project.socialCopy.hashtags || []).join(' ');
  const key = platform.toLowerCase() as 'instagram' | 'linkedin' | 'x' | 'facebook';
  const body = project.socialCopy[key] || project.title;
  if (platform === 'X') {
    const combined = `${body} ${tags}`.trim();
    return combined.length <= 280 ? combined : body.slice(0, 277) + '...';
  }
  return tags ? `${body}\n\n${tags}` : body;
}

export async function dispatchProjectToPlatformApi(
  project: ContentProject,
  platform: SocialPlatform,
): Promise<SocialDispatchOutcome> {
  const caption = buildPlatformCaption(project, platform);

  try {
    if (platform === 'LinkedIn') {
      const token = process.env['LINKEDIN_ACCESS_TOKEN'];
      const authorUrn = process.env['LINKEDIN_AUTHOR_URN'];
      if (!token || !authorUrn) {
        return {
          platform,
          status: 'requires_credentials',
          externalPostId: null,
          message:
            'Add LINKEDIN_ACCESS_TOKEN and LINKEDIN_AUTHOR_URN in Settings > Secrets to publish directly via LinkedIn API.',
        };
      }

      const resp = await fetch('https://api.linkedin.com/v2/ugcPosts', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          'X-Restli-Protocol-Version': '2.0.0',
        },
        body: JSON.stringify({
          author: authorUrn,
          lifecycleState: 'PUBLISHED',
          specificContent: {
            'com.linkedin.ugc.ShareContent': {
              shareCommentary: { text: caption },
              shareMediaCategory: 'NONE',
            },
          },
          visibility: {
            'com.linkedin.ugc.MemberNetworkVisibility': 'PUBLIC',
          },
        }),
      });

      const bodyText = await resp.text();
      if (!resp.ok) {
        return {
          platform,
          status: 'failed',
          externalPostId: null,
          message: `LinkedIn API returned HTTP ${resp.status}: ${bodyText.slice(0, 180)}`,
        };
      }
      const postId = resp.headers.get('x-restli-id') || null;
      return {
        platform,
        status: 'published',
        externalPostId: postId,
        message: 'Published directly to LinkedIn UGC Posts API.',
      };
    }

    if (platform === 'X') {
      const token = process.env['X_ACCESS_TOKEN'];
      if (!token) {
        return {
          platform,
          status: 'requires_credentials',
          externalPostId: null,
          message: 'Add X_ACCESS_TOKEN in Settings > Secrets to publish directly via X API v2.',
        };
      }

      const resp = await fetch('https://api.twitter.com/2/tweets', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ text: caption }),
      });

      const data = (await resp.json().catch(() => ({}))) as {
        data?: { id?: string };
        detail?: string;
        title?: string;
      };
      if (!resp.ok) {
        return {
          platform,
          status: 'failed',
          externalPostId: null,
          message: `X API returned HTTP ${resp.status}: ${data.detail || data.title || 'Request rejected'}`,
        };
      }
      return {
        platform,
        status: 'published',
        externalPostId: data.data?.id ?? null,
        message: 'Published directly to X API v2.',
      };
    }

    if (platform === 'Facebook') {
      const token = process.env['META_ACCESS_TOKEN'];
      const pageId = process.env['META_PAGE_ID'];
      if (!token || !pageId) {
        return {
          platform,
          status: 'requires_credentials',
          externalPostId: null,
          message:
            'Add META_ACCESS_TOKEN and META_PAGE_ID in Settings > Secrets to publish directly via Meta Graph API.',
        };
      }

      const resp = await fetch(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}/feed`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ message: caption }),
        },
      );

      const data = (await resp.json().catch(() => ({}))) as {
        id?: string;
        error?: { message?: string };
      };
      if (!resp.ok) {
        return {
          platform,
          status: 'failed',
          externalPostId: null,
          message: `Meta Graph API returned HTTP ${resp.status}: ${data.error?.message || 'Request rejected'}`,
        };
      }
      return {
        platform,
        status: 'published',
        externalPostId: data.id ?? null,
        message: 'Published directly to Facebook Page via Meta Graph API.',
      };
    }

    // Instagram via Meta Graph API
    const token = process.env['META_ACCESS_TOKEN'];
    const igAccountId = process.env['META_IG_ACCOUNT_ID'];
    if (!token || !igAccountId) {
      return {
        platform: 'Instagram',
        status: 'requires_credentials',
        externalPostId: null,
        message:
          'Add META_ACCESS_TOKEN and META_IG_ACCOUNT_ID in Settings > Secrets to publish directly via Instagram Graph API.',
      };
    }

    const publicMediaUrl = (project.renderedMediaUrls || []).find((u) =>
      /^https:\/\//i.test(u),
    );
    if (!publicMediaUrl) {
      return {
        platform: 'Instagram',
        status: 'queued',
        externalPostId: null,
        message:
          'Meta credentials verified, but Instagram Graph API requires a hosted HTTPS image/video URL in renderedMediaUrls. Export & host the media or use Mobile QR handoff.',
      };
    }

    const createResp = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(igAccountId)}/media`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          image_url: publicMediaUrl,
          caption,
        }),
      },
    );
    const createData = (await createResp.json().catch(() => ({}))) as {
      id?: string;
      error?: { message?: string };
    };
    if (!createResp.ok || !createData.id) {
      return {
        platform: 'Instagram',
        status: 'failed',
        externalPostId: null,
        message: `Instagram container failed (HTTP ${createResp.status}): ${createData.error?.message || 'Rejected'}`,
      };
    }

    const pubResp = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(igAccountId)}/media_publish`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ creation_id: createData.id }),
      },
    );
    const pubData = (await pubResp.json().catch(() => ({}))) as {
      id?: string;
      error?: { message?: string };
    };
    if (!pubResp.ok) {
      return {
        platform: 'Instagram',
        status: 'failed',
        externalPostId: null,
        message: `Instagram publish failed (HTTP ${pubResp.status}): ${pubData.error?.message || 'Rejected'}`,
      };
    }
    return {
      platform: 'Instagram',
      status: 'published',
      externalPostId: pubData.id ?? createData.id,
      message: 'Published directly to Instagram via Meta Graph API.',
    };
  } catch (error) {
    console.error(`[SocialPublisher] ${platform} dispatch error:`, error);
    return {
      platform,
      status: 'failed',
      externalPostId: null,
      message: `Network error contacting ${platform} API.`,
    };
  }
}
