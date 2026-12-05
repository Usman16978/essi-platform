import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ChevronDown, LogOut, Menu, Settings, X } from 'lucide-react';
import { cn } from '../../lib/format';
import { useAuth } from '../../context/AuthContext';
import { Avatar } from '../ui';
import { api } from '../../lib/api';
import { pageTitleFor } from './Sidebar';

export function Topbar({ onOpenMenu }) {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [pendingDrafts, setPendingDrafts] = useState(0);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      try {
        const { data } = await api.get('/overview');
        if (!cancelled) setPendingDrafts(Number(data?.data?.stats?.pendingReplies ?? 0));
      } catch {
        /* ignore - the badge is cosmetic */
      }
    };

    load();
    const timer = setInterval(load, 30_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);
  const menuRef = useRef(null);

  const title = pageTitleFor(location.pathname);

  useEffect(() => {
    if (!menuOpen) return undefined;

    const handlePointer = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) setMenuOpen(false);
    };
    const handleKey = (event) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };

    document.addEventListener('mousedown', handlePointer);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handlePointer);
      document.removeEventListener('keydown', handleKey);
    };
  }, [menuOpen]);

  const handleLogout = async () => {
    setMenuOpen(false);
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-line bg-surface/85 px-4 backdrop-blur sm:px-6 lg:px-8">
      <button
        type="button"
        onClick={onOpenMenu}
        className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-ink-muted transition hover:bg-slate-100 hover:text-ink lg:hidden"
        aria-label="Open navigation"
      >
        <Menu className="h-5 w-5" />
      </button>

      <div className="min-w-0 flex-1">
        <h2 className="truncate text-[15px] font-semibold text-ink">{title}</h2>
      </div>

      {pendingDrafts > 0 && (
        <button
          type="button"
          onClick={() => navigate('/app/messages')}
          className="hidden items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-700 transition hover:bg-amber-100 sm:inline-flex"
        >
          <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
          {pendingDrafts} draft{pendingDrafts === 1 ? '' : 's'} ready
        </button>
      )}

      <div ref={menuRef} className="relative">
        <button
          type="button"
          onClick={() => setMenuOpen((value) => !value)}
          className={cn(
            'flex items-center gap-2 rounded-full border border-transparent py-1 pl-1 pr-2 transition hover:border-line hover:bg-slate-50',
            menuOpen && 'border-line bg-slate-50',
          )}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
        >
          <Avatar name={user?.name ?? ''} size="sm" />
          <span className="hidden text-left leading-tight md:block">
            <span className="block max-w-[160px] truncate text-xs font-semibold text-ink">{user?.name}</span>
            <span className="block text-[10px] font-medium uppercase tracking-wide text-ink-soft">
              {user?.role}
            </span>
          </span>
          <ChevronDown className="h-3.5 w-3.5 text-ink-soft" />
        </button>

        {menuOpen && (
          <div
            role="menu"
            className="absolute right-0 mt-2 w-60 overflow-hidden rounded-xl border border-line bg-surface shadow-pop animate-fade-in"
          >
            <div className="border-b border-line px-4 py-3">
              <p className="truncate text-sm font-semibold text-ink">{user?.name}</p>
              <p className="truncate text-xs text-ink-muted">{user?.email}</p>
            </div>
            <div className="p-1.5">
              <Link
                to="/app/settings"
                onClick={() => setMenuOpen(false)}
                className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-ink-muted transition hover:bg-slate-50 hover:text-ink"
                role="menuitem"
              >
                <Settings className="h-4 w-4" />
                Account settings
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-rose-600 transition hover:bg-rose-50"
                role="menuitem"
              >
                <LogOut className="h-4 w-4" />
                Sign out
              </button>
            </div>
          </div>
        )}
      </div>
    </header>
  );
}

export function MobileSidebar({ open, onClose, children }) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-40 lg:hidden">
      <div className="absolute inset-0 bg-ink/40 backdrop-blur-sm" onClick={onClose} aria-hidden="true" />
      <aside className="absolute inset-y-0 left-0 w-[280px] animate-slide-in bg-surface shadow-pop">
        <button
          type="button"
          onClick={onClose}
          className="absolute right-3 top-3 z-10 inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:bg-slate-100"
          aria-label="Close navigation"
        >
          <X className="h-4 w-4" />
        </button>
        {children}
      </aside>
    </div>
  );
}
