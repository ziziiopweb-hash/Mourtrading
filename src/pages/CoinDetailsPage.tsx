import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  BellPlus,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Star,
  Trash2,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext.tsx';
import {
  ALERTS_UPDATED_EVENT,
  createLocalAlert,
  deleteLocalAlert,
  evaluateAlertsAgainstTickers,
  readLocalAlerts,
  resolveAlertsScopeUid,
} from '../lib/alertsStorage.ts';
import {
  fetchDirectBinanceIndicators,
  fetchDirectBinanceMultiTimeframe,
  fetchDirectBinanceOrderBook,
  formatMarketFeedError,
} from '../lib/binancePublic.ts';
import { formatCompactVolume, formatPercent, formatPrice, formatTimestamp } from '../lib/formatters.ts';
import { TradingChart } from '../components/TradingChart.tsx';
import type {
  OhlcvCandle,
  OrderBookSnapshot,
  PriceAlert,
  TechnicalIndicatorsSummary,
  Timeframe,
} from '../types/trading.ts';

function formatPresetInputPrice(price: number): string {
  if (!Number.isFinite(price) || price <= 0) return '';
  if (price >= 1000) return price.toFixed(2).replace(/\.?0+$/, '');
  if (price >= 1) return price.toFixed(4).replace(/\.?0+$/, '');
  return Number(price.toPrecision(6)).toString();
}

export function CoinDetailsPage({ symbol }: { symbol: string }) {
  const { language, t, navigate, tickerMap, watchlist, toggleWatchlist, user } = useApp();
  const isAr = language === 'ar';
  const upperSymbol = symbol.toUpperCase();
  const liveTicker = tickerMap.get(upperSymbol);
  const scopeUid = resolveAlertsScopeUid(user?.uid);

  const [timeframe, setTimeframe] = useState<Timeframe>('1h');
  const [candles, setCandles] = useState<OhlcvCandle[]>([]);
  const [summary, setSummary] = useState<TechnicalIndicatorsSummary | null>(null);
  const [multiTf, setMultiTf] = useState<TechnicalIndicatorsSummary[]>([]);
  const [depth, setDepth] = useState<OrderBookSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);

  // LocalStorage-backed Price Alert Monitoring State
  const [alerts, setAlerts] = useState<PriceAlert[]>(() => readLocalAlerts(user?.uid));
  const [alertPanelOpen, setAlertPanelOpen] = useState(true);
  const [alertCondition, setAlertCondition] = useState<PriceAlert['condition']>('ABOVE');
  const [alertConditionManual, setAlertConditionManual] = useState(false);
  const [alertTargetPrice, setAlertTargetPrice] = useState('');
  const [alertTargetPriceUpper, setAlertTargetPriceUpper] = useState('');
  const [alertError, setAlertError] = useState<string | null>(null);
  const [alertNotice, setAlertNotice] = useState<string | null>(null);
  const alertInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let active = true;
    setError(null);
    fetchDirectBinanceIndicators(upperSymbol, timeframe, 350)
      .then((res) => {
        if (!active) return;
        setCandles(res.candles);
        setSummary(res.summary);
      })
      .catch((err) => {
        if (!active) return;
        setError(formatMarketFeedError(err, language));
      });

    return () => {
      active = false;
    };
  }, [upperSymbol, timeframe, language]);

  useEffect(() => {
    let active = true;
    fetchDirectBinanceMultiTimeframe(upperSymbol)
      .then((timeframes) => {
        if (active) setMultiTf(timeframes || []);
      })
      .catch(() => {});

    fetchDirectBinanceOrderBook(upperSymbol, 15)
      .then((book) => {
        if (active) setDepth(book);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [upperSymbol]);

  const starred = watchlist.includes(upperSymbol);
  const currentPrice = liveTicker?.lastPrice ?? summary?.lastPrice ?? 0;
  const changePct = liveTicker?.priceChangePercent ?? 0;
  const up = changePct >= 0;

  // Keep alerts synchronized with localStorage across views/tabs
  useEffect(() => {
    setAlerts(readLocalAlerts(user?.uid));
    if (typeof window === 'undefined') return;

    const syncAlerts = () => {
      setAlerts(readLocalAlerts(user?.uid));
    };

    const handleStorage = (event: StorageEvent) => {
      if (!event.key || event.key.endsWith(`:${scopeUid}`)) {
        syncAlerts();
      }
    };

    window.addEventListener(ALERTS_UPDATED_EVENT, syncAlerts);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener(ALERTS_UPDATED_EVENT, syncAlerts);
      window.removeEventListener('storage', handleStorage);
    };
  }, [user?.uid, scopeUid]);

  // Evaluate active alerts against live price updates
  useEffect(() => {
    if (alerts.length === 0) return;
    const fallback = currentPrice > 0 ? { [upperSymbol]: currentPrice } : undefined;
    if (tickerMap.size === 0 && !fallback) return;

    const result = evaluateAlertsAgainstTickers(user?.uid, alerts, tickerMap, fallback);
    if (result.changed) {
      setAlerts(result.alerts);
      const hitForPair = result.newlyTriggered.find((a) => a.symbol === upperSymbol);
      if (hitForPair) {
        setAlertNotice(
          isAr
            ? `تم تفعيل تنبيه ${hitForPair.symbol} عند السعر $${formatPrice(hitForPair.targetPrice)}`
            : `Price alert triggered for ${hitForPair.symbol} at $${formatPrice(hitForPair.targetPrice)}.`,
        );
      }
    }
  }, [alerts, tickerMap, currentPrice, upperSymbol, user?.uid, isAr]);

  // Reset per-pair draft form feedback when navigating to another coin
  useEffect(() => {
    setAlertTargetPrice('');
    setAlertTargetPriceUpper('');
    setAlertError(null);
    setAlertNotice(null);
    setAlertConditionManual(false);
  }, [upperSymbol]);

  const pairAlerts = useMemo(
    () => alerts.filter((a) => a.symbol === upperSymbol),
    [alerts, upperSymbol],
  );
  const activePairAlertsCount = useMemo(
    () => pairAlerts.filter((a) => a.status === 'ACTIVE').length,
    [pairAlerts],
  );

  const handleOpenAlertPanel = () => {
    setAlertPanelOpen(true);
    setTimeout(() => {
      alertInputRef.current?.focus();
    }, 40);
  };

  const handleTargetPriceInput = (rawValue: string) => {
    setAlertTargetPrice(rawValue);
    setAlertError(null);
    const parsed = Number(rawValue);
    if (!alertConditionManual && Number.isFinite(parsed) && parsed > 0 && currentPrice > 0) {
      setAlertCondition(parsed < currentPrice ? 'BELOW' : 'ABOVE');
    }
  };

  const applyPresetTarget = (price: number, cond?: PriceAlert['condition']) => {
    if (!Number.isFinite(price) || price <= 0) return;
    setAlertPanelOpen(true);
    setAlertError(null);
    setAlertTargetPrice(formatPresetInputPrice(price));
    if (cond) {
      setAlertCondition(cond);
      setAlertConditionManual(true);
    } else if (currentPrice > 0) {
      setAlertCondition(price < currentPrice ? 'BELOW' : 'ABOVE');
      setAlertConditionManual(false);
    }
  };

  const handleSetPriceAlert = (e: React.FormEvent) => {
    e.preventDefault();
    setAlertError(null);
    setAlertNotice(null);

    const numTarget = Number(alertTargetPrice);
    const numUpper = alertCondition === 'ENTRY_ZONE' && alertTargetPriceUpper ? Number(alertTargetPriceUpper) : undefined;

    const result = createLocalAlert({
      uid: user?.uid,
      symbol: upperSymbol,
      condition: alertCondition,
      targetPrice: numTarget,
      targetPriceUpper: numUpper,
    });

    if (result.error === 'INVALID_INPUT') {
      setAlertError(
        isAr
          ? 'يرجى إدخال سعر مستهدف صحيح أكبر من صفر.'
          : 'Please enter a valid target price greater than zero.',
      );
      return;
    }

    if (result.error === 'DUPLICATE') {
      setAlertError(
        isAr
          ? 'يوجد تنبيه نشط مطابق مسجل مسبقاً لهذا السعر.'
          : 'An identical active alert already exists for this target price.',
      );
      return;
    }

    setAlerts(result.alerts);
    setAlertTargetPrice('');
    setAlertTargetPriceUpper('');
    setAlertConditionManual(false);
    setAlertNotice(
      isAr
        ? `تمت إضافة تنبيه ${upperSymbol} عند $${formatPrice(result.alert?.targetPrice)} إلى المراقبة.`
        : `Price alert for ${upperSymbol} at $${formatPrice(result.alert?.targetPrice)} added to monitoring.`,
    );
  };

  const handleDeleteAlert = (id: string) => {
    const next = deleteLocalAlert(user?.uid, id);
    setAlerts(next);
  };

  const conditionLabel = (cond: PriceAlert['condition']) => {
    if (cond === 'ABOVE') return isAr ? 'أعلى من' : 'Above';
    if (cond === 'BELOW') return isAr ? 'أقل من' : 'Below';
    if (cond === 'TP_TARGET') return isAr ? 'جني أرباح' : 'TP Target';
    if (cond === 'SL_TARGET') return isAr ? 'وقف خسارة' : 'SL Target';
    return isAr ? 'منطقة دخول' : 'Entry Zone';
  };

  return (
    <div className="space-y-6">
      {/* Coin Header */}
      <div className="bg-[#0D131F] border border-white/10 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold font-mono-num text-[#F8FAFC]">{upperSymbol}</h1>
            <button
              onClick={() => toggleWatchlist(upperSymbol)}
              className="p-1.5 rounded-lg border border-white/10 hover:border-[#D4AF37]/40 cursor-pointer"
              aria-label="Toggle watchlist"
            >
              <Star className={`w-4 h-4 ${starred ? 'fill-[#D4AF37] text-[#D4AF37]' : 'text-slate-400'}`} />
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-400 font-mono-num">
            <span>24h H: ${formatPrice(liveTicker?.highPrice)}</span>
            <span>24h L: ${formatPrice(liveTicker?.lowPrice)}</span>
            <span>24h Vol: {formatCompactVolume(liveTicker?.quoteVolume)}</span>
            <span>{formatTimestamp(liveTicker?.updatedAt, language)}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <div className="text-end font-mono-num">
            <div className="text-2xl font-bold text-[#F8FAFC]">${formatPrice(currentPrice)}</div>
            <div className={`text-xs font-semibold inline-flex items-center gap-1 ${up ? 'text-[#10B981]' : 'text-[#EF4444]'}`}>
              {up ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
              {formatPercent(changePct)}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => navigate(`/ai?symbol=${upperSymbol}`)}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#070A0F] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Bot className="w-4 h-4" />
              <span>{isAr ? 'تحليل Mour AI' : 'Analyze with AI'}</span>
            </button>
            <button
              type="button"
              onClick={handleOpenAlertPanel}
              className="min-h-[40px] px-3 py-2 rounded-xl border border-white/12 bg-[#070A0F] hover:border-[#D4AF37]/40 text-xs text-slate-200 flex items-center gap-1.5 cursor-pointer"
            >
              <BellPlus className="w-4 h-4 text-[#D4AF37]" />
              <span>{isAr ? 'تعيين تنبيه سعري' : 'Set Price Alert'}</span>
              {activePairAlertsCount > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-[#D4AF37]/20 text-[#E5C158] font-mono-num text-[10px] font-bold">
                  {activePairAlertsCount}
                </span>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Inline Set Price Alert & LocalStorage Monitoring Panel */}
      <section
        aria-label={isAr ? 'تعيين تنبيه سعري' : 'Set Price Alert'}
        className="bg-[#0D131F] border border-white/10 rounded-xl p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <BellPlus className="w-5 h-5 text-[#D4AF37]" />
            <div>
              <h2 className="text-sm font-bold text-[#F8FAFC] flex items-center gap-2">
                <span>{isAr ? `تنبيه السعر — ${upperSymbol}` : `Set Price Alert — ${upperSymbol}`}</span>
                {activePairAlertsCount > 0 && (
                  <span className="text-[11px] font-mono-num font-semibold text-[#E5C158]">
                    ({activePairAlertsCount} {isAr ? 'نشط' : 'active'})
                  </span>
                )}
              </h2>
              <p className="text-[11px] text-slate-400">
                {isAr
                  ? 'يُحفظ التنبيه محلياً في المتصفح وتتم مراقبته تلقائياً مقابل السعر المباشر.'
                  : 'Saved locally in browser storage and monitored live against incoming ticker prices.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => navigate(`/alerts?symbol=${upperSymbol}`)}
              className="px-2.5 py-1.5 rounded-lg border border-white/10 bg-[#070A0F] hover:border-[#D4AF37]/40 text-[11px] text-slate-300 flex items-center gap-1 cursor-pointer"
            >
              <span>{isAr ? 'كل التنبيهات' : 'All Alerts'}</span>
              <ArrowUpRight className="w-3.5 h-3.5 text-[#D4AF37]" />
            </button>
            <button
              type="button"
              onClick={() => setAlertPanelOpen((prev) => !prev)}
              aria-expanded={alertPanelOpen}
              className="p-1.5 rounded-lg border border-white/10 bg-[#070A0F] hover:border-[#D4AF37]/40 text-slate-300 cursor-pointer"
              aria-label={alertPanelOpen ? 'Collapse price alert panel' : 'Expand price alert panel'}
            >
              {alertPanelOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {alertPanelOpen && (
          <div className="space-y-4 pt-2 border-t border-white/8">
            <form
              onSubmit={handleSetPriceAlert}
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end"
            >
              <div className="lg:col-span-3">
                <label className="block text-[11px] text-slate-400 mb-1">
                  {isAr ? 'شرط التنبيه' : 'Condition'}
                </label>
                <select
                  value={alertCondition}
                  onChange={(e) => {
                    setAlertCondition(e.target.value as PriceAlert['condition']);
                    setAlertConditionManual(true);
                    setAlertError(null);
                  }}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-[#070A0F] border border-white/12 text-xs text-[#F8FAFC]"
                >
                  <option value="ABOVE">{isAr ? 'السعر أعلى من (ABOVE)' : 'Price Above (ABOVE)'}</option>
                  <option value="BELOW">{isAr ? 'السعر أقل من (BELOW)' : 'Price Below (BELOW)'}</option>
                  <option value="TP_TARGET">{isAr ? 'هدف جني الأرباح (TP)' : 'Take Profit Target (TP)'}</option>
                  <option value="SL_TARGET">{isAr ? 'وقف الخسارة (SL)' : 'Stop Loss Target (SL)'}</option>
                  <option value="ENTRY_ZONE">{isAr ? 'منطقة دخول (ENTRY ZONE)' : 'Entry Zone'}</option>
                </select>
              </div>

              <div className={alertCondition === 'ENTRY_ZONE' ? 'lg:col-span-3' : 'lg:col-span-6'}>
                <label className="block text-[11px] text-slate-400 mb-1">
                  {alertCondition === 'ENTRY_ZONE'
                    ? isAr
                      ? 'الحد الأدنى للسعر ($)'
                      : 'Lower Target Price ($)'
                    : isAr
                      ? 'السعر المستهدف ($)'
                      : 'Target Price ($)'}
                </label>
                <input
                  ref={alertInputRef}
                  type="number"
                  step="any"
                  min="0"
                  required
                  dir="ltr"
                  value={alertTargetPrice}
                  onChange={(e) => handleTargetPriceInput(e.target.value)}
                  placeholder={currentPrice > 0 ? formatPresetInputPrice(currentPrice) : '0.00'}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-[#070A0F] border border-white/12 text-sm font-mono-num text-[#F8FAFC] placeholder:text-slate-500 focus:outline-none focus:border-[#D4AF37]/60"
                />
              </div>

              {alertCondition === 'ENTRY_ZONE' && (
                <div className="lg:col-span-3">
                  <label className="block text-[11px] text-slate-400 mb-1">
                    {isAr ? 'الحد الأعلى للسعر ($)' : 'Upper Target Price ($)'}
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    required
                    dir="ltr"
                    value={alertTargetPriceUpper}
                    onChange={(e) => {
                      setAlertTargetPriceUpper(e.target.value);
                      setAlertError(null);
                    }}
                    placeholder={currentPrice > 0 ? formatPresetInputPrice(currentPrice * 1.01) : '0.00'}
                    className="w-full min-h-[40px] px-3 rounded-xl bg-[#070A0F] border border-white/12 text-sm font-mono-num text-[#F8FAFC] placeholder:text-slate-500 focus:outline-none focus:border-[#D4AF37]/60"
                  />
                </div>
              )}

              <div className="lg:col-span-3">
                <button
                  type="submit"
                  className="w-full min-h-[40px] px-4 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#070A0F] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <BellPlus className="w-4 h-4" />
                  <span>{isAr ? 'تفعيل التنبيه' : 'Set Price Alert'}</span>
                </button>
              </div>
            </form>

            {/* Quick percentage & S/R target presets */}
            {currentPrice > 0 && (
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono-num">
                <span className="text-slate-400">{isAr ? 'تعبئة سريعة:' : 'Quick Targets:'}</span>
                {[-5, -2, 2, 5].map((pct) => {
                  const presetPrice = currentPrice * (1 + pct / 100);
                  const isNegative = pct < 0;
                  return (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => applyPresetTarget(presetPrice, isNegative ? 'BELOW' : 'ABOVE')}
                      className={`px-2.5 py-1 rounded-lg border bg-[#070A0F] transition-colors cursor-pointer ${
                        isNegative
                          ? 'border-[#EF4444]/25 text-[#EF4444] hover:border-[#EF4444]/60'
                          : 'border-[#10B981]/25 text-[#10B981] hover:border-[#10B981]/60'
                      }`}
                    >
                      {pct > 0 ? `+${pct}%` : `${pct}%`} (${formatPrice(presetPrice)})
                    </button>
                  );
                })}
                {summary?.supportLevels?.[0] ? (
                  <button
                    type="button"
                    onClick={() => applyPresetTarget(summary.supportLevels[0], 'BELOW')}
                    className="px-2.5 py-1 rounded-lg border border-white/10 bg-[#070A0F] text-slate-300 hover:border-[#D4AF37]/40 cursor-pointer"
                  >
                    S1 (${formatPrice(summary.supportLevels[0])})
                  </button>
                ) : null}
                {summary?.resistanceLevels?.[0] ? (
                  <button
                    type="button"
                    onClick={() => applyPresetTarget(summary.resistanceLevels[0], 'ABOVE')}
                    className="px-2.5 py-1 rounded-lg border border-white/10 bg-[#070A0F] text-slate-300 hover:border-[#D4AF37]/40 cursor-pointer"
                  >
                    R1 (${formatPrice(summary.resistanceLevels[0])})
                  </button>
                ) : null}
              </div>
            )}

            {alertError && (
              <div className="p-2.5 rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/30 text-xs text-[#EF4444]">
                {alertError}
              </div>
            )}

            {alertNotice && (
              <div className="p-2.5 rounded-lg bg-[#10B981]/10 border border-[#10B981]/30 text-xs text-[#10B981] flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{alertNotice}</span>
              </div>
            )}

            {/* Monitored alerts for this pair */}
            <div className="space-y-2">
              <div className="text-[11px] font-semibold text-slate-400">
                {isAr ? `التنبيهات المسجلة لـ ${upperSymbol}` : `Monitored Alerts for ${upperSymbol}`}
              </div>

              {pairAlerts.length === 0 ? (
                <div className="p-3 rounded-lg bg-[#070A0F] border border-white/6 text-xs text-slate-500">
                  {isAr
                    ? `لا توجد تنبيهات نشطة لزوج ${upperSymbol} حالياً. أدخل السعر المستهدف أعلاه لبدء المراقبة.`
                    : `No alerts set for ${upperSymbol} yet. Enter a target price above to start monitoring.`}
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {pairAlerts.map((al) => {
                    const distancePct =
                      currentPrice > 0 ? ((al.targetPrice - currentPrice) / currentPrice) * 100 : null;
                    const triggered = al.status === 'TRIGGERED';
                    return (
                      <div
                        key={al.id}
                        className={`p-3 rounded-lg bg-[#070A0F] border flex items-center justify-between gap-3 font-mono-num text-xs ${
                          triggered ? 'border-[#10B981]/40' : 'border-white/8'
                        }`}
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="px-1.5 py-0.5 rounded bg-white/5 text-slate-200 text-[10px] font-semibold">
                              {conditionLabel(al.condition)}
                            </span>
                            <span className="text-sm font-bold text-[#F8FAFC]">
                              ${formatPrice(al.targetPrice)}
                              {al.targetPriceUpper ? ` – $${formatPrice(al.targetPriceUpper)}` : ''}
                            </span>
                            {!triggered && distancePct !== null && (
                              <span
                                className={`text-[11px] ${
                                  distancePct >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
                                }`}
                              >
                                ({distancePct >= 0 ? `+${distancePct.toFixed(2)}%` : `${distancePct.toFixed(2)}%`})
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-500">
                            {triggered && al.triggeredAt
                              ? `${isAr ? 'تحقق في' : 'Triggered'}: ${formatTimestamp(al.triggeredAt, language)}`
                              : `${isAr ? 'أُنشئ في' : 'Created'}: ${formatTimestamp(al.createdAt, language)}`}
                          </div>
                        </div>

                        <div className="flex items-center gap-2.5 shrink-0">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              triggered
                                ? 'bg-[#10B981]/15 text-[#10B981]'
                                : 'bg-[#D4AF37]/15 text-[#E5C158]'
                            }`}
                          >
                            {al.status}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleDeleteAlert(al.id)}
                            className="p-1 text-slate-500 hover:text-[#EF4444] cursor-pointer"
                            aria-label={isAr ? 'حذف التنبيه' : 'Delete alert'}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {error && (
        <div className="p-4 rounded-xl bg-[#EF4444]/10 border border-[#EF4444]/30 text-sm text-[#EF4444]">
          {error}
        </div>
      )}

      {/* Interactive Chart */}
      <TradingChart
        symbol={upperSymbol}
        timeframe={timeframe}
        onTimeframeChange={setTimeframe}
        candles={candles}
        summary={summary}
        language={language}
        height={470}
      />

      {/* Computed Indicators + Order Book */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-[#0D131F] border border-white/10 rounded-xl p-5 space-y-4">
          <h2 className="text-base font-bold text-[#F8FAFC]">
            {t.charts.indicators} ({timeframe.toUpperCase()})
          </h2>

          {summary ? (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono-num text-xs">
                <div className="p-3 rounded-lg bg-[#070A0F] border border-white/6">
                  <div className="text-slate-400">EMA 20</div>
                  <div className="text-sm font-bold text-[#D4AF37] mt-1">
                    {summary.ema20 ? `$${formatPrice(summary.ema20)}` : '—'}
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-[#070A0F] border border-white/6">
                  <div className="text-slate-400">EMA 50</div>
                  <div className="text-sm font-bold text-[#38BDF8] mt-1">
                    {summary.ema50 ? `$${formatPrice(summary.ema50)}` : '—'}
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-[#070A0F] border border-white/6">
                  <div className="text-slate-400">EMA 200</div>
                  <div className="text-sm font-bold text-[#A78BFA] mt-1">
                    {summary.ema200 ? `$${formatPrice(summary.ema200)}` : '—'}
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-[#070A0F] border border-white/6">
                  <div className="text-slate-400">RSI (14)</div>
                  <div className="text-sm font-bold text-[#E5C158] mt-1">
                    {summary.rsi14 ?? '—'}
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-[#070A0F] border border-white/6">
                  <div className="text-slate-400">MACD Hist</div>
                  <div
                    className={`text-sm font-bold mt-1 ${
                      (summary.macd.histogram ?? 0) >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
                    }`}
                  >
                    {summary.macd.histogram ?? '—'}
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-[#070A0F] border border-white/6">
                  <div className="text-slate-400">BB Width</div>
                  <div className="text-sm font-bold text-[#F8FAFC] mt-1">
                    {summary.bollinger.bandwidthPercent !== null ? `${summary.bollinger.bandwidthPercent}%` : '—'}
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-[#070A0F] border border-white/6">
                  <div className="text-slate-400">ATR (14)</div>
                  <div className="text-sm font-bold text-[#F8FAFC] mt-1">
                    {summary.atr14 ? `$${formatPrice(summary.atr14)} (${summary.atrPercent}%)` : '—'}
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-[#070A0F] border border-white/6">
                  <div className="text-slate-400">{t.charts.trend}</div>
                  <div
                    className={`text-sm font-bold mt-1 ${
                      summary.trendDirection === 'BULLISH'
                        ? 'text-[#10B981]'
                        : summary.trendDirection === 'BEARISH'
                          ? 'text-[#EF4444]'
                          : 'text-[#E5C158]'
                    }`}
                  >
                    {summary.trendDirection} · {summary.trendStrength}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-white/8 text-xs">
                <div>
                  <div className="text-[#10B981] font-semibold mb-1.5">{t.charts.supports}</div>
                  <div className="flex flex-wrap gap-2 font-mono-num">
                    {summary.supportLevels.map((s, i) => (
                      <span key={i} className="text-slate-200">
                        ${formatPrice(s)}
                        {i < summary.supportLevels.length - 1 ? ' · ' : ''}
                      </span>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="text-[#EF4444] font-semibold mb-1.5">{t.charts.resistances}</div>
                  <div className="flex flex-wrap gap-2 font-mono-num">
                    {summary.resistanceLevels.map((r, i) => (
                      <span key={i} className="text-slate-200">
                        ${formatPrice(r)}
                        {i < summary.resistanceLevels.length - 1 ? ' · ' : ''}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              <div className="text-xs text-slate-400 pt-2 border-t border-white/8">
                <strong className="text-slate-200">{t.charts.structure}:</strong> {summary.marketStructure}
              </div>
            </>
          ) : (
            <div className="py-8 text-xs text-slate-400">{t.common.loading}</div>
          )}
        </div>

        {/* Live Order Book */}
        <div className="bg-[#0D131F] border border-white/10 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#F8FAFC]">{t.charts.orderBook}</h2>
            {depth && (
              <span className="text-[11px] font-mono-num text-slate-400">
                Spread: {depth.spreadPercent}%
              </span>
            )}
          </div>

          {depth ? (
            <div className="space-y-2 font-mono-num text-xs" dir="ltr">
              <div className="space-y-1">
                {depth.asks.slice(0, 7).reverse().map((a, idx) => (
                  <div key={idx} className="flex justify-between text-[#EF4444]">
                    <span>{formatPrice(a.price)}</span>
                    <span className="text-slate-400">{a.qty.toFixed(4)}</span>
                  </div>
                ))}
              </div>
              <div className="py-1.5 border-y border-white/10 text-center text-[#F8FAFC] font-bold">
                ${formatPrice(currentPrice)}
              </div>
              <div className="space-y-1">
                {depth.bids.slice(0, 7).map((b, idx) => (
                  <div key={idx} className="flex justify-between text-[#10B981]">
                    <span>{formatPrice(b.price)}</span>
                    <span className="text-slate-400">{b.qty.toFixed(4)}</span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="py-8 text-xs text-slate-400">{t.common.loading}</div>
          )}
        </div>
      </div>

      {/* Multi-Timeframe Comparison */}
      <div className="bg-[#0D131F] border border-white/10 rounded-xl p-5 space-y-4">
        <h2 className="text-base font-bold text-[#F8FAFC]">{t.charts.multiTf}</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-xs font-mono-num" dir="ltr">
            <thead>
              <tr className="border-b border-white/10 text-slate-400">
                <th className="py-2 px-3 text-left">TF</th>
                <th className="py-2 px-3 text-left">Trend</th>
                <th className="py-2 px-3 text-right">RSI (14)</th>
                <th className="py-2 px-3 text-right">EMA 20</th>
                <th className="py-2 px-3 text-right">EMA 50</th>
                <th className="py-2 px-3 text-right">MACD Hist</th>
                <th className="py-2 px-3 text-right">ATR %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/6">
              {multiTf.map((row) => (
                <tr key={row.timeframe}>
                  <td className="py-2.5 px-3 font-bold text-[#E5C158] uppercase">{row.timeframe}</td>
                  <td
                    className={`py-2.5 px-3 font-semibold ${
                      row.trendDirection === 'BULLISH'
                        ? 'text-[#10B981]'
                        : row.trendDirection === 'BEARISH'
                          ? 'text-[#EF4444]'
                          : 'text-slate-300'
                    }`}
                  >
                    {row.trendDirection} ({row.trendStrength})
                  </td>
                  <td className="py-2.5 px-3 text-right text-slate-200">{row.rsi14 ?? '—'}</td>
                  <td className="py-2.5 px-3 text-right text-slate-200">{row.ema20 ? formatPrice(row.ema20) : '—'}</td>
                  <td className="py-2.5 px-3 text-right text-slate-200">{row.ema50 ? formatPrice(row.ema50) : '—'}</td>
                  <td
                    className={`py-2.5 px-3 text-right ${
                      (row.macd.histogram ?? 0) >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
                    }`}
                  >
                    {row.macd.histogram ?? '—'}
                  </td>
                  <td className="py-2.5 px-3 text-right text-slate-300">
                    {row.atrPercent !== null ? `${row.atrPercent}%` : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
