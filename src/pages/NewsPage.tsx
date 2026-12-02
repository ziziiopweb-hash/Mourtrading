import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  BellRing,
  Circle,
  Minus,
  Newspaper,
  RefreshCw,
  Search,
  Signal,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext.tsx';
import { formatPercent, formatPrice, formatTimestamp } from '../lib/formatters.ts';
import {
  buildFallbackMarketNews,
  normalizeRawNewsItem,
  type ClassifiedMarketNews,
  type NewsImpact,
} from '../lib/marketNews.ts';
import { fetchAllSignals } from '../lib/signalsService.ts';
import type { SignalEvent } from '../types/trading.ts';

function getImpactMeta(impact: NewsImpact, isAr: boolean) {
  if (impact === 'POSITIVE') {
    return {
      label: isAr ? 'إيجابي 🟢' : 'Positive 🟢',
      shortLabel: isAr ? 'إيجابي' : 'Positive',
      textClass: 'text-[#34D399]',
      boxClass: 'bg-[#10B981]/12 border-[#10B981]/35 text-[#34D399]',
      Icon: TrendingUp,
    };
  }
  if (impact === 'NEGATIVE') {
    return {
      label: isAr ? 'سلبي 🔴' : 'Negative 🔴',
      shortLabel: isAr ? 'سلبي' : 'Negative',
      textClass: 'text-[#FCA5A5]',
      boxClass: 'bg-[#EF4444]/12 border-[#EF4444]/35 text-[#FCA5A5]',
      Icon: TrendingDown,
    };
  }
  return {
    label: isAr ? 'محايد ⚪' : 'Neutral ⚪',
    shortLabel: isAr ? 'محايد' : 'Neutral',
    textClass: 'text-slate-300',
    boxClass: 'bg-white/8 border-white/15 text-slate-200',
    Icon: Minus,
  };
}

function resolveAssetRoute(assetCode: string): string {
  const clean = assetCode.toUpperCase();
  if (['BTC', 'ETH', 'SOL', 'BNB', 'XRP', 'ADA', 'DOGE', 'LINK'].includes(clean)) {
    return `/coin/${clean}USDT`;
  }
  return '/markets';
}

export function NewsPage() {
  const { language, navigate, tickers } = useApp();
  const isAr = language === 'ar';

  const [tab, setTab] = useState<'all' | 'headlines' | 'signals' | 'movers'>('all');
  const [impactFilter, setImpactFilter] = useState<'ALL' | NewsImpact>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const [articles, setArticles] = useState<ClassifiedMarketNews[]>([]);
  const [isLiveFeed, setIsLiveFeed] = useState(true);
  const [feedSourceLabel, setFeedSourceLabel] = useState('CryptoCompare Live Market News');
  const [signalEvents, setSignalEvents] = useState<SignalEvent[]>([]);
  const [loading, setLoading] = useState(true);

  const loadFeed = async () => {
    setLoading(true);

    const [newsRes, signalsRes] = await Promise.allSettled([
      (async () => {
        try {
          const apiRes = await fetch('/api/market/news');
          if (apiRes.ok) {
            const json = (await apiRes.json()) as {
              live?: boolean;
              source?: string;
              items?: ClassifiedMarketNews[];
            };
            if (Array.isArray(json.items) && json.items.length > 0) {
              return {
                live: Boolean(json.live),
                source: json.source || 'MourTrading Market News',
                items: json.items,
              };
            }
          }
        } catch {
          // Fall through to direct public fetch
        }

        const directRes = await fetch('https://min-api.cryptocompare.com/data/v2/news/?lang=EN');
        if (!directRes.ok) throw new Error(`HTTP_${directRes.status}`);
        const json = (await directRes.json()) as {
          Data?: Array<{
            id: string;
            title: string;
            body: string;
            url: string;
            source: string;
            published_on: number;
            categories?: string;
          }>;
        };
        const rawList = Array.isArray(json.Data) ? json.Data.slice(0, 24) : [];
        if (rawList.length === 0) throw new Error('EMPTY_NEWS');
        return {
          live: true,
          source: 'CryptoCompare Live Feed',
          items: rawList.map(normalizeRawNewsItem),
        };
      })(),
      fetchAllSignals(),
    ]);

    if (newsRes.status === 'fulfilled') {
      setArticles(newsRes.value.items);
      setIsLiveFeed(newsRes.value.live);
      setFeedSourceLabel(newsRes.value.source);
    } else {
      setArticles(buildFallbackMarketNews());
      setIsLiveFeed(false);
      setFeedSourceLabel(isAr ? 'موجز السوق الاحتياطي' : 'Structured Fallback Brief');
    }

    if (signalsRes.status === 'fulfilled') {
      setSignalEvents(signalsRes.value.events.slice(0, 12));
    }

    setLoading(false);
  };

  useEffect(() => {
    void loadFeed();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const topMovers = useMemo(() => {
    return [...tickers]
      .filter((tk) => tk.quoteVolume > 15_000_000)
      .sort((a, b) => Math.abs(b.priceChangePercent) - Math.abs(a.priceChangePercent))
      .slice(0, 8);
  }, [tickers]);

  const impactCounts = useMemo(() => {
    return {
      ALL: articles.length,
      POSITIVE: articles.filter((a) => a.impact === 'POSITIVE').length,
      NEGATIVE: articles.filter((a) => a.impact === 'NEGATIVE').length,
      NEUTRAL: articles.filter((a) => a.impact === 'NEUTRAL').length,
    };
  }, [articles]);

  const filteredArticles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return articles.filter((item) => {
      if (impactFilter !== 'ALL' && item.impact !== impactFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        item.source.toLowerCase().includes(q) ||
        item.affectedAssets.some((a) => a.toLowerCase().includes(q)) ||
        item.impactReasonAr.toLowerCase().includes(q) ||
        item.impactReasonEn.toLowerCase().includes(q)
      );
    });
  }, [articles, impactFilter, searchQuery]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-[#F8FAFC] flex items-center gap-2.5">
            <Newspaper className="w-6 h-6 text-[#D4AF37]" />
            <span>{isAr ? 'أخبار الأسواق وتحليل التأثير' : 'Market News & Impact Analysis'}</span>
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            {isAr
              ? 'أبرز أخبار العملات الرقمية والأسواق المالية الحية مع تصنيف التأثير المحتمل والعملات المتأثرة.'
              : 'Live crypto & financial headlines with automated market impact classification and affected assets.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadFeed()}
          className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#D4AF37]/30 bg-[#0D131F] hover:border-[#D4AF37]/60 text-xs font-semibold text-[#EAB949] inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{isAr ? 'تحديث' : 'Refresh'}</span>
        </button>
      </div>

      {/* Category Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { key: 'all' as const, label: isAr ? 'الكل' : 'All Updates' },
          { key: 'headlines' as const, label: isAr ? 'أخبار الأسواق' : 'Market News' },
          { key: 'signals' as const, label: isAr ? 'تحديثات الإشارات' : 'Signal Events' },
          { key: 'movers' as const, label: isAr ? 'أقوى التحركات (24س)' : 'Top 24h Movers' },
        ].map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setTab(item.key)}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
              tab === item.key
                ? 'bg-[#D4AF37]/15 border-[#D4AF37]/50 text-[#F2C95D]'
                : 'bg-[#0B1220] border-white/10 text-slate-300 hover:border-white/25'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Market News Headlines with Impact Classification */}
      {(tab === 'all' || tab === 'headlines') && (
        <section className="mour-card rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/8 pb-3">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-[#F8FAFC] flex items-center gap-2">
                <Newspaper className="w-4 h-4 text-[#D4AF37]" />
                <span>{isAr ? 'أبرز أخبار الأسواق وتأثيرها' : 'Top Market Headlines & Impact'}</span>
              </h2>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {feedSourceLabel}
              </p>
            </div>

            {/* Quick Search Input */}
            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  isAr
                    ? 'بحث سريع (BTC, ETH, ETF, الفائدة...)'
                    : 'Search headlines or asset (BTC, ETH...)'
                }
                className="w-full min-h-[38px] ps-9 pe-3 py-1.5 rounded-xl bg-[#070B14] border border-white/12 text-xs text-[#F8FAFC] placeholder:text-slate-500 focus:outline-none focus:border-[#D4AF37]/50"
              />
            </div>
          </div>

          {/* Impact Filter Bar */}
          <div className="flex flex-wrap items-center gap-2">
            {[
              {
                key: 'ALL' as const,
                label: isAr ? `الكل (${impactCounts.ALL})` : `All (${impactCounts.ALL})`,
              },
              {
                key: 'POSITIVE' as const,
                label: isAr
                  ? `إيجابي 🟢 (${impactCounts.POSITIVE})`
                  : `Positive 🟢 (${impactCounts.POSITIVE})`,
              },
              {
                key: 'NEGATIVE' as const,
                label: isAr
                  ? `سلبي 🔴 (${impactCounts.NEGATIVE})`
                  : `Negative 🔴 (${impactCounts.NEGATIVE})`,
              },
              {
                key: 'NEUTRAL' as const,
                label: isAr
                  ? `محايد ⚪ (${impactCounts.NEUTRAL})`
                  : `Neutral ⚪ (${impactCounts.NEUTRAL})`,
              },
            ].map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={() => setImpactFilter(f.key)}
                className={`min-h-[34px] px-3 py-1 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                  impactFilter === f.key
                    ? 'bg-[#D4AF37]/15 border-[#D4AF37]/50 text-[#F2C95D]'
                    : 'bg-[#070B14] border-white/10 text-slate-300 hover:border-white/25'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {!isLiveFeed && (
            <div className="rounded-xl border border-[#D4AF37]/30 bg-[#D4AF37]/10 px-4 py-2.5 text-xs text-slate-200 flex items-center gap-2">
              <Circle className="w-2.5 h-2.5 text-[#D4AF37] fill-current shrink-0" />
              <span>
                {isAr
                  ? 'يتم عرض القائمة الاحتياطية المنظمة لأبرز موضوعات السوق حالياً لحين استعادة الاتصال بالمصدر الحي.'
                  : 'Showing curated fallback market briefs while external live news servers are unreachable.'}
              </span>
            </div>
          )}

          {loading ? (
            <div className="py-8 text-center text-xs text-slate-400">
              {isAr ? 'جاري جلب الأخبار وتصنيف تأثيرها...' : 'Loading headlines and scoring impact...'}
            </div>
          ) : filteredArticles.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">
              {isAr
                ? 'لا توجد أخبار مطابقة للتصفية أو البحث الحالي.'
                : 'No headlines match the selected impact filter or query.'}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {filteredArticles.map((item) => {
                const impactMeta = getImpactMeta(item.impact, isAr);
                const ImpactIcon = impactMeta.Icon;
                const primaryCoinAsset = item.affectedAssets.find((a) =>
                  ['BTC', 'ETH', 'SOL', 'BNB', 'XRP', 'ADA', 'DOGE', 'LINK'].includes(a),
                );

                return (
                  <article
                    key={item.id}
                    className="mour-tile rounded-xl p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2.5">
                      {/* Top Row: Source + Time + Clear Impact Badge */}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                          <span className="font-semibold text-[#EAB949]">{item.source}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-num">
                            {formatTimestamp(item.publishedOn * 1000, language)}
                          </span>
                        </div>

                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg border text-[11px] font-bold ${impactMeta.boxClass}`}
                        >
                          <ImpactIcon className="w-3 h-3 shrink-0" />
                          <span>{impactMeta.label}</span>
                        </span>
                      </div>

                      {/* Headline & Concise Summary */}
                      <h3
                        dir="ltr"
                        className="text-sm font-bold text-[#F8FAFC] leading-snug text-left"
                      >
                        {item.title}
                      </h3>
                      <p
                        dir="ltr"
                        className="text-xs text-slate-300/90 line-clamp-2 text-left leading-relaxed"
                      >
                        {item.summary}
                      </p>

                      {/* Brief Impact Explanation */}
                      <div className="rounded-lg bg-[#060B15] border border-white/8 px-3 py-2 text-[11px] text-slate-200 leading-relaxed">
                        <span className={`font-bold ${impactMeta.textClass}`}>
                          {isAr ? 'تأثير الخبر: ' : 'Market Impact: '}
                        </span>
                        <span>{isAr ? item.impactReasonAr : item.impactReasonEn}</span>
                      </div>
                    </div>

                    {/* Affected Markets + Action Links */}
                    <div className="pt-2 border-t border-white/8 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] text-slate-400">
                          {isAr ? 'الأسواق المتأثرة:' : 'Affected:'}
                        </span>
                        {item.affectedAssets.map((asset) => (
                          <button
                            key={asset}
                            type="button"
                            onClick={() => navigate(resolveAssetRoute(asset))}
                            className="px-2 py-0.5 rounded bg-[#0D1628] border border-white/10 hover:border-[#D4AF37]/45 text-[11px] font-mono-num font-semibold text-slate-200 cursor-pointer"
                          >
                            {asset === 'MARKET'
                              ? isAr
                                ? 'السوق العام'
                                : 'General'
                              : asset === 'MACRO'
                                ? isAr
                                  ? 'الاقتصاد الكلي'
                                  : 'Macro'
                                : asset}
                          </button>
                        ))}
                      </div>

                      <div className="flex items-center gap-3">
                        {primaryCoinAsset && (
                          <button
                            type="button"
                            onClick={() => navigate(`/coin/${primaryCoinAsset}USDT`)}
                            className="text-xs font-semibold text-slate-300 hover:text-[#F2C95D] cursor-pointer"
                          >
                            {isAr ? `تحليل ${primaryCoinAsset}` : `${primaryCoinAsset} Chart`}
                          </button>
                        )}
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-bold text-[#EAB949] hover:underline"
                        >
                          <span>{isAr ? 'المصدر' : 'Read'}</span>
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Live Binance Top Movers */}
      {(tab === 'all' || tab === 'movers') && topMovers.length > 0 && (
        <section className="mour-card rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#F8FAFC] flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#D4AF37]" />
              <span>{isAr ? 'أبرز تحركات السوق الحية (Binance Spot)' : 'Top Live Movers (Binance Spot)'}</span>
            </h2>
            <button
              type="button"
              onClick={() => navigate('/markets')}
              className="text-xs font-semibold text-[#EAB949] hover:underline cursor-pointer"
            >
              {isAr ? 'جميع الأزواج' : 'All Markets'}
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {topMovers.map((tk) => {
              const up = tk.priceChangePercent >= 0;
              return (
                <button
                  key={tk.symbol}
                  type="button"
                  onClick={() => navigate(`/coin/${tk.symbol}`)}
                  className="mour-tile rounded-xl p-3 text-start transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-num text-xs font-bold text-[#F8FAFC]">
                      {tk.baseAsset}
                      <span className="text-slate-500">/USDT</span>
                    </span>
                    {up ? (
                      <TrendingUp className="w-3.5 h-3.5 text-[#10B981]" />
                    ) : (
                      <TrendingDown className="w-3.5 h-3.5 text-[#EF4444]" />
                    )}
                  </div>
                  <div className="mt-1.5 font-mono-num text-sm font-bold text-white" dir="ltr">
                    ${formatPrice(tk.lastPrice)}
                  </div>
                  <div
                    className={`mt-0.5 font-mono-num text-xs font-semibold ${
                      up ? 'text-[#10B981]' : 'text-[#EF4444]'
                    }`}
                    dir="ltr"
                  >
                    {formatPercent(tk.priceChangePercent)}
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Signal Events */}
      {(tab === 'all' || tab === 'signals') && (
        <section className="mour-card rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#F8FAFC] flex items-center gap-2">
              <Signal className="w-4 h-4 text-[#D4AF37]" />
              <span>{isAr ? 'آخر أحداث الصفقات والإشارات' : 'Latest Signal Milestones'}</span>
            </h2>
            <button
              type="button"
              onClick={() => navigate('/signals')}
              className="text-xs font-semibold text-[#EAB949] hover:underline cursor-pointer"
            >
              {isAr ? 'سجل الإشارات' : 'Signals Feed'}
            </button>
          </div>

          {signalEvents.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-400">
              {isAr ? 'لا توجد تحديثات إشارات مسجلة حالياً.' : 'No recent signal events recorded yet.'}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {signalEvents.map((ev) => (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => navigate('/signals')}
                  className="mour-tile rounded-xl p-3.5 flex items-center justify-between gap-3 text-start cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-[#D4AF37]/12 border border-[#D4AF37]/25 flex items-center justify-center shrink-0">
                      <BellRing className="w-4 h-4 text-[#D4AF37]" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono-num text-sm font-bold text-[#F8FAFC]">
                          {ev.symbol}
                        </span>
                        <span className="text-[11px] font-semibold text-[#EAB949]">
                          {ev.eventType.replace(/_/g, ' ')}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                        {formatTimestamp(ev.occurredAt, language)}
                      </div>
                    </div>
                  </div>
                  <div className="text-end font-mono-num shrink-0" dir="ltr">
                    <div className="text-xs font-bold text-[#F8FAFC]">
                      ${formatPrice(ev.triggerPrice)}
                    </div>
                    {ev.resultPercent !== 0 && (
                      <div
                        className={`text-[11px] font-semibold ${
                          ev.resultPercent >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
                        }`}
                      >
                        {formatPercent(ev.resultPercent)}
                      </div>
                    )}
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
