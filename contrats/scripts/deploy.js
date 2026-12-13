// Déploie les 3 contrats, les relie et, en local, crée la résidence d'exemple « Les Tilleuls ».
// Écrit les adresses et les ABI dans deployments/<réseau>.json pour le front.
// Sur testnet : DEMO_WALLETS=0xA,0xB,... attribue les 10 lots des Tilleuls à ces wallets (en boucle s'il y en a
// moins de 10 : un wallet peut alors détenir plusieurs lots). Sans DEMO_WALLETS, aucun lot n'est créé.
//   npx hardhat node                                         (terminal 1)
//   npx hardhat run scripts/deploy.js --network localhost    (terminal 2)
//   DEMO_VOTE=1 ... : ouvre aussi la résolution « Ravalement » et fait voter les 10 copropriétaires (sans clôturer)
const fs = require("fs");
const path = require("path");
const { ethers, network, artifacts } = require("hardhat");
const { TYPES, LOTS, VOTE_EXEMPLE, BASE, NOM } = require("./residence-tilleuls");

// Chaînes autorisées : local et testnets uniquement. Tout le reste (dont les mainnets) est refusé.
const CHAINES_AUTORISEES = {
  31337: "Hardhat (local)",
  421614: "Arbitrum Sepolia (testnet)",
};

async function main() {
  const chainId = Number((await ethers.provider.getNetwork()).chainId);
  if (!CHAINES_AUTORISEES[chainId]) {
    throw new Error(`Chaîne ${chainId} refusée : ce projet ne se déploie que sur ${Object.values(CHAINES_AUTORISEES).join(" ou ")}.`);
  }
  const signers = await ethers.getSigners();
  if (signers.length === 0) {
    throw new Error("Aucune clé de déploiement : `npx hardhat vars set TESTNET_PRIVATE_KEY` (wallet de test uniquement).");
  }
  const syndic = signers[0];
  if (chainId === 421614 && (await ethers.provider.getBalance(syndic.address)) === 0n) {
    throw new Error(`Le compte ${syndic.address} n'a pas d'ETH de test Arbitrum Sepolia : passez par un faucet.`);
  }
  const IMMAT = process.env.IMMATRICULATION || "AB1-234-567";
  const ADRESSE = process.env.ADRESSE_BIEN || `${NOM}, 8 allée des Tilleuls, 69003 Lyon`;
  const REF_AG = process.env.REFERENCE_AG || "AG ordinaire 2026";
  const TAUX = BigInt(process.env.TAUX_JETON_PAR_TANTIEME || "1");

  const registry = await ethers.deployContract("CoproWhitelist", [syndic.address, IMMAT, ADRESSE]);
  await registry.waitForDeployment();
  const token = await ethers.deployContract("CoproToken", [await registry.getAddress(), "Tantiemes Les Tilleuls", "TIL", TAUX]);
  await token.waitForDeployment();
  const voting = await ethers.deployContract("AGVoting", [await registry.getAddress(), await token.getAddress(), REF_AG]);
  await voting.waitForDeployment();

  await (await registry.setToken(await token.getAddress())).wait();
  await (await token.setVotingContract(await voting.getAddress())).wait();

  const demo = [];
  const local = chainId === 31337;
  const wallets = process.env.DEMO_WALLETS
    ? process.env.DEMO_WALLETS.split(",").map((a) => ethers.getAddress(a.trim()))
    : local ? signers.slice(1, 1 + LOTS.length).map((s) => s.address) : [];
  if (wallets.length > 0) {
    for (let i = 0; i < LOTS.length; i++) {
      const owner = wallets[i % wallets.length];
      await (await registry.addLot(owner, TYPES[LOTS[i].type], LOTS[i].surface, 100)).wait();
      console.log(`Lot ${i} (${LOTS[i].type}, ${LOTS[i].surface} m²) -> ${owner}`);
    }
    await (await registry.figerTantiemes(BASE)).wait();
    for (let i = 0; i < LOTS.length; i++) {
      const a = wallets[i % wallets.length];
      demo.push({ compte: local ? i + 1 : null, address: a, lot: i, type: LOTS[i].type, surfaceM2: LOTS[i].surface,
        tantiemesLot: Number((await registry.getLot(i)).tantiemes),
        tantiemesWallet: Number(await registry.tantiemes(a)), jetonsWallet: Number(await token.balanceOf(a)) });
    }
    if (local && process.env.DEMO_VOTE) {
      await (await voting.createResolution("Ravalement de façade", "Ravalement de la façade sur rue, devis de 84 000 EUR")).wait();
      for (let i = 0; i < LOTS.length; i++) {
        const s = signers[i + 1];
        const bal = await token.balanceOf(s.address);
        await (await token.connect(s).approve(await voting.getAddress(), bal)).wait();
        await (await voting.connect(s).vote(0, VOTE_EXEMPLE[i])).wait();
      }
    }
  }

  const out = {
    network: network.name,
    chainId,
    syndic: syndic.address,
    contracts: {
      CoproWhitelist: await registry.getAddress(),
      CoproToken: await token.getAddress(),
      AGVoting: await voting.getAddress(),
    },
    explorer: chainId === 421614 ? "https://sepolia.arbiscan.io" : null,
    constructorArgs: {
      CoproWhitelist: [syndic.address, IMMAT, ADRESSE],
      CoproToken: [await registry.getAddress(), "Tantiemes Les Tilleuls", "TIL", TAUX.toString()],
      AGVoting: [await registry.getAddress(), await token.getAddress(), REF_AG],
    },
    residence: demo.length ? { nom: NOM, base: BASE, tauxJetonParTantieme: Number(TAUX), lots: demo } : null,
    abi: {
      CoproWhitelist: (await artifacts.readArtifact("CoproWhitelist")).abi,
      CoproToken: (await artifacts.readArtifact("CoproToken")).abi,
      AGVoting: (await artifacts.readArtifact("AGVoting")).abi,
    },
  };
  const dir = path.join(__dirname, "..", "deployments");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${network.name}.json`);
  fs.writeFileSync(file, JSON.stringify(out, null, 2));
  console.log("Contrats déployés :", out.contracts);
  if (demo.length) console.table(demo.map(({ address, type, surfaceM2, tantiemesLot, tantiemesWallet }) => ({ address, type, surfaceM2, tantiemesLot, tantiemesWallet })));
  if (chainId === 421614) {
    for (const [nom, adr] of Object.entries(out.contracts)) console.log(`${nom} : https://sepolia.arbiscan.io/address/${adr}`);
    console.log("Vérifier le code source : npx hardhat run scripts/verify.js --network arbitrumSepolia");
  }
  console.log("Écrit :", file);
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
