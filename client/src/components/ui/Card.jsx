import { cn } from '../../lib/format';

export function Card({ className, children, ...props }) {
  return (
    <section className={cn('card', className)} {...props}>
      {children}
    </section>
  );
}

export function CardHeader({ title, subtitle, action, className }) {
  return (
    <header className={cn('card-header', className)}>
      <div className="min-w-0">
        <h2 className="section-title">{title}</h2>
        {subtitle && <p className="section-subtitle mt-0.5">{subtitle}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </header>
  );
}

export function CardBody({ className, children }) {
  return <div className={cn('px-5 py-4', className)}>{children}</div>;
}

export function CardFooter({ className, children }) {
  return (
    <div className={cn('flex items-center justify-between border-t border-line px-5 py-3', className)}>
      {children}
    </div>
  );
}
