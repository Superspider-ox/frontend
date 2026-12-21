import type { LiquidityParams, PoolInfo, PoolRecord, Quote, SwapParams, TokenInfo, TxReceipt } from "../lib/types";
import type { AppError } from "./errors";

export type TxPhase = "confirming" | "submitted" | "success" | "reverted";

export interface TxStatus {
  phase: TxPhase;
  hash?: string;
}

export type TxStatusListener = (status: TxStatus) => void;

export type Result<T> = { ok: true; data: T } | { ok: false; error: AppError };

export function ok<T>(data: T): Result<T> {
  return { ok: true, data };
}

export function fail<T>(error: AppError): Result<T> {
  return { ok: false, error };
}

// 读接口按本组约定（A4）分 token / pool / quote / records 四类；
// 涉及资产变动的操作全部由钱包直接向 SwapRouter 发起交易，后端只读
export interface DexAdapter {
  getToken(owner?: string): Promise<Result<TokenInfo[]>>;
  getPool(owner?: string): Promise<Result<PoolInfo[]>>;
  getQuote(tokenIn: string, tokenOut: string, amountIn: string, slippagePercent: number): Promise<Result<Quote | null>>;
  getRecords(poolAddress: string): Promise<Result<PoolRecord[]>>;
  approve(token: string, onStatus?: TxStatusListener): Promise<Result<TxReceipt>>;
  swap(params: SwapParams): Promise<Result<TxReceipt>>;
  addLiquidity(params: LiquidityParams): Promise<Result<TxReceipt>>;
  removeLiquidity(poolAddress: string, lpAmount: string, onStatus?: TxStatusListener): Promise<Result<TxReceipt>>;
}
