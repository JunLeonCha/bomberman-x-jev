import { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import type { Socket } from 'socket.io-client';
import type { GameEvent, MapLayoutId, PublicGameSnapshot } from '@bomberman/game-core';
import { MAP_INFO, type MapChoice } from '@bomberman/protocol/maps';
import type { BotKind, ClientToServerEvents, Reply, RoomPublicState, RoomSessionResult, ServerToClientEvents, SessionCredentials, TeamPreset } from '@bomberman/protocol';
import { defaultAppearance, type Appearance } from '@bomberman/protocol/appearance';
import { GameCanvas } from '../game/GameCanvas';
import { GameEventBus } from '../game/network/GameEventBus';
import { CharacterPreview, MapPicker, Studio, StudioDialog } from './Appearance';
import { Cast, ConnectionStatus, Logo, Manual, type Connection } from './Brand';
import { FuseClock, PlayerCard, TEAM_LABELS } from './Match';
import { KeyboardController } from '../game/input/KeyboardController';

const STORAGE_KEY = 'bomberman-session-v1';
const botLabels: Record<BotKind, string> = { heuristic: 'Bot maison' };
type GameSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

export function App() {
  const [socket] = useState<GameSocket>(() => io({ autoConnect: false, reconnection: true }));
  const [connection, setConnection] = useState<Connection>('connecting');
  const [room, setRoom] = useState<RoomPublicState | null>(null);
  const [session, setSession] = useState<SessionCredentials | null>(null);
  const [snapshot, setSnapshot] = useState<PublicGameSnapshot | null>(null);
  const [name, setName] = useState('Joueur');
  const [inviteCode, setInviteCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [customizing, setCustomizing] = useState(false);
  const [resultVisible, setResultVisible] = useState(false);
  const [now, setNow] = useState(Date.now());
  const input = useRef(new KeyboardController()).current;
  /** One arena per match, created during the countdown: it must not be rebuilt when the match actually starts. */
  const arena = useRef('');
  const events = useRef(new GameEventBus()).current;
  const requestTimers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const offline = connection !== 'online';
  const isHost = room?.hostPlayerId === session?.playerId;
  const ownSlot = room?.slots.find((slot) => slot.kind === 'human' && slot.playerId === session?.playerId);
  const isReady = ownSlot?.kind === 'human' && ownSlot.ready;
  const playing = room?.status === 'playing' && snapshot?.phase === 'playing';
  const waiting = room?.status === 'waiting';
  const participants = room?.slots.filter((slot) => slot.kind !== 'empty') ?? [];
  const teamsReady = room?.mode !== 'teams' || new Set(participants.map((slot) => slot.team)).size >= 2;
  const canStart = participants.length >= 2 && teamsReady && participants.every((slot) => slot.kind !== 'human' || (slot.ready && slot.connected));
  const countdown = room?.countdownEndsAt ? Math.max(1, Math.ceil((room.countdownEndsAt - now) / 1000)) : 3;
  const self = snapshot?.players.find((player) => player.id === session?.playerId);
  const winner = participants.find((slot) => slot.playerId === snapshot?.result?.winnerId);
  const winnerTeam = snapshot?.result?.winnerTeam;
  const winningTeam = winnerTeam === undefined ? [] : participants.filter((slot) => slot.team === winnerTeam);
  const playerIds = room?.slots.map((slot) => slot.kind === 'empty' ? '' : slot.playerId) ?? [];
  const appearances: Appearance[] = room?.slots.map((slot, index) => slot.kind === 'empty' ? defaultAppearance(index) : slot.appearance) ?? [];
  const ownAppearance = ownSlot?.kind === 'human' ? ownSlot.appearance : null;
  const slotTeams = room?.slots.map((slot) => slot.kind === 'empty' || room.mode !== 'teams' ? null : slot.team) ?? [];
  if (room?.countdownEndsAt) arena.current = `${room.id}:${room.countdownEndsAt}`;
  const studio = ownAppearance && room ? {
    appearance: ownAppearance, takenColors: new Set(room.slots.flatMap(slot => slot.kind === 'empty' || slot.playerId === session?.playerId ? [] : [slot.appearance.color])),
    onAppearance: (appearance: Appearance) => socket.emit('room:appearance', { appearance }, (reply) => { if (reply.ok) setRoom(reply.room); else setError(reply.error); }),
  } : null;
  const map = room ? {
    mapLayout: room.mapLayout, playedLayout: room.playedLayout, isHost,
    onMap: (layout: MapChoice) => { if (layout !== room.mapLayout) socket.emit('room:map', { layout }, (reply) => { if (reply.ok) setRoom(reply.room); else setError(reply.error); }); },
  } : null;
  /** The arena theme: the map actually drawn, or the default look until one is. */
  const arenaTheme: MapLayoutId = room?.playedLayout ?? (room && room.mapLayout !== 'random' ? room.mapLayout : 'classic');

  function acceptSession(data: RoomSessionResult) {
    setSession(data.session); setRoom(data.room); setSnapshot(data.snapshot ?? null);
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(data.session));
    setError('');
  }

  function request<T extends object>(send: (reply: Reply<T>) => void, success: (data: T) => void) {
    if (!socket.connected) { setError('La connexion au serveur est interrompue. Nouvelle tentative automatique…'); return; }
    setBusy(true); setError('');
    let completed = false;
    const timer = setTimeout(() => {
      completed = true; requestTimers.current.delete(timer);
      setBusy(false); setError('Le serveur ne répond pas. Réessayez dans un instant.');
    }, 6000);
    requestTimers.current.add(timer);
    send((result) => {
      if (completed) return;
      completed = true; clearTimeout(timer); requestTimers.current.delete(timer); setBusy(false);
      if (!result.ok) setError(result.error); else success(result);
    });
  }

  function updateRoom(send: (reply: Reply<{ room: RoomPublicState }>) => void) {
    request(send, (data) => { setRoom(data.room); if (data.room.status === 'waiting') setSnapshot(null); });
  }

  function setMode(payload: { mode: 'free' | 'teams'; preset?: TeamPreset; friendlyFire?: boolean }) {
    updateRoom((reply) => socket.emit('room:mode', payload, reply));
  }

  function leaveRoom() {
    request((reply) => socket.emit('room:leave', {}, reply), () => { sessionStorage.removeItem(STORAGE_KEY); setRoom(null); setSession(null); setSnapshot(null); });
  }

  useEffect(() => {
    const connect = () => {
      setConnection('online'); setError(''); input.resetConnection();
      try {
        const saved = sessionStorage.getItem(STORAGE_KEY);
        if (saved) {
          const credentials = JSON.parse(saved) as SessionCredentials;
          socket.emit('session:resume', { sessionId: credentials.sessionId, token: credentials.token }, (reply) => {
            if (reply.ok) acceptSession(reply);
            else { sessionStorage.removeItem(STORAGE_KEY); setRoom(null); setSession(null); setSnapshot(null); setError(reply.error); }
          });
        }
      } catch { sessionStorage.removeItem(STORAGE_KEY); }
    };
    const disconnect = () => { input.clear(); setConnection('offline'); };
    const update = (next: RoomPublicState) => { setRoom(next); if (next.status === 'waiting') setSnapshot(null); else setCustomizing(false); };
    const receive = (next: PublicGameSnapshot) => setSnapshot((previous) => previous?.matchId === next.matchId && previous.tick > next.tick ? previous : next);
    socket.on('connect', connect); socket.on('disconnect', disconnect); socket.on('connect_error', disconnect);
    socket.on('room:update', update); socket.on('game:start', receive); socket.on('game:snapshot', receive);
    const gameEvent = (message: { id: string; event: GameEvent }) => events.emit(message.id, message.event);
    socket.on('game:event', gameEvent);
    socket.on('server:error', setError);
    socket.connect();
    return () => {
      socket.off('connect', connect); socket.off('disconnect', disconnect); socket.off('connect_error', disconnect);
      socket.off('room:update', update); socket.off('game:start', receive); socket.off('game:snapshot', receive); socket.off('game:event', gameEvent); socket.off('server:error', setError);
      socket.disconnect(); requestTimers.current.forEach(clearTimeout); requestTimers.current.clear();
    };
  }, [socket, input, events]);

  useEffect(() => {
    if (!playing || connection !== 'online') { input.clear(); return; }
    // A new match starts its input counters at zero, exactly like the server does: a press counted earlier can never fire again.
    input.resetConnection();
    const timer = setInterval(() => socket.emit('player:input', input.packet()), 50);
    return () => { clearInterval(timer); input.clear(); if (socket.connected) socket.emit('player:input', input.packet()); };
  }, [playing, connection, socket, input]);

  // Let the final explosion play before the result covers the board.
  useEffect(() => {
    if (room?.status !== 'finished') { setResultVisible(false); return; }
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const timer = setTimeout(() => setResultVisible(true), reduced ? 300 : 1300);
    return () => clearTimeout(timer);
  }, [room?.status]);

  useEffect(() => {
    if (room?.status !== 'starting') return;
    const timer = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(timer);
  }, [room?.status]);

  async function copyCode() {
    if (!room) return;
    try { await navigator.clipboard.writeText(room.inviteCode); setCopied(true); setTimeout(() => setCopied(false), 2000); }
    catch { setError('Copie indisponible. Sélectionnez le code pour le partager.'); }
  }

  /* ---------------------------------------------------------------- the match */
  if (room && room.status !== 'waiting') {
    const cards = room.slots.map((slot, index) => <PlayerCard key={index} slot={slot} snapshot={snapshot} selfId={session?.playerId ?? null} teams={room.mode === 'teams'} />);
    const champions = winnerTeam !== undefined ? winningTeam : winner ? [winner] : [];
    return <main className="match" aria-label="Partie en cours">
      <header className="match-bar" aria-label="État de la manche">
        <Logo small />
        <FuseClock snapshot={snapshot} online={!offline} />
        <div className="match-tags">
          {self && self.team !== null && <span className={`tag team-tag team-${self.team}`}>{TEAM_LABELS[self.team]}</span>}
          {self?.alive && self.virus && <span className="tag tag-virus" role="status">Virus</span>}
          {playing && self && !self.alive && <span className="tag tag-out" role="status">Sur la planche</span>}
        </div>
      </header>
      <div className="match-stage">
        {/* Same corners as the spawns: the first two seats start at the top, the last two at the bottom. */}
        <div className="player-side">{cards[0]}{cards[2]}</div>
        <div className="match-board">
          <GameCanvas key={arena.current || room.currentMatchId || 'arena'} snapshot={snapshot} playerIds={playerIds} appearances={appearances} teams={slotTeams} mapLayout={arenaTheme} selfId={session?.playerId ?? null} active={Boolean(playing)} input={input} events={events} />
          {room.status === 'starting' && <div className="match-overlay is-countdown" aria-live="polite">
            <div className="burst"><span>Préparez-vous</span><strong key={countdown}>{countdown}</strong></div>
          </div>}
          {room.status === 'finished' && resultVisible && <div className="match-overlay is-result" aria-live="polite">
            <section className="label result">
              <p className="result-kicker">{champions.length ? 'Boum.' : 'Pétard mouillé.'}</p>
              {champions.length > 0 && <div className="result-faces" aria-hidden="true">{champions.map(slot => <span key={slot.playerId} className="medallion"><CharacterPreview appearance={slot.appearance} size={96} /></span>)}</div>}
              <h2>{winnerTeam !== undefined ? `Victoire des ${TEAM_LABELS[winnerTeam]}` : winner ? `${winner.name} gagne` : 'Égalité'}</h2>
              <p className="result-note">{winnerTeam !== undefined ? winningTeam.map((slot) => slot.name).join(', ') : winner ? 'Dernière personne debout dans l’arène.' : 'Personne ne l’emporte cette fois.'}</p>
              <div className="result-actions">
                {isHost && <button className="stamp" disabled={busy || offline} onClick={() => updateRoom((reply) => socket.emit('room:rematch', {}, reply))}>Préparer la revanche</button>}
                <button className="plain" disabled={busy || offline} onClick={leaveRoom}>Quitter la partie</button>
              </div>
              {!isHost && <p className="result-note">L’hôte peut préparer une revanche.</p>}
            </section>
          </div>}
        </div>
        <div className="player-side">{cards[1]}{cards[3]}</div>
      </div>
      {error && <p className="match-error" role="alert">{error}</p>}
    </main>;
  }

  /* ---------------------------------------------------------------- the lobby */
  if (room && waiting && studio && map) {
    return <div className="lobby">
      {customizing && <StudioDialog {...studio} map={map} onClose={() => setCustomizing(false)} />}
      <header className="lobby-bar">
        <Logo small />
        <ConnectionStatus state={connection} />
        <button className="link" disabled={busy || offline} onClick={leaveRoom}>Quitter la partie</button>
      </header>

      <section className="label atelier" aria-labelledby="atelier-title">
        <h2 id="atelier-title">L’atelier</h2>
        <Studio {...studio} />
      </section>

      <section className="label terrain" aria-labelledby="terrain-title">
        <h2 id="terrain-title">Le terrain</h2>
        <MapPicker {...map} />
      </section>

      <section className="label party" aria-labelledby="party-title">
        <div className="party-head">
          <h2 id="party-title">La partie</h2>
          <span className="party-count">{participants.length} sur 4</span>
        </div>
        <button className="invite" onClick={copyCode} title="Copier le code d’invitation">
          <span>Code à donner aux amis</span>
          <strong>{room.inviteCode}</strong>
          <em>{copied ? 'Copié !' : 'Copier'}</em>
        </button>
        <button type="button" className="map-summary" onClick={() => setCustomizing(true)}>Terrain : <b>{MAP_INFO[room.mapLayout].label}</b>{isHost ? ' (modifier)' : ''}</button>
        <div className="mode" aria-label="Mode de jeu">
          <div className="segmented" role="group" aria-label="Mode">
            <button type="button" className={room.mode === 'free' ? 'is-active' : ''} aria-pressed={room.mode === 'free'} disabled={!isHost || busy || offline} onClick={() => room.mode !== 'free' && setMode({ mode: 'free' })}>Chacun pour soi</button>
            <button type="button" className={room.mode === 'teams' ? 'is-active' : ''} aria-pressed={room.mode === 'teams'} disabled={!isHost || busy || offline} onClick={() => room.mode !== 'teams' && setMode({ mode: 'teams', preset: '2v2' })}>Équipes</button>
          </div>
          {room.mode === 'teams' && <div className="mode-options">
            <div className="mode-presets" role="group" aria-label="Répartition rapide">
              <button type="button" disabled={!isHost || busy || offline} onClick={() => setMode({ mode: 'teams', preset: '2v2' })}>2 contre 2</button>
              <button type="button" disabled={!isHost || busy || offline} onClick={() => setMode({ mode: 'teams', preset: '3v1' })}>3 contre 1</button>
            </div>
            <label className="check"><input type="checkbox" checked={room.friendlyFire} disabled={!isHost || busy || offline} onChange={(event) => setMode({ mode: 'teams', friendlyFire: event.target.checked })} /> Tirs amis</label>
          </div>}
        </div>
        <ol className="slots">{room.slots.map((slot, index) => {
          if (isHost && slot.kind === 'empty') return <li key={index}><button type="button" className="slot slot-add" disabled={busy || offline} aria-label="Ajouter un bot"
            onClick={() => updateRoom((reply) => socket.emit('room:configure', { slotIndex: index, botKind: room.availableBotKinds[0] ?? 'heuristic' }, reply))}>
            <span className="slot-face">+</span><span className="slot-body"><strong>Ajouter un bot</strong><span>Ou attendez un ami</span></span>
          </button></li>;
          if (slot.kind === 'empty') return <li key={index}><div className="slot slot-free"><span className="slot-face" /><span className="slot-body"><strong>Place libre</strong><span>En attente d’un joueur</span></span></div></li>;
          const mine = slot.playerId === session?.playerId;
          const green = slot.kind === 'bot' || (slot.ready && slot.connected);
          return <li key={index}><div className={`slot ${mine ? 'is-self' : ''}`}>
            <span className="slot-face"><CharacterPreview appearance={slot.appearance} size={46} crop="head" /></span>
            <div className="slot-body">
              <strong>{slot.name}{mine && <small> (vous)</small>}{slot.playerId === room.hostPlayerId && <small> · hôte</small>}</strong>
              <span>{slot.kind === 'human' ? (!slot.connected ? 'Hors ligne' : slot.ready ? 'Feu vert' : 'Se prépare') : botLabels[slot.botKind]}{mine && <button type="button" className="link customize-link" onClick={() => setCustomizing(true)}>Personnaliser</button>}</span>
            </div>
            {room.mode === 'teams' && <button type="button" className={`team-badge team-${slot.team}`} disabled={!isHost || busy || offline} title={isHost ? 'Changer d’équipe' : undefined} onClick={() => updateRoom((reply) => socket.emit('room:team', { slotIndex: index, team: slot.team === 0 ? 1 : 0 }, reply))}>{TEAM_LABELS[slot.team]}</button>}
            {slot.kind === 'bot' && isHost
              ? <button type="button" className="slot-remove" aria-label={`Retirer ${slot.name}`} title="Retirer le bot" disabled={busy || offline} onClick={() => updateRoom((reply) => socket.emit('room:configure', { slotIndex: index, botKind: null }, reply))}>×</button>
              : <span className={`slot-light ${green ? 'is-on' : ''}`} title={green ? 'Feu vert' : 'Pas encore'} />}
          </div></li>;
        })}</ol>
        <div className="party-actions">
          <button className={isReady ? 'plain' : isHost ? 'plain is-strong' : 'stamp'} disabled={busy || offline} onClick={() => updateRoom((reply) => socket.emit('room:ready', { ready: !isReady }, reply))}>{isReady ? 'Finalement, attendez' : 'C’est bon pour moi'}</button>
          {isHost && <button className="stamp" disabled={busy || !canStart || offline} onClick={() => updateRoom((reply) => socket.emit('room:start', {}, reply))}>Allumer la mèche</button>}
          <p className="hint">{participants.length < 2 ? 'Il faut au moins un adversaire : ajoutez un bot ou donnez le code.' : !teamsReady ? 'Chaque équipe doit compter au moins un participant.' : !canStart ? 'Tous les humains doivent donner leur feu vert.' : isHost ? 'Tout le monde est prêt. À vous l’honneur.' : 'L’hôte peut allumer la mèche.'}</p>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
      </section>
    </div>;
  }

  /* ---------------------------------------------------------------- the front of the box */
  return <div className="poster">
    <header className="poster-bar">
      <span>Pétards entre amis, de 2 à 4 artificiers</span>
      <ConnectionStatus state={connection} />
    </header>
    <div className="poster-hero">
      <Logo />
      <p className="poster-line">Allumer la mèche. <br />S’éloigner. <em>Vite.</em></p>
      <Cast />
    </div>
    <section className="label ticket" aria-label="Entrer dans une partie">
      <label className="field">
        <span>Votre nom</span>
        <input id="name" value={name} onChange={(event) => setName(event.target.value)} maxLength={24} autoComplete="nickname" placeholder="Votre pseudo" />
      </label>
      <button className="stamp" disabled={busy || offline || !name.trim()} onClick={() => request<RoomSessionResult>((reply) => socket.emit('room:create', { name: name.trim() }, reply), acceptSession)}>Créer une partie</button>
      <div className="perforation"><span>ou</span></div>
      <form onSubmit={(event) => { event.preventDefault(); request<RoomSessionResult>((reply) => socket.emit('room:join', { name: name.trim(), inviteCode: inviteCode.trim().toUpperCase() }, reply), acceptSession); }}>
        <label className="field">
          <span>Le code d’un ami</span>
          <div className="code-entry">
            <input id="invite" value={inviteCode} onChange={(event) => setInviteCode(event.target.value.toUpperCase())} maxLength={10} placeholder="A7BX2K" autoComplete="off" />
            <button className="plain" disabled={busy || offline || !name.trim() || inviteCode.trim().length < 4}>Rejoindre</button>
          </div>
        </label>
      </form>
      <p className="hint">Sans compte. Juste un code à partager.</p>
      {error && <p className="error" role="alert">{error}</p>}
    </section>
    <Manual />
  </div>;
}
