import { Component, lazy, Suspense, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { StarArt } from '../components/MissionRewardIllustrations';
import { bonusStarSnapshot, onBonusStars } from '../bonusStars';
import { bonusKey, miniGames, type MiniGameId } from './catalog';
import { MiniArt } from './MiniArt';
import './shelf.css';

const load = () => lazy(() => import('./Stage'));
let Stage = load();

/** Losing the network while the stage loads closes it again instead of breaking the page behind it. */
class Guard extends Component<{ onFail: () => void; children: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onFail(); }
  render() { return this.state.failed ? null : this.props.children; }
}

function useMiniGame(onOpenChange?: (open: boolean) => void) {
  const [playing, setPlaying] = useState<MiniGameId | null>(null);
  const [failed, setFailed] = useState(false);
  const open = (id: MiniGameId) => { setFailed(false); setPlaying(id); onOpenChange?.(true); };
  const close = () => { setPlaying(null); onOpenChange?.(false); };
  const stage = playing && createPortal(<Guard onFail={() => { Stage = load(); close(); setFailed(true); }}>
    <Suspense fallback={<div className="mini-loading" role="status">กำลังเปิดมินิเกม…</div>}><Stage id={playing} onClose={close}/></Suspense>
  </Guard>, document.body);
  return { open, stage, failed };
}

function Stars({ id }: { id: MiniGameId }) {
  const book = useSyncExternalStore(onBonusStars, bonusStarSnapshot);
  const best = book[bonusKey(id)] ?? 0;
  return <span className="mini-best" role="img" aria-label={best ? `ดาวที่ได้ ${best} จาก 3` : 'ยังไม่มีดาว'}>{[0, 1, 2].map(i => <StarArt key={i} earned={i < best}/>)}</span>;
}

/** Three games to open any time. Nothing here changes a case. */
export function MiniGameShelf({ compact }: { compact?: boolean }) {
  const { open, stage, failed } = useMiniGame();
  return <section className="mini-shelf" data-compact={compact || undefined} aria-labelledby="mini-shelf-title">
    <h3 id="mini-shelf-title">มินิเกม <small>ได้ดาวโบนัส ไม่มีผลกับคะแนนเคส</small></h3>
    <ul>{miniGames.map(game => <li key={game.id}><button type="button" data-mini-open={game.id} onClick={() => open(game.id)}>
      <MiniArt id={game.id}/><span><b>{game.title}</b>{!compact && <small>{game.goal}</small>}<Stars id={game.id}/></span>
    </button></li>)}</ul>
    {failed && <p role="alert">เปิดมินิเกมไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง</p>}
    {stage}
  </section>;
}

/** One round sticker beside the hint and the chart. Opened only by the player. */
export function MiniGameInvite({ id, onOpenChange }: { id: MiniGameId; onOpenChange?: (open: boolean) => void }) {
  const { open, stage, failed } = useMiniGame(onOpenChange);
  const game = miniGames.find(item => item.id === id)!;
  return <>
    <button type="button" className="mini-invite" data-mini-open={id} onClick={() => open(id)} title={`มินิเกม ${game.title} · ได้ดาวโบนัส ไม่มีผลกับคะแนนเคส`}>
      <MiniArt id={id}/><span><b>{failed ? 'ลองอีกครั้ง' : 'มินิเกม'}</b><span className="bedside-sr sr-only"> {game.title}</span><Stars id={id}/></span>
    </button>
    {stage}
  </>;
}
