import type { Quote, TokenMeta } from "../lib/types";
import { formatAmount, toNumberAmount } from "../lib/format";
import { FEE_PERCENT, TX_DEADLINE_SECONDS } from "../api";
import { Modal } from "./Modal";
import { CloseIcon } from "./Icons";

interface SwapConfirmModalProps {
  open: boolean;
  tokenIn: TokenMeta;
  tokenOut: TokenMeta;
  amountInRaw: string;
  quote: Quote | null;
  slippage: number;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

export function SwapConfirmModal({ open, tokenIn, tokenOut, amountInRaw, quote, slippage, busy, onClose, onConfirm }: SwapConfirmModalProps) {
  const amountIn = toNumberAmount(amountInRaw, tokenIn.decimals);
  const amountOut = quote ? toNumberAmount(quote.amountOut, tokenOut.decimals) : 0;
  const minAmountOut = quote ? toNumberAmount(quote.minAmountOut, tokenOut.decimals) : 0;
  const feeAmount = amountIn * (FEE_PERCENT / 100);
  const impactPercent = quote?.priceImpact ?? 0;
  const slippageLoss = Math.max(0, amountOut - minAmountOut);

  const items = [
    {
      key: "fee",
      label: "手续费",
      percent: FEE_PERCENT,
      text: `${formatAmount(amountInRaw, tokenIn.decimals, 6) === "0" ? "0" : feeAmount.toLocaleString("en-US", { maximumFractionDigits: 6 })} ${tokenIn.symbol}`,
      tone: "fee"
    },
    {
      key: "impact",
      label: "价格影响",
      percent: impactPercent,
      text: `${impactPercent.toFixed(2)}%`,
      tone: "impact"
    },
    {
      key: "received",
      label: "最少收到",
      percent: Math.max(0, 100 - slippage),
      text: `${minAmountOut.toLocaleString("en-US", { maximumFractionDigits: 4 })} ${tokenOut.symbol}`,
      tone: "received"
    }
  ];

  return (
    <Modal open={open} onClose={busy ? () => undefined : onClose} label="确认兑换" dismissable={!busy}>
      <div className="modal-head">
        <h3>确认兑换</h3>
        <button className="modal-close" onClick={onClose} aria-label="关闭" disabled={busy}>
          <CloseIcon />
        </button>
      </div>

      <div className="confirm-summary">
        <div className="confirm-amounts">
          <span className="confirm-amount mono">
            {formatAmount(amountInRaw, tokenIn.decimals, 6)} {tokenIn.symbol}
          </span>
          <span className="confirm-arrow">→</span>
          <span className="confirm-amount mono">
            {formatAmount(quote?.amountOut ?? "0", tokenOut.decimals, 4)} {tokenOut.symbol}
          </span>
        </div>
        <div className="info-list">
          <div className="info-row">
            <span>最低到账</span>
            <span>
              {formatAmount(quote?.minAmountOut ?? "0", tokenOut.decimals, 4)} {tokenOut.symbol}
            </span>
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
      </div>

      <div className="breakdown">
        <div className="breakdown-head">
          <span>这笔交易的费用拆解</span>
          <span className="mono muted">输入 {formatAmount(amountInRaw, tokenIn.decimals, 6)} {tokenIn.symbol}</span>
        </div>
        {items.map((item) => (
          <div className="breakdown-row" key={item.key}>
            <div className="breakdown-label">
              <span>{item.label}</span>
              <span className={`mono breakdown-value tone-${item.tone}`}>
                {item.text}
                <span className="breakdown-percent">（{item.percent.toFixed(2)}%）</span>
              </span>
            </div>
            <div className="breakdown-track">
              <div className={`breakdown-fill tone-${item.tone}`} style={{ width: `${Math.max(0.6, item.percent)}%` }} />
            </div>
          </div>
        ))}
        <p className="breakdown-note">
          若成交价正好触及滑点下限，最多少收 {slippageLoss.toLocaleString("en-US", { maximumFractionDigits: 4 })} {tokenOut.symbol}。
        </p>
      </div>

      <div className="modal-actions">
        <button className="secondary-button" onClick={onClose} disabled={busy}>
          取消
        </button>
        <button className="action-button modal-confirm" onClick={onConfirm} disabled={busy}>
          {busy ? "请在钱包中确认…" : "确认兑换"}
        </button>
      </div>
    </Modal>
  );
}
