import { ethers } from "ethers";
import type { PoolInfo, PoolRecord, TokenMeta, TxReceipt } from "../lib/types";
import { fail, ok, type DexAdapter, type Result, type TxStatusListener } from "./adapter";
import { AppError, describeError } from "./errors";
import { API_BASE_URL, API_ROUTES, CONTRACT_ABIS, NETWORK, TX_DEADLINE_SECONDS,
  FEE_PERCENT, DEFAULT_SLIPPAGE_PERCENT, contractAddress } from "./config";

const amm = contractAddress("AMMToken");
const weth = contractAddress("WrappedETH");
const pool = contractAddress("LiquidityPool");
const router = contractAddress("SwapRouter");
export const realTokens: TokenMeta[] = [
  { address: amm, symbol: "AMM", name: "AMM Token", decimals: 18, color: "#2FA36B", mark: "hex" },
  { address: weth, symbol: "WETH", name: "Wrapped ETH", decimals: 18, color: "#2E6FDB", mark: "diamond" }
];
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const rpc = () => new ethers.JsonRpcProvider(NETWORK.rpcUrl, NETWORK.chainId, { staticNetwork: true });
const lp = (runner: ethers.ContractRunner) => new ethers.Contract(pool, CONTRACT_ABIS.LiquidityPool, runner);

async function result<T>(fn: () => Promise<T>): Promise<Result<T>> {
  try { return ok(await fn()); }
  catch (e) { return fail(e instanceof AppError ? e : describeError(e)); }
}

async function get<T>(path: string, params: Record<string,string>, fallback?: () => Promise<T>): Promise<T> {
  const url = new URL(API_BASE_URL + path);
  url.search = new URLSearchParams(params).toString();
  let response: Response;
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(6000) });
  } catch {
    if (fallback) return fallback();
    throw new AppError("RPC_TIMEOUT", "交易记录服务不可用");
  }
  if (response.status >= 500 && fallback) return fallback();
  const json = await response.json();
  if (!response.ok || !json.success) throw new AppError("UNKNOWN", json.error || "接口请求失败");
  return json.data;
}

type PoolData = {pool:string; token0:string; token1:string; reserve0:string; reserve1:string;
  totalSupply:string; lpBalance?:string};

async function chainPool(provider: ethers.ContractRunner, account?:string): Promise<PoolData> {
  const c = lp(provider);
  const [token0, token1, reserves, supply, balance] = await Promise.all([
    c.token0(), c.token1(), c.getReserves(), c.totalSupply(), account ? c.balanceOf(account) : 0n
  ]);
  return {pool, token0, token1, reserve0:String(reserves[0]), reserve1:String(reserves[1]),
    totalSupply:String(supply), lpBalance:String(balance)};
}

function ordered(p:PoolData) {
  const direct = same(p.token0, amm);
  if (!same(p.pool,pool) || !same(p.token1,direct ? weth : amm) || !same(p.token0,direct ? amm : weth))
    throw new AppError("UNKNOWN","资金池与本地部署不一致");
  return direct ? [p.reserve0,p.reserve1] : [p.reserve1,p.reserve0];
}

type Log = {eventType:PoolRecord["event"]; transactionHash:string; account:string; timestamp:number;
  blockNumber:number; contractAddress:string; args:Record<string,string>};

async function records(address:string, provider:ethers.ContractRunner) {
  if (!same(address,pool)) return [];
  const zeroIsA = same(await lp(provider).token0(),amm);
  const rows:PoolRecord[] = [];
  for (let page=1; ; page++) {
    const data = await get<{items:Log[];pagination:{totalPages:number}}>(API_ROUTES.records,{page:String(page),pageSize:"100"});
    for (const row of data.items) {
      const {args, eventType:event} = row;
      const swap = event === "Swapped";
      if (swap) {
        if (!same(row.contractAddress,router) || !same(args.tokenIn,same(args.tokenOut,amm) ? weth : amm)
          || !same(args.tokenOut,same(args.tokenIn,amm) ? weth : amm)) continue;
      } else if (!same(row.contractAddress,pool) || !["LiquidityAdded","LiquidityRemoved"].includes(event)) continue;
      const [x,y] = swap ? [args.amountIn,args.amountOut] : [args.amount0,args.amount1];
      const forward = swap ? same(args.tokenIn,amm) : zeroIsA;
      rows.push({event,txHash:row.transactionHash,blockNumber:row.blockNumber,account:row.account,
        timestamp:row.timestamp,amountA:forward ? x : y,amountB:forward ? y : x,
        tokenIn:swap ? (forward ? amm : weth) : undefined,tokenOut:swap ? (forward ? weth : amm) : undefined});
    }
    if (page >= data.pagination.totalPages || !data.items.length) return rows;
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
  const provider = rpc();
  const minimum = (n:bigint) => n * BigInt(10000 - Math.round(DEFAULT_SLIPPAGE_PERCENT * 100)) / 10000n;
  const deadline = () => Math.floor(Date.now()/1000) + TX_DEADLINE_SECONDS;
  async function writeTx(status:TxStatusListener|undefined,
    fn:(c:ethers.Contract,signer:ethers.Signer)=>Promise<ethers.ContractTransactionResponse>) {
    return result(async () => {
      const signer = await getSigner();
      const c = new ethers.Contract(router, CONTRACT_ABIS.SwapRouter, signer);
      const sent = await sendTransaction(status, () => fn(c,signer));
      if (!sent.ok) throw sent.error;
      return sent.data;
    });
  }
  return {
    getToken: account => result(() => Promise.all(realTokens.map(async meta => {
      if (!account) return {...meta,balance:"0",allowance:"0"};
      const token = meta.address;
      const data = await get<{token:string;spender:string;balance:string;allowance:string;decimals:number}>(
        API_ROUTES.token,{token,account,spender:router},async () => {
          const c = new ethers.Contract(token,CONTRACT_ABIS.AMMToken,provider);
          const [balance,allowance] = await Promise.all([c.balanceOf(account),c.allowance(account,router)]);
          return {token,spender:router,balance:String(balance),allowance:String(allowance),decimals:18};
        });
      if (!same(data.token,token) || !same(data.spender,router) || data.decimals !== meta.decimals)
        throw new AppError("UNKNOWN","代币配置不一致");
      return {...meta,balance:data.balance,allowance:data.allowance};
    }))),
    getPool: account => result(async ():Promise<PoolInfo[]> => {
      const params:Record<string,string> = {tokenA:amm,tokenB:weth};
      if (account) params.account = account;
      const p = await get<PoolData>(API_ROUTES.pool,params,()=>chainPool(provider,account));
      const [reserveA,reserveB] = ordered(p);
      return [{address:pool,tokenA:realTokens[0],tokenB:realTokens[1],reserveA,reserveB,
        totalLiquidity:p.totalSupply,myLpAmount:p.lpBalance ?? "0",feePercent:FEE_PERCENT,
        lpAllowance:account ? String(await lp(provider).allowance(account,router)) : "0"}];
    }),
    getQuote: (tokenIn,tokenOut,amountIn,slippage) => result(async () => {
      const bps = Math.round(slippage*100);
      const input = BigInt(amountIn);
      if (input <= 0n || bps < 0 || bps > 10000) return null;
      const q = await get<{pool:string;amountIn:string;amountOut:string;amountOutMin:string;reserveIn:string;reserveOut:string}>(
        API_ROUTES.quote,{tokenIn,tokenOut,amountIn:ethers.formatUnits(input,18),slippageBps:String(bps)}, async () => {
          const reserves = ordered(await chainPool(provider));
          const [reserveIn,reserveOut] = same(tokenIn,amm) ? reserves : reserves.reverse();
          const out = input*997n*BigInt(reserveOut)/(BigInt(reserveIn)*1000n+input*997n);
          return {pool,amountIn,amountOut:String(out),amountOutMin:String(out*BigInt(10000-bps)/10000n),reserveIn,reserveOut};
        });
      if (!same(q.pool,pool) || q.amountIn !== amountIn || BigInt(q.amountOut)<=0n ||
        BigInt(q.amountOutMin)!==BigInt(q.amountOut)*BigInt(10000-bps)/10000n) return null;
      const price = Number(q.amountOut)/Number(input);
      return {tokenIn,tokenOut,amountIn,amountOut:q.amountOut,minAmountOut:q.amountOutMin,
        executionPrice:String(Number(price.toPrecision(10))),priceImpact:Math.abs(1-price*Number(q.reserveIn)/Number(q.reserveOut))*100};
    }),
    getRecords: address => result(()=>records(address,provider)),
    approve: (token,status) => writeTx(status,async (_,signer) => {
      const c = new ethers.Contract(token,CONTRACT_ABIS.AMMToken,signer);
      return c.approve(router,ethers.MaxUint256);
    }),
    swap: p => writeTx(p.onStatus,async c => c.swapExactTokensForTokens(
      p.amountIn,p.amountOutMin,p.tokenIn,p.tokenOut,p.recipient,p.deadline)),
    addLiquidity: p => writeTx(p.onStatus,async (c,signer) => c.addLiquidity(
      p.tokenA,p.tokenB,p.amountA,p.amountB,minimum(BigInt(p.amountA)),minimum(BigInt(p.amountB)),
      await signer.getAddress(),deadline())),
    removeLiquidity: (address,amount,status) => writeTx(status,async (c,signer) => {
      if (!same(address,pool)) throw new AppError("UNKNOWN","资金池地址不一致");
      const p = await chainPool(signer);
      const [a,b] = ordered(p);
      const share = (r:string) => minimum(BigInt(r)*BigInt(amount)/BigInt(p.totalSupply));
      return c.removeLiquidity(amm,weth,amount,share(a),share(b),await signer.getAddress(),deadline());
    })
  };
}
