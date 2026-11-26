import { describe, expect, it, vi } from 'vitest';
import { connectWallet, readConnection, signingClient, switchToBase, type BrowserProvider } from './wallet';

const author = '0x0000000000000000000000000000000000000002';
function mockWallet(accounts: string[] = [author], chainId = '0x14a34') {
  const request = vi.fn(async ({ method }: { method: string }) => {
    if (method === 'eth_accounts' || method === 'eth_requestAccounts') return accounts;
    if (method === 'eth_chainId') return chainId;
    return null;
  });
  return { provider: { request } as unknown as BrowserProvider, request };
}

describe('direct browser wallet', () => {
  it('reads an existing connection without asking for permissions', async () => {
    const { provider, request } = mockWallet();
    expect(await readConnection(provider)).toEqual({ address: author, chainId: 84532 });
    expect(request.mock.calls.some(([params]) => params.method === 'eth_requestAccounts')).toBe(false);
  });

  it('requests access only when connecting', async () => {
    const { provider, request } = mockWallet();
    expect((await connectWallet(provider)).address).toBe(author);
    expect(request.mock.calls[0][0].method).toBe('eth_requestAccounts');
  });

  it('handles a locked wallet with no accounts', async () => {
    expect((await readConnection(mockWallet([]).provider)).address).toBeUndefined();
  });

  it('refuses to sign with a changed account or wrong network', async () => {
    await expect(signingClient(mockWallet([]).provider, author)).rejects.toThrow('account changed');
    await expect(signingClient(mockWallet([author], '0x1').provider, author)).rejects.toThrow('Base Sepolia');
    const signer = await signingClient(mockWallet().provider, author);
    expect(signer.account.address).toBe(author);
    expect(signer.chain.id).toBe(84532);
  });

  it('adds Base Sepolia when unknown to the wallet, then switches', async () => {
    const { provider, request } = mockWallet();
    request.mockRejectedValueOnce({ code: 4902 });
    await switchToBase(provider);
    expect(request.mock.calls.map(([params]) => params.method)).toEqual([
      'wallet_switchEthereumChain', 'wallet_addEthereumChain', 'wallet_switchEthereumChain',
    ]);
  });

  it('does not add a network or retry when the user rejects switching', async () => {
    const { provider, request } = mockWallet();
    request.mockRejectedValueOnce({ code: 4001, message: 'Rejected' });
    await expect(switchToBase(provider)).rejects.toMatchObject({ code: 4001 });
    expect(request).toHaveBeenCalledTimes(1);
  });
});
