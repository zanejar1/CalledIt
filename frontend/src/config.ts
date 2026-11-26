import { createPublicClient, http } from 'viem';
import { baseSepolia } from 'viem/chains';

export const chain = baseSepolia;
export const rpcUrl = import.meta.env.VITE_RPC_URL || 'https://sepolia.base.org';
export const publicClient = createPublicClient({
  chain,
  transport: http(rpcUrl),
});
