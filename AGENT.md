# Consignes du projet Bomberman

## Sources et périmètre

Lire `README.md`, `docs/GDD.md`, `docs/specification-fonctionnelle.md` et `docs/specification-technique.md` avant toute évolution métier. Le GDD définit les règles, la spécification fonctionnelle les parcours et la spécification technique les contrats. La demande utilisateur du 5 novembre 2026 remplace pnpm par **npm workspaces** et autorise l'implémentation complète avec tests et Phaser 4.

## Architecture et DDD

- `packages/game-core` : domaine de la manche, agrégat `GameState`, valeurs de positions et configuration, systèmes déterministes et événements métier. TypeScript pur, sans I/O, horloge, réseau, React, Phaser ou SDK IA.
- `packages/protocol` : DTO publics, projecteur explicite de visibilité, schémas de validation et contrats Socket.IO.
- `packages/bot-agents` : politiques substituables utilisant seulement les observations publiques, ports de décision asynchrone et benchmark/replay.
- `apps/server` : cas d'utilisation de rooms/sessions/manches et adaptateur Socket.IO. Serveur seul autoritaire, aucune confiance dans les identifiants de joueur reçus du navigateur.
- `apps/web` : React pour l'interface, Phaser 4 pour le rendu et la saisie. Aucune règle métier officielle dans le client.

Préférer les fonctions pures et les interfaces aux abstractions sans usage. Les dépendances pointent vers le domaine. Ne jamais exposer l'état interne, la seed ou les bonus cachés aux clients ou aux bots.

## Invariants

Grille 13 × 11 quel que soit le motif de carte, 1 000 unités par case, positions entières, simulation 30 Hz, snapshots 15 Hz. Même configuration, seed et commandes appliquées par tick produisent la même partie. Bombes 60 ticks, flammes actives sur `[début, expiration)`, explosions simultanées calculées sur les mêmes obstacles. Fermeture après 120 s, fin à 180 s. Sessions distinctes des sockets et rooms distinctes des manches.

Un joueur éliminé devient un **vaisseau** (`systems/ghosts.ts`) : même `GameCommand`, jamais compté comme survivant. Tout tirage du moteur (bonus restitués à la mort) dérive de la seed privée, du tick et de l'identifiant du joueur, jamais de `Math.random`. Les propriétaires des flammes (`ownerIds`), les minuteries de recharge et l'immunité du virus restent privés : seul le projecteur public les écarte. En mode équipes, `createGame` reçoit les équipes et le replay les conserve.

Les bots sont **maison et heuristiques**, synchrones, et ne lisent que le snapshot public. Leur comportement est volontairement varié (personnalités, humeurs, tirages), à partir d'une seed propre tirée par le serveur : ne jamais la dériver de la seed de la carte, et ne pas utiliser `Math.random`. Aucune décision de bot ne doit bloquer le moteur ; journaliser les commandes réellement appliquées pour les replays.

Les apparences (couleur d'équipe, teint, tête, oreilles, yeux, bouche, casque, haut, gants, pantalon, chaussures, accessoire, bombe) sont **cosmétiques** : indices entiers du catalogue de `packages/protocol/src/appearance.ts`, validés côté serveur, sans effet sur les règles, les hitboxes ni les bots. Les fichiers de `apps/web/public/assets` sont générés par `npm run assets` à partir de `scripts/generate-assets.ts` : modifier le générateur, pas les SVG. Respecter l'anatomie fixe documentée en tête de `scripts/art/characters.ts` (boîte de tête x 14..50 / y 8..45, cheveux dans x 18..46 / y 4..16, yeux en (25, 27) et (39, 27), poignets en y 57, casques au-dessus de la ligne des yeux) et la recette d'imprimerie de `scripts/art/vector.ts` (papier, encre décalée, trame de points, trait noir ; ni dégradé ni reflet brillant) : c'est ce qui garantit que toute combinaison tient ensemble. Les cartes sont des motifs de murs fixes de `packages/game-core/src/map/layouts.ts` : toute case ouverte doit rester accessible depuis les quatre spawns, dont les sorties restent libres.

## Direction artistique

Le jeu s'appelle **Mèche Courte** (`GAME_NAME` dans `apps/web/src/app/Brand.tsx` et `apps/web/index.html`) ; les paquets et le dépôt gardent leur nom technique. L'identité est celle d'une **étiquette de pétards ancienne** : peu d'encres sur papier crème, rayons de soleil, coins échancrés, perforations, ton de mode d'emploi. Les encres sont dans `scripts/art/vector.ts` et `apps/web/src/app/styles.css`. L'arène reste un plateau pâle : tout ce qui est dessiné par le code doit se lire sur du papier, donc pas de fusion additive, et les effets restent assez petits pour ne jamais cacher le jeu. L'interface évite les cartes arrondies à ombre douce, les étiquettes en police mono, les flèches décoratives et les pastilles de couleur. Les informations de jeu restent lisibles sans la couleur seule (silhouette des bonus, hachures des zones de danger).

## Outils et qualité

Utiliser npm uniquement et conserver `package-lock.json`. Sous PowerShell, utiliser `npm.cmd` si la stratégie d'exécution bloque `npm.ps1`. Installer Phaser depuis le paquet officiel `phaser`, version majeure 4 vérifiée dans le lockfile.

Avant livraison : `npm run typecheck`, `npm test`, `npm run build`, `npm run benchmark` et contrôle de la frontière des dépendances. Tester les règles, le déterminisme, la confidentialité, les contrôles d'accès, les frontières de ticks, les entrées dupliquées et la reconnexion. Ne pas écrire de tests qui recopient seulement l'implémentation. Mettre à jour la documentation quand les contrats changent. Ne jamais stocker de secrets dans les fichiers suivis.
