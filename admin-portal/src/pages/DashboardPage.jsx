import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Users, Star, MessageSquare, Clock, Wallet, TrendingUp, Activity, ArrowDownCircle, UserCheck, Bell, Settings,
} from 'lucide-react';
import { PieChart, Pie, Cell, BarChart, Bar, AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import { format } from 'date-fns';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { roleLabel } from '../components/Sidebar';
import { StatCardShimmer, ShimmerBlock } from '../components/Shimmer';

const fmt = (n) => new Intl.NumberFormat('en-IN').format(n || 0);
const fmtRs = (n) => `₹${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(n || 0)}`;

const STATUS_COLORS = {
  completed: '#2BA05A',
  active: '#2F6FEB',
  connecting: '#4CA0F0',
  pending: '#F59E0B',
  queued: '#FBBF24',
  cancelled: '#E53935',
  failed: '#9333EA',
  refunded: '#64748B',
};
const STATUS_BADGE = {
  completed: 'bg-success/15 text-success',
  active: 'bg-brand/15 text-brand',
  connecting: 'bg-brand/15 text-brand',
  pending: 'bg-amber-500/15 text-amber-600',
  queued: 'bg-amber-500/15 text-amber-600',
  cancelled: 'bg-error/15 text-error',
  failed: 'bg-purple-500/15 text-purple-600',
  refunded: 'bg-text-muted/15 text-text-muted',
};

const tooltipStyle = {
  contentStyle: { background: 'rgb(var(--color-card))', border: '1px solid rgb(var(--color-border))', borderRadius: 10 },
  labelStyle: { color: 'rgb(var(--color-text-secondary))' },
};
const axis = { tick: { fill: '#8494AE', fontSize: 11 }, axisLine: false, tickLine: false };

const TONES = {
  brand: { tile: 'bg-brand/10 text-brand', value: 'text-brand' },
  sky: { tile: 'bg-sky-500/10 text-sky-500', value: 'text-sky-500' },
  green: { tile: 'bg-success/10 text-success', value: 'text-success' },
  amber: { tile: 'bg-amber-500/10 text-amber-500', value: 'text-amber-500' },
};

function BigStat({ icon: Icon, label, value, tone, to }) {
  const t = TONES[tone];
  const body = (
    <div className="card h-full p-6 hover:border-brand/40 transition-colors">
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm text-text-secondary">{label}</p>
        <span className={`w-11 h-11 rounded-xl flex items-center justify-center ${t.tile}`}><Icon size={20} /></span>
      </div>
      <p className={`text-4xl font-bold mt-3 ${t.value}`}>{value}</p>
    </div>
  );
  return to ? <Link to={to}>{body}</Link> : body;
}

function SmallStat({ icon: Icon, label, value, sub, to }) {
  const body = (
    <div className="card h-full flex items-center gap-3 py-4 hover:border-brand/40 transition-colors">
      <span className="w-9 h-9 rounded-lg bg-surface-light text-text-secondary flex items-center justify-center shrink-0"><Icon size={17} /></span>
      <div className="min-w-0">
        <p className="text-xs text-text-muted">{label}</p>
        <p className="text-lg font-bold text-text-primary truncate">{value}</p>
        {sub && <p className="text-[11px] text-text-muted">{sub}</p>}
      </div>
    </div>
  );
  return to ? <Link to={to}>{body}</Link> : body;
}

function Panel({ title, action, children, className = '' }) {
  return (
    <div className={`card p-6 ${className}`}>
      <div className="flex items-center justify-between mb-4">
        <h2 className="font-semibold text-text-primary">{title}</h2>
        {action}
      </div>
      {children}
    </div>
  );
}

const Empty = ({ text }) => <p className="text-text-muted text-sm text-center py-16">{text}</p>;

export default function DashboardPage() {
  const { admin, hasPermission } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get('/dashboard').then((r) => setData(r.data.data)).finally(() => setLoading(false));
  }, []);

  const superadmin = admin?.role === 'superadmin';
  const can = (p) => superadmin || hasPermission(p);

  const header = (
    <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4 mb-8">
      <div>
        <h1 className="text-2xl font-bold text-text-primary">Dashboard</h1>
        <p className="text-text-secondary mt-1 flex items-center gap-2 flex-wrap">
          Welcome back{admin?.name ? `, ${admin.name.split(' ')[0]}` : ''} — you are signed in as
          <span className="badge-brand">{roleLabel(admin)}</span>
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {can('professionals') && (
          <Link to="/professionals?status=pending" className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold bg-brand/10 text-brand border border-brand/20 hover:bg-brand/15 transition-colors">
            <UserCheck size={16} /> Review New Professionals
          </Link>
        )}
        {can('notifications') && (
          <Link to="/notifications" className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold bg-brand text-white hover:bg-brand-light transition-colors">
            <Bell size={16} /> Send Notification
          </Link>
        )}
        {can('withdrawals') && (
          <Link to="/withdrawals" className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium border border-border text-text-secondary hover:text-text-primary hover:bg-surface-light transition-colors">
            <ArrowDownCircle size={16} /> Withdrawals
          </Link>
        )}
        {superadmin && (
          <Link to="/settings" className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium border border-border text-text-secondary hover:text-text-primary hover:bg-surface-light transition-colors">
            <Settings size={16} /> Settings
          </Link>
        )}
      </div>
    </div>
  );

  if (loading) return (
    <div className="p-8">
      {header}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-5 mb-6">
        {Array.from({ length: 4 }).map((_, i) => <StatCardShimmer key={i} />)}
      </div>
      <div className="grid lg:grid-cols-2 gap-5">
        {[0, 1].map((i) => <div key={i} className="card"><ShimmerBlock className="h-4 w-48 mb-4" /><ShimmerBlock className="h-[260px] w-full" /></div>)}
      </div>
    </div>
  );
  if (!data) return <div className="p-8">{header}<Empty text="Could not load the dashboard. Please refresh." /></div>;

  const byStatus = (data.consultations_by_status || []).map((s) => ({ name: s.status, value: s.count }));
  const perMonth = data.consultations_per_month || [];
  const dauChart = (data.dau_chart || []).map((d) => ({ date: format(new Date(d.date), 'MMM d'), users: parseInt(d.active_users) }));
  const byCategory = (data.by_category || []).map((c) => ({ name: `${c.icon} ${c.name}`, professionals: c.professionals, consultations: c.consultations }));
  const recent = data.recent_consultations || [];

  return (
    <div className="p-8">
      {header}

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5 mb-5">
        <BigStat icon={Users} label="Total Users" value={fmt(data.total_users)} tone="brand" to={can('users') ? '/users' : undefined} />
        <BigStat icon={Star} label="Active Professionals" value={fmt(data.active_professionals)} tone="sky" to={can('professionals') ? '/professionals' : undefined} />
        <BigStat icon={MessageSquare} label="Total Consultations" value={fmt(data.total_consultations)} tone="green" />
        <BigStat icon={Clock} label="Pending Approval" value={fmt(data.pending_professionals)} tone="amber" to={can('professionals') ? '/professionals' : undefined} />
      </div>

      <div className="grid grid-cols-2 xl:grid-cols-5 gap-5 mb-6">
        <SmallStat icon={TrendingUp} label="Revenue (30 days)" value={fmtRs(data.revenue_this_month)} sub={`${fmtRs(data.total_revenue)} all time`} />
        <SmallStat icon={Wallet} label="Wallet in circulation" value={fmtRs(data.wallet_balance_in_circulation)} />
        <SmallStat icon={ArrowDownCircle} label="Withdrawals to process" value={fmt(data.pending_withdrawals)} to={can('withdrawals') ? '/withdrawals' : undefined} />
        <SmallStat icon={Activity} label="Daily active users" value={fmt(data.dau)} />
        <SmallStat icon={Activity} label="Monthly active users" value={fmt(data.mau)} />
      </div>

      <div className="grid lg:grid-cols-2 gap-5 mb-5">
        <Panel title="Consultations by Status">
          {byStatus.length ? (
            <>
              <ResponsiveContainer width="100%" height={260}>
                <PieChart>
                  <Pie data={byStatus} dataKey="value" nameKey="name" innerRadius={70} outerRadius={110} paddingAngle={2} stroke="none">
                    {byStatus.map((s) => <Cell key={s.name} fill={STATUS_COLORS[s.name] || '#94A3B8'} />)}
                  </Pie>
                  <Tooltip {...tooltipStyle} />
                </PieChart>
              </ResponsiveContainer>
              <div className="flex flex-wrap justify-center gap-x-4 gap-y-1.5 mt-2">
                {byStatus.map((s) => (
                  <span key={s.name} className="flex items-center gap-1.5 text-sm capitalize" style={{ color: STATUS_COLORS[s.name] || '#94A3B8' }}>
                    <span className="w-3 h-3 rounded-sm" style={{ background: STATUS_COLORS[s.name] || '#94A3B8' }} />
                    {s.name} <span className="text-text-muted">({fmt(s.value)})</span>
                  </span>
                ))}
              </div>
            </>
          ) : <Empty text="No consultations yet" />}
        </Panel>

        <Panel title="Consultations per Month">
          <ResponsiveContainer width="100%" height={290}>
            <BarChart data={perMonth} margin={{ top: 5, right: 5, left: -15, bottom: 0 }}>
              <CartesianGrid strokeDasharray="4 4" stroke="#94A3B8" strokeOpacity={0.2} vertical={false} />
              <XAxis dataKey="month" {...axis} />
              <YAxis {...axis} allowDecimals={false} />
              <Tooltip {...tooltipStyle} cursor={{ fill: 'rgba(47,111,235,0.06)' }} />
              <Bar dataKey="consultations" name="Consultations" fill="#2F6FEB" radius={[6, 6, 0, 0]} maxBarSize={56} />
            </BarChart>
          </ResponsiveContainer>
        </Panel>
      </div>

      <div className="grid lg:grid-cols-2 gap-5 mb-5">
        <Panel title="Professionals & Consultations by Category">
          {byCategory.length ? (
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={byCategory} margin={{ bottom: 60, left: -15 }}>
                <XAxis dataKey="name" {...axis} tick={{ fill: '#8494AE', fontSize: 10 }} angle={-35} textAnchor="end" interval={0} />
                <YAxis {...axis} allowDecimals={false} />
                <Tooltip {...tooltipStyle} cursor={{ fill: 'rgba(47,111,235,0.06)' }} />
                <Bar dataKey="professionals" name="Professionals" fill="#2F6FEB" radius={[4, 4, 0, 0]} />
                <Bar dataKey="consultations" name="Consultations" fill="#F59E0B" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : <Empty text="No categories yet" />}
        </Panel>

        <Panel title="Daily Active Users — Last 30 Days">
          {dauChart.length ? (
            <ResponsiveContainer width="100%" height={280}>
              <AreaChart data={dauChart} margin={{ left: -15 }}>
                <defs>
                  <linearGradient id="dau" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2F6FEB" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#2F6FEB" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="4 4" stroke="#94A3B8" strokeOpacity={0.2} vertical={false} />
                <XAxis dataKey="date" {...axis} />
                <YAxis {...axis} allowDecimals={false} />
                <Tooltip {...tooltipStyle} itemStyle={{ color: '#2F6FEB' }} />
                <Area type="monotone" dataKey="users" name="Active users" stroke="#2F6FEB" strokeWidth={2} fill="url(#dau)" />
              </AreaChart>
            </ResponsiveContainer>
          ) : <Empty text="No activity data yet" />}
        </Panel>
      </div>

      <div className="card p-0 overflow-hidden">
        <div className="flex items-center justify-between px-6 py-5">
          <h2 className="font-semibold text-text-primary">Recent Consultations</h2>
          {can('transactions') && (
            <Link to="/transactions" className="px-4 py-2 rounded-xl text-sm border border-border text-text-secondary hover:text-text-primary hover:bg-surface-light transition-colors">
              View transactions
            </Link>
          )}
        </div>
        {recent.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-surface-light/60 border-y border-border text-left text-[11px] uppercase tracking-[0.12em] text-text-muted">
                  <th className="px-6 py-3 font-semibold">Client</th>
                  <th className="px-6 py-3 font-semibold">Professional</th>
                  <th className="px-6 py-3 font-semibold">Type</th>
                  <th className="px-6 py-3 font-semibold">Status</th>
                  <th className="px-6 py-3 font-semibold">Date</th>
                  <th className="px-6 py-3 font-semibold text-right">Amount</th>
                </tr>
              </thead>
              <tbody>
                {recent.map((c) => (
                  <tr key={c.id} className="border-b border-divider last:border-0 hover:bg-surface-light/40">
                    <td className="px-6 py-4 font-medium text-text-primary">{c.user_name || '—'}</td>
                    <td className="px-6 py-4 text-text-secondary">{c.professional_name || '—'}</td>
                    <td className="px-6 py-4 text-text-secondary capitalize">{c.type === 'voice' ? 'Call' : c.type}</td>
                    <td className="px-6 py-4">
                      <span className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold capitalize ${STATUS_BADGE[c.status] || 'bg-surface-light text-text-secondary'}`}>{c.status}</span>
                    </td>
                    <td className="px-6 py-4 text-text-secondary whitespace-nowrap">{format(new Date(c.created_at), 'dd MMM yyyy, h:mm a')}</td>
                    <td className="px-6 py-4 text-right font-medium text-text-primary">{c.total_amount > 0 ? fmtRs(c.total_amount) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty text="No consultations yet" />}
      </div>
    </div>
  );
}
