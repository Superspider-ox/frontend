import { ethers } from "ethers";
import type { PoolInfo, PoolRecord, TokenMeta, TxReceipt } from "../lib/types";
import { randomHash } from "../lib/format";
import { fail, ok, type DexAdapter, type Result, type TxStatusListener } from "./adapter";
import { AppError } from "./errors";
import { MIN_LIQUIDITY } from "./config";

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const MAX_ALLOWANCE = ethers.MaxUint256.toString();
const DEPLOY_BLOCK = 4120;
let nextBlock = DEPLOY_BLOCK + 30;

// 模拟账户：与 Hardhat 节点打印的第 1 个测试账户一致
const MOCK_ACCOUNT = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";
const ACCOUNT_1 = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8";
const ACCOUNT_2 = "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC";
const ACCOUNT_3 = "0x90F79bf6EB2c4f870365E785982E1f101E93b906";

const ether = (value: string) => ethers.parseEther(value).toString();

// 合约名按表3冻结；symbol 与精度以组员2 的合约元数据为准
// TODO(组员2): 确认 AMMToken、TestToken 的 symbol / name / decimals
export const TOKENS: TokenMeta[] = [
  { address: "0xAMMToken0000000000000000000000000000000002", symbol: "AMM", name: "AMM Token", decimals: 18, color: "#2FA36B", mark: "hex" },
  { address: "0xWrappedETH000000000000000000000000000000001", symbol: "WETH", name: "Wrapped ETH", decimals: 18, color: "#2E6FDB", mark: "diamond" },
  { address: "0xTestToken000000000000000000000000000000003", symbol: "TST", name: "Test Token", decimals: 18, color: "#F2A33C", mark: "triangle" }
];

const AMM = TOKENS[0];
const WETH = TOKENS[1];
const TST = TOKENS[2];

const balances: Record<string, string> = {
  [AMM.address]: ether("15400"),
  [WETH.address]: ether("2.485"),
  [TST.address]: ether("8120")
};

const allowances: Record<string, string> = {};

const POOL_AMM_WETH = "0xLiquidityPoolAmmWeth00000000000000000000000001";
const POOL_TST_WETH = "0xLiquidityPoolTstWeth00000000000000000000000002";
const POOL_AMM_TST = "0xLiquidityPoolAmmTst000000000000000000000000003";

// 多池：代币与封装 ETH 两个池（AMM/WETH、TST/WETH），代币与代币一个池（AMM/TST），覆盖文档 1.3 的双向兑换
const pools: PoolInfo[] = [
  {
    address: POOL_AMM_WETH,
    tokenA: AMM,
    tokenB: WETH,
    reserveA: ether("3145000"),
    reserveB: ether("412"),
    totalLiquidity: ether("36024.16"),
    myLpAmount: ether("3602.416"),
    feePercent: 0.3
  },
  {
    address: POOL_TST_WETH,
    tokenA: TST,
    tokenB: WETH,
    reserveA: ether("1443000"),
    reserveB: ether("512"),
    totalLiquidity: ether("27181.5"),
    myLpAmount: "0",
    feePercent: 0.3
  },
  {
    address: POOL_AMM_TST,
    tokenA: AMM,
    tokenB: TST,
    reserveA: ether("800000"),
    reserveB: ether("200000"),
    totalLiquidity: ether("400000"),
    myLpAmount: "0",
    feePercent: 0.3
  }
];

const now = Math.floor(Date.now() / 1000);
const MIN = 60;
const HOUR = 60 * 60;

// 交易记录按池子分桶，字段与本组约定（3.4）一致：事件类型、区块号、交易哈希、账户地址、两种资产数量、时间戳。
// amountA / amountB 始终是池子 tokenA / tokenB 的数量；Swapped 的方向看 tokenIn / tokenOut。
// 传 tokenA / tokenB 池子资产顺序的原始数量即可。
const recordsByPool: Record<string, PoolRecord[]> = {
  [POOL_AMM_WETH]: [
    { event: "LiquidityAdded", blockNumber: 4120, txHash: randomHash(), account: ACCOUNT_3, amountA: ether("2500000"), amountB: ether("350"), timestamp: now - 9 * HOUR },
    { event: "Swapped", blockNumber: 4122, txHash: randomHash(), account: ACCOUNT_1, amountA: ether("15000"), amountB: ether("2.05"), tokenIn: AMM.address, tokenOut: WETH.address, timestamp: now - 6 * HOUR },
    { event: "Swapped", blockNumber: 4124, txHash: randomHash(), account: ACCOUNT_1, amountA: ether("12000"), amountB: ether("1.5521"), tokenIn: AMM.address, tokenOut: WETH.address, timestamp: now - 4 * HOUR - 30 * MIN },
    { event: "Swapped", blockNumber: 4126, txHash: randomHash(), account: ACCOUNT_2, amountA: ether("9050"), amountB: ether("1.2"), tokenIn: WETH.address, tokenOut: AMM.address, timestamp: now - 3 * HOUR },
    { event: "LiquidityAdded", blockNumber: 4128, txHash: randomHash(), account: ACCOUNT_3, amountA: ether("400000"), amountB: ether("52"), timestamp: now - 2 * HOUR },
    { event: "Swapped", blockNumber: 4130, txHash: randomHash(), account: ACCOUNT_2, amountA: ether("24120.5"), amountB: ether("3.2"), tokenIn: WETH.address, tokenOut: AMM.address, timestamp: now - 1 * HOUR },
    { event: "Swapped", blockNumber: 4132, txHash: randomHash(), account: ACCOUNT_1, amountA: ether("8000"), amountB: ether("1.06"), tokenIn: AMM.address, tokenOut: WETH.address, timestamp: now - 35 * MIN },
    { event: "Swapped", blockNumber: 4134, txHash: randomHash(), account: ACCOUNT_2, amountA: ether("11500"), amountB: ether("1.5"), tokenIn: WETH.address, tokenOut: AMM.address, timestamp: now - 12 * MIN },
    { event: "Swapped", blockNumber: 4136, txHash: randomHash(), account: ACCOUNT_1, amountA: ether("5000"), amountB: ether("0.66"), tokenIn: AMM.address, tokenOut: WETH.address, timestamp: now - 4 * MIN }
  ],
  [POOL_TST_WETH]: [
    { event: "LiquidityAdded", blockNumber: 4121, txHash: randomHash(), account: ACCOUNT_3, amountA: ether("1200000"), amountB: ether("400"), timestamp: now - 8 * HOUR },
    { event: "Swapped", blockNumber: 4123, txHash: randomHash(), account: ACCOUNT_1, amountA: ether("8000"), amountB: ether("2.7714"), tokenIn: TST.address, tokenOut: WETH.address, timestamp: now - 5 * HOUR },
    { event: "Swapped", blockNumber: 4125, txHash: randomHash(), account: ACCOUNT_2, amountA: ether("3390"), amountB: ether("1.2"), tokenIn: WETH.address, tokenOut: TST.address, timestamp: now - 3 * HOUR - 30 * MIN },
    { event: "Swapped", blockNumber: 4127, txHash: randomHash(), account: ACCOUNT_1, amountA: ether("6000"), amountB: ether("2.13"), tokenIn: TST.address, tokenOut: WETH.address, timestamp: now - 2 * HOUR },
    { event: "Swapped", blockNumber: 4129, txHash: randomHash(), account: ACCOUNT_2, amountA: ether("2270"), amountB: ether("0.8"), tokenIn: WETH.address, tokenOut: TST.address, timestamp: now - 1 * HOUR },
    { event: "Swapped", blockNumber: 4131, txHash: randomHash(), account: ACCOUNT_1, amountA: ether("4500"), amountB: ether("1.58"), tokenIn: TST.address, tokenOut: WETH.address, timestamp: now - 25 * MIN },
    { event: "Swapped", blockNumber: 4133, txHash: randomHash(), account: ACCOUNT_2, amountA: ether("2500"), amountB: ether("0.89"), tokenIn: TST.address, tokenOut: WETH.address, timestamp: now - 8 * MIN }
  ],
  [POOL_AMM_TST]: [
    { event: "LiquidityAdded", blockNumber: 4135, txHash: randomHash(), account: ACCOUNT_3, amountA: ether("900000"), amountB: ether("225000"), timestamp: now - 6 * HOUR },
    { event: "Swapped", blockNumber: 4137, txHash: randomHash(), account: ACCOUNT_1, amountA: ether("40000"), amountB: ether("10050"), tokenIn: AMM.address, tokenOut: TST.address, timestamp: now - 4 * HOUR },
    { event: "Swapped", blockNumber: 4139, txHash: randomHash(), account: ACCOUNT_2, amountA: ether("7900"), amountB: ether("20000"), tokenIn: TST.address, tokenOut: AMM.address, timestamp: now - 2 * HOUR },
    { event: "Swapped", blockNumber: 4141, txHash: randomHash(), account: ACCOUNT_1, amountA: ether("12000"), amountB: ether("2970"), tokenIn: AMM.address, tokenOut: TST.address, timestamp: now - 1 * HOUR },
    { event: "Swapped", blockNumber: 4143, txHash: randomHash(), account: ACCOUNT_2, amountA: ether("5950"), amountB: ether("15000"), tokenIn: TST.address, tokenOut: AMM.address, timestamp: now - 20 * MIN }
  ]
};

function tokenByAddress(address: string): TokenMeta | undefined {
  return TOKENS.find((token) => token.address === address);
}

function poolOf(tokenA: string, tokenB: string): PoolInfo | undefined {
  return pools.find(
    (pool) =>
      (pool.tokenA.address === tokenA && pool.tokenB.address === tokenB) ||
      (pool.tokenA.address === tokenB && pool.tokenB.address === tokenA)
  );
}

function poolByAddress(address: string): PoolInfo | undefined {
  return pools.find((pool) => pool.address === address);
}

function numberAmount(raw: string, decimals: number): number {
  return Number(ethers.formatUnits(raw, decimals));
}

function addBalance(token: string, delta: bigint) {
  const current = BigInt(balances[token] ?? "0");
  balances[token] = (current + delta).toString();
}

// amountA / amountB 传池子资产顺序：tokenA 数量、tokenB 数量
function appendRecord(
  pool: PoolInfo,
  event: PoolRecord["event"],
  account: string,
  amountA: bigint,
  amountB: bigint,
  tokenIn?: string,
  tokenOut?: string
) {
  const list = recordsByPool[pool.address] ?? (recordsByPool[pool.address] = []);
  list.unshift({
    event,
    blockNumber: nextBlock++,
    txHash: randomHash(),
    account,
    amountA: amountA.toString(),
    amountB: amountB.toString(),
    tokenIn,
    tokenOut,
    timestamp: Math.floor(Date.now() / 1000)
  });
}

function sqrt(value: bigint): bigint {
  if (value <= 0n) return 0n;
  let x = value;
  let y = (x + 1n) / 2n;
  while (y < x) {
    x = y;
    y = (x + value / x) / 2n;
  }
  return x;
}

function tokenInfo(token: TokenMeta, owner?: string) {
  return { ...token, balance: owner ? (balances[token.address] ?? "0") : "0", allowance: owner ? (allowances[token.address] ?? "0") : "0" };
}

async function submitTransaction(
  onStatus: TxStatusListener | undefined,
  confirmDelay: number,
  onChainDelay: number,
  receipt: TxReceipt
): Promise<Result<TxReceipt>> {
  onStatus?.({ phase: "confirming" });
  await delay(confirmDelay);
  onStatus?.({ phase: "submitted", hash: receipt.hash });
  await delay(onChainDelay);
  return ok(receipt);
}

export const mockAdapter: DexAdapter = {
  async getToken(owner) {
    await delay(80);
    return ok(TOKENS.map((token) => tokenInfo(token, owner)));
  },

  async getPool(owner) {
    await delay(80);
    return ok(pools.map((pool) => ({ ...pool, myLpAmount: owner ? pool.myLpAmount : "0" })));
  },

  async getQuote(tokenInAddress, tokenOutAddress, amountInRaw, slippagePercent) {
    await delay(120);
    const tokenIn = tokenByAddress(tokenInAddress);
    const tokenOut = tokenByAddress(tokenOutAddress);
    const pool = poolOf(tokenInAddress, tokenOutAddress);
    if (!tokenIn || !tokenOut || !pool || BigInt(amountInRaw) <= 0n) return ok(null);

    const inIsA = pool.tokenA.address === tokenInAddress;
    const reserveIn = BigInt(inIsA ? pool.reserveA : pool.reserveB);
    const reserveOut = BigInt(inIsA ? pool.reserveB : pool.reserveA);
    const amountIn = BigInt(amountInRaw);
    // 恒定乘积 + 0.3% 手续费：有效输入按 997/1000 折算（对齐清单 A5）
    const amountOut = (amountIn * 997n * reserveOut) / (reserveIn * 1000n + amountIn * 997n);

    const inNum = numberAmount(reserveIn.toString(), tokenIn.decimals);
    const outNum = numberAmount(reserveOut.toString(), tokenOut.decimals);
    const midPrice = inNum > 0 ? outNum / inNum : 0;
    const executionPrice = numberAmount(amountOut.toString(), tokenOut.decimals) / numberAmount(amountInRaw, tokenIn.decimals);
    const priceImpact = midPrice > 0 && executionPrice > 0 ? Math.abs((midPrice - executionPrice) / midPrice) * 100 : 0;

    // 默认滑点 0.5% → 最少收到 = 预计输出 × (1 − 0.5%)
    const minAmountOut = (amountOut * BigInt(Math.round((100 - slippagePercent) * 100))) / 10000n;

    return ok({
      tokenIn: tokenInAddress,
      tokenOut: tokenOutAddress,
      amountIn: amountInRaw,
      amountOut: amountOut.toString(),
      minAmountOut: minAmountOut.toString(),
      priceImpact,
      executionPrice: executionPrice > 0 ? Number(executionPrice.toPrecision(10)).toString() : "0"
    });
  },

  async getRecords(poolAddress) {
    await delay(100);
    const list = recordsByPool[poolAddress] ?? [];
    // 最新在前，页面表格与后端分页口径一致
    return ok([...list].sort((a, b) => b.blockNumber - a.blockNumber));
  },

  async approve(token, onStatus) {
    const result = await submitTransaction(onStatus, 500, 700, { hash: randomHash(), gasUsed: "46210" });
    if (result.ok) allowances[token] = MAX_ALLOWANCE;
    return result;
  },

  async swap(params) {
    const tokenIn = tokenByAddress(params.tokenIn);
    const tokenOut = tokenByAddress(params.tokenOut);
    const pool = tokenIn && tokenOut ? poolOf(params.tokenIn, params.tokenOut) : undefined;

    const revertWith = async (error: AppError): Promise<Result<TxReceipt>> => {
      const hash = randomHash();
      params.onStatus?.({ phase: "confirming" });
      await delay(500);
      params.onStatus?.({ phase: "submitted", hash });
      await delay(600);
      params.onStatus?.({ phase: "reverted", hash });
      return fail(error);
    };

    if (!tokenIn || !tokenOut || !pool) {
      return revertWith(new AppError("CONTRACT_REVERT", "合约拒绝了这笔交易（INSUFFICIENT_LIQUIDITY）", "INSUFFICIENT_LIQUIDITY"));
    }
    if (params.deadline < Math.floor(Date.now() / 1000)) {
      return revertWith(new AppError("CONTRACT_REVERT", "合约拒绝了这笔交易（SwapRouter: EXPIRED，交易已超过截止时间）", "SwapRouter: EXPIRED"));
    }

    const amountIn = BigInt(params.amountIn);
    const amountOutMin = BigInt(params.amountOutMin);
    const inIsA = pool.tokenA.address === params.tokenIn;
    const reserveIn = BigInt(inIsA ? pool.reserveA : pool.reserveB);
    const reserveOut = BigInt(inIsA ? pool.reserveB : pool.reserveA);
    const amountOut = (amountIn * 997n * reserveOut) / (reserveIn * 1000n + amountIn * 997n);

    if (amountOutMin > amountOut) {
      return revertWith(new AppError("SLIPPAGE", "成交价格的变动超出了滑点容差", "SwapRouter: INSUFFICIENT_OUTPUT_AMOUNT"));
    }
    // 模拟链上价格波动：容差低于 0.1%（即 最少收到 > 预计输出 × 99.9%）时，哪怕公式算得过来也会因价格微动而失败
    if (amountOutMin * 1000n > amountOut * 999n) {
      return revertWith(new AppError("SLIPPAGE", "成交价格的变动超出了滑点容差", "SwapRouter: INSUFFICIENT_OUTPUT_AMOUNT"));
    }

    if (inIsA) {
      pool.reserveA = (reserveIn + amountIn).toString();
      pool.reserveB = (reserveOut - amountOut).toString();
    } else {
      pool.reserveB = (reserveIn + amountIn).toString();
      pool.reserveA = (reserveOut - amountOut).toString();
    }
    addBalance(params.tokenIn, -amountIn);
    addBalance(params.tokenOut, amountOut);
    // Swapped 记录按池子资产顺序记账，方向由 tokenIn / tokenOut 区分
    appendRecord(
      pool,
      "Swapped",
      params.recipient,
      inIsA ? amountIn : amountOut,
      inIsA ? amountOut : amountIn,
      params.tokenIn,
      params.tokenOut
    );

    return submitTransaction(params.onStatus, 500, 700, { hash: randomHash(), gasUsed: "128406" });
  },

  async addLiquidity(params) {
    const pool = poolOf(params.tokenA, params.tokenB);
    const tokenA = tokenByAddress(params.tokenA);
    const tokenB = tokenByAddress(params.tokenB);
    if (!pool || !tokenA || !tokenB) return fail(new AppError("UNKNOWN", "未找到对应的资金池"));

    const amountA = BigInt(params.amountA);
    const amountB = BigInt(params.amountB);
    if (amountA <= 0n || amountB <= 0n) return fail(new AppError("UNKNOWN", "两种代币都要存入大于 0 的数量"));

    const result = await submitTransaction(params.onStatus, 500, 700, { hash: randomHash(), gasUsed: "172940" });
    if (!result.ok) return result;

    const total = BigInt(pool.totalLiquidity);
    // params.tokenA 是否就是池子的 tokenA；不是则入参顺序与池子资产顺序相反
    const sameOrder = tokenA.address === pool.tokenA.address;
    const poolAmountA = sameOrder ? amountA : amountB;
    const poolAmountB = sameOrder ? amountB : amountA;

    const lpMinted = total === 0n ? sqrt(poolAmountA * poolAmountB) - MIN_LIQUIDITY : (poolAmountA * total) / BigInt(pool.reserveA);
    pool.reserveA = (BigInt(pool.reserveA) + poolAmountA).toString();
    pool.reserveB = (BigInt(pool.reserveB) + poolAmountB).toString();
    pool.totalLiquidity = (total + lpMinted).toString();
    pool.myLpAmount = (BigInt(pool.myLpAmount) + lpMinted).toString();

    addBalance(params.tokenA, -amountA);
    addBalance(params.tokenB, -amountB);
    appendRecord(pool, "LiquidityAdded", MOCK_ACCOUNT, poolAmountA, poolAmountB);

    return result;
  },

  async removeLiquidity(poolAddress, lpAmount, onStatus) {
    const pool = poolByAddress(poolAddress);
    const myLp = BigInt(pool?.myLpAmount ?? "0");
    if (!pool || myLp <= 0n || BigInt(lpAmount) <= 0n || BigInt(lpAmount) > myLp) {
      return fail(new AppError("UNKNOWN", "未找到对应的流动性持仓"));
    }

    const result = await submitTransaction(onStatus, 500, 700, { hash: randomHash(), gasUsed: "151220" });
    if (!result.ok) return result;

    const removeAmount = BigInt(lpAmount);
    const total = BigInt(pool.totalLiquidity);
    const amountA = (BigInt(pool.reserveA) * removeAmount) / total;
    const amountB = (BigInt(pool.reserveB) * removeAmount) / total;

    pool.reserveA = (BigInt(pool.reserveA) - amountA).toString();
    pool.reserveB = (BigInt(pool.reserveB) - amountB).toString();
    pool.totalLiquidity = (total - removeAmount).toString();
    pool.myLpAmount = (myLp - removeAmount).toString();
    addBalance(pool.tokenA.address, amountA);
    addBalance(pool.tokenB.address, amountB);
    appendRecord(pool, "LiquidityRemoved", MOCK_ACCOUNT, amountA, amountB);

    return result;
  }
};