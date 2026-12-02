export type NewsImpact = 'POSITIVE' | 'NEGATIVE' | 'NEUTRAL';
export type NewsScope = 'MARKET_WIDE' | 'MACRO_REGULATORY' | 'SECTOR_COIN';
export type NewsImportance = 'HIGH' | 'MEDIUM' | 'NORMAL';

export interface ClassifiedMarketNews {
  id: string;
  title: string;
  summary: string;
  url: string;
  source: string;
  publishedOn: number; // unix seconds
  affectedAssets: string[];
  scope: NewsScope;
  importance: NewsImportance;
  impact: NewsImpact;
  impactReasonAr: string;
  impactReasonEn: string;
  marketEffectSummaryAr: string;
  marketEffectSummaryEn: string;
  isFallback?: boolean;
}

const ASSET_PATTERNS: Array<{ code: string; regex: RegExp }> = [
  { code: 'BTC', regex: /\b(btc|bitcoin|satoshi|spot bitcoin|halving)\b/i },
  { code: 'ETH', regex: /\b(eth|ethereum|ether|pectra|vitalik|erc-20)\b/i },
  { code: 'SOL', regex: /\b(sol|solana|pump\.fun|jito)\b/i },
  { code: 'BNB', regex: /\b(bnb|binance|bnb chain)\b/i },
  { code: 'XRP', regex: /\b(xrp|ripple|rlusd)\b/i },
  { code: 'ADA', regex: /\b(ada|cardano)\b/i },
  { code: 'DOGE', regex: /\b(doge|dogecoin)\b/i },
  { code: 'LINK', regex: /\b(link|chainlink)\b/i },
  { code: 'AVAX', regex: /\b(avax|avalanche)\b/i },
  { code: 'TON', regex: /\b(ton|toncoin)\b/i },
  { code: 'SUI', regex: /\b(sui)\b/i },
  { code: 'USDT', regex: /\b(usdt|usdc|tether|stablecoin|stablecoins)\b/i },
  {
    code: 'MACRO',
    regex: /\b(fed|fomc|cpi|pce|inflation|interest rate|rate cut|rate hike|powell|treasury|yield|dxy|dollar|nasdaq|s&p|sp500|gold|oil|gdp|payroll|jobs|recession|tariff|central bank)\b/i,
  },
  {
    code: 'REGULATION',
    regex: /\b(sec|cftc|mica|congress|senate|regulation|regulatory|bill|lawsuit|etf|license|cbdc|tax|sanction|doj|treasury)\b/i,
  },
  {
    code: 'ALTCOINS',
    regex: /\b(altcoin|altcoins|defi|layer 2|l2|memecoin|ai token|web3|nft|dex|tvl|altseason)\b/i,
  },
];

const MARKET_WIDE_TRIGGER =
  /\b(crypto market|digital assets|market cap|total market|bitcoin|btc|fed|fomc|cpi|inflation|interest rate|powell|etf|sec|cftc|mica|regulation|stablecoin|usdt|usdc|liquidation|open interest|binance|coinbase|exchange|macro|dxy|recession|tariff|geopolitical|war|rally|sell-off|selloff|crash)\b/i;

const HIGH_IMPORTANCE_TRIGGER =
  /\b(breaking|urgent|fed|fomc|cpi|rate cut|rate hike|powell|spot bitcoin etf|etf approval|blackrock|sec|lawsuit|hack|hacked|exploit|drained|crash|plunge|surge|all-time high|ath|halving|tariff|ban|liquidation|billion|trillion)\b/i;

const POSITIVE_RULES: Array<{ regex: RegExp; reasonAr: string; reasonEn: string }> = [
  {
    regex: /\b(etf|inflow|inflows|institutional|blackrock|fidelity|treasury reserve|accumulation|accumulate|sovereign)\b/i,
    reasonAr: 'تدفقات مؤسسية أو طلب استثماري يعزز سيولة السوق العام ويدعم العملات القيادية والبديلة.',
    reasonEn: 'Institutional inflows or treasury demand reinforce broad market liquidity and buying appetite.',
  },
  {
    regex: /\b(approv|cleared|greenlight|license|regulated|legal victory|win|dismiss|crypto bill|clarity)\b/i,
    reasonAr: 'تطور تنظيمي داعم يقلل حالة عدم اليقين ويشجع دخول سيولة جديدة للسوق والعملات.',
    reasonEn: 'Constructive regulatory clarity lowers uncertainty and attracts broader capital across coins.',
  },
  {
    regex: /\b(rate cut|dovish|cooling inflation|stimulus|liquidity boost|qe|easing)\b/i,
    reasonAr: 'تيسير السيولة النقدية أو تباطؤ التضخم يدعم شهية المخاطرة ويرفع تدفقات رأس المال نحو العملات الرقمية.',
    reasonEn: 'Easing monetary expectations and softer inflation support risk assets and crypto valuations.',
  },
  {
    regex: /\b(surge|rally|breakout|all-time high|ath|soar|jump|gain|bullish|upgrade|mainnet|partnership|launch|adoption|milestone)\b/i,
    reasonAr: 'زخم صاعد وتطورات تقنية أو تبنٍ متسارع يعزز الثقة الشرائية في السوق والعملات المرتبطة.',
    reasonEn: 'Strong momentum, protocol upgrades, or adoption milestones bolster buyer conviction.',
  },
];

const NEGATIVE_RULES: Array<{ regex: RegExp; reasonAr: string; reasonEn: string }> = [
  {
    regex: /\b(hack|hacked|exploit|breach|stolen|drained|scam|rug pull|compromise)\b/i,
    reasonAr: 'حوادث اختراق أو ثغرات أمنية ترفع الحذر وتدفع المتداولين لتقليل الانكشاف على العملات والسوق.',
    reasonEn: 'Security incidents elevate systemic caution and often trigger defensive de-risking.',
  },
  {
    regex: /\b(sec lawsuit|sue|lawsuit|ban|crackdown|sanction|fine|investigation|subpoena|enforcement)\b/i,
    reasonAr: 'ضغوط أو إجراءات تنظيمية مشددة قد تسبب تقلبات حادة وتراجعاً مؤقتاً في السيولة.',
    reasonEn: 'Regulatory enforcement or legal actions can dampen sentiment and spike market volatility.',
  },
  {
    regex: /\b(rate hike|hawkish|inflation spike|hot cpi|recession|tariff|geopolitical|war|tension|yield surge)\b/i,
    reasonAr: 'تشديد السياسة النقدية أو التوترات الجيوسياسية وارتفاع التضخم تضغط عادة على السيولة في السوق العام.',
    reasonEn: 'Tighter macro liquidity, hot inflation, or geopolitical shocks often pressure crypto markets.',
  },
  {
    regex: /\b(crash|plunge|sell-off|selloff|liquidation|outflow|outflows|drop|slump|bearish|bankrupt|insolvency|delay|outage|halt)\b/i,
    reasonAr: 'تسارع عمليات البيع أو التصفية وخروج السيولة قد يضغط على الأسعار عبر السوق والعملات.',
    reasonEn: 'Heavy outflows, liquidations, or operational halts create near-term downside pressure.',
  },
];

export function extractAffectedAssets(text: string, categories = ''): string[] {
  const combined = `${text} ${categories}`;
  const found = ASSET_PATTERNS.filter((p) => p.regex.test(combined)).map((p) => p.code);
  const isMarketWide =
    MARKET_WIDE_TRIGGER.test(combined) ||
    found.includes('MACRO') ||
    found.includes('REGULATION') ||
    found.length === 0;

  const merged = isMarketWide ? ['MARKET', ...found] : found;
  if (
    isMarketWide &&
    !merged.includes('ALTCOINS') &&
    (merged.includes('BTC') || merged.includes('MACRO') || merged.includes('REGULATION'))
  ) {
    merged.push('ALTCOINS');
  }
  return Array.from(new Set(merged)).slice(0, 5);
}

function resolveScope(text: string, affectedAssets: string[]): NewsScope {
  if (affectedAssets.includes('MACRO') || affectedAssets.includes('REGULATION')) {
    return 'MACRO_REGULATORY';
  }
  if (affectedAssets.includes('MARKET') || MARKET_WIDE_TRIGGER.test(text)) {
    return 'MARKET_WIDE';
  }
  return 'SECTOR_COIN';
}

function resolveImportance(
  text: string,
  scope: NewsScope,
  impact: NewsImpact,
  posScore: number,
  negScore: number,
): NewsImportance {
  if (HIGH_IMPORTANCE_TRIGGER.test(text)) {
    return 'HIGH';
  }
  if (scope !== 'SECTOR_COIN' && (posScore >= 2 || negScore >= 2)) {
    return 'HIGH';
  }
  if (impact !== 'NEUTRAL' || scope !== 'SECTOR_COIN') {
    return 'MEDIUM';
  }
  return 'NORMAL';
}

function buildMarketEffectSummary(
  impact: NewsImpact,
  scope: NewsScope,
  affectedAssets: string[],
): { ar: string; en: string } {
  const coinCodes = affectedAssets.filter(
    (a) => !['MARKET', 'MACRO', 'REGULATION', 'ALTCOINS'].includes(a),
  );
  const coinsLabelAr =
    coinCodes.length > 0 ? coinCodes.join(' و ') : 'بيتكوين والعملات البديلة';
  const coinsLabelEn =
    coinCodes.length > 0 ? coinCodes.join(', ') : 'BTC & major Altcoins';

  if (scope === 'MACRO_REGULATORY') {
    if (impact === 'POSITIVE') {
      return {
        ar: `تأثير كلي إيجابي يمتد إلى السوق العام والسيولة، ويدعم شهية الشراء في ${coinsLabelAr}.`,
        en: `Positive macro/policy catalyst supporting overall market liquidity and upside appetite in ${coinsLabelEn}.`,
      };
    }
    if (impact === 'NEGATIVE') {
      return {
        ar: `ضغط كلي/تنظيمي يرفع التقلبات في السوق العام وقد يضغط على ${coinsLabelAr} مؤقتاً.`,
        en: `Macro/regulatory headwind elevating broad volatility and weighing on ${coinsLabelEn}.`,
      };
    }
    return {
      ar: `خبر ماكرو/تنظيمي يوجّه حركة السوق العام ويجعل المتداولين يراقبون تفاعل ${coinsLabelAr}.`,
      en: `Macro/policy watch shaping broad risk sentiment across ${coinsLabelEn}.`,
    };
  }

  if (scope === 'MARKET_WIDE') {
    if (impact === 'POSITIVE') {
      return {
        ar: `زخم سيولة إيجابي يشمل السوق العام وينعكس عادة على ${coinsLabelAr} وحجم التداول الفوري.`,
        en: `Broad positive liquidity flow lifting overall market sentiment across ${coinsLabelEn}.`,
      };
    }
    if (impact === 'NEGATIVE') {
      return {
        ar: `تقلبات وضغوط بيعية على مستوى السوق العام تستدعي حماية وقف الخسارة في ${coinsLabelAr}.`,
        en: `Market-wide selling or leverage pressure warranting tight risk control across ${coinsLabelEn}.`,
      };
    }
    return {
      ar: `متابعة عامة لتوازن العرض والطلب في السوق وتأثيرها التدريجي على ${coinsLabelAr}.`,
      en: `General market balance update with gradual spillover across ${coinsLabelEn}.`,
    };
  }

  if (impact === 'POSITIVE') {
    return {
      ar: `محفز خاص يدعم عملات ${coinsLabelAr} وقد ينعكس إيجابياً على شهية القطاع.`,
      en: `Asset/sector catalyst supporting ${coinsLabelEn} and related ecosystem pairs.`,
    };
  }
  if (impact === 'NEGATIVE') {
    return {
      ar: `عامل ضغط أو مخاطر مركزة على ${coinsLabelAr} مع احتمال تقلب قصير المدى في القطاع.`,
      en: `Focused risk factor on ${coinsLabelEn} with potential short-term sector volatility.`,
    };
  }
  return {
    ar: `تحديث معلوماتي حول ${coinsLabelAr} دون إشارة انعكاس حاسمة للاتجاه.`,
    en: `Informational update on ${coinsLabelEn} without an immediate directional shift.`,
  };
}

export function classifyNewsImpact(
  title: string,
  body: string,
  categories = '',
): {
  impact: NewsImpact;
  scope: NewsScope;
  importance: NewsImportance;
  impactReasonAr: string;
  impactReasonEn: string;
  marketEffectSummaryAr: string;
  marketEffectSummaryEn: string;
  affectedAssets: string[];
} {
  const text = `${title} ${body}`;
  const affectedAssets = extractAffectedAssets(text, categories);
  const scope = resolveScope(text, affectedAssets);

  let posScore = 0;
  let negScore = 0;
  let posReason: { reasonAr: string; reasonEn: string } | null = null;
  let negReason: { reasonAr: string; reasonEn: string } | null = null;

  for (const rule of POSITIVE_RULES) {
    if (rule.regex.test(text)) {
      posScore += 1;
      if (!posReason) posReason = rule;
    }
  }

  for (const rule of NEGATIVE_RULES) {
    if (rule.regex.test(text)) {
      negScore += 1;
      if (!negReason) negReason = rule;
    }
  }

  let impact: NewsImpact = 'NEUTRAL';
  let impactReasonAr =
    'خبر متابعة وتحليل عام لحركة السوق دون محفز حاسم لتغيير الاتجاه فوراً.';
  let impactReasonEn =
    'Informational market update without an immediate directional catalyst.';

  if (posScore > negScore && posReason) {
    impact = 'POSITIVE';
    impactReasonAr = posReason.reasonAr;
    impactReasonEn = posReason.reasonEn;
  } else if (negScore > posScore && negReason) {
    impact = 'NEGATIVE';
    impactReasonAr = negReason.reasonAr;
    impactReasonEn = negReason.reasonEn;
  }

  const importance = resolveImportance(text, scope, impact, posScore, negScore);
  const effect = buildMarketEffectSummary(impact, scope, affectedAssets);

  return {
    impact,
    scope,
    importance,
    impactReasonAr,
    impactReasonEn,
    marketEffectSummaryAr: effect.ar,
    marketEffectSummaryEn: effect.en,
    affectedAssets,
  };
}

export function normalizeRawNewsItem(raw: {
  id: string;
  title: string;
  body: string;
  url: string;
  source: string;
  published_on: number;
  categories?: string;
}): ClassifiedMarketNews {
  const cleanSummary = String(raw.body || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const classification = classifyNewsImpact(raw.title || '', cleanSummary, raw.categories || '');
  return {
    id: String(raw.id),
    title: String(raw.title || '').trim(),
    summary: cleanSummary.slice(0, 260),
    url: String(raw.url || 'https://www.cryptocompare.com/news/'),
    source: String(raw.source || 'Market Feed'),
    publishedOn: Number(raw.published_on) || Math.floor(Date.now() / 1000),
    affectedAssets: classification.affectedAssets,
    scope: classification.scope,
    importance: classification.importance,
    impact: classification.impact,
    impactReasonAr: classification.impactReasonAr,
    impactReasonEn: classification.impactReasonEn,
    marketEffectSummaryAr: classification.marketEffectSummaryAr,
    marketEffectSummaryEn: classification.marketEffectSummaryEn,
  };
}

export function buildFallbackMarketNews(nowSec = Math.floor(Date.now() / 1000)): ClassifiedMarketNews[] {
  return [
    {
      id: 'fb-macro-fed-liquidity',
      title: 'US Inflation, Federal Reserve Rate Path & Dollar Liquidity Drive Crypto Market Direction',
      summary:
        'Global digital asset markets closely track Treasury yields, USD strength (DXY), and Federal Reserve liquidity signals that dictate risk appetite across Bitcoin and Altcoins.',
      url: 'https://www.federalreserve.gov/',
      source: 'Macro & Liquidity Desk',
      publishedOn: nowSec - 480,
      affectedAssets: ['MARKET', 'MACRO', 'BTC', 'ETH', 'ALTCOINS'],
      scope: 'MACRO_REGULATORY',
      importance: 'HIGH',
      impact: 'NEUTRAL',
      impactReasonAr: 'ترقب قرارات الفائدة وبيانات التضخم يوجّه سيولة السوق العام ويبقي التقلبات حاضرة.',
      impactReasonEn: 'Rate policy and inflation releases shape global risk liquidity across crypto assets.',
      marketEffectSummaryAr:
        'خبر ماكرو/تنظيمي يوجّه حركة السوق العام ويجعل المتداولين يراقبون تفاعل BTC و ETH والعملات البديلة.',
      marketEffectSummaryEn:
        'Macro watch shaping broad market risk sentiment across BTC, ETH, and Altcoins.',
      isFallback: true,
    },
    {
      id: 'fb-institutional-etf-flows',
      title: 'Institutional Spot ETF Flows & Stablecoin Reserves Anchor Broad Market Depth',
      summary:
        'Sustained institutional Spot accumulation and rising exchange stablecoin liquidity reinforce order-book depth across BTC, ETH, and high-cap Altcoin pairs.',
      url: 'https://www.binance.com/en/markets/overview',
      source: 'MouriTrading Market Brief',
      publishedOn: nowSec - 1350,
      affectedAssets: ['MARKET', 'BTC', 'ETH', 'USDT', 'ALTCOINS'],
      scope: 'MARKET_WIDE',
      importance: 'HIGH',
      impact: 'POSITIVE',
      impactReasonAr: 'تدفقات الصناديق المؤسسية واحتياطيات العملات المستقرة تدعم السيولة الشرائية في السوق ككل.',
      impactReasonEn: 'Institutional Spot demand and stablecoin depth strengthen overall market buying power.',
      marketEffectSummaryAr:
        'زخم سيولة إيجابي يشمل السوق العام وينعكس على BTC و ETH والعملات البديلة.',
      marketEffectSummaryEn:
        'Broad positive liquidity flow lifting overall market sentiment across BTC, ETH, and Altcoins.',
      isFallback: true,
    },
    {
      id: 'fb-global-regulation-policy',
      title: 'Global Regulatory Frameworks & Stablecoin Rules Reshape Institutional Participation',
      summary:
        'Progress on digital asset market-structure legislation and stablecoin licensing clarifies compliance pathways for banks, funds, and exchanges worldwide.',
      url: 'https://www.binance.com/en/markets/overview',
      source: 'Policy & Regulation Watch',
      publishedOn: nowSec - 2800,
      affectedAssets: ['MARKET', 'REGULATION', 'USDT', 'ALTCOINS'],
      scope: 'MACRO_REGULATORY',
      importance: 'HIGH',
      impact: 'POSITIVE',
      impactReasonAr: 'وضوح التشريعات التنظيمية للعملات المستقرة والمنصات يفتح الباب لسيولة مؤسسية أوسع.',
      impactReasonEn: 'Clearer regulatory standards for stablecoins and exchanges broaden market participation.',
      marketEffectSummaryAr:
        'تأثير كلي إيجابي يمتد إلى السوق العام والعملات المستقرة والبديلة عبر تقليل مخاطر التنظيم.',
      marketEffectSummaryEn:
        'Constructive policy shift reducing uncertainty across the general market and Altcoins.',
      isFallback: true,
    },
    {
      id: 'fb-leverage-volatility-risk',
      title: 'Elevated Market-Wide Open Interest Increases Liquidation & Volatility Risk Across Pairs',
      summary:
        'Concentrated derivatives leverage across major and mid-cap crypto pairs raises the probability of sharp stop-hunt wicks around key psychological levels.',
      url: 'https://www.binance.com/en/markets/overview',
      source: 'Risk Desk Watch',
      publishedOn: nowSec - 4900,
      affectedAssets: ['MARKET', 'BTC', 'ETH', 'SOL', 'ALTCOINS'],
      scope: 'MARKET_WIDE',
      importance: 'MEDIUM',
      impact: 'NEGATIVE',
      impactReasonAr: 'تكدس الرافعة المالية عبر السوق يرفع احتمالية التصفية المفاجئة وتقلبات وقف الخسارة.',
      impactReasonEn: 'High market-wide leverage elevates sudden liquidation wick and volatility risk.',
      marketEffectSummaryAr:
        'تقلبات وضغوط بيعية محتملة على مستوى السوق العام تستدعي إدارة مخاطر صارمة في BTC و ETH و SOL.',
      marketEffectSummaryEn:
        'Market-wide leverage risk warranting strict stop-loss discipline across major and altcoin pairs.',
      isFallback: true,
    },
    {
      id: 'fb-defi-altcoin-rotation',
      title: 'On-Chain DeFi Volume & Layer-2 Activity Signal Capital Rotation Into Altcoin Sectors',
      summary:
        'Growing decentralized exchange settlement, staking participation, and Layer-2 throughput highlight selective capital rotation beyond Bitcoin dominance.',
      url: 'https://ethereum.org/',
      source: 'Sector & Liquidity Monitor',
      publishedOn: nowSec - 7200,
      affectedAssets: ['MARKET', 'ALTCOINS', 'ETH', 'SOL', 'BNB'],
      scope: 'MARKET_WIDE',
      importance: 'MEDIUM',
      impact: 'POSITIVE',
      impactReasonAr: 'ارتفاع النشاط الفعلي على الشبكات يعزز دوران السيولة نحو الإيثيريوم والعملات البديلة.',
      impactReasonEn: 'Rising on-chain usage supports healthy capital rotation into ETH and Altcoin ecosystems.',
      marketEffectSummaryAr:
        'زخم إيجابي يدعم ETH و SOL و BNB والعملات البديلة بالتوازي مع استقرار السوق العام.',
      marketEffectSummaryEn:
        'Constructive sector rotation supporting ETH, SOL, BNB, and broader Altcoins.',
      isFallback: true,
    },
  ];
}
