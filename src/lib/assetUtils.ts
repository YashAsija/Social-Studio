import type { AssetType } from '../types/studio.ts';

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB per file
export const MAX_TEXT_CHARS = 150_000;

const TEXT_EXTENSIONS = new Set([
  'txt',
  'md',
  'markdown',
  'csv',
  'tsv',
  'json',
  'yaml',
  'yml',
  'xml',
  'log',
  'ini',
  'env',
  'sql',
  'js',
  'ts',
  'tsx',
  'jsx',
  'css',
  'html',
  'htm',
  'py',
]);

export function formatFileSize(bytes?: number): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function getFileExtension(filename: string): string {
  const clean = filename.trim();
  const idx = clean.lastIndexOf('.');
  if (idx === -1 || idx === clean.length - 1) return '';
  return clean.slice(idx + 1).toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function isTextLikeFile(file: File): boolean {
  const ext = getFileExtension(file.name);
  if (TEXT_EXTENSIONS.has(ext)) return true;
  if (file.type.startsWith('text/')) return true;
  if (
    file.type === 'application/json' ||
    file.type === 'application/xml' ||
    file.type === 'application/javascript'
  ) {
    return true;
  }
  return false;
}

export function inferAssetTypeFromFile(file: File): AssetType {
  const mime = (file.type || '').toLowerCase();
  const ext = getFileExtension(file.name);
  if (mime.startsWith('image/')) return 'ui_screenshot';
  if (mime.startsWith('video/')) return 'screen_recording';
  if (mime.startsWith('audio/')) return 'audio_track';
  if (ext === 'md' || ext === 'markdown' || ext === 'txt') return 'text_note';
  return 'document';
}

export function isSafeHttpUrl(raw: string): boolean {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function normalizeSafeHttpUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^http:\/\//i.test(trimmed)) return null;
  if (!/^https:\/\//i.test(trimmed)) return null;
  return isSafeHttpUrl(trimmed) ? trimmed : null;
}

export function isRenderableImageUrl(url: string, mimeType?: string): boolean {
  if (!url) return false;
  if (url.startsWith('/src/assets/')) return true;
  if (/^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);/i.test(url)) return true;
  if (mimeType && /^image\/(png|jpeg|jpg|webp|gif|svg\+xml)$/i.test(mimeType)) {
    return isSafeHttpUrl(url);
  }
  if (isSafeHttpUrl(url)) {
    try {
      const pathname = new URL(url).pathname.toLowerCase();
      return /\.(png|jpe?g|webp|gif|svg)$/.test(pathname);
    } catch {
      return false;
    }
  }
  return false;
}

export function isRenderableVideoUrl(url: string, mimeType?: string): boolean {
  if (!url) return false;
  if (/^data:video\/(mp4|webm|ogg);/i.test(url)) return true;
  if (mimeType && mimeType.startsWith('video/')) return isSafeHttpUrl(url);
  return false;
}

export function isRenderableAudioUrl(url: string, mimeType?: string): boolean {
  if (!url) return false;
  if (/^data:audio\/(wav|mpeg|mp3|ogg|webm|mp4|aac);/i.test(url)) return true;
  if (mimeType && mimeType.startsWith('audio/')) return isSafeHttpUrl(url);
  return false;
}

export function slugifyTag(input: string): string {
  const normalized = input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  return normalized || 'custom_asset';
}

export function downloadAssetSafely(opts: {
  fileName: string;
  fileUrl?: string;
  textContent?: string;
  mimeType?: string;
}): void {
  const safeName = (opts.fileName || 'social-studio-asset').replace(/[\\/:*?"<>|]+/g, '_');

  if (typeof opts.textContent === 'string' && (!opts.fileUrl || opts.fileUrl.startsWith('inline://'))) {
    const blob = new Blob([opts.textContent], { type: 'text/plain;charset=utf-8' });
    const objectUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objectUrl;
    a.download = safeName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
    return;
  }

  if (opts.fileUrl && opts.fileUrl.startsWith('data:')) {
    const commaIdx = opts.fileUrl.indexOf(',');
    if (commaIdx !== -1) {
      const header = opts.fileUrl.slice(0, commaIdx);
      const payload = opts.fileUrl.slice(commaIdx + 1);
      const isBase64 = /;base64$/i.test(header);
      try {
        const bytes = isBase64
          ? Uint8Array.from(atob(payload), (c) => c.charCodeAt(0))
          : new TextEncoder().encode(decodeURIComponent(payload));
        // Force octet-stream on download so browser never executes active content
        const blob = new Blob([bytes], { type: 'application/octet-stream' });
        const objectUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = objectUrl;
        a.download = safeName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
        return;
      } catch {
        // Fallback below
      }
    }
  }
}

export interface MarkdownBlock {
  type: 'h1' | 'h2' | 'h3' | 'ul' | 'code' | 'quote' | 'p';
  content: string;
  items?: string[];
}

/**
 * Safe, zero-HTML Markdown block parser for previewing .md assets via pure React elements.
 */
export function parseSafeMarkdownBlocks(markdown: string): MarkdownBlock[] {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const blocks: MarkdownBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    if (trimmed.startsWith('```')) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      i++;
      blocks.push({ type: 'code', content: codeLines.join('\n') });
      continue;
    }

    if (trimmed.startsWith('### ')) {
      blocks.push({ type: 'h3', content: trimmed.slice(4) });
      i++;
      continue;
    }
    if (trimmed.startsWith('## ')) {
      blocks.push({ type: 'h2', content: trimmed.slice(3) });
      i++;
      continue;
    }
    if (trimmed.startsWith('# ')) {
      blocks.push({ type: 'h1', content: trimmed.slice(2) });
      i++;
      continue;
    }

    if (trimmed.startsWith('> ')) {
      blocks.push({ type: 'quote', content: trimmed.slice(2) });
      i++;
      continue;
    }

    if (/^[-*+]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*+]\s+/, ''));
        i++;
      }
      blocks.push({ type: 'ul', content: '', items });
      continue;
    }

    const paraLines: string[] = [trimmed];
    i++;
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^(#{1,3}\s+|[-*+]\s+|>\s+|```)/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i].trim());
      i++;
    }
    blocks.push({ type: 'p', content: paraLines.join(' ') });
  }

  return blocks;
}
