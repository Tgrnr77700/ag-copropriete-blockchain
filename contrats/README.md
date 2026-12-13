# AG de copropriété : smart contracts (ERC-20 + whitelist)

Hardhat 2, Solidity 0.8.28, OpenZeppelin 5.6. 40 tests passent (`npm test`).

## Architecture

| Fichier | Rôle | OpenZeppelin |
|---|---|---|
| `contracts/CoproWhitelist.sol` | Contrat principal : syndic (propriétaire), rôles, **lots et calcul des tantièmes**, whitelist wallet ↔ tantièmes, métriques, infos de la copropriété | Ownable, AccessControl |
| `contracts/CoproToken.sol` | Jeton de vote, `tantièmes × taux` jetons par wallet (`decimals() = 0`), mouvements restreints | ERC20, ERC20Permit |
| `contracts/AGVoting.sol` | Résolutions, vote par dépôt des jetons, clôture, résultat du PV, restitution | ReentrancyGuard, SafeERC20 |

Les rôles et la whitelist n'existent qu'à un seul endroit (`CoproWhitelist`) ; le jeton et le moteur de vote les lisent.
`transferOwnership` (passage de relais entre syndics) déplace aussi `SYNDIC_ROLE` et `DEFAULT_ADMIN_ROLE`.

## Rapport lot ↔ tantièmes ↔ wallet ↔ jetons

C'est le cœur de la traçabilité : chaque étape est stockée on-chain et consultable.

```
lot (type, surface m², coefficient de situation)
  └─ surface pondérée = surface × coefType[type] % × coefSituation %      (barème : getBareme())
       └─ tantièmes du lot = base × surface pondérée / Σ surfaces pondérées (figerTantiemes(base), plus fort reste)
            └─ tantièmes du wallet = Σ tantièmes de ses lots              (tantiemes(wallet))
                 └─ jetons = poids de vote = tantièmes × taux              (tauxJetonParTantieme, fixé au déploiement)
```

- **Un T4 pèse plus qu'un T1** parce qu'il est plus grand : c'est la surface (pondérée) qui fait les tantièmes, comme dans un état descriptif de division (loi du 10 juillet 1965, art. 5 : consistance, superficie, situation).
- **Barème par type** (modifiable par le syndic jusqu'au calcul) : logements T1 à T5 100 %, commerce 120 %, parking 50 %, cave 30 %, autre 100 %.
- **Coefficient de situation** par lot : 100 = neutre, par exemple 110 pour un étage élevé, 90 pour un rez-de-chaussée sur cour.
- **Taux jeton/tantième** : paramètre du constructeur de `CoproToken` (1 par défaut, comme le demande le sujet). Il ne change pas les rapports de force, seulement l'unité ; il est immuable pour que le poids d'un vote ne bouge pas en cours de route.
- Un wallet peut détenir plusieurs lots (par exemple un T3 et une cave) : ses tantièmes s'additionnent.
- Vente d'un lot : `transferLot(lotId, acheteur)`. Les tantièmes et les jetons passent du vendeur à l'acheteur automatiquement. Tant qu'une résolution est ouverte (ou pas entièrement restituée), aucun lot ne peut être ajouté, vendu ni retiré (`VoteOuvert`) : le total des tantièmes et le nombre de copropriétaires sont ceux de l'ouverture du vote.

**Vues pour le tableau de bord** : `getLot(id)`, `getLotsDe(wallet)`, `getCoproprietaire(wallet)` (lots détaillés, tantièmes, millièmes, poids de vote), `getRepartition()` (tous les wallets avec tantièmes, millièmes, poids), `simulerTantiemes(base)` (aperçu avant de figer), `getBareme()`.

### Exemple : résidence « Les Tilleuls » (celle des slides)

10 lots, 500 m², 1 000 tantièmes, 1 jeton par tantième (`scripts/residence-tilleuls.js`, déployé par `scripts/deploy.js`).

| Type | Lots | Surface | Tantièmes par lot | Total |
|---|---|---|---|---|
| T4 | 2 | 80 m² | 160 | 320 |
| T3 | 2 | 64 m² | 128 | 256 |
| T2 | 2 | 48 m² | 96 | 192 |
| T1 | 4 | 29 m² | 58 | 232 |
| **Total** | **10** | **500 m²** | | **1 000** |

Un propriétaire de T4 pèse environ 2,8 fois un propriétaire de T1. Vote d'exemple (ravalement, article 24) : Pour 2 T4 + 2 T3 = 576, Contre 4 T1 = 232, Abstention 2 T2 = 192 : **approuvée**. Ce scénario est rejoué dans les tests.

### Autres approches envisagées

| Approche | Pour | Contre |
|---|---|---|
| **Surface pondérée + normalisation (retenue)** | Conforme à la loi, juste, explicable, entièrement on-chain | Un calcul initial un peu coûteux en gas (≈ 1,9 M pour 10 lots, une seule fois) |
| Tantièmes importés de l'acte notarié (`addLotAvecTantiemes`) | Valeurs juridiquement opposables, pas de calcul | Pas de traçabilité du calcul ; aussi disponible dans le contrat |
| Grille fixe par type (T1 = 40, T4 = 100…) | Très simple | Ignore la surface réelle et l'étage, deux T3 différents pèsent pareil |
| Une voix par copropriétaire | Simple, égalitaire | Illégal pour une AG (sauf la condition « en nombre » de l'article 26, que l'on applique) |
| Vote quadratique (poids = √tantièmes) | Limite le poids des gros propriétaires | Non conforme à la loi ; l'article 22 (plafonnement) répond déjà à ce besoin |

### Cycle de vie

1. Déploiement : `CoproWhitelist(syndic, immatriculation, adresseBien)`, `CoproToken(registry, nom, symbole, taux)`, `AGVoting(registry, token, referenceAG)`, puis `registry.setToken(token)` et `token.setVotingContract(voting)`.
2. Syndic : `addLot(wallet, type, surface, coefSituation)` pour chaque lot, puis `figerTantiemes(1000)`. Les wallets sont whitelistés et reçoivent leurs jetons automatiquement. Raccourcis : `addLotAvecTantiemes(...)` ou `addCoproprietaire(wallet, tantiemes)`.
3. Syndic : `createResolution(titre, description)` (article 24) ou `createResolutionWithMajority(titre, description, 0|1|2)`.
4. Copropriétaire : `token.approve(voting, solde)` puis `vote(id, 0 Pour | 1 Contre | 2 Abstention)`, ou `voteWithPermit(...)` en une seule transaction.
5. Syndic : `closeResolution(id)` fige le résultat puis restitue les jetons. Si plus de 250 votants, `restituer(id, max)` (appelable par tous) termine la restitution.

Statuts : `0 EnCours`, `1 Approuvée`, `2 Rejetée`, `3 Clôturée` (clôturée sans décision, voir hypothèses).

### Sécurité

- **Réentrance** : `closeResolution`, `restituer` et `vote` sont `nonReentrant` ; le statut et le curseur de restitution sont écrits avant tout transfert (checks-effects-interactions). Un test utilise un jeton malveillant qui tente de rappeler `restituer()` pendant la restitution : l'appel est rejeté.
- **Transferts** : toute la logique passe par `_update` du jeton. Seuls sont permis le mint par le syndic (dans la limite des tantièmes), le dépôt vers le contrat de vote, la restitution depuis celui-ci et le burn lors du retrait d'un copropriétaire. Un transfert vers une adresse non whitelistée échoue avec `NonWhitelisted`.
- Un copropriétaire ne peut pas être retiré pendant que ses jetons sont déposés (sinon la restitution serait bloquée).

### Gas

- Un dépôt = un slot (`uint8 choix | uint248 poids`) ; compteurs Pour/Contre/Abstention et état tassés sur 2 slots.
- Restitution par **curseur** : aucune écriture par votant, une seule écriture du curseur par lot. Les dépôts sont conservés pour l'audit du PV.
- Restitution par lots de 250 maximum par transaction, pour ne jamais dépasser la limite de gas d'un bloc.
- `voteWithPermit` évite la transaction `approve` séparée.
- Mesures (tests) : vote ≈ 114 000 à 168 000 gas ; clôture + restitution de 10 votants ≈ 360 000 gas ; saisie d'un lot ≈ 104 000 gas ; calcul des tantièmes de 10 lots (avec émission des jetons) ≈ 1,9 M gas ; déploiement total ≈ 6,6 M gas. `REPORT_GAS=1 npm test` affiche le détail.

## Hypothèses (à valider)

1. **Une seule résolution ouverte à la fois.** Comme les jetons sont bloqués pendant un vote, un copropriétaire ne pourrait pas voter sur deux résolutions simultanées. La suivante ne peut être créée qu'une fois la précédente clôturée et restituée.
2. **On vote avec tous ses tantièmes**, en un seul choix. Pas de vote fractionné.
3. **Pas de transfert entre copropriétaires** : le sujet n'interdit que les transferts vers les non-whitelistés, mais « association stricte adresse ↔ tantièmes » nous fait tout bloquer. Une vente de lot passe par `transferLot(lotId, acheteur)`, qui déplace tantièmes et jetons.
4. **Majorités** : article 24 = Pour > Contre (abstentions ignorées) ; article 25 = Pour > 50 % du total ; article 26 = majorité des copropriétaires en nombre ET Pour ≥ 2/3 du total. **Article 22** : un copropriétaire qui détient plus de la moitié des voix est plafonné à la somme des voix des autres. Le total des voix et le nombre de copropriétaires sont photographiés à la création de la résolution.
5. **Statut « Clôturée »** = clôturée sans décision (aucun vote Pour ni Contre). Les autres résolutions closes sont « Approuvée » ou « Rejetée ».
6. **Pas d'échéance automatique** : c'est le syndic qui clôture. Pas de quorum.
7. Le contrat de vote est branché une seule fois sur le jeton. Une nouvelle AG = `nouvelleAG(reference)`, sans redéploiement ; chaque résolution garde la référence de son AG.
8. **Tantièmes figés une fois** (`figerTantiemes`), comme un état descriptif de division. Ensuite les lots ne changent plus que de propriétaire (vente) ; un nouveau lot ne peut être ajouté qu'avec des tantièmes saisis (`addLotAvecTantiemes`), et le total dépasse alors la base.

## Testnet uniquement, jamais de mainnet

Le projet est fait pour être testé, pas pour la production :
- seuls deux réseaux sont configurés : `hardhat` (local, par défaut) et `arbitrumSepolia` (testnet, chainId 421614) ;
- `scripts/deploy.js` refuse de s'exécuter sur toute autre chaîne, même si quelqu'un ajoute un réseau mainnet à la config ;
- la clé privée n'est jamais dans le dépôt (`hardhat vars`, stockées dans le profil utilisateur) ;
- utilisez un **wallet dédié aux tests**, jamais celui qui contient de vrais fonds.

### Déployer sur Arbitrum Sepolia, pas à pas

1. **Créer un wallet de test** dans MetaMask (ce sera le syndic) et y ajouter le réseau Arbitrum Sepolia : RPC `https://sepolia-rollup.arbitrum.io/rpc`, chainId `421614`, symbole ETH, explorateur `https://sepolia.arbiscan.io`.
2. **Obtenir de l'ETH de test** : un faucet Arbitrum Sepolia (par exemple celui de Chainlink, d'Alchemy ou de QuickNode), ou des Sepolia ETH passés par le bridge officiel `bridge.arbitrum.io`. Prévoir environ 0,01 ETH de test : le déploiement complet avec la résidence consomme environ 12 M de gas, quelques dixièmes de centime au prix du testnet.
3. **Enregistrer les secrets** (une seule fois, hors du dépôt) :
   ```bash
   npx hardhat vars set TESTNET_PRIVATE_KEY   # clé privée du wallet syndic de test
   npx hardhat vars set ETHERSCAN_API_KEY     # clé gratuite sur etherscan.io (API v2, valable pour Arbiscan)
   ```
   Les variables d'environnement du même nom marchent aussi. `ARB_SEPOLIA_RPC` permet d'utiliser un autre RPC (Alchemy, Infura).
4. **Déployer**, avec la résidence Les Tilleuls répartie sur vos wallets de test (les adresses MetaMask des membres de l'équipe ; s'il y en a moins de 10, les lots sont distribués en boucle et un wallet cumule plusieurs lots) :
   ```bash
   DEMO_WALLETS=0xAdresse1,0xAdresse2,0xAdresse3 npm run deploy:arbitrum-sepolia
   ```
   Sous Windows PowerShell : `$env:DEMO_WALLETS="0xAdresse1,0xAdresse2"; npm run deploy:arbitrum-sepolia`.
   Sans `DEMO_WALLETS`, seuls les contrats sont déployés ; le syndic ajoute ensuite les lots depuis le front. Le script affiche les liens Arbiscan et écrit `deployments/arbitrumSepolia.json` (adresses, ABI, arguments des constructeurs) pour le front.
5. **Vérifier le code source** sur Arbiscan (les contrats deviennent lisibles et appelables depuis l'explorateur, utile pour la démo et pour montrer la transparence) :
   ```bash
   npm run verify:arbitrum-sepolia
   ```
6. **Voter** : chaque copropriétaire de test ajoute un peu d'ETH de test à son wallet (pour le gas) puis vote depuis le front.

## Commandes

```bash
npm install
npm test                       # 40 tests
REPORT_GAS=1 npm test          # avec rapport de gas
npx hardhat node               # terminal 1
npm run deploy:local           # terminal 2 : résidence Les Tilleuls, écrit deployments/localhost.json (adresses + ABI)
DEMO_VOTE=1 npm run deploy:local  # idem + résolution « Ravalement » votée par les 10 lots (non clôturée)
```

Si le téléchargement du compilateur est bloqué (réseau filtré), préfixer avec `SOLCJS=1` pour utiliser le compilateur npm `solc`.

`deployments/hardhat.json` donne un exemple de sortie (adresses + ABI) pour le front.
