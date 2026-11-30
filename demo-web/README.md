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
Le sélecteur en haut à droite bascule entre les comptes du nœud local (Syndic, 10 copropriétaires de la résidence Les Tilleuls, 2 comptes libres pour les ventes), sans MetaMask. Le bouton MetaMask reste disponible.

## Ce que montre l'écran
- **Répartition des tantièmes · wallet ↔ propriété** (visible par tous) : pour chaque wallet, ses lots (type T1 à T4, surface), ses tantièmes, sa quote-part (‰ et %), son poids de vote et les jetons qu'il détient. À côté, un agrégat par type de lot : 2 T4 à 160, 2 T3 à 128, 2 T2 à 96, 4 T1 à 58 (base 1000). Le compte connecté est surligné.
- **Mon compte** : mes lots, mes tantièmes, ma part de la copropriété, mes jetons.
- **Résolutions** : résultat en tantièmes (Pour / Contre / Abstention), décompte par têtes, majorité appliquée, restitution des jetons.
- **Panneau syndic** : ajout d'un lot à un wallet (type, surface, tantièmes), vente d'un lot à un autre wallet, création et clôture des résolutions.

## Parcours de démo (≈ 4 min, résidence Les Tilleuls)
1. **Syndic** : montrer la répartition. Un T4 pèse 160 tantièmes (16 %), un T1 58 (5,8 %), car les tantièmes suivent la surface pondérée.
2. Créer « Ravalement de façade » (art. 24). Une seule résolution peut être ouverte à la fois.
3. **Copropriétaire #1 (T4)** vote Pour, **#7 et #8 (T1)** votent Contre : une signature permit puis une transaction chacun, le solde passe à 0 pendant le vote.
4. **Syndic** clôture : Approuvée à 160 contre 116 tantièmes, alors que les têtes donnent 1 contre 2. C'est l'effet du poids des tantièmes. Les jetons sont restitués (3/3).
5. **Syndic** vend le lot 0 (T4) au compte #11 : ses 160 tantièmes et ses jetons changent de wallet dans le tableau.
6. Variante : `DEMO_VOTE=1` au déploiement fait voter les 10 comptes d'avance, comme dans les slides.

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
- « Connecter MetaMask » : le front bascule MetaMask sur Arbitrum Sepolia, et ajoute le réseau s'il est inconnu. Changer de compte dans MetaMask recharge le rôle (syndic / copropriétaire).
- Chaque transaction du journal a un lien Arbiscan, et le pied de page liste les 3 adresses de contrat avec leur lien.
- Si les tantièmes ne sont pas encore figés, le panneau syndic passe en mode « saisie des lots par surface », puis « Figer les tantièmes ».

## Hypothèses
- Vote = dépôt de tout le solde (pas de vote partiel), comme dans le contrat.
- Art. 22 : si un copropriétaire dépasse la moitié des voix, ses voix sont plafonnées par le contrat. La carte de la résolution affiche alors « X jetons déposés, Y voix retenues ».
- Les tantièmes étant figés après le déploiement, le formulaire « Ajouter un lot » saisit directement les tantièmes (addLotAvecTantiemes). Le total passe alors au-dessus de 1000 (ex. 1045) et les quotes-parts se recalculent. Le calcul automatique depuis la surface n'est fait qu'une fois, au déploiement.
- Si plus de 250 votants, la clôture ne restitue qu'un premier lot : la carte affiche alors « Poursuivre la restitution ».
- Pas d'interface pour `transferOwnership` (changement de syndic) ni `nouvelleAG` dans cette version.
