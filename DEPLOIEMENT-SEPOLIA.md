# Mettre le projet en ligne sur Arbitrum Sepolia

Réseau de test : tout est gratuit. Comptez une vingtaine de minutes, surtout pour le faucet.

**Règle : utilisez un compte MetaMask neuf, qui ne contient jamais de vrais fonds. Sa clé privée ne se colle ni dans un fichier, ni dans une conversation.**

## 1. Préparer (dans votre navigateur)

1. MetaMask : créer un compte neuf. Ce sera le syndic.
2. Obtenir de l'ETH de test Arbitrum Sepolia sur un faucet (environ 0,01 ETH).
3. Créer une clé d'API gratuite sur etherscan.io (elle sert aussi pour Arbiscan).

## 2. Enregistrer la clé et l'API (PowerShell, dans le dossier `contrats`)

Chaque commande demande la valeur à l'écran et la garde hors du dépôt.

```powershell
npx hardhat vars set TESTNET_PRIVATE_KEY
```

```powershell
npx hardhat vars set ETHERSCAN_API_KEY
```

## 3. Déployer

Pour attribuer les 10 lots d'exemple à vos comptes de test (adresses publiques, séparées par des virgules) :

```powershell
$env:DEMO_WALLETS="0xAdresse1,0xAdresse2,0xAdresse3"
```

```powershell
npm run deploy:arbitrum-sepolia
```

Le script affiche les trois liens `sepolia.arbiscan.io`.

## 4. Publier le code source sur Arbiscan

```powershell
npm run verify:arbitrum-sepolia
```

## 5. Brancher le site

```powershell
node ../demo-web/scripts/sync-config.js deployments/arbitrumSepolia.json
```

```powershell
python -m http.server 8080 --bind 127.0.0.1 -d ../demo-web/front
```

Ouvrir http://localhost:8080 et cliquer sur « Se connecter ». Chaque compte qui vote a besoin d'un peu d'ETH de test.

## 6. Garder la trace

Ajouter au dépôt `deployments/arbitrumSepolia.json` (il ne contient que des adresses publiques) et `demo-web/front/config.js`.

## IPFS

Sur la page « Procès-verbal », le jeton Pinata (compte gratuit sur pinata.cloud) se saisit au moment de l'envoi. IPFS est public et permanent : uniquement des données d'essai.

## En un double-clic

- `DEMO-EN-LIGNE.bat` : au premier lancement, déploie et publie les contrats (étapes 1 et 2 faites avant) ; ensuite, ouvre seulement le site branché sur les mêmes adresses et affiche les liens Arbiscan.
- `DEMO-SECOURS-LOCALE.bat` : démo hors ligne, sans MetaMask ni compte.

Prérequis : Git et Node.js. Python n'est pas nécessaire.
