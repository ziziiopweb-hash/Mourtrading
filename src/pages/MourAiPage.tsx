import React, { useEffect, useState } from 'react';
import { Bot, Crown, History, Infinity as InfinityIcon, KeyRound, ScanLine } from 'lucide-react';
import { AiReportView } from '../components/AiReportView.tsx';
import { GeminiKeyPanel } from '../components/GeminiKeyPanel.tsx';
import { useApp } from '../contexts/AppContext.tsx';
import { formatTimestamp } from '../lib/formatters.ts';
import {
  GEMINI_KEY_UPDATED_EVENT,
  formatGeminiApiError,
  getBrowserAiQuota,
  hasBrowserGeminiKey,
  recordBrowserAiUsage,
  runMarketAnalysisBrowser,
  type BrowserAiQuota,
  type SpotTradingStyle,
} from '../lib/geminiBrowser.ts';
import type { AiAnalysisReport, Timeframe } from '../types/trading.ts';

const TIMEFRAMES: Timeframe[] = ['1m', '5m', '15m', '1h', '4h', '1d', '1w'];

export function MourAiPage() {
  const { language, t, navigate, user, isPro, isAdmin, tickers, route } = useApp();
  const isAr = language === 'ar';
  const hasProAccess = Boolean(isPro || isAdmin);
  const [geminiReady, setGeminiReady] = useState<boolean>(() => hasBrowserGeminiKey());
  const [keySettingsOpen, setKeySettingsOpen] = useState(false);

  useEffect(() => {
    const syncKey = () => {
      const ready = hasBrowserGeminiKey();
      setGeminiReady(ready);
      if (ready) setError(null);
    };
    window.addEventListener(GEMINI_KEY_UPDATED_EVENT, syncKey);
    window.addEventListener('storage', syncKey);
    return () => {
      window.removeEventListener(GEMINI_KEY_UPDATED_EVENT, syncKey);
      window.removeEventListener('storage', syncKey);
    };
  }, []);

  const initialSymbol =
    new URLSearchParams(route.split('?')[1] || '').get('symbol')?.toUpperCase() || 'BTCUSDT';

  const [symbol, setSymbol] = useState(initialSymbol);
  const [timeframe, setTimeframe] = useState<Timeframe>('4h');
  const [tradingStyle, setTradingStyle] = useState<SpotTradingStyle>('SPOT_SWING');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<AiAnalysisReport | null>(null);
  const [history, setHistory] = useState<AiAnalysisReport[]>([]);
  const [quota, setQuota] = useState<BrowserAiQuota>(() =>
    getBrowserAiQuota(user?.uid, hasProAccess),
  );

  useEffect(() => {
    setQuota(getBrowserAiQuota(user?.uid, hasProAccess));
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
  }, [user, hasProAccess]);

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      navigate('/login');
      return;
    }

    const currQuota = getBrowserAiQuota(user.uid, hasProAccess);
    setQuota(currQuota);
    if (!currQuota.unlimited && (currQuota.remaining24h ?? 0) <= 0) {
      setError(
        isAr
          ? 'لقد استنفدت التحليلات المجانية المتاحة اليوم (3 تحليلات يومياً).'
          : 'Daily free limit reached (3 analyses / 24h).',
      );
      return;
    }

    setError(null);
    setLoading(true);
    try {
      const generated = await runMarketAnalysisBrowser({
        symbol: symbol.trim().toUpperCase(),
        timeframe,
        tradingStyle,
        language,
      });
      setReport(generated);
      setQuota(recordBrowserAiUsage(user.uid, hasProAccess));

      setHistory((prev) => {
        const next = [generated, ...prev.filter((h) => h.id !== generated.id)].slice(0, 12);
        try {
          localStorage.setItem(`mourtrading_ai_history_v1:${user.uid}`, JSON.stringify(next));
        } catch {
          // ignore
        }
        return next;
      });
    } catch (err) {
      setError(formatGeminiApiError(err, language));
    } finally {
      setLoading(false);
    }
  };

  const freeLimitExhausted = Boolean(
    user && !hasProAccess && !quota.unlimited && (quota.remaining24h ?? 3) <= 0,
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#F8FAFC] flex items-center gap-2.5">
            <Bot className="w-6 h-6 text-[#D4AF37]" />
            <span>{t.ai.title}</span>
            {hasProAccess && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-gradient-to-r from-[#D4AF37] to-[#E5C158] text-[#070A0F] text-xs font-extrabold">
                <Crown className="w-3.5 h-3.5" />
                <span>PRO</span>
              </span>
            )}
          </h1>
          <p className="text-xs text-slate-400 mt-1">{t.ai.disclaimer}</p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setKeySettingsOpen((prev) => !prev)}
            className={`min-h-[40px] px-3.5 py-2 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
              geminiReady
                ? 'border-white/12 bg-[#0D131F] hover:border-[#D4AF37]/40 text-slate-300'
                : 'border-[#D4AF37]/50 bg-[#D4AF37]/10 hover:bg-[#D4AF37]/20 text-[#E5C158]'
            }`}
          >
            <KeyRound className="w-4 h-4" />
            <span>{isAr ? 'إعداد المفتاح' : 'Key Settings'}</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/ai/vision')}
            className="min-h-[40px] px-4 py-2 rounded-xl border border-[#D4AF37]/35 bg-[#0D131F] hover:bg-[#D4AF37]/10 text-xs font-semibold text-[#E5C158] flex items-center gap-2 cursor-pointer"
          >
            <ScanLine className="w-4 h-4" />
            <span>{t.nav.vision}</span>
          </button>
        </div>
      </div>

      <GeminiKeyPanel
        open={keySettingsOpen}
        onClose={() => setKeySettingsOpen(false)}
        onSaved={() => {
          setGeminiReady(true);
          setError(null);
        }}
      />

      {/* Analysis Request Form */}
      <form
        onSubmit={handleAnalyze}
        className="bg-[#0D131F] border border-white/10 rounded-xl p-5 grid grid-cols-1 md:grid-cols-5 gap-4 items-end"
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
          <label className="block text-xs text-slate-300 font-medium">
            {isAr ? 'الأسلوب' : 'Style'}
          </label>
          <select
            value={tradingStyle}
            onChange={(e) => setTradingStyle(e.target.value as SpotTradingStyle)}
            className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#070A0F] border border-white/12 text-sm text-[#F8FAFC] focus:outline-none focus:border-[#D4AF37]"
          >
            <option value="SPOT_SWING">{isAr ? 'سبوت سوينغ' : 'Spot Swing'}</option>
            <option value="SPOT_SCALP">{isAr ? 'سبوت لحظي' : 'Spot Scalp'}</option>
            <option value="SPOT_GENERAL">{isAr ? 'سبوت عام' : 'Spot General'}</option>
          </select>
        </div>

        <div className="space-y-1.5">
          <div className="text-xs text-slate-400">{t.ai.quotaLabel}</div>
          <div className="min-h-[44px] px-3.5 rounded-xl bg-[#070A0F] border border-white/8 flex items-center justify-between font-mono-num text-sm">
            {hasProAccess || quota.unlimited ? (
              <span className="text-[#10B981] font-bold inline-flex items-center gap-1.5 text-xs">
                <InfinityIcon className="w-4 h-4" />
                <span>{isAr ? 'غير محدود' : 'Unlimited'}</span>
              </span>
            ) : (
              <span className={freeLimitExhausted ? 'text-[#EF4444] font-bold' : 'text-slate-300'}>
                {`${quota.remaining24h ?? 3} / 3`}
              </span>
            )}
            <span className="text-xs text-[#D4AF37] font-bold">
              {user ? (hasProAccess ? 'PRO' : 'FREE') : isAr ? 'يتطلب دخول' : 'Login Req.'}
            </span>
          </div>
        </div>

        <button
          type="submit"
          disabled={loading || freeLimitExhausted}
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
                ? 'قم بالترقية إلى خطة Pro للحصول على تحليلات ذكاء اصطناعي غير محدودة.'
                : 'Upgrade to Pro for unlimited AI analyses plus full Support/Resistance zones.'}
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
        <div className="p-4 rounded-xl bg-[#EF4444]/10 border border-[#EF4444]/30 text-sm text-[#FCA5A5]">
          {error}
        </div>
      )}

      {report && <AiReportView report={report} />}

      {/* Saved History */}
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
                  type="button"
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
