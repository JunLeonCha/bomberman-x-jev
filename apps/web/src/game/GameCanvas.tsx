import { useEffect, useRef, useState } from 'react';
import type { PublicGameSnapshot } from '@bomberman/game-core';
import type { ArenaScene } from './scenes/ArenaScene';
import type { KeyboardController } from './input/KeyboardController';
import type { GameEventBus } from './network/GameEventBus';
import type { Appearance } from '@bomberman/protocol/appearance';
import type { MapLayoutId } from '@bomberman/game-core';
import { assetUrl } from './assets';

interface Props { snapshot: PublicGameSnapshot | null; playerIds: string[]; appearances: Appearance[]; teams: (number | null)[]; mapLayout: MapLayoutId; selfId: string | null; active: boolean; input: KeyboardController; events: GameEventBus }

export function GameCanvas({ snapshot, playerIds, appearances, teams, mapLayout, selfId, active, input, events }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<ArenaScene | null>(null);
  const current = useRef({ snapshot, playerIds, appearances, teams, mapLayout, selfId });
  current.current = { snapshot, playerIds, appearances, teams, mapLayout, selfId };
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    let disposed = false;
    let game: import('phaser').Game | undefined;
    Promise.all([import('phaser'), import('./scenes/ArenaScene')]).then(([{ default: Phaser }, { ArenaScene }]) => {
      if (disposed || !host.current) return;
      const arena = new ArenaScene(); scene.current = arena;
      arena.setPlayers(current.current.playerIds, current.current.selfId, current.current.appearances, current.current.teams);
      arena.setEvents(events); arena.setMapLayout(current.current.mapLayout);
      if (current.current.snapshot) arena.accept(current.current.snapshot);
      game = new Phaser.Game({
        // Twice the logical board of 624 × 528: the scene zooms in, so the art stays sharp when the board fills a big screen.
        type: Phaser.AUTO, width: 1248, height: 1056, parent: host.current,
        backgroundColor: '#f3e6cb', scene: [arena],
        render: { antialias: true, roundPixels: false },
        scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
        banner: false, audio: { noAudio: true },
      });
    }).catch(() => setLoadError(true));
    return () => { disposed = true; scene.current?.release(); game?.destroy(true); scene.current = null; };
    // The scene is created once per match; later prop changes flow through the effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (snapshot) scene.current?.accept(snapshot);
    scene.current?.setPlayers(playerIds, selfId, appearances, teams);
  }, [snapshot, playerIds, selfId, appearances, teams]);

  useEffect(() => {
    const element = host.current;
    if (active) element?.focus({ preventScroll: true });
    const keydown = (event: KeyboardEvent) => {
      if (!active || !element?.contains(document.activeElement)) return;
      // Auto-repeat of a held key is not a new press, even after the controller was cleared.
      if (event.repeat && event.code === 'Space') { event.preventDefault(); return; }
      if (input.press(event.code)) event.preventDefault();
    };
    const keyup = (event: KeyboardEvent) => input.release(event.code);
    const clear = () => input.clear();
    window.addEventListener('keydown', keydown);
    window.addEventListener('keyup', keyup);
    window.addEventListener('blur', clear);
    document.addEventListener('visibilitychange', clear);
    element?.addEventListener('focusout', clear);
    return () => {
      input.clear(); window.removeEventListener('keydown', keydown); window.removeEventListener('keyup', keyup);
      window.removeEventListener('blur', clear); document.removeEventListener('visibilitychange', clear); element?.removeEventListener('focusout', clear);
    };
  }, [active, input]);

  return <>
    <div className="canvas-host" ref={host} tabIndex={0} role="application" aria-label="L’arène. Flèches, ZQSD ou WASD pour bouger, espace pour poser une bombe." onPointerDown={() => host.current?.focus({ preventScroll: true })}>
      {loadError && <p className="canvas-error" role="alert">Le rendu n’a pas pu démarrer. Actualisez la page avec un navigateur compatible WebGL.</p>}
    </div>
    {active && <div className="touch-controls" aria-label="Commandes tactiles">
      {(['ArrowLeft', 'ArrowUp', 'ArrowDown', 'ArrowRight', 'Space'] as const).map((code, index) => <button key={code} className={`touch-${code}`} aria-label={['Gauche', 'Haut', 'Bas', 'Droite', 'Poser une bombe'][index]}
        onPointerDown={(event) => { event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId); input.press(code); }}
        onPointerUp={() => input.release(code)} onPointerCancel={() => input.release(code)}>{code === 'Space' ? <img src={assetUrl('bombs/bomb-00-f1.svg')} alt="" draggable={false} /> : ['←', '↑', '↓', '→'][index]}</button>)}
    </div>}
  </>;
}
