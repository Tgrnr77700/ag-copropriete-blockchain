/* AG de copropriété : front simple et chaleureux (ethers v6, sans framework, sans build).
 * L'interface des contrats (adresses + ABI) vient de config.js, généré par scripts/sync-config.js.
 * Principe : la page n'affiche que ce que la personne connectée peut faire.
 *   - Copropriétaire : le vote en cours, 3 gros boutons, une confirmation. Rien d'autre à apprendre.
 *   - Syndic : ce qui se passe maintenant, puis 4 actions guidées (une par panneau).
 *   - Visiteur / notaire : les décisions et la répartition, en lecture seule.
 * La traçabilité wallet ↔ lots ↔ tantièmes reste disponible, repliée en bas de page. */
const { ethers } = window;
const CFG = window.AG_CONFIG;
const RESEAUX_AUTORISES = [31337, 421614]; // nœud local et Arbitrum Sepolia : testnet uniquement
const STATUTS = ["EnCours", "Approuvee", "Rejetee", "Cloturee"];
const STATUT_LABEL = { EnCours: "Vote en cours", Approuvee: "Adoptée", Rejetee: "Rejetée", Cloturee: "Sans décision" };
const CHOIX = ["Pour", "Contre", "Abstention"];
const CHOIX_CLS = ["pour", "contre", "abst"];
const CHOIX_ICO = ["👍", "👎", "🤝"];
const MAJ = [
  { court: "Majorité simple", article: "art. 24", txt: "Adoptée s'il y a plus de voix Pour que de voix Contre parmi les votants. Les abstentions ne comptent pas." },
  { court: "Majorité absolue", article: "art. 25", txt: "Adoptée si les voix Pour dépassent la moitié de toutes les voix de la résidence, votants ou non." },
  { court: "Double majorité", article: "art. 26", txt: "Adoptée avec les 2/3 de toutes les voix de la résidence et plus de la moitié des copropriétaires." },
];
const TYPES_LOT = ["T1", "T2", "T3", "T4", "T5", "Commerce", "Parking", "Cave", "Autre"];

const $ = id => document.getElementById(id);
const short = a => a.slice(0, 6) + "…" + a.slice(-4);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt = n => Number(n).toLocaleString("fr-FR");
const pct = (a, b) => (Number(a) * 100 / Math.max(1, Number(b))).toLocaleString("fr-FR", { maximumFractionDigits: 1 });
const plural = (n, s, p = s + "s") => `${fmt(n)} ${Number(n) > 1 ? p : s}`;
const lotTxt = l => Number(l.surfaceM2) ? `${TYPES_LOT[Number(l.typeLot)]} de ${l.surfaceM2} m²` : TYPES_LOT[Number(l.typeLot)];

const st = { readProvider: null, signer: null, me: null, c: {}, isSyndic: false, isCopro: false, names: {}, data: null, wallet: "local" };

/* ---------- Petits outils d'affichage ---------- */
function toast(msg, err = false) {
  const t = $("toast"); t.textContent = msg; t.className = "toast" + (err ? " err" : "");
  clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.add("hidden"), 4500);
}
function log(msg, txHash) {
  const li = document.createElement("li"); li.textContent = new Date().toLocaleTimeString("fr-FR") + " · " + msg;
  if (txHash && CFG.explorer) { const a = document.createElement("a"); a.href = `${CFG.explorer}/tx/${txHash}`; a.target = "_blank"; a.rel = "noopener"; a.textContent = " voir la preuve ↗"; li.append(a); }
  $("log").prepend(li);
}
const nameOf = a => st.names[a.toLowerCase()] || short(a);
const isMe = a => !!st.me && a.toLowerCase() === st.me.toLowerCase();

/* ---------- Erreurs en mots simples ---------- */
const ERREURS = {
  PasSyndic: "Cette action est réservée au syndic.",
  PasCoproprietaire: "Ce portefeuille n'est pas inscrit comme copropriétaire. Demandez à votre syndic de l'ajouter.",
  DejaVote: "Vous avez déjà voté sur cette question. Votre vote est bien pris en compte.",
  AucunJeton: "Vous n'avez pas de voix à déposer pour le moment.",
  NonWhitelisted: "Cette adresse n'est pas inscrite dans la résidence.",
  TransfertNonAutorise: "Les voix ne peuvent pas être transférées directement : passez par une vente de lot.",
  ResolutionDejaOuverte: "Un vote est déjà ouvert. Clôturez-le avant d'en ouvrir un autre.",
  ResolutionNonOuverte: "Ce vote est déjà clos.",
  ResolutionInconnue: "Ce vote n'existe pas.",
  DejaInscrit: "Cette adresse est déjà inscrite.", NonInscrit: "Cette adresse n'est pas inscrite.",
  TantiemesNuls: "Indiquez un nombre de tantièmes supérieur à 0.", AdresseNulle: "L'adresse du portefeuille est vide.",
  DepasseTantiemes: "Ce nombre dépasse les tantièmes attribués.",
  JetonsEnCoursDeVote: "Ce propriétaire a voté sur la question en cours. Attendez la clôture du vote pour enregistrer la vente.",
  RestitutionDejaTerminee: "Toutes les voix ont déjà été rendues.", ChoixInvalide: "Choix de vote invalide.",
  LotInactif: "Ce lot n'existe plus.", LotInconnu: "Ce lot n'existe pas.",
  EtatDejaFige: "Les tantièmes sont déjà figés.", TantiemesFiges: "Les tantièmes sont déjà figés.",
  SurfaceNulle: "Indiquez une surface supérieure à 0.", CoefficientNul: "Le coefficient doit être supérieur à 0.",
  AucunLotACalculer: "Ajoutez au moins un lot avant de figer les tantièmes.", BaseNulle: "La base doit être supérieure à 0.",
};
let IFACES = [];
function errMsg(e) {
  if (e?.code === "ACTION_REJECTED" || e?.code === 4001 || e?.info?.error?.code === 4001) return "Vous avez annulé dans votre portefeuille. Rien n'a été envoyé.";
  const data = e?.data || e?.info?.error?.data || e?.error?.data;
  if (typeof data === "string" && data.length >= 10) for (const i of IFACES) {
    try { const d = i.parseError(data); if (d) return ERREURS[d.name] || d.name; } catch {}
  }
  if (e?.revert?.name) return ERREURS[e.revert.name] || e.revert.name;
  if (e?.code === "INSUFFICIENT_FUNDS") return "Le portefeuille n'a pas assez d'ETH de test pour payer les frais. Passez par un faucet Arbitrum Sepolia.";
  if (e?.code === "NETWORK_ERROR" || e?.code === "SERVER_ERROR" || /fetch|network/i.test(e?.message || "")) return "Le réseau ne répond pas. Vérifiez votre connexion et réessayez.";
  return e?.shortMessage || e?.info?.error?.message || e?.message || String(e);
}

function contracts(runner) {
  return {
    wl: new ethers.Contract(CFG.addresses.whitelist, CFG.abis.whitelist, runner),
    token: new ethers.Contract(CFG.addresses.token, CFG.abis.token, runner),
    ag: new ethers.Contract(CFG.addresses.voting, CFG.abis.voting, runner),
  };
}

/* ---------- Panneau (dialog) ---------- */
const sheet = { busy: false };
function openSheet(html) { $("sheetBody").innerHTML = html; if (!$("sheet").open) $("sheet").showModal(); $("sheetBody").querySelector("[autofocus]")?.focus(); }
function closeSheet() { if (!sheet.busy) $("sheet").close(); }
$("sheet").addEventListener("click", e => { if (e.target === $("sheet")) closeSheet(); });
$("sheet").addEventListener("cancel", e => { if (sheet.busy) e.preventDefault(); });
$("sheetBody").addEventListener("click", e => { if (e.target.closest("[data-close]")) closeSheet(); });
const head = (title, sub = "") => `<div class="sheet-head"><div><h2 id="sheetTitle">${title}</h2>${sub ? `<p class="note" style="margin-top:4px">${sub}</p>` : ""}</div><button class="x" type="button" data-close aria-label="Fermer">✕</button></div>`;

// Suivi d'une opération, en 3 étapes parlantes. Le portefeuille local (démo) signe sans demander.
function progress(title, step, extra = "") {
  const w = st.wallet === "local" ? "Préparation de l'opération" : "Validez dans votre portefeuille";
  const steps = [w, "Enregistrement dans le registre de la copropriété", "C'est fait"];
  openSheet(`<div class="sheet-head"><div><h2 id="sheetTitle">${title}</h2></div></div>
    <ol class="steps">${steps.map((s, i) => `<li class="${i < step ? "ok" : i === step ? "now" : ""}"><span class="s">${i < step ? "✓" : i + 1}</span>${s}</li>`).join("")}</ol>
    ${extra ? `<p class="note">${extra}</p>` : ""}`);
}
function result(ok, title, text, btn = "Parfait") {
  openSheet(`<div class="result"><div class="done-ico ${ok ? "" : "err"}">${ok ? "✓" : "!"}</div><h2 id="sheetTitle">${title}</h2><p>${text}</p></div>
    <div class="actions"><button class="btn block" data-close type="button" autofocus>${ok ? btn : "Fermer"}</button></div>`);
}

// Exécute une ou plusieurs transactions avec un suivi clair. fns : fonctions qui renvoient une transaction.
async function runTx(title, fns, { done, doneText, hint } = {}) {
  sheet.busy = true;
  try {
    let r;
    for (const fn of [].concat(fns)) {
      progress(title, 0, hint);
      const tx = await fn();
      progress(title, 1, "Quelques secondes, le temps que le réseau confirme.");
      r = await tx.wait();
      log(`${title} ✔ (bloc ${r.blockNumber}, gas ${r.gasUsed})`, r.hash);
    }
    sheet.busy = false;
    await refresh();
    result(true, done || "C'est fait !", doneText || "");
    return r;
  } catch (e) {
    sheet.busy = false;
    const m = errMsg(e); log(`${title} ✘ ${m}`);
    result(false, "Ça n'a pas marché", esc(m));
    return null;
  }
}

/* ---------- Connexion ---------- */
function localName(i) {
  if (i === 0) return "Le syndic";
  const l = CFG.residence?.lots?.find(x => x.compte === i);
  return l ? `Copropriétaire n°${i} (${l.type}, ${l.surfaceM2} m²)` : `Acheteur possible n°${i}`;
}

async function init() {
  st.readProvider = new ethers.JsonRpcProvider(CFG.rpcUrl, CFG.chainId, { staticNetwork: true });
  st.readProvider.pollingInterval = 1000; // confirmation affichée plus vite (blocs rapides en local et sur Arbitrum)
  renderAdresses();
  if (!RESEAUX_AUTORISES.includes(CFG.chainId)) {
    $("helloTitle").textContent = "Réseau non autorisé";
    $("helloText").textContent = `Cette démo ne fonctionne que sur un réseau de test (chainId ${CFG.chainId} refusé).`;
    return;
  }
  if (!CFG.localAccounts) {
    // Testnet : consultation libre (copropriétaire, notaire), connexion du portefeuille pour agir
    [...new Set((CFG.residence?.lots || []).map(l => l.address.toLowerCase()))].forEach((a, i) => st.names[a] = `Copropriétaire ${String.fromCharCode(65 + i)}`);
    $("btnConnect").classList.remove("ghost");
    st.c = contracts(st.readProvider);
    log(`Lecture seule sur ${CFG.chainName || CFG.network}.`);
    return refresh().catch(e => { $("helloText").textContent = "Impossible de lire la résidence : " + errMsg(e); });
  }
  // Nœud local : un sélecteur « je suis… » remplace le portefeuille, pour la démo
  const sel = $("accountSelect");
  try {
    const nLots = CFG.residence?.lots?.length || 3;
    const accts = (await st.readProvider.send("eth_accounts", [])).slice(0, nLots + 3);
    accts.forEach((a, i) => { st.names[a.toLowerCase()] = i ? (i <= nLots ? `Copropriétaire n°${i}` : `Acheteur n°${i}`) : "Syndic"; sel.add(new Option(localName(i), a)); });
    sel.classList.remove("hidden"); $("demoLabel").classList.remove("hidden");
    $("btnConnect").textContent = "MetaMask";
    sel.onchange = () => useLocal(sel.value);
    const saved = (() => { try { return localStorage.getItem("ag-compte"); } catch { return null; } })();
    if (accts.length) await useLocal(accts.includes(saved) ? saved : accts[0]);
    if (accts.includes(saved)) sel.value = saved;
  } catch (e) {
    $("helloText").textContent = `Le nœud local ne répond pas (${CFG.rpcUrl}). Lancez « npx hardhat node » ou connectez MetaMask.`;
  }
}
async function useLocal(addr) {
  try { localStorage.setItem("ag-compte", addr); } catch {}
  st.wallet = "local";
  await setSigner(await st.readProvider.getSigner(addr));
}

// Détection du portefeuille : EIP-6963, sinon window.ethereum
async function findProvider() {
  let found = null;
  const onAnnounce = ev => { const { info, provider } = ev.detail || {}; if (provider && (!found || info?.rdns === "io.metamask")) found = provider; };
  window.addEventListener("eip6963:announceProvider", onAnnounce);
  window.dispatchEvent(new Event("eip6963:requestProvider"));
  for (let i = 0; i < 10 && !found && !window.ethereum; i++) await new Promise(r => setTimeout(r, 100));
  window.removeEventListener("eip6963:announceProvider", onAnnounce);
  return found || window.ethereum?.providers?.find(p => p.isMetaMask) || window.ethereum || null;
}
// Bascule le portefeuille sur le bon réseau de test, et l'ajoute s'il est inconnu (erreur 4902)
async function ensureChain(eth) {
  const hex = "0x" + CFG.chainId.toString(16);
  if ((await eth.request({ method: "eth_chainId" })) === hex) return;
  try { await eth.request({ method: "wallet_switchEthereumChain", params: [{ chainId: hex }] }); }
  catch (e) {
    if (e.code !== 4902 && e?.data?.originalError?.code !== 4902) throw e;
    await eth.request({ method: "wallet_addEthereumChain", params: [{
      chainId: hex, chainName: CFG.chainName || CFG.network, rpcUrls: [CFG.rpcUrl],
      nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, blockExplorerUrls: CFG.explorer ? [CFG.explorer] : [] }] });
  }
}
async function connectMetamask() {
  const eth = await findProvider();
  if (!eth) return result(false, "Portefeuille introuvable", "Ouvrez cette page dans Chrome, Edge ou Firefox avec l'extension MetaMask installée.");
  try {
    await eth.request({ method: "eth_requestAccounts" });
    await ensureChain(eth);
    $("accountSelect").classList.add("hidden"); $("demoLabel").classList.add("hidden");
    st.wallet = "metamask";
    const bp = new ethers.BrowserProvider(eth); bp.pollingInterval = 1000;
    await setSigner(await bp.getSigner());
    eth.on?.("accountsChanged", async () => setSigner(await new ethers.BrowserProvider(eth).getSigner()));
    eth.on?.("chainChanged", () => location.reload());
  } catch (e) { result(false, "Connexion impossible", esc(errMsg(e))); }
}
async function setSigner(signer) {
  st.signer = signer; st.me = await signer.getAddress(); st.c = contracts(signer);
  $("btnConnect").textContent = st.wallet === "metamask" ? short(st.me) : "MetaMask";
  log("Connecté : " + nameOf(st.me));
  await refresh();
}

/* ---------- Lecture ---------- */
async function load() {
  const { wl, token, ag } = st.c;
  const COPRO = await wl.COPROPRIETAIRE_ROLE();
  const [total, adr, ref, enCours, nRes, nLots, fige, rep, bareme, taux, base] = await Promise.all([
    wl.totalTantiemes(), wl.adresseBien(), ag.referenceAG(), ag.resolutionEnCours(), ag.resolutionCount(), wl.lotCount(),
    wl.etatFige(), wl.getRepartition(), wl.getBareme(), token.tauxJetonParTantieme(), wl.baseTantiemes()]);
  const lots = await Promise.all([...Array(Number(nLots)).keys()].map(async id => ({ id, ...(await wl.getLot(id)).toObject() })));
  const resolutions = await Promise.all([...Array(Number(nRes)).keys()].map(async id => {
    const [r, det, tetes] = await Promise.all([ag.getResolution(id), ag.getResolutionDetails(id), ag.getDecompteTetes(id)]);
    const [titre, description, pour, contre, abst, statutN] = r;
    const [majorite, supply, nbVotants, restitues] = det;
    return { id, titre, description, pour, contre, abst, statut: STATUTS[Number(statutN)] || "EnCours", majorite: Number(majorite),
      supply, nbVotants: Number(nbVotants), restitues: Number(restitues), tetes };
  }));
  const d = { total, adr, ref, open: enCours[0] ? resolutions[Number(enCours[1])] : null, resolutions, lots, fige, rep, bareme, taux, base };
  d.soldes = await Promise.all(rep[0].map(a => token.balanceOf(a)));
  d.depots = await token.balanceOf(CFG.addresses.voting);
  if (st.me) {
    const [isSyndic, isCopro, bal, fiche] = await Promise.all([wl.isSyndic(st.me), wl.hasRole(COPRO, st.me), token.balanceOf(st.me), wl.getCoproprietaire(st.me)]);
    Object.assign(st, { isSyndic, isCopro });
    d.bal = bal; d.mesLots = fiche[0]; d.mesTant = fiche[1];
    if (d.open) {
      d.voted = await ag.hasVoted(d.open.id, st.me);
      if (d.voted) d.monVote = await ag.getVote(d.open.id, st.me);
    }
  } else Object.assign(st, { isSyndic: false, isCopro: false });
  return d;
}

async function refresh() {
  const d = st.data = await load();
  const nom = CFG.residence?.nom || d.adr.split(",")[0];
  $("resName").textContent = nom;
  $("agRef").textContent = d.ref;
  $("foot").textContent = `${d.adr} · ${CFG.chainName || CFG.network} (réseau de test)`;
  document.title = `${nom} · Assemblée générale`;
  ["viewCopro", "viewSyndic", "viewGuest"].forEach(v => $(v).classList.add("hidden"));
  if (st.isSyndic) renderSyndic(d);
  else if (st.isCopro || (d.mesTant > 0n)) renderCopro(d);
  else renderGuest(d);
  renderHistory(d);
  renderRepartition(d);
}

/* ---------- Vue copropriétaire ---------- */
function renderCopro(d) {
  const part = pct(d.mesTant, d.total);
  $("helloTitle").textContent = "Bonjour !";
  $("helloText").innerHTML = d.mesLots.length
    ? `Vous possédez <b>${d.mesLots.map(lotTxt).join(", ")}</b>, soit <b>${fmt(d.mesTant)} tantièmes</b> : ${part} % des voix de la résidence.`
    : "Vous êtes inscrit dans la résidence.";
  const v = $("viewCopro"); v.classList.remove("hidden");
  const o = d.open;
  if (!o) {
    v.innerHTML = `<div class="card"><span class="eyebrow calm">Rien à voter</span>
      <h2 class="question">Aucun vote en cours</h2>
      <p class="desc">Vous n'avez rien à faire pour le moment. Les prochaines questions apparaîtront ici dès que le syndic les ouvrira.</p></div>`;
    return;
  }
  if (d.voted) {
    const c = Number(d.monVote[0]);
    v.innerHTML = `<div class="card"><div class="done-box"><div class="done-ico">✓</div><div>
        <h2 style="margin:0 0 2px;font-size:22px">Merci, votre vote est enregistré</h2>
        <p class="desc" style="margin:0">Vous avez voté <b class="big-choice ${CHOIX_CLS[c]}" style="font-size:inherit">${CHOIX[c]}</b> sur « ${esc(o.titre)} » avec ${plural(d.monVote[1], "voix", "voix")}.</p></div></div>
      ${resultBlock(o, d)}
      <p class="note">Vos jetons de vote vous seront rendus automatiquement quand le syndic clôturera le vote.</p></div>`;
    return;
  }
  v.innerHTML = `<div class="card">
    <span class="eyebrow"><span class="live"></span>Un vote vous attend</span>
    <h2 class="question">${esc(o.titre)}</h2>
    ${o.description ? `<p class="desc">${esc(o.description)}</p>` : ""}
    <div class="rule"><span>ℹ️</span><span><b>${MAJ[o.majorite].court}.</b> ${MAJ[o.majorite].txt}</span></div>
    <div class="choices">
      ${CHOIX.map((c, i) => `<button class="choice ${CHOIX_CLS[i]}" data-choix="${i}" type="button"><span class="ico">${CHOIX_ICO[i]}</span>${c === "Abstention" ? "Je m'abstiens" : c}<small>${["J'approuve", "Je refuse", "Sans avis"][i]}</small></button>`).join("")}
    </div>
    <div class="weight"><span>🏠</span><span>Votre vote compte pour <b>${plural(d.bal, "voix", "voix")}</b> sur ${fmt(o.supply)}.</span></div>
  </div>`;
  v.querySelectorAll("[data-choix]").forEach(b => b.onclick = () => confirmVote(o, Number(b.dataset.choix)));
}

function confirmVote(o, choix) {
  const bal = st.data.bal;
  if (bal === 0n) return result(false, "Pas de voix disponibles", "Vous n'avez pas de jetons de vote en ce moment.");
  openSheet(`${head("Vous confirmez ?")}
    <p style="margin:0">Vous votez</p>
    <div class="big-choice ${CHOIX_CLS[choix]}">${CHOIX_ICO[choix]} ${CHOIX[choix]}</div>
    <p style="margin:6px 0 0">sur « <b>${esc(o.titre)}</b> », avec vos <b>${plural(bal, "voix", "voix")}</b>.</p>
    <p class="note">Un vote ne peut pas être modifié une fois confirmé. Vos jetons de vote sont mis de côté pendant le vote, puis vous sont rendus automatiquement à la clôture.</p>
    <div class="actions">
      <button class="btn block" id="okVote" type="button" autofocus>Confirmer mon vote</button>
      <button class="btn block quiet" data-close type="button">Changer mon choix</button>
    </div>`);
  $("okVote").onclick = () => voter(o, choix, bal);
}

async function voter(o, choix, bal) {
  const { token, ag } = st.c;
  const title = `Vote « ${CHOIX[choix]} »`;
  const hint = st.wallet === "local" ? "" : "Votre portefeuille va vous demander une signature, puis une confirmation.";
  // Voie 1 : permit EIP-2612 (une signature hors chaîne + une seule transaction). Invisible pour la personne.
  sheet.busy = true; progress(title, 0, hint);
  let sig = null, deadline;
  try {
    const [nonce, dom] = await Promise.all([token.nonces(st.me), token.eip712Domain()]);
    deadline = BigInt(Math.floor(Date.now() / 1000) + 3600);
    sig = ethers.Signature.from(await st.signer.signTypedData(
      { name: dom.name, version: dom.version, chainId: dom.chainId, verifyingContract: dom.verifyingContract },
      { Permit: [{ name: "owner", type: "address" }, { name: "spender", type: "address" }, { name: "value", type: "uint256" }, { name: "nonce", type: "uint256" }, { name: "deadline", type: "uint256" }] },
      { owner: st.me, spender: CFG.addresses.voting, value: bal, nonce, deadline }));
  } catch (e) {
    sheet.busy = false;
    if (errMsg(e).startsWith("Vous avez annulé")) return result(false, "Vote annulé", "Vous avez annulé dans votre portefeuille. Rien n'a été envoyé, vous pouvez revoter quand vous voulez.");
    log("Signature permit indisponible, repli sur autorisation + vote (" + errMsg(e) + ")");
  }
  sheet.busy = false;
  const merci = { done: "Merci, c'est voté !", doneText: `Votre vote « ${CHOIX[choix]} » compte pour ${plural(bal, "voix", "voix")}. Vos jetons vous seront rendus à la clôture.` };
  if (sig) return runTx(title, () => ag.voteWithPermit(o.id, choix, deadline, sig.v, sig.r, sig.s), merci);
  // Voie 2 (repli) : autorisation de dépôt puis vote
  const allowance = await token.allowance(st.me, CFG.addresses.voting);
  const fns = allowance < bal ? [() => token.approve(CFG.addresses.voting, bal), () => ag.vote(o.id, choix)] : [() => ag.vote(o.id, choix)];
  return runTx(title, fns, { ...merci, hint });
}

/* ---------- Résultats ---------- */
function resultBlock(o, d, compact = false) {
  const exprimes = o.pour + o.contre + o.abst;
  const t = o.supply > 0n ? o.supply : 1n;
  const w = v => (Number(v) * 100 / Number(t)).toFixed(2);
  const plafond = o.statut === "EnCours" && d.depots > exprimes
    ? `<p class="note">⚖ ${fmt(d.depots)} jetons déposés, ${fmt(exprimes)} voix retenues : plafonnement de l'art. 22 (un copropriétaire ne peut pas peser plus que tous les autres réunis).</p>` : "";
  return `<div class="bar" role="img" aria-label="Pour ${o.pour}, Contre ${o.contre}, Abstention ${o.abst} sur ${o.supply}">
      <span style="width:${w(o.pour)}%;background:var(--pour)"></span><span style="width:${w(o.contre)}%;background:var(--contre)"></span><span style="width:${w(o.abst)}%;background:var(--abst)"></span></div>
    <div class="legend">
      <span><i class="dot" style="background:var(--pour)"></i>Pour <b>${fmt(o.pour)}</b></span>
      <span><i class="dot" style="background:var(--contre)"></i>Contre <b>${fmt(o.contre)}</b></span>
      <span><i class="dot" style="background:var(--abst)"></i>Abstention <b>${fmt(o.abst)}</b></span>
      <span>sur ${fmt(o.supply)} voix</span>
    </div>
    ${compact ? "" : `<p class="note">Par personnes : ${o.tetes[0]} pour, ${o.tetes[1]} contre, ${o.tetes[2]} abstention, sur ${o.tetes[3]} copropriétaires.</p>`}
    ${plafond}`;
}
// Résultat si l'on clôturait maintenant (même règle que le contrat, _resultat)
function verdict(o) {
  const pour = Number(o.pour), contre = Number(o.contre), total = Number(o.supply);
  if (pour + contre === 0) return "Cloturee";
  if (o.majorite === 0) return pour > contre ? "Approuvee" : "Rejetee";
  if (o.majorite === 1) return pour * 2 > total ? "Approuvee" : "Rejetee";
  return Number(o.tetes[0]) * 2 > Number(o.tetes[3]) && pour * 3 >= total * 2 ? "Approuvee" : "Rejetee";
}

function renderHistory(d) {
  const past = d.resolutions.filter(r => r.statut !== "EnCours").reverse();
  $("historySection").classList.toggle("hidden", !past.length && !(d.open && !st.isCopro && !st.isSyndic));
  const box = $("history"); box.innerHTML = "";
  const list = (!st.isCopro && !st.isSyndic && d.open) ? [d.open, ...past] : past;
  for (const r of list) {
    const el = document.createElement("div"); el.className = "card hist";
    el.innerHTML = `<div class="hist-head"><h3>${esc(r.titre)}</h3><span class="badge ${r.statut}">${STATUT_LABEL[r.statut]}</span></div>
      <div class="note" style="margin-top:4px">${MAJ[r.majorite].court} (${MAJ[r.majorite].article}) · ${plural(r.nbVotants, "votant")}</div>
      ${resultBlock(r, d, true)}
      ${r.statut !== "EnCours" && r.restitues < r.nbVotants ? `<p class="note">Voix rendues à ${r.restitues} votants sur ${r.nbVotants}.</p>` : ""}`;
    box.append(el);
  }
}

/* ---------- Vue visiteur ---------- */
function renderGuest(d) {
  $("helloTitle").textContent = "Bienvenue";
  $("helloText").innerHTML = st.me
    ? "Ce portefeuille n'est pas inscrit dans la résidence. Vous pouvez consulter les décisions. Pour voter, demandez à votre syndic de vous inscrire."
    : "Vous consultez les décisions de la résidence. Tout le monde peut les vérifier, un notaire par exemple. Pour voter, connectez votre portefeuille.";
  const v = $("viewGuest"); v.classList.toggle("hidden", !!st.me);
  v.innerHTML = st.me ? "" : `<div class="card"><button class="btn block" id="guestConnect" type="button">Me connecter pour voter</button></div>`;
  $("guestConnect")?.addEventListener("click", connectMetamask);
}

/* ---------- Vue syndic ---------- */
function renderSyndic(d) {
  const nbCopro = d.rep[0].length;
  $("helloTitle").textContent = "Bonjour, vous êtes le syndic";
  $("helloText").innerHTML = `<b>${plural(nbCopro, "copropriétaire")}</b>, <b>${plural(d.lots.filter(l => l.actif).length, "lot")}</b>, <b>${fmt(d.total)} tantièmes</b>${d.fige ? "" : " (pas encore figés)"}.`;
  $("viewSyndic").classList.remove("hidden");
  const o = d.open, now = $("syndicNow");
  if (o) {
    const v = verdict(o);
    now.innerHTML = `<div class="card">
      <span class="eyebrow"><span class="live"></span>Vote en cours</span>
      <h2 class="question">${esc(o.titre)}</h2>
      <div class="stats">
        <div class="stat"><div class="k">Ont voté</div><div class="v">${o.nbVotants} / ${o.tetes[3]}</div></div>
        <div class="stat"><div class="k">Voix exprimées</div><div class="v">${pct(o.pour + o.contre + o.abst, o.supply)} %</div></div>
        <div class="stat"><div class="k">Si vous clôturez maintenant</div><div class="v"><span class="badge ${v}">${STATUT_LABEL[v]}</span></div></div>
      </div>
      ${resultBlock(o, d)}
      <div class="note">${MAJ[o.majorite].court} (${MAJ[o.majorite].article}) : ${MAJ[o.majorite].txt}</div>
      <div class="actions"><button class="btn block" id="btnClose" type="button">Clôturer le vote</button></div></div>`;
    $("btnClose").onclick = () => confirmClose(o);
  } else {
    const leftover = d.resolutions.find(r => r.statut !== "EnCours" && r.restitues < r.nbVotants);
    now.innerHTML = leftover
      ? `<div class="card"><span class="eyebrow">À terminer</span><h2 class="question">Rendre les voix restantes</h2>
         <p class="desc">« ${esc(leftover.titre)} » est clos, mais ${leftover.nbVotants - leftover.restitues} votants attendent encore leurs jetons.</p>
         <button class="btn block" id="btnRest" type="button">Rendre les jetons</button></div>`
      : `<div class="card"><span class="eyebrow calm">Tout est calme</span><h2 class="question">Aucun vote en cours</h2>
         <p class="desc">Ouvrez un vote quand une question doit être tranchée par la résidence.</p>
         <button class="btn block" id="btnOpenVote" type="button">Ouvrir un vote</button></div>`;
    $("btnRest")?.addEventListener("click", () => runTx("Restitution des jetons", () => st.c.ag.restituer(leftover.id, 250), { done: "Jetons rendus", doneText: "Les votants ont récupéré leurs voix." }));
    $("btnOpenVote")?.addEventListener("click", formVote);
  }
  $("tileVote").disabled = !!o;
  $("tileVoteText").textContent = o ? "Un vote est déjà ouvert : clôturez-le d'abord" : "Poser une question à la résidence";
  $("tileFiger").classList.toggle("hidden", d.fige);
  $("tileVente").disabled = !d.lots.some(l => l.actif);
}

function confirmClose(o) {
  const v = verdict(o);
  openSheet(`${head("Clôturer le vote ?", esc(o.titre))}
    <div class="recap">Résultat définitif : <span class="badge ${v}">${STATUT_LABEL[v]}</span><br>
    ${fmt(o.pour)} voix Pour, ${fmt(o.contre)} Contre, ${fmt(o.abst)} Abstention. ${o.nbVotants} votants sur ${o.tetes[3]}.</div>
    <p class="note">Le résultat sera inscrit au registre et ne pourra plus changer. Les jetons sont rendus automatiquement aux ${o.nbVotants} votants.</p>
    <div class="actions"><button class="btn block" id="okClose" type="button" autofocus>Clôturer et rendre les jetons</button>
    <button class="btn block quiet" data-close type="button">Pas encore</button></div>`);
  $("okClose").onclick = () => runTx("Clôture du vote", () => st.c.ag.closeResolution(o.id),
    { done: `Vote clos : ${STATUT_LABEL[v].toLowerCase()}`, doneText: "Le résultat est inscrit au registre et les jetons ont été rendus aux votants." });
}

// Liste des adresses connues, pour ne pas avoir à recopier un 0x… à la main
function addrList() {
  const known = new Map();
  for (const [a, n] of Object.entries(st.names)) known.set(a, n);
  for (const a of st.data.rep[0]) if (!known.has(a.toLowerCase())) known.set(a.toLowerCase(), short(a));
  return `<datalist id="knownAddr">${[...known].map(([a, n]) => `<option value="${ethers.getAddress(a)}">${esc(n)}</option>`).join("")}</datalist>`;
}
const addrHint = "Collez l'adresse du portefeuille (0x…) ou choisissez dans la liste.";

function formVote() {
  openSheet(`${head("Ouvrir un vote", "Les copropriétaires verront la question dès son ouverture.")}
    <form class="stack" id="fVote">
      <label class="field">Quelle question posez-vous ?<input id="vTitre" required maxlength="120" placeholder="Ex. Ravalement de la façade sur rue" autofocus></label>
      <label class="field">Quelques détails <span class="hint">Facultatif : devis, montant, calendrier…</span><textarea id="vDesc" rows="3" placeholder="Ex. Devis de l'entreprise Martin, 84 000 €, travaux au printemps."></textarea></label>
      <div class="field" style="display:flex;flex-direction:column;gap:8px"><b>Comment la décision est prise</b>
        ${MAJ.map((m, i) => `<label class="radio-card"><input type="radio" name="maj" value="${i}" ${i ? "" : "checked"}><span><b>${m.court} <span class="muted small">${m.article}</span></b><span class="muted small">${m.txt}</span></span></label>`).join("")}
      </div>
      <button class="btn block">Ouvrir le vote</button>
    </form>`);
  $("fVote").onsubmit = e => {
    e.preventDefault();
    const titre = $("vTitre").value.trim(), desc = $("vDesc").value.trim(), maj = Number(new FormData(e.target).get("maj"));
    runTx("Ouverture du vote", () => st.c.ag.createResolutionWithMajority(titre, desc, maj),
      { done: "Le vote est ouvert", doneText: `« ${esc(titre)} » est visible par tous les copropriétaires. Ils peuvent voter dès maintenant.` });
  };
}

function formLot() {
  const d = st.data;
  openSheet(`${head("Ajouter un lot", d.fige ? "Le lot arrive avec ses tantièmes ; le propriétaire reçoit ses voix tout de suite." : "Les tantièmes seront calculés quand vous figerez la répartition.")}
    <form class="stack" id="fLot">
      <label class="field">À qui appartient ce lot ?<input id="lAddr" list="knownAddr" required placeholder="0x…" autocomplete="off" autofocus><span class="hint">${addrHint}</span></label>
      ${addrList()}
      <div class="field" style="display:flex;flex-direction:column;gap:8px"><b>Type de lot</b>
        <div class="chips">${TYPES_LOT.map((t, i) => `<label class="chip"><input type="radio" name="type" value="${i}" ${i === 1 ? "checked" : ""}><span>${t}</span></label>`).join("")}</div></div>
      <div class="row">
        <label class="field">Surface (m²)<input id="lSurf" type="number" min="1" required value="48" inputmode="numeric"></label>
        ${d.fige ? `<label class="field">Tantièmes<input id="lTant" type="number" min="1" required inputmode="numeric"></label>` : ""}
      </div>
      <div class="recap" id="lRecap"></div>
      <button class="btn block">Ajouter le lot</button>
    </form>`);
  const f = $("fLot");
  let touched = false;
  const upd = () => {
    const type = Number(new FormData(f).get("type")), surf = Number($("lSurf").value) || 0;
    const sug = suggestTantiemes(type, surf);
    if (d.fige && !touched) $("lTant").value = sug || "";
    const t = d.fige ? Number($("lTant").value) || 0 : 0;
    const a = $("lAddr").value.trim();
    const qui = ethers.isAddress(a) ? `<b>${esc(nameOf(a))}</b>` : "ce propriétaire";
    $("lRecap").innerHTML = d.fige
      ? `Ce ${TYPES_LOT[type]} de ${surf} m² donnera <b>${fmt(t)} voix</b> à ${qui}, soit ${pct(t, d.total + BigInt(t))} % de la résidence après l'ajout.${sug ? `<br><span class="muted small">Suggestion d'après la surface et le barème : ${sug}. Reprenez la valeur de l'état descriptif de division si vous l'avez.</span>` : ""}`
      : `Un ${TYPES_LOT[type]} de ${surf} m² sera inscrit au nom de ${qui}.`;
  };
  f.oninput = e => { if (e.target.id === "lTant") touched = true; upd(); };
  upd();
  f.onsubmit = e => {
    e.preventDefault();
    const a = $("lAddr").value.trim(), type = Number(new FormData(f).get("type")), surf = Number($("lSurf").value);
    if (!ethers.isAddress(a)) return fieldError("lAddr", "Cette adresse de portefeuille n'est pas valide (elle commence par 0x et compte 42 caractères).");
    const label = `${TYPES_LOT[type]} de ${surf} m²`;
    if (d.fige) {
      const t = Number($("lTant").value);
      runTx("Ajout du lot", () => st.c.wl.addLotAvecTantiemes(a, type, surf, t), { done: "Lot ajouté", doneText: `${label} au nom de ${esc(nameOf(a))}, avec ${plural(t, "voix", "voix")}.` });
    } else runTx("Ajout du lot", () => st.c.wl.addLot(a, type, surf, 100), { done: "Lot ajouté", doneText: `${label} au nom de ${esc(nameOf(a))}. Pensez à figer les tantièmes une fois tous les lots saisis.` });
  };
}
// Suggestion : même rapport tantièmes / surface pondérée que les lots calculés existants
function suggestTantiemes(type, surf) {
  const d = st.data;
  const sp = l => Number(l.surfaceM2) * Number(d.bareme[Number(l.typeLot)]) * Number(l.coefSituation);
  const calc = d.lots.filter(l => l.actif && !l.importe && Number(l.tantiemes) > 0);
  const totSP = calc.reduce((s, l) => s + sp(l), 0), totT = calc.reduce((s, l) => s + Number(l.tantiemes), 0);
  if (!totSP || !surf) return 0;
  return Math.max(1, Math.round(surf * Number(d.bareme[type]) * 100 * totT / totSP));
}
function fieldError(id, msg) { const el = $(id); el.setCustomValidity(msg); el.reportValidity(); el.oninput = () => el.setCustomValidity(""); }

function formVente() {
  const d = st.data;
  const lots = d.lots.filter(l => l.actif);
  openSheet(`${head("Enregistrer une vente", "Le lot, ses tantièmes et ses voix passent au nouveau propriétaire.")}
    <form class="stack" id="fVente">
      <label class="field">Quel lot est vendu ?<select id="sLot" autofocus>${lots.map(l => `<option value="${l.id}">Lot ${l.id} · ${lotTxt(l)} · ${esc(nameOf(l.proprietaire))}</option>`).join("")}</select></label>
      <label class="field">Nouveau propriétaire<input id="sAddr" list="knownAddr" required placeholder="0x…" autocomplete="off"><span class="hint">${addrHint}</span></label>
      ${addrList()}
      <div class="recap" id="sRecap"></div>
      <div class="warnbox hidden" id="sWarn"></div>
      <button class="btn block" id="sGo">Enregistrer la vente</button>
    </form>`);
  const f = $("fVente");
  const upd = async () => {
    const l = lots.find(x => x.id === Number($("sLot").value));
    const a = $("sAddr").value.trim();
    $("sRecap").innerHTML = `Les <b>${fmt(l.tantiemes)} voix</b> du ${lotTxt(l)} passeront de <b>${esc(nameOf(l.proprietaire))}</b> à <b>${ethers.isAddress(a) ? esc(nameOf(a)) : "l'acheteur"}</b>.`;
    // Un vendeur qui a voté sur la question ouverte ne peut pas vendre avant la clôture : on le dit avant d'essayer
    const bloque = d.open && await st.c.ag.hasVoted(d.open.id, l.proprietaire);
    $("sWarn").classList.toggle("hidden", !bloque);
    $("sWarn").textContent = bloque ? `${nameOf(l.proprietaire)} a voté sur « ${d.open.titre} ». La vente pourra être enregistrée après la clôture de ce vote.` : "";
    $("sGo").disabled = !!bloque;
  };
  f.oninput = upd; f.onchange = upd; upd();
  f.onsubmit = e => {
    e.preventDefault();
    const id = Number($("sLot").value), a = $("sAddr").value.trim();
    if (!ethers.isAddress(a)) return fieldError("sAddr", "Cette adresse de portefeuille n'est pas valide (elle commence par 0x et compte 42 caractères).");
    const l = lots.find(x => x.id === id);
    if (a.toLowerCase() === l.proprietaire.toLowerCase()) return fieldError("sAddr", "L'acheteur est déjà le propriétaire de ce lot.");
    runTx("Enregistrement de la vente", () => st.c.wl.transferLot(id, a),
      { done: "Vente enregistrée", doneText: `Le lot ${id} (${lotTxt(l)}) appartient maintenant à ${esc(nameOf(a))}, avec ses ${fmt(l.tantiemes)} voix.` });
  };
}

async function formFiger() {
  openSheet(`${head("Figer les tantièmes", "Chaque lot reçoit sa part, au prorata de sa surface pondérée. Cette étape ne se fait qu'une fois.")}
    <form class="stack" id="fFiger">
      <label class="field">Nombre total de tantièmes <span class="hint">1 000 pour des millièmes, 10 000 pour des dix-millièmes.</span><input id="fBase" type="number" min="1" value="1000" required></label>
      <div class="recap" id="fPrev">Calcul de l'aperçu…</div>
      <div class="warnbox">Une fois figés, les tantièmes ne peuvent plus être recalculés. Les nouveaux lots arriveront avec leurs propres tantièmes.</div>
      <button class="btn block">Figer définitivement</button>
    </form>`);
  const prev = async () => {
    try {
      const [t] = await st.c.wl.simulerTantiemes(Number($("fBase").value) || 1);
      const lots = st.data.lots;
      $("fPrev").innerHTML = lots.length ? `<b>Aperçu</b><br>` + lots.map((l, i) => l.actif && !l.importe ? `Lot ${l.id} · ${lotTxt(l)} · ${esc(nameOf(l.proprietaire))} : <b>${fmt(t[i])}</b>` : "").filter(Boolean).join("<br>") : "Aucun lot saisi pour le moment.";
    } catch (e) { $("fPrev").textContent = errMsg(e); }
  };
  $("fBase").oninput = prev; prev();
  $("fFiger").onsubmit = e => { e.preventDefault(); const b = $("fBase").value; runTx("Figeage des tantièmes", () => st.c.wl.figerTantiemes(b), { done: "Tantièmes figés", doneText: "Chaque copropriétaire a reçu ses jetons de vote." }); };
}

$("tileVote").onclick = formVote;
$("tileLot").onclick = formLot;
$("tileVente").onclick = formVente;
$("tileFiger").onclick = formFiger;

/* ---------- Traçabilité : wallet ↔ lots ↔ tantièmes ↔ part ↔ voix ↔ jetons ---------- */
function renderRepartition(d) {
  const [comptes, tants, milliemes, poids] = d.rep;
  const actifs = d.lots.filter(l => l.actif);
  $("repSummary").textContent = `${plural(comptes.length, "propriétaire")} · ${plural(actifs.length, "lot")} · ${fmt(d.total)} tantièmes`;
  $("repRegle").textContent = `Règle : tantièmes = part de la surface pondérée (surface × coef. du type × coef. de situation), sur une base de ${d.base || d.total}${d.fige ? ", figés" : ""}. 1 tantième = ${d.taux} jeton = ${d.taux} voix.`;
  const maxPct = Math.max(1, ...tants.map(Number)) * 100 / Math.max(1, Number(d.total));
  const order = comptes.map((a, i) => i).sort((x, y) => Number(tants[y] - tants[x]));
  const tb = $("repList"); tb.innerHTML = "";
  for (const i of order) {
    const a = comptes[i], p = Number(tants[i]) * 100 / Math.max(1, Number(d.total));
    const sesLots = actifs.filter(l => l.proprietaire.toLowerCase() === a.toLowerCase());
    const tr = document.createElement("tr"); if (isMe(a)) tr.className = "moi";
    tr.innerHTML = `<td title="${a}">${esc(nameOf(a))}${isMe(a) ? " (vous)" : ""}<div class="mono muted">${short(a)}</div></td>
      <td>${sesLots.map(l => `<span class="lot">Lot ${l.id} · ${lotTxt(l)}</span>`).join("")}</td>
      <td class="num"><b>${tants[i]}</b></td>
      <td><div class="qp"><div class="track"><div class="fill" style="width:${(p / maxPct * 100).toFixed(0)}%"></div></div>${milliemes[i]} ‰ · ${p.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %</div></td>
      <td class="num">${poids[i]}</td><td class="num">${d.soldes[i]}</td>`;
    tb.append(tr);
  }
  if (!comptes.length) tb.innerHTML = '<tr><td colspan="6" class="muted">Aucun lot enregistré.</td></tr>';
  const parType = {};
  for (const l of actifs) { const t = Number(l.typeLot); (parType[t] ||= { n: 0, tot: 0n, vals: new Set() }); parType[t].n++; parType[t].tot += l.tantiemes; parType[t].vals.add(l.tantiemes.toString()); }
  $("typeList").innerHTML = Object.keys(parType).map(Number).sort((a, b) => b - a).map(t => { const p = parType[t];
    return `<tr><td>${TYPES_LOT[t]}</td><td class="num">${d.bareme[t]} %</td><td class="num">${p.n}</td><td class="num">${[...p.vals].join(" / ")}</td><td class="num">${p.tot}</td></tr>`; }).join("");
}
function renderAdresses() {
  const link = a => CFG.explorer ? `<a href="${CFG.explorer}/address/${a}" target="_blank" rel="noopener" class="mono">${a}</a>` : `<span class="mono">${a}</span>`;
  $("adresses").innerHTML = `Réseau ${esc(CFG.chainName || CFG.network)} (chainId ${CFG.chainId}) · Registre ${link(CFG.addresses.whitelist)} · Jeton ${link(CFG.addresses.token)} · Vote ${link(CFG.addresses.voting)}`;
}

$("btnConnect").onclick = () => connectMetamask();
if (!CFG) { $("helloTitle").textContent = "Configuration manquante"; $("helloText").textContent = "config.js est absent : lancez d'abord scripts/sync-config.js."; }
else { IFACES = Object.values(CFG.abis).map(a => new ethers.Interface(a)); init(); }
