import { useId, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { cn } from '../../lib/format';

export function Field({ label, hint, error, htmlFor, children, className }) {
  return (
    <div className={cn('w-full', className)}>
      {label && (
        <label htmlFor={htmlFor} className="field-label">
          {label}
        </label>
      )}
      {children}
      {error ? (
        <p className="mt-1.5 text-xs font-medium text-rose-600">{error}</p>
      ) : (
        hint && <p className="mt-1.5 text-xs text-ink-soft">{hint}</p>
      )}
    </div>
  );
}

export function Input({ id, icon: Icon, className, invalid, ...props }) {
  return (
    <div className="relative">
      {Icon && (
        <Icon
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-soft"
          aria-hidden="true"
        />
      )}
      <input
        id={id}
        className={cn(
          'input',
          Icon && 'pl-9',
          invalid && 'border-rose-300 focus:border-rose-400 focus:ring-rose-500/10',
          className,
        )}
        {...props}
      />
    </div>
  );
}

export function PasswordInput({ id, className, invalid, ...props }) {
  const [visible, setVisible] = useState(false);
  const generatedId = useId();
  const inputId = id ?? generatedId;

  return (
    <div className="relative">
      <input
        id={inputId}
        type={visible ? 'text' : 'password'}
        className={cn(
          'input pr-10',
          invalid && 'border-rose-300 focus:border-rose-400 focus:ring-rose-500/10',
          className,
        )}
        {...props}
      />
      <button
        type="button"
        onClick={() => setVisible((value) => !value)}
        className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-ink-soft transition hover:bg-slate-100 hover:text-ink"
        aria-label={visible ? 'Hide password' : 'Show password'}
      >
        {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
}
