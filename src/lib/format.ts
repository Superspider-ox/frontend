import { ethers } from "ethers";

export function formatNumber(value: number, maxFraction = 4): string {
  if (!Number.isFinite(value)) return "0";
  return value.toLocaleString("en-US", { maximumFractionDigits: maxFraction });
}

export function trimNumber(value: number, maxFraction = 6): string {
  if (!Number.isFinite(value)) return "";
  return value.toFixed(maxFraction).replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");
}

export function sanitizeAmountInput(value: string, decimals: number): string {
  let next = value.replace(/,/g, "").replace(/[^\d.]/g, "");
  const firstDot = next.indexOf(".");
  if (firstDot !== -1) {
    next = `${next.slice(0, firstDot + 1)}${next.slice(firstDot + 1).replace(/\./g, "")}`;
  }
  // 去掉多余的整数前导零（保留 "0.xxx" 里的 0）
  next = next.replace(/^0+(?=\d)/, "");
  const fractionLength = next.length - 1 - (firstDot === -1 ? next.length : firstDot);
  if (fractionLength > decimals) {
    next = next.slice(0, next.length - (fractionLength - decimals));
  }
  return next;
}

export function validateAmount(value: string, decimals: number): string | null {
  if (value === "") return null;
  if (!/^\d*\.?\d*$/.test(value) || !Number.isFinite(Number(value))) return "请输入有效的金额";
  if (Number(value) <= 0) return "金额必须大于 0";
  const fraction = value.split(".")[1] ?? "";
  if (fraction.length > decimals) return `最多支持 ${decimals} 位小数`;
  return null;
}

export function parseAmount(value: string, decimals: number): string {
  const trimmed = value.trim();
  if (trimmed === "" || !/^\d*\.?\d*$/.test(trimmed)) {
    return "0";
  }
  try {
    return ethers.parseUnits(trimmed === "." ? "0" : trimmed, decimals).toString();
  } catch {
    return "0";
  }
}

export function formatAmount(raw: string, decimals: number, maxFraction = 6): string {
  try {
    const value = Number(ethers.formatUnits(raw, decimals));
    if (!Number.isFinite(value)) return "0";
    return value.toLocaleString("en-US", { maximumFractionDigits: maxFraction });
  } catch {
    return "0";
  }
}

export function toNumberAmount(raw: string, decimals: number): number {
  try {
    const value = Number(ethers.formatUnits(raw, decimals));
    return Number.isFinite(value) ? value : 0;
  } catch {
    return 0;
  }
}

export function shortenAddress(address: string): string {
  if (address.length < 12) return address;
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

export function randomHash(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return `0x${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}`;
}
