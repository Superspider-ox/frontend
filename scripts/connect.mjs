// Run after deployment: node scripts/connect.mjs ../backend-project/addresses.json
import { readFile, writeFile } from "node:fs/promises";
import { Contract, JsonRpcProvider, getAddress, ZeroAddress } from "ethers";

if (!process.argv[2]) throw Error("请指定本轮部署的 addresses.json 路径");
const source = JSON.parse(await readFile(process.argv[2], "utf8"));
const target = new URL("../addresses.json", import.meta.url);
const config = {};
const rpc = new JsonRpcProvider(process.env.VITE_RPC_URL || "http://127.0.0.1:8545");
const api = process.env.VITE_API_BASE_URL || "http://127.0.0.1:3001";
const health = await (await fetch(api + "/api/health")).json();
if (Number(source.chainId) !== 31337 || (await rpc.getNetwork()).chainId !== 31337n ||
    Number(health.data?.chainId) !== 31337 || health.data.indexerError) throw Error("请检查本地链与后端状态");
for (const key of ["AMMToken","WrappedETH","PoolFactory","LiquidityPool","SwapRouter","TestToken"]) {
  if (!source[key] && key === "TestToken") { config[key] = ""; continue; }
  const address = getAddress(source[key]);
  if (address === ZeroAddress || await rpc.getCode(address) === "0x") throw Error(key + " 未部署");
  config[key] = address;
}
const factory = new Contract(config.PoolFactory, ["function getPool(address,address) view returns(address)"], rpc);
const pool = await factory.getPool(config.AMMToken,config.WrappedETH);
const {data} = await (await fetch(api + "/api/pool")).json();
if (pool !== config.LiquidityPool || getAddress(data.pool) !== pool) throw Error("前后端资金池不一致");
await writeFile(target, JSON.stringify(config,null,2) + "\n");
console.log("已同步本地部署，请重启前端。");
