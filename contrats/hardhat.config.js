require("@nomicfoundation/hardhat-toolbox");
const { vars } = require("hardhat/config");

// Secrets : `npx hardhat vars set TESTNET_PRIVATE_KEY` (stockés hors du dépôt), ou variables d'environnement.
const secret = (name) => process.env[name] || (vars.has(name) ? vars.get(name) : "");
const TESTNET_PRIVATE_KEY = secret("TESTNET_PRIVATE_KEY");
const ETHERSCAN_API_KEY = secret("ETHERSCAN_API_KEY");

// Optionnel : compiler avec solcjs (paquet npm "solc") au lieu de télécharger le compilateur natif.
// Utile si binaries.soliditylang.org est inaccessible : `SOLCJS=1 npx hardhat test`.
if (process.env.SOLCJS) {
  const { subtask } = require("hardhat/config");
  const { TASK_COMPILE_SOLIDITY_GET_SOLC_BUILD } = require("hardhat/builtin-tasks/task-names");
  subtask(TASK_COMPILE_SOLIDITY_GET_SOLC_BUILD, async (args, hre, runSuper) => {
    const solc = require("solc");
    if (args.solcVersion === solc.version().split("+")[0]) {
      return {
        compilerPath: require.resolve("solc/soljson.js"),
        isSolcJs: true,
        version: args.solcVersion,
        longVersion: solc.version(),
      };
    }
    return runSuper();
  });
}

/** @type import('hardhat/config').HardhatUserConfig */
module.exports = {
  solidity: {
    version: "0.8.28",
    settings: { optimizer: { enabled: true, runs: 200 }, evmVersion: "cancun" },
  },
  // Réseau par défaut : "hardhat" (local, en mémoire). AUCUN réseau mainnet n'est configuré, volontairement :
  // le projet ne doit tourner que sur un testnet. scripts/deploy.js refuse en plus toute autre chaîne.
  defaultNetwork: "hardhat",
  networks: {
    // Testnet de démo : Arbitrum Sepolia (chainId 421614). Explorateur : https://sepolia.arbiscan.io
    arbitrumSepolia: {
      url: process.env.ARB_SEPOLIA_RPC || "https://sepolia-rollup.arbitrum.io/rpc",
      chainId: 421614,
      // Clé ignorée si elle n'a pas le format 0x + 64 hex (ex. une adresse collée par erreur), pour ne pas bloquer le réseau local.
      accounts: /^(0x)?[0-9a-fA-F]{64}$/.test(TESTNET_PRIVATE_KEY) ? [TESTNET_PRIVATE_KEY] : [],
    },
  },
  // Vérification du code source sur Arbiscan (API Etherscan v2 : une seule clé pour toutes les chaînes).
  etherscan: { apiKey: ETHERSCAN_API_KEY },
  sourcify: { enabled: false },
  gasReporter: { enabled: !!process.env.REPORT_GAS, currency: "EUR" },
};
