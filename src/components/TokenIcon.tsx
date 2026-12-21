import type { CSSProperties, ReactElement } from "react";
import type { TokenMeta } from "../lib/types";

const SHAPES: Record<TokenMeta["mark"], ReactElement> = {
  hex: <polygon points="12 2.5 20.5 7.25 20.5 16.75 12 21.5 3.5 16.75 3.5 7.25" />,
  ring: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="3.5" />
    </>
  ),
  diamond: <polygon points="12 2.5 21.5 12 12 21.5 2.5 12" />,
  triangle: <polygon points="12 3.5 21.5 20 2.5 20" />,
  square: <rect x="4" y="4" width="16" height="16" rx="4" />
};

export function TokenIcon({ token, size = 28 }: { token: TokenMeta; size?: number }) {
  return (
    <>
    <span
      className="token-letter"
      aria-hidden="true"
      style={{ width: size, height: size, "--token-brand": token.color } as CSSProperties}
    >
      {token.symbol.charAt(0).toUpperCase()}
    </span>
    <svg
      className="token-icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={token.color}
      strokeWidth={2}
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {SHAPES[token.mark]}
    </svg>
    </>
  );
}
