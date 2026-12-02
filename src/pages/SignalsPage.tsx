import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useUser } from '../lib/safeClerk.tsx';
import {
  Activity,
  AlertTriangle,
  Bot,
  CheckCircle2,
  Clock,
  Crown,
  ExternalLink,
  Eye,
  EyeOff,
  Lock,
  Radio,
  RefreshCw,
  Search,
  ShieldCheck,
  Signal,
  SlidersHorizontal,
  TrendingUp,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import { AdminQuickHub } from '../components/AdminQuickHub.tsx';
import {
  AdminSignalRowActions,
  SignalEditModal,
} from '../components/SignalsAdminManager.tsx';
import { useApp } from '../contexts/AppContext.tsx';
import { isAdminClerkUser } from '../lib/adminAuth.ts';
import { formatPercent, formatPrice, formatTimestamp } from '../lib/formatters.ts';
import {
  computeSignalResultPercent,
  isSignalMonitoringTerminal,
  isSignalProfitTargetHit,
} from '../lib/signalEvaluator.ts';
import {
  getSoundAlertsEnabled,
  playSignalHitSound,
  setSoundAlertsEnabled,
} from '../lib/signalSound.ts';
import {
  evaluateActiveSignalsNow,
  fetchAllSignals,
  getPriceMonitoringEnabled,
  runAutoSignalsScanNow,
  setPriceMonitoringEnabled,
  subscribeToSignalsRealtime,
  type SignalWithLive,
} from '../lib/signalsService.ts';
import type { SignalEvent, SignalStatus } from '../types/trading.ts';

type StatusQuickFilter = 'ALL' | 'ACTIVE' | 'TARGETS_HIT' | 'STOP_LOSS_HIT';
type SourceQuickFilter = 'ALL' | 'MANUAL' | 'AUTO';

export function SignalsPage() {
  const { isPro, language, t, navigate, tickers, tickerMap } = useApp();
  const { isLoaded, isSignedIn, user: clerkUser } = useUser();
  const isAr = language === 'ar';
  const hasAdminMetadata = Boolean(
    isLoaded && isAdminClerkUser(clerkUser, isSignedIn),
  );
  const hasProAccess = Boolean(isPro || hasAdminMetadata);

  const [signals, setSignals] = useState<SignalWithLive[]>([]);
  const [events, setEvents] = useState<SignalEvent[]>([]);
  const [backendAvailable, setBackendAvailable] = useState(true);
  const [autoSignalsEnabled, setAutoSignalsEnabled] = useState(false);
  const [loading, setLoading] = useState(true);

  const [monitoringEnabled, setMonitoringEnabled] = useState<boolean>(() =>
    getPriceMonitoringEnabled(),
  );
  const [soundAlertsEnabled, setSoundAlertsState] = useState<boolean>(() =>
    getSoundAlertsEnabled(),
  );
  const [checkingNow, setCheckingNow] = useState(false);
  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(null);
  const [monitorToast, setMonitorToast] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<StatusQuickFilter>('ALL');
  const [sourceFilter, setSourceFilter] = useState<SourceQuickFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const [showAdminPanel, setShowAdminPanel] = useState(true);
  const [editingSignal, setEditingSignal] = useState<SignalWithLive | null>(null);

  const signalsRef = useRef<SignalWithLive[]>(signals);
  signalsRef.current = signals;
  const tickerMapRef = useRef(tickerMap);
  tickerMapRef.current = tickerMap;
  const lastEvalMsRef = useRef(0);

  const loadSignals = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const res = await fetchAllSignals();
      setSignals(res.signals);
      setEvents(res.events);
      setBackendAvailable(res.backendAvailable);
      setAutoSignalsEnabled(res.autoSignalsEnabled);
      if (res.lastEvaluatedAt) {
        setLastCheckedAt(res.lastEvaluatedAt);
      }
    } catch (err) {
      console.error('[SignalsPage] Failed to load signals:', err);
    } finally {
      if (!quiet) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSignals();
    const unsub = subscribeToSignalsRealtime(() => {
      void loadSignals(true);
    });
    return () => {
      unsub();
    };
  }, [loadSignals, hasProAccess]);

  const runLiveEvaluation = useCallback(
    async (force = false) => {
      const current = signalsRef.current;
      const watchList = current.filter((s) => !isSignalMonitoringTerminal(s.status));
      if (watchList.length === 0 && !force) return;

      const nowMs = Date.now();
      if (!force && nowMs - lastEvalMsRef.current < 4000) return;
      lastEvalMsRef.current = nowMs;

      if (force) setCheckingNow(true);
      try {
        const res = await evaluateActiveSignalsNow(
          current,
          tickerMapRef.current,
          backendAvailable,
        );
        setSignals(res.signals);
        setEvents(res.events);
        setLastCheckedAt(res.checkedAt);
        if (res.changedIds.length > 0) {
          if (hasProAccess && soundAlertsEnabled) {
            const changedSet = new Set(res.changedIds);
            const hitSl = res.signals.some(
              (s) => changedSet.has(s.id) && s.status === 'STOP_LOSS_HIT',
            );
            const hitTp = res.signals.some(
              (s) => changedSet.has(s.id) && isSignalProfitTargetHit(s.status),
            );
            if (hitTp) playSignalHitSound('TP');
            else if (hitSl) playSignalHitSound('SL');
          }
          setMonitorToast(
            isAr
              ? `تم تحديث حالة ${res.changedIds.length} صفقة تلقائياً بناءً على السعر الحي.`
              : `Auto-updated ${res.changedIds.length} signal(s) from live market price.`,
          );
        }
      } catch (err) {
        console.error('[SignalsPage] Price evaluation failed:', err);
      } finally {
        if (force) setCheckingNow(false);
      }
    },
    [backendAvailable, hasProAccess, isAr, soundAlertsEnabled],
  );

  // Automatic periodic price monitoring every 8s while enabled
  useEffect(() => {
    if (!monitoringEnabled || loading) return;
    const initialTimer = window.setTimeout(() => {
      runLiveEvaluation(false);
    }, 1200);
    const interval = window.setInterval(() => {
      runLiveEvaluation(false);
    }, 8000);
    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(interval);
    };
  }, [monitoringEnabled, loading, runLiveEvaluation]);

  // Immediate throttled evaluation whenever tickerMap refreshes while monitoring is ON
  useEffect(() => {
    if (!monitoringEnabled || loading || tickerMap.size === 0) return;
    const hasWatchable = signalsRef.current.some((s) => !isSignalMonitoringTerminal(s.status));
    if (hasWatchable) {
      runLiveEvaluation(false);
    }
  }, [tickerMap, monitoringEnabled, loading, runLiveEvaluation]);

  // Client-side Auto Signals interval fallback when Express backend is unavailable (e.g. static deploy)
  useEffect(() => {
    if (!hasAdminMetadata || !autoSignalsEnabled || backendAvailable) return;
    const timer = window.setInterval(async () => {
      if (tickers.length === 0) return;
      try {
        const res = await runAutoSignalsScanNow(tickers);
        if (res.created.length > 0) {
          loadSignals(true);
        }
      } catch (err) {
        console.error('[SignalsPage] Auto signal background scan error:', err);
      }
    }, 120_000);
    return () => window.clearInterval(timer);
  }, [hasAdminMetadata, autoSignalsEnabled, backendAvailable, tickers, loadSignals]);

  const handleToggleMonitoring = () => {
    const next = !monitoringEnabled;
    setMonitoringEnabled(next);
    setPriceMonitoringEnabled(next);
    if (next) {
      runLiveEvaluation(true);
    }
  };

  const handleToggleSoundAlerts = () => {
    if (!hasProAccess) {
      navigate('/pricing');
      return;
    }
    const next = !soundAlertsEnabled;
    setSoundAlertsState(next);
    setSoundAlertsEnabled(next);
    if (next) {
      playSignalHitSound('TP');
    }
  };

  // Spot-only filter for feed (exclude any legacy SHORT signals)
  const spotSignals = useMemo(
    () =>
      signals.filter(
        (sig) => sig.direction !== 'SHORT' && sig.stopLoss < sig.entryHigh,
      ),
    [signals],
  );

  // Summary counters
  const stats = useMemo(() => {
    let active = 0;
    let targetsHit = 0;
    let stoppedOut = 0;
    let monitoredCount = 0;

    for (const s of spotSignals) {
      if (s.status === 'ACTIVE') active++;
      if (isSignalProfitTargetHit(s.status)) targetsHit++;
      if (s.status === 'STOP_LOSS_HIT') stoppedOut++;
      if (!isSignalMonitoringTerminal(s.status)) monitoredCount++;
    }
    return {
      total: spotSignals.length,
      active,
      targetsHit,
      stoppedOut,
      monitoredCount,
    };
  }, [spotSignals]);

  const filteredSignals = useMemo(() => {
    const q = searchQuery.trim().toUpperCase();
    return spotSignals.filter((sig) => {
      if (statusFilter === 'ACTIVE' && sig.status !== 'ACTIVE') return false;
      if (statusFilter === 'TARGETS_HIT' && !isSignalProfitTargetHit(sig.status)) return false;
      if (statusFilter === 'STOP_LOSS_HIT' && sig.status !== 'STOP_LOSS_HIT') return false;

      if (sourceFilter === 'MANUAL' && sig.source !== 'ADMIN') return false;
      if (sourceFilter === 'AUTO' && sig.source !== 'AUTO' && sig.source !== 'AI') return false;

      if (q && !sig.symbol.toUpperCase().includes(q)) return false;
      return true;
    });
  }, [spotSignals, statusFilter, sourceFilter, searchQuery]);

  const getStatusMeta = (status: SignalStatus) => {
    switch (status) {
      case 'TP1_HIT':
        return {
          label: isAr ? 'تحقق TP1' : 'TP1 Hit',
          badgeClass: 'bg-[#10B981]/15 text-[#10B981] border-[#10B981]/35',
          textClass: 'text-[#10B981]',
        };
      case 'TP2_HIT':
        return {
          label: isAr ? 'تحقق TP2' : 'TP2 Hit',
          badgeClass: 'bg-[#10B981]/15 text-[#10B981] border-[#10B981]/35',
          textClass: 'text-[#10B981]',
        };
      case 'TP3_HIT':
        return {
          label: isAr ? 'تحقق TP3' : 'TP3 Hit',
          badgeClass: 'bg-[#10B981]/20 text-[#34D399] border-[#10B981]/45',
          textClass: 'text-[#10B981]',
        };
      case 'STOP_LOSS_HIT':
        return {
          label: isAr ? 'وقف خسارة' : 'Stop Loss',
          badgeClass: 'bg-[#EF4444]/15 text-[#EF4444] border-[#EF4444]/40',
          textClass: 'text-[#EF4444]',
        };
      case 'CANCELLED':
        return {
          label: isAr ? 'مغلقة' : 'Closed',
          badgeClass: 'bg-slate-500/15 text-slate-300 border-slate-500/30',
          textClass: 'text-slate-400',
        };
      default:
        return {
          label: isAr ? 'نشطة' : 'Active',
          badgeClass: 'bg-[#D4AF37]/15 text-[#E5C158] border-[#D4AF37]/40',
          textClass: 'text-[#E5C158]',
        };
    }
  };

  const getTradeTypeLabel = (tradeType?: string) => {
    if (tradeType === 'SPOT_SCALP') return isAr ? 'شراء · سبوت لحظي' : 'Buy · Spot Scalp';
    if (tradeType === 'SPOT_SWING') return isAr ? 'شراء · سبوت سوينج' : 'Buy · Spot Swing';
    return isAr ? 'شراء · سبوت' : 'Buy · Spot';
  };

  const handleSignalUpdated = (updated: SignalWithLive) => {
    setSignals((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
  };

  const handleSignalDeleted = (id: string) => {
    setSignals((prev) => prev.filter((s) => s.id !== id));
    setEvents((prev) => prev.filter((e) => e.signalId !== id));
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#F8FAFC] flex items-center gap-2.5">
            <Signal className="w-6 h-6 text-[#D4AF37]" />
            <span>{isAr ? 'خلاصة الصفقات (Spot فقط)' : 'Signals Feed (Spot Only)'}</span>
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            {isAr
              ? 'متابعة خطط التداول الفوري (شراء سبوت فقط) مع التتبع الحي لمستويات الدخول والأهداف ووقف الخسارة'
              : 'Live Spot-only buy setups with transparent real-time tracking for entry zones, take-profit plans, and stop loss'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {hasAdminMetadata && (
            <button
              type="button"
              onClick={() => setShowAdminPanel((v) => !v)}
              className="min-h-[38px] px-3.5 py-2 rounded-xl border border-[#D4AF37]/40 bg-[#D4AF37]/12 hover:bg-[#D4AF37]/20 text-xs font-bold text-[#E5C158] flex items-center gap-1.5 cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>
                {showAdminPanel
                  ? isAr
                    ? 'إخفاء لوحة تحكم الإشارات'
                    : 'Hide Signals Control Panel'
                  : isAr
                    ? 'فتح لوحة تحكم الإشارات (المشرف)'
                    : 'Open Signals Control Panel'}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Educational Spot-Only Disclaimer */}
      <div className="p-3.5 rounded-xl bg-[#0D131F] border border-[#D4AF37]/30 text-xs text-slate-300 flex items-start gap-2.5">
        <AlertTriangle className="w-4 h-4 text-[#D4AF37] shrink-0 mt-0.5" />
        <span>
          {isAr
            ? 'إخلاء مسؤولية: جميع الصفقات المنشورة في هذه الخلاصة هي صفقات تداول فوري (Spot فقط بدون رافعة مالية) ولأغراض تعليمية ومراجعة الأداء فقط وليست نصيحة مالية أو توصية استثمارية.'
            : 'Disclaimer: All setups in this feed are Spot-only educational reviews (no leverage/futures) and do not constitute financial advice.'}
        </span>
      </div>

      {/* Admin Only Signals + Pro Requests Control Panel */}
      {hasAdminMetadata && showAdminPanel && <AdminQuickHub initialTab="ALL" />}

      {/* Summary Counters */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-[#0D131F] border border-white/10 rounded-xl p-4">
          <div className="text-xs text-slate-400">{isAr ? 'الصفقات المنشورة' : 'Published Spot'}</div>
          <div className="text-2xl font-bold font-mono-num text-[#F8FAFC] mt-1">{stats.total}</div>
        </div>

        <div className="bg-[#0D131F] border border-[#D4AF37]/25 rounded-xl p-4">
          <div className="text-xs text-slate-400">{isAr ? 'الصفقات النشطة' : 'Active'}</div>
          <div className="text-2xl font-bold font-mono-num text-[#E5C158] mt-1">{stats.active}</div>
        </div>

        <div className="bg-[#0D131F] border border-[#10B981]/25 rounded-xl p-4">
          <div className="text-xs text-slate-400">{isAr ? 'ضربة هدف (TP)' : 'TP Hit'}</div>
          <div className="text-2xl font-bold font-mono-num text-[#10B981] mt-1">
            {stats.targetsHit}
          </div>
        </div>

        <div className="bg-[#0D131F] border border-[#EF4444]/25 rounded-xl p-4">
          <div className="text-xs text-slate-400">{isAr ? 'مغلقة بالخسارة' : 'Stopped Out'}</div>
          <div className="text-2xl font-bold font-mono-num text-[#EF4444] mt-1">
            {stats.stoppedOut}
          </div>
        </div>
      </div>

      {/* Smart Live Price Monitoring Status Bar */}
      <div className="bg-[#0D131F] border border-white/10 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-semibold ${
              monitoringEnabled
                ? 'bg-[#10B981]/12 border-[#10B981]/35 text-[#10B981]'
                : 'bg-slate-500/12 border-slate-500/30 text-slate-400'
            }`}
          >
            <Radio className={`w-3.5 h-3.5 ${monitoringEnabled ? 'animate-pulse' : ''}`} />
            <span>
              {monitoringEnabled
                ? isAr
                  ? 'المراقبة التلقائية للأسعار نشطة'
                  : 'Live Price Monitoring Active'
                : isAr
                  ? 'المراقبة التلقائية متوقفة'
                  : 'Live Price Monitoring Paused'}
            </span>
          </span>

          <span className="text-slate-400 font-mono-num">
            {isAr ? `قيد المراقبة: ${stats.monitoredCount}` : `Watching: ${stats.monitoredCount}`}
          </span>

          {lastCheckedAt && (
            <span className="text-slate-400 font-mono-num inline-flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-[#D4AF37]" />
              <span>
                {isAr ? 'آخر فحص:' : 'Last check:'} {formatTimestamp(lastCheckedAt, language)}
              </span>
            </span>
          )}

          {autoSignalsEnabled && (
            <span className="inline-flex items-center gap-1 text-[11px] text-[#E5C158] bg-[#D4AF37]/10 border border-[#D4AF37]/30 px-2 py-0.5 rounded-lg">
              <Bot className="w-3 h-3" />
              <span>{isAr ? 'النشر التلقائي مفعّل' : 'Auto Signals ON'}</span>
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleToggleSoundAlerts}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer border ${
              !hasProAccess
                ? 'bg-[#D4AF37]/10 border-[#D4AF37]/30 text-[#E5C158] hover:bg-[#D4AF37]/20'
                : soundAlertsEnabled
                  ? 'bg-[#D4AF37]/18 border-[#D4AF37]/45 text-[#E5C158]'
                  : 'bg-[#070A0F] border-white/12 text-slate-400 hover:text-slate-200'
            }`}
          >
            {!hasProAccess ? (
              <Lock className="w-3.5 h-3.5" />
            ) : soundAlertsEnabled ? (
              <Volume2 className="w-3.5 h-3.5" />
            ) : (
              <VolumeX className="w-3.5 h-3.5" />
            )}
            <span>
              {!hasProAccess
                ? isAr
                  ? 'تنبيهات صوتية (Pro)'
                  : 'Sound Alerts (Pro)'
                : soundAlertsEnabled
                  ? isAr
                    ? 'التنبيهات الصوتية: مفعّلة'
                    : 'Sound Alerts: ON'
                  : isAr
                    ? 'التنبيهات الصوتية: صامتة'
                    : 'Sound Alerts: OFF'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => runLiveEvaluation(true)}
            disabled={checkingNow}
            className="px-3 py-1.5 rounded-lg bg-[#070A0F] border border-white/12 hover:border-[#D4AF37]/40 text-xs text-slate-200 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#D4AF37] ${checkingNow ? 'animate-spin' : ''}`} />
            <span>{isAr ? 'فحص الأسعار الآن' : 'Check Now'}</span>
          </button>

          <button
            type="button"
            onClick={handleToggleMonitoring}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer border ${
              monitoringEnabled
                ? 'bg-[#EF4444]/10 border-[#EF4444]/35 text-[#EF4444] hover:bg-[#EF4444]/20'
                : 'bg-[#10B981]/15 border-[#10B981]/35 text-[#10B981] hover:bg-[#10B981]/25'
            }`}
          >
            {monitoringEnabled ? (
              <>
                <EyeOff className="w-3.5 h-3.5" />
                <span>{isAr ? 'إيقاف المراقبة' : 'Pause Monitor'}</span>
              </>
            ) : (
              <>
                <Eye className="w-3.5 h-3.5" />
                <span>{isAr ? 'تشغيل المراقبة' : 'Resume Monitor'}</span>
              </>
            )}
          </button>
        </div>
      </div>

      {monitorToast && (
        <div className="px-4 py-2.5 rounded-xl bg-[#D4AF37]/12 border border-[#D4AF37]/35 text-xs text-[#E5C158] flex items-center justify-between gap-2">
          <span>{monitorToast}</span>
          <button
            type="button"
            onClick={() => setMonitorToast(null)}
            className="text-slate-400 hover:text-white cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* Filters & Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#0D131F] border border-white/10 rounded-xl">
            {(
              [
                { id: 'ALL', label: isAr ? 'الكل' : 'All' },
                { id: 'ACTIVE', label: isAr ? 'نشطة' : 'Active' },
                { id: 'TARGETS_HIT', label: isAr ? 'ضربة هدف' : 'TP Hit' },
                { id: 'STOP_LOSS_HIT', label: isAr ? 'مغلقة بالخسارة' : 'Stopped Out' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setStatusFilter(item.id)}
                className={`px-3 py-1.5 text-xs rounded-lg cursor-pointer transition-colors ${
                  statusFilter === item.id
                    ? 'bg-[#D4AF37] text-[#070A0F] font-bold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#0D131F] border border-white/10 rounded-xl">
            {(
              [
                { id: 'ALL', label: isAr ? 'كل المصادر' : 'All Sources' },
                { id: 'MANUAL', label: isAr ? 'يدوية' : 'Manual' },
                { id: 'AUTO', label: isAr ? 'تلقائية' : 'Auto' },
              ] as const
            ).map((src) => (
              <button
                key={src.id}
                type="button"
                onClick={() => setSourceFilter(src.id)}
                className={`px-3 py-1.5 text-xs rounded-lg cursor-pointer transition-colors ${
                  sourceFilter === src.id
                    ? 'bg-white/15 text-[#F8FAFC] font-semibold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {src.label}
              </button>
            ))}
          </div>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 text-slate-500 absolute start-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={isAr ? 'ابحث باسم العملة (BTC...)' : 'Search coin (BTC...)'}
            className="w-full min-h-[38px] ps-9 pe-3 rounded-xl bg-[#0D131F] border border-white/10 text-xs text-[#F8FAFC] placeholder:text-slate-500"
          />
        </div>
      </div>

      {/* Signals List */}
      {loading ? (
        <div className="py-12 text-center text-sm text-slate-400">{t.common.loading}</div>
      ) : filteredSignals.length === 0 ? (
        <div className="bg-[#0D131F] border border-white/10 rounded-xl p-10 text-center space-y-3">
          <Activity className="w-8 h-8 text-[#D4AF37] mx-auto" />
          <p className="text-sm text-slate-300">
            {isAr ? 'لا توجد إشارات مطابقة للتصفية الحالية.' : 'No signals match the selected filter.'}
          </p>
          <p className="text-xs text-slate-500">
            {isAr
              ? 'لا يتم عرض أي صفقات أو نسب نجاح وهمية. تنشر الإشارات هنا يدوياً من الإدارة أو تلقائياً من ماسح الفرص الحية.'
              : 'MouriTrading never fabricates signals or historical win rates. Signals appear once published manually or by the live scanner.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {filteredSignals.map((sig) => {
            const livePrice = tickerMap.get(sig.symbol)?.lastPrice ?? sig.livePrice ?? null;
            const statusMeta = getStatusMeta(sig.status);
            const isProTagged = sig.accessTier === 'PRO' || Boolean(sig.locked);
            const isLockedForViewer = isProTagged && !hasProAccess;
            const refEntry = sig.entryReferencePrice || (sig.entryLow + sig.entryHigh) / 2;
            const livePnl = isLockedForViewer
              ? null
              : typeof sig.actualResultPercent === 'number'
                ? sig.actualResultPercent
                : livePrice && livePrice > 0 && refEntry > 0
                  ? computeSignalResultPercent('LONG', refEntry, livePrice)
                  : null;
            const isAuto = sig.source === 'AUTO' || sig.source === 'AI';
            const singleEntry = Math.abs(sig.entryHigh - sig.entryLow) < 1e-12;
            const [alloc1, alloc2, alloc3] = sig.tpAllocations || [30, 40, 30];
            const tp1Hit =
              sig.status === 'TP1_HIT' || sig.status === 'TP2_HIT' || sig.status === 'TP3_HIT';
            const tp2Hit = sig.status === 'TP2_HIT' || sig.status === 'TP3_HIT';
            const tp3Hit = sig.status === 'TP3_HIT';
            const nextTargetKey: 'TP1' | 'TP2' | 'TP3' | null =
              sig.status === 'ACTIVE'
                ? 'TP1'
                : sig.status === 'TP1_HIT'
                  ? 'TP2'
                  : sig.status === 'TP2_HIT'
                    ? 'TP3'
                    : null;
            const baseAsset = sig.symbol.replace(/USDT$/, '');
            const binanceSpotUrl = `https://www.binance.com/${isAr ? 'ar' : 'en'}/trade/${encodeURIComponent(baseAsset)}_USDT?type=spot`;

            return (
              <div
                key={sig.id}
                className={`bg-[#0D131F] border rounded-2xl p-5 space-y-4 transition-colors ${
                  isLockedForViewer
                    ? 'border-[#D4AF37]/40'
                    : sig.status === 'STOP_LOSS_HIT'
                      ? 'border-[#EF4444]/35'
                      : isSignalProfitTargetHit(sig.status)
                        ? 'border-[#10B981]/35'
                        : 'border-white/10'
                }`}
              >
                {/* Card Header */}
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      {isProTagged && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-gradient-to-r from-[#D4AF37] to-[#E5C158] text-[#070A0F] font-extrabold">
                          <Crown className="w-3 h-3" />
                          <span>PRO</span>
                        </span>
                      )}

                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border bg-[#10B981]/10 border-[#10B981]/30 text-[#10B981] font-semibold">
                        <TrendingUp className="w-3 h-3" />
                        <span>{getTradeTypeLabel(sig.tradeType)}</span>
                      </span>

                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border font-semibold ${
                          isAuto
                            ? 'bg-sky-500/12 border-sky-400/30 text-sky-300'
                            : 'bg-[#D4AF37]/12 border-[#D4AF37]/30 text-[#E5C158]'
                        }`}
                      >
                        {isAuto ? <Bot className="w-3 h-3" /> : <ShieldCheck className="w-3 h-3" />}
                        <span>{isAuto ? (isAr ? 'تلقائية' : 'Auto') : isAr ? 'يدوية' : 'Manual'}</span>
                      </span>

                      <span className="font-mono-num uppercase text-slate-400 px-1.5 py-0.5 rounded bg-white/5">
                        {sig.timeframe}
                      </span>
                    </div>

                    <div className="flex items-center gap-2.5 mt-2">
                      <button
                        type="button"
                        onClick={() => navigate(`/coin/${sig.symbol}`)}
                        className="text-lg font-bold font-mono-num text-[#F8FAFC] hover:text-[#D4AF37] cursor-pointer"
                      >
                        {baseAsset}/USDT
                      </button>
                      <span className="text-[11px] font-mono-num text-slate-500">
                        {formatTimestamp(sig.createdAt, language)}
                      </span>
                    </div>
                  </div>

                  <div className="text-end space-y-1">
                    <div
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-bold ${statusMeta.badgeClass}`}
                    >
                      {sig.status === 'STOP_LOSS_HIT' ? (
                        <XCircle className="w-3.5 h-3.5" />
                      ) : isSignalProfitTargetHit(sig.status) ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : null}
                      <span>{statusMeta.label}</span>
                    </div>

                    {livePnl !== null && (
                      <div
                        className={`text-xs font-mono-num font-bold ${
                          livePnl >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
                        }`}
                      >
                        {formatPercent(livePnl)}{' '}
                        <span className="text-[10px] font-normal text-slate-400">
                          {typeof sig.actualResultPercent === 'number'
                            ? isAr
                              ? '(محقق)'
                              : '(Realized)'
                            : isAr
                              ? '(حي)'
                              : '(Live)'}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Levels & Take-Profit Plan */}
                {isLockedForViewer ? (
                  <div className="space-y-3">
                    <div className="grid grid-cols-3 gap-2 font-mono-num text-xs opacity-60">
                      {[
                        isAr ? 'منطقة الدخول' : 'Entry Zone',
                        isAr ? 'وقف الخسارة' : 'Stop Loss',
                        isAr ? 'السعر الحي' : 'Live Price',
                      ].map((lbl, idx) => (
                        <div key={idx} className="p-2.5 rounded-lg bg-[#070A0F] border border-white/6">
                          <div className="text-slate-500 text-[10px]">{lbl}</div>
                          <div className="text-slate-400 font-semibold mt-0.5 select-none">
                            {idx === 2 && livePrice ? `$${formatPrice(livePrice)}` : '•••••'}
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="p-4 rounded-xl bg-gradient-to-br from-[#D4AF37]/12 via-[#070A0F] to-[#070A0F] border border-[#D4AF37]/40 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 text-xs">
                        <Lock className="w-4 h-4 text-[#E5C158] shrink-0" />
                        <span className="text-slate-200 font-medium">
                          {isAr
                            ? 'هذه الصفقة حصرية لمشتركي Pro — مناطق الدخول والأهداف ووقف الخسارة مخفية.'
                            : 'Exclusive Pro Signal — Entry zone, targets, and Stop Loss are locked.'}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => navigate('/pricing')}
                        className="px-4 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#070A0F] text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
                      >
                        <Crown className="w-3.5 h-3.5" />
                        <span>{isAr ? 'اشترك في Pro لفتح الإشارة' : 'Subscribe to Pro to Unlock'}</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    {/* Entry / SL / Live Price */}
                    <div className="grid grid-cols-3 gap-2 font-mono-num text-xs">
                      <div className="p-2.5 rounded-lg bg-[#070A0F] border border-white/8">
                        <div className="text-slate-500 text-[10px]">
                          {isAr ? 'منطقة الدخول' : 'Entry Zone'}
                        </div>
                        <div className="text-slate-100 font-semibold mt-0.5">
                          {singleEntry
                            ? formatPrice(sig.entryLow)
                            : `${formatPrice(sig.entryLow)} – ${formatPrice(sig.entryHigh)}`}
                        </div>
                      </div>

                      <div
                        className={`p-2.5 rounded-lg bg-[#070A0F] border ${
                          sig.status === 'STOP_LOSS_HIT'
                            ? 'border-[#EF4444]/55 bg-[#EF4444]/10'
                            : 'border-white/8'
                        }`}
                      >
                        <div className="text-slate-500 text-[10px]">
                          {isAr ? 'وقف الخسارة (SL)' : 'Stop Loss'}
                        </div>
                        <div className="text-[#EF4444] font-semibold mt-0.5">
                          {formatPrice(sig.stopLoss)}
                        </div>
                      </div>

                      <div className="p-2.5 rounded-lg bg-[#070A0F] border border-white/8">
                        <div className="text-slate-500 text-[10px]">
                          {sig.closePrice && isSignalMonitoringTerminal(sig.status)
                            ? isAr
                              ? 'سعر الإغلاق'
                              : 'Close Price'
                            : isAr
                              ? 'السعر الحالي'
                              : 'Live Price'}
                        </div>
                        <div className="text-[#E5C158] font-semibold mt-0.5">
                          {sig.closePrice && isSignalMonitoringTerminal(sig.status)
                            ? `$${formatPrice(sig.closePrice)}`
                            : livePrice
                              ? `$${formatPrice(livePrice)}`
                              : '—'}
                        </div>
                      </div>
                    </div>

                    {/* Take-Profit Plan with % Allocations & Next Highlight */}
                    <div className="space-y-1.5">
                      <div className="text-[11px] text-slate-400 font-semibold">
                        {isAr ? 'خطة جني الأرباح (توزيع الكمية):' : 'Take-Profit Plan (Allocation):'}
                      </div>
                      <div className="grid grid-cols-3 gap-2 font-mono-num text-xs">
                        {[
                          { key: 'TP1' as const, price: sig.tp1, alloc: alloc1, hit: tp1Hit },
                          { key: 'TP2' as const, price: sig.tp2, alloc: alloc2, hit: tp2Hit },
                          { key: 'TP3' as const, price: sig.tp3, alloc: alloc3, hit: tp3Hit },
                        ].map((tp) => {
                          const isNext = nextTargetKey === tp.key;
                          return (
                            <div
                              key={tp.key}
                              className={`p-2.5 rounded-lg border ${
                                tp.hit
                                  ? 'bg-[#10B981]/10 border-[#10B981]/45'
                                  : isNext
                                    ? 'bg-[#D4AF37]/10 border-[#D4AF37]/45'
                                    : 'bg-[#070A0F] border-white/8'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1 text-[10px]">
                                <span className="font-bold text-slate-300">{tp.key}</span>
                                <span className="text-slate-400">{tp.alloc}%</span>
                              </div>
                              <div className="text-[#10B981] font-bold mt-1">
                                {formatPrice(tp.price)}
                              </div>
                              <div className="mt-1 text-[10px] font-semibold">
                                {tp.hit ? (
                                  <span className="text-[#10B981]">
                                    {isAr ? '✓ تحقق' : '✓ Hit'}
                                  </span>
                                ) : isNext ? (
                                  <span className="text-[#E5C158]">
                                    {isAr ? '● التالي' : '● Next'}
                                  </span>
                                ) : (
                                  <span className="text-slate-500">
                                    {isAr ? 'منتظر' : 'Queued'}
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {sig.explanation && (
                      <p className="text-xs text-slate-300 leading-relaxed">{sig.explanation}</p>
                    )}

                    {sig.ambiguityNote && (
                      <div className="p-2.5 rounded-lg bg-[#D4AF37]/10 border border-[#D4AF37]/30 text-[11px] text-[#E5C158] flex items-center gap-2">
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        <span>{sig.ambiguityNote}</span>
                      </div>
                    )}
                  </>
                )}

                {/* Open in Binance + Signal ID + Updated Timestamp */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/8 pt-3">
                  <div className="text-[11px] font-mono-num text-slate-400 flex flex-wrap items-center gap-2">
                    <span>{isLockedForViewer ? 'PRO SIGNAL' : `R:R 1:${sig.riskRewardRatio}`}</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-slate-500">ID: {sig.id}</span>
                  </div>

                  <div className="flex items-center gap-2">
                    <a
                      href={binanceSpotUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[32px] px-3 py-1.5 rounded-lg border border-[#D4AF37]/35 bg-[#D4AF37]/10 hover:bg-[#D4AF37]/20 text-[11px] font-bold text-[#E5C158] inline-flex items-center gap-1.5"
                    >
                      <span>{isAr ? 'افتح في Binance' : 'Open in Binance'}</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>

                {/* Admin Only Row Controls (Edit, Tier Toggle, Close TP, Close SL, Close, Delete) */}
                {hasAdminMetadata && (
                  <AdminSignalRowActions
                    signal={sig}
                    livePrice={livePrice}
                    onEdit={() => setEditingSignal(sig)}
                    onUpdated={handleSignalUpdated}
                    onDeleted={handleSignalDeleted}
                  />
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Execution History Log */}
      {events.length > 0 && (
        <div className="bg-[#0D131F] border border-white/10 rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-bold text-[#F8FAFC]">
            {isAr ? 'سجل أحداث وتنفيذ الإشارات' : 'Signal Execution History'}
          </h2>
          <div className="divide-y divide-white/6 text-xs font-mono-num">
            {events.slice(0, 15).map((ev) => {
              const related = signals.find((s) => s.id === ev.signalId);
              const hideEvPrice =
                !hasProAccess && (related?.accessTier === 'PRO' || related?.locked);
              const evColor =
                ev.eventType === 'STOP_LOSS_HIT'
                  ? 'text-[#EF4444]'
                  : ev.eventType === 'TP1_HIT' || ev.eventType === 'TP2_HIT' || ev.eventType === 'TP3_HIT'
                    ? 'text-[#10B981]'
                    : ev.eventType === 'CANCELLED'
                      ? 'text-slate-400'
                      : 'text-[#E5C158]';
              return (
                <div key={ev.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-[#F8FAFC]">{ev.symbol}</span>
                  <span className={evColor}>{ev.eventType}</span>
                  <span className="text-slate-300">
                    {hideEvPrice ? '•••••' : `$${formatPrice(ev.triggerPrice)}`}
                  </span>
                  <span className={ev.resultPercent >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'}>
                    {formatPercent(ev.resultPercent)}
                  </span>
                  <span className="text-slate-500">{formatTimestamp(ev.occurredAt, language)}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Admin Edit Modal */}
      {hasAdminMetadata && (
        <SignalEditModal
          signal={editingSignal}
          onClose={() => setEditingSignal(null)}
          onSaved={handleSignalUpdated}
        />
      )}
    </div>
  );
}
