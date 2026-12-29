# Mèche Courte

Jeu d'arène à bombes multijoueur en navigateur, inspiré du genre (`bomberman` reste le nom technique du dépôt et des paquets) : rooms privées de **2 à 4 participants**, humains et bots, chacun pour soi ou **par équipes** (2 contre 2, 3 contre 1), rendu **Phaser 4.2.1**, simulation déterministe autoritaire en TypeScript.

Le dépôt contient désormais application, serveur, tests et benchmark. Les documents de conception restent les références métier. La demande du 5 novembre 2026 remplace **pnpm par npm workspaces**.

## Démarrer

Prérequis : **Node.js 22.12 ou supérieur**, **npm 10 ou supérieur**. Vérifié avec Node 24.19 et npm 11.17. Sous PowerShell, utiliser `npm.cmd` si la stratégie d'exécution bloque `npm.ps1` ; aucune modification de cette stratégie n'est nécessaire.

```sh
npm ci
npm run dev
```

Ouvrir **http://127.0.0.1:5173**. Vite transmet `/socket.io` au serveur sur le port 3001. Créer une partie, ajouter au moins un bot ou inviter un ami avec le code, donner son feu vert (« C'est bon pour moi ») puis lancer la manche (« Allumer la mèche »). Pour tester plusieurs humains sur un ordinateur, utiliser plusieurs onglets : les justificatifs sont conservés par onglet dans `sessionStorage`.

Commandes : **flèches**, **ZQSD** ou **WASD** ; **Espace** pour poser une bombe (ou, une fois éliminé, pour lancer la bombe de son vaisseau). Les diagonales sont fluides : tenez deux touches (par exemple haut + droite) et le personnage longe les murs et contourne les coins tout seul ; un virage raté de quelques unités est rattrapé sans qu'il faille se réaligner. Cliquer dans l'arène pour lui donner le focus. Une perte de focus neutralise les touches. Des boutons tactiles sont disponibles sur petit écran.

## Production locale

```sh
npm run build
npm start
```

Ouvrir **http://127.0.0.1:3001**. Node sert le client compilé et Socket.IO sur la même origine. `/health` retourne `{"status":"ok"}`. Les rooms restent en mémoire et disparaissent au redémarrage.

Copier `.env.example` en `.env` pour configurer `PORT`, `HOST`, `WEB_ORIGIN` (origines supplémentaires séparées par des virgules) . Les scripts de démarrage chargent ce fichier facultatif. Le proxy Vite utilise automatiquement le `PORT` du serveur défini dans `.env`.

Par défaut le serveur écoute l'interface locale. Pour le réseau local, définir `HOST=0.0.0.0` et utiliser l'adresse de la machine. Pour une mise en ligne, prévoir un reverse proxy HTTPS compatible WebSocket et configurer les origines autorisées.

## Docker Compose et Dokploy

Le fichier [compose.yml](compose.yml) construit l'image à partir du `Dockerfile` et démarre le client et le serveur dans un conteneur unique. Modifier `PORT` dans `.env` pour choisir le port exposé sur l'hôte, puis lancer :

```sh
docker compose up -d --build
```

Par exemple, avec `PORT=4102`, l'application répond sur `http://localhost:4102` et le conteneur écoute toujours sur le port interne **3001**. Arrêt : `docker compose down`. La variable `WEB_ORIGIN` est transmise explicitement au conteneur.

Dans Dokploy, créer un service **Docker Compose**, sélectionner ce dépôt et `compose.yml`, puis renseigner `PORT` et, si nécessaire, `WEB_ORIGIN` dans l'onglet Environment. Les variables de Dokploy alimentent le `.env` utilisé par Compose ([documentation Dokploy](https://docs.dokploy.com/docs/core/docker-compose)). Pour un domaine Dokploy, choisir le service `bomberman` et le port interne **3001** ; le port `PORT` reste disponible pour l'accès direct à l'hôte. Le proxy doit prendre en charge les connexions WebSocket de Socket.IO. Le déploiement reste mono-instance, avec rooms en mémoire.

Les écrans tiennent dans la fenêtre : accueil, lobby, puis arène pendant la manche. La grille conserve son format 13 × 11 et occupe le plus grand espace disponible sans être déformée. Le chrono est une mèche qui brûle en haut de l'écran, avec un repère à 2 minutes ; les joueurs sont listés sur les côtés, dans les coins de leur départ, ou au-dessus de la grille sur petit écran.

## Architecture

| Espace | Responsabilité |
| --- | --- |
| `packages/game-core` | Domaine de la manche : configuration, valeurs spatiales, agrégat `GameState`, transitions pures, systèmes et événements. Sans I/O ni dépendance graphique, réseau ou IA. |
| `packages/protocol` | Contrats Socket.IO, validation Zod, DTO, projection de visibilité explicite et catalogue d'apparences (`appearance.ts`). |
| `packages/bot-agents` | Bot heuristique maison, pathfinding, benchmark et replay. |
| `apps/server` | Cas d'utilisation de rooms, sessions et manches ; adaptateurs HTTP/Socket.IO et boucle monotone. |
| `apps/web` | React pour le lobby/HUD, Phaser pour le rendu, intentions clavier et interpolation des snapshots. |

Les dépendances pointent vers le domaine. Les agrégats **room**, **session** et **manche** ont des cycles de vie distincts. Humains et bots produisent le même `GameCommand`. Le serveur décide des collisions, bonus et résultats.

L'état interne, la seed et les secrets ne sont jamais diffusés. Le projecteur public construit une liste explicite de champs autorisés et exclut les bonus cachés ou en attente de révélation. Les observations des bots partent du même snapshot public. Les seeds des parties réseau sont choisies par le serveur ; les seeds contrôlées restent disponibles dans le moteur et les benchmarks.

## Règles implémentées

- Carte seedée 13 × 11, PRNG Mulberry32, murs, piliers et sorties de spawn protégées.
- Déplacement continu sur un axe, 1 000 unités entières par case, collisions AABB balayées sans traversée d'obstacle.
- Bombes, capacité, sortie initiale du propriétaire puis réentrée interdite, réactions en chaîne.
- Explosions simultanées sur les mêmes obstacles, flammes actives sur `[début, expiration)`.
- Bonus capacité, portée et vitesse : révélation après extinction, collecte et plafonds.
- Sudden death en spirale à 120 secondes, avertissements, écrasement sans explosion, limite de 180 secondes.
- Victoire, égalité simultanée, compte à rebours et rematch avec un nouvel identifiant.
- **Vaisseau des éliminés** : un joueur tué reste debout sur une planche volante qui longe les 44 cases de bordure (arrêt aux coins), tient une bombe à la main, la lance en cloche **3 cases vers l'intérieur** (vol de 0,5 s, mèche normale, portée 2) et en retrouve une **dès que la précédente explose**. Sur un bloc indestructible, une caisse ou une bombe, la bombe **rebondit** et retombe sur la première case libre vers lui. Il n'est jamais touché et ne compte pas comme survivant.
- **Bonus restitués** : à la mort, les bonus réellement gagnés réapparaissent sur des cases libres tirées au hasard (déterministe, dérivé de la seed privée).
- **Virus** : tête de mort cachée dans les caisses ; le porteur est ralenti (60) **définitivement**, jusqu'à ce qu'il touche un joueur vivant : le virus passe à lui, le porteur guérit et reste immunisé 2 s.
- **Équipes** : l'hôte répartit les emplacements dans le lobby (2 contre 2, 3 contre 1, emplacement par emplacement) et règle les tirs amis ; la dernière équipe debout gagne, la plus petite équipe démarre avec +1 bombe et +1 portée.
- Sessions avec jeton secret, neutralisation des déconnexions et reprise authentifiée avec snapshot complet.

Simulation **30 ticks/s**, snapshots **15/s**, rendu interpolé. La boucle rattrape un petit retard mais borne le rattrapage pour préserver les connexions après une longue pause. Sous surcharge prolongée, le temps simulé peut ralentir. La V1 utilise une seule instance Node, sans base de données.

## Bots

Le bot est écrit maison et ne dépend d'aucun service externe. Il ne lit que le snapshot public, comme un joueur, et sa décision est synchrone : le moteur n'attend jamais. Ses priorités, dans l'ordre : quitter toute case qu'une bombe va toucher (y compris une bombe encore en vol), bombarder une caisse ou un adversaire s'il existe une sortie, marcher vers la case la plus intéressante de toute l'arène, ne jamais rester figé. Quand l'arène se referme, il vise le centre en distance de marche réelle. En équipes il ne bombarde jamais un coéquipier (tirs amis actifs) ; il évite les têtes de mort et les porteurs du virus, et infecté il poursuit un adversaire pour s'en débarrasser. Éliminé, il pilote son vaisseau : il choisit une case de bordure dont la bombe tomberait sur un adversaire, s'y rend et lance dès qu'il tient sa bombe.

**Pas deux bots pareils.** Chaque manche tire une distribution sans doublon parmi six personnalités (`packages/bot-agents/src/heuristic/personality.ts`) :

| Personnalité | Tendance |
| --- | --- |
| Chasseur | Traque les adversaires |
| Fermier | Casse les caisses |
| Collectionneur | Court après les bonus |
| Prudent | Réagit vite, garde de la marge, pose moins de bombes |
| Kamikaze | Réagit tard, prend des risques, pose tout ce qu'il peut |
| Vagabond | Explore, décisions très bruitées |

Chaque valeur varie encore de ±20 % d'un individu à l'autre. En cours de partie, le bot change d'humeur toutes les 3 à 10 secondes (chasse, récolte, butin, errance) et ses choix de cible et de fuite sont tirés au sort.

Le hasard vient d'une seed propre aux bots, tirée par le serveur à chaque manche et **indépendante de la seed de la carte**, à laquelle les bots n'ont pas accès. À seed égale, un bot rejoue les mêmes commandes, ce qui garde les tests reproductibles ; `botSeedFactory` permet de la fixer côté serveur. Les replays rejouent les commandes appliquées et restent donc exacts.

## Personnalisation des personnages et assets

Une fois dans une partie, **l'atelier** du lobby permet de choisir couleur d'équipe, teint, tête, oreilles, yeux, bouche, casque ou chapeau, haut, gants, pantalon, chaussures, accessoire et skin de bombe, avec aperçu en direct et tirage au hasard. Chaque miniature est recadrée sur la zone concernée (visage pour les casques, jambes pour les chaussures…). Sur petit écran (860 px de large ou moins), le même panneau s'ouvre via **Personnaliser** à côté de votre nom.

Les choix sont purement cosmétiques : ils sont validés par le serveur (`room:appearance`, indices entiers bornés par le catalogue), diffusés dans l'état public de la room et n'influencent ni les règles, ni les hitboxes, ni les bots. Chaque couleur identifie un seul participant de la room ; les bots reçoivent une apparence libre à l'ajout. Les looks ne se changent qu'en attente de manche.

Le catalogue vit dans `packages/protocol/src/appearance.ts` : 10 couleurs d'équipe, 8 teints, 5 formes de tête, 8 oreilles, 10 yeux, 10 bouches, 14 casques et chapeaux, 8 hauts, 6 gants, 8 pantalons, 6 chaussures, 9 accessoires, 8 bombes. La couleur d'équipe (outfit, gants, chaussures) est unique par room pour reconnaître chaque joueur ; le teint est libre.

La direction artistique est celle d'une **étiquette de pétards ancienne**, imprimée en quelques encres : vermillon, moutarde, bleu de Prusse, canard et noir chaud sur papier crème. Les images sont **générées par script** (pas d'art externe) dans `apps/web/public/assets/`, soit 461 fichiers SVG : personnages en calques (têtes et oreilles déclinées par teint, hauts, gants et chaussures déclinés par couleur d'équipe, yeux, bouches, casques, pantalons, accessoires derrière ou devant le corps), 3 frames de mèche par bombe, 16 formes de flammes en 3 frames, tuiles par thème de carte, bonus, planches volantes dans chaque couleur de joueur et particules. Le style tient à une recette unique (`scripts/art/vector.ts`) : une feuille de papier sous chaque forme, une encre légèrement décalée qui laisse un filet de papier d'un côté et bave de l'autre, un croissant de trame de points pour l'ombre, un trait noir par-dessus. Les dessins sont dans `scripts/art/characters.ts` et `scripts/art/world.ts`. Pour les régénérer :

```sh
npm run assets
```

Un test vérifie que chaque choix du catalogue a son fichier. Pour ajouter du contenu : étendre le catalogue, ajouter le dessin dans le générateur, relancer `npm run assets`.

**Pourquoi les combinaisons restent cohérentes.** Tous les calques partagent un canevas de 64 × 72 unités et une anatomie fixe : toutes les têtes occupent la même boîte (les casques s'y calent), tous les yeux et toutes les bouches sont aux mêmes positions (lunettes et accessoires s'alignent partout), tous les hauts ont le même cou, les mêmes épaules et les mêmes poignets (gants), tous les pantalons et chaussures partent des mêmes hanches. Les casques et chapeaux restent au-dessus de la ligne des yeux. Les oreilles sont un calque séparé : les oreilles hautes (chat, ours, lapin, renard, cornes, antennes) sont masquées par les casques qui les écraseraient et restent visibles avec « aucun », la couronne et le bandeau (`earsVisible()`) ; les oreilles d'elfe, sur les côtés, vont avec tout. Dans le sélecteur, un message l'indique quand le casque actuel cache les oreilles choisies.

## Cartes

Par défaut la carte est **aléatoire** : une des cinq cartes est tirée au sort, uniformément, au lancement de chaque manche (et de chaque revanche). Tous les joueurs voient le même thème pendant le compte à rebours. L'hôte peut imposer une carte dans la bande **Le terrain**, toujours visible sous l'atelier (sur petit écran, via le résumé « Terrain : … » du lobby). Changer de carte remet les humains en « pas prêt », pour que chacun accepte le choix final.

| Carte | Murs fixes | Thème |
| --- | --- | --- |
| Classique | Piliers réguliers | Papier crème, murs bleu de Prusse à étoile |
| Plaine | Six piliers espacés, moins de caisses | Blé, murs brique à soleil |
| Chambres | Croix de murs, quatre salles reliées par quatre portes | Rose pâle, murs lie-de-vin à losange |
| Serpent | Deux longs murs imposant un parcours en S, plus les piliers | Vert d'eau, murs sapin à écailles |
| Îlots | Blocs isolés pour contourner et se cacher | Bleu pâle, murs canard à vagues |

Les motifs sont dans `packages/game-core/src/map/layouts.ts` et le choix est enregistré dans `GameConfig.mapLayout`, donc conservé par le replay. La grille reste en 13 × 11 et les quatre coins restent protégés. Les caisses restent tirées par la seed. Le tirage utilise le générateur sécurisé de la plateforme, séparé de la seed de la carte. Pour ajouter une carte : un motif dans `layouts.ts`, un libellé dans `packages/protocol/src/maps.ts`, un thème dans `scripts/art/world.ts` et dans `apps/web/src/game/mapThemes.ts`. Un test vérifie que toute case ouverte reste accessible depuis les quatre spawns.

### Bombes et explosions

- Bombes : apparition avec rebond, battement de plus en plus rapide, clignotement vermillon sur les 15 derniers ticks, étincelles de mèche, skin choisi par le propriétaire.
- Zone d'avertissement hachurée sur les cases touchées, plus marquée pour vos bombes et vermillon quand la fin approche (estimation visuelle depuis les tuiles publiques ; le serveur reste seul juge).
- Flammes de gravure sur bois dont la forme suit les cases voisines, avec animation, apparition et fondu.
- À l'explosion : onde de choc et étincelles décalées selon la distance, fumée en pointillés une fois les flammes éteintes, secousse d'écran proportionnelle à la portée, débris de caisses, éclat de ramassage de bonus, fantôme à l'élimination. L'écran de fin attend 1,3 s pour laisser jouer la dernière explosion.
- `prefers-reduced-motion` supprime la secousse et raccourcit l'attente.

## Vérifier

```sh
npm run check
npm run test:coverage
npm run benchmark
npm run benchmark -- --seeds=42,123 --rotations=4
npm run benchmark -- --seeds=42 --replay-output=benchmark-replays.json
npm audit
npm ls phaser
```

`check` vérifie les frontières d'architecture, les tests, TypeScript et les builds. La couverture HTML est générée dans `coverage/`. Elle porte sur les fichiers métier et serveur inclus dans `vitest.config.ts`, pas sur le rendu Phaser ou les composants React.

Les tests couvrent déterminisme, collisions, frontières de ticks, simultanéité, bonus, fermeture, replays, décisions IA périmées, confidentialité, autorisations, inputs dupliqués, reconnexion, routes HTTP, interpolation et clavier.

Le benchmark conserve seed, configuration, version, ordre des spawns et commandes. Il mesure victoires, égalités, durée de survie, bombes posées et caisses détruites. Les coûts indisponibles restent `null`. `replayMatch()` de `@bomberman/bot-agents` rejoue les exports ; `GameSession.exportReplay()` exporte une manche serveur.

Phaser provient du paquet officiel **`phaser`**, version exacte **4.2.1** dans `apps/web`. `package-lock.json` verrouille l'installation. Le moteur est chargé dans un chunk séparé du lobby, d'environ 372 Ko gzip. Le canvas fait le double de la grille logique de 624 × 528 et la caméra zoome d'autant, pour que l'art reste net sur grand écran. Un override esbuild garde les outils de build sur une version corrigée et vérifiée par l'audit et les builds.

## Documents et consignes

- [GDD](docs/GDD.md) : règles et expérience.
- [Spécification fonctionnelle](docs/specification-fonctionnelle.md) : parcours et acceptation.
- [Spécification technique](docs/specification-technique.md) : architecture et contrats.
- [AGENT.md](AGENT.md) : conventions, DDD, invariants et vérifications.
- [AGENTS.md](AGENTS.md) : point d'entrée Codex.
- [Claude.md](Claude.md) : point d'entrée demandé pour Claude.
- [Vérifications](docs/verification.md) : résultats des tests et parcours navigateur validés.
