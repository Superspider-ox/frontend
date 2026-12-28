import { useEffect, useRef, useState } from "react";
import { api, TOKENS, DEFAULT_SLIPPAGE_PERCENT, TX_DEADLINE_SECONDS, describeError } from "../api";
import type { PoolInfo, Quote, SwapRecord, TokenInfo, TxState } from "../lib/types";
import { formatAmount, parseAmount, sanitizeAmountInput, toNumberAmount, validateAmount } from "../lib/format";
import { prefersReducedMotion, useRipple } from "../lib/motion";
import { TokenField } from "../components/TokenField";
import { TokenSelectModal } from "../components/TokenSelectModal";
import { MechanismPanel } from "../components/MechanismPanel";
import { SwapConfirmModal } from "../components/SwapConfirmModal";
import { TxStatusPanel, type TxStep } from "../components/TxStatusPanel";
import { TxReplay } from "../components/TxReplay";
import { ArrowDownUpIcon, SlidersIcon } from "../components/Icons";
import { useWallet } from "../context/WalletContext";
import { useToast } from "../context/ToastContext";

const SLIPPAGE_PRESETS = [0.1, 0.5, 1];
const REPLAY_STEP_MS = 1100;

function emptyToken(address: string): TokenInfo {
  const meta = TOKENS.find((token) => token.address === address) ?? TOKENS[0];
  return { ...meta, balance: "0", allowance: "0" };
}

function findDirectPool(pools: PoolInfo[], tokenA: string, tokenB: string): PoolInfo | undefined {
  return pools.find(
    (pool) =>
      (pool.tokenA.address === tokenA && pool.tokenB.address === tokenB) ||
      (pool.tokenA.address === tokenB && pool.tokenB.address === tokenA)
  );
}

export function SwapPage() {
  const { address, connect } = useWallet();
  const { pushToast } = useToast();
  const ripple = useRipple();

  const [tokens, setTokens] = useState<TokenInfo[]>([]);
  const [pools, setPools] = useState<PoolInfo[]>([]);
  const [poolsLoaded, setPoolsLoaded] = useState(false);
  const [tokenInAddress, setTokenInAddress] = useState(TOKENS[0].address);
  const [tokenOutAddress, setTokenOutAddress] = useState(TOKENS[1].address);
  const [amountIn, setAmountIn] = useState("");
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [slippage, setSlippage] = useState(DEFAULT_SLIPPAGE_PERCENT);
  const [showSettings, setShowSettings] = useState(false);
  const [selecting, setSelecting] = useState<"in" | "out" | null>(null);
  const [tx, setTx] = useState<TxState | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [lastSwap, setLastSwap] = useState<SwapRecord | null>(null);
  const [replayOpen, setReplayOpen] = useState(false);
  const [replayStep, setReplayStep] = useState(0);
  const [replayRun, setReplayRun] = useState(0);
  const [rotation, setRotation] = useState(0);
  const [shaking, setShaking] = useState(false);
  const sessionApproved = useRef(new Set<string>());
  const lastHash = useRef<string | undefined>(undefined);

  useEffect(() => {
    void api.getToken(address ?? undefined).then((res) => {
      if (res.ok) setTokens(res.data);
    });
  }, [address]);

  useEffect(() => {
    void api.getPool().then((res) => {
      if (res.ok) setPools(res.data);
      setPoolsLoaded(true);
    });
  }, []);

  const tokenIn = tokens.find((token) => token.address === tokenInAddress) ?? emptyToken(tokenInAddress);
  const tokenOut = tokens.find((token) => token.address === tokenOutAddress) ?? emptyToken(tokenOutAddress);
  const directPool = findDirectPool(pools, tokenInAddress, tokenOutAddress);

  useEffect(() => {
    setTx(null);
  }, [tokenInAddress, address]);

  useEffect(() => {
    let cancelled = false;
    const raw = parseAmount(amountIn, tokenIn.decimals);
    if (BigInt(raw) <= 0n) {
      setQuote(null);
      setQuoting(false);
      return;
    }
    setQuote(null);
    setQuoting(true);
    void api.getQuote(tokenInAddress, tokenOutAddress, raw, slippage).then((res) => {
      if (cancelled) return;
      setQuoting(false);
      setQuote(res.ok ? res.data : null);
    });
    return () => {
      cancelled = true;
    };
  }, [amountIn, tokenIn.decimals, tokenInAddress, tokenOutAddress, slippage]);

  const amountInRaw = parseAmount(amountIn, tokenIn.decimals);
  const hasAmount = BigInt(amountInRaw) > 0n;
  const allowance = BigInt(tokenIn.allowance);
  const approved = allowance > 0n && allowance >= BigInt(amountInRaw);
  const inputError =
    validateAmount(amountIn, tokenIn.decimals) ??
    (BigInt(amountInRaw) > BigInt(tokenIn.balance) ? `${tokenIn.symbol} 余额不足` : null);
  const priceImpact = quote?.priceImpact ?? 0;
  const highImpact = priceImpact > 5;
  const amountOutNumber = quote ? toNumberAmount(quote.amountOut, tokenOut.decimals) : 0;
  const txActive = tx?.phase === "confirming" || tx?.phase === "submitted";
  const showTxPanel = Boolean(address) && (tx !== null || (hasAmount && !inputError));

  const replayOnChainStep = lastSwap?.neededApprove ? 2 : 1;
  const replayTotal = lastSwap ? replayOnChainStep + 2 : 0;

  useEffect(() => {
    if (!replayOpen || !lastSwap) return;
    if (prefersReducedMotion()) {
      setReplayStep(replayTotal);
      return;
    }
    setReplayStep(0);
    const timers = Array.from({ length: replayTotal }, (_, index) =>
      window.setTimeout(() => setReplayStep(index + 1), (index + 1) * REPLAY_STEP_MS)
    );
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [replayOpen, lastSwap, replayTotal, replayRun]);

  const handleReverse = () => {
    if (txActive) return;
    setRotation((value) => value + 180);
    setAmountIn(quote ? formatAmount(quote.amountOut, tokenOut.decimals, tokenOut.decimals) : "");
    setQuote(null);
    setTokenInAddress(tokenOutAddress);
    setTokenOutAddress(tokenInAddress);
  };

  const handleMax = () => {
    setAmountIn(formatAmount(tokenIn.balance, tokenIn.decimals, tokenIn.decimals));
  };

  const runApprove = async () => {
    setTx({ kind: "approve", phase: "confirming" });
    try {
      const res = await api.approve(tokenInAddress, (status) =>
        setTx({ kind: "approve", phase: status.phase, hash: status.hash })
      );
      if (res.ok) {
        sessionApproved.current.add(tokenInAddress);
        const tokenRes = await api.getToken(address ?? undefined);
        if (tokenRes.ok) setTokens(tokenRes.data);
        setTx({ kind: "approve", phase: "success", hash: res.data.hash });
        pushToast("success", "授权成功", `已允许 SwapRouter 使用 ${tokenIn.symbol}`);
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

  const runSwap = async () => {
    if (!address || !quote || !directPool || txActive) return;
    setConfirmOpen(false);
    const poolBefore: PoolInfo = { ...directPool };
    const neededApprove = sessionApproved.current.has(tokenInAddress);
    const params = {
      tokenIn: tokenInAddress,
      tokenOut: tokenOutAddress,
      amountIn: amountInRaw,
      amountOutMin: quote.minAmountOut,
      deadline: Math.floor(Date.now() / 1000) + TX_DEADLINE_SECONDS,
      recipient: address
    };
    setTx({ kind: "swap", phase: "confirming" });
    lastHash.current = undefined;
    try {
      const res = await api.swap({
        ...params,
        onStatus: (status) => {
          lastHash.current = status.hash;
          setTx({ kind: "swap", phase: status.phase, hash: status.hash });
        }
      });
      if (res.ok) {
        const [nextTokens, nextPools] = await Promise.all([api.getToken(address), api.getPool(address)]);
        if (nextTokens.ok) setTokens(nextTokens.data);
        if (nextPools.ok) setPools(nextPools.data);
        setLastSwap({
          pool: poolBefore,
          tokenIn,
          tokenOut,
          amountInRaw,
          amountOutRaw: quote.amountOut,
          hash: res.data.hash,
          neededApprove
        });
        setAmountIn("");
        setQuote(null);
        setTx({ kind: "swap", phase: "success", hash: res.data.hash });

      } else {
        setTx({ kind: "swap", phase: "reverted", hash: lastHash.current, error: res.error });
        setShaking(true);
        pushToast("error", "兑换失败", res.error.message, {
          label: "重试",
          onClick: () => setConfirmOpen(true)
        });
      }
    } catch (err) {
      const error = describeError(err);
      setTx({ kind: "swap", phase: "reverted", hash: lastHash.current, error });
      setShaking(true);
      pushToast("error", "兑换失败", error.message, {
        label: "重试",
        onClick: () => setConfirmOpen(true)
      });
    }
  };

  const handleAction = () => {
    if (!address) {
      void connect();
      return;
    }
    if (!approved) {
      void runApprove();
      return;
    }
    setConfirmOpen(true);
  };

  let buttonLabel = "连接钱包";
  let buttonDisabled = false;
  if (address) {
    if (quoting && hasAmount) {
      buttonLabel = "计算中…";
      buttonDisabled = true;
    } else if (!hasAmount) {
      buttonLabel = "请输入金额";
      buttonDisabled = true;
    } else if (inputError) {
      buttonLabel = inputError;
      buttonDisabled = true;
    } else if (txActive) {
      buttonLabel = tx?.kind === "approve" ? "授权中…" : "兑换中…";
      buttonDisabled = true;
    } else if (poolsLoaded && !directPool) {
      buttonLabel = "该交易对暂无资金池";
      buttonDisabled = true;
    } else if (!quote) {
      buttonLabel = "计算中…";
      buttonDisabled = true;
    } else if (!approved) {
      buttonLabel = `授权 ${tokenIn.symbol}`;
    } else {
      buttonLabel = "兑换";
    }
  }

  const txPhaseState = (kind: TxState["kind"]): TxStep["state"] => {
    if (tx?.kind !== kind) return "pending";
    if (tx.phase === "success") return "done";
    if (tx.phase === "reverted") return "error";
    return "active";
  };

  const steps: TxStep[] = [
    { label: `授权 ${tokenIn.symbol}`, state: approved && tx?.kind !== "approve" ? "done" : txPhaseState("approve") },
    { label: "兑换", state: txPhaseState("swap") }
  ];

  const showingReplay = replayOpen && lastSwap !== null;
  const panelPool = showingReplay ? lastSwap.pool : directPool;
  const panelTokenIn = showingReplay ? lastSwap.tokenIn : tokenIn;
  const panelTokenOut = showingReplay ? lastSwap.tokenOut : tokenOut;
  const panelAmountInRaw = showingReplay ? (replayStep >= replayOnChainStep ? lastSwap.amountInRaw : undefined) : quote?.amountIn;

  return (
    <>
      <div className="exchange-page">
        <header className="exchange-heading">
          <h1>兑换</h1>
          <p>从报价到上链，查看这笔兑换如何改变资金池。</p>
        </header>
      <div className="swap-layout">
        <div className="swap-column">
          <section
            className={`panel swap-panel${shaking ? " shake" : ""}`}
            onAnimationEnd={(event) => {
              if (event.animationName === "shake") setShaking(false);
            }}
          >
            <div className="panel-head">
              <h2>兑换资产</h2>
              <button
                className={`icon-button${showSettings ? " active" : ""}`}
                onClick={() => setShowSettings((open) => !open)}
                aria-label="滑点设置"
                title="滑点设置"
              >
                <SlidersIcon />
              </button>
            </div>

            {showSettings ? (
              <div className="settings-box">
                <div className="settings-title">滑点容差</div>
                <div className="slippage-row">
                  {SLIPPAGE_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      className={`pill-button${slippage === preset ? " active" : ""}`}
                      onClick={() => setSlippage(preset)}
                    >
                      {preset}%
                    </button>
                  ))}
                  <input
                    className="slippage-input"
                    type="number"
                    min={0}
                    max={50}
                    step={0.1}
                    value={slippage}
                    aria-label="自定义滑点容差"
                    onChange={(event) => {
                      const next = Number(sanitizeAmountInput(event.target.value, 2));
                      setSlippage(Math.min(50, Number.isNaN(next) ? 0 : next));
                    }}
                  />
                </div>
                <p className="settings-note">
                  滑点容差 = 1 − 最少收到 ÷ 预计输出，默认 0.5%。模拟环境里容差低于 0.1% 时，交易会因价格波动而失败。
                </p>
              </div>
            ) : null}

            <div className="swap-ticket">
            <TokenField
              label="支付"
              token={tokenIn}
              amount={amountIn}
              onAmountChange={(value) => setAmountIn(sanitizeAmountInput(value, tokenIn.decimals))}
              onTokenClick={() => setSelecting("in")}
              onMaxClick={handleMax}
              disabled={txActive}
            />

            <div className="swap-arrow">
              <button
                className="arrow-button"
                style={{ "--rotation": `${rotation}deg` } as React.CSSProperties}
                onClick={handleReverse}
                aria-label="反转兑换方向"
                title="反转兑换方向"
                disabled={txActive}
              >
                <ArrowDownUpIcon />
              </button>
            </div>

            <TokenField
              label="接收（预估）"
              token={tokenOut}
              amount={quote ? formatAmount(quote.amountOut, tokenOut.decimals, 4) : ""}
              displayValue={amountOutNumber}
              readOnly
              busy={quoting}
              onAmountChange={() => undefined}
              onTokenClick={() => setSelecting("out")}
              onMaxClick={() => undefined}
            />

            </div>

            {inputError ? <p className="field-error">{inputError}</p> : null}

            {quote ? (
              <div className="info-list">
                <div className="info-row">
                  <span>汇率</span>
                  <span>
                    1 {tokenIn.symbol} ≈ {Number(quote.executionPrice).toFixed(4)} {tokenOut.symbol}
                  </span>
                </div>
                <div className="info-row">
                  <span>最少收到</span>
                  <span>
                    {formatAmount(quote.minAmountOut, tokenOut.decimals, 4)} {tokenOut.symbol}
                  </span>
                </div>
                <div className="info-row">
                  <span>价格影响</span>
                  <span className={highImpact ? "danger" : "success"}>{priceImpact.toFixed(2)}%</span>
                </div>
                <div className="info-row">
                  <span>手续费</span>
                  <span>0.30%</span>
                </div>
                <div className="info-row">
                  <span>滑点容差</span>
                  <span>{slippage}%</span>
                </div>
                <div className="info-row">
                  <span>交易截止</span>
                  <span>{TX_DEADLINE_SECONDS / 60} 分钟内有效</span>
                </div>
              </div>
            ) : null}

            {highImpact ? <div className="inline-warning">价格影响超过 5%，请确认后再兑换。</div> : null}

            <button
              className={`action-button${tx?.phase === "success" && tx.kind === "swap" ? " swap-action-complete" : ""}`}
              onPointerDown={ripple}
              onClick={handleAction}
              disabled={buttonDisabled}
            >
              {tx?.phase === "confirming" ? "等待钱包确认…" : tx?.phase === "submitted" ? "已提交，等待上链…" : buttonLabel}
            </button>

            {showTxPanel ? (
              <TxStatusPanel
                steps={steps}
                tx={tx}
                onRetry={() => {
                  setTx(null);
                  if (tx?.kind === "approve") void runApprove();
                  else setConfirmOpen(true);
                }}
                onClose={() => setTx(null)}
              >
                {lastSwap && tx?.hash === lastSwap.hash ? (
                  <div className="tx-detail">
                    <div className="info-row">
                      <span>支付</span>
                      <span>
                        {formatAmount(lastSwap.amountInRaw, lastSwap.tokenIn.decimals, 6)} {lastSwap.tokenIn.symbol}
                      </span>
                    </div>
                    <div className="info-row">
                      <span>成交前报价</span>
                      <span>
                        {formatAmount(lastSwap.amountOutRaw, lastSwap.tokenOut.decimals, 4)} {lastSwap.tokenOut.symbol}
                      </span>
                    </div>
                    <div className="tx-actions">
                      <button className="small-button" onClick={() => setReplayOpen(true)}>
                        回放这笔交易
                      </button>
                    </div>
                  </div>
                ) : null}
              </TxStatusPanel>
            ) : null}
          </section>

        </div>

        <section className="swap-insight" aria-labelledby="swap-insight-title">
          <header className="swap-insight-header">
            <h2 id="swap-insight-title">AMM 兑换过程可视化与交易回放</h2>
            <div className="swap-insight-modes">
              <button type="button" className="pill-button" aria-pressed={!showingReplay} onClick={() => setReplayOpen(false)}>
                报价预览
              </button>
              <button type="button" className="pill-button" aria-pressed={showingReplay} disabled={!lastSwap} onClick={() => setReplayOpen(true)}>
                最近一笔回放
              </button>
            </div>
            {!lastSwap && <p className="muted">输入金额预览储备变化。完成兑换后可回放。</p>}
          </header>
          <MechanismPanel
            key={showingReplay ? "replay" : "live"}
            loading={!poolsLoaded}
            pool={panelPool}
            tokenIn={panelTokenIn}
            tokenOut={panelTokenOut}
            amountInRaw={panelAmountInRaw}
            amountOutRaw={showingReplay ? lastSwap.amountOutRaw : quote?.amountOut}
            replay={showingReplay}
            slippage={slippage}
          />
          {showingReplay && (
            <TxReplay
              record={lastSwap}
              step={replayStep}
              onReplay={() => setReplayRun((run) => run + 1)}
              onClose={() => setReplayOpen(false)}
            />
          )}
        </section>

        <TokenSelectModal
          open={selecting !== null}
          tokens={tokens}
          activeAddress={selecting === "in" ? tokenInAddress : tokenOutAddress}
          onClose={() => setSelecting(null)}
          onSelect={(token) => {
            if (selecting === "in") {
              setTokenInAddress(token.address);
              if (token.address === tokenOutAddress) setTokenOutAddress(tokenInAddress);
            } else if (selecting === "out") {
              setTokenOutAddress(token.address);
              if (token.address === tokenInAddress) setTokenInAddress(tokenOutAddress);
            }
            setAmountIn("");
            setQuote(null);
          }}
        />

        <SwapConfirmModal
          open={confirmOpen}
          tokenIn={tokenIn}
          tokenOut={tokenOut}
          amountInRaw={amountInRaw}
          quote={quote}
          slippage={slippage}
          busy={txActive}
          onClose={() => setConfirmOpen(false)}
          onConfirm={() => void runSwap()}
        />
      </div>
      </div>
    </>
  );
}
