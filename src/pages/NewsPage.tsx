import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  BellRing,
  Newspaper,
  RefreshCw,
  Signal,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext.tsx';
import { formatPercent, formatPrice, formatTimestamp } from '../lib/formatters.ts';
import { fetchAllSignals } from '../lib/signalsService.ts';
import type { SignalEvent } from '../types/trading.ts';

interface CryptoNewsItem {
  id: string;
  title: string;
  body: string;
  url: string;
  source: string;
  published_on: number;
  categories?: string;
}

export function NewsPage() {
  const { language, navigate, tickers } = useApp();
  const isAr = language === 'ar';

  const [tab, setTab] = useState<'all' | 'headlines' | 'signals' | 'movers'>('all');
  const [articles, setArticles] = useState<CryptoNewsItem[]>([]);
  const [signalEvents, setSignalEvents] = useState<SignalEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [newsError, setNewsError] = useState<string | null>(null);

  const loadFeed = async () => {
    setLoading(true);
    setNewsError(null);

    const [newsRes, signalsRes] = await Promise.allSettled([
      fetch('https://min-api.cryptocompare.com/data/v2/news/?lang=EN').then(async (r) => {
        if (!r.ok) throw new Error(`HTTP_${r.status}`);
        const json = (await r.json()) as { Data?: CryptoNewsItem[] };
        return Array.isArray(json.Data) ? json.Data.slice(0, 18) : [];
      }),
      fetchAllSignals(),
    ]);

    if (newsRes.status === 'fulfilled') {
      setArticles(newsRes.value);
    } else {
      setNewsError(
        isAr
          ? 'تعذر تحميل الأخبار العالمية من المصدر الخارجي حالياً، يمكنك متابعة أحداث الصفقات وتحركات السوق الحية أدناه.'
          : 'Unable to reach external news feed right now. Live platform signal updates and Binance movers remain active below.',
      );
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-[#F8FAFC] flex items-center gap-2.5">
            <Newspaper className="w-6 h-6 text-[#D4AF37]" />
            <span>{isAr ? 'أخبار السوق والتحديثات الحية' : 'Market News & Live Updates'}</span>
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            {isAr
              ? 'متابعة فورية لأخبار العملات الرقمية، أحداث الصفقات المنشورة، وأقوى تحركات Binance Spot.'
              : 'Real-time crypto headlines, published signal milestones, and top Binance Spot movers.'}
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

      {/* Category Filter */}
      <div className="flex flex-wrap gap-2">
        {[
          { key: 'all' as const, label: isAr ? 'الكل' : 'All Updates' },
          { key: 'headlines' as const, label: isAr ? 'أخبار الكريبتو' : 'Crypto News' },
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

      {/* Crypto News Headlines */}
      {(tab === 'all' || tab === 'headlines') && (
        <section className="mour-card rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#F8FAFC] flex items-center gap-2">
              <Newspaper className="w-4 h-4 text-[#D4AF37]" />
              <span>{isAr ? 'أحدث أخبار العملات الرقمية' : 'Latest Crypto Headlines'}</span>
            </h2>
            <span className="text-[11px] text-slate-400">CryptoCompare Feed</span>
          </div>

          {newsError && (
            <div className="rounded-xl border border-[#D4AF37]/30 bg-[#D4AF37]/10 px-4 py-3 text-xs text-slate-200">
              {newsError}
            </div>
          )}

          {loading ? (
            <div className="py-8 text-center text-xs text-slate-400">
              {isAr ? 'جاري جلب أحدث الأخبار...' : 'Loading latest headlines...'}
            </div>
          ) : articles.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-400">
              {isAr ? 'لا توجد مقالات أخبار متاحة حالياً.' : 'No external news articles available right now.'}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {articles.map((item) => (
                <a
                  key={item.id}
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mour-tile rounded-xl p-4 flex flex-col justify-between gap-3 transition-colors group"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#EAB949] font-semibold">
                      <span>{item.source}</span>
                      <span className="text-slate-400 font-mono-num">
                        {formatTimestamp(item.published_on * 1000, language)}
                      </span>
                    </div>
                    <h3
                      dir="ltr"
                      className="text-sm font-bold text-[#F8FAFC] group-hover:text-[#F2C95D] transition-colors leading-snug text-left"
                    >
                      {item.title}
                    </h3>
                    <p dir="ltr" className="text-xs text-slate-400 line-clamp-2 text-left leading-relaxed">
                      {item.body}
                    </p>
                  </div>
                  <div className="flex items-center justify-end gap-1 text-xs font-semibold text-[#D4AF37]">
                    <span>{isAr ? 'قراءة الخبر' : 'Read Source'}</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </div>
                </a>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
