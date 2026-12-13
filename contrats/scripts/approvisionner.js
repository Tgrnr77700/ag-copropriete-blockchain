// Donne à chaque copropriétaire de la démo un peu d'ETH de TEST pour payer ses votes, depuis le compte syndic.
//   npx.cmd hardhat run scripts/approvisionner.js --network arbitrumSepolia
// Ne complète que les comptes sous le seuil : relancer le script ne gaspille rien.
const fs = require("fs");
const path = require("path");
const { ethers, network } = require("hardhat");

const MONTANT = ethers.parseEther(process.env.ETH_PAR_COMPTE || "0.0003");

async function main() {
  const chainId = Number((await ethers.provider.getNetwork()).chainId);
  if (![31337, 421614].includes(chainId)) throw new Error(`Chaîne ${chainId} refusée : réseaux de test uniquement.`);
  const d = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "deployments", `${network.name}.json`), "utf8"));
  const [syndic] = await ethers.getSigners();
  const comptes = [...new Set((d.residence?.lots || []).map((l) => l.address))];
  const manques = [];
  for (const a of comptes) {
    const solde = await ethers.provider.getBalance(a);
    if (a !== syndic.address && solde < MONTANT) manques.push([a, MONTANT - solde]);
  }
  const total = manques.reduce((s, [, v]) => s + v, 0n);
  const dispo = await ethers.provider.getBalance(syndic.address);
  if (dispo <= total) {
    throw new Error(`Le syndic a ${ethers.formatEther(dispo)} ETH de test, il en faut plus de ${ethers.formatEther(total)}. Passez par un faucet.`);
  }
  for (const [to, value] of manques) {
    await (await syndic.sendTransaction({ to, value })).wait();
    console.log(`${to} : +${ethers.formatEther(value)} ETH de test`);
  }
  console.log(manques.length ? `${manques.length} compte(s) approvisionné(s).` : "Tous les comptes ont déjà assez d'ETH de test.");
}

main().catch((e) => { console.error(e.message); process.exitCode = 1; });
