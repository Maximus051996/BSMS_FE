import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Sparkles,
  CalendarHeart,
  TrendingUp,
  Lightbulb,
  Send,
  Settings,
  RefreshCw,
  Bot,
  User as UserIcon,
  AlertTriangle,
  Star,
  Boxes,
  ShoppingBasket,
  ChevronRight,
  CheckCircle2,
  CircleDashed,
  Thermometer,
  Wind,
  Droplets,
  Key,
  X,
  Activity,
  IndianRupee,
  ReceiptText,
  Zap,
  Radio,
  Heart,
} from 'lucide-react';
import { loadBills, type Bill } from '../services/billingService';
import { loadProducts, type Product } from '../services/productsService';
import {
  loadStockMovements,
  type StockMovement,
  computeAvailableQuantity,
} from '../services/stockService';
import {
  buildAdvisor,
  askGemini,
  getGeminiKey,
  saveGeminiKey,
  type AiAdvisorResult,
  type ProductSuggestion,
  type AdvisorAction,
} from '../services/aiAssistantService';
import { daysUntil } from '../services/festivalCalendar';
import useEscapeKey from '../hooks/useEscapeKey';
import '../styles/categories.css';
import '../styles/products.css';
import '../styles/reports.css';
import '../styles/ai-assistant.css';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  ts: number;
}

const fmtINR = (n: number) =>
  '₹' + Math.round(n).toLocaleString('en-IN');

const AiAssistant: React.FC = () => {
  const [bills, setBills] = useState<Bill[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [advisor, setAdvisor] = useState<AiAdvisorResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(new Date());

  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [thinking, setThinking] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);

  const [showSettings, setShowSettings] = useState(false);
  const [geminiKey, setGeminiKeyState] = useState(getGeminiKey());
  const [filterSource, setFilterSource] = useState<
    'all' | 'festival' | 'weather' | 'season'
  >('all');

  /* Live clock — drives animated KPIs and "live" feel */
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  /* Load + build advisor */
  useEffect(() => {
    let alive = true;
    Promise.all([loadBills(), loadProducts(), loadStockMovements()])
      .then(async ([b, p, m]) => {
        if (!alive) return;
        setBills(b);
        setProducts(p);
        setMovements(m);
        const result = await buildAdvisor(b, p, m);
        if (alive) setAdvisor(result);
      })
      .catch((e: unknown) => {
        if (alive) setError(e instanceof Error ? e.message : 'Failed to load');
      })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, []);

  /* Auto-scroll chat */
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chat, thinking]);

  const refreshAdvisor = async () => {
    setRefreshing(true);
    try {
      const result = await buildAdvisor(bills, products, movements);
      setAdvisor(result);
      setNow(new Date());
    } finally {
      setRefreshing(false);
    }
  };

  /* ───────── Live metrics derived from real data ───────── */
  const liveMetrics = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const yest = new Date(today);
    yest.setDate(today.getDate() - 1);
    const yestEnd = new Date(today);
    yestEnd.setMilliseconds(-1);

    let todaySales = 0;
    let todayBills = 0;
    let todayUnits = 0;
    let yestSales = 0;
    let yestBills = 0;
    const hourBuckets = new Array(24).fill(0) as number[];
    const last30Sales: number[] = new Array(30).fill(0);

    const now30 = today.getTime() + 30 * 86400000;
    for (const b of bills) {
      if (b.status === 'CANCELLED') continue;
      const ms = new Date(b.date).getTime();
      const day = new Date(b.date);
      if (day >= today) {
        todaySales += b.grandTotal;
        todayBills += 1;
        todayUnits += b.totalQuantity;
        const h = new Date(b.date).getHours();
        hourBuckets[h] += b.grandTotal;
      } else if (day >= yest && day <= yestEnd) {
        yestSales += b.grandTotal;
        yestBills += 1;
      }
      // last 30 days bucket for sparkline
      const daysAgo = Math.floor((now30 - ms) / 86400000) - 1;
      const idx = 29 - Math.min(29, Math.max(0, daysAgo));
      if (idx >= 0 && idx < 30) {
        last30Sales[idx] += b.grandTotal;
      }
    }

    const todayDelta =
      yestSales > 0
        ? ((todaySales - yestSales) / yestSales) * 100
        : todaySales > 0
        ? 100
        : 0;

    const billsDelta =
      yestBills > 0
        ? ((todayBills - yestBills) / yestBills) * 100
        : todayBills > 0
        ? 100
        : 0;

    // Stock health
    let healthyCount = 0;
    let lowCount = 0;
    let criticalCount = 0;
    let outCount = 0;
    let totalActive = 0;
    for (const p of products) {
      if (p.isDeleted) continue;
      totalActive += 1;
      const qty = computeAvailableQuantity(
        p,
        movements.filter((m) => m.productId === p.id)
      );
      if (qty <= 0) outCount += 1;
      else if (p.lowQuantityAlert > 0 && qty <= Math.max(1, p.lowQuantityAlert * 0.5))
        criticalCount += 1;
      else if (qty <= p.lowQuantityAlert) lowCount += 1;
      else healthyCount += 1;
    }

    const healthPercent =
      totalActive > 0 ? Math.round((healthyCount / totalActive) * 100) : 100;

    return {
      todaySales,
      todayBills,
      todayUnits,
      yestSales,
      yestBills,
      todayDelta,
      billsDelta,
      hourBuckets,
      last30Sales,
      healthPercent,
      healthyCount,
      lowCount,
      criticalCount,
      outCount,
      totalActive,
    };
  }, [bills, products, movements, now]);

  /* Welcome message once advisor loads */
  useEffect(() => {
    if (advisor && chat.length === 0) {
      const f = advisor.upcomingFestivals[0];
      const intro = [
        `Hi! I'm your cosmetics store AI assistant ${advisor.season.emoji}.`,
        `It's ${advisor.season.season.toLowerCase()} now. ${advisor.season.description}`,
        f
          ? `${f.name} is coming up in ${daysUntil(f.date)} days — I've already prepped cosmetic stocking suggestions.`
          : 'No major festivals nearby — focusing on seasonal cosmetic demand.',
        advisor.weather ? `Today's weather: ${advisor.weather.summary}` : '',
        `Ask me anything: "What cosmetics should I stock for Diwali?", "Best products for this weather?", or "Which products are dormant?"`,
      ]
        .filter(Boolean)
        .join('\n\n');

      setChat([
        {
          id: `m_${Date.now()}`,
          role: 'assistant',
          content: intro,
          ts: Date.now(),
        },
      ]);
    }
  }, [advisor, chat.length]);

  const sendMessage = async (text?: string) => {
    const message = (text ?? chatInput).trim();
    if (!message || !advisor) return;

    setChatInput('');
    setChat((c) => [
      ...c,
      {
        id: `m_${Date.now()}_u`,
        role: 'user',
        content: message,
        ts: Date.now(),
      },
    ]);
    setThinking(true);

    const inventoryCategories = [
      ...new Set(
        products
          .filter((p) => !p.isDeleted)
          .map((p) => p.categoryName)
          .filter(Boolean)
      ),
    ];

    const cutoff = Date.now() - 30 * 86400000;
    const salesByProduct = new Map<string, number>();
    for (const b of bills) {
      if (b.status === 'CANCELLED') continue;
      if (new Date(b.date).getTime() < cutoff) continue;
      for (const it of b.items) {
        salesByProduct.set(
          it.productId,
          (salesByProduct.get(it.productId) ?? 0) + it.quantity
        );
      }
    }
    const topSellers = [...salesByProduct.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([id]) => products.find((p) => p.id === id)?.name)
      .filter(Boolean) as string[];

    const dormantProducts = products
      .filter((p) => !p.isDeleted && !salesByProduct.has(p.id))
      .slice(0, 8)
      .map((p) => p.name);

    try {
      const answer = await askGemini(message, {
        season: advisor.season,
        weather: advisor.weather,
        upcomingFestivals: advisor.upcomingFestivals,
        inventoryCategories,
        topSellers,
        dormantProducts,
      });
      setChat((c) => [
        ...c,
        {
          id: `m_${Date.now()}_a`,
          role: 'assistant',
          content: answer,
          ts: Date.now(),
        },
      ]);
    } catch (err) {
      setChat((c) => [
        ...c,
        {
          id: `m_${Date.now()}_a`,
          role: 'assistant',
          content: `Sorry, I hit an error: ${err instanceof Error ? err.message : 'unknown'}`,
          ts: Date.now(),
        },
      ]);
    } finally {
      setThinking(false);
    }
  };

  const filteredSuggestions: ProductSuggestion[] = useMemo(() => {
    if (!advisor) return [];
    if (filterSource === 'all') return advisor.suggestions;
    return advisor.suggestions.filter((s) => s.source === filterSource);
  }, [advisor, filterSource]);

  if (loading) {
    return (
      <div className="categories ai-page">
        <div className="categories-status">Loading AI assistant…</div>
      </div>
    );
  }

  if (error || !advisor) {
    return (
      <div className="categories ai-page">
        <div className="categories-status error">
          {error ?? 'Could not initialize AI assistant.'}
        </div>
      </div>
    );
  }

  return (
    <div className="categories ai-page">
      {/* ─────────── HEADER ─────────── */}
      <div className="categories-header ai-header">
        <div className="categories-header-left">
          <div className="categories-header-icon ai-header-icon">
            <Sparkles size={28} strokeWidth={2.2} />
            <span className="ai-orb ai-orb-1" />
            <span className="ai-orb ai-orb-2" />
            <span className="ai-orb ai-orb-3" />
          </div>
          <div className="categories-header-text">
            <h1>
              AI Cosmetics Assistant
              <span className="ai-pulse-dot" />
            </h1>
            <p>
              Live insights · weather · season · festivals · stocking advice ·
              real-time store pulse
            </p>
          </div>
        </div>
        <div className="categories-stats">
          <button
            className="btn-export"
            onClick={refreshAdvisor}
            disabled={refreshing}
            title="Refresh insights"
          >
            <RefreshCw size={14} className={refreshing ? 'pd-spin' : ''} />
            {refreshing ? 'Syncing…' : 'Refresh'}
          </button>
          <button
            className="btn-export"
            onClick={() => setShowSettings(true)}
            title="AI Settings"
          >
            <Settings size={14} /> Settings
          </button>
        </div>
      </div>

      {/* ─────────── LIVE KPI BAND ─────────── */}
      <div className="ai-live-band">
        <LiveKpi
          icon={<IndianRupee size={11} />}
          label="Today's Sales"
          value={fmtINR(liveMetrics.todaySales)}
          delta={liveMetrics.yestSales > 0 ? liveMetrics.todayDelta : null}
          deltaLabel="vs yesterday"
          spark={liveMetrics.last30Sales}
        />
        <LiveKpi
          icon={<ReceiptText size={11} />}
          label="Bills Today"
          value={String(liveMetrics.todayBills)}
          delta={liveMetrics.yestBills > 0 ? liveMetrics.billsDelta : null}
          deltaLabel="vs yesterday"
        />
        <LiveKpi
          icon={<Boxes size={11} />}
          label="Units Sold Today"
          value={String(liveMetrics.todayUnits)}
        />
        <LiveKpi
          icon={<Heart size={11} />}
          label="Stock Health"
          value={`${liveMetrics.healthPercent}%`}
          deltaTone={
            liveMetrics.healthPercent >= 80
              ? 'up'
              : liveMetrics.healthPercent >= 60
              ? 'neutral'
              : 'down'
          }
          deltaText={
            liveMetrics.outCount > 0
              ? `${liveMetrics.outCount} out of stock`
              : liveMetrics.criticalCount > 0
              ? `${liveMetrics.criticalCount} critical`
              : 'All healthy'
          }
        />
      </div>

      {/* ─────────── HERO TILES ─────────── */}
      <div className="ai-hero-grid">
        <SeasonHero
          emoji={advisor.season.emoji}
          name={advisor.season.season}
          description={advisor.season.description}
          now={now}
        />

        <WeatherHero advisor={advisor} />

        <FestivalHero
          festival={advisor.upcomingFestivals[0]}
          daysAhead={
            advisor.upcomingFestivals[0]
              ? daysUntil(advisor.upcomingFestivals[0].date)
              : null
          }
        />
      </div>

      {/* ─────────── HOURLY SALES PULSE + STOCK HEALTH RING ─────────── */}
      <div className="ai-pulse-grid">
        <HourlyPulse
          buckets={liveMetrics.hourBuckets}
          currentHour={now.getHours()}
          totalToday={liveMetrics.todaySales}
        />
        <StockHealthRing metrics={liveMetrics} />
      </div>

      {/* ─────────── SMART ACTIONS ─────────── */}
      {advisor.actions.length > 0 && (
        <div className="ai-section">
          <div className="ai-section-head">
            <Lightbulb size={18} />
            <h3>Smart Actions for You</h3>
            <p>Based on your live sales and inventory data</p>
          </div>
          <div className="ai-action-grid">
            {advisor.actions.map((a) => (
              <ActionCard key={a.id} action={a} />
            ))}
          </div>
        </div>
      )}

      {/* ─────────── SUGGESTIONS + CHAT ─────────── */}
      <div className="ai-main-grid">
        <div className="ai-section ai-suggestions">
          <div className="ai-section-head">
            <ShoppingBasket size={18} />
            <h3>Cosmetics to Stock</h3>
            <p>Festival, weather and season-driven recommendations</p>
          </div>

          <div className="ai-filter-row">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'festival', label: '🎉 Festivals' },
                { id: 'weather', label: '🌦️ Weather' },
                { id: 'season', label: '🍂 Season' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                className={`ai-filter-pill ${
                  filterSource === f.id ? 'active' : ''
                }`}
                onClick={() => setFilterSource(f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="ai-suggest-list">
            {filteredSuggestions.length === 0 ? (
              <div className="categories-status">
                No suggestions for this filter.
              </div>
            ) : (
              filteredSuggestions
                .slice(0, 25)
                .map((s, idx) => <SuggestionCard key={idx} s={s} />)
            )}
          </div>
        </div>

        <div className="ai-section ai-chat">
          <div className="ai-section-head">
            <Bot size={18} />
            <h3>Ask the Assistant</h3>
            <p>
              {getGeminiKey()
                ? 'Connected to Gemini · ask anything about retail strategy'
                : 'Local advisor · add a Gemini key in Settings for richer answers'}
            </p>
          </div>

          <div className="ai-chat-window">
            {chat.map((m) => (
              <div key={m.id} className={`ai-chat-bubble role-${m.role}`}>
                <div className="ai-chat-avatar">
                  {m.role === 'assistant' ? (
                    <Bot size={14} />
                  ) : (
                    <UserIcon size={14} />
                  )}
                </div>
                <div className="ai-chat-content">{m.content}</div>
              </div>
            ))}

            {thinking && (
              <div className="ai-chat-bubble role-assistant">
                <div className="ai-chat-avatar">
                  <Bot size={14} />
                </div>
                <div className="ai-chat-content ai-thinking">
                  <span className="ai-typing-dot" />
                  <span className="ai-typing-dot" />
                  <span className="ai-typing-dot" />
                </div>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          <div className="ai-quick-row">
            {[
              'What cosmetics should I stock for upcoming festivals?',
              "What's selling in this weather?",
              'Which cosmetics are dormant in my store?',
              'Tips to boost cosmetic sales this season',
            ].map((q) => (
              <button
                key={q}
                className="ai-quick-pill"
                onClick={() => sendMessage(q)}
                disabled={thinking}
              >
                {q}
              </button>
            ))}
          </div>

          <form
            className="ai-chat-input-row"
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
          >
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Ask anything about your store…"
              disabled={thinking}
            />
            <button
              type="submit"
              disabled={thinking || !chatInput.trim()}
              className="ai-send-btn"
            >
              <Send size={16} />
            </button>
          </form>
        </div>
      </div>

      {/* ─────────── FESTIVAL ROADMAP ─────────── */}
      {advisor.upcomingFestivals.length > 0 && (
        <div className="ai-section">
          <div className="ai-section-head">
            <CalendarHeart size={18} />
            <h3>Festival Roadmap</h3>
            <p>Next 75 days · plan inventory accordingly</p>
          </div>
          <div className="ai-festival-grid">
            {advisor.upcomingFestivals.map((f) => {
              const days = daysUntil(f.date);
              const urgency = days <= 14 ? 'urgent' : days <= 30 ? 'soon' : 'far';
              return (
                <div
                  key={f.id}
                  className={`ai-festival-card urgency-${urgency}`}
                >
                  <div className="ai-festival-head">
                    <strong>{f.name}</strong>
                    <span className={`ai-festival-badge urgency-${urgency}`}>
                      {days === 0
                        ? 'Today'
                        : days === 1
                        ? 'Tomorrow'
                        : `${days} days`}
                    </span>
                  </div>
                  <span className="ai-festival-type">
                    {f.type} ·{' '}
                    {new Date(f.date).toLocaleDateString(undefined, {
                      day: '2-digit',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </span>
                  <p className="ai-festival-desc">{f.description}</p>
                  {f.products.length > 0 && (
                    <div className="ai-festival-products">
                      {f.products.slice(0, 6).map((p) => (
                        <span className="ai-festival-product" key={p}>
                          {p}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {showSettings && (
        <SettingsDrawer
          geminiKey={geminiKey}
          onChange={setGeminiKeyState}
          onClose={() => {
            saveGeminiKey(geminiKey);
            setShowSettings(false);
          }}
        />
      )}
    </div>
  );
};

export default AiAssistant;

/* ============================================================
   LIVE KPI CARD
   ============================================================ */
interface LiveKpiProps {
  icon: React.ReactNode;
  label: string;
  value: string;
  delta?: number | null;
  deltaLabel?: string;
  deltaTone?: 'up' | 'down' | 'neutral';
  deltaText?: string;
  spark?: number[];
}

const LiveKpi: React.FC<LiveKpiProps> = ({
  icon,
  label,
  value,
  delta,
  deltaLabel,
  deltaTone,
  deltaText,
  spark,
}) => {
  const tone =
    deltaTone ??
    (delta === null || delta === undefined
      ? 'neutral'
      : delta > 0
      ? 'up'
      : delta < 0
      ? 'down'
      : 'neutral');

  return (
    <div className="ai-live-card">
      <div className="ai-live-head">
        <span className="ai-live-label">
          {icon}
          {label}
        </span>
        <span className="ai-live-tick">
          <Radio size={9} />
          LIVE
        </span>
      </div>
      <div className="ai-live-value">{value}</div>
      <div className="ai-live-sub">
        {delta !== null && delta !== undefined ? (
          <span className={`ai-live-delta ${tone}`}>
            {tone === 'up' ? '▲' : tone === 'down' ? '▼' : '·'}
            {Math.abs(delta).toFixed(0)}% {deltaLabel}
          </span>
        ) : deltaText ? (
          <span className={`ai-live-delta ${tone}`}>{deltaText}</span>
        ) : (
          <span className="ai-live-delta neutral">No prior data</span>
        )}
      </div>
      {spark && spark.length > 0 && <Sparkline data={spark} />}
    </div>
  );
};

/* ============================================================
   SPARKLINE (mini SVG line chart)
   ============================================================ */
const Sparkline: React.FC<{ data: number[] }> = ({ data }) => {
  const max = Math.max(...data, 1);
  const min = 0;
  const W = 200;
  const H = 32;
  const stepX = data.length > 1 ? W / (data.length - 1) : 0;
  const yScale = (v: number) =>
    H - ((v - min) / (max - min)) * H;

  const path = data
    .map((v, i) => `${i === 0 ? 'M' : 'L'} ${i * stepX} ${yScale(v)}`)
    .join(' ');
  const areaPath =
    `M 0 ${H} ` +
    data.map((v, i) => `L ${i * stepX} ${yScale(v)}`).join(' ') +
    ` L ${(data.length - 1) * stepX} ${H} Z`;

  return (
    <svg
      className="ai-spark"
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="none"
    >
      <defs>
        <linearGradient id="sparkFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffd166" stopOpacity="0.4" />
          <stop offset="100%" stopColor="#ffd166" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={areaPath} fill="url(#sparkFill)" />
      <path
        d={path}
        fill="none"
        stroke="#ffd166"
        strokeWidth="1.5"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
};

/* ============================================================
   SEASON HERO with animated season-progress gauge
   ============================================================ */
const SeasonHero: React.FC<{
  emoji: string;
  name: string;
  description: string;
  now: Date;
}> = ({ emoji, name, description, now }) => {
  // Compute % through the year
  const start = new Date(now.getFullYear(), 0, 1).getTime();
  const end = new Date(now.getFullYear() + 1, 0, 1).getTime();
  const pct = ((now.getTime() - start) / (end - start)) * 100;
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (pct / 100) * circumference;

  return (
    <div className="ai-hero ai-hero-season">
      <div className="ai-hero-gauge">
        <svg viewBox="0 0 110 110">
          <defs>
            <linearGradient id="aiGaugeGradient" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#ffd166" />
              <stop offset="100%" stopColor="#c08518" />
            </linearGradient>
          </defs>
          <circle
            className="ai-hero-gauge-track"
            cx="55"
            cy="55"
            r={radius}
          />
          <circle
            className="ai-hero-gauge-fill"
            cx="55"
            cy="55"
            r={radius}
            strokeDasharray={circumference}
            strokeDashoffset={offset}
          />
        </svg>
        <div className="ai-hero-gauge-center">
          <span className="emoji">{emoji}</span>
          <span className="v">{Math.round(pct)}%</span>
        </div>
      </div>
      <div className="ai-hero-body">
        <span className="ai-hero-label">Current Season · Year Progress</span>
        <strong>{name}</strong>
        <span className="ai-hero-sub">{description}</span>
      </div>
    </div>
  );
};

/* ============================================================
   WEATHER HERO with temperature gauge
   ============================================================ */
const WeatherHero: React.FC<{ advisor: AiAdvisorResult }> = ({ advisor }) => {
  if (!advisor.weather) {
    return (
      <div className="ai-hero ai-hero-weather">
        <div className="ai-hero-emoji-fallback">🌐</div>
        <div className="ai-hero-body">
          <span className="ai-hero-label">Weather</span>
          <strong>Offline</strong>
          <span className="ai-hero-sub">Live weather data unavailable.</span>
        </div>
      </div>
    );
  }

  const w = advisor.weather;
  // Map temperature 0-50°C → 0-100%
  const pct = Math.max(0, Math.min(100, (w.tempC / 50) * 100));
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (pct / 100) * circumference;

  const emoji =
    w.tempC >= 30
      ? '☀️'
      : w.tempC <= 12
      ? '❄️'
      : w.weatherCode >= 51
      ? '🌧️'
      : '⛅';

  return (
    <div className="ai-hero ai-hero-weather">
      <div className="ai-hero-gauge">
        <svg viewBox="0 0 110 110">
          <defs>
            <linearGradient id="aiWeatherGradient" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#38bdf8" />
              <stop offset="100%" stopColor="#0ea5e9" />
            </linearGradient>
          </defs>
          <circle className="ai-hero-gauge-track" cx="55" cy="55" r={radius} />
          <circle
            className="ai-hero-gauge-fill"
            cx="55"
            cy="55"
            r={radius}
            stroke="url(#aiWeatherGradient)"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            style={{ filter: 'drop-shadow(0 0 8px rgba(56,189,248,0.6))' }}
          />
        </svg>
        <div className="ai-hero-gauge-center">
          <span className="emoji">{emoji}</span>
          <span className="v">{w.tempC.toFixed(0)}°</span>
        </div>
      </div>
      <div className="ai-hero-body">
        <span className="ai-hero-label">Weather · {w.city}</span>
        <strong>{w.weatherLabel}</strong>
        <span className="ai-weather-stats">
          <span>
            <Thermometer size={11} /> Feels {w.feelsLikeC.toFixed(0)}°
          </span>
          <span>
            <Droplets size={11} /> {w.humidity}%
          </span>
          <span>
            <Wind size={11} /> {w.windKph.toFixed(0)}
          </span>
        </span>
      </div>
    </div>
  );
};

/* ============================================================
   FESTIVAL HERO with countdown ring
   ============================================================ */
const FestivalHero: React.FC<{
  festival: AiAdvisorResult['upcomingFestivals'][number] | undefined;
  daysAhead: number | null;
}> = ({ festival, daysAhead }) => {
  if (!festival || daysAhead === null) {
    return (
      <div className="ai-hero ai-hero-festival">
        <div className="ai-hero-emoji-fallback">📅</div>
        <div className="ai-hero-body">
          <span className="ai-hero-label">Festivals</span>
          <strong>Quiet period</strong>
          <span className="ai-hero-sub">
            No major festivals in next 75 days.
          </span>
        </div>
      </div>
    );
  }

  // 75-day countdown ring
  const pct = Math.max(0, Math.min(100, ((75 - daysAhead) / 75) * 100));
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (pct / 100) * circumference;
  const urgencyColor =
    daysAhead <= 14 ? '#ef4444' : daysAhead <= 30 ? '#ffd166' : '#a855f7';

  return (
    <div className="ai-hero ai-hero-festival">
      <div className="ai-hero-gauge">
        <svg viewBox="0 0 110 110">
          <circle className="ai-hero-gauge-track" cx="55" cy="55" r={radius} />
          <circle
            className="ai-hero-gauge-fill"
            cx="55"
            cy="55"
            r={radius}
            stroke={urgencyColor}
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            style={{
              filter: `drop-shadow(0 0 8px ${urgencyColor})`,
            }}
          />
        </svg>
        <div className="ai-hero-gauge-center">
          <span className="emoji">🎉</span>
          <span className="v">
            {daysAhead}
            <small style={{ fontSize: '10px', color: '#b3a98c', marginLeft: '2px' }}>
              d
            </small>
          </span>
        </div>
      </div>
      <div className="ai-hero-body">
        <span className="ai-hero-label">Next Festival · {festival.type}</span>
        <strong>{festival.name}</strong>
        <span className="ai-hero-sub">
          {new Date(festival.date).toLocaleDateString(undefined, {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
          })}
        </span>
      </div>
    </div>
  );
};

/* ============================================================
   HOURLY SALES PULSE
   ============================================================ */
const HourlyPulse: React.FC<{
  buckets: number[];
  currentHour: number;
  totalToday: number;
}> = ({ buckets, currentHour, totalToday }) => {
  const max = Math.max(...buckets, 1);
  return (
    <div className="ai-hour-chart">
      <div className="ai-hour-title">
        <span>
          <Zap size={11} style={{ verticalAlign: 'middle', marginRight: 4 }} />
          Hourly Sales Pulse — Today
        </span>
        <strong>{fmtINR(totalToday)}</strong>
      </div>
      <div className="ai-hour-bars">
        {buckets.map((v, h) => {
          const heightPct = max > 0 ? (v / max) * 100 : 0;
          const isNow = h === currentHour;
          const isEmpty = v === 0;
          return (
            <div
              key={h}
              className={`ai-hour-bar ${isEmpty ? 'empty' : ''} ${isNow ? 'now' : ''}`}
              style={{ height: `${Math.max(2, heightPct)}%` }}
              title={`${h}:00 — ${fmtINR(v)}`}
            />
          );
        })}
      </div>
      <div className="ai-hour-axis">
        <span>00</span>
        <span>06</span>
        <span>12</span>
        <span>18</span>
        <span>23</span>
      </div>
    </div>
  );
};

/* ============================================================
   STOCK HEALTH RING
   ============================================================ */
interface StockHealthRingProps {
  metrics: {
    healthPercent: number;
    healthyCount: number;
    lowCount: number;
    criticalCount: number;
    outCount: number;
    totalActive: number;
  };
}

const StockHealthRing: React.FC<StockHealthRingProps> = ({ metrics }) => {
  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (metrics.healthPercent / 100) * circumference;
  const ringColor =
    metrics.healthPercent >= 80
      ? '#4caf6f'
      : metrics.healthPercent >= 60
      ? '#ffd166'
      : metrics.healthPercent >= 40
      ? '#ff9f43'
      : '#ef4444';

  return (
    <div className="ai-health-gauge">
      <div className="ai-health-title">
        <Activity
          size={11}
          style={{ verticalAlign: 'middle', marginRight: 4 }}
        />
        Inventory Health Index
      </div>
      <div className="ai-health-ring">
        <svg viewBox="0 0 140 140">
          <circle className="ai-health-bg" cx="70" cy="70" r={radius} />
          <circle
            className="ai-health-arc"
            cx="70"
            cy="70"
            r={radius}
            stroke={ringColor}
            strokeDasharray={circumference}
            strokeDashoffset={offset}
          />
        </svg>
        <div className="ai-health-center">
          <span className="v">{metrics.healthPercent}%</span>
          <span className="l">Healthy</span>
        </div>
      </div>
      <div className="ai-health-legend">
        <span>
          <i style={{ background: '#4caf6f' }} /> {metrics.healthyCount} Healthy
        </span>
        <span>
          <i style={{ background: '#ffd166' }} /> {metrics.lowCount} Low
        </span>
        <span>
          <i style={{ background: '#ff9f43' }} /> {metrics.criticalCount} Critical
        </span>
        <span>
          <i style={{ background: '#ef4444' }} /> {metrics.outCount} Out
        </span>
      </div>
    </div>
  );
};

/* ============================================================
   ACTION CARD
   ============================================================ */
const ActionCard: React.FC<{ action: AdvisorAction }> = ({ action }) => {
  const Icon =
    action.kind === 'reorder'
      ? AlertTriangle
      : action.kind === 'opportunity'
      ? TrendingUp
      : action.kind === 'risk'
      ? Boxes
      : Star;
  return (
    <div className={`ai-action-card kind-${action.kind}`}>
      <div className="ai-action-icon">
        <Icon size={18} />
      </div>
      <div className="ai-action-body">
        <strong>{action.title}</strong>
        <span>{action.body}</span>
      </div>
    </div>
  );
};

/* ============================================================
   SUGGESTION CARD
   ============================================================ */
const SuggestionCard: React.FC<{ s: ProductSuggestion }> = ({ s }) => {
  const sourceIcon =
    s.source === 'festival'
      ? '🎉'
      : s.source === 'weather'
      ? '🌦️'
      : s.source === 'season'
      ? '🍂'
      : s.source === 'sales-gap'
      ? '📈'
      : '📦';
  return (
    <div
      className={`ai-suggest-card priority-${s.priority} ${
        s.existsInInventory ? 'in-inv' : 'missing'
      }`}
    >
      <div className="ai-suggest-emoji">{sourceIcon}</div>
      <div className="ai-suggest-body">
        <div className="ai-suggest-head">
          <strong>{s.productName}</strong>
          {s.existsInInventory ? (
            <span className="ai-tag tag-inv">
              <CheckCircle2 size={11} /> in stock · {s.currentStock}
            </span>
          ) : (
            <span className="ai-tag tag-missing">
              <CircleDashed size={11} /> not stocked
            </span>
          )}
        </div>
        <span className="ai-suggest-reason">{s.reason}</span>
        {s.context && (
          <span className="ai-suggest-context">
            <ChevronRight size={11} /> {s.context}
          </span>
        )}
      </div>
      <span
        className={`ai-suggest-priority p-${s.priority}`}
        title={`Priority ${s.priority}`}
      >
        {s.priority === 1 ? 'HOT' : s.priority === 2 ? 'SOON' : 'PLAN'}
      </span>
    </div>
  );
};

/* ============================================================
   SETTINGS DRAWER
   ============================================================ */
const SettingsDrawer: React.FC<{
  geminiKey: string;
  onChange: (k: string) => void;
  onClose: () => void;
}> = ({ geminiKey, onChange, onClose }) => {
  useEscapeKey(onClose);
  return (
    <div className="modal-backdrop ai-settings-backdrop" onClick={onClose}>
      <div
        className="ai-settings-modal"
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ai-settings-head">
          <Key size={18} />
          <h3>AI Assistant Settings</h3>
          <button className="ai-close-btn" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="ai-settings-body">
          <label className="ai-settings-label">
            Gemini API Key
            <span>
              Get a free key from{' '}
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noreferrer noopener"
              >
                aistudio.google.com/apikey
              </a>
            </span>
          </label>
          <input
            type="password"
            value={geminiKey}
            onChange={(e) => onChange(e.target.value)}
            placeholder="AIza..."
            className="ai-settings-input"
            autoComplete="off"
          />

          <div className="ai-settings-note">
            <Sparkles size={12} />
            Without a key, the assistant still answers using a curated local
            knowledge base of cosmetic festivals, beauty seasons and your sales
            data. With a key, it gains open-ended chat over the same cosmetics
            context.
          </div>
        </div>

        <div className="ai-settings-foot">
          <button
            className="pd-btn pd-btn-ghost"
            onClick={() => {
              onChange('');
              onClose();
            }}
          >
            Clear Key
          </button>
          <button className="pd-btn pd-btn-primary" onClick={onClose}>
            Save
          </button>
        </div>
      </div>
    </div>
  );
};
