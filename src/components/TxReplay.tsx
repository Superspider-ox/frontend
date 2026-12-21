import type { SwapRecord } from "../lib/types";
import { formatAmount } from "../lib/format";
import { CheckIcon, CloseIcon, ReplayIcon } from "./Icons";

interface TxReplayProps {
  record: SwapRecord;
  step: number;
  onReplay: () => void;
  onClose: () => void;
}

export function TxReplay({ record, step, onReplay, onClose }: TxReplayProps) {
  const amountIn = formatAmount(record.amountInRaw, record.tokenIn.decimals, 6);
  const amountOut = formatAmount(record.amountOutRaw, record.tokenOut.decimals, 4);

  const steps = [
    ...(record.neededApprove
      ? [{ key: "approve", title: "授权", description: `已授权路由合约，本次兑换输入 ${amountIn} ${record.tokenIn.symbol}` }]
      : []),
    { key: "submit", title: "提交", description: "兑换请求已在钱包签名，并广播到网络" },
    { key: "chain", title: "上链", description: "交易已确认。曲线展示成交前报价对应的预计储备位置。" },
    { key: "receive", title: "回看报价", description: `成交前预计收到 ${amountOut} ${record.tokenOut.symbol}` }
  ];
  const finished = step >= steps.length;

  return (
    <section className="panel replay-panel" aria-label="交易回放">
      <div className="panel-head">
        <div>
          <h2>交易回放</h2>
          <p className="panel-sub">
            {amountIn} {record.tokenIn.symbol} → 预计 {amountOut} {record.tokenOut.symbol}
          </p>
        </div>
        <button className="modal-close" onClick={onClose} aria-label="关闭回放">
          <CloseIcon />
        </button>
      </div>

      <ol className="replay-steps">
        {steps.map((item, index) => {
          const state = index < step || finished ? "done" : index === step ? "active" : "pending";
          return (
            <li key={item.key} className={`replay-step is-${state}`}>
              <span className="replay-marker">
                {state === "done" ? <CheckIcon size={14} /> : index + 1}
              </span>
              <div className="replay-text">
                <strong>{item.title}</strong>
                <span>{item.description}</span>
              </div>
            </li>
          );
        })}
      </ol>

      <div className="tx-hash">
        <span className="tx-hash-label">交易哈希</span>
        <span className="mono" title={record.hash}>
          {record.hash.slice(0, 10)}…{record.hash.slice(-6)}
        </span>
      </div>

      <div className="tx-actions">
        <button className="small-button" onClick={onReplay}>
          <ReplayIcon size={14} />
          重新播放
        </button>
        <button className="text-button" onClick={onClose}>
          关闭
        </button>
      </div>
    </section>
  );
}
