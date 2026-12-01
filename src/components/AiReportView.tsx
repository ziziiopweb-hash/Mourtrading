import React from 'react';
import {
  Activity,
  AlertCircle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Crown,
  Layers,
  Lock,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext.tsx';
import { formatPercent, formatPrice, formatTimestamp } from '../lib/formatters.ts';
import type { AiAnalysisReport } from '../types/trading.ts';

export function AiReportView({ report }: { report: AiAnalysisReport }) {
  const { language, navigate, isPro } = useApp();
  const isAr = language === 'ar';

  const marketDirection: 'LONG' | 'SHORT' | 'WAIT' =
    report.marketDirection ||
    (report.verdict === 'BUY' ? 'LONG' : 'WAIT');

  const trendDirection: 'BULLISH' | 'BEARISH' | 'SIDEWAYS' = (() => {
    if (report.trendDirection) return report.trendDirection;
    const d = (report.overallDirection || '').toUpperCase();
    if (d.includes('BULL') || d.includes('صاعد') || d.includes('UP')) return 'BULLISH';
    if (d.includes('BEAR') || d.includes('هابط') || d.includes('DOWN')) return 'BEARISH';
    return 'SIDEWAYS';
  })();

  const directionStyles =
    marketDirection === 'LONG'
      ? 'bg-[#10B981]/15 border-[#10B981]/45 text-[#10B981]'
      : marketDirection === 'SHORT'
        ? 'bg-[#EF4444]/15 border-[#EF4444]/45 text-[#EF4444]'
        : 'bg-[#D4AF37]/15 border-[#D4AF37]/45 text-[#E5C158]';

  const trendStyles =
    trendDirection === 'BULLISH'
      ? 'bg-[#10B981]/12 border-[#10B981]/35 text-[#10B981]'
      : trendDirection === 'BEARISH'
        ? 'bg-[#EF4444]/12 border-[#EF4444]/35 text-[#EF4444]'
        : 'bg-white/8 border-white/15 text-slate-300';

  const trendLabel =
    trendDirection === 'BULLISH'
      ? isAr
        ? 'BULLISH · صاعد'
        : 'BULLISH'
      : trendDirection === 'BEARISH'
        ? isAr
          ? 'BEARISH · هابط'
          : 'BEARISH'
        : isAr
          ? 'SIDEWAYS · عرضي'
          : 'SIDEWAYS';

  const directionLabel =
    marketDirection === 'LONG'
      ? isAr
        ? 'LONG · شراء صاعد'
        : 'LONG'
      : marketDirection === 'SHORT'
        ? isAr
          ? 'SHORT · ضغط هابط'
          : 'SHORT'
        : isAr
          ? 'WAIT · انتظار'
          : 'WAIT';

  const verdictStyles =
    report.verdict === 'BUY'
      ? 'bg-[#10B981]/12 border-[#10B981]/40 text-[#10B981]'
      : report.verdict === 'AVOID'
        ? 'bg-[#EF4444]/12 border-[#EF4444]/40 text-[#EF4444]'
        : 'bg-[#D4AF37]/12 border-[#D4AF37]/40 text-[#E5C158]';

  const verdictText =
    report.verdict === 'BUY'
      ? isAr
        ? 'BUY — فرصة شراء فوري مبررة'
        : 'BUY — Justified Spot Setup'
      : report.verdict === 'AVOID'
        ? isAr
          ? 'AVOID — تجنب الشراء الفوري حالياً'
          : 'AVOID — Unfavorable Spot Risk'
        : isAr
          ? 'WAIT — انتظار تأكيد إضافي'
          : 'WAIT — Await Confirmation';

  const recInfo = report.recognizedChartInfo;
  const isVision = report.analysisType === 'vision';
  const detectedPair =
    recInfo?.pairStatus === 'NOT_VISIBLE'
      ? ''
      : recInfo?.pair || (report.symbol !== 'UNKNOWN' ? report.symbol : '');
  const pairStatus =
    recInfo?.pairStatus ||
    (detectedPair
      ? recInfo?.confidence === 'HIGH'
        ? 'CONFIRMED'
        : 'ESTIMATED'
      : 'NOT_VISIBLE');

  const detectedTf =
    recInfo?.timeframeStatus === 'NOT_VISIBLE'
      ? ''
      : recInfo?.timeframe || '';
  const tfStatus =
    recInfo?.timeframeStatus ||
    (detectedTf
      ? recInfo?.confidence === 'HIGH'
        ? 'CONFIRMED'
        : 'ESTIMATED'
      : 'NOT_VISIBLE');

  const renderClarityTag = (status: 'CONFIRMED' | 'ESTIMATED' | 'NOT_VISIBLE') => {
    if (status === 'CONFIRMED') {
      return (
        <span className="px-2 py-0.5 rounded-md bg-[#10B981]/15 border border-[#10B981]/35 text-[10px] font-bold text-[#10B981]">
          {isAr ? 'تعرّف مؤكد' : 'Confirmed'}
        </span>
      );
    }
    if (status === 'ESTIMATED') {
      return (
        <span className="px-2 py-0.5 rounded-md bg-[#D4AF37]/15 border border-[#D4AF37]/35 text-[10px] font-bold text-[#E5C158]">
          {isAr ? 'تعرّف تقديري (النص صغير أو مقصوص)' : 'Estimated (small/cropped text)'}
        </span>
      );
    }
    return (
      <span className="px-2 py-0.5 rounded-md bg-white/8 border border-white/15 text-[10px] font-semibold text-slate-300">
        {isAr ? 'اعتماد على الشارت المرئي فقط' : 'Visual chart only'}
      </span>
    );
  };

  const resolutionMethodLabel = (() => {
    const m = report.symbolResolutionMethod;
    if (m === 'manual') return isAr ? 'اختيار يدوي' : 'Manual Selection';
    if (m === 'image_ocr') return isAr ? 'من صورة الشارت' : 'Chart Image OCR';
    if (m === 'filename') return isAr ? 'من اسم الملف' : 'From Filename';
    if (m === 'live_market_auto') return isAr ? 'اكتشاف تلقائي من السوق الحي' : 'Live Market Auto-Detect';
    return null;
  })();

  const isDirectEngine = report.analysisEngine === 'direct_technical';
  const hasSmcSection = Boolean(
    report.marketStructure ||
      (report.liquidityZones && report.liquidityZones.length > 0) ||
      (report.liquiditySweeps && report.liquiditySweeps.length > 0) ||
      (report.orderBlocks && report.orderBlocks.length > 0) ||
      (report.fairValueGaps && report.fairValueGaps.length > 0) ||
      (report.indicatorReadings && report.indicatorReadings.length > 0),
  );

  return (
    <div className="space-y-6">
      {/* Insufficient Visual Quality Banner */}
      {report.insufficientVisualData && (
        <div className="p-4 sm:p-5 rounded-xl bg-amber-500/10 border border-amber-400/40 flex items-start gap-3 text-xs sm:text-sm text-amber-200">
          <AlertCircle className="w-5 h-5 shrink-0 text-[#E5C158] mt-0.5" />
          <div className="space-y-1">
            <div className="font-bold text-[#F8FAFC]">
              {isAr
                ? 'لقطة الشارت لا توفر تفاصيل كافية لإشارة دقيقة'
                : 'Screenshot Does Not Provide Enough Detail for a Reliable Setup'}
            </div>
            <p className="text-amber-200/90 leading-relaxed">
              {report.imageQualityNote ||
                (isAr
                  ? 'الصورة غير واضحة بما يكفي لقراءة الشموع أو المستويات السعرية. يرجى رفع لقطة شاشة أعلى دقة تُظهر الشموع ومحور الأسعار بوضوح.'
                  : 'Please upload a higher-resolution chart screenshot that clearly shows candlesticks and the price scale.')}
            </p>
          </div>
        </div>
      )}

      {/* Header Verdict & Direction Banner */}
      <div className="bg-[#0D131F] border border-white/10 rounded-xl p-5 space-y-4">
        {(report.analysisEngine || report.symbolSelectionReason) && (
          <div className="rounded-xl bg-[#070A0F]/80 border border-white/10 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                  isDirectEngine
                    ? 'bg-[#D4AF37]/15 border-[#D4AF37]/40 text-[#E5C158]'
                    : 'bg-[#10B981]/15 border-[#10B981]/35 text-[#10B981]'
                }`}
              >
                {isDirectEngine
                  ? isAr
                    ? 'المحرك الفني المباشر'
                    : 'Direct Technical Engine'
                  : isAr
                    ? 'تحليل Gemini AI'
                    : 'Gemini AI Engine'}
              </span>
              {resolutionMethodLabel && (
                <span className="px-2 py-0.5 rounded-md bg-white/5 border border-white/10 text-[10px] font-semibold text-slate-300">
                  {isAr ? `التحديد: ${resolutionMethodLabel}` : `Method: ${resolutionMethodLabel}`}
                </span>
              )}
            </div>
            {report.symbolSelectionReason && (
              <span className="text-[11px] text-slate-300">{report.symbolSelectionReason}</span>
            )}
          </div>
        )}

        {isVision && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pb-4 border-b border-white/10">
            <div className="rounded-xl bg-[#070A0F] border border-white/10 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[11px] text-slate-400">
                  {isAr ? 'الزوج المكتشف:' : 'Detected Pair:'}
                </div>
                <div
                  className={`text-sm font-bold mt-0.5 font-mono-num ${
                    detectedPair ? 'text-[#F8FAFC]' : 'text-amber-300'
                  }`}
                >
                  {detectedPair ||
                    (isAr ? 'غير ظاهر بوضوح في الصورة' : 'Not clearly visible in image')}
                </div>
                {report.symbol !== 'UNKNOWN' && report.symbol !== detectedPair && (
                  <div className="text-[11px] text-slate-400 mt-0.5 font-mono-num">
                    {isAr ? `الزوج المعتمد للتحليل: ${report.symbol}` : `Analyzed as: ${report.symbol}`}
                  </div>
                )}
              </div>
              {renderClarityTag(pairStatus)}
            </div>

            <div className="rounded-xl bg-[#070A0F] border border-white/10 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[11px] text-slate-400">
                  {isAr ? 'الإطار الزمني المكتشف:' : 'Detected Timeframe:'}
                </div>
                <div
                  className={`text-sm font-bold mt-0.5 font-mono-num ${
                    detectedTf ? 'text-[#F8FAFC]' : 'text-amber-300'
                  }`}
                >
                  {detectedTf ||
                    (isAr ? 'غير ظاهر بوضوح في الصورة' : 'Not clearly visible in image')}
                </div>
              </div>
              {renderClarityTag(tfStatus)}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <span className="font-mono-num text-[#D4AF37] font-semibold">
                {report.symbol === 'UNKNOWN'
                  ? isAr
                    ? 'غير ظاهر بوضوح'
                    : 'Not visible'
                  : report.symbol}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-num uppercase">
                {isVision && tfStatus === 'NOT_VISIBLE' && !detectedTf
                  ? isAr
                    ? 'فريم غير ظاهر'
                    : 'TF unclear'
                  : report.timeframe}
              </span>
              <span aria-hidden="true">·</span>
              <span>{report.dataSource}</span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 font-mono-num">
                <Clock className="w-3 h-3" />
                {formatTimestamp(report.dataTimestamp, language)}
              </span>
            </div>
            <h2 className="text-xl font-bold text-[#F8FAFC]">
              {report.symbol === 'UNKNOWN'
                ? isAr
                  ? 'تحليل بصري للشارت (الزوج غير ظاهر بوضوح في الصورة)'
                  : 'Visual Chart Analysis (Pair not clearly visible)'
                : `${report.coinName} (${report.symbol})`}
            </h2>
            <div className="flex flex-wrap items-center gap-3 text-sm text-slate-300 pt-1">
              <span>
                {isAr ? 'السعر الموثق:' : 'Verified Price:'}{' '}
                <strong className="font-mono-num text-[#F8FAFC]">
                  {report.verifiedPrice > 0 ? `$${formatPrice(report.verifiedPrice)}` : '—'}
                </strong>
              </span>
              <span aria-hidden="true" className="text-slate-600">|</span>
              <span>
                {isAr ? 'الاتجاه العام:' : 'Trend:'}{' '}
                <span className={`inline-flex px-2 py-0.5 rounded-md border text-xs font-bold font-mono-num ${trendStyles}`}>
                  {trendLabel}
                </span>
              </span>
              <span aria-hidden="true" className="text-slate-600">|</span>
              <span>
                {isAr ? 'قوة الاتجاه:' : 'Strength:'} <strong>{report.trendStrength}</strong>
              </span>
              {report.tradingStyle && (
                <>
                  <span aria-hidden="true" className="text-slate-600">|</span>
                  <span className="text-[#E5C158] font-semibold">
                    {report.tradingStyle === 'SPOT_SCALP'
                      ? isAr
                        ? 'سبوت لحظي'
                        : 'Spot Scalp'
                      : report.tradingStyle === 'SPOT_SWING'
                        ? isAr
                          ? 'سبوت سوينغ'
                          : 'Spot Swing'
                        : isAr
                          ? 'سبوت عام'
                          : 'Spot'}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className={`px-3.5 py-2 rounded-lg border text-xs font-extrabold font-mono-num whitespace-nowrap ${directionStyles}`}>
              {isAr ? 'القرار الفني: ' : 'Direction: '}
              {directionLabel}
            </div>
            <div className={`px-3.5 py-2 rounded-lg border text-xs font-bold whitespace-nowrap ${verdictStyles}`}>
              {verdictText}
            </div>
          </div>
        </div>

        {report.needsUserConfirmation && !report.insufficientVisualData && (
          <div className="bg-[#D4AF37]/10 border border-[#D4AF37]/30 rounded-lg p-3 text-xs text-[#E5C158] flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>
              {isAr
                ? 'لم يتم تأكيد الزوج من الصورة بشكل كامل، لذا اعتمد التحليل على ما هو مرئي في الشارت فقط. يمكنك كتابة الزوج أعلاه وإعادة التحليل للحصول على تحقق سعري حي.'
                : 'Pair recognition from the screenshot is unconfirmed, so this analysis relies on visible chart structure only. Confirm the pair above to cross-check live prices.'}
            </span>
          </div>
        )}
      </div>

      {/* Key Trade Levels Grid */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-[#0D131F] border border-white/10 rounded-xl p-3.5">
          <div className="text-xs text-slate-400 mb-1">{isAr ? 'سعر / منطقة الدخول' : 'Entry Zone'}</div>
          <div className="font-mono-num text-sm font-semibold text-[#F8FAFC]">
            {report.entryZone.justified && report.entryZone.low && report.entryZone.high
              ? `${formatPrice(report.entryZone.low)} – ${formatPrice(report.entryZone.high)}`
              : isAr
                ? 'غير مبرر حالياً'
                : 'Not Justified'}
          </div>
        </div>

        <div className="bg-[#0D131F] border border-white/10 rounded-xl p-3.5">
          <div className="text-xs text-slate-400 mb-1">TP1</div>
          <div className="font-mono-num text-sm font-semibold text-[#10B981]">
            {report.tp1 ? formatPrice(report.tp1) : '—'}
          </div>
          {report.potentialProfitPercent.tp1 !== null && (
            <div className="text-[11px] font-mono-num text-[#10B981]/80 mt-0.5">
              {formatPercent(report.potentialProfitPercent.tp1)}
            </div>
          )}
        </div>

        <div className="bg-[#0D131F] border border-white/10 rounded-xl p-3.5">
          <div className="text-xs text-slate-400 mb-1">TP2</div>
          <div className="font-mono-num text-sm font-semibold text-[#10B981]">
            {report.tp2 ? formatPrice(report.tp2) : '—'}
          </div>
          {report.potentialProfitPercent.tp2 !== null && (
            <div className="text-[11px] font-mono-num text-[#10B981]/80 mt-0.5">
              {formatPercent(report.potentialProfitPercent.tp2)}
            </div>
          )}
        </div>

        <div className="bg-[#0D131F] border border-white/10 rounded-xl p-3.5">
          <div className="text-xs text-slate-400 mb-1">TP3</div>
          <div className="font-mono-num text-sm font-semibold text-[#10B981]">
            {report.tp3 ? formatPrice(report.tp3) : '—'}
          </div>
          {report.potentialProfitPercent.tp3 !== null && (
            <div className="text-[11px] font-mono-num text-[#10B981]/80 mt-0.5">
              {formatPercent(report.potentialProfitPercent.tp3)}
            </div>
          )}
        </div>

        <div className="bg-[#0D131F] border border-white/10 rounded-xl p-3.5">
          <div className="text-xs text-slate-400 mb-1">{isAr ? 'وقف الخسارة (SL)' : 'Stop Loss (SL)'}</div>
          <div className="font-mono-num text-sm font-semibold text-[#EF4444]">
            {report.stopLoss ? formatPrice(report.stopLoss) : '—'}
          </div>
          {report.potentialLossPercent !== null && (
            <div className="text-[11px] font-mono-num text-[#EF4444]/80 mt-0.5">
              {formatPercent(report.potentialLossPercent)}
            </div>
          )}
        </div>

        <div className="bg-[#0D131F] border border-[#D4AF37]/30 rounded-xl p-3.5">
          <div className="flex items-center justify-between gap-1 mb-1">
            <span className="text-xs text-slate-400">{isAr ? 'العائد / المخاطرة' : 'Risk / Reward'}</span>
            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#D4AF37]/15 text-[#E5C158] text-[10px] font-bold">
              <Crown className="w-2.5 h-2.5" />
              PRO
            </span>
          </div>
          {isPro ? (
            <>
              <div className="font-mono-num text-sm font-semibold text-[#E5C158]">
                {report.riskRewardRatio ? `1 : ${report.riskRewardRatio}` : '—'}
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                {isAr ? 'المخاطرة:' : 'Risk:'} {report.riskLevel}
              </div>
            </>
          ) : (
            <button
              type="button"
              onClick={() => navigate('/pricing')}
              className="mt-1 inline-flex items-center gap-1 text-[11px] font-bold text-[#E5C158] hover:underline cursor-pointer"
            >
              <Lock className="w-3 h-3" />
              <span>{isAr ? 'اشترك في Pro للعرض' : 'Pro Only'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Market Structure (BOS / CHoCH / MSS), Liquidity, Order Blocks, FVG & Indicators */}
      {hasSmcSection && (
        <div className="bg-[#0D131F] border border-[#D4AF37]/25 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/8 pb-3">
            <h3 className="text-base font-semibold text-[#F8FAFC] flex items-center gap-2">
              <Layers className="w-4 h-4 text-[#D4AF37]" />
              <span>
                {isAr
                  ? 'بنية السوق، السيولة، مناطق العرض والطلب، والمؤشرات'
                  : 'Market Structure, Liquidity, Order Blocks, FVG & Indicators'}
              </span>
            </h3>
            <span className="text-[11px] font-mono-num text-[#E5C158] font-semibold">
              {isAr ? `مستوى الثقة: ${report.confidenceScore}/100` : `Confidence: ${report.confidenceScore}/100`}
            </span>
          </div>

          {report.marketStructure && (
            <div className="p-3.5 rounded-xl bg-[#070A0F] border border-white/8 text-xs sm:text-sm text-slate-200 leading-relaxed">
              <span className="text-[#D4AF37] font-semibold">
                {isAr ? 'بنية السوق (BOS / CHoCH / MSS): ' : 'Market Structure (BOS / CHoCH / MSS): '}
              </span>
              <span>{report.marketStructure}</span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
            {((report.liquidityZones && report.liquidityZones.length > 0) ||
              (report.liquiditySweeps && report.liquiditySweeps.length > 0)) && (
              <div className="p-3.5 rounded-xl bg-[#070A0F] border border-white/8 space-y-2">
                <div className="font-semibold text-[#E5C158]">
                  {isAr ? 'مناطق وسحب السيولة (Liquidity)' : 'Liquidity Zones & Sweeps'}
                </div>
                <ul className="space-y-1 text-slate-300 list-disc list-inside">
                  {(report.liquidityZones || []).map((z, idx) => (
                    <li key={`lz-${idx}`}>{z}</li>
                  ))}
                  {(report.liquiditySweeps || []).map((s, idx) => (
                    <li key={`ls-${idx}`} className="text-amber-200">{s}</li>
                  ))}
                </ul>
              </div>
            )}

            {((report.orderBlocks && report.orderBlocks.length > 0) ||
              (report.fairValueGaps && report.fairValueGaps.length > 0)) && (
              <div className="p-3.5 rounded-xl bg-[#070A0F] border border-white/8 space-y-2">
                <div className="font-semibold text-[#10B981]">
                  {isAr ? 'كتل الأوامر وفجوات القيمة العادلة (OB / FVG)' : 'Order Blocks & Fair Value Gaps'}
                </div>
                <ul className="space-y-1 text-slate-300 list-disc list-inside">
                  {(report.orderBlocks || []).map((ob, idx) => (
                    <li key={`ob-${idx}`}>{ob}</li>
                  ))}
                  {(report.fairValueGaps || []).map((fvg, idx) => (
                    <li key={`fvg-${idx}`} className="text-slate-200">{fvg}</li>
                  ))}
                </ul>
              </div>
            )}

            {report.indicatorReadings && report.indicatorReadings.length > 0 && (
              <div className="p-3.5 rounded-xl bg-[#070A0F] border border-white/8 space-y-2">
                <div className="font-semibold text-sky-300 flex items-center gap-1.5">
                  <Activity className="w-3.5 h-3.5" />
                  <span>{isAr ? 'قراءة المؤشرات المرصودة' : 'Observed Indicators (RSI / MACD / MA)'}</span>
                </div>
                <ul className="space-y-1 text-slate-300 list-disc list-inside">
                  {report.indicatorReadings.map((ind, idx) => (
                    <li key={`ind-${idx}`}>{ind}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Technical Analysis & Support / Resistance */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 bg-[#0D131F] border border-white/10 rounded-xl p-5 space-y-4">
          <h3 className="text-base font-semibold text-[#F8FAFC] flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-[#D4AF37]" />
            {isAr ? 'التحليل الفني المفصل والأسباب الفنية' : 'Detailed Technical Analysis & Reasons'}
          </h3>
          <p className="text-sm text-slate-300 leading-relaxed whitespace-pre-line">
            {report.technicalAnalysis}
          </p>

          {report.technicalReasons && report.technicalReasons.length > 0 && (
            <div className="pt-2 border-t border-white/8 space-y-1.5">
              <div className="text-xs font-semibold text-[#E5C158]">
                {isAr ? 'الأسباب الفنية الرئيسية:' : 'Core Technical Reasons:'}
              </div>
              <ul className="space-y-1 text-xs text-slate-300 list-disc list-inside">
                {report.technicalReasons.map((reason, idx) => (
                  <li key={idx}>{reason}</li>
                ))}
              </ul>
            </div>
          )}

          {report.entryZone.note && (
            <div className="text-xs text-slate-400 pt-2 border-t border-white/8">
              <strong className="text-slate-200">{isAr ? 'ملاحظة الدخول:' : 'Entry Note:'}</strong>{' '}
              {report.entryZone.note}
            </div>
          )}

          <div className="pt-2 border-t border-white/8 space-y-2 text-xs text-slate-400">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>
                {isAr ? 'مستوى إبطال السيناريو (Invalidation):' : 'Trade Invalidation Level:'}{' '}
                <strong className="font-mono-num text-[#EF4444]">
                  {report.invalidationLevel ? formatPrice(report.invalidationLevel) : '—'}
                </strong>
              </span>
              {report.symbol !== 'UNKNOWN' && (
                <button
                  type="button"
                  onClick={() => navigate(`/coin/${report.symbol}`)}
                  className="text-[#D4AF37] hover:underline font-medium cursor-pointer"
                >
                  {isAr ? `عرض شارت ${report.symbol} الحي` : `Open Live ${report.symbol} Chart`}
                </button>
              )}
            </div>

            {report.invalidationConditions && report.invalidationConditions.length > 0 && (
              <div className="p-2.5 rounded-lg bg-[#EF4444]/8 border border-[#EF4444]/25 space-y-1">
                <div className="font-semibold text-[#FCA5A5]">
                  {isAr ? 'شروط إبطال التحليل:' : 'Invalidation Conditions:'}
                </div>
                <ul className="list-disc list-inside space-y-0.5 text-slate-300">
                  {report.invalidationConditions.map((cond, idx) => (
                    <li key={idx}>{cond}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>

        <div className="bg-[#0D131F] border border-[#D4AF37]/25 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-white/8 pb-2.5">
            <span className="text-xs font-bold text-[#F8FAFC]">
              {isAr ? 'الدعم والمقاومة والعائد للمخاطرة' : 'Support, Resistance & R:R'}
            </span>
          </div>

          <div>
            <h4 className="text-xs font-semibold text-[#10B981] mb-2">
              {isAr ? 'مستويات الدعم الرئيسية' : 'Key Support Levels'}
            </h4>
            <div className="space-y-1.5 font-mono-num text-sm">
              {report.supportLevels.length > 0 ? (
                report.supportLevels.map((lvl, idx) => {
                  const dist =
                    report.verifiedPrice > 0
                      ? ((lvl - report.verifiedPrice) / report.verifiedPrice) * 100
                      : null;
                  return (
                    <div key={idx} className="flex justify-between items-center py-1 border-b border-white/6">
                      <span className="text-slate-400">S{idx + 1}</span>
                      <div className="flex items-center gap-2">
                        {dist !== null && (
                          <span className="text-[11px] text-slate-500">
                            ({dist.toFixed(1)}%)
                          </span>
                        )}
                        <span className="text-[#10B981] font-medium">${formatPrice(lvl)}</span>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="text-xs text-slate-500">—</div>
              )}
            </div>
          </div>

          <div>
            <h4 className="text-xs font-semibold text-[#EF4444] mb-2">
              {isAr ? 'مستويات المقاومة الرئيسية' : 'Key Resistance Levels'}
            </h4>
            <div className="space-y-1.5 font-mono-num text-sm">
              {report.resistanceLevels.length > 0 ? (
                report.resistanceLevels.map((lvl, idx) => {
                  const dist =
                    report.verifiedPrice > 0
                      ? ((lvl - report.verifiedPrice) / report.verifiedPrice) * 100
                      : null;
                  return (
                    <div key={idx} className="flex justify-between items-center py-1 border-b border-white/6">
                      <span className="text-slate-400">R{idx + 1}</span>
                      <div className="flex items-center gap-2">
                        {dist !== null && (
                          <span className="text-[11px] text-slate-500">
                            (+{dist.toFixed(1)}%)
                          </span>
                        )}
                        <span className="text-[#EF4444] font-medium">${formatPrice(lvl)}</span>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="text-xs text-slate-500">—</div>
              )}
            </div>
          </div>

          {report.riskRewardRatio !== null && (
            <div className="p-3 rounded-xl bg-[#070A0F] border border-[#D4AF37]/25 flex items-center justify-between text-xs font-mono-num">
              <span className="text-slate-300">
                {isAr ? 'نسبة المخاطرة إلى العائد' : 'Risk : Reward Ratio'}
              </span>
              <span className="font-bold text-[#E5C158]">1 : {report.riskRewardRatio}</span>
            </div>
          )}
        </div>
      </div>

      {/* Bullish vs Bearish Scenarios */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="bg-[#0D131F] border border-white/10 rounded-xl p-5 space-y-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#10B981]">
            <ArrowUpRight className="w-4 h-4" />
            {isAr ? 'السيناريو الصاعد (Bullish)' : 'Bullish Scenario'}
          </div>
          <p className="text-sm text-slate-300 leading-relaxed">{report.bullishScenario}</p>
        </div>

        <div className="bg-[#0D131F] border border-white/10 rounded-xl p-5 space-y-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#EF4444]">
            <ArrowDownRight className="w-4 h-4" />
            {isAr ? 'السيناريو الهابط (Bearish)' : 'Bearish Scenario'}
          </div>
          <p className="text-sm text-slate-300 leading-relaxed">{report.bearishScenario}</p>
        </div>
      </div>

      {/* Supporting vs Opposing Reasons */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="bg-[#0D131F] border border-white/10 rounded-xl p-5 space-y-3">
          <h4 className="text-sm font-semibold text-[#F8FAFC]">
            {isAr ? 'الأسباب الداعمة للاتجاه' : 'Supporting Technical Factors'}
          </h4>
          <ul className="space-y-2 text-sm text-slate-300">
            {report.supportingReasons.map((r, i) => (
              <li key={i} className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#10B981] shrink-0 mt-0.5" />
                <span>{r}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="bg-[#0D131F] border border-white/10 rounded-xl p-5 space-y-3">
          <h4 className="text-sm font-semibold text-[#F8FAFC]">
            {isAr ? 'العوامل المعارضة والمخاطر' : 'Opposing Factors & Risks'}
          </h4>
          <ul className="space-y-2 text-sm text-slate-300">
            {report.opposingReasons.map((r, i) => (
              <li key={i} className="flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 text-[#EF4444] shrink-0 mt-0.5" />
                <span>{r}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Facts vs AI Interpretations + Confidence Heuristic + Limitations */}
      <div className="bg-[#0D131F] border border-white/10 rounded-xl p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div>
            <h4 className="text-xs font-semibold text-[#D4AF37] mb-2">
              {isAr ? 'حقائق سوقية وبصرية موثقة' : 'Verified Market & Chart Facts'}
            </h4>
            <ul className="space-y-1.5 text-xs text-slate-300 list-disc list-inside">
              {report.verifiedMarketFacts.map((f, i) => (
                <li key={i}>{f}</li>
              ))}
            </ul>
          </div>
          <div>
            <h4 className="text-xs font-semibold text-slate-300 mb-2">
              {isAr ? 'تقديرات وتفسيرات Mour AI' : 'AI Analytical Interpretations'}
            </h4>
            <ul className="space-y-1.5 text-xs text-slate-400 list-disc list-inside">
              {report.aiInterpretations.map((f, i) => (
                <li key={i}>{f}</li>
              ))}
            </ul>
          </div>
        </div>

        <div className="pt-3 border-t border-white/8 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <div className="text-slate-300">
            <strong className="text-[#E5C158]">
              {isAr ? 'مستوى الثقة التحليلية:' : 'Confidence Level:'}{' '}
              <span className="font-mono-num">{report.confidenceScore}/100</span>
            </strong>{' '}
            — <span className="text-slate-400">{report.confidenceExplanation}</span>
          </div>
        </div>

        <div className="text-xs text-slate-500 pt-2 border-t border-white/6">
          <strong>{isAr ? 'القيود وعدم اليقين:' : 'Limitations & Uncertainty:'}</strong>{' '}
          {report.limitationsAndUncertainty}
        </div>
      </div>
    </div>
  );
}
