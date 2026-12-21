import { ethers } from "ethers";
import type { LiquidityParams, PoolInfo, PoolRecord, Quote, SwapParams, TokenInfo, TxReceipt } from "../lib/types";
import { fail, ok, type DexAdapter, type Result, type TxStatusListener } from "./adapter";
import { AppError, describeError } from "./errors";
import {
  API_BASE_URL,
  API_ROUTES,
  CONTRACT_ABIS,
  NETWORK,
  TX_DEADLINE_SECONDS,
  contractAddress,
  type ContractName
} from "./config";

// 真实适配器：读接口走后端（组员5，对应清单 A4 的 token / pool / quote / records），
// 写接口全部由用户钱包向合约直接发起交易，后端只读不写。
//
// 组员3 的 SwapRouter 冻结接口后，若方法名或参数顺序与下方不一致，只需要改本文件里的
// 三个调用：router.swap / router.addLiquidity / router.removeLiquidity。

const FETCH_TIMEOUT_MS = 12_000;
const ERC20_FALLBACK_ABI = [
  "function balanceOf(address) view returns (uint256)",
  "function allowance(address,address) view returns (uint256)",
  "function approve(address,uint256) returns (bool)",
  "function decimals() view returns (uint8)",
  "function symbol() view returns (string)",
  "function name() view returns (string)"
];
const TOKEN_CONTRACTS: ContractName[] = ["AMMToken", "WrappedETH", "TestToken"];

interface BackendErrorPayload {
  code?: string;
  message?: string;
  reason?: string;
}

function normalizeRoute(route: string): string {
  return route.startsWith("/") ? route : `/${route}`;
}

// 后端统一返回 Result<T>：{ ok: true, data } 或 { ok: false, error }。
// 若后端直接返回裸数据也兼容。
async function requestJson<T>(route: string, params: Record<string, string | undefined>): Promise<Result<T>> {
  const url = new URL(`${API_BASE_URL}${normalizeRoute(route)}`);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") url.searchParams.set(key, value);
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(url.toString(), { headers: { Accept: "application/json" }, signal: controller.signal });
    if (!response.ok) {
      return fail(new AppError("UNKNOWN", `后端接口返回 ${response.status}，请确认后端服务已启动（${API_BASE_URL}）`));
    }
    const payload: unknown = await response.json();
    if (typeof payload === "object" && payload !== null && "ok" in payload) {
      const wrapped = payload as { ok: boolean; data?: T; error?: BackendErrorPayload };
      if (wrapped.ok) return ok(wrapped.data as T);
      return fail(
        new AppError(
          (wrapped.error?.code as AppError["code"]) ?? "UNKNOWN",
          wrapped.error?.message ?? "后端返回了错误",
          wrapped.error?.reason
        )
      );
    }
    return ok(payload as T);
  } catch {
    return fail(new AppError("RPC_TIMEOUT", `后端接口请求超时，请检查后端服务（${API_BASE_URL}）是否已启动`));
  } finally {
    window.clearTimeout(timer);
  }
}

function getProvider(): ethers.BrowserProvider {
  if (typeof window === "undefined" || !window.ethereum) {
    throw new AppError("UNKNOWN", "未检测到钱包插件，请先安装 MetaMask 后再连接");
  }
  return new ethers.BrowserProvider(window.ethereum);
}

async function getSigner(): Promise<ethers.Signer> {
  const provider = getProvider();
  const network = await provider.getNetwork();
  if (Number(network.chainId) !== NETWORK.chainId) {
    throw new AppError("UNKNOWN", `当前网络不是约定的${NETWORK.name}（链 ID ${NETWORK.chainId}），请先切换网络`);
  }
  return provider.getSigner();
}

function contract(name: ContractName, runner: ethers.ContractRunner): ethers.Contract {
  const address = contractAddress(name);
  const abi = CONTRACT_ABIS[name];
  if (!address || !Array.isArray(abi) || abi.length === 0) {
    throw new AppError("UNKNOWN", `合约 ${name} 还没有配置地址或 ABI，请按《接口对接清单》填写后再试`);
  }
  return new ethers.Contract(address, abi as ethers.InterfaceAbi, runner);
}

function tokenAbi(tokenAddress: string): ethers.InterfaceAbi {
  const target = tokenAddress.toLowerCase();
  for (const name of TOKEN_CONTRACTS) {
    if (contractAddress(name).toLowerCase() === target && CONTRACT_ABIS[name].length > 0) {
      return CONTRACT_ABIS[name] as ethers.InterfaceAbi;
    }
  }
  return ERC20_FALLBACK_ABI;
}

async function sendTransaction(
  onStatus: TxStatusListener | undefined,
  send: () => Promise<ethers.ContractTransactionResponse>
): Promise<Result<TxReceipt>> {
  let hash: string | undefined;
  try {
    onStatus?.({ phase: "confirming" });
    const tx = await send();
    hash = tx.hash;
    onStatus?.({ phase: "submitted", hash });
    const receipt = await tx.wait();
    if (!receipt || receipt.status === 0) {
      throw new AppError("CONTRACT_REVERT", "合约拒绝了这笔交易（交易回滚）");
    }
    return ok({ hash: receipt.hash, gasUsed: receipt.gasUsed.toString() });
  } catch (err) {
    const error = err instanceof AppError ? err : describeError(err);
    onStatus?.({ phase: "reverted", hash });
    return fail(error);
  }
}

export function createRealAdapter(): DexAdapter {
  return {
    async getToken(owner) {
      return requestJson<TokenInfo[]>(API_ROUTES.token, { owner });
    },

    async getPool(owner) {
      return requestJson<PoolInfo[]>(API_ROUTES.pool, { owner });
    },

    async getQuote(tokenIn, tokenOut, amountIn, slippagePercent) {
      return requestJson<Quote | null>(API_ROUTES.quote, {
        tokenIn,
        tokenOut,
        amountIn,
        slippagePercent: String(slippagePercent)
      });
    },

    async getRecords(poolAddress) {
      return requestJson<PoolRecord[]>(API_ROUTES.records, { pool: poolAddress });
    },

    // 授权对象是 SwapRouter，不是池子（见《对齐清单》6.4 常见问题）
    async approve(token, onStatus) {
      try {
        const signer = await getSigner();
        const erc20 = new ethers.Contract(token, tokenAbi(token), signer);
        return await sendTransaction(
          onStatus,
          () => erc20.approve(contractAddress("SwapRouter"), ethers.MaxUint256) as Promise<ethers.ContractTransactionResponse>
        );
      } catch (err) {
        return fail(describeError(err));
      }
    },

    // SwapRouter.swap(address tokenIn, address tokenOut, uint256 amountIn, uint256 amountOutMin, address to, uint256 deadline)
    async swap(params: SwapParams) {
      try {
        const signer = await getSigner();
        const router = contract("SwapRouter", signer);
        return await sendTransaction(
          params.onStatus,
          () =>
            router.swap(
              params.tokenIn,
              params.tokenOut,
              params.amountIn,
              params.amountOutMin,
              params.recipient,
              params.deadline
            ) as Promise<ethers.ContractTransactionResponse>
        );
      } catch (err) {
        return fail(describeError(err));
      }
    },

    // SwapRouter.addLiquidity(address tokenA, address tokenB, uint256 amountA, uint256 amountB, address to, uint256 deadline)
    async addLiquidity(params: LiquidityParams) {
      try {
        const signer = await getSigner();
        const router = contract("SwapRouter", signer);
        const owner = await signer.getAddress();
        const deadline = Math.floor(Date.now() / 1000) + TX_DEADLINE_SECONDS;
        return await sendTransaction(
          params.onStatus,
          () =>
            router.addLiquidity(
              params.tokenA,
              params.tokenB,
              params.amountA,
              params.amountB,
              owner,
              deadline
            ) as Promise<ethers.ContractTransactionResponse>
        );
      } catch (err) {
        return fail(describeError(err));
      }
    },

    // SwapRouter.removeLiquidity(address pool, uint256 liquidity, uint256 amountAMin, uint256 amountBMin, address to, uint256 deadline)
    // 赎回数量按 LP 份额与池子储备比例计算；最小赎回量前端暂传 0，由合约按份额折算。
    async removeLiquidity(poolAddress, lpAmount, onStatus) {
      try {
        const signer = await getSigner();
        const router = contract("SwapRouter", signer);
        const owner = await signer.getAddress();
        const deadline = Math.floor(Date.now() / 1000) + TX_DEADLINE_SECONDS;
        return await sendTransaction(
          onStatus,
          () =>
            router.removeLiquidity(
              poolAddress,
              lpAmount,
              0n,
              0n,
              owner,
              deadline
            ) as Promise<ethers.ContractTransactionResponse>
        );
      } catch (err) {
        return fail(describeError(err));
      }
    }
  };
}