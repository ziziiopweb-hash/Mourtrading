import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  FileText,
  GraduationCap,
  LineChart,
  Newspaper,
  Presentation,
  TrendingUp,
  Wrench,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext.tsx';
import { fetchDirectBinanceKlines } from '../lib/binancePublic.ts';
import { formatPercent, formatPrice } from '../lib/formatters.ts';
import { summarizeIndicators } from '../lib/indicators.ts';
import {
  buildFallbackMarketNews,
  type ClassifiedMarketNews,
} from '../lib/marketNews.ts';
import { fetchAllSignals, type SignalWithLive } from '../lib/signalsService.ts';
import type { AiAnalysisReport, OhlcvCandle, TechnicalIndicatorsSummary } from '../types/trading.ts';

function BitcoinCoinIcon() {
  return (
    <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-[#F7931A] flex items-center justify-center shrink-0 shadow-[0_0_12px_rgba(247,147,26,0.35)]">
      <svg viewBox="0 0 24 24" className="w-4 h-4 text-white" fill="currentColor" aria-hidden="true">
        <path d="M14.8 11.4c1-.5 1.6-1.3 1.4-2.5-.2-1.6-1.4-2.2-3.1-2.4V4.5h-1.3v2h-1v-2H9.5v2H7v1.4h.9c.5 0 .6.2.6.5v6.9c0 .3-.1.5-.5.5H7v1.5h2.5v2.2h1.3v-2.1h1v2.1h1.3v-2.2c2.2-.1 3.7-.8 3.9-2.8.1-1.3-.4-2.2-2.2-2.6zm-4-3.6c1 0 2.5.1 2.5 1.4 0 1.2-1.5 1.4-2.5 1.4V7.8zm2.8 6.4c-.9.2-2 .2-2.8.2v-2.9c.9 0 2-.1 2.8.2.9.3 1.3.8 1.3 1.3 0 .6-.4 1-1.3 1.2z" />
      </svg>
    </div>
  );
}

function EthereumCoinIcon() {
  return (
    <div className="w-7 h-7 sm:w-8 sm:h-8 flex items-center justify-center shrink-0">
      <svg viewBox="0 0 32 32" className="w-7 h-7 drop-shadow-[0_2px_8px_rgba(148,163,184,0.28)]" aria-hidden="true">
        <polygon points="16,2 25,16.5 16,21.5 7,16.5" fill="#94A3B8" />
        <polygon points="16,2 25,16.5 16,21.5" fill="#CBD5E1" />
        <polygon points="16,23.2 25,18.2 16,30 7,18.2" fill="#64748B" />
        <polygon points="16,23.2 25,18.2 16,30" fill="#94A3B8" />
      </svg>
    </div>
  );
}

function SolanaCoinIcon() {
  return (
    <div className="w-7 h-7 sm:w-8 sm:h-8 flex items-center justify-center shrink-0">
      <svg viewBox="0 0 32 32" className="w-6 h-6 sm:w-7 sm:h-7" aria-hidden="true">
        <defs>
          <linearGradient id="solGrad" x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#9945FF" />
            <stop offset="50%" stopColor="#14F195" />
            <stop offset="100%" stopColor="#00C2FF" />
          </linearGradient>
        </defs>
        <path d="M6.5 22.5h16.2l3.3-3.5H9.8l-3.3 3.5zm0-10.5h16.2L26 8.5H9.8L6.5 12zm19.5 1.7H9.8L6.5 17.2h16.2l3.3-3.5z" fill="url(#solGrad)" />
      </svg>
    </div>
  );
}

function MiniCandlePreview({
  candles,
  summary,
  signal,
}: {
  candles: OhlcvCandle[];
  summary: TechnicalIndicatorsSummary | null;
  signal: SignalWithLive | null;
}) {
  const slice = candles.slice(-28);

  if (slice.length < 6) {
    return (
      <div className="h-[116px] sm:h-[144px] rounded-xl border border-white/10 bg-[#050912] flex items-center justify-center text-[11px] text-slate-500 font-mono-num">
        OHLCV...
      </div>
    );
  }

  const width = 260;
  const height = 148;
  const padX = 10;
  const padRightZone = 44;
  const padY = 12;

  const prices = slice.flatMap((c) => [c.high, c.low]);
  if (signal) {
    prices.push(signal.tp1, signal.stopLoss);
  }
  const minP = Math.min(...prices);
  const maxP = Math.max(...prices);
  const span = Math.max(maxP - minP, minP * 0.005);

  const toY = (price: number) =>
    padY + ((maxP - price) / span) * (height - padY * 2);

  const plotW = width - padX - padRightZone;
  const stepX = plotW / slice.length;
  const candleW = Math.max(3, Math.min(6, stepX * 0.62));

  const supportLevel =
    signal?.stopLoss ?? summary?.supportLevels[0] ?? minP + span * 0.18;
  const resistanceLevel =
    signal?.tp1 ?? summary?.resistanceLevels[0] ?? maxP - span * 0.14;
  const entryMid =
    signal
      ? (signal.entryLow + signal.entryHigh) / 2
      : summary?.lastPrice ?? slice[slice.length - 1].close;

  const yRes = Math.max(padY, Math.min(height - padY, toY(resistanceLevel)));
  const yEntry = Math.max(padY, Math.min(height - padY, toY(entryMid)));
  const ySup = Math.max(padY, Math.min(height - padY, toY(supportLevel)));

  return (
    <div className="relative rounded-xl border border-white/12 bg-[#050A14] overflow-hidden shadow-inner">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-[118px] sm:h-[146px] block" aria-hidden="true">
        {/* Background gridlines */}
        {[0.2, 0.45, 0.7, 0.9].map((ratio, idx) => (
          <line
            key={idx}
            x1={0}
            y1={height * ratio}
            x2={width}
            y2={height * ratio}
            stroke="rgba(148,163,184,0.08)"
            strokeWidth="1"
          />
        ))}
        {[0.25, 0.5, 0.75].map((ratio, idx) => (
          <line
            key={idx}
            x1={plotW * ratio}
            y1={0}
            x2={plotW * ratio}
            y2={height}
            stroke="rgba(148,163,184,0.06)"
            strokeWidth="1"
          />
        ))}

        {/* Target / Stop Right Price Boxes matching visual style */}
        <rect
          x={width - padRightZone + 4}
          y={Math.min(yRes, yEntry)}
          width={padRightZone - 8}
          height={Math.max(14, Math.abs(yEntry - yRes))}
          rx="2"
          fill="rgba(16, 185, 129, 0.22)"
          stroke="rgba(16, 185, 129, 0.45)"
          strokeWidth="0.7"
        />
        <rect
          x={width - padRightZone + 4}
          y={Math.min(yEntry, ySup)}
          width={padRightZone - 8}
          height={Math.max(12, Math.abs(ySup - yEntry))}
          rx="2"
          fill="rgba(239, 68, 68, 0.2)"
          stroke="rgba(239, 68, 68, 0.42)"
          strokeWidth="0.7"
        />

        {/* Horizontal dashed level lines */}
        <line x1={padX} y1={yRes} x2={width - padRightZone + 4} y2={yRes} stroke="#EF4444" strokeOpacity="0.65" strokeWidth="1" strokeDasharray="3 3" />
        <line x1={padX} y1={yEntry} x2={width - padRightZone + 4} y2={yEntry} stroke="#EAB949" strokeOpacity="0.75" strokeWidth="1" />
        <line x1={padX} y1={ySup} x2={width - padRightZone + 4} y2={ySup} stroke="#10B981" strokeOpacity="0.7" strokeWidth="1" strokeDasharray="3 3" />

        {/* Trend diagonal overlay */}
        <line
          x1={padX + stepX * 2}
          y1={toY(slice[2]?.low ?? minP)}
          x2={padX + stepX * (slice.length - 1)}
          y2={toY(slice[slice.length - 1].close)}
          stroke="#38BDF8"
          strokeOpacity="0.45"
          strokeWidth="1"
        />

        {/* Real OHLCV candlesticks */}
        {slice.map((c, idx) => {
          const cx = padX + idx * stepX + stepX / 2;
          const bull = c.close >= c.open;
          const color = bull ? '#10B981' : '#EF4444';
          const yHigh = toY(c.high);
          const yLow = toY(c.low);
          const yTop = toY(Math.max(c.open, c.close));
          const yBot = toY(Math.min(c.open, c.close));
          const bodyH = Math.max(1.8, yBot - yTop);

          return (
            <g key={c.time}>
              <line x1={cx} y1={yHigh} x2={cx} y2={yLow} stroke={color} strokeWidth="1" />
              <rect
                x={cx - candleW / 2}
                y={yTop}
                width={candleW}
                height={bodyH}
                rx="0.6"
                fill={color}
              />
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function LandingPage() {
  const { language, navigate, tickerMap, user } = useApp();
  const isAr = language === 'ar';
  const DirArrow = isAr ? ArrowLeft : ArrowRight;

  const [bullImgFailed, setBullImgFailed] = useState(false);
  const [latestReport, setLatestReport] = useState<AiAnalysisReport | null>(null);
  const [latestSignal, setLatestSignal] = useState<SignalWithLive | null>(null);
  const [previewCandles, setPreviewCandles] = useState<OhlcvCandle[]>([]);
  const [previewSummary, setPreviewSummary] = useState<TechnicalIndicatorsSummary | null>(null);
  const [topNews, setTopNews] = useState<ClassifiedMarketNews[]>([]);

  // Check local saved AI history & latest active signal
  useEffect(() => {
    let active = true;
    if (user?.uid) {
      try {
        const raw = localStorage.getItem(`mourtrading_ai_history_v1:${user.uid}`);
        if (raw) {
          const parsed = JSON.parse(raw) as AiAnalysisReport[];
          if (Array.isArray(parsed) && parsed.length > 0 && parsed[0]?.symbol) {
            setLatestReport(parsed[0]);
          }
        }
      } catch {
        // ignore storage errors
      }
    } else {
      setLatestReport(null);
    }

    fetchAllSignals()
      .then((res) => {
        if (!active) return;
        const firstActive =
          res.signals.find((s) => s.status === 'ACTIVE') ?? res.signals[0] ?? null;
        setLatestSignal(firstActive);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [user?.uid]);

  const featuredAnalysisSymbol = useMemo(() => {
    if (latestReport?.symbol) return latestReport.symbol.toUpperCase();
    if (latestSignal?.symbol) return latestSignal.symbol.toUpperCase();
    return 'BTCUSDT';
  }, [latestReport?.symbol, latestSignal?.symbol]);

  useEffect(() => {
    let active = true;
    fetchDirectBinanceKlines(featuredAnalysisSymbol, '4h', 40)
      .then((candles) => {
        if (!active || candles.length === 0) return;
        setPreviewCandles(candles);
        setPreviewSummary(summarizeIndicators(featuredAnalysisSymbol, '4h', candles));
      })
      .catch(() => {});

    fetch('/api/market/news')
      .then(async (r) => {
        if (!r.ok) throw new Error('HTTP_ERR');
        const json = (await r.json()) as { items?: ClassifiedMarketNews[] };
        if (!active) return;
        if (Array.isArray(json.items) && json.items.length > 0) {
          setTopNews(json.items.slice(0, 3));
        } else {
          setTopNews(buildFallbackMarketNews().slice(0, 3));
        }
      })
      .catch(() => {
        if (active) setTopNews(buildFallbackMarketNews().slice(0, 3));
      });

    return () => {
      active = false;
    };
  }, [featuredAnalysisSymbol]);

  const marketCoins = [
    { symbol: 'BTCUSDT', code: 'BTC', icon: <BitcoinCoinIcon /> },
    { symbol: 'ETHUSDT', code: 'ETH', icon: <EthereumCoinIcon /> },
    { symbol: 'SOLUSDT', code: 'SOL', icon: <SolanaCoinIcon /> },
  ];

  const analysisTools = [
    {
      label: isAr ? 'تحليل الشارت' : 'Chart Vision',
      icon: Presentation,
      path: '/ai/vision',
    },
    {
      label: isAr ? 'اتجاهات السوق' : 'Market Trends',
      icon: BarChart3,
      path: '/markets',
    },
    {
      label: isAr ? 'تقارير السوق' : 'Market Reports',
      icon: FileText,
      path: '/ai',
    },
    {
      label: isAr ? 'تعلم التداول' : 'Learn Trading',
      icon: GraduationCap,
      path: '/learn',
    },
  ];

  const formattedPair = featuredAnalysisSymbol.endsWith('USDT')
    ? `${featuredAnalysisSymbol.slice(0, -4)}/USDT`
    : featuredAnalysisSymbol;

  const analysisVerdictLine = useMemo(() => {
    if (latestReport) {
      if (latestReport.verdict === 'BUY') {
        return isAr
          ? 'اتجاه صاعد مع فرص شراء محتملة'
          : 'Bullish setup with actionable upside levels';
      }
      if (latestReport.verdict === 'AVOID') {
        return isAr
          ? 'ضغط بيعي حالي — يفضل تجنب الشراء'
          : 'Bearish pressure — avoid chasing entries';
      }
      return isAr
        ? 'منطقة ترقب بانتظار تأكيد الاختراق'
        : 'Consolidation zone awaiting confirmation';
    }
    if (latestSignal) {
      return isAr
        ? `${latestSignal.direction === 'SHORT' ? 'صفقة بيع' : 'فرصة شراء'} على إطار ${latestSignal.timeframe}`
        : `${latestSignal.direction} setup on ${latestSignal.timeframe} timeframe`;
    }
    if (previewSummary) {
      if (previewSummary.trendDirection === 'BULLISH') {
        return isAr
          ? 'اتجاه صاعد مع فرص شراء محتملة'
          : 'Bullish structure with potential buy setups';
      }
      if (previewSummary.trendDirection === 'BEARISH') {
        return isAr
          ? 'اتجاه هابط — مراقبة مناطق الدعم'
          : 'Bearish momentum — watching key supports';
      }
      return isAr
        ? 'تذبذب عرضي — انتظار تأكيد الاتجاه'
        : 'Range-bound action awaiting breakout confirmation';
    }
    return isAr
      ? 'جاري قراءة حركة السعر الحية...'
      : 'Evaluating live Binance 4h structure...';
  }, [latestReport, latestSignal, previewSummary, isAr]);

  const confidenceDisplay = useMemo(() => {
    if (latestReport && Number.isFinite(latestReport.confidenceScore)) {
      return Math.round(latestReport.confidenceScore);
    }
    if (previewSummary) {
      if (previewSummary.trendStrength === 'STRONG') return 95;
      if (previewSummary.trendStrength === 'MODERATE') return 82;
      return 68;
    }
    return null;
  }, [latestReport, previewSummary]);

  return (
    <div className="space-y-4 sm:space-y-6 pb-4">
      {/* 1. Hero Welcome Banner */}
      <section className="relative -mx-4 sm:mx-0 overflow-hidden sm:rounded-3xl border-b sm:border border-[#D4AF37]/20 bg-[#060C18] min-h-[250px] sm:min-h-[300px] lg:min-h-[330px] flex items-center">
        {/* Hero Golden Wireframe Bull Artwork on opposite side of text */}
        {!bullImgFailed && (
          <img
            src="/src/assets/images/golden_wireframe_bull_1796240719333.jpg"
            alt=""
            aria-hidden="true"
            onError={() => setBullImgFailed(true)}
            className={`absolute inset-y-0 end-0 w-[72%] sm:w-[58%] lg:w-[52%] h-full object-cover object-center pointer-events-none select-none opacity-95 ${
              isAr ? '' : '-scale-x-100'
            }`}
          />
        )}

        {/* Curved Golden Wave Contour Lines Backdrop */}
        <svg
          viewBox="0 0 800 320"
          preserveAspectRatio="none"
          className="absolute inset-0 w-full h-full pointer-events-none opacity-65"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="heroWaveGold" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#D4AF37" stopOpacity="0.05" />
              <stop offset="50%" stopColor="#F2C95D" stopOpacity="0.48" />
              <stop offset="100%" stopColor="#D4AF37" stopOpacity="0.18" />
            </linearGradient>
          </defs>
          <path d="M-20 45 C180 -10, 420 95, 820 20" fill="none" stroke="url(#heroWaveGold)" strokeWidth="1.2" />
          <path d="M-20 65 C190 12, 430 112, 820 38" fill="none" stroke="url(#heroWaveGold)" strokeWidth="0.9" />
          <path d="M-20 285 C230 305, 520 250, 820 225" fill="none" stroke="url(#heroWaveGold)" strokeWidth="1.6" />
          <path d="M-20 302 C250 315, 540 268, 820 245" fill="none" stroke="url(#heroWaveGold)" strokeWidth="0.8" />
        </svg>

        {/* Smooth Navy Gradient Scrim ensuring Crisp Headline Readability */}
        <div
          className={`absolute inset-0 pointer-events-none ${
            isAr
              ? 'bg-gradient-to-l from-[#060C18] via-[#060C18]/85 to-transparent'
              : 'bg-gradient-to-r from-[#060C18] via-[#060C18]/85 to-transparent'
          }`}
        />
        <div className="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-[#060A13] to-transparent pointer-events-none" />

        {/* Headline + Subtext + Primary Golden CTA */}
        <div className="relative z-10 w-full px-5 sm:px-8 lg:px-10 py-7 sm:py-9">
          <div className="max-w-[260px] sm:max-w-md lg:max-w-lg space-y-3 sm:space-y-4">
            <h1 className="text-[26px] sm:text-4xl lg:text-[42px] font-extrabold text-[#F8FAFC] leading-[1.28] tracking-tight drop-shadow-[0_2px_12px_rgba(0,0,0,0.85)]">
              {isAr ? (
                <>
                  تحليل أذكى ..
                  <br />
                  لقرارات أفضل
                </>
              ) : (
                <>
                  Smarter Analysis ..
                  <br />
                  Better Decisions
                </>
              )}
            </h1>

            <p className="text-xs sm:text-base text-slate-200/90 font-medium leading-relaxed">
              {isAr
                ? 'منصة تحليل الأسواق والذكاء المالي'
                : 'Market Analysis & Financial Intelligence Platform'}
            </p>

            <div className="pt-2">
              <button
                type="button"
                onClick={() => navigate('/ai/vision')}
                className="mour-gold-btn min-h-[46px] sm:min-h-[50px] px-5 sm:px-7 py-2.5 rounded-2xl text-[#070A0F] font-extrabold text-sm sm:text-base inline-flex items-center gap-2.5 transition-transform active:scale-[0.98] cursor-pointer whitespace-nowrap"
              >
                <span>{isAr ? 'ابدأ التحليل الآن' : 'Start Analysis Now'}</span>
                <TrendingUp className="w-4 h-4 sm:w-5 sm:h-5 stroke-[2.5]" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Market Overview Card ("نظرة على السوق") */}
      <section className="mour-card rounded-2xl p-4 sm:p-5">
        <div className="flex items-center justify-between border-b border-[#D4AF37]/15 pb-3 mb-4">
          <div className="flex items-center gap-2.5">
            <BarChart3 className="w-5 h-5 text-[#EAB949] shrink-0" />
            <h2 className="text-base sm:text-lg font-bold text-[#F8FAFC]">
              {isAr ? 'نظرة على السوق' : 'Market Overview'}
            </h2>
          </div>

          <button
            type="button"
            onClick={() => navigate('/markets')}
            className="text-[11px] sm:text-xs font-semibold text-slate-400 hover:text-[#EAB949] transition-colors cursor-pointer"
          >
            {isAr ? 'كل الأسواق' : 'All Markets'}
          </button>
        </div>

        <div className="grid grid-cols-3 divide-x divide-white/10 rtl:divide-x-reverse">
          {marketCoins.map((coin) => {
            const tk = tickerMap.get(coin.symbol);
            const changePct = tk?.priceChangePercent ?? null;
            const isUp = (changePct ?? 0) >= 0;

            return (
              <button
                key={coin.symbol}
                type="button"
                onClick={() => navigate(`/coin/${coin.symbol}`)}
                className="px-2 sm:px-4 py-1 flex flex-col items-start text-start hover:bg-white/[0.03] rounded-lg transition-colors cursor-pointer group min-w-0"
              >
                <div className="flex items-center gap-1.5 sm:gap-2.5 w-full">
                  {coin.icon}
                  <span className="font-mono-num text-xs sm:text-sm font-bold text-slate-200 group-hover:text-[#F2C95D] transition-colors">
                    {coin.code}
                  </span>
                </div>

                <div
                  dir="ltr"
                  className="mt-2 font-mono-num text-[13px] sm:text-lg font-bold text-[#F8FAFC] truncate max-w-full"
                >
                  {tk ? `$${formatPrice(tk.lastPrice)}` : '...'}
                </div>

                <div
                  dir="ltr"
                  className={`mt-0.5 font-mono-num text-[11px] sm:text-sm font-semibold inline-flex items-center gap-1 ${
                    changePct === null
                      ? 'text-slate-500'
                      : isUp
                        ? 'text-[#22C55E]'
                        : 'text-[#EF4444]'
                  }`}
                >
                  <span>{changePct === null ? '--' : formatPercent(changePct)}</span>
                  {changePct !== null && (
                    <span className="text-[9px]" aria-hidden="true">
                      {isUp ? '▲' : '▼'}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 3. Analysis Tools Section ("أدوات التحليل") */}
      <section className="mour-card rounded-2xl p-4 sm:p-5">
        <div className="flex items-center gap-2.5 pb-3 mb-4 border-b border-[#D4AF37]/15">
          <Wrench className="w-5 h-5 text-[#EAB949] shrink-0" />
          <h2 className="text-base sm:text-lg font-bold text-[#F8FAFC]">
            {isAr ? 'أدوات التحليل' : 'Analysis Tools'}
          </h2>
        </div>

        <div className="grid grid-cols-4 gap-2 sm:gap-3.5">
          {analysisTools.map((tool) => {
            const Icon = tool.icon;
            return (
              <button
                key={tool.path}
                type="button"
                onClick={() => navigate(tool.path)}
                className="mour-tile rounded-xl py-3.5 px-1.5 sm:p-4 flex flex-col items-center justify-center gap-2 text-center transition-all cursor-pointer min-h-[86px] sm:min-h-[108px]"
              >
                <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl bg-[#D4AF37]/10 border border-[#D4AF37]/20 flex items-center justify-center shrink-0">
                  <Icon className="w-5 h-5 sm:w-6 sm:h-6 text-[#EAB949]" />
                </div>
                <span className="text-[11px] sm:text-sm font-semibold text-slate-100 leading-tight">
                  {tool.label}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 4. Latest Analysis Card ("آخر التحليلات") */}
      <section className="mour-card rounded-2xl p-4 sm:p-5">
        <div className="flex items-center justify-between border-b border-[#D4AF37]/15 pb-3 mb-4">
          <div className="flex items-center gap-2.5">
            <FileText className="w-5 h-5 text-[#EAB949] shrink-0" />
            <h2 className="text-base sm:text-lg font-bold text-[#F8FAFC]">
              {isAr ? 'آخر التحليلات' : 'Latest Analysis'}
            </h2>
          </div>

          <button
            type="button"
            onClick={() => navigate('/charts')}
            className="text-[11px] sm:text-xs font-semibold text-slate-400 hover:text-[#EAB949] inline-flex items-center gap-1 cursor-pointer"
          >
            <LineChart className="w-3.5 h-3.5 text-[#D4AF37]" />
            <span>{isAr ? 'الرسوم المتقدمة' : 'Full Terminal'}</span>
          </button>
        </div>

        <div className="grid grid-cols-12 gap-3 sm:gap-5 items-center">
          {/* Summary + CTA + Confidence Badge */}
          <div className="col-span-6 sm:col-span-6 flex flex-col items-start gap-2 sm:gap-3 min-w-0">
            <h3 className="text-sm sm:text-xl font-bold text-[#F8FAFC] leading-snug">
              {isAr ? `تحليل ${formattedPair}` : `${formattedPair} Analysis`}
            </h3>

            <p className="text-[11px] sm:text-sm text-slate-300 leading-relaxed line-clamp-2">
              {analysisVerdictLine}
            </p>

            <button
              type="button"
              onClick={() =>
                navigate(
                  latestReport
                    ? `/ai?symbol=${featuredAnalysisSymbol}`
                    : `/coin/${featuredAnalysisSymbol}`,
                )
              }
              className="mt-0.5 min-h-[38px] sm:min-h-[42px] px-3.5 sm:px-5 py-1.5 rounded-full border border-[#EAB949]/75 text-[#F2C95D] hover:bg-[#D4AF37]/12 text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
            >
              <span>{isAr ? 'عرض التفاصيل' : 'View Details'}</span>
              <DirArrow className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </button>

            {confidenceDisplay !== null && (
              <span className="inline-flex items-center rounded-full bg-[#10B981]/18 border border-[#10B981]/40 px-3 py-0.5 text-[11px] sm:text-xs font-bold text-[#34D399] font-mono-num">
                {isAr
                  ? `ثقة %${confidenceDisplay}${confidenceDisplay >= 95 ? '+' : ''}`
                  : `${confidenceDisplay}%${confidenceDisplay >= 95 ? '+' : ''} Confidence`}
              </span>
            )}
          </div>

          {/* Real Live Candlestick Chart Preview */}
          <div
            onClick={() => navigate(`/coin/${featuredAnalysisSymbol}`)}
            className="col-span-6 sm:col-span-6 cursor-pointer group"
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                navigate(`/coin/${featuredAnalysisSymbol}`);
              }
            }}
            aria-label={isAr ? `عرض شارت ${formattedPair}` : `View ${formattedPair} chart`}
          >
            <div className="transition-transform duration-200 group-hover:scale-[1.01]">
              <MiniCandlePreview
                candles={previewCandles}
                summary={previewSummary}
                signal={latestSignal}
              />
            </div>
          </div>
        </div>
      </section>

      {/* 5. Compact Live Market News & Impact Feed Strip */}
      {topNews.length > 0 && (
        <section className="mour-card rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between border-b border-[#D4AF37]/15 pb-3 mb-3.5">
            <div className="flex items-center gap-2.5">
              <Newspaper className="w-5 h-5 text-[#EAB949] shrink-0" />
              <h2 className="text-base sm:text-lg font-bold text-[#F8FAFC]">
                {isAr ? 'أخبار الأسواق وتأثيرها' : 'Market News & Impact'}
              </h2>
            </div>

            <button
              type="button"
              onClick={() => navigate('/news')}
              className="text-[11px] sm:text-xs font-semibold text-[#F2C95D] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <span>{isAr ? 'عرض كل الأخبار' : 'All News'}</span>
              <DirArrow className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {topNews.map((item) => {
              const badge =
                item.impact === 'POSITIVE'
                  ? {
                      label: isAr ? 'إيجابي 🟢' : 'Positive 🟢',
                      cls: 'bg-[#10B981]/12 border-[#10B981]/35 text-[#34D399]',
                    }
                  : item.impact === 'NEGATIVE'
                    ? {
                        label: isAr ? 'سلبي 🔴' : 'Negative 🔴',
                        cls: 'bg-[#EF4444]/12 border-[#EF4444]/35 text-[#FCA5A5]',
                      }
                    : {
                        label: isAr ? 'محايد ⚪' : 'Neutral ⚪',
                        cls: 'bg-white/8 border-white/15 text-slate-200',
                      };

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigate('/news')}
                  className="mour-tile rounded-xl p-3.5 text-start flex flex-col justify-between gap-2.5 cursor-pointer"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-mono-num font-semibold text-[#EAB949]">
                        {item.affectedAssets[0] === 'MARKET'
                          ? isAr
                            ? 'السوق العام'
                            : 'Overall Market'
                          : item.affectedAssets[0] === 'MACRO'
                            ? isAr
                              ? 'الاقتصاد الكلي'
                              : 'Macro'
                            : item.affectedAssets[0] === 'REGULATION'
                              ? isAr
                                ? 'التنظيم والسياسات'
                                : 'Regulation'
                              : item.affectedAssets[0] || (isAr ? 'السوق العام' : 'Market')}
                      </span>
                      <span className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${badge.cls}`}>
                        {badge.label}
                      </span>
                    </div>
                    <h3 dir="ltr" className="text-xs font-bold text-[#F8FAFC] line-clamp-2 text-left leading-snug">
                      {item.title}
                    </h3>
                  </div>
                  <p className="text-[11px] text-slate-400 line-clamp-2 leading-relaxed">
                    {isAr ? item.impactReasonAr : item.impactReasonEn}
                  </p>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
