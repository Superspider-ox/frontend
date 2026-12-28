import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, describeError } from "../api";
import type { PoolInfo, TokenInfo, TxState } from "../lib/types";
import { formatAmount, parseAmount, sanitizeAmountInput, toNumberAmount, trimNumber, validateAmount } from "../lib/format";
import { TokenIcon } from "../components/TokenIcon";
import { TokenField } from "../components/TokenField";
import { Skeleton } from "../components/Skeleton";
import { TxStatusPanel, type TxStep } from "../components/TxStatusPanel";
import { SelectionCapsule } from "../components/SelectionCapsule";
import { AnimatedNumber } from "../components/AnimatedNumber";
import { useRipple } from "../lib/motion";
import { useWallet } from "../context/WalletContext";
import { useToast } from "../context/ToastContext";

const REMOVE_PRESETS = [25, 50, 75, 100];
const BASIS = 10000n;
const LP_DECIMALS = 18;

function shareOf(part: bigint, total: bigint): number {
  if (total <= 0n) return 0;
  return Number((part * BASIS) / total) / 10000;
}

function priceOf(pool: PoolInfo): { aInB: number; bInA: number } {
  const reserveANum = toNumberAmount(pool.reserveA, pool.tokenA.decimals);
  const reserveBNum = toNumberAmount(pool.reserveB, pool.tokenB.decimals);
  return {
    aInB: reserveBNum > 0 ? reserveANum / reserveBNum : 0,
    bInA: reserveANum > 0 ? reserveBNum / reserveANum : 0
  };
}

export function LiquidityPage() {
  const { address, connect } = useWallet();
  const { pushToast } = useToast();
  const ripple = useRipple();
  const [searchParams, setSearchParams] = useSearchParams();

  const [pools, setPools] = useState<PoolInfo[] | null>(null);
  const [tokens, setTokens] = useState<TokenInfo[]>([]);
  const tabsRef = useRef<HTMLDivElement>(null);
  const poolsRef = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState<"add" | "remove">("add");
  const [amountA, setAmountA] = useState("");
  const [amountB, setAmountB] = useState("");
  const [removePercent, setRemovePercent] = useState(50);
  const [tx, setTx] = useState<TxState | null>(null);
  const [shaking, setShaking] = useState(false);

  const requested = searchParams.get("pool");
  const pool = pools ? (pools.find((item) => item.address === requested) ?? pools[0] ?? null) : undefined;
  const loading = pools === null;

  useEffect(() => {
    void Promise.all([api.getPool(address ?? undefined), api.getToken(address ?? undefined)]).then(([poolRes, tokenRes]) => {
      setPools(poolRes.ok ? poolRes.data : []);
      if (tokenRes.ok) setTokens(tokenRes.data);
    });
  }, [address]);

  useEffect(() => {
    setAmountA("");
    setAmountB("");
    setTx(null);
    setTab("add");
  }, [pool?.address]);

  async function refreshAll() {
    const [tokenRes, poolRes] = await Promise.all([api.getToken(address ?? ""), api.getPool(address ?? "")]);
    if (tokenRes.ok) setTokens(tokenRes.data);
    if (poolRes.ok) setPools(poolRes.data);
  }

  const runApprove = async (tokenAddress: string, symbol: string, onDone: () => void) => {
    setTx({ kind: "approve", phase: "confirming" });
    try {
      const res = await api.approve(tokenAddress, (status) => setTx({ kind: "approve", phase: status.phase, hash: status.hash }));
      if (res.ok) {
        onDone();
        const tokenRes = await api.getToken(address ?? "");
        if (tokenRes.ok) setTokens(tokenRes.data);
        setTx({ kind: "approve", phase: "success", hash: res.data.hash });
        pushToast("success", "授权成功", `已允许 SwapRouter 使用 ${symbol}`);
      } else {
        setTx({ kind: "approve", phase: "reverted", error: res.error });
        setShaking(true);
        pushToast("error", "授权失败", res.error.message);
      }
    } catch (err) {
      const error = describeError(err);
      setTx({ kind: "approve", phase: "reverted", error });
      setShaking(true);
      pushToast("error", "授权失败", error.message);
    }
  };

  if (loading) {
    return (
      <div className="pool-detail rise-in">
        <div className="page-head">
          <div>
            <h1>流动性</h1>
            <p className="page-sub">把两种代币按当前比例存入资金池，按份额分享每笔交易 0.30% 的手续费。</p>
          </div>
        </div>
        <Skeleton width={220} height={16} />
        <Skeleton width="100%" height={320} />
      </div>
    );
  }

  if (!pool) {
    return (
      <div className="pool-detail rise-in">
        <div className="panel">
          <div className="empty-state">还没有资金池，等合约部署完成后由部署脚本创建初始池子。</div>
        </div>
      </div>
    );
  }

  const tokenA: TokenInfo = tokens.find((token) => token.address === pool.tokenA.address) ?? { ...pool.tokenA, balance: "0", allowance: "0" };
  const tokenB: TokenInfo = tokens.find((token) => token.address === pool.tokenB.address) ?? { ...pool.tokenB, balance: "0", allowance: "0" };
  const reserveANum = toNumberAmount(pool.reserveA, pool.tokenA.decimals);
  const reserveBNum = toNumberAmount(pool.reserveB, pool.tokenB.decimals);
  const ratio = reserveANum > 0 ? reserveBNum / reserveANum : 0;
  const prices = priceOf(pool);
  const totalLp = BigInt(pool.totalLiquidity);
  const myLp = BigInt(pool.myLpAmount);

  const amountARaw = parseAmount(amountA, pool.tokenA.decimals);
  const amountBRaw = parseAmount(amountB, pool.tokenB.decimals);
  // 授权额度要覆盖本次存入数量才算已授权（授权对象是 SwapRouter）
  const approvedA = BigInt(tokenA.allowance) > 0n && BigInt(tokenA.allowance) >= BigInt(amountARaw);
  const approvedB = BigInt(tokenB.allowance) > 0n && BigInt(tokenB.allowance) >= BigInt(amountBRaw);
  const addErrorA =
    validateAmount(amountA, pool.tokenA.decimals) ?? (BigInt(amountARaw) > BigInt(tokenA.balance) ? `${pool.tokenA.symbol} 余额不足` : null);
  const addErrorB =
    validateAmount(amountB, pool.tokenB.decimals) ?? (BigInt(amountBRaw) > BigInt(tokenB.balance) ? `${pool.tokenB.symbol} 余额不足` : null);
  const addError = addErrorA ?? addErrorB;
  const hasAddAmount = BigInt(amountARaw) > 0n || BigInt(amountBRaw) > 0n;
  const txActive = tx?.phase === "confirming" || tx?.phase === "submitted";

  const estLpMinted = totalLp > 0n && BigInt(amountARaw) > 0n ? (BigInt(amountARaw) * totalLp) / BigInt(pool.reserveA) : 0n;
  const estShare = estLpMinted > 0n ? shareOf(estLpMinted, totalLp + estLpMinted) : 0;

  const handleAmountA = (value: string) => {
    const next = sanitizeAmountInput(value, pool.tokenA.decimals);
    setAmountA(next);
    const num = Number(next);
    setAmountB(next === "" || !Number.isFinite(num) ? "" : trimNumber(num * ratio, pool.tokenB.decimals));
  };
  const handleAmountB = (value: string) => {
    const next = sanitizeAmountInput(value, pool.tokenB.decimals);
    setAmountB(next);
    const num = Number(next);
    setAmountA(next === "" || !Number.isFinite(num) || ratio === 0 ? "" : trimNumber(num / ratio, pool.tokenA.decimals));
  };

  const runAdd = async () => {
    if (!address || txActive) return;
    setTx({ kind: "add", phase: "confirming" });
    try {
      const res = await api.addLiquidity({
        tokenA: pool.tokenA.address,
        tokenB: pool.tokenB.address,
        amountA: amountARaw,
        amountB: amountBRaw,
        onStatus: (status) => setTx({ kind: "add", phase: status.phase, hash: status.hash })
      });
      if (res.ok) {
        await refreshAll();
        setAmountA("");
        setAmountB("");
        setTx({ kind: "add", phase: "success", hash: res.data.hash });
        pushToast(
          "success",
          "已添加流动性",
          `${formatAmount(amountARaw, pool.tokenA.decimals, 4)} ${pool.tokenA.symbol} + ${formatAmount(amountBRaw, pool.tokenB.decimals, 4)} ${pool.tokenB.symbol}`
        );
      } else {
        setTx({ kind: "add", phase: "reverted", error: res.error });
        setShaking(true);
        pushToast("error", "添加失败", res.error.message);
      }
    } catch (err) {
      const error = describeError(err);
      setTx({ kind: "add", phase: "reverted", error });
      setShaking(true);
      pushToast("error", "添加失败", error.message);
    }
  };

  const hasPosition = myLp > 0n;
  const myAmountA = totalLp > 0n ? (BigInt(pool.reserveA) * myLp) / totalLp : 0n;
  const myAmountB = totalLp > 0n ? (BigInt(pool.reserveB) * myLp) / totalLp : 0n;
  const removeRaw = ((myLp * BigInt(removePercent)) / 100n).toString();
  const needsLpApproval = pool.lpAllowance !== undefined && BigInt(pool.lpAllowance) < BigInt(removeRaw);
  const removeRatio = shareOf(BigInt(removeRaw), myLp);
  const removeAmountA = (myAmountA * BigInt(Math.round(removeRatio * 10000))) / BASIS;
  const removeAmountB = (myAmountB * BigInt(Math.round(removeRatio * 10000))) / BASIS;

  const runRemove = async () => {
    if (!address || txActive || !hasPosition || removePercent === 0) return;
    if (needsLpApproval) return runApprove(pool.address, "LP", () => void refreshAll());
    setTx({ kind: "remove", phase: "confirming" });
    try {
      const res = await api.removeLiquidity(pool.address, removeRaw, (status) =>
        setTx({ kind: "remove", phase: status.phase, hash: status.hash })
      );
      if (res.ok) {
        await refreshAll();
        setTx({ kind: "remove", phase: "success", hash: res.data.hash });
        pushToast("success", "已移除流动性", `赎回 ${formatAmount(removeRaw, LP_DECIMALS, 4)} LP`);
      } else {
        setTx({ kind: "remove", phase: "reverted", error: res.error });
        setShaking(true);
        pushToast("error", "移除失败", res.error.message);
      }
    } catch (err) {
      const error = describeError(err);
      setTx({ kind: "remove", phase: "reverted", error });
      setShaking(true);
      pushToast("error", "移除失败", error.message);
    }
  };

  let addButtonLabel = "连接钱包";
  let addButtonDisabled = false;
  if (address) {
    if (!hasAddAmount) {
      addButtonLabel = "请输入金额";
      addButtonDisabled = true;
    } else if (addError) {
      addButtonLabel = addError;
      addButtonDisabled = true;
    } else if (txActive) {
      addButtonLabel = tx?.kind === "approve" ? "授权中…" : "添加中…";
      addButtonDisabled = true;
    } else if (!approvedA) {
      addButtonLabel = `授权 ${pool.tokenA.symbol}`;
    } else if (!approvedB) {
      addButtonLabel = `授权 ${pool.tokenB.symbol}`;
    } else {
      addButtonLabel = "添加流动性";
    }
  }

  const handleAddAction = () => {
    if (!address) {
      void connect();
      return;
    }
    if (!approvedA) {
      void runApprove(pool.tokenA.address, pool.tokenA.symbol, () => undefined);
      return;
    }
    if (!approvedB) {
      void runApprove(pool.tokenB.address, pool.tokenB.symbol, () => undefined);
      return;
    }
    void runAdd();
  };

  const phaseState = (kind: TxState["kind"]): TxStep["state"] => {
    if (tx?.kind !== kind) return "pending";
    if (tx.phase === "success") return "done";
    if (tx.phase === "reverted") return "error";
    return "active";
  };
  const approveState = (approved: boolean, reachable: boolean): TxStep["state"] => {
    if (approved) return tx?.kind === "approve" && tx.phase !== "success" ? "active" : "done";
    return reachable ? phaseState("approve") : "pending";
  };

  const addSteps: TxStep[] = [
    { label: `授权 ${pool.tokenA.symbol}`, state: approveState(approvedA, true) },
    { label: `授权 ${pool.tokenB.symbol}`, state: approveState(approvedB, approvedA) },
    { label: "添加流动性", state: phaseState("add") }
  ];
  const removeSteps: TxStep[] = [{ label: "移除流动性", state: phaseState("remove") }];

  const myPositions = (pools ?? []).filter((item) => BigInt(item.myLpAmount) > 0n);

  return (
    <div className="pool-detail liquidity-workspace rise-in">
      <div className="page-head">
        <div>
          <h1>流动性</h1>
          <p className="page-sub">把两种代币按当前比例存入资金池，按份额分享每笔交易 0.30% 的手续费。</p>
        </div>
      </div>

      {pools && pools.length > 1 ? (
        <div className="pool-picker" ref={poolsRef}>
          <SelectionCapsule group={poolsRef} selected={`.pill-button:nth-of-type(${pools.findIndex((item) => item.address === pool.address) + 1})`} layoutId="pool-picker" className="selection-outline" />
          {pools.map((item) => (
            <button
              key={item.address}
              className={`pill-button${item.address === pool.address ? " active" : ""}`}
              onClick={() => setSearchParams({ pool: item.address })}
            >
              {item.tokenA.symbol} / {item.tokenB.symbol}
            </button>
          ))}
        </div>
      ) : null}

      <div className="pool-detail-grid">
        <section
          className={`panel rise-in${shaking ? " shake" : ""}`}
          onAnimationEnd={(event) => {
            if (event.animationName === "shake") setShaking(false);
          }}
        >
          <div className="panel-head">
            <div>
              <h2>
                <span className="token-pair">
                  <TokenIcon token={pool.tokenA} size={22} />
                  <TokenIcon token={pool.tokenB} size={22} />
                </span>
                {pool.tokenA.symbol} / {pool.tokenB.symbol}
              </h2>
              <p className="panel-sub">1 {pool.tokenA.symbol} : {trimNumber(ratio, 4)} {pool.tokenB.symbol}</p>
            </div>
            <span className="fee-tag">{pool.feePercent.toFixed(2)}%</span>
          </div>

          <div className="tabs" ref={tabsRef}>
            <SelectionCapsule group={tabsRef} selected={tab === "add" ? ".tab:first-of-type" : ".tab:last-of-type"} layoutId="liquidity-action" />
            <button className={`tab${tab === "add" ? " active" : ""}`} aria-pressed={tab === "add"} onClick={() => setTab("add")}>
              添加流动性
            </button>
            <button className={`tab${tab === "remove" ? " active" : ""}`} aria-pressed={tab === "remove"} onClick={() => setTab("remove")}>
              移除流动性
            </button>
          </div>

          {tab === "add" ? (
            <div className="tab-body" key={tab}>
              <TokenField
                label="存入"
                token={tokenA}
                amount={amountA}
                selectable={false}
                onAmountChange={handleAmountA}
                onTokenClick={() => undefined}
                onMaxClick={() => handleAmountA(formatAmount(tokenA.balance, tokenA.decimals, tokenA.decimals))}
                disabled={txActive}
              />
              <TokenField
                label="存入"
                token={tokenB}
                amount={amountB}
                selectable={false}
                onAmountChange={handleAmountB}
                onTokenClick={() => undefined}
                onMaxClick={() => handleAmountB(formatAmount(tokenB.balance, tokenB.decimals, tokenB.decimals))}
                disabled={txActive}
              />
              {addError ? <p className="field-error">{addError}</p> : null}
              <div className="info-list">
                <div className="info-row">
                  <span>存入比例</span>
                  <span>
                    1 {pool.tokenA.symbol} : {trimNumber(ratio, 4)} {pool.tokenB.symbol}
                  </span>
                </div>
                <div className="info-row">
                  <span>当前价格</span>
                  <span>
                    1 {pool.tokenB.symbol} ≈ <AnimatedNumber value={prices.aInB} format={(value) => trimNumber(value, 4)} /> {pool.tokenA.symbol}
                  </span>
                </div>
                <div className="info-row">
                  <span>授权状态</span>
                  <span>
                    {approvedA && approvedB ? "两个代币都已授权" : approvedA || approvedB ? "仅部分授权" : "未授权"} · 授权对象为 SwapRouter
                  </span>
                </div>
                <div className="info-row">
                  <span>资金池份额</span>
                  <span>{estShare > 0 ? `${(estShare * 100).toFixed(2)}%` : "—"}</span>
                </div>
              </div>
              <button className="action-button" onPointerDown={ripple} onClick={handleAddAction} disabled={addButtonDisabled}>
                {addButtonLabel}
              </button>
              {address && hasAddAmount && !addError ? (
                <TxStatusPanel
                  steps={addSteps}
                  tx={tx}
                  onRetry={() => {
                    const kind = tx?.kind;
                    setTx(null);
                    if (kind === "approve") {
                      if (!approvedA) void runApprove(pool.tokenA.address, pool.tokenA.symbol, () => undefined);
                      else void runApprove(pool.tokenB.address, pool.tokenB.symbol, () => undefined);
                    } else {
                      void runAdd();
                    }
                  }}
                  onClose={() => setTx(null)}
                />
              ) : null}
            </div>
          ) : hasPosition ? (
            <div className="tab-body" key={tab}>
              <div className="info-list">
                <div className="info-row">
                  <span>我的 LP</span>
                  <span>{formatAmount(myLp.toString(), LP_DECIMALS, 4)}</span>
                </div>
                <div className="info-row">
                  <span>我的份额</span>
                  <span><AnimatedNumber value={shareOf(myLp, totalLp) * 100} format={(value) => value.toFixed(2) + "%"} /></span>
                </div>
                <div className="info-row">
                  <span>折合代币</span>
                  <span>
                    {formatAmount(myAmountA.toString(), pool.tokenA.decimals, 4)} {pool.tokenA.symbol} +{" "}
                    {formatAmount(myAmountB.toString(), pool.tokenB.decimals, 4)} {pool.tokenB.symbol}
                  </span>
                </div>
              </div>
              <div className="remove-head">
                <span>移除比例</span>
                <strong className="mono">{removePercent}%</strong>
              </div>
              <input
                className="range"
                type="range"
                min={0}
                max={100}
                step={1}
                value={removePercent}
                aria-label="移除比例"
                onChange={(event) => setRemovePercent(Number(event.target.value))}
              />
              <div className="range-presets">
                {REMOVE_PRESETS.map((preset) => (
                  <button key={preset} className={`pill-button${removePercent === preset ? " active" : ""}`} onClick={() => setRemovePercent(preset)}>
                    {preset}%
                  </button>
                ))}
              </div>
              <div className="info-list">
                <div className="info-row">
                  <span>预计赎回</span>
                  <span>
                    {formatAmount(removeAmountA.toString(), pool.tokenA.decimals, 4)} {pool.tokenA.symbol}
                  </span>
                </div>
                <div className="info-row">
                  <span>预计赎回</span>
                  <span>
                    {formatAmount(removeAmountB.toString(), pool.tokenB.decimals, 4)} {pool.tokenB.symbol}
                  </span>
                </div>
                <div className="info-row">
                  <span>销毁 LP</span>
                  <span>{formatAmount(removeRaw, LP_DECIMALS, 4)}</span>
                </div>
              </div>
              <button className="action-button" onPointerDown={ripple} onClick={() => void runRemove()} disabled={txActive || removePercent === 0}>
                {needsLpApproval ? "授权 LP" : txActive ? "移除中…" : "移除流动性"}
              </button>
              {tx?.kind === "remove" ? (
                <TxStatusPanel
                  steps={removeSteps}
                  tx={tx}
                  onRetry={() => {
                    setTx(null);
                    void runRemove();
                  }}
                  onClose={() => setTx(null)}
                />
              ) : null}
            </div>
          ) : (
            <div className="tab-body" key={tab}>
              <div className="empty-state">
                {address ? "你在这个资金池里还没有持仓，先去「添加流动性」。" : "连接钱包后即可添加流动性。"}
              </div>
            </div>
          )}
        </section>

        <section className="panel panel-table">
          <div className="panel-head">
            <h2>我的持仓</h2>
            <span className="muted">{myPositions.length > 0 ? `共 ${myPositions.length} 个持仓` : ""}</span>
          </div>
          {myPositions.length === 0 ? (
            <div className="empty-state">还没有流动性持仓，在左侧存入两种代币即可成为流动性提供者。</div>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th>交易对</th>
                  <th className="num">LP 数量</th>
                  <th className="num">份额</th>
                  <th className="num">折合代币</th>
                </tr>
              </thead>
              <tbody>
                {myPositions.map((item) => {
                  const itemLp = BigInt(item.myLpAmount);
                  const itemTotal = BigInt(item.totalLiquidity);
                  const itemA = itemTotal > 0n ? (BigInt(item.reserveA) * itemLp) / itemTotal : 0n;
                  const itemB = itemTotal > 0n ? (BigInt(item.reserveB) * itemLp) / itemTotal : 0n;
                  return (
                    <tr
                      key={item.address}
                      className={item.address === pool.address ? "" : "row-link"}
                      onClick={
                        item.address === pool.address
                          ? undefined
                          : () => {
                              setSearchParams({ pool: item.address });
                              setTab("remove");
                            }
                      }
                    >
                      <td>
                        <span className="table-token">
                          <span className="token-pair">
                            <TokenIcon token={item.tokenA} size={22} />
                            <TokenIcon token={item.tokenB} size={22} />
                          </span>
                          <strong>
                            {item.tokenA.symbol} / {item.tokenB.symbol}
                          </strong>
                        </span>
                      </td>
                      <td className="num">{formatAmount(item.myLpAmount, LP_DECIMALS, 4)}</td>
                      <td className="num"><AnimatedNumber value={shareOf(itemLp, itemTotal) * 100} format={(value) => value.toFixed(2) + "%"} /></td>
                      <td className="num">
                        {formatAmount(itemA.toString(), item.tokenA.decimals, 4)} {item.tokenA.symbol} +{" "}
                        {formatAmount(itemB.toString(), item.tokenB.decimals, 4)} {item.tokenB.symbol}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </div>
  );
}
