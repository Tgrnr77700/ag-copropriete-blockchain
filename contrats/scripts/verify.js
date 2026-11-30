// Publie et vérifie le code source des 3 contrats sur Arbiscan, d'après deployments/<réseau>.json.
//   npx hardhat run scripts/verify.js --network arbitrumSepolia
// Nécessite ETHERSCAN_API_KEY (npx hardhat vars set ETHERSCAN_API_KEY), clé gratuite sur etherscan.io.
const fs = require("fs");
const path = require("path");
const hre = require("hardhat");

async function main() {
  const file = path.join(__dirname, "..", "deployments", `${hre.network.name}.json`);
  if (!fs.existsSync(file)) throw new Error(`Introuvable : ${file}. Déployez d'abord avec scripts/deploy.js.`);
  const d = JSON.parse(fs.readFileSync(file, "utf8"));
  for (const nom of ["CoproWhitelist", "CoproToken", "AGVoting"]) {
    const address = d.contracts[nom];
    console.log(`Vérification de ${nom} (${address})...`);
    try {
      await hre.run("verify:verify", {
        address,
        constructorArguments: d.constructorArgs[nom],
        contract: `contracts/${nom}.sol:${nom}`,
      });
    } catch (e) {
      if (/already verified/i.test(e.message)) console.log("  déjà vérifié");
      else throw e;
    }
  }
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
