import { useMemo } from "react";
import type { PoolInfo, PoolRecord } from "../lib/types";
import { formatAmount } from "../lib/format";
import { currentPriceOf, formatPrice, swapPoints, tradePrice, tradeSides, type TradePoint } from "../lib/price";
import { Skeleton } from "./Skeleton";

const WIDTH = 640;
const HEIGHT = 200;
const PAD = { left: 60, right: 18, top: 16, bottom: 28 };
const PLOT_W = WIDTH - PAD.left - PAD.right;
const PLOT_H = HEIGHT - PAD.top - PAD.bottom;
const MAX_SLIPPAGE_ROWS = 5;

function formatTime(timestamp: number): string {
  return new Date(timestamp * 1000).toLocaleString("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  });
}

function deviationTone(deviation: number): "low" | "mid" | "high" {
  if (deviation < 0.5) return "low";
  if (deviation < 2) return "mid";
  return "high";
}

// 池子概览卡片里的迷你走势线
export function Sparkline({ points, height = 44 }: { points: number[]; height?: number }) {
  if (points.length < 2 || points.some((value) => !Number.isFinite(value))) return null;
  const width = 240;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || Math.max(Math.abs(max) * 0.02, 1e-9);
  const step = width / (points.length - 1);
  const coords = points
    .map((value, index) => `${(index * step).toFixed(1)},${(height - 5 - ((value - min) / span) * (height - 10)).toFixed(1)}`)
    .join(" ");
  const rising = points[points.length - 1] >= points[0];
  return (
    <svg
      className={`mini-spark ${rising ? "up" : "down"}`}
      viewBox={`0 0 ${width} ${height}`}
      width="100%"
      height={height}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <polyline points={coords} />
    </svg>
  );
}

interface PricePanelProps {
  pool: PoolInfo;
  records: PoolRecord[] | null;
}

// P1（对齐清单 1.2 / 2.1）：价格与滑点可视化 —— 近期成交价格变化 + 每笔成交价相对当前储备价的偏离
export function PricePanel({ pool, records }: PricePanelProps) {
  const points = useMemo(() => swapPoints(records, pool), [records, pool]);
  const current = currentPriceOf(pool);
  const pair = `${pool.tokenA.symbol}/${pool.tokenB.symbol}`;

  const header = (
    <div className="panel-head">
      <div>
        <h2>价格与滑点</h2>
        <p className="panel-sub">
          近期成交价格走势（1 {pool.tokenB.symbol} ≈ x {pool.tokenA.symbol}），以及每笔成交价相对当前储备价的偏离
        </p>
      </div>
      {records !== null ? <span className="muted price-count">共 {points.length} 笔成交</span> : null}
    </div>
  );

  if (records === null) {
    return (
      <section className="panel price-panel">
        {header}
        <Skeleton width="100%" height={200} radius={12} />
        <div className="price-stats">
          {[0, 1, 2, 3].map((index) => (
            <div className="price-stat" key={index}>
              <Skeleton width={64} height={12} />
              <Skeleton width={96} height={18} />
            </div>
          ))}
        </div>
      </section>
    );
  }

  if (points.length === 0) {
    return (
      <section className="panel price-panel">
        {header}
        <div className="empty-state">
          这个资金池还没有成交记录，暂时画不出价格走势。当前储备价 1 {pool.tokenB.symbol} ≈ {formatPrice(current)} {pool.tokenA.symbol}。
        </div>
      </section>
    );
  }

  const chartValues = [...points.map((point) => point.price), current].filter((value) => value > 0);
  const rawMin = Math.min(...chartValues);
  const rawMax = Math.max(...chartValues);
  const span = rawMax - rawMin || Math.max(rawMax * 0.02, 1e-9);
  const lo = Math.max(0, rawMin - span * 0.25);
  const hi = rawMax + span * 0.25;

  const chart = [...points.map((point) => ({ price: point.price, point: point as TradePoint | null })), { price: current, point: null }];
  const x = (index: number) => PAD.left + (index / (chart.length - 1)) * PLOT_W;
  const y = (value: number) => PAD.top + ((hi - value) / (hi - lo)) * PLOT_H;
  const linePoints = chart.map((item, index) => `${x(index).toFixed(1)},${y(item.price).toFixed(1)}`).join(" ");
  const areaPath = [
    `M ${x(0).toFixed(1)} ${(PAD.top + PLOT_H).toFixed(1)}`,
    ...chart.map((item, index) => `L ${x(index).toFixed(1)} ${y(item.price).toFixed(1)}`),
    `L ${x(chart.length - 1).toFixed(1)} ${(PAD.top + PLOT_H).toFixed(1)}`,
    "Z"
  ].join(" ");
  const ticks = [rawMax, (rawMax + rawMin) / 2, rawMin];
  const gradientId = `price-grad-${pool.address.slice(-8)}`;

  const first = points[0];
  const last = points[points.length - 1];
  const changePct = first.price > 0 ? ((last.price - first.price) / first.price) * 100 : 0;
  const deviationOf = (price: number) => (current > 0 ? (Math.abs(price - current) / current) * 100 : 0);
  const recent = [...points].reverse().slice(0, MAX_SLIPPAGE_ROWS);
  const maxDeviation = Math.max(...recent.map((point) => deviationOf(point.price)), 0.0001);

  const stats: { label: string; value: string; extra?: string; tone?: "up" | "down" }[] = [
    { label: "最新成交价", value: formatPrice(last.price), extra: pair },
    { label: "当前储备价", value: formatPrice(current), extra: pair },
    { label: "区间最高", value: formatPrice(rawMax), extra: pair },
    { label: "区间最低", value: formatPrice(rawMin), extra: pair },
    {
      label: "较首笔成交",
      value: `${changePct >= 0 ? "+" : ""}${changePct.toFixed(2)}%`,
      tone: changePct >= 0 ? "up" : "down"
    }
  ];

  return (
    <section className="panel price-panel rise-in">
      {header}
      <div className="price-chart-wrap">
        <svg
          className="price-svg"
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          role="img"
          aria-label={`${pair} 近期成交价格走势`}
        >
          <defs>
            <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="var(--primary)" stopOpacity="0.26" />
              <stop offset="100%" stopColor="var(--primary)" stopOpacity="0" />
            </linearGradient>
          </defs>
          {ticks.map((tick, index) => (
            <g key={index}>
              <line className="price-grid" x1={PAD.left} x2={WIDTH - PAD.right} y1={y(tick)} y2={y(tick)} />
              <text className="price-axis-label" x={PAD.left - 8} y={y(tick) + 4} textAnchor="end">
                {formatPrice(tick)}
              </text>
            </g>
          ))}
          <path className="price-area" d={areaPath} fill={`url(#${gradientId})`} />
          <polyline className="price-line" points={linePoints} />
          {chart.map((item, index) =>
            item.point ? (
              <circle
                key={`${item.point.txHash}-${index}`}
                className="price-dot"
                cx={x(index)}
                cy={y(item.price)}
                r={3.6}
              >
                <title>
                  {`${formatTime(item.point.timestamp)} · 成交价 ${formatPrice(item.price)} ${pair} · 区块 ${item.point.blockNumber}`}
                </title>
              </circle>
            ) : (
              <g key="current">
                <circle className="price-dot-halo" cx={x(index)} cy={y(item.price)} r={9} />
                <circle className="price-dot-current" cx={x(index)} cy={y(item.price)} r={4.6}>
                  <title>{`当前储备价 ${formatPrice(item.price)} ${pair}`}</title>
                </circle>
              </g>
            )
          )}
          <text className="price-axis-label" x={x(0)} y={HEIGHT - 8} textAnchor="start">
            {formatTime(first.timestamp)}
          </text>
          <text className="price-axis-label" x={WIDTH - PAD.right} y={HEIGHT - 8} textAnchor="end">
            当前
          </text>
        </svg>
      </div>

      <div className="price-stats">
        {stats.map((stat) => (
          <div className="price-stat" key={stat.label}>
            <span className="stat-label">{stat.label}</span>
            <span className={`stat-value mono${stat.tone ? ` ${stat.tone}` : ""}`}>
              {stat.value}
              {stat.extra ? <small className="price-stat-unit"> {stat.extra}</small> : null}
            </span>
          </div>
        ))}
      </div>

      <div className="slippage-block">
        <div className="slippage-title">
          <span>最近成交与滑点</span>
          <span className="muted">偏离 = |成交价 − 当前储备价| ÷ 当前储备价</span>
        </div>
        <div className="slippage-list">
          {recent.map((point, index) => {
            const sides = tradeSides(point, pool);
            const deviation = deviationOf(point.price);
            const tone = deviationTone(deviation);
            return (
              <div className="slippage-row" key={`${point.txHash}-${index}`}>
                <div className="slippage-head">
                  <span className="muted mono slippage-time">{formatTime(point.timestamp)}</span>
                  <span className="slippage-trade mono">
                    {formatAmount(sides.amountIn, sides.tokenIn.decimals, 2)} {sides.tokenIn.symbol} →{" "}
                    {formatAmount(sides.amountOut, sides.tokenOut.decimals, 2)} {sides.tokenOut.symbol}
                  </span>
                  <span className="slippage-price mono">
                    {formatPrice(tradePrice(point, pool))} {pair}
                  </span>
                  <span className={`slippage-value mono tone-${tone}`}>{deviation.toFixed(2)}%</span>
                </div>
                <div className="slippage-track">
                  <div
                    className={`slippage-fill tone-${tone}`}
                    style={{ width: `${Math.max(6, (deviation / maxDeviation) * 100)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
        <p className="price-note">
          <span className="tone-dot tone-low" /> &lt; 0.5% 正常
          <span className="tone-dot tone-mid" /> 0.5% ~ 2% 偏高
          <span className="tone-dot tone-high" /> ≥ 2% 大额冲击 · 默认滑点容差 0.5%：最少收到 = 预计输出 × 99.5%
        </p>
      </div>
    </section>
  );
}