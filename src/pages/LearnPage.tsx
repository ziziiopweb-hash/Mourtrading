import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CandlestickChart,
  ChevronUp,
  GraduationCap,
  Layers,
  Play,
  ScanLine,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import {
  LessonDemoPlayer,
  type LessonAnimationType,
} from '../components/LessonDemoPlayer.tsx';
import { useApp } from '../contexts/AppContext.tsx';

interface LessonTopic {
  id: LessonAnimationType;
  category: 'smc' | 'indicators' | 'risk' | 'priceAction';
  titleAr: string;
  titleEn: string;
  summaryAr: string;
  summaryEn: string;
  pointsAr: string[];
  pointsEn: string[];
  ctaPath: string;
  ctaLabelAr: string;
  ctaLabelEn: string;
}

const LESSONS: LessonTopic[] = [
  {
    id: 'swings-hl',
    category: 'priceAction',
    titleAr: 'تحديد وفهم عمل القاع والقمة (Swing Highs & Lows)',
    titleEn: 'Identifying & Understanding Market Tops & Bottoms',
    summaryAr:
      'الأساس الأول لقراءة أي شارت: كيف تتشكل القمم والقيعان الحقيقية، وكيف تميّز بين القاع الصاعد والقمة الهابطة لتحديد اتجاه السيولة.',
    summaryEn:
      'The first foundation of chart reading: how real swing tops and bottoms form and sequence into bullish or bearish trends.',
    pointsAr: [
      'القاع (Bottom / Swing Low): منطقة طلب يتوقف عندها الهبوط وترتد الشموع للأعلى؛ تأكيده يتطلب إغلاق شمعتين إلى ثلاث أعلى منه.',
      'القمة (Top / Swing High): ذروة سعرية يتدخل عندها البائعون؛ تظهر غالباً مع ذيل علوي وإغلاق شموع هابطة بعدها.',
      'آلية العمل في الصعود: تشكل قاع أعلى من القاع السابق (HL) ثم اختراق القمة السابقة لتسجيل قمة أعلى (HH).',
      'آلية العمل في الهبوط: فشل السعر في تجاوز القمة السابقة وتسجيل قمة أدنى (LH) يتبعها كسر القاع لتشكيل قاع أدنى (LL).',
    ],
    pointsEn: [
      'Bottom (Swing Low): A demand reaction where selling stops and 2–3 subsequent candles confirm upward rejection.',
      'Top (Swing High): A supply peak marked by buying exhaustion and bearish confirmation closes afterward.',
      'Uptrend Mechanics: Higher Lows (HL) followed by Higher Highs (HH) show buyers defending pullbacks.',
      'Downtrend Mechanics: Lower Highs (LH) followed by Lower Lows (LL) show sellers capping rallies.',
    ],
    ctaPath: '/charts',
    ctaLabelAr: 'تطبيق عملي على الرسوم المتقدمة',
    ctaLabelEn: 'Practice on Advanced Charts',
  },
  {
    id: 'market-structure',
    category: 'smc',
    titleAr: 'هيكل السوق: كسر القمم والقيعان (BOS & CHoCH)',
    titleEn: 'Market Structure: BOS, CHoCH & MSS',
    summaryAr:
      'فهم الاتجاه العام للعملة قبل الدخول عبر قراءة القمم والقيعان المتصاعدة أو الهابطة ونقاط التحول المبكر.',
    summaryEn:
      'Read market direction objectively by tracking higher highs/lows, Break of Structure (BOS), and Change of Character (CHoCH).',
    pointsAr: [
      'BOS (كسر الهيكل): إغلاق شمعة واضحة أعلى آخر قمة في الاتجاه الصاعد يؤكد استمرارية الصعود.',
      'CHoCH / MSS (تغير الشخصية): كسر أول قاع رئيسي دافع بعد سلسلة صعود يشير لاحتمال انعكاس الاتجاه.',
      'انتظر دائماً إغلاق الشمعة على الفريم المستخدم ولا تعتمد على ذيل شمعة عابر.',
    ],
    pointsEn: [
      'BOS confirms trend continuation when price closes decisively beyond the prior swing extreme.',
      'CHoCH / MSS warns of an early shift when an internal protected low or high fails.',
      'Always confirm breaks on candle closes rather than fleeting intrabar wicks.',
    ],
    ctaPath: '/ai/vision',
    ctaLabelAr: 'حلّل شارتك الآن',
    ctaLabelEn: 'Analyze Your Chart',
  },
  {
    id: 'liquidity-ob',
    category: 'smc',
    titleAr: 'مناطق السيولة وفجوات السعر (Liquidity & FVG)',
    titleEn: 'Liquidity Sweeps, Order Blocks & FVG',
    summaryAr:
      'كيف يجمع صناع السوق السيولة فوق القمم أو تحت القيعان المتساوية قبل الانطلاق نحو الأهداف.',
    summaryEn:
      'Understand why price often sweeps obvious highs/lows and rebalances Fair Value Gaps before trending.',
    pointsAr: [
      'سحب السيولة (Liquidity Sweep): اختراق وهمي سريع لقاع أو قمة سابقة متبوع بعودة فورية داخل النطاق.',
      'فجوة القيمة العادلة (FVG): اندفاع سعري قوي من 3 شموع يترك عدم توازن يجذب السعر لإعادة الاختبار.',
      'كتلة الأوامر (Order Block): آخر شمعة عكسية قبل الحركة الاندفاعية التي تسببت في كسر الهيكل.',
    ],
    pointsEn: [
      'Liquidity Sweep: A rapid stop-hunt beyond obvious equal highs/lows followed by quick rejection back into range.',
      'Fair Value Gap (FVG): A 3-candle price imbalance that frequently acts as a magnet for pullbacks.',
      'Order Block (OB): The final opposing candle prior to an impulsive move that creates a BOS.',
    ],
    ctaPath: '/charts',
    ctaLabelAr: 'تطبيق عملي على الرسوم المتقدمة',
    ctaLabelEn: 'Practice on Advanced Charts',
  },
  {
    id: 'indicators',
    category: 'indicators',
    titleAr: 'دمج المتوسطات ومؤشرات الزخم (EMA, RSI, MACD)',
    titleEn: 'Combining EMAs, RSI & MACD Confluence',
    summaryAr:
      'استخدام المؤشرات الرياضية كعامل تأكيد ثانوي مع حركة السعر ومستويات الدعم والمقاومة.',
    summaryEn:
      'Use deterministic mathematical indicators as confluence alongside clean price action and S/R zones.',
    pointsAr: [
      'ترتيب EMA 20 > EMA 50 > EMA 200 يوضح سيطرة المشترين وتدرج الزخم الإيجابي.',
      'مؤشر RSI 14: منطقة 50-65 تدعم الزخم الصاعد، بينما الانحراف (Divergence) يحذر من ضعف الحركة.',
      'توسع بولينجر باندز مع ارتفاع حجم التداول (Volume Ratio > 1.3x) يدل على انطلاق حركة حقيقية.',
    ],
    pointsEn: [
      'Bullish alignment (EMA 20 > EMA 50 > EMA 200) confirms structured multi-horizon trend strength.',
      'RSI 14 momentum above 50 supports continuation, while divergence warns of exhaustion.',
      'Bollinger expansion paired with elevated Volume Ratio confirms genuine breakouts.',
    ],
    ctaPath: '/charts',
    ctaLabelAr: 'تطبيق عملي على الرسوم المتقدمة',
    ctaLabelEn: 'Practice on Advanced Charts',
  },
  {
    id: 'risk-management',
    category: 'risk',
    titleAr: 'إدارة المخاطر ونسبة العائد للمخاطرة (Risk / Reward)',
    titleEn: 'Risk Management & R:R Discipline',
    summaryAr:
      'سر الاستمرارية في التداول الفوري هو حماية رأس المال وتحديد وقف الخسارة قبل البحث عن الأرباح.',
    summaryEn:
      'Long-term Spot survival depends on fixed fractional risk per trade and asymmetric Reward-to-Risk targets.',
    pointsAr: [
      'لا تخاطر بأكثر من 1% إلى 2% من إجمالي المحفظة في الصفقة الواحدة.',
      'استهدف صفقات بنسبة عائد إلى مخاطرة لا تقل عن 1:2 (R:R >= 2.0) لتعويض الصفقات الخاسرة بسهولة.',
      'وزّع جني الأرباح على مراحل (TP1 لتأمين الصفقة، TP2 للهدف الرئيسي، TP3 للموجة الممتدة).',
    ],
    pointsEn: [
      'Cap downside risk to 1%–2% of total portfolio capital on any single Spot setup.',
      'Focus on asymmetric setups with Reward-to-Risk of at least 2.0:1 before entering.',
      'Scale profits methodically across TP1, TP2, and TP3 while protecting entry after TP1.',
    ],
    ctaPath: '/calculator',
    ctaLabelAr: 'افتح حاسبة المخاطر وحجم الصفقة',
    ctaLabelEn: 'Open Risk Calculator',
  },
  {
    id: 'candlestick-sr',
    category: 'priceAction',
    titleAr: 'الشموع الانعكاسية وتبادل الأدوار (S/R Flip)',
    titleEn: 'Reversal Candles & Support/Resistance Flips',
    summaryAr:
      'قراءة سلوك الشموع عند مناطق العرض والطلب وتأكيد تحول المقاومة المخترقة إلى دعم جديد.',
    summaryEn:
      'Spot high-probability reversal candles at key zones and trade clean resistance-to-support flips.',
    pointsAr: [
      'شمعة المطرقة (Pin Bar) أو الابتلاعية عند الدعم القوي تكشف امتصاص البيع ودخول المشترين.',
      'انتظر اختراق المقاومة بإغلاق كامل ثم إعادة الاختبار قبل الدخول لتفادي الكسر الكاذب.',
      'تبادل الأدوار (S/R Flip) يمنح نقطة دخول واضحة بوقف خسارة صغير أسفل المستوى.',
    ],
    pointsEn: [
      'Pin bars and bullish engulfing candles at key support show buyers absorbing supply.',
      'Wait for a full candle close above resistance and retest to avoid fakeouts.',
      'S/R flips provide tight invalidation right beneath the reclaimed level.',
    ],
    ctaPath: '/ai/vision',
    ctaLabelAr: 'حلّل شارتك الآن',
    ctaLabelEn: 'Analyze Your Chart',
  },
];

export function LearnPage() {
  const { language, navigate } = useApp();
  const isAr = language === 'ar';
  const [filter, setFilter] = useState<'all' | LessonTopic['category']>('all');
  const [openDemoId, setOpenDemoId] = useState<LessonAnimationType | null>('swings-hl');
  const DirArrow = isAr ? ArrowLeft : ArrowRight;

  const visibleLessons =
    filter === 'all' ? LESSONS : LESSONS.filter((l) => l.category === filter);

  return (
    <div className="space-y-6">
      <div className="mour-card rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 text-xs font-bold text-[#EAB949]">
            <GraduationCap className="w-5 h-5" />
            <span>{isAr ? 'أكاديمية MouriTrading للتداول الفوري' : 'MouriTrading Spot Academy'}</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-[#F8FAFC]">
            {isAr ? 'تعلم التحليل الفني بعروض تفاعلية متحركة' : 'Interactive Technical Analysis & Risk Academy'}
          </h1>
          <p className="text-xs sm:text-sm text-slate-300 max-w-2xl leading-relaxed">
            {isAr
              ? 'شاهد العروض التوضيحية المتحركة لكل درس لفهم هيكل السوق (BOS / CHoCH)، مناطق السيولة و FVG، المؤشرات الفنية، وإدارة المخاطر خطوة بخطوة.'
              : 'Watch step-by-step animated chart demos for Market Structure (BOS/CHoCH), Liquidity & FVG, Indicators, and Risk Management.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => navigate('/ai/vision')}
          className="mour-gold-btn min-h-[44px] px-5 py-2.5 rounded-xl text-[#070A0F] font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer"
        >
          <ScanLine className="w-4 h-4" />
          <span>{isAr ? 'حلّل شارتك الآن' : 'Analyze Your Chart'}</span>
        </button>
      </div>

      {/* Topic Filter */}
      <div className="flex flex-wrap gap-2">
        {[
          { key: 'all' as const, label: isAr ? 'جميع الدروس' : 'All Lessons', icon: BookOpen },
          { key: 'smc' as const, label: isAr ? 'هيكل السوق والسيولة' : 'Market Structure & SMC', icon: Layers },
          { key: 'priceAction' as const, label: isAr ? 'الشموع والدعوم' : 'Candlesticks & S/R', icon: CandlestickChart },
          { key: 'indicators' as const, label: isAr ? 'المؤشرات الفنية' : 'Indicators', icon: TrendingUp },
          { key: 'risk' as const, label: isAr ? 'إدارة المخاطر' : 'Risk Management', icon: ShieldCheck },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setFilter(item.key)}
              className={`min-h-[40px] px-3.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                filter === item.key
                  ? 'bg-[#D4AF37]/15 border-[#D4AF37]/50 text-[#F2C95D]'
                  : 'bg-[#0B1220] border-white/10 text-slate-300 hover:border-white/25'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Lessons Grid with Interactive Video-Like Demo Player */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {visibleLessons.map((lesson, idx) => {
          const demoOpen = openDemoId === lesson.id;
          return (
            <article key={lesson.id} className="mour-card rounded-2xl p-5 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-mono-num font-bold text-[#EAB949]">
                    {isAr ? `الدرس ${idx + 1}` : `LESSON 0${idx + 1}`}
                  </span>

                  <button
                    type="button"
                    onClick={() => setOpenDemoId(demoOpen ? null : lesson.id)}
                    className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                      demoOpen
                        ? 'bg-[#D4AF37]/20 border border-[#D4AF37]/55 text-[#F2C95D]'
                        : 'mour-gold-btn text-[#070A0F]'
                    }`}
                  >
                    {demoOpen ? (
                      <>
                        <ChevronUp className="w-3.5 h-3.5" />
                        <span>{isAr ? 'إخفاء العرض التوضيحي' : 'Hide Demo'}</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>{isAr ? 'شاهد العرض التوضيحي' : 'Watch Demo'}</span>
                      </>
                    )}
                  </button>
                </div>

                <h2 className="text-base sm:text-lg font-bold text-[#F8FAFC]">
                  {isAr ? lesson.titleAr : lesson.titleEn}
                </h2>

                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                  {isAr ? lesson.summaryAr : lesson.summaryEn}
                </p>

                {demoOpen && (
                  <div className="pt-1">
                    <LessonDemoPlayer
                      lessonId={lesson.id}
                      language={language}
                      ctaPath={lesson.ctaPath}
                      ctaLabelAr={lesson.ctaLabelAr}
                      ctaLabelEn={lesson.ctaLabelEn}
                      onNavigate={navigate}
                    />
                  </div>
                )}

                <ul className="space-y-2 pt-1">
                  {(isAr ? lesson.pointsAr : lesson.pointsEn).map((pt, i) => (
                    <li key={i} className="flex items-start gap-2 text-xs text-slate-200 leading-relaxed">
                      <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-[#D4AF37] shrink-0" />
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="pt-3 border-t border-white/8 flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => navigate(lesson.ctaPath)}
                  className="min-h-[40px] px-4 py-2 rounded-xl border border-[#D4AF37]/50 text-[#EAB949] hover:bg-[#D4AF37]/10 text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition-colors"
                >
                  <span>{isAr ? lesson.ctaLabelAr : lesson.ctaLabelEn}</span>
                  <DirArrow className="w-3.5 h-3.5" />
                </button>

                {!demoOpen && (
                  <button
                    type="button"
                    onClick={() => setOpenDemoId(lesson.id)}
                    className="min-h-[40px] px-3 py-2 rounded-xl text-xs font-semibold text-slate-300 hover:text-[#F2C95D] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5 text-[#D4AF37]" />
                    <span>{isAr ? 'تشغيل الشرح المتحرك' : 'Play Animated Demo'}</span>
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
