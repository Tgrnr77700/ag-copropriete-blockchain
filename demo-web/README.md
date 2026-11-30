# Démo web — AG de copropriété

Front statique (HTML + ethers v6, aucun build) branché sur les contrats de `../contrats/` : registre `CoproWhitelist` (rôles + tantièmes), jeton `CoproToken` (1 jeton = 1 tantième) et moteur `AGVoting`.
La seule interface entre les deux dossiers est `front/config.js` (adresses + ABI), généré depuis `contrats/deployments/<réseau>.json`.

## Lancer la démo en local
```bash
cd contrats && npm install
npx hardhat node                                         # terminal 1 (ajouter SOLCJS=1 si le compilateur ne se télécharge pas)
npx hardhat run scripts/deploy.js --network localhost    # terminal 2 : déploie + 3 copropriétaires de démo
cd ../demo-web
node scripts/sync-config.js ../contrats/deployments/localhost.json
python3 -m http.server 8080 -d front                     # puis http://localhost:8080
```
Le sélecteur « Démo, je suis » en haut à droite bascule entre les comptes du nœud local (le syndic, 10 copropriétaires de la résidence Les Tilleuls, 2 acheteurs possibles), sans MetaMask, et se souvient du dernier choix. Le bouton MetaMask reste disponible.

## Ce que montre l'écran
La page n'affiche que ce que la personne connectée peut faire, avec des mots simples.

| Rôle | Ce qu'il voit | Gestes mesurés (nœud local) |
|---|---|---|
| **Copropriétaire** | « Un vote vous attend » : la question, la règle de majorité en une phrase, 3 gros boutons Pour / Contre / Je m'abstiens, puis une confirmation. Le permit et le dépôt des jetons sont invisibles. | Voter : **2 clics**, ~1,5 s. Avec MetaMask : + 1 signature et 1 confirmation |
| **Syndic** | Le vote en cours (participation, résultat si l'on clôturait maintenant) puis 4 actions guidées, une par panneau. | Ouvrir un vote : 2 clics + 1 saisie · Clôturer : 2 clics · Ajouter un lot : 3 clics + 2 saisies · Enregistrer une vente : 3 clics + 1 saisie · Figer les tantièmes : 2 clics |
| **Visiteur / notaire** | Les décisions et leurs résultats, en lecture seule. | — |

Détails pensés pour aller vite :
- adresses proposées dans une liste (plus besoin de recopier un 0x…), tantièmes d'un nouveau lot suggérés d'après la surface et le barème ;
- récapitulatif avant chaque action (« Les 160 voix du T4 passeront de … à … ») ;
- une vente bloquée par un vote en cours est signalée avant d'essayer ;
- suivi en 3 étapes (portefeuille, enregistrement, c'est fait) et erreurs en français courant (annulation dans MetaMask, manque d'ETH de test, vote déjà fait…).

La traçabilité reste disponible, repliée en bas de page : **Qui possède quoi ?** (wallet ↔ lots ↔ tantièmes ↔ part ↔ voix ↔ jetons, et l'agrégat par type de logement) et **Historique technique** (transactions, liens explorateur, adresses des contrats).

Captures : `capture-vote.png`, `capture-syndic.png`, `capture-mobile.png`, `capture-repartition.png`.

## Parcours de démo (≈ 4 min, résidence Les Tilleuls)
1. **Le syndic** (sélecteur « Démo, je suis ») : « Ouvrir un vote », titre « Ravalement de façade », majorité simple.
2. **Copropriétaire n°1 (T4)** : Pour → Confirmer. **n°7 et n°8 (T1)** : Contre. Deux clics chacun.
3. **Le syndic** : la carte du vote annonce déjà le résultat probable. « Clôturer le vote » : adopté à 160 contre 116 tantièmes, alors que les têtes donnent 1 contre 2. Les jetons sont rendus.
4. **Le syndic** : « Enregistrer une vente », lot 0 (T4) vers l'acheteur n°11. Dans « Qui possède quoi ? », ses 160 tantièmes et ses jetons ont changé de wallet.
5. Variante : `DEMO_VOTE=1` au déploiement fait voter les 10 comptes d'avance, comme dans les slides.

## Démo sur testnet Arbitrum Sepolia (pas de prod)
Le front n'accepte que deux réseaux : 31337 (nœud local) et 421614 (Arbitrum Sepolia). `sync-config.js` refuse tout autre chainId, et le front aussi.

**Préparer les wallets (une fois)**
1. Dans MetaMask, créer un compte « Syndic » et 2 à 4 comptes copropriétaires.
2. Leur envoyer un peu d'ETH Arbitrum Sepolia depuis un faucet (quelques 0,001 ETH par compte suffisent ; chaque vote coûte ~200 000 gas).

**Déployer les contrats**
Suivre la section testnet de `contrats/README.md` : clé du syndic via `npx hardhat vars set TESTNET_PRIVATE_KEY`, puis
```bash
cd contrats
DEMO_WALLETS=0xA…,0xB…,0xC… npm run deploy:arbitrum-sepolia
```
→ écrit `contrats/deployments/arbitrumSepolia.json` (adresses, ABI, explorateur, lots attribués aux DEMO_WALLETS). Sans `DEMO_WALLETS`, le syndic saisit les lots depuis le front. Ne jamais commiter la clé privée.

**Brancher le front**
```bash
cd ../demo-web
node scripts/sync-config.js ../contrats/deployments/arbitrumSepolia.json   # RPC public et Arbiscan renseignés automatiquement
python3 -m http.server 8080 -d front
```
Le front est un simple dossier statique : on peut aussi le publier tel quel sur GitHub Pages ou Vercel pour la soutenance.

**Ce qui se passe à l'écran**
- Sans wallet : lecture seule via le RPC public. La répartition, les résolutions et les résultats sont consultables par n'importe qui (copropriétaire, notaire).
- « Me connecter » : le front bascule MetaMask sur Arbitrum Sepolia, et ajoute le réseau s'il est inconnu. Changer de compte dans MetaMask recharge le rôle (syndic / copropriétaire).
- Chaque transaction du journal a un lien Arbiscan, et le pied de page liste les 3 adresses de contrat avec leur lien.
- Si les tantièmes ne sont pas encore figés, « Ajouter un lot » ne demande que le type et la surface, et une tuile « Figer les tantièmes » apparaît (avec un aperçu de la répartition avant de valider).

## Hypothèses
- Vote = dépôt de tout le solde (pas de vote partiel), comme dans le contrat.
- Art. 22 : si un copropriétaire dépasse la moitié des voix, ses voix sont plafonnées par le contrat. La carte de la résolution affiche alors « X jetons déposés, Y voix retenues ».
- Les tantièmes étant figés après le déploiement, le formulaire « Ajouter un lot » saisit directement les tantièmes (addLotAvecTantiemes). Le total passe alors au-dessus de 1000 (ex. 1045) et les quotes-parts se recalculent. Le calcul automatique depuis la surface n'est fait qu'une fois, au déploiement.
- Si plus de 250 votants, la clôture ne restitue qu'un premier lot : la carte affiche alors « Poursuivre la restitution ».
- Pas d'interface pour `transferOwnership` (changement de syndic) ni `nouvelleAG` dans cette version.
