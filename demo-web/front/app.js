/* Démo web AG de copropriété — ethers v6, sans framework.
 * L'interface des contrats (adresses + ABI) vient de config.js, généré par scripts/deploy.js. */
const { ethers } = window;
const CFG = window.AG_CONFIG;
const STATUTS = ["EnCours", "Approuvee", "Rejetee", "Cloturee"];
const STATUT_LABEL = { EnCours: "En cours", Approuvee: "Approuvée", Rejetee: "Rejetée", Cloturee: "Clôturée" };
const CHOIX = ["Pour", "Contre", "Abstention"];
const MAJORITES = ["Art. 24 · majorité simple des exprimés", "Art. 25 · majorité absolue des tantièmes", "Art. 26 · 2/3 des tantièmes"];
const TYPES_LOT = ["T1", "T2", "T3", "T4", "T5", "Commerce", "Parking", "Cave", "Autre"];
// Noms des comptes locaux : Syndic (#0), puis un nom par lot de la résidence de démo, puis des acquéreurs libres
function localName(i) {
  if (i === 0) return "Syndic";
  const l = CFG.residence?.lots?.find(x => x.compte === i);
  return l ? `Copropriétaire #${i} · ${l.type} ${l.surfaceM2} m²` : `Compte #${i} · acquéreur possible`;
}

const $ = id => document.getElementById(id);
const short = a => a.slice(0, 6) + "…" + a.slice(-4);
const st = { readProvider: null, signer: null, me: null, c: {}, isSyndic: false, isCopro: false, names: {} };

function toast(msg, err = false) {
  const t = $("toast"); t.textContent = msg; t.className = "toast" + (err ? " err" : "");
  clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.add("hidden"), 4000);
}
function log(msg, txHash) {
  const li = document.createElement("li"); li.textContent = new Date().toLocaleTimeString("fr-FR") + " · " + msg;
  if (txHash && CFG.explorer) { const a = document.createElement("a"); a.href = `${CFG.explorer}/tx/${txHash}`; a.target = "_blank"; a.rel = "noopener"; a.textContent = " voir sur l'explorateur ↗"; li.append(a); }
  $("log").prepend(li);
}
// Les contrats renvoient des custom errors : on les décode avec les 3 ABI (une erreur du jeton peut remonter via le contrat de vote).
const ERREURS = {
  PasSyndic: "Action réservée au syndic", PasCoproprietaire: "Adresse non inscrite comme copropriétaire",
  DejaVote: "Vous avez déjà voté sur cette résolution", AucunJeton: "Aucun jeton à déposer",
  NonWhitelisted: "Destinataire absent de la whitelist", TransfertNonAutorise: "Transfert de jetons non autorisé",
  ResolutionDejaOuverte: "Une résolution est déjà ouverte : clôturez-la d'abord", ResolutionNonOuverte: "Résolution déjà clôturée",
  ResolutionInconnue: "Résolution inconnue", DejaInscrit: "Adresse déjà inscrite", NonInscrit: "Adresse non inscrite",
  TantiemesNuls: "Les tantièmes doivent être > 0", AdresseNulle: "Adresse nulle", DepasseTantiemes: "Dépasse les tantièmes attribués",
  JetonsEnCoursDeVote: "Jetons déposés sur un vote en cours", RestitutionDejaTerminee: "Restitution déjà terminée",
  ChoixInvalide: "Choix de vote invalide", LotInactif: "Lot inactif", EtatDejaFige: "Tantièmes déjà figés", TantiemesFiges: "Tantièmes déjà figés", SurfaceNulle: "Surface nulle", LotInconnu: "Lot inconnu",
};
let IFACES = [];
function errMsg(e) {
  const data = e?.data || e?.info?.error?.data || e?.error?.data;
  if (typeof data === "string" && data.length >= 10) for (const i of IFACES) {
    try { const d = i.parseError(data); if (d) return ERREURS[d.name] || d.name; } catch {}
  }
  return e?.revert?.name && (ERREURS[e.revert.name] || e.revert.name) || e?.shortMessage || e?.info?.error?.message || e?.message || String(e);
}
const nameOf = a => st.names[a.toLowerCase()] || short(a);

function contracts(runner) {
  return {
    wl: new ethers.Contract(CFG.addresses.whitelist, CFG.abis.whitelist, runner),
    token: new ethers.Contract(CFG.addresses.token, CFG.abis.token, runner),
    ag: new ethers.Contract(CFG.addresses.voting, CFG.abis.voting, runner),
  };
}

async function send(label, fn) {
  try {
    toast(label + "… signature en attente");
    const tx = await fn(); toast(label + "… en cours de minage");
    const r = await tx.wait();
    log(`${label} ✔ (bloc ${r.blockNumber}, gas ${r.gasUsed})`, r.hash); toast(label + " ✔");
    await refresh(); return true;
  } catch (e) { const m = errMsg(e); log(`${label} ✘ ${m}`); toast(m, true); return false; }
}

/* ---------- Connexion ---------- */
async function init() {
  st.readProvider = new ethers.JsonRpcProvider(CFG.rpcUrl, CFG.chainId, { staticNetwork: true });
  $("netBadge").textContent = CFG.chainName || CFG.network;
  renderAdresses();
  if (![31337, 421614].includes(CFG.chainId)) return toast(`chainId ${CFG.chainId} non autorisé : démo testnet uniquement`, true);
  // Noms lisibles des wallets de démo (sur testnet : adresses DEMO_WALLETS, un wallet peut avoir plusieurs lots)
  if (!CFG.localAccounts) [...new Set((CFG.residence?.lots || []).map(l => l.address.toLowerCase()))].forEach((a, i) => st.names[a] = `Copropriétaire ${String.fromCharCode(65 + i)}`);
  const sel = $("accountSelect");
  if (!CFG.localAccounts) {
    // Testnet : lecture publique sans wallet (audit par un copropriétaire ou un notaire), MetaMask pour agir
    sel.classList.add("hidden");
    st.c = contracts(st.readProvider);
    log(`Lecture seule sur ${CFG.chainName || CFG.network}. Connectez MetaMask pour voter ou administrer.`);
    return refresh().catch(e => toast("Lecture impossible : " + errMsg(e), true));
  }
  try {
    const nLots = CFG.residence?.lots?.length || 3;
    const accts = (await st.readProvider.send("eth_accounts", [])).slice(0, nLots + 3);
    accts.forEach((a, i) => { st.names[a.toLowerCase()] = i ? `Copropriétaire #${i}` : "Syndic"; sel.add(new Option(`${localName(i)} · ${short(a)}`, a)); });
    sel.onchange = () => useLocal(sel.value);
    if (accts.length) await useLocal(accts[0]);
  } catch (e) { sel.classList.add("hidden"); toast("Nœud local injoignable (" + CFG.rpcUrl + "). Utilisez MetaMask.", true); }
}
async function useLocal(addr) { await setSigner(await st.readProvider.getSigner(addr)); }

// Détection du wallet : EIP-6963 (MetaMask s'annonce), sinon window.ethereum (injection parfois tardive)
async function findProvider() {
  let found = null;
  const onAnnounce = ev => {
    const { info, provider } = ev.detail || {};
    if (provider && (!found || info?.rdns === "io.metamask")) found = provider;
  };
  window.addEventListener("eip6963:announceProvider", onAnnounce);
  window.dispatchEvent(new Event("eip6963:requestProvider"));
  for (let i = 0; i < 10 && !found && !window.ethereum; i++) await new Promise(r => setTimeout(r, 100));
  window.removeEventListener("eip6963:announceProvider", onAnnounce);
  return found || window.ethereum?.providers?.find(p => p.isMetaMask) || window.ethereum || null;
}

// Bascule MetaMask sur le bon réseau, et l'ajoute s'il est inconnu (erreur 4902)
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
  if (!eth) return toast("MetaMask introuvable : ouvrez cette page dans Chrome/Edge/Firefox avec l'extension MetaMask (pas dans le navigateur intégré de VS Code)", true);
  try {
    await eth.request({ method: "eth_requestAccounts" });
    await ensureChain(eth);
    const bp = new ethers.BrowserProvider(eth);
    $("accountSelect").classList.add("hidden");
    $("btnMetamask").textContent = "MetaMask connecté";
    await setSigner(await bp.getSigner());
    eth.on?.("accountsChanged", async () => setSigner(await new ethers.BrowserProvider(eth).getSigner()));
    eth.on?.("chainChanged", () => location.reload());
  } catch (e) { toast(e.code === 4001 ? "Connexion refusée dans MetaMask" : "Connexion MetaMask impossible : " + errMsg(e), true); }
}

async function setSigner(signer) {
  st.signer = signer; st.me = await signer.getAddress(); st.c = contracts(signer);
  log("Connecté : " + nameOf(st.me));
  await refresh();
}

/* ---------- Lecture et rendu ---------- */
async function refresh() {
  const { wl, token, ag } = st.c;
  if (!st.me) { // lecture seule
    const [supply, imm, adr, ref] = await Promise.all([wl.totalTantiemes(), wl.immatriculation(), wl.adresseBien(), ag.referenceAG()]);
    $("coproInfo").textContent = `${ref} · ${adr} · Immatriculation ${imm}`;
    $("meAddr").textContent = "Aucun wallet connecté"; $("meRoles").innerHTML = '<span class="badge">Lecture seule</span>';
    $("totalSupply").textContent = supply.toString();
    await renderRepartition(); await renderResolutions(); return;
  }
  // Les rôles SYNDIC_ROLE / COPROPRIETAIRE_ROLE sont portés par le registre CoproWhitelist
  const COPRO = await wl.COPROPRIETAIRE_ROLE();
  const [isSyndic, isCopro, bal, supply, imm, adr, ref, enCours, fiche] = await Promise.all([
    wl.isSyndic(st.me), wl.hasRole(COPRO, st.me), token.balanceOf(st.me), wl.totalTantiemes(),
    wl.immatriculation(), wl.adresseBien(), ag.referenceAG(), ag.resolutionEnCours(), wl.getCoproprietaire(st.me)]);
  $("meTant").textContent = fiche[1].toString();
  $("meLots").textContent = fiche[0].length ? fiche[0].map(l => `${TYPES_LOT[Number(l.typeLot)]} ${l.surfaceM2} m²`).join(", ") + ` · ${(Number(fiche[1]) * 100 / Number(supply || 1n)).toFixed(1)} % de la copropriété` : "Aucun lot";
  Object.assign(st, { isSyndic, isCopro });
  const open = enCours[0];
  $("formResolution").querySelector("button").disabled = open;
  $("resOpenNote").classList.toggle("hidden", !open);
  if (open) $("resOpenNote").textContent = `La résolution #${enCours[1]} est ouverte : une seule à la fois, clôturez-la avant d'en créer une autre.`;
  $("coproInfo").textContent = `${ref} · ${adr} · Immatriculation ${imm}`;
  await renderRepartition();
  $("meAddr").textContent = st.me;
  $("meRoles").innerHTML = (isSyndic ? '<span class="badge syndic">Syndic</span>' : "") +
    (isCopro ? '<span class="badge copro">Copropriétaire</span>' : "") +
    (!isSyndic && !isCopro ? '<span class="badge">Non inscrit</span>' : "");
  $("meBalance").textContent = bal.toString();
  $("totalSupply").textContent = supply.toString();
  $("syndicPanel").classList.toggle("hidden", !isSyndic);

  await renderResolutions(supply);
}

// Tableau wallet ↔ lots ↔ tantièmes ↔ quote-part ↔ poids de vote (Traçabilité et métriques)
async function renderRepartition() {
  const { wl, token } = st.c;
  const [rep, nLots, bareme, taux, base, fige, total] = await Promise.all([
    wl.getRepartition(), wl.lotCount(), wl.getBareme(), token.tauxJetonParTantieme(), wl.baseTantiemes(), wl.etatFige(), wl.totalTantiemes()]);
  const lots = await Promise.all([...Array(Number(nLots)).keys()].map(async id => ({ id, ...(await wl.getLot(id)).toObject() })));
  const [comptes, tants, milliemes, poids] = rep;
  const soldes = await Promise.all(comptes.map(a => token.balanceOf(a)));
  $("repSummary").textContent = `${comptes.length} copropriétaires · ${lots.filter(l => l.actif).length} lots · ${total} tantièmes`;
  $("repRegle").textContent = `Règle : tantièmes = part de la surface pondérée (surface × coef. du type × coef. de situation), répartis sur une base de ${base || total}${fige ? ", figés" : ""}. 1 tantième = ${taux} jeton(s) = ${taux} voix.`;
  const maxPct = Math.max(1, ...tants.map(t => Number(t))) * 100 / Number(total || 1n);
  const order = comptes.map((a, i) => i).sort((x, y) => Number(tants[y] - tants[x]));
  const tb = $("repList"); tb.innerHTML = "";
  for (const i of order) {
    const a = comptes[i], mine = !!st.me && a.toLowerCase() === st.me.toLowerCase();
    const sesLots = lots.filter(l => l.actif && l.proprietaire.toLowerCase() === a.toLowerCase());
    const pct = Number(tants[i]) * 100 / Number(total || 1n);
    const tr = document.createElement("tr"); if (mine) tr.className = "moi";
    tr.innerHTML = `<td title="${a}">${st.names[a.toLowerCase()] ? esc(nameOf(a)) + `<div class="mono muted">${short(a)}</div>` : `<span class="mono">${short(a)}</span>`}</td>
      <td>${sesLots.map(l => `<span class="lot">Lot ${l.id} · ${TYPES_LOT[Number(l.typeLot)]} ${l.surfaceM2} m²</span>`).join("")}</td>
      <td class="num"><b>${tants[i]}</b></td>
      <td><div class="qp"><div class="track"><div class="fill" style="width:${(pct / maxPct * 100).toFixed(0)}%"></div></div>${milliemes[i]}‰ · ${pct.toFixed(1)} %</div></td>
      <td class="num">${poids[i]}</td><td class="num">${soldes[i]}</td>`;
    tb.append(tr);
  }
  if (!comptes.length) tb.innerHTML = '<tr><td colspan="6" class="muted">Aucun lot enregistré.</td></tr>';
  // Agrégat par type de lot : montre que les grands lots pèsent plus
  const parType = {};
  for (const l of lots.filter(l => l.actif)) { const t = Number(l.typeLot); (parType[t] ||= { n: 0, tot: 0n, vals: new Set() }); parType[t].n++; parType[t].tot += l.tantiemes; parType[t].vals.add(l.tantiemes.toString()); }
  const tt = $("typeList"); tt.innerHTML = "";
  for (const t of Object.keys(parType).map(Number).sort((a, b) => b - a)) {
    const p = parType[t];
    tt.insertAdjacentHTML("beforeend", `<tr><td>${TYPES_LOT[t]}</td><td class="num">${bareme[t]} %</td><td class="num">${p.n}</td><td class="num">${[...p.vals].join(" / ")}</td><td class="num">${p.tot}</td></tr>`);
  }
  // Panneau syndic : avant figeage, on saisit les lots par surface puis on fige ; après, tantièmes saisis directement
  st.fige = fige;
  $("lotTant").classList.toggle("hidden", !fige); $("lotTant").required = fige;
  $("figerBox").classList.toggle("hidden", fige);
  $("lotNote").textContent = fige
    ? "Tantièmes figés : un nouveau lot arrive avec des tantièmes déjà fixés (addLotAvecTantiemes). Le wallet est whitelisté et reçoit ses jetons automatiquement."
    : "Étape 1 : saisir chaque lot (type + surface, addLot). Étape 2 : « Figer les tantièmes » répartit la base au prorata des surfaces pondérées et émet les jetons.";
  // Listes du panneau syndic
  const vl = $("venteLot"); const keep = vl.value; vl.innerHTML = "";
  for (const l of lots.filter(l => l.actif)) vl.add(new Option(`Lot ${l.id} · ${TYPES_LOT[Number(l.typeLot)]} ${l.surfaceM2} m² · ${nameOf(l.proprietaire)}`, l.id));
  if (keep) vl.value = keep;
}

async function renderResolutions() {
  const { ag } = st.c;
  const n = Number(await ag.resolutionCount());
  const box = $("resolutions"); box.innerHTML = "";
  if (!n) { box.innerHTML = '<p class="muted">Aucune résolution pour le moment.</p>'; return; }
  const items = await Promise.all([...Array(n).keys()].map(async id => {
    const [r, det, voted, tetes] = await Promise.all([ag.getResolution(id), ag.getResolutionDetails(id), st.me ? ag.hasVoted(id, st.me) : false, ag.getDecompteTetes(id)]);
    const monVote = voted ? await ag.getVote(id, st.me) : null;
    return { id, r, det, voted, monVote, tetes };
  }));
  // Une seule résolution ouverte à la fois : le solde du contrat de vote = jetons déposés sur celle-ci
  st.depots = await st.c.token.balanceOf(CFG.addresses.voting);
  for (const it of items.reverse()) box.append(resolutionCard(it));
}

function resolutionCard({ id, r, det, voted, monVote, tetes }) {
  const [titre, description, pour, contre, abst, statutN] = r;
  const [majorite, supply, nbVotants, restitues] = det; // tantièmes figés à la création de la résolution
  const statut = STATUTS[Number(statutN)] || "EnCours";
  const total = supply > 0n ? supply : 1n;
  const exprimes = pour + contre + abst;
  const pct = v => (Number(v) * 100 / Number(total)).toFixed(1);
  const el = document.createElement("div"); el.className = "card";
  el.innerHTML = `
    <div class="res-head"><h3>#${id} · ${esc(titre)}</h3><span class="badge ${statut}">${STATUT_LABEL[statut]}</span></div>
    <p class="muted">${esc(description)}</p>
    <div class="note">${MAJORITES[Number(majorite)] || ""}</div>
    <div class="bar">
      <span style="width:${pct(pour)}%;background:var(--pour)"></span>
      <span style="width:${pct(contre)}%;background:var(--contre)"></span>
      <span style="width:${pct(abst)}%;background:var(--abst)"></span>
    </div>
    <div class="legend">
      <span><i class="dot" style="background:var(--pour)"></i>Pour <b>${pour}</b></span>
      <span><i class="dot" style="background:var(--contre)"></i>Contre <b>${contre}</b></span>
      <span><i class="dot" style="background:var(--abst)"></i>Abst. <b>${abst}</b></span>
    </div>
    <div class="legend" style="margin-top:4px"><span>Par têtes : ${tetes[0]} pour · ${tetes[1]} contre · ${tetes[2]} abst. sur ${tetes[3]} copropriétaires</span></div>
    <div class="note">${exprimes} / ${supply} tantièmes exprimés (${pct(exprimes)} %) · ${nbVotants} votant(s)${statut !== "EnCours" ? ` · jetons restitués à ${restitues}/${nbVotants}` : ""}</div>`;
  const open = statut === "EnCours";
  if (open && st.depots > exprimes) el.insertAdjacentHTML("beforeend", `<div class="note">⚖ ${st.depots} jetons déposés, ${exprimes} voix retenues : plafonnement de l'art. 22 (un copropriétaire ne peut peser plus que la somme des autres).</div>`);
  if (open && st.isCopro) {
    const v = document.createElement("div"); v.className = "vote";
    if (voted) v.innerHTML = `<span class="note">Vous avez voté « ${CHOIX[Number(monVote[0])]} » avec ${monVote[1]} tantièmes. Vos jetons sont déposés jusqu'à la clôture.</span>`;
    else ["pour", "contre", "abst"].forEach((cls, i) => {
      const b = document.createElement("button"); b.className = cls; b.textContent = CHOIX[i];
      b.onclick = () => voter(id, i); v.append(b);
    });
    el.append(v);
  }
  if (open && st.isSyndic) {
    const b = document.createElement("button"); b.className = "secondary"; b.style.marginTop = "12px";
    b.textContent = "Clôturer et restituer les jetons";
    b.onclick = () => send(`Clôture de la résolution #${id}`, () => st.c.ag.closeResolution(id));
    el.append(b);
  }
  if (!open && restitues < nbVotants) {
    const b = document.createElement("button"); b.className = "secondary"; b.style.marginTop = "12px";
    b.textContent = `Poursuivre la restitution (${nbVotants - restitues} restants)`;
    b.onclick = () => send(`Restitution des jetons #${id}`, () => st.c.ag.restituer(id, 250));
    el.append(b);
  }
  return el;
}
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/* ---------- Actions ---------- */
async function voter(id, choix) {
  const { token, ag } = st.c;
  const bal = await token.balanceOf(st.me);
  if (bal === 0n) return toast("Vous n'avez aucun jeton pour voter", true);
  // Voie 1 : permit EIP-2612 (une signature hors chaîne + une seule transaction)
  try {
    const [nonce, dom] = await Promise.all([token.nonces(st.me), token.eip712Domain()]);
    const deadline = BigInt(Math.floor(Date.now() / 1000) + 3600);
    const sig = ethers.Signature.from(await st.signer.signTypedData(
      { name: dom.name, version: dom.version, chainId: dom.chainId, verifyingContract: dom.verifyingContract },
      { Permit: [{ name: "owner", type: "address" }, { name: "spender", type: "address" }, { name: "value", type: "uint256" }, { name: "nonce", type: "uint256" }, { name: "deadline", type: "uint256" }] },
      { owner: st.me, spender: CFG.addresses.voting, value: bal, nonce, deadline }));
    return await send(`Vote « ${CHOIX[choix]} » sur #${id} (${bal} tantièmes, permit)`, () => ag.voteWithPermit(id, choix, deadline, sig.v, sig.r, sig.s));
  } catch (e) { log("Permit indisponible, repli sur approve + vote (" + errMsg(e) + ")"); }
  // Voie 2 (repli) : approve puis vote
  // Étape 1 : autoriser le contrat de vote à prélever les jetons (dépôt temporaire)
  const allowance = await token.allowance(st.me, CFG.addresses.voting);
  if (allowance < bal && !(await send(`Autorisation de dépôt de ${bal} jetons`, () => token.approve(CFG.addresses.voting, bal)))) return;
  // Étape 2 : vote, le contrat prélève les jetons
  await send(`Vote « ${CHOIX[choix]} » sur #${id} (${bal} tantièmes)`, () => ag.vote(id, choix));
}

TYPES_LOT.forEach((t, i) => $("lotType").add(new Option(t, i)));
$("formLot").onsubmit = async e => {
  e.preventDefault();
  const a = $("lotAddr").value.trim(), type = Number($("lotType").value), surf = $("lotSurface").value, t = $("lotTant").value;
  if (!ethers.isAddress(a)) return toast("Adresse invalide", true);
  const ok = st.fige
    ? await send(`Ajout d'un lot ${TYPES_LOT[type]} ${surf} m² (${t} tantièmes) à ${nameOf(a)}`, () => st.c.wl.addLotAvecTantiemes(a, type, surf, t))
    : await send(`Ajout d'un lot ${TYPES_LOT[type]} ${surf} m² à ${nameOf(a)}`, () => st.c.wl.addLot(a, type, surf, 100));
  if (ok) e.target.reset();
};
$("btnFiger").onclick = () => send(`Figeage des tantièmes (base ${$("figerBase").value})`, () => st.c.wl.figerTantiemes($("figerBase").value));
function renderAdresses() {
  const link = a => CFG.explorer ? `<a href="${CFG.explorer}/address/${a}" target="_blank" rel="noopener" class="mono">${a}</a>` : `<span class="mono">${a}</span>`;
  $("adresses").innerHTML = `Réseau ${esc(CFG.chainName || CFG.network)} (chainId ${CFG.chainId}) · Registre ${link(CFG.addresses.whitelist)} · Jeton ${link(CFG.addresses.token)} · Vote ${link(CFG.addresses.voting)}`;
}
$("formVente").onsubmit = async e => {
  e.preventDefault();
  const id = $("venteLot").value, a = $("venteAddr").value.trim();
  if (!ethers.isAddress(a)) return toast("Adresse invalide", true);
  if (await send(`Vente du lot ${id} à ${nameOf(a)}`, () => st.c.wl.transferLot(id, a))) $("venteAddr").value = "";
};
$("formResolution").onsubmit = async e => {
  e.preventDefault();
  const maj = Number($("resMaj").value);
  if (await send("Création de la résolution", () => st.c.ag.createResolutionWithMajority($("resTitre").value, $("resDesc").value, maj))) e.target.reset();
};
$("btnMetamask").onclick = () => connectMetamask().catch(e => toast(errMsg(e), true));

if (!CFG) toast("config.js manquant : lancez d'abord le script de déploiement", true);
else { IFACES = Object.values(CFG.abis).map(a => new ethers.Interface(a)); init(); }
