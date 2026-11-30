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
Le sélecteur « Vous êtes » en haut à droite bascule entre les comptes du nœud local (le syndic, 10 copropriétaires de la résidence Les Tilleuls, 2 acheteurs possibles), sans MetaMask, et se souvient du dernier choix. Le bouton MetaMask reste disponible.

## Ce que montre l'écran
Un seul écran, une seule question, une seule action. Aucune icône : du texte, des filets, des couleurs.

| Rôle | L'écran | Gestes mesurés (nœud local) |
|---|---|---|
| **Copropriétaire** | La question en grand, trois cases (Pour, Contre, Je m'abstiens), puis « Je confirme ». Ensuite, le tampon « A voté ». Le permit et le dépôt des jetons sont invisibles. | Voter : **2 clics**, ~1,4 s. Avec MetaMask : + 1 signature et 1 confirmation |
| **Syndic** | Soit le vote en cours (« 5 sur 10 ont voté », résultat si l'on clôt maintenant, « Clore le vote »), soit « Quelle question poser à la résidence ? ». Le reste est en lien de pied de page : Ajouter un lot, Enregistrer une vente, Figer les tantièmes (tant qu'ils ne le sont pas). | Poser une question : 1 clic + 1 saisie · Clore : 2 clics · Ajouter un lot : 3 clics + 2 saisies · Vente : 3 clics + 1 saisie · Figer : 2 clics |
| **Visiteur / notaire** | La question en cours et son résultat, en lecture seule. | — |

Six directions visuelles, même parcours, au choix par l'URL (le choix est mémorisé) :
- `?style=rosso` (défaut) : fond blanc, rouge Ferrari (#D40000) en deuxième couleur, Archivo large et grasse en italique, ligne choisie en aplat rouge, bandeau « A voté » rouge.
- `?style=sauge`, `?style=ardoise`, `?style=lin` : trois variantes calmes sur fond blanc (vert sauge et DM Sans, bleu ardoise et IBM Plex Sans, ocre lin et Newsreader). Simple filet de couleur en haut, choix en cartes douces à bouton rond, tampon « A voté » arrondi. Captures : `capture-style-sauge.png`, `capture-style-ardoise.png`, `capture-style-lin.png`, `capture-mobile-<style>.png` (une image mobile par style : question, choix, « A voté »).
- `?style=bulletin` : papier, encre, Fraunces, cases à cocher comme un bulletin de vote, tampon rouge « A voté ».
- `?style=aplats` : fond sombre, grands aplats de couleur, Space Grotesk.

Les polices viennent de Google Fonts ; hors ligne, la page retombe sur Helvetica/Arial, Georgia et la police système.

La traçabilité reste accessible par le lien **Registre** en pied de page : wallet ↔ lots ↔ tantièmes ↔ part ↔ voix ↔ jetons, l'agrégat par type de logement, le journal des transactions (liens explorateur) et les adresses des contrats. **Décisions** liste toutes les résolutions et leurs résultats.

Captures (style rosso) : `capture-vote.png`, `capture-a-vote.png`, `capture-syndic.png`, `capture-syndic-question.png`, `capture-mobile.png` ; autres styles : `capture-mobile-bulletin.png`, `capture-mobile-aplats.png`, `capture-deux-directions.png`, `capture-repartition.png` (registre).

## Parcours de démo (≈ 4 min, résidence Les Tilleuls)
1. **Le syndic** (sélecteur « Vous êtes ») : tape « Ravalement de façade », majorité simple, « Poser la question ».
2. **Copropriétaire n°1 (T4)** : coche Pour, « Je confirme ». **n°7 et n°8 (T1)** : Contre. Deux clics chacun.
3. **Le syndic** : l'écran annonce déjà le résultat probable. « Clore le vote », puis « Oui, clore définitivement » : adopté à 160 contre 116 tantièmes, alors que les têtes donnent 1 contre 2. Les jetons sont rendus.
4. **Le syndic** : « Enregistrer une vente », lot 0 (T4) vers l'acheteur n°11. Dans « Registre », ses 160 tantièmes et ses jetons ont changé de wallet.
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
- « Se connecter » : le front bascule MetaMask sur Arbitrum Sepolia, et ajoute le réseau s'il est inconnu. Changer de compte dans MetaMask recharge le rôle (syndic / copropriétaire).
- Chaque transaction du journal a un lien Arbiscan, et le pied de page liste les 3 adresses de contrat avec leur lien.
- Si les tantièmes ne sont pas encore figés, l'accueil du syndic propose « Ajouter un lot » (type et surface seulement) puis « Figer les tantièmes », avec un aperçu de la répartition avant de valider.

## Hypothèses
- Vote = dépôt de tout le solde (pas de vote partiel), comme dans le contrat.
- Art. 22 : si un copropriétaire dépasse la moitié des voix, ses voix sont plafonnées par le contrat. La carte de la résolution affiche alors « X jetons déposés, Y voix retenues ».
- Les tantièmes étant figés après le déploiement, le formulaire « Ajouter un lot » saisit directement les tantièmes (addLotAvecTantiemes). Le total passe alors au-dessus de 1000 (ex. 1045) et les quotes-parts se recalculent. Le calcul automatique depuis la surface n'est fait qu'une fois, au déploiement.
- Si plus de 250 votants, la clôture ne restitue qu'un premier lot : la carte affiche alors « Poursuivre la restitution ».
- Pas d'interface pour `transferOwnership` (changement de syndic) ni `nouvelleAG` dans cette version.
