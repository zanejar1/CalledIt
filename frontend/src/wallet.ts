import { createWalletClient, custom, getAddress, isAddress, type Address, type EIP1193Provider } from 'viem';
import { chain } from './config';

export type BrowserProvider = EIP1193Provider & {
  on?: (event: string, listener: (...args: unknown[]) => void) => void;
  removeListener?: (event: string, listener: (...args: unknown[]) => void) => void;
};

declare global {
  interface Window { ethereum?: BrowserProvider }
}

export async function readConnection(provider: BrowserProvider) {
  const [accounts, chainHex] = await Promise.all([
    provider.request({ method: 'eth_accounts' }),
    provider.request({ method: 'eth_chainId' }),
  ]);
  const account = accounts[0];
  return {
    address: account && isAddress(account) ? getAddress(account) : undefined,
    chainId: Number(BigInt(chainHex)),
  };
}

export async function connectWallet(provider: BrowserProvider) {
  await provider.request({ method: 'eth_requestAccounts' });
  return readConnection(provider);
}

export async function switchToBase(provider: BrowserProvider) {
  try {
    await provider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: '0x14a34' }] });
  } catch (error) {
    if ((error as { code?: number }).code !== 4902) throw error;
    await createWalletClient({ transport: custom(provider) }).addChain({ chain });
    await provider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: '0x14a34' }] });
  }
}

export async function signingClient(provider: BrowserProvider, expectedAddress: Address) {
  const current = await readConnection(provider);
  if (!current.address || current.address.toLowerCase() !== expectedAddress.toLowerCase()) {
    throw new Error('Your wallet account changed. Reconnect the author wallet before submitting.');
  }
  if (current.chainId !== chain.id) throw new Error('Switch your wallet to Base Sepolia first.');
  return createWalletClient({ account: current.address, chain, transport: custom(provider) });
}
