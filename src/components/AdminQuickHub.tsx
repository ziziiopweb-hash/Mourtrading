import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useUser } from '../lib/safeClerk.tsx';
import {
  CheckCircle2,
  Clock,
  Crown,
  Database,
  Radio,
  RefreshCw,
  ShieldCheck,
  Signal,
  Wallet,
} from 'lucide-react';
import { ProRequestsAdminPanel } from './ProRequestsAdminPanel.tsx';
import {
  AdminSignalRowActions,
  SignalEditModal,
  SignalsAdminManager,
} from './SignalsAdminManager.tsx';
import { useApp } from '../contexts/AppContext.tsx';
import { isAdminClerkUser } from '../lib/adminAuth.ts';
import { formatPrice, formatTimestamp } from '../lib/formatters.ts';
import {
  adminActivateProByEmail,
  adminDeactivateProByEmail,
  adminRenewProByEmail,
  fetchAdminProSubscribers,
  subscribeToProRealtime,
} from '../lib/proService.ts';
import { isSignalMonitoringTerminal } from '../lib/signalEvaluator.ts';
import {
  evaluateActiveSignalsNow,
  fetchAllSignals,
  subscribeToSignalsRealtime,
  type SignalWithLive,
} from '../lib/signalsService.ts';
import type {
  ProPaymentRequest,
  ProPlanCycle,
  ProSubscriptionRecord,
} from '../types/trading.ts';

interface AdminQuickHubProps {
  initialTab?: 'ALL' | 'SIGNALS' | 'PRO';
  showSignalsSection?: boolean;
}

export function AdminQuickHub({
  initialTab = 'ALL',
  showSignalsSection = true,
}: AdminQuickHubProps) {
  const { language, navigate, tickerMap, user: currentUser, refreshSession } = useApp();
  const { isLoaded, isSignedIn, user: clerkUser } = useUser();
  const isAdmin = Boolean(isLoaded && isAdminClerkUser(clerkUser, isSignedIn));
  const isAr = language === 'ar';

  const [activeTab, setActiveTab] = useState<'ALL' | 'SIGNALS' | 'PRO'>(
    showSignalsSection ? initialTab : 'PRO',
  );

  // Signals state
  const [signals, setSignals] = useState<SignalWithLive[]>([]);
  const [signalsLoading, setSignalsLoading] = useState(false);
  const [checkingPrices, setCheckingPrices] = useState(false);
  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(null);
  const [signalNotice, setSignalNotice] = useState<string | null>(null);
  const [editingSignal, setEditingSignal] = useState<SignalWithLive | null>(null);
  const [signalsSbConnected, setSignalsSbConnected] = useState<boolean | null>(null);

  // Pro state
  const [proRequests, setProRequests] = useState<ProPaymentRequest[]>([]);
  const [proSubscribers, setProSubscribers] = useState<ProSubscriptionRecord[]>([]);
  const [proLoading, setProLoading] = useState(false);
  const [proSbConnected, setProSbConnected] = useState<boolean | null>(null);
  const [proEmail, setProEmail] = useState('');
  const [proCycle, setProCycle] = useState<ProPlanCycle>('monthly');
  const [proNote, setProNote] = useState('');
  const [proBusy, setProBusy] = useState(false);
  const [proNotice, setProNotice] = useState<string | null>(null);
  const [proError, setProError] = useState<string | null>(null);

  const loadSignals = useCallback(async () => {
    if (!isAdmin) return;
    setSignalsLoading(true);
    try {
      const res = await fetchAllSignals();
      setSignals(res.signals || []);
      setSignalsSbConnected(res.supabaseConnected);
      if (res.lastEvaluatedAt) setLastCheckedAt(res.lastEvaluatedAt);
    } catch {
      // Ignore silent load errors
    } finally {
      setSignalsLoading(false);
    }
  }, [isAdmin]);

  const loadProData = useCallback(async () => {
    if (!isAdmin) return;
    setProLoading(true);
    try {
      const res = await fetchAdminProSubscribers();
      setProRequests(res.requests || []);
      setProSubscribers(res.subscribers || []);
      setProSbConnected(res.supabaseConnected);
    } catch {
      // Ignore silent load errors
    } finally {
      setProLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    if (!isAdmin) return;
    if (showSignalsSection) {
      loadSignals();
    }
    loadProData();

    const unsubSignals = showSignalsSection
      ? subscribeToSignalsRealtime(() => {
          void loadSignals();
        })
      : () => {};
    const unsubPro = subscribeToProRealtime(() => {
      void loadProData();
    });

    return () => {
      unsubSignals();
      unsubPro();
    };
  }, [isAdmin, showSignalsSection, loadSignals, loadProData]);

  const activeSignalsCount = useMemo(
    () => signals.filter((s) => !isSignalMonitoringTerminal(s.status)).length,
    [signals],
  );
  const pendingRequestsCount = useMemo(
    () => proRequests.filter((r) => r.status === 'PENDING').length,
    [proRequests],
  );

  if (!isAdmin) {
    return null;
  }

  const handleCheckSignalsNow = async () => {
    setCheckingPrices(true);
    setSignalNotice(null);
    try {
      const res = await evaluateActiveSignalsNow(signals, tickerMap, false);
      setSignals(res.signals);
      setLastCheckedAt(res.checkedAt);
      setSignalNotice(
        res.changedIds.length > 0
          ? isAr
            ? `تم تحديث حالة ${res.changedIds.length} صفقة تلقائياً وحفظها في Supabase بناءً على السعر الحي.`
            : `Updated ${res.changedIds.length} signal(s) in Supabase from live price.`
          : isAr
            ? 'تم فحص الأسعار الحية — لا توجد أهداف أو وقف خسارة مضروبة حالياً.'
            : 'Live prices checked — no new TP/SL hits.',
      );
    } catch {
      // Keep UI smooth
    } finally {
      setCheckingPrices(false);
    }
  };

  const handleManualActivatePro = async (e: React.FormEvent) => {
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
      await loadProData();
      if (currentUser?.email?.toLowerCase() === cleaned) {
        await refreshSession();
      }
      setProNotice(
        isAr
          ? `تم تفعيل باقة Pro للبريد ${res.subscriber.email} بنجاح وحفظه في Supabase (30 يوماً / ${res.subscriber.cycle}).`
          : `Pro activated in Supabase for ${res.subscriber.email}.`,
      );
    } catch (err) {
      setProError(err instanceof Error ? err.message : 'Failed to activate Pro');
    } finally {
      setProBusy(false);
    }
  };

  const handleRenewPro = async (email: string, cycle: ProPlanCycle) => {
    setProBusy(true);
    setProError(null);
    try {
      await adminRenewProByEmail({ email, cycle });
      await loadProData();
      if (currentUser?.email?.toLowerCase() === email.toLowerCase()) {
        await refreshSession();
      }
      setProNotice(
        isAr ? `تم تجديد اشتراك Pro للبريد ${email}.` : `Pro renewed for ${email}.`,
      );
    } catch (err) {
      setProError(err instanceof Error ? err.message : 'Failed to renew');
    } finally {
      setProBusy(false);
    }
  };

  const handleDeactivatePro = async (email: string) => {
    setProBusy(true);
    setProError(null);
    try {
      await adminDeactivateProByEmail(email);
      await loadProData();
      if (currentUser?.email?.toLowerCase() === email.toLowerCase()) {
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

  const showSignalsBlock = showSignalsSection && (activeTab === 'ALL' || activeTab === 'SIGNALS');
  const showProBlock = activeTab === 'ALL' || activeTab === 'PRO';
  const sbReady = signalsSbConnected !== false && proSbConnected !== false;

  return (
    <section className="bg-[#0D131F]/95 border border-[#D4AF37]/45 rounded-2xl p-5 space-y-6 shadow-xl">
      {/* Header & Section Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3.5">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-base font-bold text-[#F8FAFC]">
            <ShieldCheck className="w-5 h-5 text-[#D4AF37]" />
            <span>
              {isAr
                ? 'لوحة تحكم المشرف — الصفقات وطلبات Pro (Supabase Realtime)'
                : 'Admin Control Panel — Signals & Pro Requests (Supabase Realtime)'}
            </span>
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border ${
                sbReady
                  ? 'bg-[#10B981]/12 border-[#10B981]/35 text-[#10B981]'
                  : 'bg-[#D4AF37]/12 border-[#D4AF37]/35 text-[#E5C158]'
              }`}
            >
              <Database className="w-3 h-3" />
              <span>
                {sbReady
                  ? isAr
                    ? 'متصل بـ Supabase'
                    : 'Supabase Live'
                  : isAr
                    ? 'بانتظار جداول Supabase'
                    : 'Setup Supabase SQL'}
              </span>
            </span>
          </div>
          <p className="text-xs text-slate-400">
            {isAr
              ? 'جميع التوصيات وطلبات الاشتراك تُحفظ مباشرة في قاعدة بيانات Supabase وتظهر لجميع المستخدمين في الوقت الفعلي.'
              : 'All published signals and Pro subscription approvals sync directly via Supabase in real time.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {showSignalsSection && (
            <button
              type="button"
              onClick={() => setActiveTab('ALL')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                activeTab === 'ALL'
                  ? 'bg-[#D4AF37] text-[#070A0F]'
                  : 'bg-[#070A0F] border border-white/12 text-slate-300 hover:text-white'
              }`}
            >
              {isAr ? 'عرض القسمين' : 'Both Sections'}
            </button>
          )}

          {showSignalsSection && (
            <button
              type="button"
              onClick={() => setActiveTab('SIGNALS')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                activeTab === 'SIGNALS'
                  ? 'bg-[#D4AF37] text-[#070A0F]'
                  : 'bg-[#070A0F] border border-white/12 text-slate-300 hover:text-white'
              }`}
            >
              <Signal className="w-3.5 h-3.5" />
              <span>{isAr ? 'الصفقات' : 'Signals'}</span>
              <span className="px-1.5 py-0.5 rounded text-[10px] font-mono-num bg-white/10">
                {activeSignalsCount}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setActiveTab('PRO')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              activeTab === 'PRO'
                ? 'bg-[#D4AF37] text-[#070A0F]'
                : 'bg-[#070A0F] border border-white/12 text-slate-300 hover:text-white'
            }`}
          >
            <Wallet className="w-3.5 h-3.5" />
            <span>{isAr ? 'طلبات Pro' : 'Pro Requests'}</span>
            <span
              className={`px-1.5 py-0.5 rounded text-[10px] font-mono-num ${
                pendingRequestsCount > 0 ? 'bg-[#D4AF37] text-[#070A0F]' : 'bg-white/10'
              }`}
            >
              {pendingRequestsCount}
            </span>
          </button>
        </div>
      </div>

      {!sbReady && (
        <div className="p-3.5 rounded-xl bg-[#D4AF37]/10 border border-[#D4AF37]/35 text-xs text-[#E5C158] space-y-1">
          <div className="font-bold">
            {isAr
              ? 'تنبيه قاعدة بيانات Supabase:'
              : 'Supabase Table Notice:'}
          </div>
          <p className="text-slate-300">
            {isAr
              ? 'يرجى التأكد من تنفيذ ملف SQL الخاص بجداول signals و pro_requests و pro_subscriptions في Supabase SQL Editor، وضبط متغيرات البيئة VITE_SUPABASE_URL و VITE_SUPABASE_PUBLISHABLE_KEY.'
              : 'Ensure the signals, pro_requests, and pro_subscriptions tables and RLS policies are applied in Supabase SQL Editor with valid VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY env vars.'}
          </p>
        </div>
      )}

      {/* SECTION 1: Publish & Manage Signals */}
      {showSignalsBlock && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#E5C158] flex items-center gap-2">
              <Signal className="w-4 h-4 text-[#D4AF37]" />
              <span>
                {isAr
                  ? 'القسم الأول: نشر وإدارة الصفقات (Signals)'
                  : 'Section 1: Publish & Manage Signals'}
              </span>
            </h3>
          </div>

          <SignalsAdminManager
            onSignalCreated={(created) =>
              setSignals((prev) => [created, ...prev.filter((s) => s.id !== created.id)])
            }
            onAutoScanCompleted={() => loadSignals()}
          />

          {/* Live TP/SL Check Bar */}
          <div className="bg-[#070A0F] border border-white/10 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#10B981]">
                <Radio className="w-3.5 h-3.5 animate-pulse" />
                <span>
                  {isAr
                    ? `الصفقات النشطة قيد المراقبة: ${activeSignalsCount}`
                    : `Monitored Active Signals: ${activeSignalsCount}`}
                </span>
              </span>
              {lastCheckedAt && (
                <span className="text-slate-400 font-mono-num inline-flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-[#D4AF37]" />
                  <span>
                    {isAr ? 'آخر فحص:' : 'Last check:'} {formatTimestamp(lastCheckedAt, language)}
                  </span>
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCheckSignalsNow}
                disabled={checkingPrices || signalsLoading}
                className="px-3 py-1.5 rounded-lg bg-[#D4AF37]/15 border border-[#D4AF37]/35 text-[#E5C158] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${checkingPrices ? 'animate-spin' : ''}`} />
                <span>{isAr ? 'فحص الأسعار الآن' : 'Check Prices Now'}</span>
              </button>
              <button
                type="button"
                onClick={() => navigate('/signals')}
                className="px-3 py-1.5 rounded-lg bg-white/8 hover:bg-white/15 text-slate-200 font-semibold cursor-pointer"
              >
                {isAr ? 'فتح صفحة الإشارات الكاملة' : 'Open Full Signals'}
              </button>
            </div>
          </div>

          {signalNotice && (
            <div className="text-xs text-[#E5C158] bg-[#D4AF37]/10 border border-[#D4AF37]/30 rounded-xl px-3.5 py-2.5">
              {signalNotice}
            </div>
          )}

          {/* Editable Signals List */}
          <div className="bg-[#070A0F] border border-white/10 rounded-xl divide-y divide-white/8">
            {signals.length === 0 ? (
              <div className="p-5 text-center text-xs text-slate-400">
                {isAr
                  ? 'لا توجد صفقات منشورة في جدول signals بعد.'
                  : 'No published signals in Supabase yet.'}
              </div>
            ) : (
              signals.slice(0, 8).map((sig) => {
                const livePrice = tickerMap.get(sig.symbol)?.lastPrice ?? sig.livePrice ?? null;
                return (
                  <div key={sig.id} className="p-3.5 space-y-2 text-xs font-mono-num">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-bold text-[#F8FAFC] flex items-center gap-2">
                          <span>{sig.symbol}</span>
                          <span className="text-[#E5C158]">{sig.status}</span>
                          {sig.accessTier === 'PRO' && (
                            <span className="px-1.5 py-0.5 rounded bg-[#D4AF37]/20 text-[#E5C158] text-[10px]">
                              PRO
                            </span>
                          )}
                        </div>
                        <div className="text-slate-400 mt-0.5">
                          Entry {formatPrice(sig.entryLow)}–{formatPrice(sig.entryHigh)} · TP1{' '}
                          {formatPrice(sig.tp1)} · SL {formatPrice(sig.stopLoss)}
                          {livePrice ? ` · Live $${formatPrice(livePrice)}` : ''}
                        </div>
                      </div>
                    </div>

                    <AdminSignalRowActions
                      signal={sig}
                      livePrice={livePrice}
                      onEdit={() => setEditingSignal(sig)}
                      onUpdated={(updated) =>
                        setSignals((prev) =>
                          prev.map((s) => (s.id === updated.id ? updated : s)),
                        )
                      }
                      onDeleted={(id) =>
                        setSignals((prev) => prev.filter((s) => s.id !== id))
                      }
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
              setSignals((prev) =>
                prev.map((s) => (s.id === updated.id ? updated : s)),
              )
            }
          />
        </div>
      )}

      {/* SECTION 2: Pro Activation Requests & Subscriptions */}
      {showProBlock && (
        <div className="space-y-4 pt-2 border-t border-white/10">
          <h3 className="text-sm font-bold text-[#E5C158] flex items-center gap-2">
            <Wallet className="w-4 h-4 text-[#D4AF37]" />
            <span>
              {isAr
                ? 'القسم الثاني: طلبات تفعيل Pro (جدول pro_requests و pro_subscriptions)'
                : 'Section 2: Pro Activation Requests'}
            </span>
          </h3>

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

          {/* Pro Payment Requests Panel */}
          <ProRequestsAdminPanel
            requests={proRequests}
            busy={proLoading || proBusy}
            onRefresh={loadProData}
            onChanged={(msg) => {
              setProError(null);
              if (msg) setProNotice(msg);
              loadProData();
            }}
            onError={(err) => setProError(err)}
          />

          {/* Manual 30-day Email Pro Activation */}
          <div className="bg-[#070A0F] border border-white/10 rounded-xl p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-sm font-bold text-[#F8FAFC] flex items-center gap-2">
                <Crown className="w-4 h-4 text-[#D4AF37]" />
                <span>
                  {isAr
                    ? 'تفعيل يدوي لاشتراك Pro بالبريد الإلكتروني (30 يوماً)'
                    : 'Manual Pro Activation by Email (30 Days)'}
                </span>
              </h4>
              <span className="text-[11px] font-mono-num text-[#E5C158]">
                {isAr
                  ? `المشتركون النشطون: ${proSubscribers.filter((s) => s.isPro).length}`
                  : `Active Pro: ${proSubscribers.filter((s) => s.isPro).length}`}
              </span>
            </div>

            <form
              onSubmit={handleManualActivatePro}
              className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end"
            >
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
                  placeholder="user@example.com"
                  className="w-full min-h-[38px] px-3 rounded-lg bg-[#0D131F] border border-white/12 text-xs text-[#F8FAFC]"
                />
              </div>

              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  {isAr ? 'المدة' : 'Duration'}
                </label>
                <select
                  value={proCycle}
                  onChange={(e) => setProCycle(e.target.value as ProPlanCycle)}
                  className="w-full min-h-[38px] px-3 rounded-lg bg-[#0D131F] border border-white/12 text-xs text-[#F8FAFC]"
                >
                  <option value="monthly">{isAr ? '30 يوماً (شهري)' : '30 Days (Monthly)'}</option>
                  <option value="annual">{isAr ? '365 يوماً (سنوي)' : '365 Days (Annual)'}</option>
                  <option value="lifetime">{isAr ? 'دائم' : 'Lifetime'}</option>
                </select>
              </div>

              <button
                type="submit"
                disabled={proBusy}
                className="min-h-[38px] px-4 rounded-lg bg-[#10B981] hover:bg-[#0ea572] disabled:opacity-50 text-[#070A0F] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{isAr ? 'تفعيل Pro الآن' : 'Activate Pro'}</span>
              </button>

              <div className="sm:col-span-4">
                <input
                  type="text"
                  value={proNote}
                  onChange={(e) => setProNote(e.target.value)}
                  placeholder={
                    isAr
                      ? 'رقم العملية / ملاحظة إدارية (اختياري)...'
                      : 'Optional TxID / admin note...'
                  }
                  className="w-full min-h-[36px] px-3 rounded-lg bg-[#0D131F] border border-white/10 text-xs text-[#F8FAFC]"
                />
              </div>
            </form>

            {proSubscribers.length > 0 && (
              <div className="overflow-x-auto rounded-lg border border-white/8">
                <table className="w-full text-xs font-mono-num">
                  <thead>
                    <tr className="border-b border-white/10 text-slate-400 bg-[#0D131F]">
                      <th className="py-2 px-3 text-start">{isAr ? 'البريد' : 'Email'}</th>
                      <th className="py-2 px-3 text-start">{isAr ? 'الحالة' : 'Status'}</th>
                      <th className="py-2 px-3 text-start">{isAr ? 'الانتهاء' : 'Expires'}</th>
                      <th className="py-2 px-3 text-end">{isAr ? 'إدارة' : 'Manage'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/6">
                    {proSubscribers.slice(0, 10).map((sub) => (
                      <tr key={sub.id}>
                        <td className="py-2 px-3 text-slate-200" dir="ltr">
                          {sub.email}
                        </td>
                        <td className="py-2 px-3">
                          <span
                            className={`px-2 py-0.5 rounded font-semibold ${
                              sub.isPro
                                ? 'bg-[#10B981]/15 text-[#10B981]'
                                : 'bg-[#EF4444]/15 text-[#EF4444]'
                            }`}
                          >
                            {sub.isPro ? (isAr ? 'نشط' : 'ACTIVE') : isAr ? 'منتهي / متوقف' : 'INACTIVE'}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-slate-400">
                          {sub.expiresAt
                            ? formatTimestamp(sub.expiresAt, language)
                            : isAr
                              ? 'دائم'
                              : 'Lifetime'}
                        </td>
                        <td className="py-2 px-3 text-end">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={proBusy}
                              onClick={() => handleRenewPro(sub.email, 'monthly')}
                              className="px-2 py-1 rounded bg-[#D4AF37]/15 text-[#E5C158] hover:bg-[#D4AF37]/25 cursor-pointer"
                            >
                              {isAr ? '+30 يوم' : '+30d'}
                            </button>
                            {sub.isPro && (
                              <button
                                type="button"
                                disabled={proBusy}
                                onClick={() => handleDeactivatePro(sub.email)}
                                className="px-2 py-1 rounded bg-[#EF4444]/15 text-[#EF4444] hover:bg-[#EF4444]/25 cursor-pointer"
                              >
                                {isAr ? 'إلغاء' : 'Revoke'}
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
      )}
    </section>
  );
}
