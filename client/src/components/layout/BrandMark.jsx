import { cn } from '../../lib/format';

/**
 * Product mark. Original geometry - intentionally not derived from any
 * third-party brand assets.
 */
export function BrandMark({ className }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={cn('h-8 w-8', className)}
    >
      <rect width="32" height="32" rx="9" fill="currentColor" />
      <path d="M10 9.5h12M10 16h9M10 22.5h6" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="22.5" cy="21.5" r="2.5" fill="#A6ABFF" />
    </svg>
  );
}

export function BrandLockup({ compact = false }) {
  return (
    <div className="flex items-center gap-2.5">
      <BrandMark className="h-9 w-9 text-brand-600" />
      {!compact && (
        <div className="leading-tight">
          <p className="text-[15px] font-semibold tracking-tight text-ink">ACC Automation</p>
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-ink-soft">Creator ops</p>
        </div>
      )}
    </div>
  );
}
