import React from 'react';
import { cn } from '@/lib/utils';

interface LoaderProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  fullScreen?: boolean;
  label?: string;
}

const SIZE_CLASSES: Record<NonNullable<LoaderProps['size']>, string> = {
  sm: 'scaly-loader-mark--sm',
  md: 'scaly-loader-mark--md',
  lg: 'scaly-loader-mark--lg',
};

export const Loader: React.FC<LoaderProps> = ({ size = 'md', className = '', fullScreen = false, label }) => {
  const content = (
    <div className={cn('flex flex-col items-center gap-4', className)}>
      <svg
        className={cn('scaly-loader-mark', SIZE_CLASSES[size])}
        viewBox="0 0 56 56"
        aria-hidden="true"
        focusable="false"
      >
        <path className="scaly-loader-track" d="M5 50H51" />
        <g className="scaly-loader-tram">
          <path d="M28 4V9M23 9H33" />
          <rect x="9" y="10" width="38" height="30" rx="6" />
          <path d="M9 28H47" />
          <rect className="scaly-loader-window" x="14" y="16" width="7" height="7" rx="1" />
          <rect className="scaly-loader-window" x="24.5" y="16" width="7" height="7" rx="1" />
          <rect className="scaly-loader-window" x="35" y="16" width="7" height="7" rx="1" />
          <g className="scaly-loader-wheel scaly-loader-wheel--left">
            <circle cx="19" cy="43" r="4" />
            <path d="M19 39V47M15 43H23" />
          </g>
          <g className="scaly-loader-wheel scaly-loader-wheel--right">
            <circle cx="37" cy="43" r="4" />
            <path d="M37 39V47M33 43H41" />
          </g>
        </g>
      </svg>
      {label && <p className="m-0 text-sm font-medium text-muted-foreground">{label}</p>}
    </div>
  );

  return (
    <div
      className={cn(
        'flex w-full flex-1 items-center justify-center p-8',
        fullScreen
          ? 'fixed inset-0 z-50 h-screen min-h-screen bg-[var(--overlay)]'
          : 'min-h-[calc(100dvh-10rem)] max-[1200px]:min-h-[calc(100dvh-3rem)]'
      )}
      role="status"
      aria-live="polite"
      aria-label={label || 'Loading'}
    >
      {content}
    </div>
  );
};
