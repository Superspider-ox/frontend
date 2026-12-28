import assert from "node:assert/strict";
import { build } from "esbuild";
import { Interface, AbiCoder } from "ethers";

const [a,b,p,r,f,user] = [1,2,3,4,5,6].map(n => "0x"+String(n).padStart(40,"0"));
const config = { AMMToken:a, WrappedETH:b, LiquidityPool:p, SwapRouter:r, PoolFactory:f };
const bundle = await build({entryPoints:["src/api/index.ts"],bundle:true,write:false,platform:"node",format:"esm",
  packages:"external",plugins:[{name:"deployment",setup(b) {
    b.onLoad({filter:/addresses[.]json$/},()=>({contents:JSON.stringify(config),loader:"json"}));
  }}]});
const {writeFile,unlink} = await import("node:fs/promises");
const file = new URL("./.adapter-"+process.pid+".mjs",import.meta.url);
await writeFile(file,bundle.outputFiles[0].contents);
const {api,usingMock} = await import(file.href).finally(()=>unlink(file));
assert.equal(usingMock,false);
const unit = "1000000000000000000";
const requests = [];
globalThis.fetch = async url => {
  requests.push(url);
  const data = {
    token:{token:url.searchParams.get("token"),spender:r,decimals:18,balance:"10",allowance:"1"},
    pool:{pool:p,token0:b,token1:a,reserve0:"100",reserve1:"1000",totalSupply:"20"},
    quote:{pool:p,amountIn:unit,amountOut:"200",amountOutMin:"199",reserveIn:"10",reserveOut:"20"}
  }[url.pathname.split("/").pop()];
  return Response.json({success:true,data});
};
assert.equal((await api.getToken(user)).data[1].balance,"10");
assert.equal(requests[0].searchParams.get("account"),user);
assert.equal((await api.getPool()).data[0].reserveA,"1000");
assert.equal((await api.getQuote(a,b,unit,0.5)).data.minAmountOut,"199");
assert.equal(requests.at(-1).searchParams.get("amountIn"),"1.0");
assert.equal(requests.at(-1).searchParams.get("slippageBps"),"50");

const calls = [];
const coder = AbiCoder.defaultAbiCoder();
globalThis.window = {ethereum:{async request({method,params}) {
  if(method==="eth_chainId") return "0x7a69";
  if(method==="eth_accounts") return [user];
  if(method==="eth_blockNumber") return "0x1";
  if(method==="eth_call") {
    const sig = params[0].data.slice(0,10);
    if(sig==="0x0dfe1681" || sig==="0xd21220a7") return coder.encode(["address"],[sig==="0x0dfe1681"?b:a]);
    if(sig==="0x0902f1ac") return coder.encode(["uint256","uint256"],[100,1000]);
    return coder.encode(["uint256"],[20]);
  }
  if(method==="eth_estimateGas") {calls.push(params[0]); throw Error("test stop before signing");}
  throw Error(method);
}}};
await api.approve(p);
await api.swap({amountIn:"10",amountOutMin:"1",tokenIn:a,tokenOut:b,recipient:user,deadline:100});
await api.addLiquidity({amountA:"1000",amountB:"100",tokenA:a,tokenB:b});
await api.removeLiquidity(p,"10");
const abi = new Interface(["function approve(address,uint256)",
  "function swapExactTokensForTokens(uint256,uint256,address,address,address,uint256)",
  "function addLiquidity(address,address,uint256,uint256,uint256,uint256,address,uint256)",
  "function removeLiquidity(address,address,uint256,uint256,uint256,address,uint256)"]);
assert.deepEqual(calls.map(c=>c.to),[p,r,r,r]);
const decoded = calls.map(c=>abi.parseTransaction(c));
assert.equal(decoded[0].args[0],r);
assert.deepEqual([...decoded[1].args],[10n,1n,a,b,user,100n]);
assert.deepEqual([...decoded[2].args].slice(0,7),[a,b,1000n,100n,995n,99n,user]);
assert.deepEqual([...decoded[3].args].slice(0,6),[a,b,10n,497n,49n,user]);
console.log("Adapter reads and unsigned wallet calldata passed");
