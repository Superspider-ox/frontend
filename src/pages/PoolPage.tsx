import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../api";
import type { PoolInfo, PoolRecord, RecordEvent } from "../lib/types";
import { formatAmount, shortenAddress, toNumberAmount, trimNumber } from "../lib/format";
import { TokenIcon } from "../components/TokenIcon";
import { Skeleton } from "../components/Skeleton";
import { AnimatedNumber } from "../components/AnimatedNumber";
import { PricePanel } from "../components/PriceChart";
import { ArrowLeftIcon, ArrowRightIcon } from "../components/Icons";
import { tradeSides } from "../lib/price";
import { useWallet } from "../context/WalletContext";

const IL_PRESETS = [-50, -25, 0, 50, 100, 200];
const LP_DECIMALS = 18;

const EVENT_LABELS: Record<RecordEvent, string> = {
  Transfer: "转账",
  Approval: "授权",
  LiquidityAdded: "添加流动性",
  LiquidityRemoved: "移除流动性",
  Swapped: "兑换"
};

function priceOf(pool: PoolInfo): { aInB: number; bInA: number } {
  const reserveANum = toNumberAmount(pool.reserveA, pool.tokenA.decimals);
  const reserveBNum = toNumberAmount(pool.reserveB, pool.tokenB.decimals);
  return {
    aInB: reserveBNum > 0 ? reserveANum / reserveBNum : 0,
    bInA: reserveANum > 0 ? reserveBNum / reserveANum : 0
  };
}

function formatTime(timestamp: number): string {
  return new Date(timestamp * 1000).toLocaleString("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  });
}

// amountA / amountB 按池子资产顺序记账，Swapped 的进出方向由 tokenIn / tokenOut 区分
function recordAmount(record: PoolRecord, pool: PoolInfo): string {
  if (record.event === "Swapped") {
    const sides = tradeSides(record, pool);
    return `-${formatAmount(sides.amountIn, sides.tokenIn.decimals, 2)} ${sides.tokenIn.symbol} → +${formatAmount(sides.amountOut, sides.tokenOut.decimals, 2)} ${sides.tokenOut.symbol}`;
  }
  const sign = record.event === "LiquidityAdded" ? "+" : "−";
  return `${sign}${formatAmount(record.amountA, pool.tokenA.decimals, 2)} ${pool.tokenA.symbol} · ${sign}${formatAmount(record.amountB, pool.tokenB.decimals, 2)} ${pool.tokenB.symbol}`;
}

export function PoolPage() {
  const { poolAddress } = useParams();
  const { address } = useWallet();
  const [pools, setPools] = useState<PoolInfo[] | null>(null);
  const [records, setRecords] = useState<PoolRecord[] | null>(null);
  const [ilChange, setIlChange] = useState(-25);

  useEffect(() => {
    void api.getPool(address ?? undefined).then((res) => {
      if (res.ok) setPools(res.data);
    });
  }, [address]);

  const pool = pools ? (poolAddress ? (pools.find((item) => item.address === poolAddress) ?? null) : (pools[0] ?? null)) : undefined;
  const poolKey = pool?.address;

  useEffect(() => {
    setRecords(null);
    if (!poolKey) return;
    let cancelled = false;
    void api.getRecords(poolKey).then((res) => {
      if (!cancelled && res.ok) setRecords(res.data);
    });
    return () => {
      cancelled = true;
    };
  }, [poolKey]);

  const backLink = (
    <Link className="back-link" to="/pool">
      <ArrowLeftIcon size={14} />
      返回池子概览
    </Link>
  );

  if (pool === undefined) {
    return (
      <div className="pool-detail rise-in">
        {backLink}
        <Skeleton width={140} height={14} />
        <Skeleton width="40%" height={30} />
        <Skeleton width="100%" height={240} />
      </div>
    );
  }

  if (pool === null) {
    return (
      <div className="pool-detail rise-in">
        {backLink}
        <div className="panel">
          <div className="empty-state">没有找到这个资金池。</div>
        </div>
      </div>
    );
  }

  const prices = priceOf(pool);
  const totalLp = BigInt(pool.totalLiquidity);
  const myLp = BigInt(pool.myLpAmount);
  const myShare = totalLp > 0n ? Number((myLp * 10000n) / totalLp) / 100 : 0;
  const hasPosition = myLp > 0n;

  const r = 1 + ilChange / 100;
  const hodlValue = (1 + r) / 2;
  const lpValue = Math.sqrt(Math.max(r, 0));
  const baseValue = 1;
  const ilPercent = ((hodlValue - lpValue) / hodlValue) * 100;
  const barMax = Math.max(hodlValue, lpValue, baseValue, 1);
  const gapPercent = (hodlValue - lpValue) * 100;

  return (
    <div className="pool-detail rise-in">
      {backLink}
      <div className="page-head">
        <div>
          <h1 className="pool-detail-title">
            <span className="token-pair">
              <TokenIcon token={pool.tokenA} size={28} />
              <TokenIcon token={pool.tokenB} size={28} />
            </span>
            {pool.tokenA.symbol} / {pool.tokenB.symbol}
            <span className="fee-tag">{pool.feePercent.toFixed(2)}%</span>
          </h1>
          <p className="page-sub">
            当前价格 1 {pool.tokenB.symbol} ≈ {trimNumber(prices.aInB, 4)} {pool.tokenA.symbol} · 资金池共{" "}
            {formatAmount(pool.reserveA, pool.tokenA.decimals, 2)} {pool.tokenA.symbol} /{" "}
            {formatAmount(pool.reserveB, pool.tokenB.decimals, 2)} {pool.tokenB.symbol}
          </p>
        </div>
        <Link className="row-go" to={`/liquidity?pool=${pool.address}`}>
          添加 / 移除流动性
          <ArrowRightIcon size={14} />
        </Link>
      </div>

      <div className="stat-grid">
        <div className="stat-tile">
          <span className="stat-label">储备</span>
          <span className="stat-value mono">
            {formatAmount(pool.reserveA, pool.tokenA.decimals, 2)} {pool.tokenA.symbol} / {formatAmount(pool.reserveB, pool.tokenB.decimals, 2)}{" "}
            {pool.tokenB.symbol}
          </span>
        </div>
        <div className="stat-tile">
          <span className="stat-label">当前价格</span>
          <span className="stat-value mono">1 {pool.tokenB.symbol} ≈ {trimNumber(prices.aInB, 4)} {pool.tokenA.symbol}</span>
        </div>
        <div className="stat-tile">
          <span className="stat-label">LP 总量</span>
          <AnimatedNumber className="stat-value mono" value={toNumberAmount(pool.totalLiquidity, LP_DECIMALS)} format={(value) => value.toLocaleString("en-US", { maximumFractionDigits: 2 })} />
        </div>
        <div className="stat-tile">
          <span className="stat-label">我的份额</span>
          <span className="stat-value mono">
            {address ? (hasPosition ? `${myShare.toFixed(2)}%` : "—") : "未连接钱包"}
          </span>
        </div>
      </div>

      <PricePanel pool={pool} records={records} />

      <div className="pool-detail-grid activity-grid">
        <section className="panel panel-table">
          <div className="panel-head">
            <h2>近期交易</h2>
            <span className="muted">按区块倒序 · 最新在前</span>
          </div>
          {records === null ? (
            <div className="tab-body">
              <Skeleton width="70%" height={18} />
              <Skeleton width="85%" height={18} />
              <Skeleton width="60%" height={18} />
            </div>
          ) : records.length === 0 ? (
            <div className="empty-state">还没有交易记录。</div>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th>类型</th>
                  <th>账户</th>
                  <th className="num">数量</th>
                  <th className="num">区块</th>
                  <th className="num">时间</th>
                </tr>
              </thead>
              <tbody>
                {records.map((record, index) => (
                  <tr key={`${record.txHash}-${index}`} className="rise-in" style={{ animationDelay: `${index * 30}ms` }}>
                    <td>
                      <span className={`status-pill event-${record.event.toLowerCase()}`}>{EVENT_LABELS[record.event]}</span>
                    </td>
                    <td className="mono">{shortenAddress(record.account)}</td>
                    <td className="num mono record-amount">{recordAmount(record, pool)}</td>
                    <td className="num mono">{record.blockNumber}</td>
                    <td className="num">{formatTime(record.timestamp)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className="panel il-panel rise-in">
          <div className="panel-head">
            <h2>无常损失模拟器</h2>
            <span className="muted">价格按储备比变动，结果与代币单价无关</span>
          </div>

          <div className="il-change-row">
            <span>{pool.tokenB.symbol} 相对 {pool.tokenA.symbol} 的价格变化</span>
            <AnimatedNumber
              className={`il-change-value mono${ilChange < 0 ? " danger" : ilChange > 0 ? " success" : ""}`}
              value={ilChange}
              format={(value) => `${value > 0 ? "+" : ""}${value.toFixed(0)}%`}
            />
          </div>
          <input
            className="range"
            type="range"
            min={-80}
            max={300}
            step={1}
            value={ilChange}
            aria-label="价格变化百分比"
            onChange={(event) => setIlChange(Number(event.target.value))}
          />
          <div className="range-labels">
            <span>-80%</span>
            <span>0</span>
            <span>+300%</span>
          </div>
          <div className="range-presets">
            {IL_PRESETS.map((preset) => (
              <button key={preset} className={`pill-button${ilChange === preset ? " active" : ""}`} onClick={() => setIlChange(preset)}>
                {preset > 0 ? "+" : ""}
                {preset}%
              </button>
            ))}
          </div>

          <div className="il-compare">
            <div className="il-compare-row">
              <span className="il-compare-label">一直持有</span>
              <span className="il-bar-track">
                <span className="il-bar hodl" style={{ width: `${(hodlValue / barMax) * 100}%` }} />
              </span>
              <span className="il-compare-value mono">{(hodlValue * 100).toFixed(1)}%</span>
            </div>
            <div className="il-compare-row">
              <span className="il-compare-label">做市（LP）</span>
              <span className="il-bar-track">
                <span className="il-bar lp" style={{ width: `${(lpValue / barMax) * 100}%` }} />
              </span>
              <span className="il-compare-value mono">{(lpValue * 100).toFixed(1)}%</span>
            </div>
            <div className="il-compare-row">
              <span className="il-compare-label">初始投入</span>
              <span className="il-bar-track">
                <span className="il-bar base" style={{ width: `${(baseValue / barMax) * 100}%` }} />
              </span>
              <span className="il-compare-value mono">100%</span>
            </div>
          </div>

          <div className="il-stats">
            <div className="il-stat">
              <span className="stat-label">无常损失</span>
              <AnimatedNumber className="stat-value mono danger" value={ilPercent} format={(value) => `-${value.toFixed(2)}%`} />
            </div>
            <div className="il-stat">
              <span className="stat-label">比持有少赚</span>
              <AnimatedNumber className="stat-value mono danger" value={gapPercent} format={(value) => `-${value.toFixed(2)}%`} />
            </div>
            <div className="il-stat">
              <span className="stat-label">LP 相对初始</span>
              <AnimatedNumber className="stat-value mono" value={lpValue * 100} format={(value) => `${value.toFixed(1)}%`} />
            </div>
          </div>

          <div className="il-formula">
            <p className="mono">无常损失 = 1 − 2√r / (1 + r)，r = 1 + 价格变化率 = {r.toFixed(2)}</p>
            <p className="muted">
              做市后两种代币的数量会随价格重新平衡：LP 价值 = √r × 初始投入，一直持有 = (1 + r) / 2 × 初始投入，两者都与代币单价无关；无量纲对比取初始投入为 100%。
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
