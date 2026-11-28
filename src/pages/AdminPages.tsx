import React, { useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Crown,
  Download,
  Megaphone,
  RefreshCw,
  Search,
  Settings,
  Signal,
  Users,
  Wallet,
} from 'lucide-react';
import { useUser } from '@clerk/react';
import { ProRequestsAdminPanel } from '../components/ProRequestsAdminPanel.tsx';
import {
  AdminSignalRowActions,
  SignalEditModal,
  SignalsAdminManager,
} from '../components/SignalsAdminManager.tsx';
import { useApp } from '../contexts/AppContext.tsx';
import { apiFetch, isEndpointUnavailableError } from '../lib/api.ts';
import { formatPrice, formatTimestamp } from '../lib/formatters.ts';
import {
  adminActivateProByEmail,
  adminDeactivateProByEmail,
  adminRenewProByEmail,
  fetchAdminProSubscribers,
  fetchPlansConfig,
} from '../lib/proService.ts';
import { fetchAllSignals, type SignalWithLive } from '../lib/signalsService.ts';
import type {
  AppConfig,
  ProPaymentRequest,
  ProPlanCycle,
  ProSubscriptionRecord,
  UserProfile,
} from '../types/trading.ts';

function AdminGuard({ children }: { children: React.ReactNode }) {
  const { language, navigate } = useApp();
  const { user: clerkUser, isLoaded: clerkLoaded, isSignedIn } = useUser();
  const hasAdminRole = Boolean(
    clerkLoaded && isSignedIn && clerkUser?.publicMetadata?.role === 'admin',
  );

  useEffect(() => {
    if (clerkLoaded && !hasAdminRole) {
      navigate('/');
    }
  }, [clerkLoaded, hasAdminRole, navigate]);

  if (!clerkLoaded) {
    return null;
  }

  if (!hasAdminRole) {
    return (
      <div className="max-w-md mx-auto my-12 bg-[#0D131F] border border-[#EF4444]/35 rounded-2xl p-6 text-center space-y-3">
        <div className="text-base font-bold text-[#FCA5A5]">
          {language === 'ar' ? 'غير مصرح لك بالوصول' : 'Unauthorized Access'}
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

export function AdminDashboardPage() {
  const { language, t, navigate } = useApp();
  const isAr = language === 'ar';

  const [data, setData] = useState<{
    stats: {
      totalUsers: number;
      activeUsers: number;
      activeLast24h: number;
      newRegistrations7d: number;
      aiAnalyses24h: number;
      aiAnalyses30d: number;
      failedAuthAttemptsRecent: number;
      totalSignals: number;
    };
    apiHealth: {
      binance: { ok: boolean; wsConnected: boolean; pairCount: number };
      geminiConfigured: boolean;
      checkedAt: string;
    };
    recentAuthFailures: Array<{ emailHash?: string; reason?: string; ip?: string; createdAt?: string }>;
  } | null>(null);
  const [auditLogs, setAuditLogs] = useState<Array<{ id: string; adminUid: string; action: string; targetId: string; createdAt: string }>>([]);
  const [activeTab, setActiveTab] = useState<'requests' | 'overview'>('requests');
  const [proRequests, setProRequests] = useState<ProPaymentRequest[]>([]);
  const [proSubscribers, setProSubscribers] = useState<ProSubscriptionRecord[]>([]);
  const [proLoading, setProLoading] = useState(false);
  const [proNotice, setProNotice] = useState<string | null>(null);
  const [proError, setProError] = useState<string | null>(null);

  const loadProOverview = () => {
    setProLoading(true);
    fetchAdminProSubscribers()
      .then((res) => {
        setProRequests(res.requests);
        setProSubscribers(res.subscribers);
      })
      .catch(() => {})
      .finally(() => setProLoading(false));
  };

  useEffect(() => {
    apiFetch<NonNullable<typeof data>>('/api/admin/overview').then(setData).catch(() => {});
    apiFetch<{ logs: typeof auditLogs }>('/api/admin/audit-logs')
      .then((res) => setAuditLogs(res.logs || []))
      .catch(() => {});
    loadProOverview();
  }, []);

  const pendingRequestsCount = proRequests.filter((r) => r.status === 'PENDING').length;

  const handleExport = async () => {
    try {
      const res = await apiFetch<Record<string, unknown>>('/api/admin/export');
      const blob = new Blob([JSON.stringify(res, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `mourtrading-report-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      if (isEndpointUnavailableError(err)) {
        const localExport = {
          exportedAt: new Date().toISOString(),
          mode: 'local_fallback',
          proRequests,
          proSubscribers,
        };
        const blob = new Blob([JSON.stringify(localExport, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `mourtrading-report-${new Date().toISOString().slice(0, 10)}.json`;
        a.click();
        URL.revokeObjectURL(url);
      } else {
        setProError(err instanceof Error ? err.message : 'Export failed');
      }
    }
  };

  return (
    <AdminGuard>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="text-2xl font-bold text-[#F8FAFC]">{t.nav.admin}</h1>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => navigate('/admin/users')}
              className="px-3 py-2 rounded-xl bg-[#10B981]/12 border border-[#10B981]/35 text-xs font-bold text-[#10B981] cursor-pointer"
            >
              {isAr ? 'تفعيل خطط Pro والمستخدمين' : t.nav.adminUsers}
            </button>
            <button
              onClick={() => navigate('/admin/signals')}
              className="px-3 py-2 rounded-xl bg-[#0D131F] border border-white/12 text-xs text-slate-200 cursor-pointer"
            >
              {isAr ? 'لوحة تحكم الإشارات' : t.nav.adminSignals}
            </button>
            <button
              onClick={() => navigate('/admin/settings')}
              className="px-3 py-2 rounded-xl bg-[#0D131F] border border-white/12 text-xs text-slate-200 cursor-pointer"
            >
              {t.nav.adminSettings}
            </button>
            <button
              onClick={handleExport}
              className="px-3 py-2 rounded-xl bg-[#D4AF37] text-[#070A0F] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isAr ? 'تصدير التقرير' : 'Export Report'}</span>
            </button>
          </div>
        </div>

        {/* Owner Dashboard Tabs */}
        <div className="flex flex-wrap items-center gap-2 border-b border-white/10 pb-3">
          <button
            type="button"
            onClick={() => setActiveTab('requests')}
            className={`px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition-colors ${
              activeTab === 'requests'
                ? 'bg-[#D4AF37] text-[#070A0F]'
                : 'bg-[#0D131F] border border-white/12 text-slate-300 hover:text-white'
            }`}
          >
            <Wallet className="w-4 h-4" />
            <span>{isAr ? 'طلبات اشتراك Pro' : 'Pro Subscription Requests'}</span>
            <span
              className={`px-2 py-0.5 rounded-md font-mono-num text-[11px] font-bold ${
                activeTab === 'requests'
                  ? 'bg-[#070A0F]/20 text-[#070A0F]'
                  : pendingRequestsCount > 0
                    ? 'bg-[#D4AF37] text-[#070A0F]'
                    : 'bg-white/10 text-slate-300'
              }`}
            >
              {pendingRequestsCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className={`px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition-colors ${
              activeTab === 'overview'
                ? 'bg-[#D4AF37] text-[#070A0F]'
                : 'bg-[#0D131F] border border-white/12 text-slate-300 hover:text-white'
            }`}
          >
            <Activity className="w-4 h-4" />
            <span>{isAr ? 'نظرة عامة وإحصائيات النظام' : 'System Overview & Logs'}</span>
          </button>
        </div>

        {activeTab === 'requests' ? (
          <div className="space-y-4">
            {proError && (
              <div className="text-xs text-[#FCA5A5] bg-[#EF4444]/12 border border-[#EF4444]/35 rounded-xl px-3.5 py-2.5">
                {proError}
              </div>
            )}
            {proNotice && (
              <div className="text-xs text-[#10B981] bg-[#10B981]/12 border border-[#10B981]/35 rounded-xl px-3.5 py-2.5 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{proNotice}</span>
              </div>
            )}

            <ProRequestsAdminPanel
              requests={proRequests}
              busy={proLoading}
              onRefresh={loadProOverview}
              onChanged={(msg) => {
                setProError(null);
                if (msg) setProNotice(msg);
                loadProOverview();
              }}
              onError={(err) => setProError(err)}
            />

            <div className="bg-[#0D131F] border border-white/10 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="text-slate-300">
                {isAr
                  ? `المشتركون النشطون حالياً: ${proSubscribers.filter((s) => s.isPro).length} • هل تريد تفعيل بريد إلكتروني يدوياً مباشرة؟`
                  : `Active Pro subscribers: ${proSubscribers.filter((s) => s.isPro).length} • Need direct manual email activation?`}
              </div>
              <button
                type="button"
                onClick={() => navigate('/admin/users')}
                className="px-4 py-2 rounded-xl bg-[#D4AF37]/15 border border-[#D4AF37]/40 text-[#E5C158] font-bold cursor-pointer"
              >
                {isAr ? 'فتح التفعيل اليدوي بالبريد وقائمة المشتركين' : 'Open Manual Email Activation'}
              </button>
            </div>
          </div>
        ) : (
          data && (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 font-mono-num">
                {[
                  { label: isAr ? 'إجمالي الحسابات' : 'Total Accounts', val: data.stats.totalUsers },
                  { label: isAr ? 'المستخدمون النشطون' : 'Active Users', val: data.stats.activeUsers },
                  { label: isAr ? 'تسجيلات جديدة (7 أيام)' : 'New Users (7d)', val: data.stats.newRegistrations7d },
                  { label: isAr ? 'تحليلات AI (24س / 30ي)' : 'AI Usage (24h / 30d)', val: `${data.stats.aiAnalyses24h} / ${data.stats.aiAnalyses30d}` },
                  { label: isAr ? 'طلبات Pro قيد المراجعة' : 'Pending Pro Requests', val: pendingRequestsCount },
                  { label: isAr ? 'إجمالي الإشارات' : 'Total Signals', val: data.stats.totalSignals },
                  { label: 'Binance WS', val: data.apiHealth.binance.wsConnected ? 'CONNECTED' : 'RECONNECTING' },
                  { label: 'Gemini AI', val: data.apiHealth.geminiConfigured ? 'READY' : 'OFF' },
                ].map((kpi, i) => (
                  <div key={i} className="bg-[#0D131F] border border-white/10 rounded-xl p-4">
                    <div className="text-xs text-slate-400">{kpi.label}</div>
                    <div className="text-xl font-bold text-[#F8FAFC] mt-1">{kpi.val}</div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-[#0D131F] border border-white/10 rounded-xl p-5 space-y-3">
                  <h2 className="text-sm font-bold text-[#F8FAFC] flex items-center gap-2">
                    <Activity className="w-4 h-4 text-[#D4AF37]" />
                    <span>{isAr ? 'سجل التدقيق الإداري' : 'Administrator Audit Trail'}</span>
                  </h2>
                  <div className="divide-y divide-white/6 text-xs font-mono-num max-h-72 overflow-y-auto">
                    {auditLogs.map((log) => (
                      <div key={log.id} className="py-2 flex justify-between gap-3">
                        <span className="text-[#E5C158]">{log.action}</span>
                        <span className="text-slate-400 truncate">{log.targetId}</span>
                        <span className="text-slate-500">{formatTimestamp(log.createdAt, language)}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="bg-[#0D131F] border border-white/10 rounded-xl p-5 space-y-3">
                  <h2 className="text-sm font-bold text-[#F8FAFC]">
                    {isAr ? 'محاولات المصادقة الفاشلة الأخيرة' : 'Recent Failed Auth Attempts'}
                  </h2>
                  <div className="divide-y divide-white/6 text-xs font-mono-num max-h-72 overflow-y-auto">
                    {data.recentAuthFailures.map((f, idx) => (
                      <div key={idx} className="py-2 flex justify-between gap-2">
                        <span className="text-[#EF4444] truncate">{f.reason}</span>
                        <span className="text-slate-500 shrink-0">{formatTimestamp(f.createdAt, language)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </>
          )
        )}
      </div>
    </AdminGuard>
  );
}

export function AdminUsersPage() {
  const { language, t, user: currentUser, refreshSession } = useApp();
  const isAr = language === 'ar';

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [q, setQ] = useState('');

  // Email-based Pro Activation state
  const [proEmail, setProEmail] = useState('');
  const [proCycle, setProCycle] = useState<ProPlanCycle>('monthly');
  const [proNote, setProNote] = useState('');
  const [proBusy, setProBusy] = useState(false);
  const [proNotice, setProNotice] = useState<string | null>(null);
  const [proError, setProError] = useState<string | null>(null);
  const [subscribers, setSubscribers] = useState<ProSubscriptionRecord[]>([]);
  const [paymentRequests, setPaymentRequests] = useState<ProPaymentRequest[]>([]);

  const loadUsers = (queryStr = '') => {
    apiFetch<{ users: UserProfile[] }>(`/api/admin/users?q=${encodeURIComponent(queryStr)}`)
      .then((res) => setUsers(res.users || []))
      .catch(() => {});
  };

  const loadProData = () => {
    fetchAdminProSubscribers()
      .then((res) => {
        setSubscribers(res.subscribers);
        setPaymentRequests(res.requests);
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadUsers();
    loadProData();
  }, []);

  const updateUser = async (
    uid: string,
    patch: { status?: 'active' | 'suspended'; plan?: 'free' | 'pro'; role?: 'user' | 'admin' },
  ) => {
    setProError(null);
    try {
      const res = await apiFetch<{ user: UserProfile }>(`/api/admin/users/${uid}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      setUsers((prev) => prev.map((u) => (u.uid === uid ? res.user : u)));
      loadProData();
    } catch (err) {
      if (isEndpointUnavailableError(err)) {
        setProError(
          isAr
            ? 'خدمة الخادم غير متاحة حالياً؛ استخدم نموذج التفعيل بالبريد الإلكتروني أعلاه لتفعيل أو إلغاء Pro فوراً.'
            : 'Server API unavailable; please use the Email Pro Activation form above.',
        );
      } else {
        setProError(err instanceof Error ? err.message : 'Failed to update user');
      }
    }
  };

  const handleActivateProByEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setProError(null);
    setProNotice(null);
    const cleaned = proEmail.trim().toLowerCase();
    if (!cleaned || !cleaned.includes('@')) {
      setProError(isAr ? 'يرجى إدخال بريد إلكتروني صحيح.' : 'Please enter a valid email.');
      return;
    }
    setProBusy(true);
    try {
      const res = await adminActivateProByEmail({
        email: cleaned,
        cycle: proCycle,
        note: proNote,
      });
      setProEmail('');
      setProNote('');
      loadProData();
      loadUsers(q);
      if (currentUser?.email.toLowerCase() === cleaned) {
        await refreshSession();
      }
      setProNotice(
        isAr
          ? `تم تفعيل باقة Pro للبريد ${res.subscriber.email} بنجاح${res.clerkSynced ? ' وتم تحديث بيانات Clerk.' : '.'}`
          : `Pro activated for ${res.subscriber.email}${res.clerkSynced ? ' and synced with Clerk.' : '.'}`,
      );
    } catch (err) {
      setProError(err instanceof Error ? err.message : 'Failed to activate Pro');
    } finally {
      setProBusy(false);
    }
  };

  const handleRenew = async (email: string, cycle: ProPlanCycle) => {
    setProBusy(true);
    setProError(null);
    try {
      await adminRenewProByEmail({ email, cycle });
      loadProData();
      loadUsers(q);
      setProNotice(
        isAr ? `تم تجديد اشتراك Pro للبريد ${email}.` : `Pro subscription renewed for ${email}.`,
      );
    } catch (err) {
      setProError(err instanceof Error ? err.message : 'Failed to renew');
    } finally {
      setProBusy(false);
    }
  };

  const handleDeactivate = async (email: string) => {
    setProBusy(true);
    setProError(null);
    try {
      await adminDeactivateProByEmail(email);
      loadProData();
      loadUsers(q);
      if (currentUser?.email.toLowerCase() === email.toLowerCase()) {
        await refreshSession();
      }
      setProNotice(
        isAr ? `تم إلغاء تفعيل Pro للبريد ${email}.` : `Pro deactivated for ${email}.`,
      );
    } catch (err) {
      setProError(err instanceof Error ? err.message : 'Failed to deactivate');
    } finally {
      setProBusy(false);
    }
  };

  return (
    <AdminGuard>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="text-2xl font-bold text-[#F8FAFC] flex items-center gap-2">
            <Users className="w-6 h-6 text-[#D4AF37]" />
            <span>{t.nav.adminUsers}</span>
          </h1>
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-500 absolute top-1/2 -translate-y-1/2 start-3" />
              <input
                type="text"
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  loadUsers(e.target.value);
                }}
                placeholder={isAr ? 'بحث بالبريد أو UID...' : 'Search email or UID...'}
                className="min-h-[40px] ps-9 pe-3 rounded-xl bg-[#0D131F] border border-white/12 text-xs text-[#F8FAFC]"
              />
            </div>
          </div>
        </div>

        {/* Dedicated Pro Activation Section by Email */}
        <div className="bg-[#0D131F] border border-[#D4AF37]/35 rounded-2xl p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/8 pb-3">
            <div>
              <h2 className="text-base font-bold text-[#F8FAFC] flex items-center gap-2">
                <Crown className="w-5 h-5 text-[#D4AF37]" />
                <span>{isAr ? 'تفعيل خطط Pro للمستخدمين' : 'Activate Pro Plans for Users'}</span>
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                {isAr
                  ? 'أدخل البريد الإلكتروني للمشترك الذي أتم الدفع عبر المحفظة الإلكترونية واختر المدة لتفعيل Pro فوراً وربطه بحسابه.'
                  : 'Enter subscriber email and plan duration to activate Pro (isPro: true) immediately and sync with Clerk.'}
              </p>
            </div>
          </div>

          <form onSubmit={handleActivateProByEmail} className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
            <div className="sm:col-span-2">
              <label className="block text-[11px] text-slate-400 mb-1">
                {isAr ? 'البريد الإلكتروني للمشترك *' : 'Subscriber Email *'}
              </label>
              <input
                type="email"
                required
                dir="ltr"
                value={proEmail}
                onChange={(e) => setProEmail(e.target.value)}
                placeholder="subscriber@example.com"
                className="w-full min-h-[40px] px-3 rounded-xl bg-[#070A0F] border border-white/12 text-xs text-[#F8FAFC]"
              />
            </div>

            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                {isAr ? 'مدة الخطة' : 'Plan Duration'}
              </label>
              <select
                value={proCycle}
                onChange={(e) => setProCycle(e.target.value as ProPlanCycle)}
                className="w-full min-h-[40px] px-3 rounded-xl bg-[#070A0F] border border-white/12 text-xs text-[#F8FAFC]"
              >
                <option value="monthly">{isAr ? 'شهري (30 يوم)' : 'Monthly (30 days)'}</option>
                <option value="annual">{isAr ? 'سنوي (365 يوم)' : 'Annual (365 days)'}</option>
                <option value="lifetime">{isAr ? 'تفعيل دائم' : 'Lifetime'}</option>
              </select>
            </div>

            <button
              type="submit"
              disabled={proBusy}
              className="min-h-[40px] px-4 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] disabled:opacity-50 text-[#070A0F] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{isAr ? 'تفعيل Pro' : 'Activate Pro'}</span>
            </button>

            <div className="sm:col-span-4">
              <input
                type="text"
                value={proNote}
                onChange={(e) => setProNote(e.target.value)}
                placeholder={isAr ? 'ملاحظة أو مرجع التحويل (اختياري)...' : 'Optional note or payment ref...'}
                className="w-full min-h-[38px] px-3 rounded-xl bg-[#070A0F] border border-white/10 text-xs text-[#F8FAFC]"
              />
            </div>
          </form>

          {proError && (
            <div className="text-xs text-[#FCA5A5] bg-[#EF4444]/12 border border-[#EF4444]/35 rounded-xl px-3 py-2">
              {proError}
            </div>
          )}
          {proNotice && (
            <div className="text-xs text-[#10B981] bg-[#10B981]/12 border border-[#10B981]/35 rounded-xl px-3 py-2">
              {proNotice}
            </div>
          )}

          {/* Activated Pro Subscribers List */}
          <div className="space-y-2.5 pt-2">
            <div className="text-xs font-bold text-[#F8FAFC] flex items-center justify-between">
              <span>
                {isAr ? 'قائمة مشتركي Pro المفعّلين' : 'Activated Pro Subscribers'} ({subscribers.length})
              </span>
            </div>

            {subscribers.length === 0 ? (
              <div className="p-4 rounded-xl bg-[#070A0F] border border-white/8 text-xs text-slate-500 text-center">
                {isAr ? 'لا يوجد مشتركو Pro مفعّلون بالبريد حتى الآن.' : 'No email-activated Pro subscribers yet.'}
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#070A0F]">
                <table className="w-full text-xs font-mono-num">
                  <thead>
                    <tr className="border-b border-white/10 text-slate-400">
                      <th className="py-2.5 px-3 text-start">{isAr ? 'البريد الإلكتروني' : 'Email'}</th>
                      <th className="py-2.5 px-3 text-start">{isAr ? 'الخطة' : 'Cycle'}</th>
                      <th className="py-2.5 px-3 text-start">{isAr ? 'الحالة' : 'Status'}</th>
                      <th className="py-2.5 px-3 text-start">{isAr ? 'الانتهاء' : 'Expires'}</th>
                      <th className="py-2.5 px-3 text-end">{isAr ? 'إجراءات' : 'Actions'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/6">
                    {subscribers.map((sub) => (
                      <tr key={sub.id}>
                        <td className="py-2.5 px-3 text-slate-200" dir="ltr">
                          {sub.email}
                        </td>
                        <td className="py-2.5 px-3 text-[#E5C158] uppercase">{sub.cycle}</td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`px-2 py-0.5 rounded font-semibold ${
                              sub.isPro
                                ? 'bg-[#10B981]/15 text-[#10B981]'
                                : 'bg-[#EF4444]/15 text-[#EF4444]'
                            }`}
                          >
                            {sub.isPro ? (isAr ? 'مفعّل' : 'ACTIVE') : isAr ? 'منتهي / متوقف' : 'INACTIVE'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-slate-400">
                          {sub.expiresAt
                            ? formatTimestamp(sub.expiresAt, language)
                            : isAr
                              ? 'دائم'
                              : 'Lifetime'}
                        </td>
                        <td className="py-2.5 px-3 text-end">
                          <div className="inline-flex flex-wrap items-center gap-1.5 justify-end">
                            <button
                              type="button"
                              disabled={proBusy}
                              onClick={() => handleRenew(sub.email, 'monthly')}
                              className="px-2.5 py-1 rounded-lg bg-[#D4AF37]/15 text-[#E5C158] hover:bg-[#D4AF37]/25 cursor-pointer inline-flex items-center gap-1"
                            >
                              <RefreshCw className="w-3 h-3" />
                              <span>{isAr ? 'تجديد شهري' : 'Renew 30d'}</span>
                            </button>
                            <button
                              type="button"
                              disabled={proBusy}
                              onClick={() => handleRenew(sub.email, 'annual')}
                              className="px-2.5 py-1 rounded-lg bg-[#10B981]/15 text-[#10B981] hover:bg-[#10B981]/25 cursor-pointer"
                            >
                              {isAr ? 'تجديد سنوي' : 'Renew 1y'}
                            </button>
                            {sub.isPro && (
                              <button
                                type="button"
                                disabled={proBusy}
                                onClick={() => handleDeactivate(sub.email)}
                                className="px-2.5 py-1 rounded-lg bg-[#EF4444]/15 text-[#EF4444] hover:bg-[#EF4444]/25 cursor-pointer"
                              >
                                {isAr ? 'إلغاء التفعيل' : 'Revoke'}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Pro Subscription Requests Review Panel */}
        <ProRequestsAdminPanel
          requests={paymentRequests}
          busy={proBusy}
          onRefresh={loadProData}
          onChanged={(msg) => {
            setProError(null);
            if (msg) setProNotice(msg);
            loadProData();
            loadUsers(q);
          }}
          onError={(err) => setProError(err)}
        />

        {/* Registered Users Directory */}
        <div className="bg-[#0D131F] border border-white/10 rounded-xl overflow-x-auto">
          <table className="w-full text-xs font-mono-num">
            <thead>
              <tr className="border-b border-white/10 text-slate-400 bg-[#070A0F]/60">
                <th className="py-3 px-4 text-start">Email</th>
                <th className="py-3 px-4 text-start">Role</th>
                <th className="py-3 px-4 text-start">Plan</th>
                <th className="py-3 px-4 text-start">Status</th>
                <th className="py-3 px-4 text-end">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/6">
              {users.map((u) => {
                const isSelf = Boolean(currentUser && currentUser.uid === u.uid);
                return (
                  <tr key={u.uid}>
                    <td className="py-3 px-4 text-slate-200">{u.email}</td>
                    <td className="py-3 px-4 text-[#E5C158] uppercase">{u.role}</td>
                    <td className="py-3 px-4 uppercase">{u.plan}</td>
                    <td className={`py-3 px-4 uppercase ${u.status === 'active' ? 'text-[#10B981]' : 'text-[#EF4444]'}`}>
                      {u.status}
                    </td>
                    <td className="py-3 px-4 text-end space-x-2">
                      <button
                        onClick={() => updateUser(u.uid, { plan: u.plan === 'pro' ? 'free' : 'pro' })}
                        className="px-2.5 py-1 rounded bg-white/8 hover:bg-white/15 text-slate-200 cursor-pointer"
                      >
                        {u.plan === 'pro' ? 'Set Free' : 'Grant Pro'}
                      </button>
                      {!isSelf && (
                        <button
                          onClick={() => updateUser(u.uid, { role: u.role === 'admin' ? 'user' : 'admin' })}
                          className="px-2.5 py-1 rounded bg-[#D4AF37]/15 text-[#E5C158] cursor-pointer"
                        >
                          {u.role === 'admin' ? 'Revoke Admin' : 'Make Admin'}
                        </button>
                      )}
                      {u.role !== 'admin' && (
                        <button
                          onClick={() =>
                            updateUser(u.uid, { status: u.status === 'active' ? 'suspended' : 'active' })
                          }
                          className="px-2.5 py-1 rounded bg-[#EF4444]/15 text-[#EF4444] cursor-pointer"
                        >
                          {u.status === 'active' ? 'Suspend' : 'Reactivate'}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </AdminGuard>
  );
}

export function AdminSignalsPage() {
  const { language, t, tickerMap } = useApp();
  const isAr = language === 'ar';

  const [signals, setSignals] = useState<SignalWithLive[]>([]);
  const [editingSignal, setEditingSignal] = useState<SignalWithLive | null>(null);

  const loadSignals = () => {
    fetchAllSignals()
      .then((res) => setSignals(res.signals))
      .catch(() => {});
  };

  useEffect(() => {
    loadSignals();
  }, []);

  return (
    <AdminGuard>
      <div className="space-y-6">
        <h1 className="text-2xl font-bold text-[#F8FAFC] flex items-center gap-2">
          <Signal className="w-6 h-6 text-[#D4AF37]" />
          <span>{t.nav.adminSignals}</span>
        </h1>

        <SignalsAdminManager
          onSignalCreated={(created) =>
            setSignals((prev) => [created, ...prev.filter((s) => s.id !== created.id)])
          }
          onAutoScanCompleted={() => loadSignals()}
        />

        <div className="bg-[#0D131F] border border-white/10 rounded-xl divide-y divide-white/8">
          {signals.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400">
              {isAr ? 'لا توجد إشارات منشورة بعد.' : 'No published signals yet.'}
            </div>
          ) : (
            signals.map((sig) => {
              const livePrice = tickerMap.get(sig.symbol)?.lastPrice ?? sig.livePrice ?? null;
              return (
                <div key={sig.id} className="p-4 space-y-2.5 text-xs font-mono-num">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-bold text-[#F8FAFC]">
                        {sig.symbol} · {sig.status}{' '}
                        <span className="text-[#E5C158] font-normal">
                          ({sig.source === 'AUTO' || sig.source === 'AI' ? (isAr ? 'تلقائية' : 'Auto') : isAr ? 'يدوية' : 'Manual'})
                        </span>
                      </div>
                      <div className="text-slate-400 mt-0.5">
                        Entry {formatPrice(sig.entryLow)}–{formatPrice(sig.entryHigh)} · TP1{' '}
                        {formatPrice(sig.tp1)} · SL {formatPrice(sig.stopLoss)}
                      </div>
                    </div>
                  </div>
                  <AdminSignalRowActions
                    signal={sig}
                    livePrice={livePrice}
                    onEdit={() => setEditingSignal(sig)}
                    onUpdated={(updated) =>
                      setSignals((prev) => prev.map((s) => (s.id === updated.id ? updated : s)))
                    }
                    onDeleted={(id) => setSignals((prev) => prev.filter((s) => s.id !== id))}
                  />
                </div>
              );
            })
          )}
        </div>

        <SignalEditModal
          signal={editingSignal}
          onClose={() => setEditingSignal(null)}
          onSaved={(updated) =>
            setSignals((prev) => prev.map((s) => (s.id === updated.id ? updated : s)))
          }
        />
      </div>
    </AdminGuard>
  );
}

export function AdminSettingsPage() {
  const { language, t, refreshSession } = useApp();
  const isAr = language === 'ar';

  const [freeLimit, setFreeLimit] = useState(3);
  const [proLimit, setProLimit] = useState(50);
  const [monthlyPrice, setMonthlyPrice] = useState(5);
  const [annualPrice, setAnnualPrice] = useState(50);
  const [durationDays, setDurationDays] = useState(30);
  const [announcement, setAnnouncement] = useState('');
  const [eWalletName, setEWalletName] = useState('Binance Pay / USDT (TRC20) / المحفظة الإلكترونية');
  const [eWalletAddress, setEWalletAddress] = useState('');
  const [eWalletInstructions, setEWalletInstructions] = useState('');
  const [broadcastTitle, setBroadcastTitle] = useState('');
  const [broadcastMsg, setBroadcastMsg] = useState('');
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    fetchPlansConfig()
      .then((cfg) => {
        setFreeLimit(cfg.freeDailyAiLimit);
        setProLimit(cfg.proDailyAiLimit);
        setMonthlyPrice(cfg.proMonthlyPriceUsd);
        setAnnualPrice(cfg.proAnnualPriceUsd);
        setDurationDays(cfg.proDurationDays || 30);
        setAnnouncement(cfg.announcement || '');
        setEWalletName(cfg.eWalletName || 'Binance Pay / USDT (TRC20) / المحفظة الإلكترونية');
        setEWalletAddress(cfg.eWalletAddress || '');
        setEWalletInstructions(cfg.eWalletInstructions || '');
      })
      .catch(() => {});
  }, []);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavedNotice(null);
    const trimmedName = eWalletName.trim();
    const trimmedAddress = eWalletAddress.trim();
    const trimmedInstructions = eWalletInstructions.trim();

    try {
      localStorage.setItem(
        'mourtrading_ewallet_cfg_v1',
        JSON.stringify({
          eWalletName: trimmedName,
          eWalletAddress: trimmedAddress,
          eWalletInstructions: trimmedInstructions,
        }),
      );
    } catch {
      // Ignore storage error
    }

    try {
      await apiFetch('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({
          freeDailyAiLimit: Number(freeLimit),
          proDailyAiLimit: Number(proLimit),
          proMonthlyPriceUsd: Number(monthlyPrice),
          proAnnualPriceUsd: Number(annualPrice),
          proDurationDays: Number(durationDays),
          freeFeatures: [
            isAr
              ? `${freeLimit} تحليلات ذكاء اصطناعي يومياً`
              : `${freeLimit} AI Analyses / 24h`,
            isAr ? 'الإشارات العامة فقط' : 'Public Signals Only',
            isAr ? 'بيانات الأسواق الحية (Binance Spot)' : 'Live Binance Spot Market Data',
            isAr ? 'قائمة المتابعة وتتبع المحفظة' : 'Watchlist & Portfolio Tracking',
          ],
          proFeatures: [
            isAr ? 'تحليلات ذكاء اصطناعي غير محدودة' : 'Unlimited AI Analyses',
            isAr
              ? 'جميع إشارات التداول (العامة + Pro) فوراً'
              : 'All Trading Signals (Public + Pro) Instantly',
            isAr
              ? 'مناطق الدعم والمقاومة ونسبة المخاطرة إلى العائد'
              : 'Support/Resistance Levels & Risk/Reward Ratio',
            isAr
              ? 'تنبيهات صوتية عند ضرب TP أو SL'
              : 'Real-Time Sound Alerts on TP / SL Hits',
          ],
          announcement,
          eWalletName: trimmedName,
          eWalletAddress: trimmedAddress,
          eWalletInstructions: trimmedInstructions,
        }),
      });
    } catch {
      // Fallback already persisted in localStorage when running statically
    }
    await refreshSession();
    setSavedNotice(isAr ? 'تم حفظ إعدادات المنصة والمحفظة الإلكترونية بنجاح.' : 'Platform & E-Wallet settings saved.');
  };

  const handleBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/announcements', {
        method: 'POST',
        body: JSON.stringify({ title: broadcastTitle, message: broadcastMsg }),
      });
      setBroadcastTitle('');
      setBroadcastMsg('');
      setSavedNotice(isAr ? 'تم إرسال الإشعار لجميع المستخدمين النشطين.' : 'Announcement broadcast to active users.');
    } catch (err) {
      if (isEndpointUnavailableError(err)) {
        try {
          const prevRaw = localStorage.getItem('mourtrading_ewallet_cfg_v1');
          const prevObj = prevRaw ? JSON.parse(prevRaw) : {};
          localStorage.setItem(
            'mourtrading_ewallet_cfg_v1',
            JSON.stringify({ ...prevObj, announcement: `${broadcastTitle}: ${broadcastMsg}` }),
          );
        } catch {
          // Ignore storage error
        }
        setBroadcastTitle('');
        setBroadcastMsg('');
        setSavedNotice(
          isAr
            ? 'تم حفظ الإشعار في التخزين المحلي بنجاح.'
            : 'Announcement saved locally.',
        );
      } else {
        setSavedNotice(err instanceof Error ? err.message : 'Broadcast failed');
      }
    }
  };

  return (
    <AdminGuard>
      <div className="space-y-6">
        <h1 className="text-2xl font-bold text-[#F8FAFC] flex items-center gap-2">
          <Settings className="w-6 h-6 text-[#D4AF37]" />
          <span>{t.nav.adminSettings}</span>
        </h1>

        <form onSubmit={handleSaveSettings} className="bg-[#0D131F] border border-white/10 rounded-xl p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Free AI Limit / 24h</label>
              <input
                type="number"
                value={freeLimit}
                onChange={(e) => setFreeLimit(Number(e.target.value))}
                className="w-full min-h-[40px] px-3 rounded-lg bg-[#070A0F] border border-white/12 text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">
                {isAr ? 'حد الذكاء الاصطناعي لـ Pro' : 'Pro AI Access'}
              </label>
              <div className="w-full min-h-[40px] px-3 rounded-lg bg-[#070A0F] border border-[#D4AF37]/30 text-xs font-bold text-[#D4AF37] flex items-center">
                {isAr ? 'غير محدود (Unlimited)' : 'Unlimited'}
              </div>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Pro Monthly ($)</label>
              <input
                type="number"
                value={monthlyPrice}
                onChange={(e) => setMonthlyPrice(Number(e.target.value))}
                className="w-full min-h-[40px] px-3 rounded-lg bg-[#070A0F] border border-white/12 text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Pro Annual ($)</label>
              <input
                type="number"
                value={annualPrice}
                onChange={(e) => setAnnualPrice(Number(e.target.value))}
                className="w-full min-h-[40px] px-3 rounded-lg bg-[#070A0F] border border-white/12 text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Duration (Days)</label>
              <input
                type="number"
                value={durationDays}
                onChange={(e) => setDurationDays(Number(e.target.value))}
                className="w-full min-h-[40px] px-3 rounded-lg bg-[#070A0F] border border-white/12 text-sm font-mono-num"
              />
            </div>
          </div>

          <div className="pt-2 border-t border-white/8 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-[#E5C158]">
              <Wallet className="w-4 h-4 text-[#D4AF37]" />
              <span>{isAr ? 'إعدادات المحفظة الإلكترونية لاشتراك Pro' : 'Pro E-Wallet Payment Settings'}</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  {isAr ? 'اسم المحفظة / طريقة الاستلام' : 'Receiving Wallet / Method Name'}
                </label>
                <input
                  type="text"
                  value={eWalletName}
                  onChange={(e) => setEWalletName(e.target.value)}
                  placeholder="Binance Pay / USDT TRC20 / محفظة إلكترونية"
                  className="w-full min-h-[40px] px-3 rounded-lg bg-[#070A0F] border border-white/12 text-xs text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  {isAr ? 'رقم المحفظة / عنوان الاستلام / Pay ID' : 'Receiving Wallet Address / ID'}
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={eWalletAddress}
                  onChange={(e) => setEWalletAddress(e.target.value)}
                  placeholder="T... or Pay ID or phone/account"
                  className="w-full min-h-[40px] px-3 rounded-lg bg-[#070A0F] border border-white/12 text-xs font-mono-num text-slate-100"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">
                {isAr ? 'تعليمات التحويل للمشتركين' : 'Transfer Instructions for Subscribers'}
              </label>
              <textarea
                rows={2}
                value={eWalletInstructions}
                onChange={(e) => setEWalletInstructions(e.target.value)}
                placeholder={
                  isAr
                    ? 'اكتب خطوات التحويل عبر المحفظة الإلكترونية وإرسال رقم العملية لتفعيل Pro...'
                    : 'Enter E-Wallet transfer steps and reference instructions...'
                }
                className="w-full p-3 rounded-lg bg-[#070A0F] border border-white/12 text-xs text-slate-100"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1">
              {isAr ? 'شريط الإعلان العلوي للمنصة' : 'Top Platform Announcement Banner'}
            </label>
            <input
              type="text"
              value={announcement}
              onChange={(e) => setAnnouncement(e.target.value)}
              className="w-full min-h-[40px] px-3 rounded-lg bg-[#070A0F] border border-white/12 text-sm"
            />
          </div>

          <button
            type="submit"
            className="px-5 py-2.5 rounded-xl bg-[#D4AF37] text-[#070A0F] text-xs font-bold cursor-pointer"
          >
            {t.common.save}
          </button>
        </form>

        <form onSubmit={handleBroadcast} className="bg-[#0D131F] border border-white/10 rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-bold text-[#F8FAFC] flex items-center gap-2">
            <Megaphone className="w-4 h-4 text-[#D4AF37]" />
            <span>{isAr ? 'إرسال إشعار جماعي للمستخدمين' : 'Broadcast In-App Notification'}</span>
          </h2>
          <input
            type="text"
            required
            value={broadcastTitle}
            onChange={(e) => setBroadcastTitle(e.target.value)}
            placeholder={isAr ? 'عنوان الإشعار' : 'Notification title'}
            className="w-full min-h-[40px] px-3 rounded-lg bg-[#070A0F] border border-white/12 text-xs"
          />
          <textarea
            required
            rows={2}
            value={broadcastMsg}
            onChange={(e) => setBroadcastMsg(e.target.value)}
            placeholder={isAr ? 'نص الإشعار...' : 'Notification message...'}
            className="w-full p-3 rounded-lg bg-[#070A0F] border border-white/12 text-xs"
          />
          <button
            type="submit"
            className="px-4 py-2 rounded-xl border border-[#D4AF37]/40 text-[#E5C158] text-xs font-bold cursor-pointer"
          >
            {isAr ? 'إرسال الآن' : 'Broadcast Now'}
          </button>
        </form>

        {savedNotice && <div className="text-xs text-[#10B981]">{savedNotice}</div>}
      </div>
    </AdminGuard>
  );
}
