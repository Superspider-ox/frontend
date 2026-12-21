import type { PoolInfo, PoolRecord, TokenMeta } from "./types";
import { toNumberAmount } from "./format";

// 统一价格口径（对齐清单 A5）：储备比，按代币精度换算后展示，"1 tokenB ≈ x tokenA"
export interface TradePoint {
  blockNumber: number;
  timestamp: number;
  txHash: string;
  price: number;
  amountA: string;
  amountB: string;
  tokenIn?: string;
  tokenOut?: string;
}

export interface TradeAmounts {
  amountA: string;
  amountB: string;
  tokenIn?: string;
  tokenOut?: string;
}

export interface TradeSides {
  inIsA: boolean;
  tokenIn: TokenMeta;
  tokenOut: TokenMeta;
  amountIn: string;
  amountOut: string;
}

// 当前储备价：1 tokenB ≈ x tokenA
export function currentPriceOf(pool: PoolInfo): number {
  const a = toNumberAmount(pool.reserveA, pool.tokenA.decimals);
  const b = toNumberAmount(pool.reserveB, pool.tokenB.decimals);
  return a > 0 && b > 0 ? a / b : 0;
}

// 成交价同口径：一笔兑换里池子 tokenA 数量 ÷ tokenB 数量，与方向无关
export function tradePrice(record: TradeAmounts, pool: PoolInfo): number {
  const a = toNumberAmount(record.amountA, pool.tokenA.decimals);
  const b = toNumberAmount(record.amountB, pool.tokenB.decimals);
  return a > 0 && b > 0 ? a / b : 0;
}

// amountA / amountB 按池子资产顺序记账（tokenA / tokenB 数量），方向看 tokenIn / tokenOut
export function tradeSides(record: TradeAmounts, pool: PoolInfo): TradeSides {
  const inIsA = record.tokenIn ? record.tokenIn.toLowerCase() === pool.tokenA.address.toLowerCase() : true;
  return inIsA
    ? { inIsA: true, tokenIn: pool.tokenA, tokenOut: pool.tokenB, amountIn: record.amountA, amountOut: record.amountB }
    : { inIsA: false, tokenIn: pool.tokenB, tokenOut: pool.tokenA, amountIn: record.amountB, amountOut: record.amountA };
}

// 取 Swapped 记录，按区块号从旧到新排列，供价格走势图使用
export function swapPoints(records: PoolRecord[] | null | undefined, pool: PoolInfo): TradePoint[] {
  if (!records) return [];
  return records
    .filter((record) => record.event === "Swapped")
    .map((record) => ({
      blockNumber: record.blockNumber,
      timestamp: record.timestamp,
      txHash: record.txHash,
      price: tradePrice(record, pool),
      amountA: record.amountA,
      amountB: record.amountB,
      tokenIn: record.tokenIn,
      tokenOut: record.tokenOut
    }))
    .filter((point) => point.price > 0 && Number.isFinite(point.price))
    .sort((left, right) => left.blockNumber - right.blockNumber);
}

export function formatPrice(value: number): string {
  if (!Number.isFinite(value) || value === 0) return "0";
  if (value >= 1000) return value.toLocaleString("en-US", { maximumFractionDigits: 2 });
  if (value >= 1) return value.toLocaleString("en-US", { maximumFractionDigits: 4 });
  return Number(value.toPrecision(4)).toString();
}