export interface LocalAccount {
  uid: string;
  displayName: string;
  email: string;
  isGuest: boolean;
  createdAt: string;
  photoURL?: string | null;
}

const ACCOUNTS_STORAGE_KEY = 'social_studio_local_accounts_v1';
const ACTIVE_ACCOUNT_UID_KEY = 'social_studio_active_account_uid_v1';

let currentWorkspaceId: string | null = null;

export function setActiveWorkspaceId(workspaceId: string | null) {
  currentWorkspaceId = workspaceId;
}

export function getActiveWorkspaceId(): string | null {
  return currentWorkspaceId;
}

function readStoredAccounts(): LocalAccount[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(ACCOUNTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is LocalAccount =>
        Boolean(item) &&
        typeof item.uid === 'string' &&
        typeof item.displayName === 'string' &&
        typeof item.email === 'string',
    );
  } catch {
    return [];
  }
}

function writeStoredAccounts(accounts: LocalAccount[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ACCOUNTS_STORAGE_KEY, JSON.stringify(accounts));
  } catch {
    // ignore storage quota errors
  }
}

export function listLocalAccounts(): LocalAccount[] {
  return readStoredAccounts();
}

export function getActiveAccount(): LocalAccount | null {
  if (typeof window === 'undefined') return null;
  const activeUid = window.localStorage.getItem(ACTIVE_ACCOUNT_UID_KEY);
  if (!activeUid) return null;
  const accounts = readStoredAccounts();
  return accounts.find((a) => a.uid === activeUid) ?? null;
}

export function setActiveAccount(account: LocalAccount | null): void {
  if (typeof window === 'undefined') return;
  if (!account) {
    window.localStorage.removeItem(ACTIVE_ACCOUNT_UID_KEY);
    return;
  }
  const existing = readStoredAccounts();
  const idx = existing.findIndex((a) => a.uid === account.uid);
  const next =
    idx >= 0
      ? existing.map((a, i) => (i === idx ? account : a))
      : [...existing, account];
  writeStoredAccounts(next);
  window.localStorage.setItem(ACTIVE_ACCOUNT_UID_KEY, account.uid);
}

function randomShortId(): string {
  return Math.random().toString(36).slice(2, 8);
}

export function createGuestAccount(customLabel?: string): LocalAccount {
  const existing = readStoredAccounts();
  const guestCount = existing.filter((a) => a.isGuest).length + 1;
  const uid = `guest-${Date.now().toString(36)}-${randomShortId()}`;
  const displayName = customLabel?.trim() || `Guest ${guestCount}`;
  const account: LocalAccount = {
    uid,
    displayName,
    email: `${uid}@guest.local`,
    isGuest: true,
    createdAt: new Date().toISOString(),
    photoURL: null,
  };
  setActiveAccount(account);
  return account;
}

export function createNamedAccount(name: string, email?: string): LocalAccount {
  const trimmedName = name.trim() || 'Workspace Account';
  const slug = trimmedName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24) || 'account';
  const uid = `acct-${slug}-${randomShortId()}`;
  const cleanEmail = email?.trim() || `${slug}@local.studio`;
  const account: LocalAccount = {
    uid,
    displayName: trimmedName,
    email: cleanEmail,
    isGuest: false,
    createdAt: new Date().toISOString(),
    photoURL: null,
  };
  setActiveAccount(account);
  return account;
}

export function switchToAccount(uid: string): LocalAccount | null {
  const accounts = readStoredAccounts();
  const target = accounts.find((a) => a.uid === uid) ?? null;
  if (target) {
    setActiveAccount(target);
  }
  return target;
}

export function removeLocalAccount(uid: string): LocalAccount[] {
  const next = readStoredAccounts().filter((a) => a.uid !== uid);
  writeStoredAccounts(next);
  if (typeof window !== 'undefined') {
    const activeUid = window.localStorage.getItem(ACTIVE_ACCOUNT_UID_KEY);
    if (activeUid === uid) {
      window.localStorage.removeItem(ACTIVE_ACCOUNT_UID_KEY);
    }
  }
  return next;
}

export function mergeRemoteAccounts(remoteAccounts: LocalAccount[]): LocalAccount[] {
  const local = readStoredAccounts();
  const byUid = new Map<string, LocalAccount>();
  for (const acc of remoteAccounts) {
    if (acc?.uid) byUid.set(acc.uid, acc);
  }
  for (const acc of local) {
    if (acc?.uid) byUid.set(acc.uid, acc);
  }
  const merged = Array.from(byUid.values());
  writeStoredAccounts(merged);
  return merged;
}

export function signOutAccount(): void {
  if (typeof window !== 'undefined') {
    window.localStorage.removeItem(ACTIVE_ACCOUNT_UID_KEY);
  }
}

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const account = getActiveAccount();
  const headers = new Headers(init.headers);
  if (account) {
    headers.set('X-Account-Uid', account.uid);
    headers.set('X-Account-Name', account.displayName);
    headers.set('X-Account-Email', account.email);
  }
  if (currentWorkspaceId && !headers.has('X-Workspace-Id')) {
    headers.set('X-Workspace-Id', currentWorkspaceId);
  }
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(input, { ...init, headers });
}
