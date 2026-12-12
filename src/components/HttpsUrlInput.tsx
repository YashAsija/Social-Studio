import React, { useState } from 'react';
import { Lock } from 'lucide-react';

interface HttpsUrlInputProps {
  value: string;
  onChange: (fullHttpsUrl: string) => void;
  placeholder?: string;
  size?: 'sm' | 'md';
  onEnter?: () => void;
  onInsecureAttempt?: (message: string) => void;
  className?: string;
  inputClassName?: string;
  disabled?: boolean;
  ariaLabel?: string;
}

const HTTPS_PREFIX = 'https://';

/**
 * Locked HTTPS URL input where `https://` is permanently pre-filled and unremovable.
 * - Users type or paste only the domain/path after `https://`.
 * - Pasting an `https://` URL automatically strips the redundant prefix.
 * - Pasting or typing `http://` (or non-HTTPS protocols like `javascript:`, `ftp:`, `data:`)
 *   is blocked with an inline security warning.
 * - Emits `""` when empty and `"https://<path>"` whenever the user enters a link.
 */
export const HttpsUrlInput: React.FC<HttpsUrlInputProps> = ({
  value,
  onChange,
  placeholder = 'yourbrand.com',
  size = 'md',
  onEnter,
  onInsecureAttempt,
  className = '',
  inputClassName = '',
  disabled = false,
  ariaLabel = 'HTTPS website URL',
}) => {
  const [blockedMsg, setBlockedMsg] = useState<string | null>(null);

  const displaySuffix = value.replace(/^https:\/\//i, '');

  const handleSuffixChange = (rawInput: string) => {
    const trimmedStart = rawInput.trimStart();

    if (/^http:\/\//i.test(trimmedStart)) {
      const msg = 'Insecure http:// links are blocked. Only https:// URLs are allowed.';
      setBlockedMsg(msg);
      onInsecureAttempt?.(msg);
      return;
    }

    if (/^(javascript|data|vbscript|file|ftp):/i.test(trimmedStart)) {
      const msg = 'Only secure https:// website links are allowed.';
      setBlockedMsg(msg);
      onInsecureAttempt?.(msg);
      return;
    }

    setBlockedMsg(null);
    // Strip any pasted https:// so the prefix is never duplicated
    const cleanSuffix = trimmedStart.replace(/^https:\/\//i, '');
    if (!cleanSuffix.trim()) {
      onChange('');
      return;
    }
    onChange(`${HTTPS_PREFIX}${cleanSuffix}`);
  };

  const prefixPadding = size === 'sm' ? 'px-2.5 py-1.5 text-xs' : 'px-3 py-2 text-xs sm:text-sm';
  const inputPadding = size === 'sm' ? 'px-2.5 py-1.5 text-xs' : 'px-3 py-2 text-sm';

  return (
    <div className={className}>
      <div
        className={`flex items-stretch rounded-lg border bg-white overflow-hidden transition-colors focus-within:ring-2 ${
          blockedMsg
            ? 'border-amber-400 focus-within:border-amber-500 focus-within:ring-amber-200'
            : 'border-slate-300 focus-within:border-[#2563EB] focus-within:ring-[#2563EB]/25'
        } ${disabled ? 'opacity-60' : ''}`}
      >
        <span
          aria-hidden="true"
          title="HTTPS is locked and required"
          className={`inline-flex items-center gap-1 select-none shrink-0 bg-slate-50 border-r border-slate-200 font-mono font-semibold text-emerald-700 ${prefixPadding}`}
        >
          <Lock className="w-3 h-3 shrink-0" />
          <span>https://</span>
        </span>

        <input
          type="text"
          inputMode="url"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          disabled={disabled}
          aria-label={ariaLabel}
          value={displaySuffix}
          onChange={(e) => handleSuffixChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && onEnter) {
              e.preventDefault();
              onEnter();
            }
          }}
          placeholder={placeholder.replace(/^https?:\/\//i, '')}
          className={`flex-1 min-w-0 bg-white text-[#0B132B] placeholder:text-slate-400 focus:outline-none ${inputPadding} ${inputClassName}`}
        />
      </div>

      {blockedMsg && (
        <p role="alert" className="mt-1 text-[11px] font-medium text-amber-700">
          {blockedMsg}
        </p>
      )}
    </div>
  );
};
