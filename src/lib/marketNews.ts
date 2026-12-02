export type NewsImpact = 'POSITIVE' | 'NEGATIVE' | 'NEUTRAL';

export interface ClassifiedMarketNews {
  id: string;
  title: string;
  summary: string;
  url: string;
  source: string;
  publishedOn: number; // unix seconds
  affectedAssets: string[];
  impact: NewsImpact;
  impactReasonAr: string;
  impactReasonEn: string;
  isFallback?: boolean;
}

const ASSET_PATTERNS: Array<{ code: string; regex: RegExp }> = [
  { code: 'BTC', regex: /\b(btc|bitcoin|satoshi|spot bitcoin)\b/i },
  { code: 'ETH', regex: /\b(eth|ethereum|ether|pectra|vitalik)\b/i },
  { code: 'SOL', regex: /\b(sol|solana|pump\.fun|jito)\b/i },
  { code: 'BNB', regex: /\b(bnb|binance|cz)\b/i },
  { code: 'XRP', regex: /\b(xrp|ripple|rlusd)\b/i },
  { code: 'ADA', regex: /\b(ada|cardano)\b/i },
  { code: 'DOGE', regex: /\b(doge|dogecoin)\b/i },
  { code: 'LINK', regex: /\b(link|chainlink)\b/i },
  { code: 'USDT', regex: /\b(usdt|usdc|tether|stablecoin)\b/i },
  { code: 'MACRO', regex: /\b(fed|fomc|cpi|inflation|interest rate|powell|treasury|nasdaq|s&p|gold)\b/i },
];

const POSITIVE_RULES: Array<{ regex: RegExp; reasonAr: string; reasonEn: string }> = [
  {
    regex: /\b(etf|inflow|inflows|institutional|blackrock|fidelity|treasury reserve|accumulation|accumulate)\b/i,
    reasonAr: 'تدفقات مؤسسية أو طلب استثماري يعزز السيولة ويدعم الاتجاه الصاعد.',
    reasonEn: 'Institutional inflows or treasury demand reinforce Spot liquidity and buying appetite.',
  },
  {
    regex: /\b(approv|cleared|greenlight|license|regulated|legal victory|win|dismiss)\b/i,
    reasonAr: 'تطور تنظيمي داعم يقلل حالة عدم اليقين ويشجع دخول مستثمرين جدد.',
    reasonEn: 'Constructive regulatory clarity lowers uncertainty and encourages broader participation.',
  },
  {
    regex: /\b(rate cut|dovish|cooling inflation|stimulus|liquidity boost)\b/i,
    reasonAr: 'تيسير السيولة أو تباطؤ التضخم يدعم عادة الأصول عالية المخاطرة والعملات الرقمية.',
    reasonEn: 'Easing monetary expectations typically support risk assets and crypto valuations.',
  },
  {
    regex: /\b(surge|rally|breakout|all-time high|ath|soar|jump|gain|bullish|upgrade|mainnet|partnership|launch)\b/i,
    reasonAr: 'زخم إيجابي وتطورات تقنية أو شراكات تدفع معنويات السوق نحو الشراء.',
    reasonEn: 'Positive momentum, network upgrades, or adoption milestones bolster buyer sentiment.',
  },
];

const NEGATIVE_RULES: Array<{ regex: RegExp; reasonAr: string; reasonEn: string }> = [
  {
    regex: /\b(hack|hacked|exploit|breach|stolen|drained|scam|rug pull)\b/i,
    reasonAr: 'حوادث اختراق أو ثغرات أمنية ترفع المخاطر وتدفع المتداولين لتقليل الانكشاف.',
    reasonEn: 'Security incidents increase perceived risk and often trigger short-term defensive selling.',
  },
  {
    regex: /\b(sec lawsuit|sue|lawsuit|ban|crackdown|sanction|fine|investigation|subpoena)\b/i,
    reasonAr: 'ضغوط أو ملاحقات تنظيمية قد تسبب تقلبات حادة وتراجعاً في الشهية الشرائية.',
    reasonEn: 'Regulatory enforcement or legal actions can weigh on sentiment and heighten volatility.',
  },
  {
    regex: /\b(rate hike|hawkish|inflation spike|hot cpi|recession|tariff|geopolitical|war)\b/i,
    reasonAr: 'مخاوف التضخم أو تشديد السياسة النقدية تميل للضغط سلباً على السيولة.',
    reasonEn: 'Tighter macro liquidity or inflation surprises often pressure high-beta assets.',
  },
  {
    regex: /\b(crash|plunge|sell-off|selloff|liquidation|outflow|outflows|drop|slump|bearish|bankrupt|insolvency|delay|outage|halt)\b/i,
    reasonAr: 'تزايد عمليات البيع أو التصفية أو خروج السيولة قد يضغط على السعر على المدى القريب.',
    reasonEn: 'Heavy outflows, liquidations, or operational disruptions can create near-term downside pressure.',
  },
];

export function extractAffectedAssets(text: string, categories = ''): string[] {
  const combined = `${text} ${categories}`;
  const found = ASSET_PATTERNS.filter((p) => p.regex.test(combined)).map((p) => p.code);
  if (found.length === 0) return ['MARKET'];
  return Array.from(new Set(found)).slice(0, 4);
}

export function classifyNewsImpact(
  title: string,
  body: string,
  categories = '',
): {
  impact: NewsImpact;
  impactReasonAr: string;
  impactReasonEn: string;
  affectedAssets: string[];
} {
  const text = `${title} ${body}`;
  const affectedAssets = extractAffectedAssets(text, categories);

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

  if (posScore > negScore && posReason) {
    return {
      impact: 'POSITIVE',
      impactReasonAr: posReason.reasonAr,
      impactReasonEn: posReason.reasonEn,
      affectedAssets,
    };
  }

  if (negScore > posScore && negReason) {
    return {
      impact: 'NEGATIVE',
      impactReasonAr: negReason.reasonAr,
      impactReasonEn: negReason.reasonEn,
      affectedAssets,
    };
  }

  return {
    impact: 'NEUTRAL',
    impactReasonAr:
      'خبر متابعة وتحليل عام لحركة السوق دون محفز حاسم لتغيير الاتجاه فوراً.',
    impactReasonEn:
      'Informational market update without an immediate directional catalyst.',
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
    impact: classification.impact,
    impactReasonAr: classification.impactReasonAr,
    impactReasonEn: classification.impactReasonEn,
  };
}

export function buildFallbackMarketNews(nowSec = Math.floor(Date.now() / 1000)): ClassifiedMarketNews[] {
  return [
    {
      id: 'fb-btc-etf-liquidity',
      title: 'Spot Bitcoin ETF Institutional Flows Remain Key Driver of Market Liquidity',
      summary:
        'Institutional ETF flows and custody accumulation continue to anchor BTC order-book depth during high-volume sessions across major Spot venues.',
      url: 'https://www.binance.com/en/markets/overview',
      source: 'MourTrading Market Brief',
      publishedOn: nowSec - 900,
      affectedAssets: ['BTC', 'MARKET'],
      impact: 'POSITIVE',
      impactReasonAr: 'تدفقات الصناديق المؤسسية تدعم عمق السيولة وتقلل معروض البيع في السوق الفوري.',
      impactReasonEn: 'Institutional Spot demand strengthens market depth and absorbs sell-side supply.',
      isFallback: true,
    },
    {
      id: 'fb-macro-fed-rates',
      title: 'Traders Monitor US CPI & Federal Reserve Rate Guidance Ahead of Liquidity Shifts',
      summary:
        'Global crypto and equity markets remain sensitive to US inflation releases and Federal Reserve rate path commentary impacting USD liquidity.',
      url: 'https://www.federalreserve.gov/',
      source: 'Macro Watch',
      publishedOn: nowSec - 2700,
      affectedAssets: ['MACRO', 'BTC', 'ETH'],
      impact: 'NEUTRAL',
      impactReasonAr: 'ترقب بيانات التضخم والفائدة يبقي السوق في حالة حذر وانتظار لتأكيد الاتجاه.',
      impactReasonEn: 'Upcoming inflation and rate guidance keep traders cautious pending directional confirmation.',
      isFallback: true,
    },
    {
      id: 'fb-eth-sol-ecosystem',
      title: 'Ethereum Layer-2 Throughput and Solana DeFi Volume Expand Active Spot Demand',
      summary:
        'Rising decentralized exchange settlement activity and staking participation reinforce ecosystem utility across ETH and SOL pairs.',
      url: 'https://ethereum.org/',
      source: 'Ecosystem Monitor',
      publishedOn: nowSec - 5400,
      affectedAssets: ['ETH', 'SOL'],
      impact: 'POSITIVE',
      impactReasonAr: 'ارتفاع نشاط الشبكات وحجم التداول اللامركزي يعزز الطلب الحقيقي على ETH و SOL.',
      impactReasonEn: 'Growing on-chain volume and ecosystem activity support organic demand for ETH and SOL.',
      isFallback: true,
    },
    {
      id: 'fb-leverage-volatility',
      title: 'High Open Interest & Overleveraged Positions Trigger Sharp Volatility Alerts',
      summary:
        'Concentrated derivatives leverage around major psychological price zones elevates sudden liquidation wick risks on short timeframes.',
      url: 'https://www.binance.com/en/markets/overview',
      source: 'Risk Desk Watch',
      publishedOn: nowSec - 8100,
      affectedAssets: ['BTC', 'ETH', 'SOL'],
      impact: 'NEGATIVE',
      impactReasonAr: 'تكدس الرافعة المالية يرفع احتمالية ذيول التصفية السريعة وتقلبات وقف الخسارة.',
      impactReasonEn: 'Elevated leverage raises short-term stop-hunt and liquidation volatility risk.',
      isFallback: true,
    },
  ];
}
