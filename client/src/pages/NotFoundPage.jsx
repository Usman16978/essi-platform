import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { BrandMark } from '../components/layout/BrandMark';

export default function NotFoundPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 bg-canvas px-6 text-center">
      <BrandMark className="h-11 w-11 text-brand-600" />
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-soft">Error 404</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-ink">This page does not exist</h1>
        <p className="mt-1.5 text-sm text-ink-muted">
          The link may be outdated, or the page no longer exists.
        </p>
      </div>
      <Link
        to="/app/overview"
        className="inline-flex items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-brand-700"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to overview
      </Link>
    </div>
  );
}
