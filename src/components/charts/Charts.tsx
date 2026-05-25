/* ===========================================
   Responsive Pure-SVG charts (no external deps).
   - Uses ResizeObserver via useResponsiveWidth so SVGs draw at real pixel
     dimensions and text never gets stretched.
   - LineAreaChart  : sales trend
   - BarChart       : horizontal bars (top products)
   - VerticalBarChart : grouped vertical bars
   - SingleCategoryBarChart : single hero bar
   - DonutChart / PieChart : circular distributions
   =========================================== */

import React from 'react';
import { useResponsiveWidth } from '../../hooks/useResponsiveWidth';

export interface XYPoint {
  label: string;
  value: number;
  meta?: string;
}

const MONEY = (n: number) => '₹' + Math.round(n).toLocaleString('en-IN');

const DEFAULT_COLORS = [
  '#c08518', // Gold
  '#e8a830', // Light Gold
  '#ffc857', // Yellow Gold
  '#7b9e3e', // Olive Green
  '#3b82f6', // Blue
  '#a855f7', // Purple
  '#ef4444', // Red
  '#0ea5e9', // Sky Blue
  '#f59e0b', // Amber
  '#10b981', // Emerald
  '#8b5cf6', // Violet
  '#f97316', // Orange
];

/* ──────────── Line / Area chart ──────────── */
interface LineAreaProps {
  data: XYPoint[];
  height?: number;
  color?: string;
  formatY?: (n: number) => string;
}

export const LineAreaChart: React.FC<LineAreaProps> = ({
  data,
  height = 260,
  color = '#c08518',
  formatY = MONEY,
}) => {
  const [ref, W] = useResponsiveWidth<HTMLDivElement>(720);

  if (data.length === 0) {
    return (
      <div ref={ref} className="chart-empty" style={{ height }}>
        <div className="chart-empty-content">
          <div className="chart-empty-icon">📊</div>
          <div>No data for the selected period</div>
        </div>
      </div>
    );
  }

  const H = height;
  const PAD_L = 64;
  const PAD_R = 24;
  const PAD_T = 20;
  const PAD_B = 36;

  const innerW = Math.max(0, W - PAD_L - PAD_R);
  const innerH = H - PAD_T - PAD_B;

  const max = Math.max(...data.map((d) => d.value), 1);
  const stepX = data.length > 1 ? innerW / (data.length - 1) : 0;
  const yScale = (v: number) => PAD_T + innerH - (v / max) * innerH;

  const points = data.map((d, i) => ({
    x: PAD_L + i * stepX,
    y: yScale(d.value),
    d,
  }));

  const pathLine = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`)
    .join(' ');

  const pathArea =
    points.length > 0
      ? `M ${points[0].x} ${PAD_T + innerH} ` +
        points.map((p) => `L ${p.x} ${p.y}`).join(' ') +
        ` L ${points[points.length - 1].x} ${PAD_T + innerH} Z`
      : '';

  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => max * t);

  return (
    <div ref={ref} className="chart-container">
      <svg
        className="chart-svg enhanced-chart"
        width={W}
        height={H}
        viewBox={`0 0 ${W} ${H}`}
      >
        <defs>
          <linearGradient id="la-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.45" />
            <stop offset="60%" stopColor={color} stopOpacity="0.15" />
            <stop offset="100%" stopColor={color} stopOpacity="0.02" />
          </linearGradient>
          <filter id="la-glow" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="2" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* horizontal grid + Y labels */}
        {ticks.map((t, i) => {
          const y = yScale(t);
          return (
            <g key={i}>
              <line
                x1={PAD_L}
                x2={W - PAD_R}
                y1={y}
                y2={y}
                stroke={i === 0 ? '#d0d4da' : '#eef0f3'}
                strokeWidth={i === 0 ? 1.25 : 1}
                strokeDasharray={i === 0 ? 'none' : '3 4'}
              />
              <text
                x={PAD_L - 10}
                y={y + 4}
                fontSize="11"
                textAnchor="end"
                fill="#6b7280"
                fontWeight="600"
              >
                {formatY(t)}
              </text>
            </g>
          );
        })}

        {/* area + line */}
        <path d={pathArea} fill="url(#la-fill)" />
        <path
          d={pathLine}
          fill="none"
          stroke={color}
          strokeWidth="2.5"
          strokeLinejoin="round"
          strokeLinecap="round"
          filter="url(#la-glow)"
        />

        {/* points */}
        {points.map((p, i) => (
          <g key={i}>
            <circle cx={p.x} cy={p.y} r="5" fill="#fff" stroke={color} strokeWidth="2.5" />
            <circle cx={p.x} cy={p.y} r="2" fill={color} />
            <title>
              {p.d.label}: {formatY(p.d.value)}
              {p.d.meta ? `\n${p.d.meta}` : ''}
            </title>
          </g>
        ))}

        {/* x-axis labels (skip when crowded) */}
        {data.map((d, i) => {
          const total = data.length;
          const stride = Math.max(1, Math.ceil(total / Math.max(4, Math.floor(W / 110))));
          if (i % stride !== 0 && i !== total - 1) return null;
          const x = PAD_L + i * stepX;
          return (
            <text
              key={i}
              x={x}
              y={H - 12}
              fontSize="11"
              textAnchor="middle"
              fill="#6b7280"
              fontWeight="600"
            >
              {d.label}
            </text>
          );
        })}
      </svg>
    </div>
  );
};

/* ──────────── Horizontal bar chart ──────────── */
interface BarProps {
  data: XYPoint[];
  height?: number;
  color?: string;
  formatX?: (n: number) => string;
}

export const BarChart: React.FC<BarProps> = ({
  data,
  color = '#c08518',
  formatX = (n) => n.toLocaleString('en-IN'),
}) => {
  const [ref, W] = useResponsiveWidth<HTMLDivElement>(640);

  if (data.length === 0) {
    return (
      <div ref={ref} className="chart-empty" style={{ height: 200 }}>
        <div className="chart-empty-content">
          <div className="chart-empty-icon">📊</div>
          <div>No data for the selected period</div>
        </div>
      </div>
    );
  }

  // Adapt the left-label column to width: ~28% of width, bounded.
  const PAD_L = Math.max(120, Math.min(220, Math.round(W * 0.28)));
  // Reserve right side for the % column so it never collides with the value.
  const PCT_W = 52; // dedicated lane for "100%"
  const VAL_GAP = 8; // space between bar end and value text
  const PAD_R = PCT_W + 12;
  const PAD_T = 8;
  const ROW_H = 38;

  const innerW = Math.max(40, W - PAD_L - PAD_R);
  const fullH = PAD_T + data.length * ROW_H + 8;

  const max = Math.max(...data.map((d) => d.value), 1);
  const colorId = `bar-grad-${color.replace('#', '')}`;

  return (
    <div ref={ref} className="chart-container">
      <svg
        className="chart-svg enhanced-bar-chart"
        width={W}
        height={fullH}
        viewBox={`0 0 ${W} ${fullH}`}
      >
        <defs>
          <linearGradient id={colorId} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor={color} stopOpacity="1" />
            <stop offset="100%" stopColor={color} stopOpacity="0.78" />
          </linearGradient>
          <filter id="bar-shadow" x="-10%" y="-30%" width="130%" height="160%">
            <feDropShadow dx="0" dy="1" stdDeviation="1.4" floodColor="#000" floodOpacity="0.10" />
          </filter>
        </defs>

        {data.map((d, i) => {
          const y = PAD_T + i * ROW_H;
          const w = (d.value / max) * innerW;
          const barH = ROW_H - 16;
          const radius = Math.min(barH / 2, 8);
          const valStr = formatX(d.value);
          // Approximate text width (chars × ~6.5 + small buffer).
          const valTextW = valStr.length * 6.5 + 4;
          // If the value label fits in the empty area to the right of the bar,
          // place it outside; otherwise tuck it inside the bar (white text).
          const valOutsideX = PAD_L + Math.max(4, w) + VAL_GAP;
          const valOutsideFits = valOutsideX + valTextW <= PAD_L + innerW;
          const valInside = !valOutsideFits;
          const valX = valInside
            ? PAD_L + Math.max(4, w) - VAL_GAP
            : valOutsideX;

          return (
            <g key={i} className="bar-group">
              {/* track */}
              <rect
                x={PAD_L}
                y={y + 8}
                width={innerW}
                height={barH}
                rx={radius}
                fill="#f4f4f4"
              />
              {/* bar */}
              <rect
                x={PAD_L}
                y={y + 8}
                width={Math.max(4, w)}
                height={barH}
                rx={radius}
                fill={`url(#${colorId})`}
                filter="url(#bar-shadow)"
                className="chart-bar"
              >
                <title>
                  {d.label}: {formatX(d.value)}
                  {d.meta ? `\n${d.meta}` : ''}
                </title>
              </rect>

              {/* label */}
              <text
                x={PAD_L - 12}
                y={y + ROW_H / 2 + 4}
                fontSize="12"
                textAnchor="end"
                fill="#1f2937"
                fontWeight="700"
              >
                {d.label.length > 26 ? d.label.slice(0, 24) + '…' : d.label}
              </text>

              {/* value */}
              <text
                x={valX}
                y={y + ROW_H / 2 + 4}
                fontSize="11"
                textAnchor={valInside ? 'end' : 'start'}
                fill={valInside ? '#fff' : '#374151'}
                fontWeight="700"
              >
                {valStr}
              </text>

              {/* percent (always in its own lane on the right) */}
              <text
                x={W - 8}
                y={y + ROW_H / 2 + 4}
                fontSize="11"
                textAnchor="end"
                fill={color}
                fontWeight="800"
              >
                {Math.round((d.value / max) * 100)}%
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};

/* ──────────── Vertical bar chart (grouped) ──────────── */
interface VerticalBarProps {
  data: XYPoint[];
  height?: number;
  color?: string;
  formatY?: (n: number) => string;
}

export const VerticalBarChart: React.FC<VerticalBarProps> = ({
  data,
  height = 300,
  formatY = MONEY,
}) => {
  const [ref, W] = useResponsiveWidth<HTMLDivElement>(640);

  if (data.length === 0) {
    return (
      <div ref={ref} className="chart-empty" style={{ height }}>
        <div className="chart-empty-content">
          <div className="chart-empty-icon">📊</div>
          <div>No data for the selected period</div>
        </div>
      </div>
    );
  }

  const H = height;
  const PAD_L = 64;
  const PAD_R = 16;
  const PAD_T = 30;
  const PAD_B = 50;

  const innerW = Math.max(40, W - PAD_L - PAD_R);
  const innerH = H - PAD_T - PAD_B;

  const max = Math.max(...data.map((d) => d.value), 1);
  const slot = innerW / data.length;
  const barW = Math.max(18, Math.min(60, slot * 0.6));

  const yScale = (v: number) => PAD_T + innerH - (v / max) * innerH;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => max * t);

  return (
    <div ref={ref} className="chart-container">
      <svg className="chart-svg vertical-bar-chart" width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
        <defs>
          <linearGradient id="vbar-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#fbbf24" />
            <stop offset="55%" stopColor="#f59e0b" />
            <stop offset="100%" stopColor="#d97706" />
          </linearGradient>
          <filter id="vbar-shadow" x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow dx="0" dy="2" stdDeviation="2" floodColor="#000" floodOpacity="0.15" />
          </filter>
        </defs>

        {ticks.map((t, i) => {
          const y = yScale(t);
          return (
            <g key={i}>
              <line
                x1={PAD_L}
                x2={W - PAD_R}
                y1={y}
                y2={y}
                stroke={i === 0 ? '#d0d4da' : '#eef0f3'}
                strokeDasharray={i === 0 ? 'none' : '3 4'}
              />
              <text x={PAD_L - 10} y={y + 4} fontSize="11" textAnchor="end" fill="#6b7280" fontWeight="600">
                {formatY(t)}
              </text>
            </g>
          );
        })}

        {data.map((d, i) => {
          const x = PAD_L + i * slot + (slot - barW) / 2;
          const barHeight = (d.value / max) * innerH;
          const y = PAD_T + innerH - barHeight;
          return (
            <g key={i} className="vertical-bar-group">
              <rect
                x={x}
                y={y}
                width={barW}
                height={Math.max(2, barHeight)}
                rx="6"
                fill="url(#vbar-grad)"
                filter="url(#vbar-shadow)"
                className="vertical-bar"
              >
                <title>
                  {d.label}: {formatY(d.value)}
                  {d.meta ? `\n${d.meta}` : ''}
                </title>
              </rect>
              <text x={x + barW / 2} y={y - 8} fontSize="11" textAnchor="middle" fill="#374151" fontWeight="700">
                {formatY(d.value)}
              </text>
              <text x={x + barW / 2} y={H - 18} fontSize="11" textAnchor="middle" fill="#6b7280" fontWeight="600">
                {d.label.length > 12 ? d.label.slice(0, 10) + '…' : d.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};

/* ──────────── Single Category bar chart (hero) ──────────── */
interface SingleBarProps {
  data: XYPoint[];
  height?: number;
  formatY?: (n: number) => string;
}

export const SingleCategoryBarChart: React.FC<SingleBarProps> = ({
  data,
  height = 260,
  formatY = MONEY,
}) => {
  const [ref, W] = useResponsiveWidth<HTMLDivElement>(360);

  if (data.length === 0) {
    return (
      <div ref={ref} className="chart-empty" style={{ height }}>
        <div className="chart-empty-content">
          <div className="chart-empty-icon">📊</div>
          <div>No data available</div>
        </div>
      </div>
    );
  }

  const top = data[0];
  const max = Math.max(...data.map((d) => d.value), 1);

  const H = height;
  const PAD_L = 64;
  const PAD_R = 24;
  const PAD_T = 36;
  const PAD_B = 50;

  const innerW = Math.max(40, W - PAD_L - PAD_R);
  const innerH = H - PAD_T - PAD_B;
  const barW = Math.min(90, innerW * 0.35);

  const yScale = (v: number) => PAD_T + innerH - (v / max) * innerH;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => max * t);

  const bx = PAD_L + (innerW - barW) / 2;
  const bh = (top.value / max) * innerH;
  const by = PAD_T + innerH - bh;

  return (
    <div ref={ref} className="chart-container">
      <svg className="chart-svg single-bar-chart" width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
        <defs>
          <linearGradient id="sbar-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#fbbf24" />
            <stop offset="40%" stopColor="#f59e0b" />
            <stop offset="100%" stopColor="#b45309" />
          </linearGradient>
          <filter id="sbar-shadow" x="-30%" y="-30%" width="160%" height="160%">
            <feDropShadow dx="0" dy="3" stdDeviation="3" floodColor="#000" floodOpacity="0.18" />
          </filter>
        </defs>

        {ticks.map((t, i) => {
          const y = yScale(t);
          return (
            <g key={i}>
              <line
                x1={PAD_L}
                x2={W - PAD_R}
                y1={y}
                y2={y}
                stroke={i === 0 ? '#d0d4da' : '#eef0f3'}
                strokeDasharray={i === 0 ? 'none' : '3 4'}
              />
              <text x={PAD_L - 10} y={y + 4} fontSize="11" textAnchor="end" fill="#6b7280" fontWeight="600">
                {formatY(t)}
              </text>
            </g>
          );
        })}

        <g className="single-bar-group">
          <rect
            x={bx}
            y={by}
            width={barW}
            height={Math.max(4, bh)}
            rx="8"
            fill="url(#sbar-grad)"
            filter="url(#sbar-shadow)"
            className="single-category-bar"
          >
            <title>{top.label}: {formatY(top.value)}</title>
          </rect>
          <text x={bx + barW / 2} y={by - 12} fontSize="13" textAnchor="middle" fill="#374151" fontWeight="800">
            {formatY(top.value)}
          </text>
          <text x={bx + barW / 2} y={H - 18} fontSize="12" textAnchor="middle" fill="#374151" fontWeight="700">
            {top.label}
          </text>
        </g>
      </svg>
    </div>
  );
};

/* ──────────── Donut chart ──────────── */
interface DonutProps {
  data: XYPoint[];
  size?: number;
  colors?: string[];
  centerLabel?: string;
  centerValue?: string;
}

export const DonutChart: React.FC<DonutProps> = ({
  data,
  size = 220,
  colors = DEFAULT_COLORS,
  centerLabel,
  centerValue,
}) => {
  const total = data.reduce((s, d) => s + d.value, 0);
  if (total === 0) {
    return (
      <div className="chart-empty" style={{ height: size }}>
        <div className="chart-empty-content">
          <div className="chart-empty-icon">🍩</div>
          <div>No data</div>
        </div>
      </div>
    );
  }
  const cx = size / 2;
  const cy = size / 2;
  const r = size / 2 - 10;
  const ir = r - 28;

  let cumulative = 0;
  const segments = data.map((d, i) => {
    const startAngle = (cumulative / total) * Math.PI * 2 - Math.PI / 2;
    cumulative += d.value;
    const endAngle = (cumulative / total) * Math.PI * 2 - Math.PI / 2;

    const x1 = cx + Math.cos(startAngle) * r;
    const y1 = cy + Math.sin(startAngle) * r;
    const x2 = cx + Math.cos(endAngle) * r;
    const y2 = cy + Math.sin(endAngle) * r;
    const xi1 = cx + Math.cos(startAngle) * ir;
    const yi1 = cy + Math.sin(startAngle) * ir;
    const xi2 = cx + Math.cos(endAngle) * ir;
    const yi2 = cy + Math.sin(endAngle) * ir;
    const large = endAngle - startAngle > Math.PI ? 1 : 0;
    return {
      d: `M ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2} L ${xi2} ${yi2} A ${ir} ${ir} 0 ${large} 0 ${xi1} ${yi1} Z`,
      color: colors[i % colors.length],
      label: d.label,
      value: d.value,
      pct: ((d.value / total) * 100).toFixed(1),
    };
  });

  return (
    <div className="donut-wrap enhanced-donut">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="donut-svg">
        <defs>
          <filter id="donut-shadow" x="-50%" y="-50%" width="200%" height="200%">
            <feDropShadow dx="0" dy="2" stdDeviation="2" floodColor="#000" floodOpacity="0.10" />
          </filter>
        </defs>

        {segments.map((s, i) => (
          <g key={i} className="donut-segment">
            <path d={s.d} fill={s.color} filter="url(#donut-shadow)">
              <title>
                {s.label}: {s.value.toLocaleString('en-IN')} ({s.pct}%)
              </title>
            </path>
          </g>
        ))}

        {(centerLabel || centerValue) && (
          <g className="donut-center">
            <circle cx={cx} cy={cy} r={ir - 4} fill="#fff" stroke="#f1f5f9" strokeWidth="2" />
            {centerValue && (
              <text x={cx} y={cy - 4} textAnchor="middle" fontSize="18" fontWeight="900" fill="#1a202c">
                {centerValue}
              </text>
            )}
            {centerLabel && (
              <text x={cx} y={cy + 16} textAnchor="middle" fontSize="11" fontWeight="700" fill="#718096">
                {centerLabel}
              </text>
            )}
          </g>
        )}
      </svg>

      <div className="donut-legend enhanced-legend">
        {segments.map((s, i) => (
          <div className="donut-legend-row" key={i}>
            <span
              className="donut-dot enhanced-dot"
              style={{ background: `linear-gradient(135deg, ${s.color}, ${s.color}dd)`, boxShadow: `0 2px 4px ${s.color}40` }}
            />
            <span className="donut-legend-label">{s.label}</span>
            <span className="donut-legend-value">{s.pct}%</span>
          </div>
        ))}
      </div>
    </div>
  );
};

/* ──────────── Pie Chart ──────────── */
interface PieChartProps {
  data: XYPoint[];
  size?: number;
  colors?: string[];
  showLabels?: boolean;
  showPercentages?: boolean;
}

export const PieChart: React.FC<PieChartProps> = ({
  data,
  size = 240,
  colors = DEFAULT_COLORS,
  showLabels = true,
  showPercentages = true,
}) => {
  const total = data.reduce((s, d) => s + d.value, 0);
  if (total === 0) {
    return (
      <div className="chart-empty" style={{ height: size }}>
        <div className="chart-empty-content">
          <div className="chart-empty-icon">🥧</div>
          <div>No data available</div>
        </div>
      </div>
    );
  }

  const cx = size / 2;
  const cy = size / 2;
  const r = size / 2 - 16;

  // Special case: a single non-zero segment should render as a full circle,
  // not an empty arc (start angle == end angle would collapse the path).
  const nonZero = data.filter((d) => d.value > 0);
  if (nonZero.length === 1) {
    const only = nonZero[0];
    const color = colors[0];
    return (
      <div className="pie-chart-container">
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="pie-chart-svg">
          <defs>
            <radialGradient id="pie-grad-solo" cx="30%" cy="30%">
              <stop offset="0%" stopColor={color} stopOpacity="1" />
              <stop offset="100%" stopColor={color} stopOpacity="0.82" />
            </radialGradient>
            <filter id="pie-shadow-solo" x="-50%" y="-50%" width="200%" height="200%">
              <feDropShadow dx="0" dy="2" stdDeviation="2" floodColor="#000" floodOpacity="0.15" />
            </filter>
          </defs>
          <circle
            cx={cx}
            cy={cy}
            r={r}
            fill="url(#pie-grad-solo)"
            stroke="#fff"
            strokeWidth="2"
            filter="url(#pie-shadow-solo)"
            className="pie-slice"
          >
            <title>
              {only.label}: {only.value.toLocaleString('en-IN')} (100%)
            </title>
          </circle>
          {showLabels && (
            <g className="pie-label">
              {showPercentages && (
                <text x={cx} y={cy - 2} textAnchor="middle" fontSize="16" fontWeight="800" fill="#fff">
                  100%
                </text>
              )}
              <text x={cx} y={cy + 16} textAnchor="middle" fontSize="11" fontWeight="600" fill="#fff">
                {only.label.length > 12 ? only.label.slice(0, 10) + '…' : only.label}
              </text>
            </g>
          )}
        </svg>

        <div className="pie-legend">
          <div className="pie-legend-item">
            <div className="pie-legend-color" style={{ backgroundColor: color }} />
            <span className="pie-legend-label">{only.label}</span>
            <span className="pie-legend-value">100.0%</span>
          </div>
        </div>
      </div>
    );
  }

  let cumulative = 0;
  const segments = data.map((d, i) => {
    const startAngle = (cumulative / total) * Math.PI * 2 - Math.PI / 2;
    cumulative += d.value;
    const endAngle = (cumulative / total) * Math.PI * 2 - Math.PI / 2;

    const x1 = cx + Math.cos(startAngle) * r;
    const y1 = cy + Math.sin(startAngle) * r;
    const x2 = cx + Math.cos(endAngle) * r;
    const y2 = cy + Math.sin(endAngle) * r;

    const large = endAngle - startAngle > Math.PI ? 1 : 0;
    const path = `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2} Z`;

    const midAngle = (startAngle + endAngle) / 2;
    const labelR = r * 0.65;
    const labelX = cx + Math.cos(midAngle) * labelR;
    const labelY = cy + Math.sin(midAngle) * labelR;

    return {
      path,
      color: colors[i % colors.length],
      label: d.label,
      value: d.value,
      pct: ((d.value / total) * 100).toFixed(1),
      labelX,
      labelY,
    };
  });

  return (
    <div className="pie-chart-container">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="pie-chart-svg">
        <defs>
          {segments.map((s, i) => (
            <radialGradient key={i} id={`pie-grad-${i}`} cx="30%" cy="30%">
              <stop offset="0%" stopColor={s.color} stopOpacity="1" />
              <stop offset="100%" stopColor={s.color} stopOpacity="0.82" />
            </radialGradient>
          ))}
          <filter id="pie-shadow" x="-50%" y="-50%" width="200%" height="200%">
            <feDropShadow dx="0" dy="2" stdDeviation="2" floodColor="#000" floodOpacity="0.15" />
          </filter>
        </defs>

        {segments.map((s, i) => (
          <g key={i} className="pie-segment">
            <path
              d={s.path}
              fill={`url(#pie-grad-${i})`}
              stroke="#fff"
              strokeWidth="2"
              filter="url(#pie-shadow)"
              className="pie-slice"
            >
              <title>
                {s.label}: {s.value.toLocaleString('en-IN')} ({s.pct}%)
              </title>
            </path>
            {showLabels && parseFloat(s.pct) > 5 && (
              <g className="pie-label">
                {showPercentages && (
                  <text x={s.labelX} y={s.labelY - 2} textAnchor="middle" fontSize="11" fontWeight="700" fill="#fff">
                    {s.pct}%
                  </text>
                )}
                <text x={s.labelX} y={s.labelY + 12} textAnchor="middle" fontSize="9" fontWeight="600" fill="#fff">
                  {s.label.length > 8 ? s.label.slice(0, 6) + '…' : s.label}
                </text>
              </g>
            )}
          </g>
        ))}
      </svg>

      <div className="pie-legend">
        {segments.map((s, i) => (
          <div className="pie-legend-item" key={i}>
            <div className="pie-legend-color" style={{ backgroundColor: s.color }} />
            <span className="pie-legend-label">{s.label}</span>
            <span className="pie-legend-value">{s.pct}%</span>
          </div>
        ))}
      </div>
    </div>
  );
};
