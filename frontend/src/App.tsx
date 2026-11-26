import { useCallback, useEffect, useState } from 'react';
import { useBrowserWallet } from './useBrowserWallet';
import WalletConnection from './WalletConnection';
import { BaseError, decodeEventLog, isAddress, type Address, type Hex } from 'viem';
import { abi } from './abi';
import { chain, publicClient as client } from './config';
import { commitmentFor, download, parseBackup, randomSecret, validPrediction, type Backup } from './prediction';

type Deployment = { address: Address; block: string };
type Card = { id: bigint; author: Address; commitment: Hex; revealAt: number; revealed: boolean; text?: string };
const explorer = 'https://sepolia.basescan.org';
const short = (address: string) => `${address.slice(0, 6)}…${address.slice(-4)}`;
const errorMessage = (error: unknown) => error instanceof BaseError ? error.shortMessage : error instanceof Error ? error.message : 'Something went wrong.';

function initialDeployment(): Deployment | null {
  const address = import.meta.env.VITE_CONTRACT_ADDRESS;
  const block = import.meta.env.VITE_DEPLOYMENT_BLOCK;
  if (address && isAddress(address) && /^\d+$/.test(block || '')) return { address, block };
  return null;
}

export default function App() {
  const wallet = useBrowserWallet();
  const { address, chainId, isConnected } = wallet;
  const [deployment] = useState<Deployment | null>(initialDeployment);
  const [text, setText] = useState('');
  const [revealDate, setRevealDate] = useState('');
  const [backup, setBackup] = useState<Backup | null>(null);
  const [downloaded, setDownloaded] = useState(false);
  const [confirmedBackup, setConfirmedBackup] = useState(false);
  const [revealBackup, setRevealBackup] = useState<Backup | null>(null);
  const [cards, setCards] = useState<Card[]>([]);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [tx, setTx] = useState<Hex | null>(null);
  const [now, setNow] = useState(Date.now());
  const ready = !!deployment && isConnected && chainId === chain.id;

  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);

  const refresh = useCallback(async () => {
    if (!deployment || !client) return;
    setLoading(true);
    try {
      const next = await client.readContract({ address: deployment.address, abi, functionName: 'nextPredictionId' });
      const ids = Array.from({ length: Number(next > 21n ? 20n : next - 1n) }, (_, i) => next - 1n - BigInt(i));
      const records = await Promise.all(ids.map(async id => {
        const [author, commitment, revealAt, revealed] = await client.readContract({ address: deployment.address, abi, functionName: 'predictions', args: [id] });
        return { id, author, commitment, revealAt: Number(revealAt), revealed };
      }));
      setCards(records);
      // Fetch event-only prediction text in small ranges accepted by public RPCs.
      if (records.some(record => record.revealed)) {
        const latest = await client.getBlockNumber();
        const texts = new Map<string, string>();
        for (let from = BigInt(deployment.block); from <= latest; from += 2000n) {
          const logs = await client.getContractEvents({ address: deployment.address, abi, eventName: 'PredictionRevealed', fromBlock: from, toBlock: from + 1999n > latest ? latest : from + 1999n, strict: true });
          for (const log of logs) texts.set(log.args.id.toString(), log.args.prediction);
        }
        setCards(records.map(record => ({ ...record, text: texts.get(record.id.toString()) })));
      }
    } catch (e) { setError(`Could not load predictions: ${errorMessage(e)}`); }
    finally { setLoading(false); }
  }, [deployment, client]);
  useEffect(() => { void refresh(); }, [refresh]);

  async function action(fn: () => Promise<void>) {
    setBusy(true); setError(''); setMessage(''); setTx(null);
    try { await fn(); } catch (e) { setMessage(''); setError(errorMessage(e)); }
    finally { setBusy(false); }
  }

  function prepare() {
    setError('');
    if (!deployment || !address) return;
    if (!validPrediction(text)) { setError('Write 1–280 characters (maximum 1120 UTF-8 bytes).'); return; }
    const revealAt = Math.floor(new Date(revealDate).getTime() / 1000);
    if (!Number.isSafeInteger(revealAt) || revealAt <= Math.floor(Date.now() / 1000) + 60) { setError('Choose a reveal time at least one minute in the future.'); return; }
    const secret = randomSecret();
    setBackup({ version: 1, chainId: chain.id, contract: deployment.address, author: address, prediction: text, secret, commitment: commitmentFor(chain.id, deployment.address, address, text, secret), revealAt });
    setDownloaded(false); setConfirmedBackup(false);
  }

  function downloadBackup(value: Backup) {
    download(`calledit-prediction-${value.id || value.commitment.slice(2, 10)}.json`, JSON.stringify(value, null, 2));
  }

  async function seal() {
    await action(async () => {
      if (!backup || !deployment || !client || !address || !ready || !downloaded || !confirmedBackup) throw new Error('Connect the author wallet and save your backup before sealing.');
      if (backup.author.toLowerCase() !== address.toLowerCase()) throw new Error('Your wallet changed. Prepare a new prediction.');
      if (backup.id) throw new Error('This prediction has already been sealed.');
      const block = await client.getBlock();
      if (BigInt(backup.revealAt) <= block.timestamp) throw new Error('The reveal time has passed. Prepare a new prediction.');
      await client.simulateContract({ address: deployment.address, abi, functionName: 'seal', args: [backup.commitment, BigInt(backup.revealAt)], account: address });
      setMessage('Confirm sealing in your wallet.');
      const signer = await wallet.getSigningClient(address);
      const hash = await signer.writeContract({ address: deployment.address, abi, functionName: 'seal', args: [backup.commitment, BigInt(backup.revealAt)] });
      setTx(hash); setMessage('Waiting for your prediction to be sealed…');
      const receipt = await client.waitForTransactionReceipt({ hash });
      if (receipt.status !== 'success') throw new Error('The sealing transaction reverted.');
      let id: string | undefined;
      for (const log of receipt.logs) {
        if (log.address.toLowerCase() !== deployment.address.toLowerCase()) continue;
        try {
          const event = decodeEventLog({ abi, data: log.data, topics: log.topics });
          if (event.eventName === 'PredictionSealed') id = event.args.id.toString();
        } catch { /* Other logs are irrelevant. */ }
      }
      if (!id) throw new Error('Transaction succeeded but the expected event was not found. Keep your original backup.');
      const complete = { ...backup, id, transactionHash: hash };
      setBackup(complete); setRevealBackup(complete); downloadBackup(complete);
      setMessage(`Prediction #${id} sealed. Your updated backup includes its ID.`);
      await refresh();
    });
  }

  async function reveal() {
    await action(async () => {
      if (!revealBackup || !deployment || !client || !address || !ready) throw new Error('Load your backup and connect its author wallet.');
      const b = revealBackup;
      if (b.chainId !== chain.id || b.contract.toLowerCase() !== deployment.address.toLowerCase()) throw new Error('This backup belongs to another contract or network.');
      if (b.author.toLowerCase() !== address.toLowerCase()) throw new Error('Connect the wallet that sealed this prediction.');
      let id = b.id ? BigInt(b.id) : undefined;
      // Draft backups remain recoverable even if the browser closed after submission.
      if (!id) {
        setMessage('Finding your sealed prediction…');
        const latest = await client.getBlockNumber();
        for (let from = BigInt(deployment.block); from <= latest && !id; from += 2000n) {
          const logs = await client.getContractEvents({ address: deployment.address, abi, eventName: 'PredictionSealed', args: { author: address }, fromBlock: from, toBlock: from + 1999n > latest ? latest : from + 1999n, strict: true });
          id = logs.find(log => log.args.commitment === b.commitment)?.args.id;
        }
      }
      if (!id) throw new Error('No matching sealed prediction was found. Check the contract and deployment block.');
      await client.simulateContract({ address: deployment.address, abi, functionName: 'reveal', args: [id, b.prediction, b.secret], account: address });
      setMessage('Confirm the reveal in your wallet. Your prediction and secret will become public.');
      const signer = await wallet.getSigningClient(address);
      const hash = await signer.writeContract({ address: deployment.address, abi, functionName: 'reveal', args: [id, b.prediction, b.secret] });
      setTx(hash); setMessage('Waiting for reveal confirmation…');
      const receipt = await client.waitForTransactionReceipt({ hash });
      if (receipt.status !== 'success') throw new Error('The reveal transaction reverted.');
      setMessage(`Prediction #${id} revealed and verified on-chain.`);
      setRevealBackup(null); await refresh();
    });
  }

  return <div className="shell">
    <header><a className="brand" href="#">◈ <span>CalledIt</span></a><WalletConnection wallet={wallet} /></header>
    <main>
      <section className="hero"><div className="eyebrow"><span className="dot" /> BASE SEPOLIA · TIME-SEALED PREDICTIONS</div><h1>You saw it<br />coming<span>.</span></h1><p>Seal a thought today. Reveal it tomorrow.<br />Let the blockchain remember when you knew.</p><div className="steps"><span>01 Write</span><span>02 Seal</span><span>03 Reveal</span></div></section>
      {!isConnected && <div className="notice">Connect your wallet to seal your first prediction.</div>}
      {isConnected && chainId !== chain.id && <div className="notice">This project runs on Base Sepolia. <button onClick={() => void action(wallet.switchChain)}>Switch network</button></div>}
      {!deployment && <div className="notice" role="status">Predictions are not available yet. Please check back soon.</div>}
      <div className="workspace">
        <section className="panel"><div className="eyebrow">01 / MAKE YOUR CALL</div><h2>A little ahead of time.</h2><p>Your words stay in your backup. Only their fingerprint goes on-chain.</p><label>Your prediction<textarea rows={4} placeholder="At the next 42 meetup, someone will…" value={text} disabled={busy || !!backup?.id} onChange={e => { setText(e.target.value); setBackup(null); }} /></label><div className="count">{Array.from(text).length} / 280 characters</div><label>Reveal after <span className="muted">(your local time)</span><input type="datetime-local" value={revealDate} disabled={busy || !!backup?.id} onChange={e => { setRevealDate(e.target.value); setBackup(null); }} /></label>
          {!backup && <button className="wide" disabled={!ready || busy} onClick={prepare}>Prepare prediction →</button>}
          {backup && <div className="backup-box"><strong>{backup.id ? `Prediction #${backup.id} is sealed` : 'Save your key to the future.'}</strong><p>Your backup contains your words and random secret. Keep it private until you reveal.</p><button className="secondary wide" onClick={() => { downloadBackup(backup); setDownloaded(true); }}>Download {backup.id ? 'updated ' : ''}backup ↓</button>{!backup.id && <><label className="checkbox"><input type="checkbox" checked={confirmedBackup} onChange={e => setConfirmedBackup(e.target.checked)} /> I saved the backup and can find it again.</label><button className="wide" disabled={!ready || busy || !downloaded || !confirmedBackup} onClick={() => void seal()}>Seal on Base Sepolia ↗</button></>}{backup.id && <button className="secondary wide" onClick={() => { setBackup(null); setText(''); setRevealDate(''); }}>Make another prediction</button>}</div>}
        </section>
        <section className="panel"><div className="eyebrow">02 / WHEN THE TIME COMES</div><h2>Open the envelope.</h2><p>Upload your saved backup. The contract checks that your words match the original fingerprint.</p><label className="file-input">Choose prediction backup<input type="file" accept=".json,application/json" disabled={busy} onChange={async e => { setError(''); setRevealBackup(null); const file = e.target.files?.[0]; if (!file) return; try { if (file.size > 20000) throw new Error('Backup file is too large.'); setRevealBackup(parseBackup(await file.text())); } catch (err) { setError(errorMessage(err)); } }} /></label>{revealBackup ? <div className="reveal-preview"><span className="tag">PRIVATE PREVIEW</span><blockquote>{revealBackup.prediction}</blockquote><p>Opens {new Date(revealBackup.revealAt * 1000).toLocaleString()}</p><button className="wide" disabled={!ready || busy || now < revealBackup.revealAt * 1000} onClick={() => void reveal()}>{now < revealBackup.revealAt * 1000 ? 'Waiting for reveal time' : 'Reveal & verify ↗'}</button></div> : <div className="empty-envelope"><span>◇</span><p>Your future self has the key.</p><small>Load a backup to preview your prediction.</small></div>}</section>
      </div>
      <div aria-live="polite" className="feedback">{busy && <span className="tag">TRANSACTION IN PROGRESS</span>}{message && <p className="success">{message}</p>}{error && <p role="alert" className="error">{error}</p>}{tx && <a href={`${explorer}/tx/${tx}`} target="_blank" rel="noreferrer">View transaction {short(tx)} ↗</a>}</div>
      <section className="feed"><div className="feed-heading"><div><div className="eyebrow">THE ON-CHAIN RECORD</div><h2>Words worth waiting for.</h2></div><button className="secondary" disabled={!deployment || loading || busy} onClick={() => void refresh()}>{loading ? 'Loading…' : 'Refresh ↻'}</button></div>{cards.length === 0 ? <div className="feed-empty">{deployment ? 'No predictions yet. Be the first to call it.' : 'Your predictions will appear here once a contract is connected.'}</div> : <div className="cards">{cards.map(card => <article className="prediction-card" key={card.id.toString()}><div className="card-top"><span>#{card.id.toString().padStart(3, '0')}</span><span className={`tag ${card.revealed ? 'green' : ''}`}>{card.revealed ? 'REVEALED' : now >= card.revealAt * 1000 ? 'READY TO REVEAL' : 'SEALED'}</span></div><p className="card-text">{card.revealed ? card.text || 'Revealed · loading event text' : 'A thought for another day.'}</p><div className="card-meta"><a href={`${explorer}/address/${card.author}`} target="_blank" rel="noreferrer">{short(card.author)}</a><span>{new Date(card.revealAt * 1000).toLocaleString()}</span></div></article>)}</div>}<small>Latest 20 predictions. Revealed words are read from contract events.</small></section>
      {deployment && <p className="contract-link"><a href={`${explorer}/address/${deployment.address}`} target="_blank" rel="noreferrer">View contract on BaseScan ↗</a></p>}
    </main><footer><span>CalledIt · 42Blockchain capstone</span><span>Proof of timing. You judge the truth.</span></footer>
  </div>;
}
