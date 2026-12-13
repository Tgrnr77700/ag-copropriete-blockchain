# AG de copropriété sur la blockchain (ERC-20 + whitelist)

Mini projet Blockchain (TP 2), promotion **A3MSI**. Équipe : **Paul Morlé** et **Théo Garnier**.

Un smart contract pour tenir le vote d'une Assemblée Générale de copropriété de façon transparente, auditable et infalsifiable.
Chaque copropriétaire reçoit un jeton ERC-20 par tantième : le poids de son vote est exactement sa quote-part. Pour voter, il dépose ses jetons sur le contrat de vote ; ils lui sont restitués intégralement à la clôture de la résolution, et le résultat du procès-verbal reste consultable on-chain par tout copropriétaire ou notaire.

> **Testnet uniquement.** Le projet ne cible aucun réseau de production : seuls le réseau Hardhat local (chainId 31337) et **Arbitrum Sepolia** (chainId 421614) sont configurés, et le script de déploiement refuse toute autre chaîne.

## Contenu du dépôt

| Dossier | Contenu |
|---|---|
| [`contrats/`](contrats/) | Projet Hardhat : 3 contrats Solidity (`CoproWhitelist`, `CoproToken`, `AGVoting`), 40 tests, scripts de déploiement et de vérification. Voir [`contrats/README.md`](contrats/README.md). |
| [`demo-web/`](demo-web/) | Front de démonstration statique (HTML + ethers v6, sans build) : répartition wallet ↔ lots ↔ tantièmes, vote, clôture, restitution. Voir [`demo-web/README.md`](demo-web/README.md). |
| [`docs/`](docs/) | Présentation de soutenance (`AG_copropriete_presentation.pptx`) et sujet du TP (PDF). |

## Procès-verbal

La page « Procès-verbal » édite le PV d'une AG en PDF, enregistre son empreinte SHA-256 sur la blockchain (`publierPV`), l'envoie si on le souhaite sur IPFS, et permet à chacun de vérifier un fichier reçu.

Mise en ligne : [DEPLOIEMENT-SEPOLIA.md](DEPLOIEMENT-SEPOLIA.md).

## Architecture

| Contrat | Rôle |
|---|---|
| `CoproWhitelist` | Registre central : syndic, rôles, whitelist des copropriétaires, **lots et calcul des tantièmes**, vues de répartition. |
| `CoproToken` | Jeton de vote ERC-20 (+ Permit), `decimals() = 0`, 1 jeton = 1 tantième. Transferts libres interdits : seuls la frappe, le dépôt de vote et la restitution sont permis. |
| `AGVoting` | Résolutions, vote par dépôt des jetons (Pour / Contre / Abstention), clôture, résultat du PV, restitution des jetons. Règles de majorité des articles 24, 25 et 26, plafonnement de l'article 22. |

Traçabilité du poids de vote :

```
lot (type, surface, coefficient de situation)
  └─ tantièmes du lot (au prorata des surfaces pondérées)
       └─ tantièmes du wallet = somme de ses lots
            └─ jetons = poids de vote = tantièmes × taux
```

## Exemple : résidence « Les Tilleuls »

C'est la copropriété utilisée dans les tests, la démo web et la présentation : 10 lots, 500 m², 1 000 tantièmes, 1 jeton par tantième.

| Type | Lots | Surface | Tantièmes par lot | Total |
|---|---|---|---|---|
| T4 | 2 | 80 m² | 160 | 320 |
| T3 | 2 | 64 m² | 128 | 256 |
| T2 | 2 | 48 m² | 96 | 192 |
| T1 | 4 | 29 m² | 58 | 232 |
| **Total** | **10** | **500 m²** | | **1 000** |

Un propriétaire de T4 pèse environ 2,8 fois un propriétaire de T1. Vote d'exemple (ravalement, article 24) : Pour 576, Contre 232, Abstention 192, résolution **approuvée**.

## Démarrage rapide

Prérequis : Node.js 18 ou plus.

```bash
# 1. Contrats et tests
cd contrats
npm install
npm test                      # 40 tests

# 2. Démo locale
npx hardhat node              # terminal 1
npm run deploy:local          # terminal 2 : déploie et remplit la résidence Les Tilleuls
cd ../demo-web
node scripts/sync-config.js ../contrats/deployments/localhost.json
python3 -m http.server 8080 -d front   # puis http://localhost:8080
```

Déploiement sur Arbitrum Sepolia : voir la section testnet de [`contrats/README.md`](contrats/README.md). Les clés se configurent avec `npx hardhat vars set TESTNET_PRIVATE_KEY` et `npx hardhat vars set ETHERSCAN_API_KEY` : elles restent hors du dépôt. **Ne jamais commiter de clé privée.**

## Stack

Solidity 0.8.28, Hardhat 2, OpenZeppelin Contracts 5, ethers v6, réseau Arbitrum Sepolia.
