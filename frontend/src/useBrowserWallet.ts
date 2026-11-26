import { useCallback, useEffect, useRef, useState } from 'react';
import { type Address } from 'viem';
import { connectWallet, readConnection, signingClient, switchToBase } from './wallet';

function provider() {
  if (!window.ethereum) throw new Error('Open this page in a browser with a wallet extension, such as MetaMask or Rabby.');
  return window.ethereum;
}

export function useBrowserWallet() {
  const [address, setAddress] = useState<Address>();
  const [chainId, setChainId] = useState<number>();
  const [connecting, setConnecting] = useState(false);
  const enabled = useRef(true);
  const revision = useRef(0);

  const refresh = useCallback(async () => {
    const version = ++revision.current;
    const current = await readConnection(provider());
    if (enabled.current && version === revision.current) {
      setAddress(current.address);
      setChainId(current.chainId);
    }
  }, []);

  const disconnect = useCallback(() => {
    enabled.current = false;
    revision.current++;
    setAddress(undefined);
    setChainId(undefined);
  }, []);

  useEffect(() => {
    const injected = window.ethereum;
    if (!injected) return;
    enabled.current = true;
    const update = () => { void refresh().catch(disconnect); };
    update();
    injected.on?.('accountsChanged', update);
    injected.on?.('chainChanged', update);
    injected.on?.('disconnect', disconnect);
    return () => {
      revision.current++;
      injected.removeListener?.('accountsChanged', update);
      injected.removeListener?.('chainChanged', update);
      injected.removeListener?.('disconnect', disconnect);
    };
  }, [refresh, disconnect]);

  async function connect() {
    setConnecting(true);
    try {
      enabled.current = true;
      const current = await connectWallet(provider());
      revision.current++;
      setAddress(current.address);
      setChainId(current.chainId);
      if (!current.address) throw new Error('No wallet account was selected.');
    } finally { setConnecting(false); }
  }

  async function switchChain() {
    await switchToBase(provider());
    await refresh();
  }

  return {
    address, chainId, isConnected: !!address, connecting, connect, disconnect, switchChain,
    getSigningClient: (author: Address) => signingClient(provider(), author),
  };
}
