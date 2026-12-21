import { useRef, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { useHoverReflection } from "../lib/useHoverReflection";
import { useWallet } from "../context/WalletContext";
import { useTheme } from "../context/ThemeContext";
import { NETWORK } from "../api/config";
import { usingMock } from "../api";
import { shortenAddress } from "../lib/format";
import { SelectionCapsule } from "./SelectionCapsule";
import { PearlBackdrop } from "./PearlBackdrop";
import { FluxMark } from "./FluxMark";
import { MoonIcon, SunIcon } from "./Icons";

const NAV_ITEMS = [
  { to: "/", end: true, label: "兑换" },
  { to: "/liquidity", end: false, label: "流动性" },
  { to: "/pool", end: false, label: "池子概览" }
];

export function Layout({ children }: { children: React.ReactNode }) {
  const { address, chainId, chainName, nativeBalance, isSupportedChain, isConnecting, error, hasProvider, connect, disconnect, switchChain, clearError } = useWallet();
  const { theme, toggleTheme } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const shellRef = useRef<HTMLDivElement>(null);
  useHoverReflection(shellRef);
  const navRef = useRef<HTMLElement>(null);
  const { pathname } = useLocation();

  const balanceText =
    nativeBalance !== null && Number.isFinite(Number(nativeBalance))
      ? `${Number(nativeBalance).toFixed(4)} ETH`
      : null;

  const switchTarget = NETWORK;

  return (
    <div ref={shellRef} className={pathname === "/" ? "app-shell pearl-theme exchange-theme" : "app-shell pearl-theme"}>
      <PearlBackdrop />
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">
            <FluxMark />
          </span>
          <span className="brand-name">FluxDEX</span>
        </div>

        <nav className="nav" ref={navRef}>
          <SelectionCapsule group={navRef} selected={`.nav-link.active[href="${pathname.startsWith("/pool") ? "/pool" : pathname}"]`} layoutId="primary-navigation" />
          {NAV_ITEMS.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}>
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="topbar-right">
          <button
            className="icon-button"
            onClick={toggleTheme}
            aria-label={theme === "dark" ? "切换到浅色主题" : "切换到深色主题"}
            title={theme === "dark" ? "切换到浅色主题" : "切换到深色主题"}
          >
            <span key={theme} className="theme-icon">
              {theme === "dark" ? <SunIcon /> : <MoonIcon />}
            </span>
          </button>

          <div className="wallet-area">
            {address ? (
              <div className="wallet-connected">
                <span className={`chain-pill${isSupportedChain ? "" : " warning"}`}>
                  <span className="dot" />
                  {chainName ?? "未知网络"}
                </span>
                <button className="wallet-button" onClick={() => setMenuOpen((open) => !open)}>
                  <span className="mono">{balanceText ? `${balanceText} · ` : ""}{shortenAddress(address)}</span>
                </button>
                {menuOpen ? (
                  <div className="wallet-menu">
                    <div className="wallet-menu-address">{address}</div>
                    <div className="wallet-menu-row">
                      <span>网络</span>
                      <span className="mono">{chainName ?? `Chain ${chainId ?? "-"}`}</span>
                    </div>
                    <div className="wallet-menu-row">
                      <span>ETH 余额</span>
                      <span className="mono">{balanceText ?? "—"}</span>
                    </div>
                    <button
                      className="wallet-menu-item"
                      onClick={() => {
                        setMenuOpen(false);
                        disconnect();
                      }}
                    >
                      断开连接
                    </button>
                  </div>
                ) : null}
              </div>
            ) : (
              <button className="wallet-button primary" onClick={() => void connect()} disabled={isConnecting}>
                {isConnecting ? "连接中…" : "连接钱包"}
              </button>
            )}
          </div>
        </div>
      </header>

      {error && !hasProvider ? (
        <div className="error-banner">
          <span>未检测到钱包插件，请先安装 MetaMask 后再连接。</span>
          <span className="banner-actions">
            <a className="banner-link" href="https://metamask.io/download/" target="_blank" rel="noreferrer">
              安装 MetaMask
            </a>
            <button onClick={clearError}>关闭</button>
          </span>
        </div>
      ) : error ? (
        <div className="error-banner">
          <span>{error}</span>
          <button onClick={clearError}>关闭</button>
        </div>
      ) : null}

      {address && !isSupportedChain ? (
        <div className="error-banner warn">
          <span>当前网络不是约定的{switchTarget.name}（链 ID {switchTarget.chainId}），请切换后再操作。</span>
          <button onClick={() => void switchChain(switchTarget.chainId)}>切换到 {switchTarget.name}</button>
        </div>
      ) : null}

      <main className="page">{children}</main>

      <footer className="footer">
        FluxDEX · 基于 AMM 的通证交易平台 · 演示网络 {NETWORK.name}（{NETWORK.chainId}）·{" "}
        {usingMock ? "当前为本地模拟数据，待接入合约与后端" : "已接入真实合约与后端"}
      </footer>
    </div>
  );
}
