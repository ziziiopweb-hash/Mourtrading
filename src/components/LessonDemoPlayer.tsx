import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Pause,
  Play,
  RotateCcw,
  ScanLine,
} from 'lucide-react';

export type LessonAnimationType =
  | 'swings-hl'
  | 'market-structure'
  | 'liquidity-ob'
  | 'indicators'
  | 'risk-management'
  | 'candlestick-sr';

export interface DemoStepCaption {
  titleAr: string;
  titleEn: string;
  descAr: string;
  descEn: string;
}

interface LessonDemoPlayerProps {
  lessonId: LessonAnimationType;
  language: 'ar' | 'en';
  ctaPath: string;
  ctaLabelAr: string;
  ctaLabelEn: string;
  onNavigate: (path: string) => void;
  compactPreview?: boolean;
}

const STEP_CAPTIONS: Record<LessonAnimationType, DemoStepCaption[]> = {
  'swings-hl': [
    {
      titleAr: '1. تحديد القاع الأول (Bottom / Swing Low)',
      titleEn: '1. Identifying the First Bottom (Swing Low)',
      descAr: 'يتوقف الهبوط عند منطقة طلب وتظهر شمعة ارتداد خضراء تؤكد دخول المشترين وتشكيل قاع واضح.',
      descEn: 'Selling pauses at demand and a green reversal candle confirms buyers forming a clear Swing Low.',
    },
    {
      titleAr: '2. تحديد القمة الأولى (Top / Swing High)',
      titleEn: '2. Identifying the First Top (Swing High)',
      descAr: 'ينطلق السعر صعوداً حتى يصطدم بمقاومة أو جني أرباح، فتغلق شمعة هابطة بعدها لتأكيد القمة.',
      descEn: 'Price rallies until supply steps in and subsequent bearish closes confirm the Swing High.',
    },
    {
      titleAr: '3. فهم القاع الصاعد (Higher Low - HL)',
      titleEn: '3. Forming a Higher Low (HL)',
      descAr: 'عند التصحيح يتوقف السعر قبل كسر القاع الأول؛ تشكيل قاع أعلى يثبت استمرار قوة المشترين.',
      descEn: 'On the pullback, buyers defend above the prior bottom, printing a Higher Low.',
    },
    {
      titleAr: '4. آلية القمة الأعلى (Higher High - HH)',
      titleEn: '4. Printing a Higher High (HH)',
      descAr: 'يرتد السعر من القاع الصاعد ليتجاوز القمة الأولى ويشكل قمة جديدة، وبذلك يكتمل هيكل الاتجاه الصاعد.',
      descEn: 'Price bounces from HL to surpass the first Top, completing the bullish HH/HL swing cycle.',
    },
  ],
  'market-structure': [
    {
      titleAr: '1. تشكيل القمم والقيعان الصاعدة',
      titleEn: '1. Higher Highs & Higher Lows',
      descAr: 'يبدأ الاتجاه الصاعد بتسجيل قمم أعلى (HH) وقيعان محمية أعلى (HL).',
      descEn: 'An uptrend builds cleanly with sequential Higher Highs (HH) and Higher Lows (HL).',
    },
    {
      titleAr: '2. كسر الهيكل وإغلاق الشمعة (BOS)',
      titleEn: '2. Break of Structure (BOS) Close',
      descAr: 'اختراق القمة السابقة بإغلاق جسم الشمعة يؤكد استمرار الزخم الشرائي.',
      descEn: 'A decisive candle close above the prior HH confirms bullish BOS continuation.',
    },
    {
      titleAr: '3. فقدان الزخم عند القمة',
      titleEn: '3. Momentum Slowdown at Peak',
      descAr: 'عجز السعر عن مواصلة الاندفاع واقترابه من آخر قاع هيكلي دافع (HL).',
      descEn: 'Price stalls near highs and rotates back to test the last protected HL.',
    },
    {
      titleAr: '4. تغير الشخصية (CHoCH / MSS)',
      titleEn: '4. Change of Character (CHoCH)',
      descAr: 'كسر القاع الصاعد الأخير بإغلاق هابط ينذر بانعكاس الاتجاه.',
      descEn: 'Closing below the protected HL signals an early bearish CHoCH shift.',
    },
  ],
  'liquidity-ob': [
    {
      titleAr: '1. تجمّع السيولة أسفل القيعان',
      titleEn: '1. Liquidity Pool Below Equal Lows',
      descAr: 'تتجمع أوامر وقف الخسارة أسفل القيعان المتساوية الواضحة للجميع.',
      descEn: 'Stop-loss orders cluster tightly beneath obvious equal swing lows.',
    },
    {
      titleAr: '2. سحب السيولة السريع (Sweep)',
      titleEn: '2. Liquidity Sweep Wick Rejection',
      descAr: 'يهبط ذيل شمعة سريع لسحب السيولة ثم يعود السعر للإغلاق داخل النطاق.',
      descEn: 'A sharp wick sweeps stops below lows before snapping back above support.',
    },
    {
      titleAr: '3. كتلة الأوامر وفجوة السعر (FVG)',
      titleEn: '3. Order Block & Fair Value Gap',
      descAr: 'انطلاق 3 شموع خضراء قوية يترك فجوة FVG فوق كتلة الأوامر (OB).',
      descEn: 'A 3-candle bullish displacement creates an FVG imbalance above the OB.',
    },
    {
      titleAr: '4. إعادة الاختبار والانطلاق',
      titleEn: '4. FVG Retest & Upside Expansion',
      descAr: 'يعود السعر لتعبئة فجوة FVG وملامسة OB قبل استكمال الصعود للهدف.',
      descEn: 'Price rebalances into the FVG/OB zone and expands toward upside liquidity.',
    },
  ],
  indicators: [
    {
      titleAr: '1. اصطفاف المتوسطات (EMA 20/50/200)',
      titleEn: '1. Bullish EMA Alignment',
      descAr: 'توسع المتوسط السريع EMA 20 أعلى EMA 50 و EMA 200 يدل على سيطرة المشترين.',
      descEn: 'EMA 20 stacking cleanly above EMA 50 and EMA 200 signals bullish control.',
    },
    {
      titleAr: '2. زخم مؤشر RSI فوق 50',
      titleEn: '2. RSI Momentum Zone (50–65)',
      descAr: 'بقاء RSI أعلى خط المنتصف 50 بدون تشبع شرائي يدعم استمرار الموجة.',
      descEn: 'RSI holding comfortably above 50 confirms healthy buying pressure.',
    },
    {
      titleAr: '3. تقاطع MACD وتصاعد الهيستوجرام',
      titleEn: '3. MACD Bullish Crossover',
      descAr: 'تقاطع خط الماكد للأعلى مع تحول الأعمدة للأخضر يعزز إشارة الدخول.',
      descEn: 'MACD line crossing above signal with rising green histogram confirms momentum.',
    },
    {
      titleAr: '4. التقاء الإشارات الثلاث (Confluence)',
      titleEn: '4. Triple Indicator Confluence',
      descAr: 'تطابق السعر مع المتوسطات وRSI وMACD يرفع جودة الفرصة الفنية.',
      descEn: 'Simultaneous alignment across EMAs, RSI, and MACD marks a high-quality setup.',
    },
  ],
  'risk-management': [
    {
      titleAr: '1. تحديد الدخول وسقف المخاطرة (1%-2%)',
      titleEn: '1. Entry Zone & Fixed 1%-2% Risk',
      descAr: 'يتم تحديد نقطة الدخول وحجم الصفقة بحيث لا تتجاوز الخسارة 2% من المحفظة.',
      descEn: 'Position size is calculated so hitting stop loss costs at most 1%–2% of equity.',
    },
    {
      titleAr: '2. تثبيت وقف الخسارة (Stop Loss)',
      titleEn: '2. Structural Stop Loss Placement',
      descAr: 'يوضع وقف الخسارة أسفل آخر قاع هيكلي واضح لحماية رأس المال.',
      descEn: 'Stop loss sits below the protected swing low to invalidate false entries.',
    },
    {
      titleAr: '3. رسم الأهداف TP1 / TP2 / TP3',
      titleEn: '3. Asymmetric 1:3 R:R Targets',
      descAr: 'تحديد 3 أهداف متدرجة تمنح عائداً يساوي 2x إلى 3.5x من حجم المخاطرة.',
      descEn: 'Scale-out levels TP1, TP2, and TP3 deliver 2x to 3.5x reward vs risk.',
    },
    {
      titleAr: '4. تحقق TP1 وتأمين الصفقة',
      titleEn: '4. TP1 Hit & Break-Even Protection',
      descAr: 'عند ملامسة TP1 يُنصح بجني جزء من الأرباح ونقل الوقف لنقطة الدخول.',
      descEn: 'After TP1 hits, trim profits and trail stop loss to break-even.',
    },
  ],
  'candlestick-sr': [
    {
      titleAr: '1. تحديد مناطق الدعم والمقاومة',
      titleEn: '1. Key Support & Resistance Zones',
      descAr: 'مراقبة المناطق الأفقية التي ارتد منها السعر أكثر من مرة بحجم تداول واضح.',
      descEn: 'Identify horizontal demand and supply shelves with repeated price reactions.',
    },
    {
      titleAr: '2. ظهور شمعة انعكاسية عند الدعم',
      titleEn: '2. Reversal Candle at Support',
      descAr: 'تشكّل شمعة مطرقة أو ابتلاعية خضراء عند منطقة الدعم يظهر دخول المشترين.',
      descEn: 'A bullish pin bar or engulfing candle at support reveals active demand.',
    },
    {
      titleAr: '3. اختراق المقاومة بإغلاق قوي',
      titleEn: '3. Resistance Breakout Close',
      descAr: 'إغلاق شمعة ممتلئة أعلى سقف المقاومة يفتح الطريق نحو موجة صعود جديدة.',
      descEn: 'A full-bodied candle close above resistance triggers breakout continuation.',
    },
    {
      titleAr: '4. تبادل الأدوار (S/R Flip)',
      titleEn: '4. Resistance Flipping Into Support',
      descAr: 'يعيد السعر اختبار المقاومة المخترقة كدعم جديد ثم يواصل الارتفاع.',
      descEn: 'Price retests the broken resistance ceiling as fresh support before rallying.',
    },
  ],
};

interface SimCandle {
  o: number;
  h: number;
  l: number;
  c: number;
}

function drawCandle(
  ctx: CanvasRenderingContext2D,
  x: number,
  w: number,
  candle: SimCandle,
  toY: (val: number) => number,
  alpha = 1,
) {
  const bull = candle.c >= candle.o;
  const color = bull ? '#10B981' : '#EF4444';
  const yHigh = toY(candle.h);
  const yLow = toY(candle.l);
  const yTop = toY(Math.max(candle.o, candle.c));
  const yBot = toY(Math.min(candle.o, candle.c));
  const bodyH = Math.max(3, yBot - yTop);

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(x, yHigh);
  ctx.lineTo(x, yLow);
  ctx.stroke();

  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(x - w / 2, yTop, w, bodyH, 2);
  ctx.fill();
  ctx.restore();
}

function drawTag(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  bg: string,
  fg: string,
  border: string,
) {
  ctx.save();
  ctx.font = '700 11px "Cairo", "Plus Jakarta Sans", sans-serif';
  const metrics = ctx.measureText(text);
  const padX = 8;
  const boxW = metrics.width + padX * 2;
  const boxH = 20;
  const clampedX = Math.max(6, Math.min(ctx.canvas.clientWidth - boxW - 6, x - boxW / 2));
  const clampedY = Math.max(6, Math.min(ctx.canvas.clientHeight - boxH - 6, y - boxH / 2));

  ctx.fillStyle = bg;
  ctx.strokeStyle = border;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(clampedX, clampedY, boxW, boxH, 6);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, clampedX + boxW / 2, clampedY + boxH / 2 + 0.5);
  ctx.restore();
}

function renderScene(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  lessonId: LessonAnimationType,
  progress: number, // 0 .. 1
  isAr: boolean,
) {
  ctx.clearRect(0, 0, w, h);

  // Obsidian-Navy Canvas Backdrop
  const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
  bgGrad.addColorStop(0, '#070E1B');
  bgGrad.addColorStop(1, '#040811');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, w, h);

  // Subtle chart coordinate grid
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
  ctx.lineWidth = 1;
  for (let i = 1; i <= 4; i++) {
    const gy = (h / 5) * i;
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(w, gy);
    ctx.stroke();
  }
  for (let i = 1; i <= 5; i++) {
    const gx = (w / 6) * i;
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, h);
    ctx.stroke();
  }

  const padX = Math.max(20, w * 0.055);
  const padY = Math.max(22, h * 0.12);
  const toYFactory = (minVal = 0, maxVal = 100, bottomPad = padY) => (v: number) =>
    padY + ((maxVal - v) / (maxVal - minVal)) * (h - padY - bottomPad);

  if (lessonId === 'swings-hl') {
    const candles: SimCandle[] = [
      { o: 49, h: 51, l: 39, c: 41 },
      { o: 41, h: 43, l: 31, c: 34 },
      { o: 34, h: 36, l: 25, c: 31 }, // Bottom 1 at 25
      { o: 31, h: 41, l: 30, c: 39 }, // Confirmation bounce
      { o: 39, h: 50, l: 38, c: 48 },
      { o: 48, h: 61, l: 47, c: 58 }, // Top 1 peak at 61
      { o: 58, h: 59, l: 51, c: 53 }, // Confirmation drop
      { o: 53, h: 54, l: 43, c: 46 },
      { o: 46, h: 48, l: 40, c: 45 }, // Higher Low (HL) at 40 (> 25)
      { o: 45, h: 56, l: 44, c: 54 },
      { o: 54, h: 68, l: 53, c: 66 }, // Breaks Top 1
      { o: 66, h: 80, l: 64, c: 77 }, // Higher High (HH) at 80
    ];
    const toY = toYFactory(18, 88);
    const stepX = (w - padX * 2) / candles.length;
    const cw = Math.max(7, Math.min(16, stepX * 0.56));
    const visibleCount = Math.max(1, Math.min(candles.length, Math.floor(progress * candles.length) + 1));

    // Swing path connecting Bottom -> Top -> HL -> HH
    const swingNodes = [
      { idx: 0, val: 51 },
      { idx: 2, val: 25 },
      { idx: 5, val: 61 },
      { idx: 8, val: 40 },
      { idx: 11, val: 80 },
    ];
    ctx.save();
    ctx.strokeStyle = 'rgba(242, 201, 93, 0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    let started = false;
    for (const node of swingNodes) {
      if (node.idx >= visibleCount) break;
      const nx = padX + node.idx * stepX + stepX / 2;
      const ny = toY(node.val);
      if (!started) {
        ctx.moveTo(nx, ny);
        started = true;
      } else {
        ctx.lineTo(nx, ny);
      }
    }
    ctx.stroke();
    ctx.restore();

    for (let i = 0; i < visibleCount; i++) {
      drawCandle(ctx, padX + i * stepX + stepX / 2, cw, candles[i], toY, i === visibleCount - 1 ? 0.9 : 1);
    }

    // Bottom 1 marker
    if (visibleCount >= 3) {
      const bx = padX + 2 * stepX + stepX / 2;
      const by = toY(25);
      ctx.save();
      ctx.strokeStyle = '#10B981';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(bx, by, 8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      drawTag(
        ctx,
        isAr ? 'قاع 1 (Bottom)' : 'Bottom 1 (Low)',
        bx,
        by + 18,
        'rgba(16, 185, 129, 0.22)',
        '#34D399',
        'rgba(16, 185, 129, 0.55)',
      );
    }

    // Top 1 marker
    if (visibleCount >= 6) {
      const tx = padX + 5 * stepX + stepX / 2;
      const ty = toY(61);
      ctx.save();
      ctx.strokeStyle = '#F2C95D';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(tx, ty, 8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      drawTag(
        ctx,
        isAr ? 'قمة 1 (Top)' : 'Top 1 (High)',
        tx,
        ty - 17,
        'rgba(212, 175, 55, 0.24)',
        '#F2C95D',
        'rgba(212, 175, 55, 0.55)',
      );
    }

    // Higher Low (HL) marker
    if (visibleCount >= 9) {
      const hlx = padX + 8 * stepX + stepX / 2;
      const hly = toY(40);
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
      ctx.beginPath();
      ctx.moveTo(padX + 2 * stepX, toY(25));
      ctx.lineTo(hlx, hly);
      ctx.stroke();
      ctx.restore();
      drawTag(
        ctx,
        isAr ? 'HL · قاع صاعد أعلى' : 'HL · Higher Low',
        hlx,
        hly + 18,
        'rgba(56, 189, 248, 0.2)',
        '#7DD3FC',
        'rgba(56, 189, 248, 0.5)',
      );
    }

    // Higher High (HH) marker
    if (visibleCount >= 12) {
      const hhx = padX + 11 * stepX + stepX / 2;
      const hhy = toY(80);
      drawTag(
        ctx,
        isAr ? 'HH · قمة أعلى ✓' : 'HH · Higher High ✓',
        hhx - 16,
        hhy - 14,
        'rgba(16, 185, 129, 0.24)',
        '#34D399',
        'rgba(16, 185, 129, 0.55)',
      );
    }
    return;
  }

  if (lessonId === 'market-structure') {
    const candles: SimCandle[] = [
      { o: 24, h: 31, l: 21, c: 29 },
      { o: 29, h: 41, l: 27, c: 39 },
      { o: 39, h: 52, l: 37, c: 49 }, // HH1 = 52
      { o: 49, h: 50, l: 39, c: 41 },
      { o: 41, h: 43, l: 34, c: 37 }, // HL1 = 34
      { o: 37, h: 48, l: 36, c: 47 },
      { o: 47, h: 63, l: 46, c: 60 }, // BOS close above 52!
      { o: 60, h: 78, l: 58, c: 74 }, // HH2 = 78
      { o: 74, h: 75, l: 61, c: 63 },
      { o: 63, h: 66, l: 55, c: 58 }, // HL2 = 55
      { o: 58, h: 69, l: 56, c: 67 },
      { o: 67, h: 70, l: 59, c: 61 },
      { o: 61, h: 62, l: 45, c: 47 }, // CHoCH close below 55!
      { o: 47, h: 49, l: 32, c: 35 },
    ];
    const toY = toYFactory(15, 88);
    const stepX = (w - padX * 2) / candles.length;
    const cw = Math.max(7, Math.min(16, stepX * 0.56));
    const visibleCount = Math.max(1, Math.min(candles.length, Math.floor(progress * candles.length) + 1));

    // Structure polyline
    const pts = [
      { idx: 0, val: 21 },
      { idx: 2, val: 52 },
      { idx: 4, val: 34 },
      { idx: 7, val: 78 },
      { idx: 9, val: 55 },
      { idx: 10, val: 69 },
      { idx: 13, val: 32 },
    ];
    ctx.save();
    ctx.strokeStyle = 'rgba(234, 185, 73, 0.45)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    let started = false;
    for (const p of pts) {
      if (p.idx >= visibleCount) break;
      const px = padX + p.idx * stepX + stepX / 2;
      const py = toY(p.val);
      if (!started) {
        ctx.moveTo(px, py);
        started = true;
      } else {
        ctx.lineTo(px, py);
      }
    }
    ctx.stroke();
    ctx.restore();

    for (let i = 0; i < visibleCount; i++) {
      const cx = padX + i * stepX + stepX / 2;
      const isLast = i === visibleCount - 1;
      const partialAlpha = isLast ? 0.85 : 1;
      drawCandle(ctx, cx, cw, candles[i], toY, partialAlpha);
    }

    if (visibleCount >= 3) {
      const yHH1 = toY(52);
      const x1 = padX + 2 * stepX + stepX / 2;
      const xEnd = padX + Math.min(visibleCount - 1, 7) * stepX + stepX / 2;
      ctx.save();
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = '#10B981';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x1, yHH1);
      ctx.lineTo(Math.max(x1 + 30, xEnd), yHH1);
      ctx.stroke();
      ctx.restore();
      drawTag(
        ctx,
        visibleCount >= 7 ? (isAr ? 'BOS · إغلاق مؤكد ✓' : 'BOS · Confirmed ✓') : 'HH 1',
        (x1 + Math.max(x1 + 40, xEnd)) / 2,
        yHH1 - 14,
        'rgba(16, 185, 129, 0.2)',
        '#34D399',
        'rgba(16, 185, 129, 0.5)',
      );
    }

    if (visibleCount >= 10) {
      const yHL2 = toY(55);
      const xStart = padX + 9 * stepX + stepX / 2;
      const xEnd = padX + (visibleCount - 1) * stepX + stepX / 2;
      ctx.save();
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = '#EF4444';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(xStart, yHL2);
      ctx.lineTo(Math.max(xStart + 35, xEnd), yHL2);
      ctx.stroke();
      ctx.restore();
      drawTag(
        ctx,
        visibleCount >= 13 ? (isAr ? 'CHoCH · تغير الاتجاه' : 'CHoCH · Shift') : 'HL',
        (xStart + Math.max(xStart + 40, xEnd)) / 2,
        yHL2 + 16,
        'rgba(239, 68, 68, 0.22)',
        '#FCA5A5',
        'rgba(239, 68, 68, 0.55)',
      );
    }
    return;
  }

  if (lessonId === 'liquidity-ob') {
    const candles: SimCandle[] = [
      { o: 58, h: 61, l: 42, c: 45 },
      { o: 45, h: 52, l: 41, c: 50 }, // Equal Low 1 (~41)
      { o: 50, h: 54, l: 44, c: 47 },
      { o: 47, h: 49, l: 41.2, c: 46 }, // Equal Low 2 (~41.2)
      { o: 46, h: 48, l: 38, c: 40 }, // Order Block (OB) last bearish before sweep/displacement
      { o: 40, h: 45, l: 27, c: 44 }, // Liquidity Sweep wick down to 27 then close 44!
      { o: 44, h: 57, l: 43, c: 55 }, // Impulse 1 (FVG bottom = 45)
      { o: 55, h: 72, l: 54, c: 70 }, // Impulse 2
      { o: 70, h: 80, l: 64, c: 76 }, // Impulse 3 (FVG top = 64 -> gap 45..64)
      { o: 76, h: 77, l: 62, c: 65 },
      { o: 65, h: 66, l: 49, c: 53 }, // Retest into FVG & OB
      { o: 53, h: 68, l: 51, c: 66 },
      { o: 66, h: 86, l: 64, c: 84 }, // Rally toward upside target
    ];
    const toY = toYFactory(20, 92);
    const stepX = (w - padX * 2) / candles.length;
    const cw = Math.max(7, Math.min(16, stepX * 0.56));
    const visibleCount = Math.max(1, Math.min(candles.length, Math.floor(progress * candles.length) + 1));

    // Equal lows pool line
    if (visibleCount >= 2) {
      const yPool = toY(41);
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(padX + stepX * 1, yPool);
      ctx.lineTo(padX + Math.min(visibleCount, 8) * stepX, yPool);
      ctx.stroke();
      ctx.restore();
      drawTag(
        ctx,
        isAr ? '$$$ سيولة القيعان' : '$$$ Equal Lows Pool',
        padX + stepX * 2.5,
        yPool + 15,
        'rgba(56, 189, 248, 0.16)',
        '#7DD3FC',
        'rgba(56, 189, 248, 0.45)',
      );
    }

    // Order Block zone
    if (visibleCount >= 5) {
      const yTop = toY(48);
      const yBot = toY(38);
      ctx.save();
      ctx.fillStyle = 'rgba(212, 175, 55, 0.14)';
      ctx.strokeStyle = 'rgba(212, 175, 55, 0.4)';
      ctx.fillRect(padX + 4 * stepX, yTop, w - padX - (padX + 4 * stepX), yBot - yTop);
      ctx.strokeRect(padX + 4 * stepX, yTop, w - padX - (padX + 4 * stepX), yBot - yTop);
      ctx.restore();
    }

    // FVG shaded imbalance
    if (visibleCount >= 9) {
      const yFvgTop = toY(64);
      const yFvgBot = toY(45);
      ctx.save();
      ctx.fillStyle = 'rgba(16, 185, 129, 0.14)';
      ctx.strokeStyle = 'rgba(16, 185, 129, 0.35)';
      ctx.fillRect(padX + 6 * stepX, yFvgTop, w - padX - (padX + 6 * stepX), yFvgBot - yFvgTop);
      ctx.strokeRect(padX + 6 * stepX, yFvgTop, w - padX - (padX + 6 * stepX), yFvgBot - yFvgTop);
      ctx.restore();
      drawTag(
        ctx,
        isAr ? 'FVG · فجوة سعرية' : 'FVG · Imbalance',
        padX + 9.8 * stepX,
        (yFvgTop + yFvgBot) / 2,
        'rgba(16, 185, 129, 0.22)',
        '#34D399',
        'rgba(16, 185, 129, 0.5)',
      );
    }

    for (let i = 0; i < visibleCount; i++) {
      const cx = padX + i * stepX + stepX / 2;
      drawCandle(ctx, cx, cw, candles[i], toY, i === visibleCount - 1 ? 0.9 : 1);
    }

    if (visibleCount >= 6) {
      const sweepX = padX + 5 * stepX + stepX / 2;
      const sweepY = toY(27);
      ctx.save();
      ctx.strokeStyle = '#F2C95D';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(sweepX, sweepY, 10, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      drawTag(
        ctx,
        isAr ? '⚡ سحب السيولة' : '⚡ Liquidity Sweep',
        sweepX + 48,
        sweepY - 2,
        'rgba(212, 175, 55, 0.22)',
        '#F2C95D',
        'rgba(212, 175, 55, 0.55)',
      );
    }
    return;
  }

  if (lessonId === 'indicators') {
    const candles: SimCandle[] = [
      { o: 35, h: 39, l: 32, c: 34 },
      { o: 34, h: 38, l: 31, c: 37 },
      { o: 37, h: 42, l: 35, c: 40 },
      { o: 40, h: 43, l: 37, c: 39 },
      { o: 39, h: 46, l: 38, c: 45 },
      { o: 45, h: 52, l: 43, c: 51 }, // Confluence candle
      { o: 51, h: 60, l: 49, c: 58 },
      { o: 58, h: 66, l: 55, c: 63 },
      { o: 63, h: 72, l: 61, c: 70 },
      { o: 70, h: 79, l: 67, c: 77 },
      { o: 77, h: 85, l: 74, c: 82 },
    ];
    const splitY = h * 0.65;
    const toTopY = (v: number) => 18 + ((90 - v) / 68) * (splitY - 28);
    const toRsiY = (v: number) => splitY + 14 + ((85 - v) / 65) * (h - splitY - 24);
    const stepX = (w - padX * 2) / candles.length;
    const cw = Math.max(7, Math.min(16, stepX * 0.54));
    const visibleCount = Math.max(1, Math.min(candles.length, Math.floor(progress * candles.length) + 1));

    // Divider line
    ctx.strokeStyle = 'rgba(212, 175, 55, 0.22)';
    ctx.beginPath();
    ctx.moveTo(0, splitY);
    ctx.lineTo(w, splitY);
    ctx.stroke();

    // EMA curves
    const drawCurve = (vals: number[], color: string, yMap: (v: number) => number) => {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      for (let i = 0; i < visibleCount; i++) {
        const x = padX + i * stepX + stepX / 2;
        const y = yMap(vals[i]);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.restore();
    };

    const ema20 = [34, 35, 37, 39, 42, 47, 53, 59, 65, 71, 77];
    const ema50 = [32, 33, 34, 35, 37, 40, 44, 49, 54, 59, 64];
    const ema200 = [28, 29, 30, 31, 32, 34, 36, 39, 42, 45, 48];
    const rsiVals = [43, 46, 49, 48, 53, 58, 62, 65, 68, 70, 72];

    drawCurve(ema200, '#64748B', toTopY);
    drawCurve(ema50, '#38BDF8', toTopY);
    drawCurve(ema20, '#F2C95D', toTopY);

    for (let i = 0; i < visibleCount; i++) {
      drawCandle(ctx, padX + i * stepX + stepX / 2, cw, candles[i], toTopY, 1);
    }

    // RSI 50 midline + MACD histogram bars in bottom pane
    const y50 = toRsiY(50);
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = 'rgba(148,163,184,0.3)';
    ctx.beginPath();
    ctx.moveTo(padX, y50);
    ctx.lineTo(w - padX, y50);
    ctx.stroke();
    ctx.restore();

    for (let i = 0; i < visibleCount; i++) {
      const cx = padX + i * stepX + stepX / 2;
      const hist = i - 3;
      const barH = Math.min(20, Math.abs(hist) * 3.2);
      ctx.fillStyle = hist >= 0 ? 'rgba(16, 185, 129, 0.35)' : 'rgba(239, 68, 68, 0.3)';
      ctx.fillRect(cx - cw * 0.35, hist >= 0 ? h - 10 - barH : h - 10, cw * 0.7, barH);
    }
    drawCurve(rsiVals, '#A855F7', toRsiY);

    if (visibleCount >= 6) {
      const cx = padX + 5 * stepX + stepX / 2;
      ctx.save();
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = '#F2C95D';
      ctx.beginPath();
      ctx.moveTo(cx, 12);
      ctx.lineTo(cx, h - 10);
      ctx.stroke();
      ctx.restore();
      drawTag(
        ctx,
        isAr ? 'تأكيد EMA + RSI + MACD' : 'Triple Confluence',
        cx + 35,
        24,
        'rgba(212, 175, 55, 0.22)',
        '#F2C95D',
        'rgba(212, 175, 55, 0.55)',
      );
    }
    return;
  }

  if (lessonId === 'risk-management') {
    const candles: SimCandle[] = [
      { o: 36, h: 39, l: 33, c: 38 },
      { o: 38, h: 40, l: 34, c: 35 },
      { o: 35, h: 39, l: 34, c: 38 }, // Entry zone ~38
      { o: 38, h: 46, l: 37, c: 45 },
      { o: 45, h: 55, l: 44, c: 53 }, // Hits TP1 (52)
      { o: 53, h: 56, l: 48, c: 51 },
      { o: 51, h: 66, l: 50, c: 64 }, // Hits TP2 (66)
      { o: 64, h: 72, l: 61, c: 69 },
      { o: 69, h: 83, l: 67, c: 81 }, // Hits TP3 (80)
    ];
    const toY = toYFactory(18, 90);
    const stepX = (w - padX * 2) / candles.length;
    const cw = Math.max(8, Math.min(18, stepX * 0.52));
    const visibleCount = Math.max(1, Math.min(candles.length, Math.floor(progress * candles.length) + 1));

    const xZoneStart = padX + 2 * stepX;
    const zoneW = w - padX - xZoneStart;
    const yEntry = toY(38);
    const ySl = toY(27);
    const yTp1 = toY(52);
    const yTp2 = toY(66);
    const yTp3 = toY(80);

    // SL Box (step 2+)
    if (visibleCount >= 2) {
      ctx.fillStyle = 'rgba(239, 68, 68, 0.16)';
      ctx.fillRect(xZoneStart, yEntry, zoneW, ySl - yEntry);
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.55)';
      ctx.strokeRect(xZoneStart, yEntry, zoneW, ySl - yEntry);
      drawTag(
        ctx,
        isAr ? 'SL · وقف الخسارة (-1.5%)' : 'Stop Loss (-1.5%)',
        xZoneStart + zoneW * 0.55,
        ySl - 10,
        'rgba(239, 68, 68, 0.25)',
        '#FCA5A5',
        'rgba(239, 68, 68, 0.55)',
      );
    }

    // Reward Box (step 3+)
    if (visibleCount >= 3) {
      ctx.fillStyle = 'rgba(16, 185, 129, 0.14)';
      ctx.fillRect(xZoneStart, yTp3, zoneW, yEntry - yTp3);
      ctx.strokeStyle = 'rgba(16, 185, 129, 0.45)';
      ctx.strokeRect(xZoneStart, yTp3, zoneW, yEntry - yTp3);

      for (const [label, yLine, hitIdx] of [
        ['TP1', yTp1, 5],
        ['TP2', yTp2, 7],
        ['TP3 · 1:3 R:R', yTp3, 9],
      ] as const) {
        ctx.save();
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = visibleCount >= hitIdx ? '#34D399' : 'rgba(16, 185, 129, 0.45)';
        ctx.beginPath();
        ctx.moveTo(xZoneStart, yLine);
        ctx.lineTo(xZoneStart + zoneW, yLine);
        ctx.stroke();
        ctx.restore();

        drawTag(
          ctx,
          visibleCount >= hitIdx ? `${label} ✓` : label,
          xZoneStart + zoneW - 55,
          yLine - 9,
          'rgba(16, 185, 129, 0.22)',
          '#34D399',
          'rgba(16, 185, 129, 0.5)',
        );
      }
    }

    for (let i = 0; i < visibleCount; i++) {
      drawCandle(ctx, padX + i * stepX + stepX / 2, cw, candles[i], toY, 1);
    }
    return;
  }

  // candlestick-sr
  const candles: SimCandle[] = [
    { o: 50, h: 52, l: 38, c: 41 },
    { o: 41, h: 43, l: 33, c: 39 }, // Hammer wick at support ~35
    { o: 39, h: 49, l: 38, c: 48 }, // Engulfing confirmation
    { o: 48, h: 59, l: 47, c: 57 },
    { o: 57, h: 61, l: 51, c: 53 }, // Resistance rejection ~60
    { o: 53, h: 68, l: 52, c: 66 }, // Breakout above 60
    { o: 66, h: 67, l: 59, c: 61 }, // Retest flipped S/R at 60
    { o: 61, h: 79, l: 60, c: 77 },
    { o: 77, h: 85, l: 74, c: 83 },
  ];
  const toY = toYFactory(24, 90);
  const stepX = (w - padX * 2) / candles.length;
  const cw = Math.max(8, Math.min(18, stepX * 0.54));
  const visibleCount = Math.max(1, Math.min(candles.length, Math.floor(progress * candles.length) + 1));

  // Support shelf
  const ySup = toY(36);
  ctx.fillStyle = 'rgba(16, 185, 129, 0.14)';
  ctx.fillRect(padX, ySup - 6, w - padX * 2, 14);
  // Resistance shelf
  const yRes = toY(60);
  ctx.fillStyle = 'rgba(212, 175, 55, 0.16)';
  ctx.fillRect(padX, yRes - 6, w - padX * 2, 12);

  for (let i = 0; i < visibleCount; i++) {
    drawCandle(ctx, padX + i * stepX + stepX / 2, cw, candles[i], toY, 1);
  }

  if (visibleCount >= 2) {
    drawTag(
      ctx,
      isAr ? 'دعم + شمعة مطرقة' : 'Support + Pin Bar',
      padX + stepX * 2,
      toY(33) + 16,
      'rgba(16, 185, 129, 0.22)',
      '#34D399',
      'rgba(16, 185, 129, 0.5)',
    );
  }
  if (visibleCount >= 7) {
    drawTag(
      ctx,
      isAr ? 'تبادل أدوار (S/R Flip)' : 'S/R Flip Retest',
      padX + stepX * 6.5,
      yRes - 15,
      'rgba(212, 175, 55, 0.24)',
      '#F2C95D',
      'rgba(212, 175, 55, 0.55)',
    );
  }
}

export function LessonDemoPlayer({
  lessonId,
  language,
  ctaPath,
  ctaLabelAr,
  ctaLabelEn,
  onNavigate,
}: LessonDemoPlayerProps) {
  const isAr = language === 'ar';
  const DirArrow = isAr ? ArrowLeft : ArrowRight;
  const steps = useMemo(
    () => STEP_CAPTIONS[lessonId] ?? STEP_CAPTIONS['swings-hl'],
    [lessonId],
  );

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [playing, setPlaying] = useState(true);
  const [progress, setProgress] = useState(0); // 0..1 over 14s loop
  const DURATION_MS = 14000;

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      setPlaying(false);
      setProgress(0.99);
    }
  }, []);

  useEffect(() => {
    if (!playing) return;
    let rafId = 0;
    let lastTs: number | null = null;

    const tick = (now: number) => {
      const dt = lastTs === null ? 0 : Math.max(0, Math.min(250, now - lastTs));
      lastTs = now;
      setProgress((prev) => {
        const base = Number.isFinite(prev) && prev >= 0 && prev < 1 ? prev : 0;
        const next = base + dt / DURATION_MS;
        return next >= 1 ? 0 : Math.max(0, next);
      });
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [playing]);

  const safeProgress = Number.isFinite(progress)
    ? Math.max(0, Math.min(0.9999, progress))
    : 0;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = canvas.clientWidth || 560;
    const height = canvas.clientHeight || 240;
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    renderScene(ctx, width, height, lessonId, safeProgress, isAr);
  }, [lessonId, safeProgress, isAr]);

  const activeStepIdx = Math.max(
    0,
    Math.min(steps.length - 1, Math.floor(safeProgress * steps.length)),
  );
  const currentCaption = steps[activeStepIdx] ?? steps[0];
  const elapsedSec = Math.floor(safeProgress * (DURATION_MS / 1000));
  const totalSec = DURATION_MS / 1000;
  const fmtSec = (s: number) => `00:${String(Math.min(59, Math.max(0, s))).padStart(2, '0')}`;

  return (
    <div className="rounded-xl border border-[#D4AF37]/30 bg-[#050A14] overflow-hidden shadow-[0_8px_28px_rgba(0,0,0,0.65)]">
      {/* Interactive HTML5 Canvas Stage */}
      <div className="relative w-full aspect-[16/9] sm:aspect-[18/9] bg-[#050A14]">
        <canvas ref={canvasRef} className="w-full h-full block" />

        {/* Subtle Video Overlay Timestamp */}
        <div
          dir="ltr"
          className="absolute top-2.5 end-2.5 px-2.5 py-1 rounded-md bg-black/65 border border-white/10 text-[11px] font-mono-num text-slate-200 pointer-events-none"
        >
          {fmtSec(elapsedSec)} / {fmtSec(totalSec)}
        </div>
      </div>

      {/* Step Progress Bar & Interactive Timeline */}
      <div className="px-3.5 pt-2.5 pb-3 space-y-3 border-t border-white/10 bg-[#080F1E]">
        <div className="grid grid-cols-4 gap-1.5">
          {steps.map((s, idx) => {
            const stepStart = idx / steps.length;
            const stepEnd = (idx + 1) / steps.length;
            const fillPct =
              safeProgress >= stepEnd
                ? 100
                : safeProgress <= stepStart
                  ? 0
                  : ((safeProgress - stepStart) / (stepEnd - stepStart)) * 100;
            const isActive = idx === activeStepIdx;

            return (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  setProgress(stepStart + 0.04);
                }}
                className="text-start space-y-1 cursor-pointer group"
                title={isAr ? s.titleAr : s.titleEn}
              >
                <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-[width] duration-75 ${
                      isActive ? 'bg-[#F2C95D]' : 'bg-[#D4AF37]/70'
                    }`}
                    style={{ width: `${fillPct}%` }}
                  />
                </div>
                <span
                  className={`block text-[10px] font-semibold truncate ${
                    isActive ? 'text-[#F2C95D]' : 'text-slate-400 group-hover:text-slate-200'
                  }`}
                >
                  {isAr ? `خطوة ${idx + 1}` : `Step ${idx + 1}`}
                </span>
              </button>
            );
          })}
        </div>

        {/* Active Step Narrative Explanation */}
        <div className="rounded-lg bg-[#050A14] border border-white/8 px-3 py-2.5 space-y-1">
          <div className="text-xs font-bold text-[#F2C95D]">
            {isAr ? currentCaption.titleAr : currentCaption.titleEn}
          </div>
          <p className="text-[11px] sm:text-xs text-slate-300 leading-relaxed">
            {isAr ? currentCaption.descAr : currentCaption.descEn}
          </p>
        </div>

        {/* Playback & Practice Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPlaying((p) => !p)}
              className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#D4AF37] hover:bg-[#E5C158] text-[#070A0F] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>
                {playing
                  ? isAr
                    ? 'إيقاف مؤقت'
                    : 'Pause'
                  : isAr
                    ? 'تشغيل'
                    : 'Play'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setProgress(0);
                setPlaying(true);
              }}
              className="min-h-[36px] px-3 py-1.5 rounded-lg border border-white/15 bg-[#0B1323] hover:border-[#D4AF37]/45 text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{isAr ? 'إعادة' : 'Replay'}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => onNavigate(ctaPath)}
            className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[#D4AF37]/50 text-[#F2C95D] hover:bg-[#D4AF37]/10 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ScanLine className="w-3.5 h-3.5" />
            <span>{isAr ? ctaLabelAr : ctaLabelEn}</span>
            <DirArrow className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
