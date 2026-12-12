import type { Request, Response, NextFunction } from 'express';

export interface LocalAuthUser {
  uid: string;
  email?: string;
  name?: string;
  isGuest?: boolean;
}

export interface AuthRequest extends Request {
  user?: LocalAuthUser;
}

function sanitizeHeaderValue(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().slice(0, maxLen);
}

function sanitizeAccountUid(raw: unknown): string {
  const cleaned = sanitizeHeaderValue(raw, 80).replace(/[^a-zA-Z0-9._:-]/g, '');
  return cleaned || 'guest-default';
}

export const requireAuth = async (
  req: AuthRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> => {
  const rawUid = req.headers['x-account-uid'];
  const rawName = req.headers['x-account-name'];
  const rawEmail = req.headers['x-account-email'];

  const uid = sanitizeAccountUid(rawUid);
  const isGuest = uid.startsWith('guest-');
  const name =
    sanitizeHeaderValue(rawName, 80) || (isGuest ? 'Guest Account' : 'Workspace Account');
  const email = sanitizeHeaderValue(rawEmail, 120) || `${uid}@local.studio`;

  req.user = {
    uid,
    name,
    email,
    isGuest,
  };
  next();
};
