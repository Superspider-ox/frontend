import type { AppError } from "../api/errors";
import type { TxPhase, TxStatusListener } from "../api/adapter";

export type TokenMark = "hex" | "ring" | "diamond" | "triangle" | "square";

export interface TokenMeta {
  address: string;
  symbol: string;
  name: string;
  decimals: number;
  color: string;
  mark: TokenMark;
}

// token 接口：余额与授权额度都按最小单位字符串传递
export interface TokenInfo extends TokenMeta {
  balance: string;
  allowance: string;
}

// pool 接口：储备、LP 总量与我的份额（文档 2.3「池子信息」）
export interface PoolInfo {
  address: string;
  tokenA: TokenMeta;
  tokenB: TokenMeta;
  reserveA: string;
  reserveB: string;
  totalLiquidity: string;
  lpAllowance?: string;
  myLpAmount: string;
  feePercent: number;
}

export interface Quote {
  tokenIn: string;
  tokenOut: string;
  amountIn: string;
  amountOut: string;
  minAmountOut: string;
  priceImpact: number;
  executionPrice: string;
}

// 本组约定（3.4）：只索引 Transfer、Approval、LiquidityAdded、LiquidityRemoved、Swapped 五类事件，
// 索引字段为区块号、交易哈希、账户地址、两种资产数量与时间戳
// TODO(组员1/组员5): 字段名以接口文档为准，拿到文档后如有出入只改这里和 api/real.ts
export type RecordEvent = "Transfer" | "Approval" | "LiquidityAdded" | "LiquidityRemoved" | "Swapped";

export interface PoolRecord {
  event: RecordEvent;
  blockNumber: number;
  txHash: string;
  account: string;
  amountA: string;
  amountB: string;
  timestamp: number;
  // Swapped 记录里标记输入 / 输出代币；接口文档未定前先按此扩展，拿到文档后以文档为准
  tokenIn?: string;
  tokenOut?: string;
}

export interface TxReceipt {
  hash: string;
  gasUsed: string;
}

export interface SwapParams {
  tokenIn: string;
  tokenOut: string;
  amountIn: string;
  amountOutMin: string;
  deadline: number;
  recipient: string;
  onStatus?: TxStatusListener;
}

export interface LiquidityParams {
  tokenA: string;
  tokenB: string;
  amountA: string;
  amountB: string;
  onStatus?: TxStatusListener;
}

export interface SwapRecord {
  pool: PoolInfo;
  tokenIn: TokenMeta;
  tokenOut: TokenMeta;
  amountInRaw: string;
  amountOutRaw: string;
  hash: string;
  neededApprove: boolean;
}

export interface TxState {
  kind: "approve" | "swap" | "add" | "remove";
  phase: TxPhase;
  hash?: string;
  error?: AppError;
}
