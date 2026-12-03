import React from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, Users, Star, Layers, Wallet, Bell, LogOut, ArrowDownCircle, MessageSquare, UserCheck, Gift,
  ShieldCheck, ShieldAlert, ScrollText, Inbox, TicketPercent, CalendarClock, Settings,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { useLogo } from '../lib/theme';

// permission: null = superadmin only
const GROUPS = [
  {
    heading: 'Operations',
    items: [
      { to: '/',                   icon: LayoutDashboard, label: 'Dashboard',          permission: 'dashboard', end: true },
      { to: '/users',              icon: Users,           label: 'Users',              permission: 'users' },
      { to: '/professionals',      icon: Star,            label: 'Professionals',      permission: 'professionals' },
      { to: '/hirings',            icon: UserCheck,       label: 'Applications',       permission: 'hirings' },
      { to: '/agent-messages',     icon: Inbox,           label: 'Applicant Messages', permission: 'hirings' },
      { to: '/scheduled-sessions', icon: CalendarClock,   label: 'Advance Sessions',   permission: 'scheduled_sessions' },
      { to: '/community',          icon: MessageSquare,   label: 'Community',          permission: 'community' },
      { to: '/notifications',      icon: Bell,            label: 'Notifications',      permission: 'notifications' },
    ],
  },
  {
    heading: 'Finance',
    items: [
      { to: '/transactions',    icon: Wallet,          label: 'Transactions',     permission: 'transactions' },
      { to: '/withdrawals',     icon: ArrowDownCircle, label: 'Withdrawals',      permission: 'withdrawals' },
      { to: '/recharge-offers', icon: Gift,            label: 'Recharge Offers',  permission: 'recharge_offers' },
      { to: '/coupons',         icon: TicketPercent,   label: 'Coupons & Offers', permission: 'coupons' },
    ],
  },
  {
    heading: 'Safety & Config',
    items: [
      { to: '/violators',  icon: ShieldAlert, label: 'Rule Violators', permission: 'moderation' },
      { to: '/categories', icon: Layers,      label: 'Categories',     permission: 'categories' },
      { to: '/sub-admins', icon: ShieldCheck, label: 'Sub-admins',     permission: null },
      { to: '/audit-logs', icon: ScrollText,  label: 'Audit Log',      permission: null },
      { to: '/settings',   icon: Settings,    label: 'Settings',       permission: null },
    ],
  },
];

export const roleLabel = (admin) => (admin?.role === 'superadmin' ? 'Super Admin' : 'Sub-admin');

export default function Sidebar() {
  const { admin, logout, hasPermission } = useAuth();
  const navigate = useNavigate();
  const logo = useLogo();
  // The sidebar is always dark, so it always takes the white wordmark
  const whiteLogo = logo.replace(/logo\.png$/, 'logo-white.png');

  const handleLogout = () => {
    logout();
    toast.success('Logged out');
    navigate('/login');
  };

  const allowed = (item) => (item.permission === null ? admin?.role === 'superadmin' : hasPermission(item.permission));

  return (
    <aside className="admin-sidebar w-64 h-screen sticky top-0 flex flex-col shrink-0 text-white">
      <div className="h-16 px-5 flex items-center border-b border-white/10 shrink-0">
        <img src={whiteLogo} alt="CounselA" width="520" height="154" className="h-9 w-auto" />
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label="Admin">
        {GROUPS.map((group) => {
          const items = group.items.filter(allowed);
          if (!items.length) return null;
          return (
            <div key={group.heading} className="mb-5">
              <p className="px-3 mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-white/40">{group.heading}</p>
              <div className="space-y-0.5">
                {items.map(({ to, icon: Icon, label, end }) => (
                  <NavLink
                    key={to}
                    to={to}
                    end={end}
                    className={({ isActive }) =>
                      `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                        isActive ? 'bg-brand text-white shadow-lg shadow-brand/25' : 'text-white/70 hover:text-white hover:bg-white/10'
                      }`
                    }
                  >
                    <Icon size={17} />
                    {label}
                  </NavLink>
                ))}
              </div>
            </div>
          );
        })}
      </nav>

      <div className="px-5 py-4 border-t border-white/10 shrink-0">
        <p className="text-xs text-white/50">{roleLabel(admin)}</p>
        <p className="text-sm font-medium text-white truncate">{admin?.name}</p>
        <p className="text-xs text-white/50 truncate mb-2">{admin?.email}</p>
        <button onClick={handleLogout} className="flex items-center gap-2 text-sm font-medium text-red-400 hover:text-red-300 transition-colors">
          <LogOut size={15} /> Sign out
        </button>
      </div>
    </aside>
  );
}
