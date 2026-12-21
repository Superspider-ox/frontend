import { forwardRef } from "react";
import type { TokenInfo } from "../lib/types";
import { formatAmount, toNumberAmount } from "../lib/format";
import { TokenIcon } from "./TokenIcon";
import { ChevronDownIcon } from "./Icons";
import { AnimatedNumber } from "./AnimatedNumber";

interface TokenFieldProps {
  label: string;
  token: TokenInfo;
  amount: string;
  readOnly?: boolean;
  selectable?: boolean;
  busy?: boolean;
  displayValue?: number;
  onAmountChange: (value: string) => void;
  onTokenClick: () => void;
  onMaxClick: () => void;
  disabled?: boolean;
}

export const TokenField = forwardRef<HTMLDivElement, TokenFieldProps>(function TokenField(
  { label, token, amount, readOnly = false, selectable = true, busy = false, displayValue, onAmountChange, onTokenClick, onMaxClick, disabled = false },
  ref
) {
  const balance = toNumberAmount(token.balance, token.decimals);
  return (
    <div className={`token-field${busy ? " is-busy" : ""}`} ref={ref}>
      <div className="token-field-head">
        <span className="field-label">{label}</span>
        <span className="field-balance mono">
          余额 <AnimatedNumber key={token.address} value={balance} format={(value) => value === balance ? formatAmount(token.balance, token.decimals) : value.toLocaleString("en-US", { maximumFractionDigits: 4 })} />
          {!readOnly ? (
            <button className="max-button" onClick={onMaxClick}>
              最大
            </button>
          ) : null}
        </span>
      </div>
      <div className="token-field-body">
        {readOnly && amount !== "" && displayValue !== undefined ? (
          <AnimatedNumber
            className="amount-text"
            duration={450}
            value={displayValue}
            format={(value) => value.toLocaleString("en-US", { maximumFractionDigits: 4 })}
          />
        ) : (
          <input
            className="amount-input"
            value={amount}
            placeholder="0.0"
            inputMode="decimal"
            autoComplete="off"
            spellCheck={false}
            readOnly={readOnly}
            disabled={disabled}
            onChange={(event) => onAmountChange(event.target.value)}
          />
        )}
        {selectable ? (
          <button className="token-select" onClick={onTokenClick} aria-label={`选择${label}的代币`}>
            <span key={token.address} className="token-switch-icon"><TokenIcon token={token} size={22} /></span>
            <span>{token.symbol}</span>
            <span className="chevron">
              <ChevronDownIcon />
            </span>
          </button>
        ) : (
          <span className="token-select is-static">
            <TokenIcon token={token} size={22} />
            <span>{token.symbol}</span>
          </span>
        )}
      </div>
    </div>
  );
});
