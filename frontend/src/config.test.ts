import { expect, it } from 'vitest';
import { chain, publicClient } from './config';

it('reads Base Sepolia through the public client without wallet SDKs', () => {
  expect(chain.id).toBe(84532);
  expect(publicClient.chain.id).toBe(84532);
});
