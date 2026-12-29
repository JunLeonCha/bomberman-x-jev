import type { Appearance } from '@bomberman/protocol/appearance';
import { assetUrl } from '../game/assets';
import { CharacterPreview } from './Appearance';

/** The name of the game, in one place. */
export const GAME_NAME = 'Mèche Courte';

export type Connection = 'connecting' | 'online' | 'offline';

export function ConnectionStatus({ state }: { state: Connection }) {
  return <span className={`connection is-${state}`} role="status"><i aria-hidden="true" />{state === 'online' ? 'Serveur en ligne' : state === 'connecting' ? 'Connexion…' : 'Reconnexion…'}</span>;
}

/** The wordmark: fat poster lettering with a fuse coming out of it. */
export function Logo({ small = false }: { small?: boolean }) {
  const [first, second] = GAME_NAME.split(' ');
  const Tag = small ? 'p' : 'h1';
  return <Tag className={`logo ${small ? 'logo-small' : ''}`} aria-label={GAME_NAME}>
    <span aria-hidden="true">{first}</span>
    <span aria-hidden="true">{second}
      <svg className="logo-fuse" viewBox="0 0 90 60" aria-hidden="true">
        <path d="M2 46 C20 56 30 30 44 34 C58 38 52 56 66 44 C74 37 74 24 80 16" fill="none" stroke="#211b1e" strokeWidth="7" strokeLinecap="round" />
        <path d="M2 46 C20 56 30 30 44 34 C58 38 52 56 66 44 C74 37 74 24 80 16" fill="none" stroke="#f6ecd6" strokeWidth="3" strokeLinecap="round" strokeDasharray="5 5" />
        <path className="logo-spark" d="M80 2 L83 11 L92 8 L86 15 L92 22 L83 19 L80 28 L77 19 L68 22 L74 15 L68 8 L77 11 Z" fill="#f4b41a" stroke="#211b1e" strokeWidth="2.4" strokeLinejoin="round" />
      </svg>
    </span>
  </Tag>;
}

const base: Appearance = { color: 0, skin: 0, head: 0, ears: 0, eyes: 0, face: 0, hat: 0, body: 0, gloves: 0, pants: 0, shoes: 0, accessory: 0, bomb: 0 };
const CAST: { look: Appearance; className: string }[] = [
  { look: { ...base, color: 7, skin: 7, head: 2, ears: 1, eyes: 4, face: 6, body: 7, gloves: 1, pants: 5, shoes: 4 }, className: 'cast-far-left' },
  { look: { ...base, color: 5, skin: 3, head: 3, eyes: 3, face: 7, hat: 10, body: 5, gloves: 2, pants: 2, shoes: 2, accessory: 3 }, className: 'cast-far-right' },
  { look: { ...base, color: 2, skin: 1, head: 4, eyes: 8, face: 1, hat: 5, body: 1, gloves: 3, pants: 3, shoes: 1 }, className: 'cast-right' },
  { look: { ...base, color: 0, skin: 4, head: 0, eyes: 0, face: 0, hat: 1, body: 0, gloves: 0, pants: 0, shoes: 0, accessory: 2 }, className: 'cast-left' },
];

/** The troupe on the front of the box: real character layers, so the poster always shows the game as it is. */
export function Cast() {
  return <div className="cast" aria-hidden="true">
    {CAST.map(({ look, className }) => <span key={className} className={className}><CharacterPreview appearance={look} size={200} /></span>)}
    <img className="cast-bomb" src={assetUrl('bombs/bomb-00-f1.svg')} alt="" draggable={false} />
  </div>;
}

const STEPS: { title: string; text: string }[] = [
  { title: 'Posez', text: 'Espace. La bombe part en croix après 2 secondes.' },
  { title: 'Filez', text: 'Flèches, ZQSD ou WASD. Gardez toujours une sortie.' },
  { title: 'Fouillez', text: 'Les caisses cachent des bonus, et parfois un virus : refilez-le au contact.' },
  { title: 'Tenez', text: 'À 2 minutes, l’arène se referme. La dernière personne debout gagne.' },
  { title: 'Hors jeu ?', text: 'Revenez sur une planche volante et bombardez depuis le bord.' },
];

/** Every firework has its instructions printed on the side. */
export function Manual() {
  return <section className="manual" aria-labelledby="manual-title">
    <h2 id="manual-title">Mode d’emploi</h2>
    <ol>{STEPS.map(step => <li key={step.title}><strong>{step.title}</strong><span>{step.text}</span></li>)}</ol>
  </section>;
}
