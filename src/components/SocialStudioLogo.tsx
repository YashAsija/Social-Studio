import React, { useId } from 'react';

interface SocialStudioLogoProps {
  size?: 'sm' | 'md' | 'lg';
  variant?: 'light' | 'dark';
  iconOnly?: boolean;
  subtitle?: string;
  className?: string;
}

export const SocialStudioLogo: React.FC<SocialStudioLogoProps> = ({
  size = 'md',
  variant = 'light',
  iconOnly = false,
  subtitle,
  className = '',
}) => {
  const gradId = useId();
  const iconDims = size === 'sm' ? 32 : size === 'lg' ? 46 : 36;
  const titleClass =
    size === 'sm'
      ? 'text-base'
      : size === 'lg'
        ? 'text-2xl'
        : 'text-lg';
  const textColor = variant === 'dark' ? 'text-white' : 'text-[#0B132B]';
  const subColor = variant === 'dark' ? 'text-slate-400' : 'text-slate-500';

  return (
    <div className={`inline-flex items-center gap-2.5 select-none ${className}`.trim()}>
      <svg
        width={iconDims}
        height={iconDims}
        viewBox="0 0 44 44"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <defs>
          <linearGradient id={gradId} x1="4" y1="2" x2="40" y2="42" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#2563EB" />
            <stop offset="60%" stopColor="#1D4ED8" />
            <stop offset="100%" stopColor="#0B132B" />
          </linearGradient>
        </defs>
        <rect x="2" y="2" width="40" height="40" rx="11" fill={`url(#${gradId})`} />
        {/* Layered Studio Viewport Frames */}
        <rect
          x="9.5"
          y="10.5"
          width="17"
          height="23"
          rx="4"
          stroke="#FFFFFF"
          strokeWidth="2.2"
          fill="rgba(255,255,255,0.08)"
        />
        {/* Play / Broadcast Triangle inside primary frame */}
        <path
          d="M15.8 18.2L21.8 22L15.8 25.8V18.2Z"
          fill="#FFFFFF"
        />
        {/* Right-hand multi-channel content bars */}
        <rect x="30" y="12.5" width="4.5" height="6.5" rx="2.25" fill="#93C5FD" />
        <rect x="30" y="21.5" width="4.5" height="10" rx="2.25" fill="#FFFFFF" />
      </svg>

      {!iconOnly && (
        <div className="flex flex-col leading-none">
          <span
            className={`font-display font-bold tracking-tight ${titleClass} ${textColor}`}
          >
            Social<span className="text-[#2563EB]">Studio</span>
          </span>
          {subtitle && (
            <span className={`text-[11px] font-medium mt-0.5 ${subColor}`}>
              {subtitle}
            </span>
          )}
        </div>
      )}
    </div>
  );
};
