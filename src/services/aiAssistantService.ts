/* ===========================================
   AI Assistant service
   - Detects season + fetches free open-meteo weather
   - Surfaces upcoming festivals from local calendar
   - Suggests products to stock based on local sales gaps
   - Optional Gemini API integration for free-form chat
   =========================================== */

import type { Bill } from './billingService';
import type { Product } from './productsService';
import type { StockMovement } from './stockService';
import { computeAvailableQuantity } from './stockService';
import {
  getUpcomingFestivals,
  daysUntil,
  type Festival,
} from './festivalCalendar';

/* ──────────────── Season ──────────────── */

export type Season =
  | 'Winter'
  | 'Spring'
  | 'Summer'
  | 'Monsoon'
  | 'Autumn';

export interface SeasonInfo {
  season: Season;
  emoji: string;
  description: string;
  /** Months belonging to this season for India */
  months: number[];
  /** Categories that typically sell well */
  hotCategories: string[];
  /** Specific products that sell well */
  hotProducts: string[];
}

const SEASON_DEFS: Record<Season, SeasonInfo> = {
  Winter: {
    season: 'Winter',
    emoji: '❄️',
    description:
      'Cold, dry weather causes skin and lips to crack. Demand spikes for moisturizers, cold cream, lip care and rich hair oils.',
    months: [12, 1, 2],
    hotCategories: [
      'Skin Care',
      'Body Care',
      'Lip Care',
      'Hair Care',
      'Foundation',
    ],
    hotProducts: [
      'Cold cream',
      'Heavy moisturizer',
      'Body lotion (rich)',
      'Lip balm',
      'Lip butter',
      'Petroleum jelly',
      'Glycerin',
      'Vaseline',
      'Coconut hair oil',
      'Almond hair oil',
      'Hair serum',
      'Anti-dandruff shampoo',
      'Body butter',
      'Hand cream',
      'Foot cream',
      'Dewy foundation',
      'Cream blush',
      'Hydrating face mask',
      'Face oil',
    ],
  },
  Spring: {
    season: 'Spring',
    emoji: '🌸',
    description:
      'Mild and pleasant — light makeup and fresh skincare are popular. Pre-summer SPF starts moving.',
    months: [3],
    hotCategories: ['Skin Care', 'Lipstick', 'Perfumes & Deodorants'],
    hotProducts: [
      'Light moisturizer',
      'Sunscreen SPF 30',
      'BB cream',
      'Tinted lip balm',
      'Light foundation',
      'Body mist',
      'Floral perfume',
      'Face mist',
    ],
  },
  Summer: {
    season: 'Summer',
    emoji: '☀️',
    description:
      'Hot, sunny weather — sun protection, oil-control and lightweight makeup are essential.',
    months: [4, 5, 6],
    hotCategories: [
      'Sunscreen',
      'Skin Care',
      'Body Care',
      'Foundation',
      'Hair Care',
    ],
    hotProducts: [
      'Sunscreen SPF 50+',
      'Sunscreen SPF 30',
      'Aloe vera gel',
      'Talcum powder',
      'Roll-on deodorant',
      'Body deodorant spray',
      'Oil-control face wash',
      'Matte foundation',
      'Compact powder',
      'Setting spray (sweat-proof)',
      'Waterproof mascara',
      'Waterproof kajal',
      'Light moisturizer',
      'Cooling face mist',
      'Vitamin C serum',
      'Light cologne',
      'Anti-frizz hair serum',
      'Dry shampoo',
      'Hair sun protect spray',
    ],
  },
  Monsoon: {
    season: 'Monsoon',
    emoji: '🌧️',
    description:
      'Humid and rainy — sweat-proof, smudge-proof and anti-frizz products are in high demand.',
    months: [7, 8, 9],
    hotCategories: ['Eye Makeup', 'Hair Care', 'Skin Care', 'Body Care'],
    hotProducts: [
      'Waterproof mascara',
      'Waterproof eyeliner',
      'Waterproof kajal',
      'Long-wear matte lipstick',
      'Setting spray (long-wear)',
      'Anti-fungal cream',
      'Anti-bacterial soap',
      'Hand sanitizer',
      'Anti-dandruff shampoo',
      'Anti-frizz hair serum',
      'Hair tie / band',
      'Mosquito repellent cream',
      'Talcum powder',
      'Body deodorant',
    ],
  },
  Autumn: {
    season: 'Autumn',
    emoji: '🍂',
    description:
      'Festival season — bold makeup, mehndi, sindoor and gift hampers are at their peak.',
    months: [10, 11],
    hotCategories: [
      'Lipstick',
      'Foundation',
      'Eye Makeup',
      'Mehndi',
      'Bindi & Sindoor',
      'Gift Sets',
      'Perfumes & Deodorants',
    ],
    hotProducts: [
      'Lipstick (red/maroon)',
      'Liquid lipstick',
      'Foundation',
      'Compact powder',
      'Highlighter',
      'Blush',
      'Eyeliner',
      'Kajal',
      'Mascara',
      'Eye shadow palette',
      'Mehndi cones',
      'Bindi packs',
      'Sindoor',
      'Perfume gift sets',
      'Bridal makeup kits',
      'Cosmetic gift hampers',
      'Setting spray',
      'Hair spray',
    ],
  },
};

export function detectSeason(date: Date = new Date()): SeasonInfo {
  const m = date.getMonth() + 1;
  for (const info of Object.values(SEASON_DEFS)) {
    if (info.months.includes(m)) return info;
  }
  return SEASON_DEFS.Winter;
}

/* ──────────────── Weather (open-meteo - free, no API key) ──────────────── */

export interface WeatherSnapshot {
  tempC: number;
  feelsLikeC: number;
  weatherCode: number;
  weatherLabel: string;
  humidity: number;
  windKph: number;
  isDay: boolean;
  city: string;
  /** Human-friendly summary */
  summary: string;
  /** Categories likely to sell well today */
  recommendedCategories: string[];
  /** Specific products to push */
  recommendedProducts: string[];
}

const WEATHER_CODES: Record<number, string> = {
  0: 'Clear sky',
  1: 'Mostly clear',
  2: 'Partly cloudy',
  3: 'Overcast',
  45: 'Foggy',
  48: 'Rime fog',
  51: 'Light drizzle',
  53: 'Drizzle',
  55: 'Heavy drizzle',
  61: 'Light rain',
  63: 'Rain',
  65: 'Heavy rain',
  71: 'Light snow',
  73: 'Snow',
  75: 'Heavy snow',
  80: 'Rain showers',
  81: 'Heavy rain showers',
  82: 'Violent showers',
  95: 'Thunderstorm',
  96: 'Thunderstorm + hail',
  99: 'Thunderstorm + heavy hail',
};

/**
 * Fetch live weather using open-meteo (no API key, no rate limit for low traffic).
 * Falls back gracefully if offline.
 */
export async function fetchWeather(
  lat = 28.6139, // default: Delhi
  lon = 77.209,
  city = 'Delhi'
): Promise<WeatherSnapshot | null> {
  try {
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
      `&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m` +
      `&timezone=auto`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const j = (await res.json()) as {
      current?: {
        temperature_2m?: number;
        apparent_temperature?: number;
        relative_humidity_2m?: number;
        wind_speed_10m?: number;
        weather_code?: number;
        is_day?: number;
      };
    };
    const c = j.current;
    if (!c) return null;
    const tempC = Number(c.temperature_2m ?? 0);
    const code = Number(c.weather_code ?? 0);
    const label = WEATHER_CODES[code] ?? 'Unknown';
    const humidity = Number(c.relative_humidity_2m ?? 0);
    const windKph = Number(c.wind_speed_10m ?? 0);

    // Build product recommendations
    const recs = recommendForWeather(tempC, code, humidity);

    return {
      tempC,
      feelsLikeC: Number(c.apparent_temperature ?? tempC),
      weatherCode: code,
      weatherLabel: label,
      humidity,
      windKph,
      isDay: Number(c.is_day ?? 1) === 1,
      city,
      summary: buildWeatherSummary(tempC, label, humidity),
      recommendedCategories: recs.categories,
      recommendedProducts: recs.products,
    };
  } catch {
    return null;
  }
}

function buildWeatherSummary(
  tempC: number,
  label: string,
  humidity: number
): string {
  if (tempC >= 38)
    return `Extreme heat (${tempC.toFixed(0)}°C). Push sunscreen, oil-control face wash, deodorants and waterproof makeup hard today.`;
  if (tempC >= 30)
    return `Hot day (${tempC.toFixed(0)}°C, ${label}). Sunscreen, compact powder and deodorants will sell well.`;
  if (tempC >= 22 && humidity > 75)
    return `Humid (${tempC.toFixed(0)}°C, ${humidity}% humidity). Anti-frizz hair serum, talcum powder and waterproof mascara expected to spike.`;
  if (tempC >= 22)
    return `Pleasant (${tempC.toFixed(0)}°C, ${label}). Steady demand across all cosmetic categories.`;
  if (tempC >= 12)
    return `Cool (${tempC.toFixed(0)}°C, ${label}). Moisturizers, lip balm and richer foundations moving.`;
  if (tempC >= 5)
    return `Cold (${tempC.toFixed(0)}°C). Stock cold cream, body lotion, lip butter and petroleum jelly heavily.`;
  return `Very cold (${tempC.toFixed(0)}°C, ${label}). Heavy moisturizers, body butter, lip balm and rich hair oils are essential.`;
}

function recommendForWeather(
  tempC: number,
  code: number,
  humidity: number
): { categories: string[]; products: string[] } {
  const categories = new Set<string>();
  const products = new Set<string>();

  // Heat
  if (tempC >= 30) {
    [
      'Sunscreen',
      'Skin Care',
      'Foundation',
      'Body Care',
      'Eye Makeup',
    ].forEach((c) => categories.add(c));
    [
      'Sunscreen SPF 50+',
      'Sunscreen SPF 30',
      'Aloe vera gel',
      'Oil-control face wash',
      'Matte foundation',
      'Compact powder',
      'Setting spray (sweat-proof)',
      'Waterproof mascara',
      'Waterproof eyeliner',
      'Waterproof kajal',
      'Talcum powder',
      'Roll-on deodorant',
      'Cooling face mist',
      'Light moisturizer',
      'Tinted lip balm with SPF',
    ].forEach((p) => products.add(p));
  } else if (tempC <= 15) {
    ['Skin Care', 'Body Care', 'Lip Care', 'Hair Care', 'Foundation'].forEach(
      (c) => categories.add(c)
    );
    [
      'Cold cream',
      'Heavy moisturizer',
      'Body lotion (rich)',
      'Body butter',
      'Lip balm',
      'Lip butter',
      'Petroleum jelly',
      'Glycerin',
      'Coconut hair oil',
      'Almond hair oil',
      'Hair serum',
      'Dewy / hydrating foundation',
      'Cream blush',
      'Hand cream',
      'Foot cream',
      'Hydrating face mask',
    ].forEach((p) => products.add(p));
  }

  // Rain / drizzle / thunderstorm
  if ([51, 53, 55, 61, 63, 65, 80, 81, 82, 95, 96, 99].includes(code)) {
    ['Eye Makeup', 'Hair Care', 'Skin Care'].forEach((c) => categories.add(c));
    [
      'Waterproof mascara',
      'Waterproof eyeliner',
      'Waterproof kajal',
      'Long-wear matte lipstick',
      'Setting spray (long-wear)',
      'Anti-frizz hair serum',
      'Anti-dandruff shampoo',
      'Anti-fungal cream',
      'Hand sanitizer',
    ].forEach((p) => products.add(p));
  }

  // High humidity
  if (humidity >= 75) {
    ['Body Care', 'Eye Makeup', 'Hair Care'].forEach((c) => categories.add(c));
    [
      'Talcum powder',
      'Roll-on deodorant',
      'Body deodorant spray',
      'Anti-fungal cream',
      'Hand sanitizer',
      'Anti-frizz hair serum',
      'Dry shampoo',
      'Waterproof mascara',
      'Setting spray',
    ].forEach((p) => products.add(p));
  }

  return {
    categories: [...categories],
    products: [...products],
  };
}

/* ──────────────── Smart Suggestions ──────────────── */

export interface ProductSuggestion {
  /** What to stock */
  productName: string;
  /** Why we recommend it */
  reason: string;
  /** Source: festival / season / weather / sales-gap */
  source: 'festival' | 'season' | 'weather' | 'sales-gap' | 'inventory';
  /** Optional festival or category hint */
  context?: string;
  /** Priority 1 (highest) - 3 (nice to have) */
  priority: 1 | 2 | 3;
  /** Whether this product already exists in inventory */
  existsInInventory: boolean;
  /** Current stock if it exists, otherwise null */
  currentStock: number | null;
}

export interface AiAdvisorResult {
  season: SeasonInfo;
  weather: WeatherSnapshot | null;
  upcomingFestivals: Festival[];
  suggestions: ProductSuggestion[];
  /** Local-data-driven actions based on actual sales/inventory */
  actions: AdvisorAction[];
}

export interface AdvisorAction {
  id: string;
  kind: 'reorder' | 'opportunity' | 'risk' | 'celebrate';
  title: string;
  body: string;
  /** Optional related product name */
  productName?: string;
}

/**
 * Build a comprehensive suggestion set from local data + season + festivals + weather.
 */
export async function buildAdvisor(
  bills: Bill[],
  products: Product[],
  movements: StockMovement[],
  weatherCity?: { city: string; lat: number; lon: number }
): Promise<AiAdvisorResult> {
  const season = detectSeason();
  const weather = await fetchWeather(
    weatherCity?.lat,
    weatherCity?.lon,
    weatherCity?.city
  );
  const upcomingFestivals = getUpcomingFestivals(new Date(), 75);

  // Build a fuzzy lookup of product names already in inventory
  const inventoryByName = new Map<string, Product>();
  for (const p of products) {
    if (p.isDeleted) continue;
    inventoryByName.set(p.name.trim().toLowerCase(), p);
  }

  const stockOf = (p: Product): number =>
    computeAvailableQuantity(
      p,
      movements.filter((m) => m.productId === p.id)
    );

  const fuzzyMatch = (name: string): Product | null => {
    const q = name.trim().toLowerCase();
    if (inventoryByName.has(q)) return inventoryByName.get(q)!;
    // Try partial: any inventory name that contains, or that contains the query
    for (const [key, prod] of inventoryByName.entries()) {
      if (key.includes(q) || q.includes(key)) return prod;
    }
    return null;
  };

  const suggestions: ProductSuggestion[] = [];
  const seen = new Set<string>();

  const pushSuggestion = (
    productName: string,
    source: ProductSuggestion['source'],
    reason: string,
    priority: 1 | 2 | 3,
    context?: string
  ) => {
    const key = productName.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    const match = fuzzyMatch(productName);
    suggestions.push({
      productName,
      source,
      reason,
      priority,
      context,
      existsInInventory: !!match,
      currentStock: match ? stockOf(match) : null,
    });
  };

  // Festival-driven (highest priority for festivals within 30 days)
  for (const f of upcomingFestivals) {
    const days = daysUntil(f.date);
    const priority: 1 | 2 | 3 = days <= 14 ? 1 : days <= 30 ? 2 : 3;
    for (const p of f.products) {
      pushSuggestion(
        p,
        'festival',
        `${f.name} is in ${days} day${days === 1 ? '' : 's'} — major demand expected.`,
        priority,
        f.name
      );
    }
  }

  // Weather-driven
  if (weather) {
    for (const p of weather.recommendedProducts) {
      pushSuggestion(
        p,
        'weather',
        `Today's weather: ${weather.summary}`,
        weather.tempC >= 35 || weather.tempC <= 8 ? 1 : 2,
        weather.weatherLabel
      );
    }
  }

  // Season-driven
  for (const p of season.hotProducts) {
    pushSuggestion(
      p,
      'season',
      `${season.season} season — typically high demand.`,
      3,
      season.season
    );
  }

  // Local sales-gap: products that ARE selling but stock is low
  const sales30Days = new Map<string, number>();
  const cutoff = Date.now() - 30 * 86400000;
  for (const b of bills) {
    if (b.status === 'CANCELLED') continue;
    if (new Date(b.date).getTime() < cutoff) continue;
    for (const it of b.items) {
      sales30Days.set(
        it.productId,
        (sales30Days.get(it.productId) ?? 0) + it.quantity
      );
    }
  }

  // Build advisor actions: reorder + opportunity + risk
  const actions: AdvisorAction[] = [];

  // Reorder actions (top sellers running low)
  const fastMovers = [...sales30Days.entries()]
    .map(([id, qty]) => {
      const prod = products.find((p) => p.id === id);
      if (!prod || prod.isDeleted) return null;
      const stock = stockOf(prod);
      const dailyRate = qty / 30;
      const daysLeft = dailyRate > 0 ? stock / dailyRate : Infinity;
      return { prod, qty, stock, dailyRate, daysLeft };
    })
    .filter(
      (
        m
      ): m is {
        prod: Product;
        qty: number;
        stock: number;
        dailyRate: number;
        daysLeft: number;
      } => m !== null
    )
    .sort((a, b) => a.daysLeft - b.daysLeft);

  for (const m of fastMovers.slice(0, 5)) {
    if (m.daysLeft < 7) {
      actions.push({
        id: `reorder-${m.prod.id}`,
        kind: 'reorder',
        title: `Reorder ${m.prod.name}`,
        body: `Selling ${m.dailyRate.toFixed(1)}/day — only ~${Math.floor(m.daysLeft)} day${Math.floor(m.daysLeft) === 1 ? '' : 's'} of stock left at current pace.`,
        productName: m.prod.name,
      });
    }
  }

  // Opportunity: top sellers with strong velocity
  const topSellers = fastMovers.filter((m) => m.qty >= 5).slice(0, 3);
  for (const m of topSellers) {
    actions.push({
      id: `opportunity-${m.prod.id}`,
      kind: 'opportunity',
      title: `${m.prod.name} is hot`,
      body: `Sold ${m.qty} units in the last 30 days. Consider bulk-buying or pairing with related items.`,
      productName: m.prod.name,
    });
  }

  // Risk: dormant high-stock products
  const dormant = products
    .filter((p) => !p.isDeleted)
    .map((p) => ({ p, stock: stockOf(p), sold: sales30Days.get(p.id) ?? 0 }))
    .filter((x) => x.stock >= 10 && x.sold === 0)
    .sort((a, b) => b.stock * b.p.mrp - a.stock * a.p.mrp);

  for (const d of dormant.slice(0, 3)) {
    actions.push({
      id: `risk-${d.p.id}`,
      kind: 'risk',
      title: `${d.p.name} is dormant`,
      body: `${d.stock} units in stock worth ₹${(d.stock * d.p.mrp).toLocaleString('en-IN')}, no sales in 30 days. Consider promotion or bundle deal.`,
      productName: d.p.name,
    });
  }

  // Celebrate: best sellers & growth
  if (topSellers[0]) {
    actions.push({
      id: 'celebrate-top',
      kind: 'celebrate',
      title: `${topSellers[0].prod.name} is your bestseller!`,
      body: `${topSellers[0].qty} units in 30 days. Make sure this stays in stock and put it front-and-center.`,
      productName: topSellers[0].prod.name,
    });
  }

  // Sort suggestions: priority asc, missing-from-inventory first within same priority
  suggestions.sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    if (a.existsInInventory !== b.existsInInventory)
      return a.existsInInventory ? 1 : -1;
    return 0;
  });

  return {
    season,
    weather,
    upcomingFestivals,
    suggestions,
    actions,
  };
}

/* ──────────────── Optional: Gemini chat ──────────────── */

const GEMINI_KEY_STORAGE = 'bsms_gemini_key_v1';

export function getGeminiKey(): string {
  // Prefer build-time env, fall back to user-entered key persisted locally
  const env =
    (import.meta as unknown as { env?: Record<string, string> })?.env?.[
      'VITE_GEMINI_API_KEY'
    ];
  if (env && env.length > 10) return env;
  try {
    return localStorage.getItem(GEMINI_KEY_STORAGE) ?? '';
  } catch {
    return '';
  }
}

export function saveGeminiKey(key: string): void {
  try {
    if (key) localStorage.setItem(GEMINI_KEY_STORAGE, key);
    else localStorage.removeItem(GEMINI_KEY_STORAGE);
  } catch {
    /* ignore */
  }
}

export async function askGemini(
  question: string,
  context: {
    season: SeasonInfo;
    weather: WeatherSnapshot | null;
    upcomingFestivals: Festival[];
    inventoryCategories: string[];
    topSellers: string[];
    dormantProducts: string[];
  }
): Promise<string> {
  const key = getGeminiKey();
  if (!key) {
    return (
      "Add a free Gemini API key (Settings panel) to enable open-ended chat. " +
      "Meanwhile, here's what I found from my built-in advisor:\n\n" +
      buildLocalAnswer(question, context)
    );
  }

  const systemContext = `You are an expert retail assistant for an INDIAN COSMETICS / BEAUTY STORE. Only recommend cosmetic, skincare, haircare, makeup, perfume, fragrance, mehndi, bindi, sindoor, nail care and grooming products. NEVER recommend food, beverages, sweets, biryani, snacks, decorations, idols, candles, sparklers, electronics, clothing or any non-cosmetic items.

Use this context to answer:
- Today's season: ${context.season.season} (${context.season.description})
- Weather: ${context.weather ? `${context.weather.tempC}°C, ${context.weather.weatherLabel}, ${context.weather.humidity}% humidity in ${context.weather.city}` : 'unavailable'}
- Upcoming festivals (next 75 days): ${context.upcomingFestivals.map((f) => f.name).join(', ') || 'none'}
- Store inventory categories: ${context.inventoryCategories.join(', ') || 'no categories yet'}
- Top sellers (last 30 days): ${context.topSellers.join(', ') || 'no recent sales'}
- Dormant high-stock products: ${context.dormantProducts.join(', ') || 'none'}

Answer concisely (under 150 words), focus on actionable retail advice for a cosmetic store. Use bullet points where helpful. If asked about non-cosmetic items, politely steer the conversation back to cosmetics.`;

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${encodeURIComponent(key)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                { text: `${systemContext}\n\nQuestion: ${question}` },
              ],
            },
          ],
        }),
      }
    );
    if (!res.ok) {
      return `Gemini API error (${res.status}). Falling back to local answer:\n\n${buildLocalAnswer(question, context)}`;
    }
    const j = (await res.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };
    const text =
      j.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') ?? '';
    return text.trim() || buildLocalAnswer(question, context);
  } catch {
    return `Couldn't reach Gemini. Local answer:\n\n${buildLocalAnswer(question, context)}`;
  }
}

function buildLocalAnswer(
  question: string,
  context: {
    season: SeasonInfo;
    weather: WeatherSnapshot | null;
    upcomingFestivals: Festival[];
    topSellers: string[];
  }
): string {
  const lines: string[] = [];
  const q = question.toLowerCase();

  if (q.includes('festival') || q.includes('upcoming')) {
    if (context.upcomingFestivals.length === 0) {
      lines.push('No major festivals in the next 75 days.');
    } else {
      lines.push('Upcoming festivals — cosmetic products to stock:');
      for (const f of context.upcomingFestivals.slice(0, 5)) {
        const days = daysUntil(f.date);
        lines.push(
          `• ${f.name} in ${days} day${days === 1 ? '' : 's'} — stock ${f.products.slice(0, 4).join(', ') || 'cosmetic essentials'}.`
        );
      }
    }
  } else if (q.includes('weather') || q.includes('today')) {
    if (context.weather) {
      lines.push(`Today: ${context.weather.summary}`);
      if (context.weather.recommendedProducts.length > 0) {
        lines.push(
          `Push these cosmetic items today: ${context.weather.recommendedProducts.slice(0, 6).join(', ')}.`
        );
      }
    } else {
      lines.push("Live weather data isn't available right now.");
    }
  } else if (
    q.includes('season') ||
    q.includes('summer') ||
    q.includes('winter') ||
    q.includes('monsoon')
  ) {
    lines.push(`We're in ${context.season.season}. ${context.season.description}`);
    lines.push(
      `Hot cosmetic products: ${context.season.hotProducts.slice(0, 8).join(', ')}.`
    );
  } else if (q.includes('top') || q.includes('best') || q.includes('seller')) {
    if (context.topSellers.length > 0) {
      lines.push('Top selling cosmetic products in your store:');
      lines.push(...context.topSellers.slice(0, 5).map((p) => `• ${p}`));
    } else {
      lines.push('No recent sales data yet.');
    }
  } else {
    lines.push(`In ${context.season.season} (cosmetics store):`);
    lines.push(
      `• Hot categories: ${context.season.hotCategories.slice(0, 5).join(', ')}`
    );
    if (context.upcomingFestivals[0]) {
      const f = context.upcomingFestivals[0];
      lines.push(
        `• ${f.name} in ${daysUntil(f.date)} days — stock ${f.products.slice(0, 3).join(', ')}.`
      );
    }
    if (context.weather) {
      lines.push(`• ${context.weather.summary}`);
    }
  }

  return lines.join('\n');
}
