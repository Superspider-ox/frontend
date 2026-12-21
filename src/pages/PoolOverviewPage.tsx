import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import type { PoolInfo, PoolRecord } from "../lib/types";
import { toNumberAmount } from "../lib/format";
import { currentPriceOf, formatPrice, tradeSides } from "../lib/price";
import { useWallet } from "../context/WalletContext";
import { TokenIcon } from "../components/TokenIcon";
import { prefersReducedMotion } from "../lib/motion";
import { Skeleton } from "../components/Skeleton";
import { useCurveProbe } from "../lib/useCurveProbe";
import { CurveProbe } from "../components/CurveProbe";
import "./pool-overview.css";

const DAY_MS = 86_400_000;
const WIDTH = 640;
const HEIGHT = 270;
const LEFT = 68;
const RIGHT = 608;
const TOP = 22;
const BOTTOM = 225;
const MARKS = [0, .25, .5, .75, 1];
const formatAmount = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 2 });
const formatCompact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 });
const formatPercent = (value: number) => value.toFixed(2) + "%";

function MarketNumber({ value, format }: { value: number; format: (value: number) => string }) {
  const [display, setDisplay] = useState(() => prefersReducedMotion() ? value : 0);
  const current = useRef(display);

  useEffect(() => {
    const preference = matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    function finish() {
      cancelAnimationFrame(frame);
      current.current = value;
      setDisplay(value);
    }
    if (preference.matches) {
      finish();
      return;
    }
    const from = current.current;
    const start = performance.now();
    function tick(now: number) {
      const progress = Math.min(1, (now - start) / 600);
      current.current = from + (value - from) * (1 - Math.pow(1 - progress, 3));
      setDisplay(current.current);
      if (progress < 1) frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    preference.addEventListener("change", finish);
    return () => {
      cancelAnimationFrame(frame);
      preference.removeEventListener("change", finish);
    };
  }, [value]);

  return <span>{format(display)}</span>;
}

function PoolBackdrop() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;

    function resize() {
      if (!canvas || !ctx) return;
      const scale = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(canvas.clientWidth * scale);
      canvas.height = Math.round(canvas.clientHeight * scale);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      ctx.fillStyle = getComputedStyle(canvas).color;
    }

    function draw(time: number) {
      if (!canvas || !ctx) return;
      const { clientWidth: width, clientHeight: height } = canvas;
      ctx.clearRect(0, 0, width, height);
      for (let index = 0; index < 7; index++) {
        const phase = time / (7000 + index * 650) + index;
        const x = width * ((index * 19 + 6) % 100) / 100 + Math.sin(phase) * 32;
        const y = height * ((index * 31 + 12) % 100) / 100 + Math.cos(phase) * 25;
        ctx.globalAlpha = .045 + (index % 3) * .015;
        ctx.beginPath();
        ctx.arc(x, y, 2 + index % 3, 0, Math.PI * 2);
        ctx.fill();
      }
      frame = requestAnimationFrame(draw);
    }

    function sync() {
      cancelAnimationFrame(frame);
      resize();
      if (!motion.matches && !document.hidden) frame = requestAnimationFrame(draw);
    }

    const observer = new MutationObserver(resize);
    observer.observe(document.documentElement, { attributeFilter: ["data-theme"] });
    window.addEventListener("resize", resize);
    motion.addEventListener("change", sync);
    document.addEventListener("visibilitychange", sync);
    sync();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("resize", resize);
      motion.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);

  return <canvas className="pool-market-ambient" ref={ref} aria-hidden="true" />;
}

function ReserveCurve({ pool, a, b }: { pool: PoolInfo; a: number; b: number }) {
  const id = useId();
  const probe = useCurveProbe();
  if (a <= 0 || b <= 0) return <div className="pool-market-chart-empty">暂无可用储备</div>;

  const start = .42;
  const end = 2.25;
  const yMin = .4;
  const yMax = 2.6;
  const x = (ratio: number) => LEFT + (ratio - start) / (end - start) * (RIGHT - LEFT);
  const y = (ratio: number) => BOTTOM - (ratio - yMin) / (yMax - yMin) * (BOTTOM - TOP);
  const line = Array.from({ length: 100 }, (_, index) => {
    const fraction = start + (end - start) * index / 99;
    return (index === 0 ? "M" : "L") + x(fraction) + " " + y(1 / fraction);
  }).join(" ");
  const currentX = x(1);
  const currentY = y(1);
  const selected = start + (end - start) * probe.fraction;
  const selectedX = x(selected);
  const selectedY = y(1 / selected);
  const reserveLabel = (ratio: number) => formatAmount.format(a * ratio) + " " + pool.tokenA.symbol +
    " / " + formatAmount.format(b / ratio) + " " + pool.tokenB.symbol;

  return (
    <figure className="pool-market-chart">
      <figcaption><span>恒定乘积曲线</span><span>储备量</span></figcaption>
      <svg viewBox={"0 0 " + WIDTH + " " + HEIGHT} role="img" tabIndex={0} aria-labelledby={id}
        onPointerMove={(event) => probe.move(event, LEFT, RIGHT, TOP, BOTTOM)} onPointerLeave={probe.clear}
        onPointerDown={(event) => probe.move(event, LEFT, RIGHT, TOP, BOTTOM)}
        onKeyDown={probe.key} onBlur={probe.clear}>
        <title id={id}>恒定乘积曲线，当前储备 {reserveLabel(1)}。使用左右方向键读取曲线。</title>
        {MARKS.map((mark) => {
          const xMark = LEFT + mark * (RIGHT - LEFT);
          const yMark = BOTTOM - mark * (BOTTOM - TOP);
          return (
            <g key={mark}>
              <path className="pool-market-gridline" d={"M" + LEFT + " " + yMark + "H" + RIGHT + " M" + xMark + " " + TOP + "V" + BOTTOM} />
              <text x={LEFT - 10} y={yMark + 4} textAnchor="end">{formatCompact.format(b * (yMin + mark * (yMax - yMin)))}</text>
              <text x={xMark} y={BOTTOM + 20} textAnchor="middle">{formatCompact.format(a * (start + mark * (end - start)))}</text>
            </g>
          );
        })}
        <text x={LEFT} y={13} textAnchor="end">{pool.tokenB.symbol}</text>
        <text x={RIGHT} y={HEIGHT - 5} textAnchor="end">{pool.tokenA.symbol}</text>
        <path className="pool-market-area" d={line + " L" + RIGHT + " " + BOTTOM + " H" + LEFT + " Z"} />
        <path className="pool-market-line" pathLength={1} d={line} />
        <circle className="pool-market-halo" cx={currentX} cy={currentY} r={12} />
        <circle className="pool-market-dot" cx={currentX} cy={currentY} r={5} />
        {!probe.active && <text className="pool-market-point-label" x={currentX + 13} y={currentY - 12}>
          当前 {formatCompact.format(a)} {pool.tokenA.symbol} / {formatCompact.format(b)} {pool.tokenB.symbol}
        </text>}
        <CurveProbe active={probe.active} x={selectedX} y={selectedY} left={LEFT} right={RIGHT} top={TOP} bottom={BOTTOM}
          labels={[formatCompact.format(a * selected) + " " + pool.tokenA.symbol, formatCompact.format(b / selected) + " " + pool.tokenB.symbol]} />
      </svg>
      <div className="pool-market-chart-reading" aria-live="polite">
        <span>{!probe.active ? "当前储备" : "曲线储备"}</span>
        <strong>{reserveLabel(probe.active ? selected : 1)}</strong>
      </div>
    </figure>
  );
}

function recentVolume(records: PoolRecord[], pool: PoolInfo, price: number, since: number) {
  return records.reduce((total, record) => {
    const time = record.timestamp < 1e12 ? record.timestamp * 1000 : record.timestamp;
    if (record.event !== "Swapped" || time < since || !record.tokenIn) return total;
    const side = tradeSides(record, pool);
    return total + Math.abs(toNumberAmount(side.amountIn, side.tokenIn.decimals)) * (side.inIsA ? 1 : price);
  }, 0);
}

function PoolCard({ pool, records, connected, since, index }: {
  pool: PoolInfo;
  records?: PoolRecord[] | null;
  connected: boolean;
  since: number;
  index: number;
}) {
  const a = toNumberAmount(pool.reserveA, pool.tokenA.decimals);
  const b = toNumberAmount(pool.reserveB, pool.tokenB.decimals);
  const price = currentPriceOf(pool);
  const totalLp = BigInt(pool.totalLiquidity || "0");
  const share = totalLp > 0n ? Number(BigInt(pool.myLpAmount || "0") * 10_000n / totalLp) / 100 : 0;
  const reserveShare = a + b > 0 ? a / (a + b) * 100 : 0;
  const volume = records && price > 0 ? recentVolume(records, pool, price, since) : undefined;
  const stats = [
    { label: "TVL 总锁仓", value: price > 0 ? a + b * price : undefined },
    { label: "24h 交易量", value: volume },
    { label: "24h 手续费收入", value: volume === undefined ? undefined : volume * pool.feePercent / 100 },
    { label: "我的 LP 份额", value: connected ? share : undefined, percent: true }
  ];

  return (
    <article className="pool-market-card" style={{ "--fluid-delay": Math.min(index, 8) * 50 + "ms" } as CSSProperties}>
      <header className="pool-market-card-head">
        <h2><span className="token-pair"><TokenIcon token={pool.tokenA} size={22} /><TokenIcon token={pool.tokenB} size={22} /></span>
          {pool.tokenA.symbol} / {pool.tokenB.symbol}
        </h2>
        <Link to={"/pool/" + pool.address}>池子详情 <span aria-hidden="true">↗</span></Link>
      </header>
      <div className="pool-market-price">
        <strong><MarketNumber value={price} format={formatPrice} /></strong>
        <span>{pool.tokenA.symbol} / {pool.tokenB.symbol}</span>
      </div>
      <ReserveCurve pool={pool} a={a} b={b} />
      <dl className="pool-market-stats">
        {stats.map(({ label, value, percent }) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value === undefined ? "—" : (
              <MarketNumber value={value}
                format={percent ? formatPercent : formatCompact.format} />
            )}</dd>
            <span className="pool-market-unit">{percent ? (connected ? "占 LP 总量" : "未连接钱包") : pool.tokenA.symbol + " 计价"}</span>
          </div>
        ))}
      </dl>
      <div className="pool-market-reserves">
        <div className="pool-market-reserve-title"><span>储备占比</span><span>按代币数量</span></div>
        <div className="pool-market-reserve-track" aria-hidden="true">
          {a + b > 0 && <><span style={{ width: reserveShare + "%", backgroundColor: pool.tokenA.color }} />
          <span style={{ width: 100 - reserveShare + "%", backgroundColor: pool.tokenB.color }} /></>}
        </div>
        <div className="pool-market-reserve-labels">
          <span>{pool.tokenA.symbol} <strong>{a + b > 0 ? formatPercent(reserveShare) : "—"}</strong></span>
          <span>{pool.tokenB.symbol} <strong>{a + b > 0 ? formatPercent(100 - reserveShare) : "—"}</strong></span>
        </div>
      </div>
    </article>
  );
}

export function PoolOverviewPage() {
  const { address } = useWallet();
  const [pools, setPools] = useState<PoolInfo[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [records, setRecords] = useState<Record<string, PoolRecord[] | null>>({});
  const [since, setSince] = useState(() => Date.now() - DAY_MS);

  useEffect(() => {
    let cancelled = false;
    setFailed(false);
    void api.getPool(address ?? undefined).then((res) => {
      if (cancelled) return;
      if (res.ok) setPools(res.data);
      else setFailed(true);
    });
    return () => { cancelled = true; };
  }, [address]);

  useEffect(() => {
    if (!pools) return;
    let cancelled = false;
    void Promise.all(pools.map(async (pool) => {
      const result = await api.getRecords(pool.address);
      return [pool.address, result.ok ? result.data : null] as const;
    })).then((entries) => {
      if (!cancelled) {
        setRecords(Object.fromEntries(entries));
        setSince(Date.now() - DAY_MS);
      }
    });
    return () => { cancelled = true; };
  }, [pools]);

  return (
    <section className="pool-market">
      <PoolBackdrop />
      <header className="pool-market-heading">
        <h1>池子概览</h1>
        {pools && <span>{pools.length} 个资金池</span>}
      </header>
      {failed ? <div className="empty-state">池子列表加载失败，请稍后刷新重试。</div> :
        pools === null ? <div className="pool-market-card" role="status" aria-label="正在加载池子"><Skeleton width="100%" height={210} /></div> :
        pools.length === 0 ? <div className="empty-state">暂无资金池。</div> :
        <>
          <div className="pool-market-grid">
            {pools.map((pool, index) => <PoolCard key={pool.address} index={index} pool={pool} records={records[pool.address]} since={since} connected={Boolean(address)} />)}
          </div>
          <p className="pool-market-note">24h 指标根据接口返回的近 24 小时成交记录估算，按当前储备价统一计价。储备占比按两种代币的数量计算。</p>
        </>}
    </section>
  );
}
