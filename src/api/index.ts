import { mockAdapter, TOKENS as mockTokens } from "./mock";
import { createRealAdapter, realTokens } from "./real";
import { isRealConfigured, missingContractConfig } from "./config";
import type { DexAdapter, Result, TxPhase, TxStatus, TxStatusListener } from "./adapter";

// 约定（A3 / A4）：addresses.json 与 CONTRACT_ABIS 填齐后自动切到真实适配器（后端读 + 钱包写合约），
// 否则继续使用本地模拟数据。页面代码只认 DexAdapter，不需要改。
export const usingMock = !isRealConfigured();
export const api: DexAdapter = usingMock ? mockAdapter : createRealAdapter();

if (usingMock && import.meta.env.DEV) {
  console.info(`[FluxDEX] 当前使用本地模拟数据，接入真实合约还缺：\n- ${missingContractConfig().join("\n- ")}`);
}

export const TOKENS = usingMock ? mockTokens : realTokens;
export { mockAdapter };
export type { DexAdapter, Result, TxPhase, TxStatus, TxStatusListener };
export {
  contractAddress,
  NETWORK,
  API_BASE_URL,
  API_ROUTES,
  CONTRACT_ABIS,
  FEE_PERCENT,
  MIN_LIQUIDITY,
  DEFAULT_SLIPPAGE_PERCENT,
  TX_DEADLINE_SECONDS,
  missingContractConfig,
  isRealConfigured
} from "./config";
export type { ContractName } from "./config";
export { AppError, describeError } from "./errors";
export type { AppError as AppErrorType, ErrorCode } from "./errors";