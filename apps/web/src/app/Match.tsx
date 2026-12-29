import { DEFAULT_CONFIG, type PublicGameSnapshot } from '@bomberman/game-core';
import { assetPath } from '@bomberman/protocol/appearance';
import type { PublicRoomSlot } from '@bomberman/protocol';
import { assetUrl } from '../game/assets';
import { CharacterPreview } from './Appearance';
import { formatClock, fuseProgress, loadout, secondsLeft } from './hud';

export const TEAM_LABELS = ['Bleus', 'Rouges'] as const;

/** The clock of the match is a fuse: it burns for three minutes, past the point where the arena starts closing. */
export function FuseClock({ snapshot, online }: { snapshot: PublicGameSnapshot | null; online: boolean }) {
  const timing = snapshot?.suddenDeath ?? DEFAULT_CONFIG.suddenDeath;
  const tick = snapshot?.tick ?? 0;
  const seconds = secondsLeft(tick, timing.endTick);
  const { burnt, closing, closed } = fuseProgress(tick, timing);
  return <div className={`fuse-clock ${closed ? 'is-closing' : ''}`}>
    <span className="clock" role="timer" aria-label={`Temps restant : ${Math.floor(seconds / 60)} minutes ${seconds % 60} secondes`}>{formatClock(seconds)}</span>
    <div className="fuse" aria-hidden="true">
      <i className="fuse-burnt" style={{ width: `${burnt * 100}%` }} />
      <i className="fuse-closing" style={{ left: `${closing * 100}%` }}><span>{closed ? 'L’arène se referme !' : 'Fermeture'}</span></i>
      <i className="fuse-spark" style={{ left: `${burnt * 100}%` }} />
    </div>
    <img className="fuse-bomb" src={assetUrl('bombs/bomb-00-f1.svg')} alt="" draggable={false} />
    {!online && <span className="clock-offline" role="status">Reconnexion…</span>}
  </div>;
}

type Filled = Exclude<PublicRoomSlot, { kind: 'empty' }>;

/** One participant on the side of the board. Eliminated players stay listed: they are still playing, on their plank. */
export function PlayerCard({ slot, snapshot, selfId, teams }: { slot: PublicRoomSlot; snapshot: PublicGameSnapshot | null; selfId: string | null; teams: boolean }) {
  if (slot.kind === 'empty') return <div className="player-card is-empty" aria-hidden="true" />;
  const filled: Filled = slot;
  const player = snapshot?.players.find(entry => entry.id === filled.playerId);
  const out = player ? !player.alive : false;
  const levels = player ? loadout(player.stats) : null;
  const state = !player ? 'Sur la ligne' : out ? (player.ghost?.hasBomb ? 'En planche, bombe en main' : 'En planche') : player.virus ? 'Virus !' : 'En vie';
  return <div className={`player-card ${out ? 'is-out' : ''} ${player?.virus ? 'is-sick' : ''} ${filled.playerId === selfId ? 'is-self' : ''}`}>
    <span className="player-face"><CharacterPreview appearance={filled.appearance} size={52} crop="head" /></span>
    <div className="player-info">
      <strong>{filled.name}{filled.playerId === selfId && <small> (vous)</small>}</strong>
      <span className="player-state">{teams && <i className={`team-dot team-${filled.team}`} title={TEAM_LABELS[filled.team]} />}{state}</span>
      {levels && !out && <ul className="player-loadout" aria-label={`${levels.bombs} bombes, portée ${levels.range}, ${levels.speed} bonus de vitesse`}>
        <li><img src={assetUrl(assetPath.powerUp('bomb-up'))} alt="" />{levels.bombs}</li>
        <li><img src={assetUrl(assetPath.powerUp('fire-up'))} alt="" />{levels.range}</li>
        <li><img src={assetUrl(assetPath.powerUp('speed-up'))} alt="" />{levels.speed}</li>
      </ul>}
    </div>
  </div>;
}
