import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { ethers } from "ethers";
import { NETWORK } from "../api/config";
import { describeError } from "../api/errors";

interface Eip1193Provider {
  request(args: { method: string; params?: unknown[] | Record<string, unknown> }): Promise<unknown>;
  on(event: string, handler: (...args: unknown[]) => void): void;
  removeListener(event: string, handler: (...args: unknown[]) => void): void;
  isMetaMask?: boolean;
}

declare global {
  interface Window {
    ethereum?: Eip1193Provider;
  }
}

interface WalletContextValue {
  address: string | null;
  chainId: number | null;
  chainName: string | null;
  nativeBalance: string | null;
  isConnecting: boolean;
  error: string | null;
  hasProvider: boolean;
  isSupportedChain: boolean;
  connect: () => Promise<void>;
  disconnect: () => void;
  switchChain: (chainId: number) => Promise<void>;
  clearError: () => void;
}

const WalletContext = createContext<WalletContextValue | null>(null);

export const DEFAULT_CHAIN_ID = NETWORK.chainId;

export function WalletProvider({ children }: { children: ReactNode }) {
  const [address, setAddress] = useState<string | null>(null);
  const [chainId, setChainId] = useState<number | null>(null);
  const [nativeBalance, setNativeBalance] = useState<string | null>(null);
  const [isConnecting, setIsConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const hasProvider = typeof window !== "undefined" && Boolean(window.ethereum);

  const refreshChain = useCallback(async () => {
    if (!window.ethereum) return;
    try {
      const provider = new ethers.BrowserProvider(window.ethereum);
      const network = await provider.getNetwork();
      setChainId(Number(network.chainId));
    } catch {
      setChainId(null);
    }
  }, []);

  const refreshBalance = useCallback(async (account: string | null) => {
    if (!account || !window.ethereum) {
      setNativeBalance(null);
      return;
    }
    try {
      const provider = new ethers.BrowserProvider(window.ethereum);
      const balance = await provider.getBalance(account);
      setNativeBalance(ethers.formatEther(balance));
    } catch {
      setNativeBalance(null);
    }
  }, []);

  useEffect(() => {
    if (!window.ethereum) return;
    const provider = window.ethereum;

    const handleAccounts = (...args: unknown[]) => {
      const list = args[0] as string[];
      const next = list.length > 0 ? ethers.getAddress(list[0]) : null;
      setAddress(next);
      void refreshBalance(next);
    };
    const handleChain = (...args: unknown[]) => {
      const next = parseInt(args[0] as string, 16);
      setChainId(Number.isNaN(next) ? null : next);
      setNativeBalance(null);
    };

    provider.on("accountsChanged", handleAccounts);
    provider.on("chainChanged", handleChain);
    void refreshChain();

    return () => {
      provider.removeListener("accountsChanged", handleAccounts);
      provider.removeListener("chainChanged", handleChain);
    };
  }, [refreshChain, refreshBalance]);

  useEffect(() => {
    void refreshBalance(address);
  }, [address, chainId, refreshBalance]);

  const connect = useCallback(async () => {
    if (!window.ethereum) {
      setError("未检测到钱包插件，请先安装 MetaMask");
      return;
    }
    setIsConnecting(true);
    setError(null);
    try {
      const provider = new ethers.BrowserProvider(window.ethereum);
      const accounts = (await provider.send("eth_requestAccounts", [])) as string[];
      setAddress(accounts.length > 0 ? ethers.getAddress(accounts[0]) : null);
      await refreshChain();
    } catch (err) {
      setError(describeError(err).message);
    } finally {
      setIsConnecting(false);
    }
  }, [refreshChain]);

  const switchChain = useCallback(async (targetChainId: number) => {
    if (!window.ethereum) return;
    setError(null);
    const hexChainId = targetChainId === NETWORK.chainId ? NETWORK.hex : `0x${targetChainId.toString(16)}`;
    try {
      await window.ethereum.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: hexChainId }]
      });
      setChainId(targetChainId);
    } catch (err) {
      // 4902：钱包里还没有这条链（本地 31337 节点一般都是这种情况），补一次添加再切换
      const code = (err as { code?: number })?.code;
      const message = describeError(err).message;
      if (code === 4902 || /unrecognized chain|not added|try adding the chain/i.test(String((err as Error)?.message ?? ""))) {
        try {
          await window.ethereum.request({
            method: "wallet_addEthereumChain",
            params: [
              {
                chainId: hexChainId,
                chainName: NETWORK.name,
                nativeCurrency: NETWORK.nativeCurrency,
                rpcUrls: [NETWORK.rpcUrl]
              }
            ]
          });
          await window.ethereum.request({
            method: "wallet_switchEthereumChain",
            params: [{ chainId: hexChainId }]
          });
          setChainId(targetChainId);
        } catch (addErr) {
          setError(describeError(addErr).message);
        }
        return;
      }
      if (message.includes("Unrecognized chain")) {
        setError("钱包里还没有添加该网络，请手动添加 Hardhat 本地链（RPC " + NETWORK.rpcUrl + "）");
      } else if (!/取消/.test(message)) {
        setError(message);
      }
    }
  }, []);

  const disconnect = useCallback(() => {
    setAddress(null);
    setNativeBalance(null);
    setError(null);
  }, []);

  const chainName = useMemo(
    () => (chainId === NETWORK.chainId ? NETWORK.name : chainId !== null ? `Chain ${chainId}` : null),
    [chainId]
  );
  const isSupportedChain = chainId !== null && chainId === NETWORK.chainId;

  const value = useMemo(
    () => ({
      address,
      chainId,
      chainName,
      nativeBalance,
      isConnecting,
      error,
      hasProvider,
      isSupportedChain,
      connect,
      disconnect,
      switchChain,
      clearError: () => setError(null)
    }),
    [address, chainId, chainName, nativeBalance, isConnecting, error, hasProvider, isSupportedChain, connect, disconnect, switchChain]
  );

  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>;
}

export function useWallet(): WalletContextValue {
  const ctx = useContext(WalletContext);
  if (!ctx) throw new Error("useWallet must be used inside WalletProvider");
  return ctx;
}
