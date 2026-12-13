// Lance la démo. En ligne (Arbitrum Sepolia) par défaut, ou hors ligne avec --local.
//   Double-clic sur DEMO-EN-LIGNE.bat ou DEMO-SECOURS-LOCALE.bat
// En ligne : les contrats ne sont déployés que s'ils ne l'ont jamais été (deployments/arbitrumSepolia.json).
const fs = require("fs");
const http = require("http");
const net = require("net");
const path = require("path");
const readline = require("readline/promises");
const { spawn, spawnSync, execSync } = require("child_process");

const local = process.argv.includes("--local");
const sansNavigateur = process.argv.includes("--sans-navigateur");
const contrats = path.join(__dirname, "contrats");
const front = path.join(__dirname, "demo-web", "front");
const hardhat = path.join(contrats, "node_modules", "hardhat", "internal", "cli", "cli.js");
const deploiement = (reseau) => path.join(contrats, "deployments", `${reseau}.json`);

function lancer(args, env = {}) {
  const r = spawnSync(process.execPath, args, { cwd: contrats, stdio: "inherit", env: { ...process.env, ...env } });
  return r.status === 0;
}
function hh(args, env) { return lancer([hardhat, ...args], env); }
function brancherLeSite(reseau) {
  if (!lancer([path.join(__dirname, "demo-web", "scripts", "sync-config.js"), deploiement(reseau)])) {
    throw new Error("Le site n'a pas pu être configuré.");
  }
}
const portLibre = (port) => new Promise((ok) => {
  const s = net.createServer().once("error", () => ok(false)).once("listening", () => s.close(() => ok(true)));
  s.listen(port, "127.0.0.1");
});

async function demarrerNoeud() {
  if (!(await portLibre(8545))) throw new Error("Le port 8545 est occupé : une démo locale tourne déjà. Fermez sa fenêtre.");
  const noeud = spawn(process.execPath, [hardhat, "node"], { cwd: contrats, stdio: "ignore" });
  process.on("exit", () => noeud.kill());
  for (let i = 0; i < 60; i++) {
    await new Promise((r) => setTimeout(r, 500));
    if (!(await portLibre(8545))) return;
  }
  throw new Error("La blockchain locale n'a pas démarré.");
}

async function deployerSurSepolia() {
  console.log("\nPremier déploiement sur Arbitrum Sepolia (une seule fois).");
  console.log("Adresses PUBLIQUES des comptes qui voteront (0x..., séparées par des virgules).");
  const question = readline.createInterface({ input: process.stdin, output: process.stdout });
  const saisie = (await question.question("> ")).replace(/\s/g, "");
  question.close();
  const adresses = saisie.split(",").filter(Boolean);
  if (adresses.length === 0 || !adresses.every((a) => /^0x[0-9a-fA-F]{40}$/.test(a))) {
    throw new Error("Attendu : une ou plusieurs adresses de 42 caractères commençant par 0x. Jamais une clé privée.");
  }
  if (!hh(["run", "scripts/deploy.js", "--network", "arbitrumSepolia"], { DEMO_WALLETS: adresses.join(",") })) {
    throw new Error("Déploiement refusé (message ci-dessus). Si la clé manque, dans le dossier contrats :\n  npx.cmd hardhat vars set TESTNET_PRIVATE_KEY");
  }
  if (!hh(["run", "scripts/approvisionner.js", "--network", "arbitrumSepolia"])) {
    console.log("\nETH de test non réparti. Après un passage au faucet, dans le dossier contrats :");
    console.log("  npx.cmd hardhat run scripts/approvisionner.js --network arbitrumSepolia");
  }
  if (!hh(["run", "scripts/verify.js", "--network", "arbitrumSepolia"])) {
    console.log("\nContrats déployés, mais code source non publié sur Arbiscan. Pour recommencer, dans le dossier contrats :");
    console.log("  npx.cmd hardhat vars set ETHERSCAN_API_KEY\n  npm.cmd run verify:arbitrum-sepolia");
  }
}

function servir() {
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png" };
  return new Promise((ok, ko) => {
    http.createServer((req, res) => {
      const demande = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
      const fichier = path.join(front, demande === "/" ? "index.html" : demande);
      if (!fichier.startsWith(front + path.sep)) return res.writeHead(403).end();
      fs.readFile(fichier, (erreur, contenu) => {
        if (erreur) return res.writeHead(404).end();
        const type = TYPES[path.extname(fichier)] || "application/octet-stream";
        res.writeHead(200, { "Content-Type": `${type}; charset=utf-8`, "Cache-Control": "no-store" }).end(contenu);
      });
    })
      .once("error", () => ko(new Error("Le port 8080 est occupé : une démo tourne déjà. Fermez sa fenêtre.")))
      .listen(8080, "127.0.0.1", ok);
  });
}

async function main() {
  if (!fs.existsSync(hardhat)) {
    console.log("Première utilisation : installation des bibliothèques (internet nécessaire)...");
    execSync("npm ci --no-audit --no-fund", { cwd: contrats, stdio: "inherit" });
  }
  if (local) {
    console.log("Démarrage de la blockchain locale...");
    await demarrerNoeud();
    if (!hh(["run", "scripts/deploy.js", "--network", "localhost"])) throw new Error("Déploiement local impossible.");
    brancherLeSite("localhost");
  } else {
    if (!fs.existsSync(deploiement("arbitrumSepolia"))) await deployerSurSepolia();
    brancherLeSite("arbitrumSepolia");
    const d = JSON.parse(fs.readFileSync(deploiement("arbitrumSepolia"), "utf8"));
    console.log("\nPreuves à montrer au jury :");
    for (const [nom, adresse] of Object.entries(d.contracts)) console.log(`  ${nom} : https://sepolia.arbiscan.io/address/${adresse}`);
  }
  await servir();
  console.log("\nSite ouvert sur http://localhost:8080 — laissez cette fenêtre ouverte, fermez-la pour arrêter.");
  if (!sansNavigateur && process.platform === "win32") spawn("cmd", ["/c", "start", "", "http://localhost:8080"], { stdio: "ignore" });
}

main().catch((e) => { console.error(`\n${e.message}`); process.exit(1); });
