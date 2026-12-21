import type { ReactNode } from "react";
import type { TxState } from "../lib/types";
import { shortenAddress } from "../lib/format";
import { CheckIcon } from "./Icons";

export interface TxStep {
  label: string;
  state: "pending" | "active" | "done" | "error";
}

interface TxStatusPanelProps {
  steps: TxStep[];
  tx: TxState | null;
  onRetry?: () => void;
  onClose: () => void;
  children?: ReactNode;
}

function HashRow({ hash }: { hash?: string }) {
  if (!hash) return null;
  return (
    <div className="tx-hash">
      <span className="tx-hash-label">交易哈希</span>
      <span className="mono" title={hash}>
        {shortenAddress(hash)}
      </span>
    </div>
  );
}

export function TxStatusPanel({ steps, tx, onRetry, onClose, children }: TxStatusPanelProps) {
  return (
    <div className="tx-panel">
      <ol className="stepper">
        {steps.map((step, index) => (
          <li key={step.label} className={`step is-${step.state}`}>
            <span className="step-index">{step.state === "done" ? <CheckIcon size={12} /> : index + 1}</span>
            <span className="step-label">{step.label}</span>
          </li>
        ))}
      </ol>

      {tx ? (
        <div className="tx-status" aria-live="polite">
          {tx.phase === "confirming" ? (
            <>
              <span className="indeterminate" />
              <p className="tx-hint">请在钱包中确认这笔交易</p>
            </>
          ) : null}
          {tx.phase === "submitted" ? (
            <>
              <span className="indeterminate" />
              <p className="tx-hint">交易已提交，等待上链</p>
              <HashRow hash={tx.hash} />
            </>
          ) : null}
          {tx.phase === "success" ? (
            <>
              <p className="tx-result success tx-complete"><CheckIcon size={16} />{tx.kind === "swap" ? "兑换成功" : "交易已上链"}</p>
              <HashRow hash={tx.hash} />
              {children}
              <div className="tx-actions">
                <button className="text-button" onClick={onClose}>
                  关闭
                </button>
              </div>
            </>
          ) : null}
          {tx.phase === "reverted" ? (
            <>
              <p className="tx-result danger">{tx.error?.code === "USER_REJECTED" ? "已取消签名" : "交易失败"}</p>
              <p className="tx-hint">{tx.error?.message ?? "交易未能执行"}</p>
              {tx.error?.reason ? (
                <p className="tx-reason mono" title={tx.error.reason}>
                  合约返回：{tx.error.reason}
                </p>
              ) : null}
              <HashRow hash={tx.hash} />
              <div className="tx-actions">
                {onRetry ? (
                  <button className="small-button" onClick={onRetry}>
                    重试
                  </button>
                ) : null}
                <button className="text-button" onClick={onClose}>
                  关闭
                </button>
              </div>
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
