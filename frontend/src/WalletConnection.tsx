import { useState } from 'react';
import { BaseError } from 'viem';
import { type useBrowserWallet } from './useBrowserWallet';

export default function WalletConnection({ wallet }: { wallet: ReturnType<typeof useBrowserWallet> }) {
  const [error, setError] = useState('');
  async function connect() {
    setError('');
    try { await wallet.connect(); }
    catch (e) { setError(e instanceof BaseError ? e.shortMessage : e instanceof Error ? e.message : 'Could not connect your wallet.'); }
  }
  return <div className="wallet-controls">
    {wallet.address ? <>
      <span className="wallet-address">{wallet.address.slice(0, 6)}…{wallet.address.slice(-4)}</span>
      <button className="secondary" onClick={() => { wallet.disconnect(); setError(''); }}>Disconnect</button>
    </> : <button disabled={wallet.connecting} onClick={() => void connect()}>{wallet.connecting ? 'Connecting…' : 'Connect wallet'}</button>}
    {error && <p role="alert" className="wallet-error">{error}</p>}
  </div>;
}
