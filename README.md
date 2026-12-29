# FluxDEX 前端｜基于 AMM 的通证交易平台

组员 4 负责 React 前端、钱包交互与前端测试。仓库仅含前端。当前移除流程对应组员 5 的正式池集成修复版，旧版模拟池不适用。**当前已完成代码适配和离线验证，真实部署、钱包签名与全链路验收仍待完成。**

## 下次接手先读

新版分支为 `feature/integration`，基于 `main` 的 `ac280db`。请从新版分支下载代码。

1. 先运行 `git status -sb` 和 `git log -3 --oneline`，保留工作区未提交的报告与资料。当前重点是正式池接口对齐，详见 [交接记录](HANDOFF.md)。原有珍珠虹彩、玻璃面板、深浅主题和减少动效偏好均应保留。
2. 在原工作区打开本地 `docs/组员4报告工作稿.md`，里面有两份 WPS 文档入口、可粘贴正文、用例和截图位置。该文件不随公开仓库发布。协作文档保留原编号和段落格式，设计图先审核再插入。
3. 拿到最终部署后按下文联调。检查真实模式、钱包网络、部署版本和健康接口，再取证。未测项填“待测”。模拟截图、组员 5 的测试日志和旧交易哈希不能作为本轮前端验收证据。

## 已实现的功能与代码入口

| 页面 | 功能 | 入口 |
|---|---|---|
| 兑换 `/` | 选币、反向兑换、滑点、授权、确认、费用、储备曲线联动和回放 | `src/pages/SwapPage.tsx`、`src/components/TxReplay.tsx` |
| 流动性 `/liquidity` | 双币授权、按比例添加、LP 份额、直接赎回 | `src/pages/LiquidityPage.tsx` |
| 池子概览 `/pool` | 价格、储备、交易量、份额和曲线读数 | `src/pages/PoolOverviewPage.tsx` |
| 池子详情 `/pool/:poolAddress` | 成交走势、记录、无常损失模拟 | `src/pages/PoolPage.tsx` |

钱包状态见 `src/context/WalletContext.tsx`，错误文案见 `src/api/errors.ts`。回放在本次页面会话内保存兑换前池状态、报价和成功回执哈希，按授权、提交、上链、回看报价分步展示。实际成交量以 Swapped 事件为准。

## 安装、检查与启动

使用 Node.js 20+，在仓库根目录执行以下命令。

```sh
npm ci
npm run typecheck
node scripts/test-adapter.mjs
npm run build
npm run dev
```

按 Vite 输出打开页面，通常为 http://localhost:5173 。静态产物在 `dist/`，部署需为客户端路由配置 index.html 回退。上轮 TypeScript 检查、离线适配测试及 Vite 构建通过。离线测试验证账户参数、储备顺序、报价单位、滑点和四种钱包调用编码，模拟钱包在估算 gas 时停止。构建有主包超过 500 kB 的提醒。

### 模拟与真实模式

- `src/api/index.ts` 依据 `addresses.json` 和 `src/api/config.ts` 选择适配器。默认地址为空，使用 `mock.ts` 演示多池。当前 `real.ts` 支持一个 AMM/WETH 池，两币按 18 位精度处理。页面的模式提示仅表示配置选择。
- 真实联调按 [本地联调说明](docs/member5-integration.md) 启动组员 5 的独立项目，依次编译、启动节点、部署、启动后端。在前端执行 `node scripts/connect.mjs ../组员五项目/addresses.json`，路径替换为本轮文件，重启 Vite。脚本会修改受 Git 跟踪的地址文件，提交前检查差异，勿发布本轮配置或私钥。
- 默认 Hardhat 31337，RPC 为 http://127.0.0.1:8545，API 为 http://127.0.0.1:3001。可用 VITE_RPC_URL 和 VITE_API_BASE_URL 覆盖。同步脚本读取终端环境变量。最小 ABI 已内置，最终合约签名变动时同步核对 ABI 和调用顺序。
- 手续费 0.3%，默认滑点 0.5%，交易截止时间 20 分钟。当前授权使用最大额度，仅限受信任的本地测试部署。前端不托管私钥。

### 接口口径

| GET 路径 | 用途及注意事项 |
|---|---|
| /api/health | 同步脚本检查链 ID 和索引错误 |
| /api/token | 按 account、token、spender 逐币查余额和路由授权 |
| /api/pool | 按 token0/1 对齐储备，读取 totalSupply、lpBalance |
| /api/quote | amountIn 用普通代币数量，slippageBps 用基点，0.5% 传 50。返回 amountOutMin 为最小单位 |
| /api/records | 分页读取 data.items，按事件和币对整理方向、时间与哈希 |

读接口解析 success/data。代币、池子、报价在网络失败或 HTTP 5xx 时尝试直读 RPC。写操作经钱包调用 approve、swapExactTokensForTokens、addLiquidity、removeLiquidity。正式池份额不可授权，移除由钱包直接调用池子的 removeLiquidity(uint256,address)，接收人为签名账户。

## 剩余工作与协作

| 负责人 | 交接内容 |
|---|---|
| 组员 1 | 确认最终接口表，执行集成流程，提供交易哈希 |
| 组员 2 | 确认正式代币、部署环境、本轮地址和版本 |
| 组员 3 | 核对正式池、工厂、定价与事件签名。组员 5 包内核心合约位于 mocks |
| 组员 4 | 写设计报告开发工具、4.2 前端交互、5.7 前端实现。执行前端测试并提供截图 |
| 组员 5 | 确认 Router、后端、索引和集成脚本，核对兑换数值并提供图 2.7 |
| 组员 6 | 汇总报告、统一格式和结论 |

联调顺序为未连接浏览 → 连接测试钱包 → 授权与正反向兑换 → 添加流动性 → 直接移除部分份额 → 核对事件、余额、份额及索引。再测错链、拒签、余额不足、授权不足与停服。

测试报告按云文档实际编号填写。2.1 图 2.4 为钱包连接，2.2 图 2.5 为兑换成功及哈希，图 2.6 为 LP 数量和占比，表 2.6 后图 2.8 由错链与拒签两张截图组成。共 5 张原图、4 幅插图。

**验收前核对**：UI-03 拒签当前走失败提示，UI-06 后端没有独立哈希过滤参数，UI-07 池详情只在记录请求成功时更新，需确认失败提示和停服降级。组员 5 的记录存储为 JSON，报告中 SQLite 描述待核对。旧接口草稿如与当前实现冲突，以最终部署源码及实测为准。
