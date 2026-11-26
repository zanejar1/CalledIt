import { encodeAbiParameters, isAddress, isHex, keccak256, type Address, type Hex } from 'viem';

export type Backup = {
  version: 1;
  chainId: number;
  contract: Address;
  author: Address;
  prediction: string;
  secret: Hex;
  commitment: Hex;
  revealAt: number;
  id?: string;
  transactionHash?: Hex;
};

export function commitmentFor(chainId: number, contract: Address, author: Address, prediction: string, secret: Hex) {
  return keccak256(encodeAbiParameters(
    [{ type: 'uint256' }, { type: 'address' }, { type: 'address' }, { type: 'string' }, { type: 'bytes32' }],
    [BigInt(chainId), contract, author, prediction, secret],
  ));
}

export function randomSecret(): Hex {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return `0x${Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')}`;
}

export function validPrediction(text: string) {
  return text.trim().length > 0 && Array.from(text).length <= 280 && new TextEncoder().encode(text).length <= 1120;
}

export function parseBackup(input: string): Backup {
  const b = JSON.parse(input) as Backup;
  if (!b || typeof b !== 'object' || b.version !== 1 || !Number.isSafeInteger(b.chainId) || b.chainId <= 0 ||
      !isAddress(b.contract || '') || !isAddress(b.author || '') ||
      typeof b.prediction !== 'string' || !validPrediction(b.prediction) ||
      !isHex(b.secret) || b.secret.length !== 66 || !isHex(b.commitment) || b.commitment.length !== 66 ||
      !Number.isSafeInteger(b.revealAt) || b.revealAt <= 0 ||
      (b.id !== undefined && !/^[1-9][0-9]*$/.test(b.id))) {
    throw new Error('This is not a valid prediction backup.');
  }
  if (commitmentFor(b.chainId, b.contract, b.author, b.prediction, b.secret) !== b.commitment) {
    throw new Error('The backup contents do not match its commitment.');
  }
  return b;
}

export function download(name: string, content: string, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
