import { avatarTone, cn, initials } from '../../lib/format';

const SIZES = {
  sm: 'h-7 w-7 text-[10px]',
  md: 'h-9 w-9 text-xs',
  lg: 'h-12 w-12 text-sm',
};

export function Avatar({ name = '', size = 'md', className }) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 select-none items-center justify-center rounded-full font-semibold ring-1 ring-inset ring-black/5',
        SIZES[size],
        avatarTone(name),
        className,
      )}
      aria-hidden="true"
    >
      {initials(name) || '?'}
    </span>
  );
}
