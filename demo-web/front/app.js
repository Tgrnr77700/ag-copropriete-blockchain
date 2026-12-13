/* AG de copropriété : front minimal (ethers v6, sans framework, sans build).
 * Adresses + ABI : config.js, généré par scripts/sync-config.js.
 * Règle de conception : un seul écran, une seule question, une seule action à la fois.
 *   Copropriétaire : la question ouverte, trois cases (Pour, Contre, Je m'abstiens), puis « Je confirme ».
 *   Syndic : le vote en cours et « Clore le vote », ou « Quelle question poser ? ». Le reste est en lien de pied de page.
 * La traçabilité wallet ↔ lots ↔ tantièmes reste accessible : lien « Registre » en bas de page. */
const { ethers } = window;
const CFG = window.AG_CONFIG;
const RESEAUX_AUTORISES = [31337, 421614]; // nœud local et Arbitrum Sepolia : testnet uniquement
const STATUTS = ["EnCours", "Approuvee", "Rejetee", "Cloturee"];
const STATUT = { EnCours: "en cours", Approuvee: "adoptée", Rejetee: "rejetée", Cloturee: "sans décision" };
const CHOIX = ["Pour", "Contre", "Je m'abstiens"];
const CHOIX_COURT = ["Pour", "Contre", "Abstention"];
const CHOIX_HINT = ["j'approuve", "je refuse", "sans avis"];
const MAJ = [
  { nom: "simple", txt: "Adoptée s'il y a plus de Pour que de Contre." },
  { nom: "absolue", txt: "Adoptée si les Pour dépassent la moitié des voix de la résidence." },
  { nom: "double", txt: "Adoptée avec les deux tiers des voix et plus de la moitié des copropriétaires." },
];
const TYPES_LOT = ["T1", "T2", "T3", "T4", "T5", "Commerce", "Parking", "Cave", "Autre"];

const $ = id => document.getElementById(id);
const short = a => a.slice(0, 6) + "…" + a.slice(-4);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt = n => Number(n).toLocaleString("fr-FR");
const pct = (a, b) => (Number(a) * 100 / Math.max(1, Number(b))).toLocaleString("fr-FR", { maximumFractionDigits: 1 });
const lotTxt = l => Number(l.surfaceM2) ? `${TYPES_LOT[Number(l.typeLot)]} de ${l.surfaceM2} m²` : TYPES_LOT[Number(l.typeLot)];

const st = { readProvider: null, signer: null, me: null, c: {}, isSyndic: false, isCopro: false, names: {}, data: null, wallet: "local", view: "home", busy: false };
const journal = [];
function log(msg, hash) { journal.unshift({ t: new Date().toLocaleTimeString("fr-FR"), msg, hash }); }
const nameOf = a => st.names[a.toLowerCase()] || short(a);
const isMe = a => !!st.me && a.toLowerCase() === st.me.toLowerCase();
const show = html => { $("screen").innerHTML = html; $("screen").querySelector("[autofocus]")?.focus(); };

/* ---------- Erreurs en mots simples ---------- */
const ERREURS = {
  PasSyndic: "Réservé au syndic.", PasCoproprietaire: "Ce portefeuille n'est pas inscrit. Demandez au syndic de l'ajouter.",
  DejaVote: "Vous avez déjà voté sur cette question.", AucunJeton: "Vous n'avez pas de voix pour le moment.",
  NonWhitelisted: "Cette adresse n'est pas inscrite.", TransfertNonAutorise: "Les voix suivent les lots : passez par une vente.",
  ResolutionDejaOuverte: "Une question est déjà ouverte. Closez-la d'abord.", ResolutionNonOuverte: "Ce vote est déjà clos.",
  ResolutionInconnue: "Ce vote n'existe pas.", DejaInscrit: "Adresse déjà inscrite.", NonInscrit: "Adresse non inscrite.",
  TantiemesNuls: "Les tantièmes doivent être supérieurs à 0.", AdresseNulle: "L'adresse est vide.",
  DepasseTantiemes: "Trop de tantièmes.", JetonsEnCoursDeVote: "Des jetons de ce propriétaire sont engagés dans un vote. Attendez la clôture.",
  RestitutionDejaTerminee: "Les voix ont déjà été rendues.", ChoixInvalide: "Choix invalide.",
  VoteOuvert: "Un vote est ouvert : les lots ne changent pas avant sa clôture.",
  PVDejaPublie: "Le PV de cette AG est déjà enregistré : il ne peut pas être remplacé.", PVSansDecision: "Cette AG n'a aucune décision.", EmpreinteVide: "Empreinte vide.",
  LotInactif: "Ce lot n'existe plus.", LotInconnu: "Ce lot n'existe pas.", EtatDejaFige: "Les tantièmes sont déjà figés.",
  TantiemesFiges: "Les tantièmes sont déjà figés.", SurfaceNulle: "La surface doit être supérieure à 0.", CoefficientNul: "Coefficient nul.",
  AucunLotACalculer: "Ajoutez d'abord des lots.", BaseNulle: "La base doit être supérieure à 0.",
};
let IFACES = [];
function errMsg(e) {
  if (e?.code === "ACTION_REJECTED" || e?.code === 4001 || e?.info?.error?.code === 4001) return "Annulé dans le portefeuille. Rien n'a été envoyé.";
  const data = e?.data || e?.info?.error?.data || e?.error?.data;
  if (typeof data === "string" && data.length >= 10) for (const i of IFACES) { try { const d = i.parseError(data); if (d) return ERREURS[d.name] || d.name; } catch {} }
  if (e?.revert?.name) return ERREURS[e.revert.name] || e.revert.name;
  if (e?.code === "INSUFFICIENT_FUNDS") return "Pas assez d'ETH de test pour les frais. Passez par un faucet.";
  if (e?.code === "NETWORK_ERROR" || /fetch|network/i.test(e?.message || "")) return "Le réseau ne répond pas. Réessayez dans un instant.";
  // Erreur renvoyée par le portefeuille et non reconnue par ethers : montrer son message d'origine.
  const brut = e?.error || e?.info?.error;
  if (brut?.message) {
    console.error(e);
    const detail = brut.data?.message || brut.data?.cause?.message;
    return `MetaMask a répondu : ${brut.message}${detail ? " / " + detail : ""} (code ${brut.code ?? "?"})`;
  }
  return e?.shortMessage || e?.message || String(e);
}
function contracts(runner) {
  return {
    wl: new ethers.Contract(CFG.addresses.whitelist, CFG.abis.whitelist, runner),
    token: new ethers.Contract(CFG.addresses.token, CFG.abis.token, runner),
    ag: new ethers.Contract(CFG.addresses.voting, CFG.abis.voting, runner),
  };
}

/* ---------- Transactions : une phrase d'attente, puis le résultat ---------- */
function waiting(text) {
  show(`<p class="kicker">Un instant</p><h1>${text}</h1>
    <p class="lead">${st.wallet === "local" ? "Enregistrement dans le registre de la copropriété." : "Validez dans votre portefeuille, puis le réseau confirme en quelques secondes."}</p><div class="wait"></div>`);
}
async function runTx(text, fns, onDone) {
  st.busy = true;
  try {
    for (const fn of [].concat(fns)) {
      waiting(text);
      const tx = await fn();
      const r = await window.Envoi.attendreConfirmation(st.readProvider, tx, { onLent: () => {
        const p = $("screen").querySelector(".lead");
        if (p) p.textContent = "Toujours en attente. Dans MetaMask : Activité, puis Accélérer. Cette page continuera toute seule.";
      } });
      log(r ? `${text} (bloc ${r.blockNumber}, gas ${r.gasUsed})` : `${text} (transaction accélérée dans le portefeuille)`, r ? r.hash : null);
    }
    st.busy = false; st.view = "home";
    await refresh(false);
    onDone();
  } catch (e) {
    st.busy = false; const m = errMsg(e); log(`${text} : échec, ${m}`);
    show(`<p class="kicker">Rien n'a changé</p><h1>Ça n'a pas marché.</h1><p class="lead">${esc(m)}</p><button class="btn" id="again" type="button" autofocus>Revenir</button>`);
    $("again").onclick = () => go("home");
  }
}
function done(title, text) {
  show(`<p class="kicker">C'est fait</p><h1>${title}</h1><p class="lead">${text}</p><button class="btn" id="ok" type="button" autofocus>Continuer</button>`);
  $("ok").onclick = () => go("home");
}

/* ---------- Connexion ---------- */
function localName(i, nLots) {
  if (i === 0) return "le syndic";
  const l = CFG.residence?.lots?.find(x => x.compte === i);
  return l ? `copropriétaire n°${i} (${l.type})` : i <= nLots ? `copropriétaire n°${i}` : `acheteur n°${i}`;
}
async function init() {
  st.readProvider = new ethers.JsonRpcProvider(CFG.rpcUrl, CFG.chainId, { staticNetwork: true });
  st.readProvider.pollingInterval = 1000;
  if (!RESEAUX_AUTORISES.includes(CFG.chainId)) return show(`<h1>Réseau refusé.</h1><p class="lead">Cette application ne fonctionne que sur un réseau de test (chainId ${CFG.chainId} refusé).</p>`);
  if (!CFG.localAccounts) {
    [...new Set((CFG.residence?.lots || []).map(l => l.address.toLowerCase()))].forEach((a, i) => st.names[a] = `Copropriétaire ${String.fromCharCode(65 + i)}`);
    st.c = contracts(st.readProvider);
    await refresh().catch(e => show(`<h1>Lecture impossible.</h1><p class="lead">${esc(errMsg(e))}</p>`));
    // Site déjà autorisé dans le portefeuille : se reconnecter sans rien demander (après F5 notamment).
    const eth = await findProvider();
    if (eth && (await eth.request({ method: "eth_accounts" }).catch(() => [])).length) connectMetamask();
    return;
  }
  const sel = $("accountSelect");
  try {
    const nLots = CFG.residence?.lots?.length || 3;
    const accts = (await st.readProvider.send("eth_accounts", [])).slice(0, nLots + 3);
    accts.forEach((a, i) => { const n = localName(i, nLots); st.names[a.toLowerCase()] = n.charAt(0).toUpperCase() + n.slice(1).replace(/ \(.*\)/, ""); sel.add(new Option(n, a)); });
    sel.classList.remove("hidden"); $("demoLabel").classList.remove("hidden");
    $("btnConnect").textContent = "MetaMask";
    sel.onchange = () => useLocal(sel.value);
    let saved = null; try { saved = localStorage.getItem("ag-compte"); } catch {}
    const first = accts.includes(saved) ? saved : accts[0];
    sel.value = first; await useLocal(first);
  } catch (e) { show(`<h1>Le nœud local ne répond pas.</h1><p class="lead">Lancez « npx hardhat node » (${esc(CFG.rpcUrl)}) ou connectez MetaMask.</p>`); }
}
async function useLocal(addr) {
  try { localStorage.setItem("ag-compte", addr); } catch {}
  st.wallet = "local"; st.view = "home";
  await setSigner(await st.readProvider.getSigner(addr));
}
async function findProvider() {
  let found = null;
  const on = ev => { const { info, provider } = ev.detail || {}; if (provider && (!found || info?.rdns === "io.metamask")) found = provider; };
  window.addEventListener("eip6963:announceProvider", on);
  window.dispatchEvent(new Event("eip6963:requestProvider"));
  for (let i = 0; i < 10 && !found && !window.ethereum; i++) await new Promise(r => setTimeout(r, 100));
  window.removeEventListener("eip6963:announceProvider", on);
  return found || window.ethereum?.providers?.find(p => p.isMetaMask) || window.ethereum || null;
}
async function ensureChain(eth) {
  const hex = "0x" + CFG.chainId.toString(16);
  if ((await eth.request({ method: "eth_chainId" })) === hex) return;
  try { await eth.request({ method: "wallet_switchEthereumChain", params: [{ chainId: hex }] }); }
  catch (e) {
    if (e.code !== 4902 && e?.data?.originalError?.code !== 4902) throw e;
    await eth.request({ method: "wallet_addEthereumChain", params: [{ chainId: hex, chainName: CFG.chainName || CFG.network, rpcUrls: [CFG.rpcUrl],
      nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, blockExplorerUrls: CFG.explorer ? [CFG.explorer] : [] }] });
  }
}
async function connectMetamask() {
  if (st.connexion) return;
  st.connexion = true;
  try { await connecter(); } finally { st.connexion = false; }
}
async function connecter() {
  const eth = await findProvider();
  if (!eth) return show(`<h1>Aucun portefeuille.</h1><p class="lead">Ouvrez cette page dans Chrome, Edge ou Firefox avec l'extension MetaMask.</p><button class="btn" id="ok" type="button">Revenir</button>`), $("ok").onclick = () => go("home");
  try {
    await eth.request({ method: "eth_requestAccounts" });
    await ensureChain(eth);
    $("accountSelect").classList.add("hidden"); $("demoLabel").classList.add("hidden");
    st.wallet = "metamask";
    const bp = new ethers.BrowserProvider(eth); bp.pollingInterval = 1000;
    await setSigner(await bp.getSigner());
    eth.on?.("accountsChanged", async () => setSigner(await new ethers.BrowserProvider(eth).getSigner()));
    eth.on?.("chainChanged", () => location.reload());
  } catch (e) { show(`<h1>Connexion impossible.</h1><p class="lead">${esc(errMsg(e))}</p>`); }
}
async function setSigner(signer) {
  st.signer = signer; st.me = await signer.getAddress(); st.c = contracts(window.Envoi.avecFrais(signer, st.readProvider));
  $("btnConnect").textContent = st.wallet === "metamask" ? short(st.me) : "MetaMask";
  log("Connecté : " + nameOf(st.me));
  await refresh();
}

/* ---------- Lecture ---------- */
async function load() {
  const { wl, token, ag } = contracts(st.readProvider);
  const [immat, total, adr, ref, enCours, nRes, nLots, fige, rep, bareme, taux, base] = await Promise.all([
    wl.immatriculation(), wl.totalTantiemes(), wl.adresseBien(), ag.referenceAG(), ag.resolutionEnCours(), ag.resolutionCount(), wl.lotCount(),
    wl.etatFige(), wl.getRepartition(), wl.getBareme(), token.tauxJetonParTantieme(), wl.baseTantiemes()]);
  const lots = await Promise.all([...Array(Number(nLots)).keys()].map(async id => ({ id, ...(await wl.getLot(id)).toObject() })));
  const resolutions = await Promise.all([...Array(Number(nRes)).keys()].map(async id => {
    const [r, det, tetes] = await Promise.all([ag.getResolution(id), ag.getResolutionDetails(id), ag.getDecompteTetes(id)]);
    return { id, titre: r[0], description: r[1], pour: r[2], contre: r[3], abst: r[4], statut: STATUTS[Number(r[5])] || "EnCours",
      majorite: Number(det[0]), ref: det[4], supply: det[1], nbVotants: Number(det[2]), restitues: Number(det[3]), tetes };
  }));
  const d = { immat, total, adr, ref, open: enCours[0] ? resolutions[Number(enCours[1])] : null, resolutions, lots, fige, rep, bareme, taux, base };
  d.soldes = await Promise.all(rep[0].map(a => token.balanceOf(a)));
  d.depots = await token.balanceOf(CFG.addresses.voting);
  if (st.me) {
    const COPRO = await wl.COPROPRIETAIRE_ROLE();
    const [isSyndic, isCopro, bal, fiche] = await Promise.all([wl.isSyndic(st.me), wl.hasRole(COPRO, st.me), token.balanceOf(st.me), wl.getCoproprietaire(st.me)]);
    Object.assign(d, { isSyndic, isCopro, bal, mesLots: fiche[0], mesTant: fiche[1] });
    if (d.open) { d.voted = await ag.hasVoted(d.open.id, st.me); if (d.voted) d.monVote = await ag.getVote(d.open.id, st.me); }
  } else Object.assign(d, { isSyndic: false, isCopro: false });
  return d;
}
async function refresh(render = true) {
  // Un changement de compte rapide peut croiser deux lectures : seule la plus récente est affichée
  const tok = st.tok = (st.tok || 0) + 1;
  const d = await load();
  if (tok !== st.tok) return;
  st.data = d; st.isSyndic = d.isSyndic; st.isCopro = d.isCopro;
  const nom = CFG.residence?.nom || d.adr.split(",")[0];
  $("resName").textContent = nom; $("agRef").textContent = d.ref;
  document.title = `${nom} · Assemblée générale`;
  $("foot").textContent = `${d.adr} · immatriculation ${d.immat} · réseau de test ${CFG.chainName || CFG.network}`;
  renderNav();
  if (render && !st.busy) go(st.view);
}
function go(view) {
  st.view = view;
  const d = st.data;
  ({ home: () => st.isSyndic ? syndicHome(d) : (st.isCopro || d.mesTant > 0n) ? coproHome(d) : guestHome(d),
     lot: formLot, vente: formVente, figer: formFiger, decisions: decisions, registre: registre, pv: ecranPV, ag: formAG })[view]?.();
  renderNav();
  window.scrollTo(0, 0);
}
function renderNav() {
  const d = st.data; if (!d) return;
  const items = [];
  if (st.view !== "home") items.push(["home", "Accueil"]);
  if (st.isSyndic && !d.fige) items.push(["figer", "Figer les tantièmes"]);
  if (st.isSyndic) items.push(["lot", "Ajouter un lot"], ["vente", "Enregistrer une vente"]);
  items.push(["decisions", "Décisions"], ["pv", "Procès-verbal"], ["registre", "Registre"]);
  $("nav").innerHTML = items.filter(([v]) => v !== st.view).map(([v, t]) => `<button class="link" data-go="${v}" type="button">${t}</button>`).join("");
  $("nav").querySelectorAll("[data-go]").forEach(b => b.onclick = () => go(b.dataset.go));
}

/* ---------- Copropriétaire ---------- */
function coproHome(d) {
  const o = d.open;
  const poids = `${fmt(d.mesTant)} voix sur ${fmt(d.total)}`;
  if (!o) return show(`<p class="kicker">${poids}</p><h1>Rien à voter aujourd'hui.</h1><p class="lead">La prochaine question apparaîtra ici.</p>`);
  if (d.voted) {
    const c = Number(d.monVote[0]);
    return show(`<div class="stamp">A voté</div><h1>${esc(o.titre)}</h1>
      <p class="lead">Vous avez voté <b>${CHOIX_COURT[c].toLowerCase()}</b> avec ${fmt(d.monVote[1])} voix. Vos jetons vous seront rendus à la clôture.</p>${results(o, d)}`);
  }
  show(`<p class="kicker"><b>À vous de voter</b> · ${poids}</p>
    <h1>${esc(o.titre)}</h1>
    ${o.description ? `<p class="lead">${esc(o.description)}</p>` : `<p class="lead"></p>`}
    <ul class="ballot" id="ballot">${CHOIX.map((c, i) => `<li><button class="opt" data-c="${i}" type="button"><span class="box"></span><span class="word">${c}</span><span class="hint">${CHOIX_HINT[i]}</span></button></li>`).join("")}</ul>
    <div class="confirm hidden" id="confirm"></div>
    <p class="small" style="margin-top:22px">Majorité ${MAJ[o.majorite].nom}. ${MAJ[o.majorite].txt}</p>`);
  $("ballot").querySelectorAll(".opt").forEach(b => b.onclick = () => {
    const c = Number(b.dataset.c);
    $("ballot").classList.add("chosen");
    $("ballot").querySelectorAll(".opt").forEach(x => x.classList.toggle("on", x === b));
    $("confirm").classList.remove("hidden");
    $("confirm").innerHTML = `<button class="btn" id="go" type="button">Je confirme : ${CHOIX_COURT[c].toLowerCase()}</button><button class="link" id="undo" type="button">changer</button>`;
    $("go").onclick = () => voter(o, c);
    $("undo").onclick = () => go("home");
    $("go").focus();
  });
}
async function voter(o, choix) {
  const { token, ag } = st.c;
  const bal = st.data.bal;
  if (bal === 0n) return show(`<h1>Pas de voix disponibles.</h1><p class="lead">Vous n'avez pas de jetons de vote en ce moment.</p>`);
  const text = "Votre vote part.";
  const fin = () => { const d = st.data; show(`<div class="stamp">A voté</div><h1>Merci.</h1>
      <p class="lead">Votre vote <b>${CHOIX_COURT[choix].toLowerCase()}</b> sur « ${esc(o.titre)} » compte pour ${fmt(bal)} voix. Vos jetons vous seront rendus à la clôture.</p>${d.open ? results(d.open, d) : ""}`); };
  // Permit EIP-2612 : une signature hors chaîne + une seule transaction. Rien de tout cela n'est montré.
  st.busy = true; waiting(text);
  let sig = null, deadline;
  try {
    const [nonce, dom] = await Promise.all([token.nonces(st.me), token.eip712Domain()]);
    deadline = BigInt(Math.floor(Date.now() / 1000) + 3600);
    sig = ethers.Signature.from(await st.signer.signTypedData(
      { name: dom.name, version: dom.version, chainId: dom.chainId, verifyingContract: dom.verifyingContract },
      { Permit: [{ name: "owner", type: "address" }, { name: "spender", type: "address" }, { name: "value", type: "uint256" }, { name: "nonce", type: "uint256" }, { name: "deadline", type: "uint256" }] },
      { owner: st.me, spender: CFG.addresses.voting, value: bal, nonce, deadline }));
  } catch (e) {
    if (errMsg(e).startsWith("Annulé")) { st.busy = false; show(`<h1>Vote annulé.</h1><p class="lead">Rien n'a été envoyé. Vous pouvez revoter quand vous voulez.</p><button class="btn" id="ok" type="button">Revenir</button>`); return $("ok").onclick = () => go("home"); }
    log("Signature permit indisponible, repli autorisation + vote : " + errMsg(e));
  }
  if (sig) return runTx(text, () => ag.voteWithPermit(o.id, choix, deadline, sig.v, sig.r, sig.s), fin);
  const allowance = await token.allowance(st.me, CFG.addresses.voting);
  runTx(text, allowance < bal ? [() => token.approve(CFG.addresses.voting, bal), () => ag.vote(o.id, choix)] : [() => ag.vote(o.id, choix)], fin);
}

/* ---------- Résultats ---------- */
function results(o, d) {
  const t = Number(o.supply > 0n ? o.supply : 1n), w = v => (Number(v) * 100 / t).toFixed(2);
  const ex = o.pour + o.contre + o.abst;
  return `<div class="bar"><span style="width:${w(o.pour)}%;background:var(--pour)"></span><span style="width:${w(o.contre)}%;background:var(--contre)"></span><span style="width:${w(o.abst)}%;background:var(--abst)"></span></div>
    <div class="legend"><span><i style="background:var(--pour)"></i>Pour <b>${fmt(o.pour)}</b></span><span><i style="background:var(--contre)"></i>Contre <b>${fmt(o.contre)}</b></span>
    <span><i style="background:var(--abst)"></i>Abstention <b>${fmt(o.abst)}</b></span><span>sur ${fmt(o.supply)} voix</span></div>
    ${o.statut === "EnCours" && d.depots > ex ? `<p class="small">${fmt(d.depots)} jetons déposés, ${fmt(ex)} voix retenues (plafond de l'art. 22).</p>` : ""}`;
}
// Résultat si l'on closait maintenant (même règle que le contrat, _resultat)
function verdict(o) {
  const p = Number(o.pour), c = Number(o.contre), t = Number(o.supply);
  if (p + c === 0) return "Cloturee";
  if (o.majorite === 0) return p > c ? "Approuvee" : "Rejetee";
  if (o.majorite === 1) return p * 2 > t ? "Approuvee" : "Rejetee";
  return Number(o.tetes[0]) * 2 > Number(o.tetes[3]) && p * 3 >= t * 2 ? "Approuvee" : "Rejetee";
}

/* ---------- Visiteur ---------- */
function guestHome(d) {
  const o = d.open;
  show(`<p class="kicker">${st.me ? "Portefeuille non inscrit" : "Consultation libre"}</p>
    <h1>${o ? esc(o.titre) : "Aucun vote en cours."}</h1>
    <p class="lead">${st.me ? "Pour voter, demandez au syndic de vous inscrire." : "Tout le monde peut vérifier les décisions de la résidence."}</p>
    ${o ? results(o, d) : ""}
    ${st.me ? "" : `<p style="margin-top:30px"><button class="btn" id="gc" type="button">Se connecter pour voter</button></p>`}`);
  $("gc")?.addEventListener("click", connectMetamask);
}

/* ---------- Syndic : une seule chose à l'écran ---------- */
function syndicHome(d) {
  const o = d.open;
  if (o) {
    const v = verdict(o);
    show(`<p class="kicker"><b>Vote en cours</b> · majorité ${MAJ[o.majorite].nom}</p>
      <h1>${esc(o.titre)}</h1>
      <div class="count">${o.nbVotants}<small>sur ${o.tetes[3]} ont voté</small></div>
      ${results(o, d)}
      <p class="say" style="margin-top:26px">Si vous closez maintenant, la question est <b>${STATUT[v]}</b>.</p>
      <div class="confirm" id="cl"><button class="btn" id="close" type="button">Clore le vote</button></div>`);
    $("close").onclick = () => {
      $("cl").innerHTML = `<button class="btn" id="close2" type="button" autofocus>Oui, clore définitivement</button><button class="link" id="nc" type="button">annuler</button>`;
      $("close2").focus();
      $("nc").onclick = () => go("home");
      $("close2").onclick = () => runTx("Clôture du vote.", () => st.c.ag.closeResolution(o.id),
        () => done(`Question ${STATUT[v]}.`, `« ${esc(o.titre)} » : ${fmt(o.pour)} pour, ${fmt(o.contre)} contre, ${fmt(o.abst)} abstention. Les jetons sont rendus aux ${o.nbVotants} votants.`));
    };
    return;
  }
  const left = d.resolutions.find(r => r.statut !== "EnCours" && r.restitues < r.nbVotants);
  if (left) {
    show(`<p class="kicker"><b>À terminer</b></p><h1>Rendre les voix.</h1><p class="lead">${left.nbVotants - left.restitues} votants attendent encore leurs jetons pour « ${esc(left.titre)} ».</p>
      <button class="btn" id="rest" type="button">Rendre les jetons</button>`);
    return $("rest").onclick = () => runTx("Restitution des jetons.", () => st.c.ag.restituer(left.id, 250), () => done("Voix rendues.", "Chaque votant a récupéré ses jetons."));
  }
  if (!d.fige && !d.total) {
    return show(`<p class="kicker"><b>Pour commencer</b></p><h1>Inscrivez les lots, puis figez les tantièmes.</h1>
      <p class="lead">${d.lots.filter(l => l.actif).length} lot(s) saisi(s) pour le moment.</p>
      <div class="confirm"><button class="btn" id="a" type="button">Ajouter un lot</button>${d.lots.length ? `<button class="link" id="b" type="button">figer les tantièmes</button>` : ""}</div>`),
      $("a").onclick = () => go("lot"), $("b") && ($("b").onclick = () => go("figer"));
  }
  show(`<p class="kicker">${esc(d.ref)} · ${fmt(d.rep[0].length)} copropriétaires · ${fmt(d.total)} voix</p>
    <form id="fVote">
      <label class="f q">Quelle question poser à la résidence ?<input id="vTitre" required maxlength="120" placeholder="Ravalement de la façade" autofocus></label>
      <label class="f">Une précision, si besoin<input id="vDesc" maxlength="300" placeholder="Devis de 84 000 €, travaux au printemps"></label>
      <div class="f">Règle de décision
        <div class="seg" id="seg">${MAJ.map((m, i) => `<label><input type="radio" name="maj" value="${i}" ${i ? "" : "checked"}>majorité ${m.nom}</label>`).join("")}</div>
        <span id="majTxt">${MAJ[0].txt}</span></div>
      <div><button class="btn">Poser la question</button></div>
    </form>
    <p class="small" style="margin-top:26px">Cette question rejoindra « ${esc(d.ref)} ». <button class="link" id="nAG" type="button">Ouvrir une nouvelle AG</button></p>`);
  $("nAG").onclick = () => go("ag");
  const f = $("fVote");
  f.onchange = () => $("majTxt").textContent = MAJ[Number(new FormData(f).get("maj"))].txt;
  f.onsubmit = e => {
    e.preventDefault();
    const titre = $("vTitre").value.trim(), desc = $("vDesc").value.trim(), maj = Number(new FormData(f).get("maj"));
    runTx("La question part.", () => st.c.ag.createResolutionWithMajority(titre, desc, maj),
      () => done("La question est posée.", `Les copropriétaires peuvent voter dès maintenant sur « ${esc(titre)} ».`));
  };
}

// Nouvelle AG : les questions suivantes lui appartiennent, et elle aura son propre PV.
async function formAG() {
  const { ag } = contracts(st.readProvider);
  const deja = await Promise.all([...Array(Number(await ag.nombreAG())).keys()].map(i => ag.referenceAGs(i)));
  if (st.view !== "ag") return;
  show(`<p class="kicker"><b>Nouvelle assemblée</b> · l'actuelle : ${esc(st.data.ref)}</p><h1>Ouvrir une nouvelle AG.</h1>
    <p class="lead">Les prochaines questions lui appartiendront, et elle aura son propre procès-verbal.</p>
    <form id="fAG">
      <label class="f q">Nom de l'AG<input id="agNom" required maxlength="80" placeholder="AG extraordinaire 2026" autofocus></label>
      <div><button class="btn">Ouvrir l'AG</button></div>
    </form>`);
  $("fAG").onsubmit = e => {
    e.preventDefault();
    const el = $("agNom"), nom = el.value.trim();
    if (deja.some(r => r.toLowerCase() === nom.toLowerCase())) { el.setCustomValidity("Ce nom est déjà pris par une autre AG."); el.reportValidity(); el.oninput = () => el.setCustomValidity(""); return; }
    runTx("Ouverture de l'AG.", () => st.c.ag.nouvelleAG(nom),
      () => done("L'AG est ouverte.", `Les prochaines questions appartiendront à « ${esc(nom)} ».`));
  };
}

// Adresses connues, pour ne pas recopier un 0x… à la main
function datalist() {
  const m = new Map(Object.entries(st.names));
  for (const a of st.data.rep[0]) if (!m.has(a.toLowerCase())) m.set(a.toLowerCase(), short(a));
  return `<datalist id="known">${[...m].map(([a, n]) => `<option value="${ethers.getAddress(a)}">${esc(n)}</option>`).join("")}</datalist>`;
}
function badAddr(id) { const el = $(id); el.setCustomValidity("Adresse de portefeuille invalide : 0x suivi de 40 caractères."); el.reportValidity(); el.oninput = () => el.setCustomValidity(""); }

function formLot() {
  const d = st.data;
  show(`<p class="kicker"><b>Nouveau lot</b></p><h1>Qui en est le propriétaire ?</h1>
    <form id="fLot">
      <label class="f">Adresse du portefeuille<input id="lAddr" list="known" required placeholder="0x…" autocomplete="off" autofocus></label>${datalist()}
      <div class="f">Type<div class="seg">${TYPES_LOT.map((t, i) => `<label><input type="radio" name="type" value="${i}" ${i === 1 ? "checked" : ""}>${t}</label>`).join("")}</div></div>
      <div class="row"><label class="f">Surface en m²<input id="lSurf" type="number" min="1" required value="48" inputmode="numeric"></label>
      ${d.fige ? `<label class="f">Tantièmes<input id="lTant" type="number" min="1" required inputmode="numeric"></label>` : ""}</div>
      <p class="say" id="lSay"></p>
      <div><button class="btn">Ajouter le lot</button></div>
    </form>`);
  const f = $("fLot"); let touched = false;
  const upd = () => {
    const type = Number(new FormData(f).get("type")), surf = Number($("lSurf").value) || 0;
    if (d.fige && !touched) $("lTant").value = suggest(type, surf) || "";
    const a = $("lAddr").value.trim(), qui = ethers.isAddress(a) ? esc(nameOf(a)) : "ce propriétaire";
    const t = d.fige ? Number($("lTant").value) || 0 : 0;
    $("lSay").innerHTML = d.fige ? `${TYPES_LOT[type]} de ${surf} m² : <b>${fmt(t)} voix</b> pour ${qui}, soit ${pct(t, d.total + BigInt(t))} % de la résidence.`
      : `${TYPES_LOT[type]} de ${surf} m² pour ${qui}. Ses tantièmes seront calculés au figeage.`;
  };
  f.oninput = e => { if (e.target.id === "lTant") touched = true; upd(); }; upd();
  f.onsubmit = e => {
    e.preventDefault();
    const a = $("lAddr").value.trim(), type = Number(new FormData(f).get("type")), surf = Number($("lSurf").value);
    if (!ethers.isAddress(a)) return badAddr("lAddr");
    const quoi = `${TYPES_LOT[type]} de ${surf} m²`;
    if (d.fige) { const t = Number($("lTant").value); runTx("Ajout du lot.", () => st.c.wl.addLotAvecTantiemes(a, type, surf, t), () => done("Lot ajouté.", `${quoi} pour ${esc(nameOf(a))}, avec ${fmt(t)} voix.`)); }
    else runTx("Ajout du lot.", () => st.c.wl.addLot(a, type, surf, 100), () => done("Lot ajouté.", `${quoi} pour ${esc(nameOf(a))}.`));
  };
}
// Même rapport tantièmes / surface pondérée que les lots déjà calculés
function suggest(type, surf) {
  const d = st.data, sp = l => Number(l.surfaceM2) * Number(d.bareme[Number(l.typeLot)]) * Number(l.coefSituation);
  const calc = d.lots.filter(l => l.actif && !l.importe && Number(l.tantiemes) > 0);
  const S = calc.reduce((s, l) => s + sp(l), 0), T = calc.reduce((s, l) => s + Number(l.tantiemes), 0);
  return S && surf ? Math.max(1, Math.round(surf * Number(d.bareme[type]) * 100 * T / S)) : 0;
}

function formVente() {
  const d = st.data, lots = d.lots.filter(l => l.actif);
  show(`<p class="kicker"><b>Vente</b></p><h1>Quel lot change de main ?</h1>
    <form id="fV">
      <label class="f">Lot vendu<select id="sLot" autofocus>${lots.map(l => `<option value="${l.id}">Lot ${l.id}, ${lotTxt(l)}, ${esc(nameOf(l.proprietaire))}</option>`).join("")}</select></label>
      <label class="f">Portefeuille de l'acheteur<input id="sAddr" list="known" required placeholder="0x…" autocomplete="off"></label>${datalist()}
      <p class="say" id="sSay"></p>
      <div><button class="btn" id="sGo">Enregistrer la vente</button></div>
    </form>`);
  const f = $("fV");
  const upd = async () => {
    const l = lots.find(x => x.id === Number($("sLot").value)), a = $("sAddr").value.trim();
    const bloque = !!d.open;
    $("sSay").innerHTML = bloque ? "Un vote est ouvert. La vente sera possible après la clôture."
      : `Les <b>${fmt(l.tantiemes)} voix</b> passent de ${esc(nameOf(l.proprietaire))} à ${ethers.isAddress(a) ? esc(nameOf(a)) : "l'acheteur"}.`;
    $("sGo").disabled = !!bloque;
  };
  f.oninput = upd; f.onchange = upd; upd();
  f.onsubmit = e => {
    e.preventDefault();
    const id = Number($("sLot").value), a = $("sAddr").value.trim(), l = lots.find(x => x.id === id);
    if (!ethers.isAddress(a)) return badAddr("sAddr");
    runTx("Enregistrement de la vente.", () => st.c.wl.transferLot(id, a), () => done("Vente enregistrée.", `Le lot ${id} et ses ${fmt(l.tantiemes)} voix appartiennent maintenant à ${esc(nameOf(a))}.`));
  };
}

function formFiger() {
  show(`<p class="kicker"><b>Une seule fois</b></p><h1>Figer les tantièmes.</h1>
    <p class="lead">Chaque lot reçoit sa part, selon sa surface. Ensuite, on ne recalcule plus.</p>
    <form id="fF"><label class="f">Total à répartir<input id="fB" type="number" min="1" value="1000" required></label>
      <p class="say" id="fP">Calcul…</p><div><button class="btn">Figer définitivement</button></div></form>`);
  const prev = async () => {
    try { const [t] = await st.c.wl.simulerTantiemes(Number($("fB").value) || 1);
      $("fP").innerHTML = st.data.lots.map((l, i) => l.actif && !l.importe ? `Lot ${l.id}, ${lotTxt(l)}, ${esc(nameOf(l.proprietaire))} : <b>${fmt(t[i])}</b>` : "").filter(Boolean).join("<br>") || "Aucun lot saisi.";
    } catch (e) { $("fP").textContent = errMsg(e); }
  };
  $("fB").oninput = prev; prev();
  $("fF").onsubmit = e => { e.preventDefault(); const b = $("fB").value; runTx("Figeage des tantièmes.", () => st.c.wl.figerTantiemes(b), () => done("Tantièmes figés.", "Chaque copropriétaire a reçu ses voix.")); };
}

/* ---------- Secondaire : décisions et registre ---------- */
function decisions() {
  const d = st.data, list = [...d.resolutions].reverse();
  show(`<p class="kicker">Historique</p><h1>Décisions.</h1>
    ${list.length ? `<ul class="list">${list.map(r => `<li><span class="t">${esc(r.titre)}</span><span class="v ${r.statut}">${STATUT[r.statut]}</span>
      <span class="s">${fmt(r.pour)} pour, ${fmt(r.contre)} contre, ${fmt(r.abst)} abstention, sur ${fmt(r.supply)} voix · ${r.nbVotants} votants · majorité ${MAJ[r.majorite].nom}</span></li>`).join("")}</ul>`
      : `<p class="lead">Aucune décision pour le moment.</p>`}`);
}
// Traçabilité : wallet ↔ lots ↔ tantièmes ↔ part ↔ voix ↔ jetons, plus l'agrégat par type et le journal
function registre() {
  const d = st.data, [comptes, tants, mil, poids] = d.rep, actifs = d.lots.filter(l => l.actif);
  const order = comptes.map((a, i) => i).sort((x, y) => Number(tants[y] - tants[x]));
  const parType = {};
  for (const l of actifs) { const t = Number(l.typeLot); (parType[t] ||= { n: 0, tot: 0n, vals: new Set() }); parType[t].n++; parType[t].tot += l.tantiemes; parType[t].vals.add(l.tantiemes.toString()); }
  const link = a => CFG.explorer ? `<a href="${CFG.explorer}/address/${a}" target="_blank" rel="noopener">${a}</a>` : a;
  show(`<p class="kicker">Traçabilité</p><h1>Registre.</h1>
    <p class="lead">${comptes.length} propriétaires, ${actifs.length} lots, ${fmt(d.total)} tantièmes${d.fige ? ", figés" : ""}. 1 tantième = ${d.taux} jeton = ${d.taux} voix.</p>
    <div class="scroll"><table class="tbl"><thead><tr><th>Propriétaire</th><th>Lots</th><th class="num">Tantièmes</th><th class="num">Part</th><th class="num">Voix</th><th class="num">Jetons</th></tr></thead><tbody>
    ${order.map(i => { const a = comptes[i]; return `<tr class="${isMe(a) ? "moi" : ""}"><td>${esc(nameOf(a))}${isMe(a) ? " (vous)" : ""}<div class="addr">${short(a)}</div></td>
      <td>${actifs.filter(l => l.proprietaire.toLowerCase() === a.toLowerCase()).map(l => `Lot ${l.id}, ${lotTxt(l)}`).join("<br>")}</td>
      <td class="num">${tants[i]}</td><td class="num">${mil[i]} ‰</td><td class="num">${poids[i]}</td><td class="num">${d.soldes[i]}</td></tr>`; }).join("")}
    </tbody></table></div>
    <h2>Par type de logement</h2>
    <div class="scroll"><table class="tbl"><thead><tr><th>Type</th><th class="num">Coef.</th><th class="num">Lots</th><th class="num">Tantièmes par lot</th><th class="num">Total</th></tr></thead><tbody>
    ${Object.keys(parType).map(Number).sort((a, b) => b - a).map(t => `<tr><td>${TYPES_LOT[t]}</td><td class="num">${d.bareme[t]} %</td><td class="num">${parType[t].n}</td><td class="num">${[...parType[t].vals].join(" / ")}</td><td class="num">${parType[t].tot}</td></tr>`).join("")}
    </tbody></table></div>
    <h2>Journal</h2>
    <ul class="log">${journal.map(j => `<li>${j.t} · ${esc(j.msg)}${j.hash && CFG.explorer ? ` · <a href="${CFG.explorer}/tx/${j.hash}" target="_blank" rel="noopener">preuve</a>` : ""}</li>`).join("") || "<li>Rien pour le moment.</li>"}</ul>
    <p class="small" style="word-break:break-all;margin-top:16px">Réseau ${esc(CFG.chainName || CFG.network)} (chainId ${CFG.chainId}) · registre ${link(CFG.addresses.whitelist)} · jeton ${link(CFG.addresses.token)} · vote ${link(CFG.addresses.voting)}</p>`);
}

/* ---------- Procès-verbal ---------- */
// Une AG = les résolutions qui portent sa référence. Le PV n'est édité qu'une fois toutes closes.
async function ecranPV() {
  const d = st.data, { ag } = contracts(st.readProvider), refs = [...new Set(d.resolutions.map(r => r.ref))];
  const tous = await Promise.all([...Array(Number(await ag.nombreAG())).keys()].map(async i => ({ i, ref: await ag.referenceAGs(i), pv: await ag.getPV(i) })));
  const ags = tous.filter(x => refs.includes(x.ref)).reverse();
  if (st.view !== "pv") return;
  const publie = pv => pv.empreinte === ethers.ZeroHash ? "PV non enregistré" : "Empreinte enregistrée";
  show(`<p class="kicker">Procès-verbal</p><h1>Le PV en PDF.</h1>
    ${ags.length ? `<ul class="list">${ags.map(x => { const rs = d.resolutions.filter(r => r.ref === x.ref), ouvert = rs.some(r => r.statut === "EnCours");
      return `<li><span class="t">${esc(x.ref)}</span><span class="s">${rs.length} résolution(s)${ouvert ? ", vote en cours" : ""} · ${publie(x.pv)}
          ${x.pv.cid ? ` · <a href="https://gateway.pinata.cloud/ipfs/${encodeURIComponent(x.pv.cid)}" target="_blank" rel="noopener">Ouvrir sur IPFS</a>` : ""}</span>
        ${ouvert ? "" : `<button class="link" data-pv="${x.i}" type="button">Télécharger le PV (PDF)</button>`}</li>`; }).join("")}</ul>`
      : `<p class="lead">Aucune décision pour le moment.</p>`}
    ${st.isSyndic && ags.length && !d.open ? `<h2>Enregistrer le PV signé</h2>
      <form id="fPV">
        <label class="f">Assemblée<select id="pvAG">${ags.map(x => `<option value="${x.i}">${esc(x.ref)}</option>`).join("")}</select></label>
        <label class="f">Fichier PDF<input id="pvFichier" type="file" accept="application/pdf" required></label>
        <label class="f">Jeton Pinata, pour l'envoyer sur IPFS (facultatif)<input id="pvJeton" type="password" autocomplete="off"></label>
        <p class="small">IPFS est public et permanent : n'y envoyez que des données d'essai.</p>
        <div><button class="btn">Enregistrer le PV</button></div>
      </form>` : ""}
    <h2>Vérifier un PV</h2>
    <label class="f">Choisissez le fichier reçu<input id="pvVerif" type="file" accept="application/pdf"></label>
    <p class="say" id="pvRes"></p>`);
  $("screen").querySelectorAll("[data-pv]").forEach(b => b.onclick = () => telechargerPV(tous[Number(b.dataset.pv)].ref));
  $("pvVerif").onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    const h = await window.IPFS.empreinte(await f.arrayBuffer()), trouve = tous.find(x => x.pv.empreinte === h);
    $("pvRes").textContent = trouve ? `Authentique : c'est le PV enregistré pour « ${trouve.ref} ».` : "Ce fichier ne correspond à aucun PV enregistré.";
  };
  if ($("fPV")) $("fPV").onsubmit = async e => {
    e.preventDefault();
    const n = Number($("pvAG").value), f = $("pvFichier").files[0], jeton = $("pvJeton").value.trim();
    try {
      const h = await window.IPFS.empreinte(await f.arrayBuffer());
      let cid = "";
      if (jeton) { waiting("Envoi du PV sur IPFS."); cid = await window.IPFS.envoyerIPFS(f, f.name, jeton); }
      runTx("Enregistrement du PV.", () => st.c.ag.publierPV(n, h, cid),
        () => done("PV enregistré.", cid ? `Il est consultable sur IPFS (${esc(cid)}) et son empreinte est sur la blockchain.` : "Son empreinte est sur la blockchain."));
    } catch (err) { show(`<h1>PV non enregistré.</h1><p class="lead">${esc(errMsg(err))}</p>`); }
  };
}
async function donneesPV(ref) {
  const d = st.data, { ag } = contracts(st.readProvider);
  const resolutions = await Promise.all(d.resolutions.filter(r => r.ref === ref).map(async r => {
    const votants = await ag.getVotants(r.id);
    const votes = await Promise.all(votants.map(async adresse => { const [c, poids] = await ag.getVote(r.id, adresse); return { adresse, choix: Number(c), poids }; }));
    return { ...r, total: r.supply, votes };
  }));
  return { referenceAG: ref, immatriculation: d.immat, adresse: d.adr, reseau: CFG.chainName || CFG.network, chainId: CFG.chainId,
    contratVote: CFG.addresses.voting, date: new Date().toLocaleDateString("fr-FR"), resolutions };
}
async function telechargerPV(ref) {
  try {
    const doc = window.PV.pdfPV(window.PV.lignesPV(await donneesPV(ref)), window.jspdf.jsPDF);
    doc.save(`PV-${ref.normalize("NFD").replace(/[^A-Za-z0-9]+/g, "-")}.pdf`);
  } catch (e) { show(`<h1>PV non édité.</h1><p class="lead">${esc(errMsg(e))}</p>`); }
}

$("btnConnect").onclick = () => connectMetamask();
if (!CFG) show(`<h1>Configuration manquante.</h1><p class="lead">Lancez d'abord scripts/sync-config.js.</p>`);
else { IFACES = Object.values(CFG.abis).map(a => new ethers.Interface(a)); init(); }
