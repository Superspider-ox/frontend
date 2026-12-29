# FluxDEX 本地联调

前端只包含 AMM / WETH 交易对。空 addresses.json 使用模拟模式。需要 Node 20+。

1. 在组员五项目安装依赖并运行 npm run compile 和 npm run node。保持节点运行。
2. 在该项目另一终端运行 npm run deploy:local，随后 npm run backend。
3. 在前端目录运行 node scripts/connect.mjs ../组员五项目/addresses.json（替换为本次部署文件实际路径）。脚本检查链 ID、代码、工厂和后端池地址后更新前端 addresses.json。勿提交本地部署地址。
4. 运行 npm run dev，钱包使用本地测试账号和 Hardhat 31337。节点或部署变更后重新同步并重启前端。默认 RPC http://127.0.0.1:8545，API http://127.0.0.1:3001。脚本读取终端环境变量 VITE_RPC_URL 和 VITE_API_BASE_URL。
5. 核对两币余额、正反向报价、路由授权、兑换回执和记录。添加后核对 LP，使用正式池集成修复版，移除时直接调用池子 removeLiquidity(liquidity, to)，无需授权 LP。普通代币授权沿用最大额度，仅在受信任的本地测试部署使用。

离线检查使用 node scripts/test-adapter.mjs。该测试在估算 gas 时终止，不签名、不发交易。真实回执和索引仍需运行整套服务验证。
