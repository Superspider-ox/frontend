import deployedAddresses from "../../addresses.json";

const env = import.meta.env;

// 本组约定（A2）：演示只用本地节点，链 ID 31337，RPC 为 http://127.0.0.1:8545
export const NETWORK = {
  chainId: 31337,
  name: "Hardhat 本地链",
  hex: "0x7a69",
  rpcUrl: (env.VITE_RPC_URL ?? "").trim() || "http://127.0.0.1:8545",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }
};

// 本组约定（3.3 关键参数）
export const FEE_PERCENT = 0.3;
export const MIN_LIQUIDITY = 1000n;
export const DEFAULT_SLIPPAGE_PERCENT = 0.5;
export const TX_DEADLINE_SECONDS = 20 * 60;

// 本组约定（A3）：部署脚本写 addresses.json，键为合约名，前端只读该文件
// 合约名按表 3 冻结：TestToken 只在本地与测试网部署，其余五个是必须项
export type ContractName = "AMMToken" | "WrappedETH" | "TestToken" | "PoolFactory" | "LiquidityPool" | "SwapRouter";

export const REQUIRED_CONTRACTS: ContractName[] = ["AMMToken", "WrappedETH", "PoolFactory", "LiquidityPool", "SwapRouter"];

const deployed: Record<string, string> = deployedAddresses;

export function contractAddress(name: ContractName): string {
  return (deployed[name] ?? "").trim();
}

export function isValidAddress(address: string): boolean {
  return /^0x[0-9a-fA-F]{40}$/.test(address.trim());
}

export const API_BASE_URL = ((env.VITE_API_BASE_URL ?? "").trim() || "http://127.0.0.1:3001").replace(/\/$/, "");

// 后端四类读接口（A4：token / pool / quote / records）。
// 路径以组员1、组员5 的接口文档为准，尚未定稿前统一收口在这里，定稿后只改这张表。
export const API_ROUTES = {
  token: "/api/token",
  pool: "/api/pool",
  quote: "/api/quote",
  records: "/api/records"
} as const;

// TODO(组员2/组员3/组员5): 把 Hardhat artifacts 里各合约的 abi 填进来（artifacts/contracts/**/*.json 的 abi 字段）
// TODO(组员2): 合并到团队仓库后确认 addresses.json 的路径与键名，TestToken、多个池子的地址如何登记
export const CONTRACT_ABIS: Record<ContractName, unknown[]> = {
  AMMToken: [],
  WrappedETH: [],
  TestToken: [],
  PoolFactory: [],
  LiquidityPool: [],
  SwapRouter: []
};

// 真实适配器需要的最小配置：五个必须合约的地址与 ABI。缺任何一项就继续用本地模拟数据。
export function missingContractConfig(): string[] {
  const missing: string[] = [];
  for (const name of REQUIRED_CONTRACTS) {
    if (!isValidAddress(contractAddress(name))) missing.push(`addresses.json 中 ${name} 不是有效地址`);
    if (!Array.isArray(CONTRACT_ABIS[name]) || CONTRACT_ABIS[name].length === 0) missing.push(`CONTRACT_ABIS.${name} 还是空的`);
  }
  return missing;
}

export function isRealConfigured(): boolean {
  return missingContractConfig().length === 0;
}