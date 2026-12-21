import { useEffect, useId, useState } from "react";
import { api } from "../api";
import { tradeSides } from "../lib/price";
import type { PoolInfo, TokenMeta } from "../lib/types";
import { toNumberAmount } from "../lib/format";
import { TokenIcon } from "./TokenIcon";
import { useCurveProbe } from "../lib/useCurveProbe";
import { CurveProbe } from "./CurveProbe";
import { Skeleton } from "./Skeleton";
import { AnimatedNumber } from "./AnimatedNumber";

const WIDTH = 320;
const HEIGHT = 220;
const PAD_LEFT = 30;
const PAD_RIGHT = 14;
const PAD_TOP = 14;
const PAD_BOTTOM = 30;
const PLOT_WIDTH = WIDTH - PAD_LEFT - PAD_RIGHT;
const PLOT_HEIGHT = HEIGHT - PAD_TOP - PAD_BOTTOM;
const SAMPLES = 64;
const FEE_NUMERATOR = 997;
const FEE_DENOMINATOR = 1000;

interface MechanismPanelProps {
  pool?: PoolInfo;
  loading?: boolean;
  tokenIn: TokenMeta;
  tokenOut: TokenMeta;
  amountInRaw?: string;
  amountOutRaw?: string;
  replay?: boolean;
  slippage: number;
}

export function MechanismPanel({ pool, loading = false, tokenIn, tokenOut, amountInRaw, amountOutRaw, replay = false, slippage }: MechanismPanelProps) {
  const probe = useCurveProbe();
  const glassId = useId();
  const strokeId = glassId + "-stroke";
  const areaId = glassId + "-area";
  const revealId = glassId + "-reveal";
  const poolAddress = pool?.address;
  const [history, setHistory] = useState<{ address: string; data: import("../lib/types").PoolRecord[] }>();
  useEffect(() => {
    if (!poolAddress) return;
    let active = true;
    void api.getRecords(poolAddress).then((result) => {
      if (active && result.ok) setHistory({ address: poolAddress, data: result.data });
    });
    return () => { active = false; };
  }, [poolAddress]);

  const head = (
    <div className="panel-head">
      <div>
        <h2>{replay ? "成交前储备与报价" : "资金池储备"}</h2>
      </div>
    </div>
  );

  const inIsA = pool ? pool.tokenA.address === tokenIn.address : false;
  const reserveInRaw = pool ? (inIsA ? pool.reserveA : pool.reserveB) : "0";
  const reserveOutRaw = pool ? (inIsA ? pool.reserveB : pool.reserveA) : "0";
  const reserveIn = toNumberAmount(reserveInRaw, tokenIn.decimals);
  const reserveOut = toNumberAmount(reserveOutRaw, tokenOut.decimals);

  if (!pool || !(reserveIn > 0) || !(reserveOut > 0)) {
    return (
      <section className="panel mechanism-panel">
        {head}
        {loading ? (
          <div className="curve-placeholder" role="status" aria-label="正在加载资金池">
            <Skeleton width="45%" />
            <Skeleton width="100%" height={150} radius={12} />
            <Skeleton width="70%" />
          </div>
        ) : <div className="empty-state">这两个代币之间没有资金池。</div>}
      </section>
    );
  }

  const k = reserveIn * reserveOut;
  const xMin = reserveIn * 0.35;
  const xMax = Math.max(reserveIn * 2.35, reserveIn + toNumberAmount(amountInRaw ?? "0", tokenIn.decimals) * 1.15);
  const yMin = k / xMax;
  const yMax = k / xMin;

  const toX = (x: number) => PAD_LEFT + ((x - xMin) / (xMax - xMin)) * PLOT_WIDTH;
  const toY = (y: number) => PAD_TOP + ((yMax - y) / (yMax - yMin)) * PLOT_HEIGHT;

  const curve = Array.from({ length: SAMPLES }, (_, index) => {
    const x = xMin + ((xMax - xMin) * index) / (SAMPLES - 1);
    return `${toX(x).toFixed(1)},${toY(k / x).toFixed(1)}`;
  }).join(" ");

  const amountIn = amountInRaw ? toNumberAmount(amountInRaw, tokenIn.decimals) : 0;
  const hasSwap = amountIn > 0 && (amountOutRaw === undefined || BigInt(amountOutRaw) > 0n);
  const amountOut = hasSwap
    ? amountOutRaw !== undefined
      ? toNumberAmount(amountOutRaw, tokenOut.decimals)
      : (FEE_NUMERATOR * amountIn * reserveOut) / (FEE_DENOMINATOR * reserveIn + FEE_NUMERATOR * amountIn)
    : 0;
  const nextIn = reserveIn + amountIn;
  const nextOut = reserveOut - amountOut;
  const midPrice = reserveOut / reserveIn;
  const executionPrice = amountIn > 0 ? amountOut / amountIn : midPrice;
  const priceImpact = hasSwap && midPrice > 0 ? Math.abs((midPrice - executionPrice) / midPrice) * 100 : 0;
  const impactLevel = priceImpact < 1 ? "low" : priceImpact < 5 ? "mid" : "high";

  const currentX = toX(reserveIn);
  const currentY = toY(reserveOut);
  const dotX = toX(nextIn);
  const dotY = toY(nextOut);
  const baseY = HEIGHT - PAD_BOTTOM;
  const probeIn = xMin + (xMax - xMin) * probe.fraction;
  const probeOut = k / probeIn;

  const since = Date.now() - 86_400_000;
  const trades = history?.address === pool.address ? history.data.flatMap((record) => {
    const time = record.timestamp < 1e12 ? record.timestamp * 1000 : record.timestamp;
    if (record.event !== "Swapped" || !record.tokenIn || time < since) return [];
    const side = tradeSides(record, pool);
    const amount = Math.abs(toNumberAmount(side.amountIn, side.tokenIn.decimals));
    return [{ time, hash: record.txHash, incoming: side.tokenIn.address === tokenIn.address,
      volume: amount * (side.tokenIn.address === tokenOut.address ? 1 : midPrice) }];
  }).sort((a, b) => a.time - b.time) : undefined;
  const volume = trades?.reduce((total, trade) => total + trade.volume, 0);
  const depthBars = trades?.slice(-20) ?? [];
  const largestBar = Math.max(0, ...depthBars.map((trade) => trade.volume));
  const compact = new Intl.NumberFormat("zh-CN", { notation: "compact", maximumFractionDigits: 2 });
  const highlighted = Array.from({ length: SAMPLES }, (_, index) => {
    const progress = index / (SAMPLES - 1);
    const x = reserveIn + amountIn * progress;
    const y = k / x + (nextOut - k / nextIn) * progress;
    return `${toX(x)},${toY(y)}`;
  }).join(" ");

  return (
    <section className="panel mechanism-panel">
      {head}
      <div className="mechanism-pool">
        <span className="token-pair">
          <TokenIcon token={tokenIn} size={22} />
          <TokenIcon token={tokenOut} size={22} />
        </span>
        <strong>
          {tokenIn.symbol} / {tokenOut.symbol}
        </strong>
        <span className="muted">1 {tokenIn.symbol} ≈ {midPrice.toLocaleString("en-US", { maximumSignificantDigits: 5 })} {tokenOut.symbol}</span>
      </div>

      <div className="mechanism-body">
        <svg
          className="curve-chart"
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          role="img"
          aria-label="恒定乘积曲线与当前储备点，使用左右方向键读取储备量"
          tabIndex={0}
          onPointerMove={(event) => probe.move(event, PAD_LEFT, WIDTH - PAD_RIGHT, PAD_TOP, baseY)}
          onPointerDown={(event) => probe.move(event, PAD_LEFT, WIDTH - PAD_RIGHT, PAD_TOP, baseY)}
          onPointerLeave={probe.clear}
          onKeyDown={probe.key}
          onBlur={probe.clear}
          data-impact={impactLevel}
        >
          <defs>
            <clipPath id={revealId}>
              <rect className="pearl-chart-reveal" width={WIDTH} height={HEIGHT} />
            </clipPath>
            <linearGradient id={strokeId} x1="0%" y1="0%" x2="100%" y2="45%">
              <stop offset="0%" className="pearl-chart-blue" />
              <stop offset="58%" className="pearl-chart-periwinkle" />
              <stop offset="100%" className="pearl-chart-lilac" />
            </linearGradient>
            <linearGradient id={areaId} x1="0%" y1="0%" x2="72%" y2="100%">
              <stop offset="0%" stopColor="#7C9AED" stopOpacity=".28" />
              <stop offset="61%" stopColor="#ACB5F4" stopOpacity=".17" />
              <stop offset="100%" stopColor="#A0DED6" stopOpacity=".03" />
            </linearGradient>
          </defs>
          {[0.25, 0.5, 0.75, 1].map((fraction) => (
            <g key={fraction} className="chart-gridline">
              <path d={`M${PAD_LEFT} ${PAD_TOP + PLOT_HEIGHT * fraction}h${PLOT_WIDTH} M${PAD_LEFT + PLOT_WIDTH * fraction} ${PAD_TOP}v${PLOT_HEIGHT}`} />
            </g>
          ))}
          <line className="chart-axis" x1={PAD_LEFT} y1={PAD_TOP} x2={PAD_LEFT} y2={baseY} />
          <line className="chart-axis" x1={PAD_LEFT} y1={baseY} x2={WIDTH - PAD_RIGHT} y2={baseY} />
          <polygon className="pearl-curve-area" style={{ fill: "url(#" + areaId + ")" }} points={curve + " " + (WIDTH - PAD_RIGHT) + "," + baseY + " " + PAD_LEFT + "," + baseY} />
          <polyline className="chart-curve" style={{ stroke: "url(#" + strokeId + ")" }} clipPath={"url(#" + revealId + ")"} points={curve} />
          {hasSwap && <polyline className="chart-highlight" points={highlighted} />}
          <g
            className="chart-marker"
            style={{ transform: `translate(${currentX}px, ${currentY}px)` }}
          >
            <circle className="pearl-reserve-halo" r={6.5} />
            <circle className="chart-dot-current" r={3.2} />
          </g>
          <g className="chart-marker" style={{ transform: `translate(${hasSwap ? dotX : currentX}px, ${hasSwap ? dotY : currentY}px)` }}>
            {hasSwap && <circle className="chart-dot-preview" r={5} />}
          </g>
          <text className="chart-label" x={WIDTH - PAD_RIGHT} y={HEIGHT - 8} textAnchor="end">
            {tokenIn.symbol}
          </text>
          <text className="chart-label" x={PAD_LEFT + 8} y={PAD_TOP + 8}>
            {tokenOut.symbol}
          </text>
          <CurveProbe active={probe.active} x={toX(probeIn)} y={toY(probeOut)} left={PAD_LEFT} right={WIDTH - PAD_RIGHT} top={PAD_TOP} bottom={baseY}
            labels={[compact.format(probeIn) + " " + tokenIn.symbol, compact.format(probeOut) + " " + tokenOut.symbol]} />
        </svg>

        <figure className="pearl-depth-chart">
          {largestBar > 0 ? (
            <div className="pearl-depth-columns" role="img" aria-label="近 24 小时最近 20 笔以内的兑换量，从左到右按时间排列">
              {depthBars.map((trade, index) => (
                <div key={trade.hash + "-" + index} className="pearl-depth-slot">
                  <span className={trade.incoming ? "pearl-depth-bar" : "pearl-depth-bar reverse"}
                    style={{ transform: "scaleY(" + Math.max(.06, trade.volume / largestBar) + ")" }}
                    title={new Date(trade.time).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" }) + " · " + compact.format(trade.volume) + " " + tokenOut.symbol} />
                </div>
              ))}
            </div>
          ) : <div className="pearl-depth-empty">{trades ? "暂无近期兑换" : "暂无成交数据"}</div>}
          <figcaption><span>近期兑换量</span><span>{tokenIn.symbol} / {tokenOut.symbol} · {compact.format(reserveOut + reserveIn * midPrice)} {tokenOut.symbol} TVL</span></figcaption>
        </figure>

        <div className="chart-legend"><span>● {replay ? "成交前储备" : "当前储备"}</span>{hasSwap && <span>○ 预计储备</span>}</div>
        <dl className="reserve-summary">
          {[{ asset: tokenIn, amount: reserveInRaw }, { asset: tokenOut, amount: reserveOutRaw }].map(({ asset, amount }) => {
            return <div key={asset.address}><dt>{asset.symbol} 储备</dt><dd><AnimatedNumber duration={450} value={toNumberAmount(amount, asset.decimals)} format={(value) => value.toLocaleString("en-US", { maximumFractionDigits: 4 })} /></dd></div>;
          })}
        </dl>
        <dl className="pearl-metrics">
          <div><dt>24h 交易量</dt><dd>{volume === undefined ? "—" : compact.format(volume) + " " + tokenOut.symbol}</dd></div>
          <div><dt>池子 TVL</dt><dd>{compact.format(reserveOut + reserveIn * midPrice)} {tokenOut.symbol}</dd></div>
          <div><dt>滑点容差</dt><dd>{slippage}%</dd></div>
        </dl>
        <details className="mechanism-details">
          <summary>查看 AMM 机制</summary>
          <p>曲线按当前储备绘制，满足 x · y = k。每笔兑换收取 0.30% 手续费，手续费留在池内。</p>
        </details>
      </div>
    </section>
  );
}
