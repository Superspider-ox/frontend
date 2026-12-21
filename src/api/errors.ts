export type ErrorCode =
  | "USER_REJECTED"
  | "INSUFFICIENT_BALANCE"
  | "INSUFFICIENT_GAS"
  | "SLIPPAGE"
  | "ALLOWANCE"
  | "CONTRACT_REVERT"
  | "RPC_TIMEOUT"
  | "UNKNOWN";

export class AppError extends Error {
  code: ErrorCode;
  reason?: string;

  constructor(code: ErrorCode, message: string, reason?: string) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.reason = reason;
  }
}

function pick(obj: unknown, key: string): unknown {
  return typeof obj === "object" && obj !== null && key in obj ? (obj as Record<string, unknown>)[key] : undefined;
}

function textOf(err: unknown): string {
  const parts: unknown[] = [
    pick(err, "message"),
    pick(err, "shortMessage"),
    pick(pick(err, "reason"), "message"),
    pick(pick(err, "data"), "message"),
    pick(pick(pick(err, "info"), "error"), "message"),
    pick(pick(err, "error"), "message"),
    typeof pick(err, "data") === "string" ? pick(err, "data") : undefined
  ];
  return parts
    .filter((part): part is string => typeof part === "string")
    .join(" | ")
    .toLowerCase();
}

// 错误分类顺序即优先级，与《接口对接清单》第五节的七类错误一一对应
export function describeError(err: unknown): AppError {
  if (err instanceof AppError) return err;

  const providerCode = pick(err, "code");
  const text = textOf(err);
  const rawMessage = typeof pick(err, "message") === "string" ? (pick(err, "message") as string) : String(err);

  if (providerCode === 4001 || providerCode === "ACTION_REJECTED" || text.includes("user rejected") || text.includes("user denied")) {
    return new AppError("USER_REJECTED", "你已在钱包中取消了请求");
  }
  if (
    text.includes("insufficient funds") ||
    text.includes("insufficient_funds") ||
    text.includes("gas required exceeds allowance")
  ) {
    return new AppError("INSUFFICIENT_GAS", "ETH 余额不足以支付手续费");
  }
  if (
    text.includes("insufficient balance") ||
    text.includes("exceeds balance") ||
    text.includes("insufficient_balance") ||
    text.includes("transfer amount exceeds balance")
  ) {
    return new AppError("INSUFFICIENT_BALANCE", "代币余额不足");
  }
  if (
    text.includes("insufficient_output_amount") ||
    text.includes("excessive_input_amount") ||
    text.includes("insufficient liquidity") ||
    text.includes("insufficient_liquidity")
  ) {
    return new AppError("SLIPPAGE", "成交价格的变动超出了滑点容差");
  }
  if (text.includes("transferhelper") || text.includes("insufficient allowance") || text.includes("allowance")) {
    return new AppError("ALLOWANCE", "需要先授权");
  }

  const revert =
    /execution reverted with reason string ["']([^"']+)["']/.exec(text) ??
    /execution reverted: ([^|\n]+)/.exec(text) ??
    /execution reverted with reason ["']([^"']+)["']/.exec(text) ??
    /"reason"\s*:\s*"([^"]+)"/.exec(text) ??
    /reverted with custom error ['"]?([a-z0-9_.#]+)['"]?/.exec(text) ??
    /error: (uniswapv2[^\n"\\]*)/.exec(text);

  if (revert) {
    const reason = revert[1].trim();
    if (/expired/i.test(reason)) {
      return new AppError("CONTRACT_REVERT", `合约拒绝了这笔交易（${reason}，交易已超过截止时间）`, reason);
    }
    return new AppError("CONTRACT_REVERT", `合约拒绝了这笔交易（${reason}）`, reason);
  }

  if (
    text.includes("timeout") ||
    text.includes("timed out") ||
    text.includes("aborted") ||
    text.includes("network error") ||
    text.includes("could not detect network") ||
    text.includes("network changed") ||
    text.includes("failed to fetch") ||
    text.includes("fetch failed") ||
    text.includes("econnrefused") ||
    text.includes("missing response")
  ) {
    return new AppError("RPC_TIMEOUT", "网络超时，请重试");
  }

  return new AppError("UNKNOWN", `交易失败：${rawMessage}`);
}