import React, { useMemo, useState } from 'react';
import { useUser } from '../lib/safeClerk.tsx';
import {
  Activity,
  ChevronDown,
  Info,
  Radar,
  RefreshCw,
  ScanLine,
  Search,
  SlidersHorizontal,
  Star,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext.tsx';
import { isAdminClerkUser } from '../lib/adminAuth.ts';
import { formatCompactVolume, formatPercent, formatPrice, formatTimestamp } from '../lib/formatters.ts';
import type { MarketTicker } from '../types/trading.ts';

type RadarFilter =
  | 'volume'
  | 'high_volume'
  | 'near_high'
  | 'potential_bounce'
  | 'gainers'
  | 'losers';

const COIN_NAMES: Record<string, string> = {
  BTC: 'Bitcoin',
  ETH: 'Ethereum',
  SOL: 'Solana',
  BNB: 'BNB',
  XRP: 'XRP',
  ADA: 'Cardano',
  DOGE: 'Dogecoin',
  AVAX: 'Avalanche',
  LINK: 'Chainlink',
  DOT: 'Polkadot',
  TRX: 'TRON',
  SUI: 'Sui',
  TON: 'Toncoin',
  PEPE: 'Pepe',
  SHIB: 'Shiba Inu',
  LTC: 'Litecoin',
  NEAR: 'NEAR Protocol',
  ARB: 'Arbitrum',
  OP: 'Optimism',
  APT: 'Aptos',
  INJ: 'Injective',
  UNI: 'Uniswap',
  ATOM: 'Cosmos',
  MATIC: 'Polygon',
  POL: 'Polygon',
  FET: 'ASI Alliance',
  RENDER: 'Render',
  TAO: 'Bittensor',
  AAVE: 'Aave',
  BCH: 'Bitcoin Cash',
  ETC: 'Ethereum Classic',
  FIL: 'Filecoin',
  ICP: 'Internet Computer',
  WIF: 'dogwifhat',
  BONK: 'Bonk',
  FLOKI: 'Floki',
  SEI: 'Sei',
  TIA: 'Celestia',
  STX: 'Stacks',
  RUNE: 'THORChain',
  GRT: 'The Graph',
  XLM: 'Stellar',
  ALGO: 'Algorand',
  VET: 'VeChain',
  IMX: 'Immutable',
};

interface RuleTag {
  id: 'HIGH_VOL' | 'NEAR_HIGH' | 'BOUNCE' | 'MOMENTUM';
  labelAr: string;
  labelEn: string;
  tone: string;
}

interface RadarRow {
  ticker: MarketTicker;
  coinName: string;
  distFromHighPct: number;
  rangePositionPct: number;
  deltaVsBtc: number | null;
  tags: RuleTag[];
}

export function MarketsPage() {
  const {
    language,
    t,
    navigate,
    tickers,
    tickerMap,
    wsConnected,
    lastTickAt,
    marketLoading,
    marketError,
    refreshMarkets,
    watchlist,
    toggleWatchlist,
  } = useApp();
  const { isLoaded, isSignedIn, user: clerkUser } = useUser();
  const isAdmin = Boolean(isLoaded && isAdminClerkUser(clerkUser, isSignedIn));

  const isAr = language === 'ar';
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<RadarFilter>('volume');
  const [visibleCount, setVisibleCount] = useState(18);

  const btcChangePercent = tickerMap.get('BTCUSDT')?.priceChangePercent ?? null;

  const enriched = useMemo<RadarRow[]>(() => {
    return tickers.map((tk) => {
      const coinName = COIN_NAMES[tk.baseAsset] || tk.baseAsset;
      const distFromHighPct =
        tk.highPrice > 0 ? Number((((tk.lastPrice - tk.highPrice) / tk.highPrice) * 100).toFixed(2)) : 0;
      const rangeSpan = tk.highPrice - tk.lowPrice;
      const rangePositionPct =
        rangeSpan > 0
          ? Math.max(0, Math.min(100, Number((((tk.lastPrice - tk.lowPrice) / rangeSpan) * 100).toFixed(1))))
          : 50;
      const deltaVsBtc =
        btcChangePercent !== null
          ? Number((tk.priceChangePercent - btcChangePercent).toFixed(2))
          : null;

      const tags: RuleTag[] = [];
      if (tk.quoteVolume >= 100_000_000) {
        tags.push({
          id: 'HIGH_VOL',
          labelAr: 'حجم مرتفع',
          labelEn: 'High Volume',
          tone: 'text-[#E5C158] border-[#D4AF37]/35 bg-[#D4AF37]/10',
        });
      }
      if (distFromHighPct >= -2.5 && tk.highPrice > tk.lowPrice) {
        tags.push({
          id: 'NEAR_HIGH',
          labelAr: 'قرب القمة',
          labelEn: 'Near 24h High',
          tone: 'text-[#10B981] border-[#10B981]/35 bg-[#10B981]/10',
        });
      }
      if (rangePositionPct <= 28 && tk.quoteVolume >= 10_000_000 && tk.priceChangePercent <= -2) {
        tags.push({
          id: 'BOUNCE',
          labelAr: 'ارتداد محتمل',
          labelEn: 'Bounce Watch',
          tone: 'text-sky-300 border-sky-400/35 bg-sky-500/10',
        });
      }
      if (tk.priceChangePercent >= 4 && rangePositionPct >= 65) {
        tags.push({
          id: 'MOMENTUM',
          labelAr: 'زخم صاعد',
          labelEn: 'Bull Momentum',
          tone: 'text-[#34D399] border-[#10B981]/30 bg-[#10B981]/10',
        });
      }

      return {
        ticker: tk,
        coinName,
        distFromHighPct,
        rangePositionPct,
        deltaVsBtc,
        tags,
      };
    });
  }, [tickers, btcChangePercent]);

  const filtered = useMemo(() => {
    const q = search.trim().toUpperCase();
    let list = q
      ? enriched.filter(
          (row) =>
            row.ticker.symbol.includes(q) ||
            row.ticker.baseAsset.includes(q) ||
            row.coinName.toUpperCase().includes(q),
        )
      : [...enriched];

    if (filter === 'high_volume') {
      list = list.filter((row) => row.ticker.quoteVolume >= 100_000_000);
      list.sort((a, b) => b.ticker.quoteVolume - a.ticker.quoteVolume);
    } else if (filter === 'near_high') {
      list = list.filter((row) => row.distFromHighPct >= -3.0 && row.ticker.quoteVolume >= 5_000_000);
      list.sort((a, b) => b.distFromHighPct - a.distFromHighPct);
    } else if (filter === 'potential_bounce') {
      list = list.filter(
        (row) =>
          row.rangePositionPct <= 30 &&
          row.ticker.quoteVolume >= 10_000_000 &&
          row.ticker.priceChangePercent <= -1.5,
      );
      list.sort((a, b) => a.rangePositionPct - b.rangePositionPct);
    } else if (filter === 'gainers') {
      list.sort((a, b) => b.ticker.priceChangePercent - a.ticker.priceChangePercent);
    } else if (filter === 'losers') {
      list.sort((a, b) => a.ticker.priceChangePercent - b.ticker.priceChangePercent);
    } else {
      list.sort((a, b) => b.ticker.quoteVolume - a.ticker.quoteVolume);
    }

    return list;
  }, [enriched, search, filter]);

  const visible = filtered.slice(0, visibleCount);
  const hasMore = visible.length < filtered.length;

  const filterTabs: Array<{ key: RadarFilter; label: string }> = [
    { key: 'volume', label: isAr ? 'الأعلى حجماً' : 'Top Volume' },
    { key: 'high_volume', label: isAr ? 'حجم مرتفع' : 'High Volume' },
    { key: 'near_high', label: isAr ? 'قرب القمة' : 'Near High' },
    { key: 'potential_bounce', label: isAr ? 'ارتداد محتمل' : 'Bounce Watch' },
    { key: 'gainers', label: t.markets.sortGainers },
    { key: 'losers', label: t.markets.sortLosers },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#F8FAFC] flex items-center gap-2.5">
            <Radar className="w-6 h-6 text-[#D4AF37]" />
            <span>{isAr ? 'الرادار · مسح أزواج Spot الحية' : 'Market Radar · Live Spot Scanner'}</span>
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 mt-1">
            <span>{t.status.binanceSource}</span>
            <span aria-hidden="true">·</span>
            <span>{wsConnected ? t.status.liveWs : t.status.reconnecting}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num">
              {t.status.lastUpdate}: {formatTimestamp(lastTickAt, language)}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num text-[#E5C158]">
              {isAr ? `${filtered.length} زوج USDT` : `${filtered.length} USDT Pairs`}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => refreshMarkets()}
          className="min-h-[40px] px-4 py-2 rounded-xl border border-white/12 bg-[#0D131F] hover:border-[#D4AF37]/40 text-xs font-medium text-slate-200 flex items-center gap-2 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5 text-[#D4AF37]" />
          <span>{isAr ? 'تحديث البيانات' : 'Refresh Feed'}</span>
        </button>
      </div>

      {/* Search & Filter Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-500 absolute top-1/2 -translate-y-1/2 start-3.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setVisibleCount(18);
            }}
            placeholder={t.markets.searchPlaceholder}
            className="w-full min-h-[44px] ps-10 pe-4 rounded-xl bg-[#0D131F] border border-white/10 text-sm text-[#F8FAFC] placeholder:text-slate-500 focus:outline-none focus:border-[#D4AF37]"
          />
        </div>

        <div className="flex items-center gap-1.5 p-1 bg-[#0D131F] border border-white/10 rounded-xl overflow-x-auto">
          {filterTabs.map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => {
                setFilter(tab.key);
                setVisibleCount(18);
              }}
              className={`px-3 py-2 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                filter === tab.key
                  ? 'bg-[#D4AF37] text-[#070A0F] font-bold'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {marketError && (
        <div className="p-4 rounded-xl bg-[#EF4444]/10 border border-[#EF4444]/30 text-sm text-[#FCA5A5] flex flex-wrap items-center justify-between gap-3">
          <span>{marketError}</span>
          <button
            type="button"
            onClick={() => refreshMarkets()}
            className="px-3 py-1.5 rounded-lg bg-[#EF4444]/15 border border-[#EF4444]/30 text-xs font-semibold text-[#FCA5A5] hover:bg-[#EF4444]/25 cursor-pointer shrink-0"
          >
            {t.common.retry}
          </button>
        </div>
      )}

      {/* Pair Cards Grid */}
      {marketLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="h-56 bg-[#0D131F] border border-white/10 rounded-2xl animate-pulse" />
          ))}
        </div>
      ) : visible.length === 0 ? (
        <div className="bg-[#0D131F] border border-white/10 rounded-2xl p-10 text-center space-y-2">
          <Activity className="w-8 h-8 text-[#D4AF37] mx-auto" />
          <p className="text-sm text-slate-300">{t.markets.empty}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {visible.map((row) => {
            const tk = row.ticker;
            const up = tk.priceChangePercent >= 0;
            const starred = watchlist.includes(tk.symbol);
            const btcOutperform = row.deltaVsBtc !== null && row.deltaVsBtc >= 0;

            return (
              <div
                key={tk.symbol}
                className="bg-[#0D131F] border border-white/10 hover:border-[#D4AF37]/35 rounded-2xl p-4 flex flex-col justify-between gap-3.5 transition-colors"
              >
                {/* Top Row: Symbol + Name + Price + 24h % */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <button
                      type="button"
                      onClick={() => toggleWatchlist(tk.symbol)}
                      className="mt-0.5 p-1 text-slate-500 hover:text-[#D4AF37] cursor-pointer shrink-0"
                      aria-label="Toggle watchlist"
                    >
                      <Star className={`w-4 h-4 ${starred ? 'fill-[#D4AF37] text-[#D4AF37]' : ''}`} />
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate(`/coin/${tk.symbol}`)}
                      className="text-start min-w-0 cursor-pointer"
                    >
                      <div className="flex items-baseline gap-1 font-mono-num">
                        <span className="text-base font-bold text-[#F8FAFC] hover:text-[#D4AF37]">
                          {tk.baseAsset}
                        </span>
                        <span className="text-xs text-slate-500">/USDT</span>
                      </div>
                      <div className="text-xs text-slate-400 truncate">{row.coinName}</div>
                    </button>
                  </div>

                  <div className="text-end font-mono-num shrink-0">
                    <div className="text-base font-bold text-[#F8FAFC]">
                      ${formatPrice(tk.lastPrice)}
                    </div>
                    <div
                      className={`text-xs font-semibold inline-flex items-center gap-1 ${
                        up ? 'text-[#10B981]' : 'text-[#EF4444]'
                      }`}
                    >
                      {up ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                      <span>{formatPercent(tk.priceChangePercent)}</span>
                    </div>
                  </div>
                </div>

                {/* Metrics Strip */}
                <div className="grid grid-cols-3 gap-2 text-xs font-mono-num bg-[#070A0F] border border-white/6 rounded-xl p-2.5">
                  <div>
                    <div className="text-[10px] text-slate-500">
                      {isAr ? 'حجم 24س' : '24h Vol'}
                    </div>
                    <div className="text-slate-200 font-semibold mt-0.5">
                      {formatCompactVolume(tk.quoteVolume)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500">
                      {isAr ? 'عن قمة 24س' : 'vs 24h High'}
                    </div>
                    <div className="text-slate-200 font-semibold mt-0.5">
                      {row.distFromHighPct > 0 ? `+${row.distFromHighPct}%` : `${row.distFromHighPct}%`}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500">
                      {isAr ? 'مقابل BTC' : 'vs BTC'}
                    </div>
                    <div
                      className={`font-semibold mt-0.5 ${
                        row.deltaVsBtc === null
                          ? 'text-slate-400'
                          : btcOutperform
                            ? 'text-[#10B981]'
                            : 'text-[#EF4444]'
                      }`}
                    >
                      {row.deltaVsBtc === null ? '—' : formatPercent(row.deltaVsBtc)}
                    </div>
                  </div>
                </div>

                {/* 24h L — H Price Range Bar */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-mono-num text-slate-400">
                    <span>L ${formatPrice(tk.lowPrice)}</span>
                    <span className="text-[10px] text-slate-500">
                      {isAr ? `الموقع ${row.rangePositionPct}%` : `Pos ${row.rangePositionPct}%`}
                    </span>
                    <span>H ${formatPrice(tk.highPrice)}</span>
                  </div>
                  <div className="relative h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className={`absolute inset-y-0 start-0 rounded-full ${
                        up ? 'bg-[#10B981]' : 'bg-[#D4AF37]'
                      }`}
                      style={{ width: `${row.rangePositionPct}%` }}
                    />
                  </div>
                </div>

                {/* Objective Rule Tags */}
                {row.tags.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {row.tags.map((tag) => (
                      <span
                        key={tag.id}
                        className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${tag.tone}`}
                      >
                        {isAr ? tag.labelAr : tag.labelEn}
                      </span>
                    ))}
                  </div>
                )}

                {/* Action Buttons */}
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      navigate(
                        isAdmin
                          ? `/signals?prepare=${tk.symbol}`
                          : `/calculator?symbol=${tk.symbol}`,
                      )
                    }
                    className="min-h-[38px] px-3 rounded-xl border border-white/12 bg-[#070A0F] hover:border-[#D4AF37]/50 text-xs font-semibold text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5 text-[#D4AF37]" />
                    <span>{isAr ? 'جهّز صفقة' : 'Prepare Trade'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => navigate(`/ai/vision?symbol=${tk.symbol}`)}
                    className="min-h-[38px] px-3 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-[#070A0F] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <ScanLine className="w-3.5 h-3.5" />
                    <span>{isAr ? 'تحليل الزوج' : 'Analyze Pair'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Show More Control */}
      {hasMore && (
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => setVisibleCount((c) => c + 18)}
            className="min-h-[42px] px-6 py-2.5 rounded-xl border border-[#D4AF37]/40 bg-[#0D131F] hover:bg-[#D4AF37]/12 text-xs font-bold text-[#E5C158] flex items-center gap-2 cursor-pointer"
          >
            <span>
              {isAr
                ? `عرض المزيد (${filtered.length - visible.length} متبقي)`
                : `Show More (${filtered.length - visible.length} remaining)`}
            </span>
            <ChevronDown className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Transparent Scanner Rules Legend */}
      <section className="bg-[#0D131F] border border-white/10 rounded-2xl p-5 space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold text-[#F8FAFC]">
          <Info className="w-4 h-4 text-[#D4AF37]" />
          <span>{isAr ? 'قواعد الفحص الموضوعية (الرادار)' : 'Transparent Scanner Rules'}</span>
        </div>
        <p className="text-xs text-slate-400">
          {isAr
            ? 'تعتمد جميع شارات الرادار على حسابات سعرية وحجمية مباشرة من بيانات Binance Spot دون أي تخمين:'
            : 'All Radar badges are calculated strictly from live Binance Spot price and volume thresholds:'}
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="p-3 rounded-xl bg-[#070A0F] border border-white/8 space-y-1">
            <div className="font-bold text-[#E5C158]">{isAr ? 'حجم مرتفع' : 'High Volume'}</div>
            <div className="text-slate-400">
              {isAr
                ? 'سيولة 24 ساعة ≥ 100 مليون دولار USDT لتجنب الأزواج ضعيفة العمق.'
                : '24h quote volume ≥ $100M USDT for deep spot liquidity.'}
            </div>
          </div>

          <div className="p-3 rounded-xl bg-[#070A0F] border border-white/8 space-y-1">
            <div className="font-bold text-[#10B981]">{isAr ? 'قرب القمة' : 'Near 24h High'}</div>
            <div className="text-slate-400">
              {isAr
                ? 'السعر الحالي ضمن مسافة 2.5% من أعلى قمة خلال 24 ساعة (اختراق/ضغط شراء).'
                : 'Current price sits within 2.5% of the 24h high.'}
            </div>
          </div>

          <div className="p-3 rounded-xl bg-[#070A0F] border border-white/8 space-y-1">
            <div className="font-bold text-sky-300">{isAr ? 'ارتداد محتمل' : 'Bounce Watch'}</div>
            <div className="text-slate-400">
              {isAr
                ? 'السعر في أدنى 28% من نطاق 24س مع تراجع ≥ 2% وسيولة ≥ 10M$ للمتابعة.'
                : 'Price sits in bottom 28% of 24h L–H range with ≥ $10M volume.'}
            </div>
          </div>

          <div className="p-3 rounded-xl bg-[#070A0F] border border-white/8 space-y-1">
            <div className="font-bold text-[#34D399]">{isAr ? 'الفارق مقابل BTC' : 'Delta vs BTC'}</div>
            <div className="text-slate-400">
              {isAr
                ? 'الفرق المباشر بين نسبة تغير العملة خلال 24 ساعة ونسبة تغير BTCUSDT.'
                : '24h % performance minus BTCUSDT 24h % change.'}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
