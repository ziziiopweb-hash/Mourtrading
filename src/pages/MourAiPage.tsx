import React, { useEffect, useState } from 'react';
import { Bot, Crown, History, Infinity as InfinityIcon, ScanLine } from 'lucide-react';
import { useApp } from '../contexts/AppContext.tsx';
import { ApiError, apiFetch, isEndpointUnavailableError } from '../lib/api.ts';
import { formatTimestamp } from '../lib/formatters.ts';
import { AiReportView } from '../components/AiReportView.tsx';
import { ConfigNotice } from '../components/ConfigNotice.tsx';
import type { AiAnalysisReport, Timeframe } from '../types/trading.ts';

const TIMEFRAMES: Timeframe[] = ['1m', '5m', '15m', '1h', '4h', '1d', '1w'];

interface QuotaState {
  used24h: number;
  limit24h: number | null;
  remaining24h: number | null;
  unlimited?: boolean;
}

export function MourAiPage() {
  const { language, t, navigate, user, isPro, tickers, route, readiness } = useApp();
  const isAr = language === 'ar';

  const initialSymbol = new URLSearchParams(route.split('?')[1] || '').get('symbol')?.toUpperCase() || 'BTCUSDT';

  const [symbol, setSymbol] = useState(initialSymbol);
  const [timeframe, setTimeframe] = useState<Timeframe>('4h');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [upgradeRequired, setUpgradeRequired] = useState(false);
  const [missingVars, setMissingVars] = useState<string[] | undefined>(undefined);
  const [report, setReport] = useState<AiAnalysisReport | null>(null);
  const [history, setHistory] = useState<AiAnalysisReport[]>([]);
  const [quota, setQuota] = useState<QuotaState | null>(null);

  useEffect(() => {
    if (!user) return;
    try {
      const rawHist = localStorage.getItem(`mourtrading_ai_history_v1:${user.uid}`);
      if (rawHist) {
        const parsed = JSON.parse(rawHist);
        if (Array.isArray(parsed)) setHistory(parsed as AiAnalysisReport[]);
      }
    } catch {
      // ignore
    }

    if (isPro) {
      setQuota({ used24h: 0, limit24h: null, remaining24h: null, unlimited: true });
      setUpgradeRequired(false);
    } else {
      try {
        const rawUsage = localStorage.getItem(`mourtrading_ai_usage_v1:${user.uid}`);
        const timestamps = rawUsage ? (JSON.parse(rawUsage) as number[]) : [];
        const cutoff = Date.now() - 24 * 60 * 60 * 1000;
        const used = Array.isArray(timestamps) ? timestamps.filter((ts) => ts > cutoff).length : 0;
        const rem = Math.max(0, 3 - used);
        setQuota({ used24h: used, limit24h: 3, remaining24h: rem, unlimited: false });
        setUpgradeRequired(rem <= 0);
      } catch {
        setQuota({ used24h: 0, limit24h: 3, remaining24h: 3, unlimited: false });
        setUpgradeRequired(false);
      }
    }
  }, [user, isPro]);

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      navigate('/login');
      return;
    }
    setError(null);
    setMissingVars(undefined);
    setLoading(true);
    try {
      const res = await apiFetch<{
        report: AiAnalysisReport;
        quota: QuotaState;
      }>('/api/ai/analyze', {
        method: 'POST',
        body: JSON.stringify({ symbol: symbol.trim().toUpperCase(), timeframe, language }),
      });
      setReport(res.report);
      setQuota(res.quota);
      setUpgradeRequired(false);
      setHistory((prev) => {
        const next = [res.report, ...prev.filter((h) => h.id !== res.report.id)].slice(0, 12);
        try {
          localStorage.setItem(`mourtrading_ai_history_v1:${user.uid}`, JSON.stringify(next));
          const rawUsage = localStorage.getItem(`mourtrading_ai_usage_v1:${user.uid}`);
          const prevTs = rawUsage ? (JSON.parse(rawUsage) as number[]) : [];
          const cutoff = Date.now() - 24 * 60 * 60 * 1000;
          const nextTs = [...(Array.isArray(prevTs) ? prevTs.filter((ts) => ts > cutoff) : []), Date.now()];
          localStorage.setItem(`mourtrading_ai_usage_v1:${user.uid}`, JSON.stringify(nextTs));
        } catch {
          // ignore
        }
        return next;
      });
    } catch (err) {
      if (isEndpointUnavailableError(err)) {
        setError(
          isAr
            ? 'خدمة التحليل الذكي عبر الخادم غير متاحة على الاستضافة الثابتة الحالية.'
            : 'Server-side AI analysis service is unavailable in static preview mode.',
        );
      } else if (err instanceof ApiError) {
        setError(err.message);
        setMissingVars(err.missingVars);
        if (err.status === 429) {
          setUpgradeRequired(true);
          setQuota((prev) =>
            prev ? { ...prev, remaining24h: 0 } : { used24h: 3, limit24h: 3, remaining24h: 0, unlimited: false },
          );
        }
      } else {
        setError(err instanceof Error ? err.message : 'Analysis failed');
      }
    } finally {
      setLoading(false);
    }
  };

  const freeLimitExhausted = Boolean(
    user && !isPro && (upgradeRequired || (quota && !quota.unlimited && (quota.remaining24h ?? 3) <= 0)),
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#F8FAFC] flex items-center gap-2.5">
            <Bot className="w-6 h-6 text-[#D4AF37]" />
            <span>{t.ai.title}</span>
            {isPro && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-gradient-to-r from-[#D4AF37] to-[#E5C158] text-[#070A0F] text-xs font-extrabold">
                <Crown className="w-3.5 h-3.5" />
                <span>PRO</span>
              </span>
            )}
          </h1>
          <p className="text-xs text-slate-400 mt-1">{t.ai.disclaimer}</p>
        </div>

        <button
          onClick={() => navigate('/ai/vision')}
          className="min-h-[40px] px-4 py-2 rounded-xl border border-[#D4AF37]/35 bg-[#0D131F] hover:bg-[#D4AF37]/10 text-xs font-semibold text-[#E5C158] flex items-center gap-2 cursor-pointer"
        >
          <ScanLine className="w-4 h-4" />
          <span>{t.nav.vision}</span>
        </button>
      </div>

      {readiness && (!readiness.geminiAi.configured || !readiness.clerk.configured) && (
        <ConfigNotice
          title={isAr ? 'يتطلب تهيئة Gemini و Clerk للتحليل الموثق' : 'Gemini & Clerk Configuration Required'}
          message={
            isAr
              ? 'تشغيل محرك Mour AI وتطبيق الحد اليومي (3 تحليلات / 24 ساعة للمجاني) يتطلب توفر المفاتيح التالية.'
              : 'Running Mour AI and enforcing the 3/24h rolling free quota require these environment variables.'
          }
          missingVars={[
            ...readiness.geminiAi.missingVars,
            ...readiness.clerk.missingVars,
          ]}
        />
      )}

      {/* Analysis Request Form */}
      <form
        onSubmit={handleAnalyze}
        className="bg-[#0D131F] border border-white/10 rounded-xl p-5 grid grid-cols-1 md:grid-cols-4 gap-4 items-end"
      >
        <div className="space-y-1.5">
          <label className="block text-xs text-slate-300 font-medium">{t.ai.selectPair}</label>
          <input
            type="text"
            list="mour-spot-pairs"
            dir="ltr"
            value={symbol}
            onChange={(e) => setSymbol(e.target.value.toUpperCase())}
            placeholder="BTCUSDT"
            className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#070A0F] border border-white/12 text-sm font-mono-num text-[#F8FAFC] focus:outline-none focus:border-[#D4AF37]"
          />
          <datalist id="mour-spot-pairs">
            {tickers.slice(0, 120).map((tk) => (
              <option key={tk.symbol} value={tk.symbol} />
            ))}
          </datalist>
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs text-slate-300 font-medium">{t.ai.selectTf}</label>
          <select
            value={timeframe}
            onChange={(e) => setTimeframe(e.target.value as Timeframe)}
            dir="ltr"
            className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#070A0F] border border-white/12 text-sm font-mono-num text-[#F8FAFC] focus:outline-none focus:border-[#D4AF37]"
          >
            {TIMEFRAMES.map((tf) => (
              <option key={tf} value={tf}>
                {tf.toUpperCase()}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <div className="text-xs text-slate-400">{t.ai.quotaLabel}</div>
          <div className="min-h-[44px] px-3.5 rounded-xl bg-[#070A0F] border border-white/8 flex items-center justify-between font-mono-num text-sm">
            {isPro || quota?.unlimited ? (
              <span className="text-[#10B981] font-bold inline-flex items-center gap-1.5 text-xs">
                <InfinityIcon className="w-4 h-4" />
                <span>{isAr ? 'تحليلات غير محدودة' : 'Unlimited'}</span>
              </span>
            ) : (
              <span className={freeLimitExhausted ? 'text-[#EF4444] font-bold' : 'text-slate-300'}>
                {quota && quota.limit24h !== null
                  ? `${quota.remaining24h ?? 0} / ${quota.limit24h}`
                  : user
                    ? '3 / 3'
                    : '3 / 24h'}
              </span>
            )}
            <span className="text-xs text-[#D4AF37] font-bold">
              {user ? (isPro ? 'PRO' : 'FREE') : isAr ? 'يتطلب دخول' : 'Login Req.'}
            </span>
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full min-h-[44px] px-5 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] disabled:opacity-50 text-[#070A0F] font-bold text-sm transition-colors cursor-pointer"
        >
          {loading ? t.ai.analyzing : user ? t.ai.runAnalysis : t.nav.login}
        </button>
      </form>

      {freeLimitExhausted && (
        <div className="p-4 rounded-xl bg-gradient-to-r from-[#D4AF37]/15 via-[#D4AF37]/8 to-[#0D131F] border border-[#D4AF37]/45 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-sm font-bold text-[#F8FAFC] flex items-center gap-2">
              <Crown className="w-4 h-4 text-[#E5C158]" />
              <span>
                {isAr
                  ? 'لقد استنفدت التحليلات المجانية المتاحة اليوم (3 تحليلات يومياً)'
                  : 'Daily Free AI Limit Reached (3 Analyses / Day)'}
              </span>
            </div>
            <p className="text-xs text-slate-300">
              {isAr
                ? 'قم بالترقية إلى خطة Pro للحصول على تحليلات ذكاء اصطناعي غير محدودة مع عرض مناطق الدعم والمقاومة ونسبة المخاطرة إلى العائد.'
                : 'Upgrade to Pro for unlimited AI analyses plus Support/Resistance zones and Risk/Reward breakdowns.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/pricing')}
            className="px-4 py-2.5 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#070A0F] text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <Crown className="w-3.5 h-3.5" />
            <span>{isAr ? 'الترقية إلى خطة Pro' : 'Upgrade to Pro'}</span>
          </button>
        </div>
      )}

      {error && !freeLimitExhausted && (
        <div className="p-4 rounded-xl bg-[#EF4444]/10 border border-[#EF4444]/30 text-sm text-[#EF4444] space-y-1">
          <div>{error}</div>
          {missingVars && missingVars.length > 0 && (
            <div className="text-xs font-mono-num text-slate-300" dir="ltr">
              Missing env: {missingVars.join(', ')}
            </div>
          )}
        </div>
      )}

      {report && <AiReportView report={report} />}

      {/* Saved Supabase History */}
      {user && (
        <div className="bg-[#0D131F] border border-white/10 rounded-xl p-5 space-y-4">
          <h2 className="text-base font-bold text-[#F8FAFC] flex items-center gap-2">
            <History className="w-4 h-4 text-[#D4AF37]" />
            <span>{isAr ? 'سجل تحليلات Mour AI المحفوظة' : 'Saved Mour AI Analysis History'}</span>
          </h2>

          {history.length === 0 ? (
            <p className="text-xs text-slate-400">
              {isAr ? 'لا توجد تحليلات محفوظة بعد.' : 'No saved analyses yet.'}
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {history.map((item) => (
                <button
                  key={item.id}
                  onClick={() => setReport(item)}
                  className="text-start p-3.5 rounded-xl bg-[#070A0F] border border-white/8 hover:border-[#D4AF37]/40 transition-colors space-y-1.5 cursor-pointer"
                >
                  <div className="flex items-center justify-between font-mono-num text-xs">
                    <span className="font-bold text-[#F8FAFC]">
                      {item.symbol} · {item.timeframe.toUpperCase()}
                    </span>
                    <span
                      className={
                        item.verdict === 'BUY'
                          ? 'text-[#10B981]'
                          : item.verdict === 'AVOID'
                            ? 'text-[#EF4444]'
                            : 'text-[#E5C158]'
                      }
                    >
                      {item.verdict}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400 font-mono-num">
                    {formatTimestamp(item.createdAt, language)}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
