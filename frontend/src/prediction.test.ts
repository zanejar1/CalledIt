import { describe, expect, it } from 'vitest';
import { commitmentFor, parseBackup, validPrediction, type Backup } from './prediction';

const contract = '0x0000000000000000000000000000000000000001' as const;
const author = '0x0000000000000000000000000000000000000002' as const;
const secret = `0x${'ab'.repeat(32)}` as const;
const prediction = 'The meetup will have pizza 🍕';
const backup: Backup = { version: 1, chainId: 84532, contract, author, secret, prediction, commitment: commitmentFor(84532, contract, author, prediction, secret), revealAt: 2000000000 };

describe('prediction backups', () => {
  it('round trips an original draft without a transaction ID', () => {
    expect(parseBackup(JSON.stringify(backup))).toEqual(backup);
  });
  it('rejects changed words and secrets', () => {
    expect(() => parseBackup(JSON.stringify({ ...backup, prediction: 'Different words' }))).toThrow('commitment');
    expect(() => parseBackup(JSON.stringify({ ...backup, secret: `0x${'cd'.repeat(32)}` }))).toThrow('commitment');
  });
  it('rejects malformed backups and IDs', () => {
    for (const input of ['null', '{}', '{bad', JSON.stringify({ ...backup, id: '-1' }), JSON.stringify({ ...backup, chainId: 1.5 })]) {
      expect(() => parseBackup(input)).toThrow();
    }
  });
  it('binds each commitment to the network, contract and wallet', () => {
    expect(commitmentFor(1, contract, author, prediction, secret)).not.toBe(backup.commitment);
    expect(commitmentFor(84532, author, author, prediction, secret)).not.toBe(backup.commitment);
    expect(commitmentFor(84532, contract, contract, prediction, secret)).not.toBe(backup.commitment);
  });
  it('counts Unicode characters while enforcing the contract byte limit', () => {
    expect(validPrediction('🍕'.repeat(280))).toBe(true);
    expect(validPrediction('🍕'.repeat(281))).toBe(false);
    expect(validPrediction('   ')).toBe(false);
  });
});
