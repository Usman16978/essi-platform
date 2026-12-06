import { NavLink } from 'react-router-dom';
import {
  FileText,
  LayoutDashboard,
  MessageSquare,
  PackageSearch,
  PlugZap,
  Settings,
  ShoppingBag,
  Users,
} from 'lucide-react';
import { cn } from '../../lib/format';
import { BrandLockup } from './BrandMark';

export const NAV_SECTIONS = [
  {
    label: 'Workspace',
    items: [
      { to: '/app/overview', label: 'Overview', icon: LayoutDashboard },
      { to: '/app/creators', label: 'Creators', icon: Users },
      { to: '/app/messages', label: 'Messages', icon: MessageSquare },
      { to: '/app/amazon', label: 'Amazon Sync', icon: PlugZap },
    ],
  },
  {
    label: 'Operations',
    items: [
      { to: '/app/templates', label: 'Reply Templates', icon: FileText },
      { to: '/app/samples', label: 'Sample Requests', icon: PackageSearch },
      { to: '/app/sample-orders', label: 'Sample Orders', icon: ShoppingBag },
    ],
  },
];

const PAGE_TITLES = [
  ...NAV_SECTIONS.flatMap((section) => section.items.map((item) => ({ path: item.to, label: item.label }))),
  { path: '/app/amazon', label: 'Amazon Connection' },
  { path: '/app/settings', label: 'Settings' },
];

export function pageTitleFor(pathname) {
  return PAGE_TITLES.find((entry) => pathname.startsWith(entry.path))?.label ?? 'Overview';
}

export function Sidebar({ onNavigate }) {
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center border-b border-line px-5">
        <NavLink to="/app/overview" onClick={onNavigate} aria-label="Overview">
          <BrandLockup />
        </NavLink>
      </div>

      <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-5">
        {NAV_SECTIONS.map((section) => (
          <div key={section.label}>
            <p className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-soft">
              {section.label}
            </p>
            <ul className="space-y-0.5">
              {section.items.map((item) => (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    onClick={onNavigate}
                    className={({ isActive }) =>
                      cn(
                        'group flex items-center gap-3 rounded-lg px-3 py-2 text-[13px] font-medium transition',
                        isActive
                          ? 'bg-brand-50 text-brand-700'
                          : 'text-ink-muted hover:bg-slate-50 hover:text-ink',
                      )
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <item.icon
                          className={cn('h-[18px] w-[18px]', isActive ? 'text-brand-600' : 'text-ink-soft group-hover:text-ink-muted')}
                          strokeWidth={1.9}
                          aria-hidden="true"
                        />
                        <span className="truncate">{item.label}</span>
                        {isActive && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-brand-500" />}
                      </>
                    )}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>

      <div className="border-t border-line p-3">
        <NavLink
          to="/app/settings"
          onClick={onNavigate}
          className={({ isActive }) =>
            cn(
              'group flex items-center gap-3 rounded-lg px-3 py-2 text-[13px] font-medium transition',
              isActive ? 'bg-brand-50 text-brand-700' : 'text-ink-muted hover:bg-slate-50 hover:text-ink',
            )
          }
        >
          <Settings className="h-[18px] w-[18px] text-ink-soft group-hover:text-ink-muted" strokeWidth={1.9} aria-hidden="true" />
          Settings
        </NavLink>
      </div>
    </div>
  );
}
