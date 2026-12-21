import { useState } from "react";
import type { TokenInfo } from "../lib/types";
import { formatAmount } from "../lib/format";
import { TokenIcon } from "./TokenIcon";
import { CloseIcon, SearchIcon } from "./Icons";
import { Modal } from "./Modal";

interface TokenSelectModalProps {
  open: boolean;
  tokens: TokenInfo[];
  activeAddress?: string;
  onClose: () => void;
  onSelect: (token: TokenInfo) => void;
}

export function TokenSelectModal({ open, tokens, activeAddress, onClose, onSelect }: TokenSelectModalProps) {
  const [keyword, setKeyword] = useState("");

  const query = keyword.trim().toLowerCase();
  const visible = query
    ? tokens.filter(
        (token) => token.symbol.toLowerCase().includes(query) || token.name.toLowerCase().includes(query)
      )
    : tokens;

  return (
    <Modal open={open} onClose={onClose} label="选择代币">
      <div className="modal-head">
        <h3>选择代币</h3>
        <button
          className="modal-close"
          onClick={() => {
            setKeyword("");
            onClose();
          }}
          aria-label="关闭"
        >
          <CloseIcon />
        </button>
      </div>
      <div className="modal-search-wrap">
        <span className="modal-search-icon">
          <SearchIcon />
        </span>
        <input
          className="modal-search"
          placeholder="搜索代币名称或符号"
          value={keyword}
          onChange={(event) => setKeyword(event.target.value)}
        />
      </div>
      <div className="token-list">
        {visible.length === 0 ? <div className="empty-state">没有匹配的代币</div> : null}
        {visible.map((token, index) => (
          <button
            key={token.address}
            className={`token-row${token.address === activeAddress ? " active" : ""}`}
            style={{ animationDelay: `${Math.min(index, 8) * 30}ms` }}
            onClick={() => {
              onSelect(token);
              setKeyword("");
              onClose();
            }}
          >
            <TokenIcon token={token} size={28} />
            <span className="token-meta">
              <span className="token-symbol">{token.symbol}</span>
              <span className="token-name">{token.name}</span>
            </span>
            <span className="token-balance mono">{formatAmount(token.balance, token.decimals)}</span>
          </button>
        ))}
      </div>
    </Modal>
  );
}
