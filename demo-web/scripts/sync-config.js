// Convertit deployments/<réseau>.json (écrit par le deploy.js des contrats) en front/config.js.
//   node scripts/sync-config.js ../contrats/deployments/localhost.json [rpcUrl]
const fs = require("fs"), path = require("path");
const src = process.argv[2]; if (!src) { console.error("usage: node scripts/sync-config.js <deployments.json> [rpcUrl]"); process.exit(1); }
const d = JSON.parse(fs.readFileSync(src, "utf8"));
// Projet testnet uniquement : seuls le nœud local et Arbitrum Sepolia sont acceptés
if (![31337, 421614].includes(d.chainId)) { console.error(`chainId ${d.chainId} refusé : seuls 31337 (local) et 421614 (Arbitrum Sepolia) sont autorisés`); process.exit(1); }
const rpcUrl = process.argv[3] || (d.chainId === 31337 ? "http://127.0.0.1:8545" : d.chainId === 421614 ? "https://sepolia-rollup.arbitrum.io/rpc" : null);
const NETS = { 31337: { chainName: "Hardhat local", explorer: null }, 421614: { chainName: "Arbitrum Sepolia (testnet)", explorer: "https://sepolia.arbiscan.io" } };
const cfg = { network: d.network, chainId: d.chainId, rpcUrl, localAccounts: d.chainId === 31337 && !process.env.SANS_COMPTES_LOCAUX,
  chainName: (NETS[d.chainId] || {}).chainName || d.network, explorer: d.explorer || (NETS[d.chainId] || {}).explorer || null,
  residence: d.residence ? { nom: d.residence.nom, lots: (d.residence.lots || []).map(l => ({ compte: l.compte, address: l.address, type: l.type, surfaceM2: l.surfaceM2 })) } : null,
  addresses: { whitelist: d.contracts.CoproWhitelist, token: d.contracts.CoproToken, voting: d.contracts.AGVoting },
  abis: { whitelist: d.abi.CoproWhitelist, token: d.abi.CoproToken, voting: d.abi.AGVoting } };
const out = path.join(__dirname, "..", "front", "config.js");
fs.writeFileSync(out, "window.AG_CONFIG = " + JSON.stringify(cfg) + ";\n");
console.log("Écrit", out, "→", cfg.network, cfg.addresses);
