// Présentation v7 : charte « Aplats » de l'interface (fond anthracite, aplats Pour/Contre/Abstention, jaune d'action).
// Aucune icône : texte, filets, aplats de couleur. Captures réelles du front dans ./captures-v7/.
// Lancer : NODE_PATH=<node_modules avec pptxgenjs> node build_v7.js AG_copropriete_presentation_v7.pptx
const path = require("path");
const pptxgen = require("pptxgenjs");
let applyTheme = null;
try { applyTheme = require(process.env.APPLY_THEME || "/root/.claude/skills/synced/a27357d8-e2b8-45bc-9e7e-aebafe850580_4051e465-78e6-446f-a978-78b1df431696/pptx/scripts/apply_theme.js").applyTheme; } catch { /* facultatif */ }

const OUT = process.argv[2] || "deck.pptx";
const IMG = (n) => path.join(__dirname, "captures-v7", n + ".png");

// Jetons de couleur repris de demo-web/front/style.css (:root[data-style="aplats"])
const K = {
  bg: "15171C", panel: "1E2128", rule: "2C2F36", line: "3A3E47",
  ink: "F4EFE6", soft: "9B978F",
  pour: "1FA37A", contre: "FF5A3C", abst: "D8CFBF", jaune: "FFCF3F", dark: "15171C",
};
const FONT = "Arial";
const MONO = "Courier New";
const THEME = {
  name: "AG Copropriete Aplats",
  colors: {
    dk1: K.bg, lt1: K.ink, dk2: K.panel, lt2: K.abst,
    accent1: K.jaune, accent2: K.pour, accent3: K.contre, accent4: K.abst,
    accent5: K.soft, accent6: K.line, hlink: K.jaune, folHlink: K.abst,
  },
};

(async () => {
  const pres = new pptxgen();
  pres.layout = "LAYOUT_WIDE"; // 13.33 x 7.5
  pres.theme = { headFontFace: FONT, bodyFontFace: FONT };
  pres.title = "AG de copropriété on-chain";

  pres.defineSlideMaster({
    title: "Couverture",
    background: { color: K.bg },
    objects: [
      { placeholder: { options: { name: "title", type: "title", x: 0.7, y: 1.2, w: 7.0, h: 2.3, fontSize: 40, bold: true, color: K.ink, fontFace: FONT, valign: "top", align: "left", margin: 0 }, text: "" } },
      { placeholder: { options: { name: "body", type: "body", x: 0.7, y: 3.6, w: 6.5, h: 0.9, fontSize: 19, color: K.soft, fontFace: FONT, valign: "top", margin: 0 }, text: "" } },
    ],
  });
  pres.defineSlideMaster({
    title: "Contenu",
    background: { color: K.bg },
    objects: [
      { text: { text: "RÉSIDENCE LES TILLEULS", options: { x: 0.6, y: 0.22, w: 4, h: 0.3, fontSize: 12, bold: true, color: K.ink, charSpacing: 1.5, fontFace: FONT, margin: 0 } } },
      { text: { text: "AG DE COPROPRIÉTÉ ON-CHAIN · TP 2 · A3MSI", options: { x: 4.2, y: 0.22, w: 8.5, h: 0.3, fontSize: 11, color: K.soft, align: "right", charSpacing: 1, fontFace: FONT, margin: 0 } } },
      { line: { x: 0, y: 0.62, w: 13.333, h: 0, line: { color: K.ink, width: 1 } } },
      { placeholder: { options: { name: "title", type: "title", x: 0.6, y: 0.85, w: 12.1, h: 0.85, fontSize: 32, bold: true, color: K.ink, fontFace: FONT, valign: "middle", align: "left", margin: 0 }, text: "" } },
    ],
    slideNumber: { x: 12.2, y: 7.05, w: 0.5, h: 0.3, fontSize: 10, color: K.soft, align: "right", fontFace: FONT },
  });

  // ---------- Primitives de la charte ----------
  const txt = (s, text, o) => s.addText(text, Object.assign({ fontSize: 15, color: K.ink, fontFace: FONT, margin: 0, valign: "top", isTextBox: true }, o));
  const kicker = (s, strong, rest, x, y, w = 8) => txt(s, [
    { text: strong.toUpperCase(), options: { bold: true, color: K.jaune } },
    ...(rest ? [{ text: " · " + rest.toUpperCase(), options: { color: K.soft } }] : []),
  ], { x, y, w, h: 0.3, fontSize: 12, charSpacing: 1.5 });
  const rect = (s, x, y, w, h, fill, line) => s.addShape(pres.shapes.RECTANGLE, { x, y, w, h, fill: fill ? { color: fill } : { type: "none" }, line: line ? { color: line, width: 1 } : { type: "none" } });
  const band = (s, x, y, w, h, fill, text, o = {}) => {
    rect(s, x, y, w, h, fill);
    txt(s, text, Object.assign({ x: x + 0.22, y, w: w - 0.4, h, fontSize: 20, bold: true, color: K.dark, valign: "middle" }, o));
  };
  const button = (s, x, y, w, h, text, size = 15) => {
    rect(s, x, y, w, h, K.jaune);
    txt(s, text.toUpperCase(), { x, y, w, h, fontSize: size, bold: true, color: K.dark, align: "center", valign: "middle", charSpacing: 1 });
  };
  const stamp = (s, x, y, w = 2.4, h = 0.95, size = 30) => {
    rect(s, x, y, w, h, K.jaune);
    txt(s, "A VOTÉ", { x, y, w, h, fontSize: size, bold: true, color: K.dark, align: "center", valign: "middle" });
  };
  const hr = (s, x, y, w, color = K.rule) => s.addShape(pres.shapes.LINE, { x, y, w, h: 0, line: { color, width: 1 } });
  const vr = (s, x, y, h, color = K.rule) => s.addShape(pres.shapes.LINE, { x, y, w: 0, h, line: { color, width: 1 } });
  const tag = (s, label, x = 10.2, y = 1.08, w = 2.5) => {
    rect(s, x, y, w, 0.36, null, K.jaune);
    txt(s, label.toUpperCase(), { x, y, w, h: 0.36, fontSize: 10, bold: true, color: K.jaune, align: "center", valign: "middle", charSpacing: 1 });
  };
  const phone = (s, name, x, y, h) => {
    const w = h * 0.5; // captures recadrées 780 x 1560
    s.addImage({ path: IMG(name), x, y, w, h, altText: "Capture de l'interface : " + name });
    rect(s, x, y, w, h, null, K.line);
    return w;
  };
  const lines = (items, o = {}) => items.map((t, i) => ({ text: t, options: Object.assign({ breakLine: i < items.length - 1, paraSpaceAfter: 7 }, o) }));
  // Tableau « registre » : en-têtes en petites capitales grises, filets horizontaux seulement
  const NB = { type: "none" };
  const cellB = (t, o = {}) => ({ text: t, options: Object.assign({ border: [NB, NB, { type: "solid", pt: 1, color: K.rule }, NB] }, o) });
  const head = (cols, align = []) => cols.map((c, i) => cellB(c.toUpperCase(), { fontSize: 11, color: K.soft, charSpacing: 1, align: align[i] || "left", border: [NB, NB, { type: "solid", pt: 1, color: K.ink }, NB] }));
  const table = (s, rows, o) => s.addTable(rows, Object.assign({ fontFace: FONT, fontSize: 14, color: K.ink, valign: "middle", margin: [0.04, 0.08, 0.04, 0.02] }, o));
  const row = (cells, align = [], extra = {}) => cells.map((c, i) => typeof c === "object" && c.text !== undefined && c.options ? c : cellB(c, Object.assign({ align: align[i] || "left" }, extra)));
  const C = (t, color, bold = true, align = "left") => ({ text: t, options: { color, bold, align, border: [NB, NB, { type: "solid", pt: 1, color: K.rule }, NB] } });

  // ---------- 1. Sujet ----------
  pres.addSection({ title: "Sujet" });
  let s = pres.addSlide({ masterName: "Couverture", sectionTitle: "Sujet" });
  kicker(s, "TP 2", "Mini projet Blockchain", 0.7, 0.75);
  s.addText("Assemblée générale de copropriété on‑chain", { placeholder: "title" });
  s.addText("1 jeton ERC-20 = 1 tantième. Déposé pour voter, rendu à la clôture.", { placeholder: "body" });
  txt(s, "LE PROBLÈME", { x: 0.7, y: 4.65, w: 3.1, h: 0.3, fontSize: 12, bold: true, color: K.contre, charSpacing: 1.5 });
  txt(s, lines(["Votes contestés après l'AG", "Erreurs d'émargement et de décompte", "Coûts d'organisation"]), { x: 0.7, y: 5.0, w: 3.1, h: 1.3, fontSize: 14, color: K.ink });
  txt(s, "NOTRE RÉPONSE", { x: 4.1, y: 4.65, w: 3.3, h: 0.3, fontSize: 12, bold: true, color: K.pour, charSpacing: 1.5 });
  txt(s, lines(["Vote pondéré par les tantièmes", "Procès-verbal infalsifiable", "Vérifiable par tous, notaire compris"]), { x: 4.1, y: 5.0, w: 3.3, h: 1.3, fontSize: 14, color: K.ink });
  txt(s, "Paul Morlé · Théo Garnier · A3MSI", { x: 0.7, y: 6.6, w: 6, h: 0.35, fontSize: 13, color: K.soft });
  // Le bulletin de l'interface, en grand
  band(s, 8.1, 1.25, 4.6, 1.05, K.pour, "POUR", { fontSize: 28 });
  band(s, 8.1, 2.4, 4.6, 1.05, K.contre, "CONTRE", { fontSize: 28 });
  band(s, 8.1, 3.55, 4.6, 1.05, K.abst, "JE M'ABSTIENS", { fontSize: 28 });
  button(s, 8.1, 4.9, 4.6, 0.75, "Je confirme : pour", 16);
  stamp(s, 8.1, 5.95, 2.6, 0.95, 32);
  s.addNotes("Contexte : les AG de copropriété génèrent des contestations (votes, émargement, décompte des tantièmes) et coûtent cher à organiser. Notre projet : un smart contract qui gère les votes avec un jeton ERC-20 propre à la copropriété, 1 jeton = 1 tantième. Le copropriétaire dépose ses jetons pour voter, ils lui sont restitués à la clôture. À droite, c'est notre interface telle quelle : trois aplats, un bouton jaune pour confirmer, puis le tampon « A voté ». Le résultat devient un procès-verbal immuable, vérifiable par un notaire lors d'une vente.");

  // ---------- 2. Équipe ----------
  pres.addSection({ title: "Équipe" });
  s = pres.addSlide({ masterName: "Contenu", sectionTitle: "Équipe" });
  s.addText("L'équipe", { placeholder: "title" });
  tag(s, "Rôles à valider");
  const team = [
    ["Paul Morlé", "Smart contracts & sécurité", ["Architecture des 3 contrats Solidity", "Tests Hardhat et optimisation du gas", "Revue de sécurité : réentrance, whitelist"], K.pour],
    ["Théo Garnier", "Interface, déploiement & budget", ["Interface copropriétaire, syndic et registre", "Déploiement sur Arbitrum Sepolia", "Choix du réseau et budget opérationnel"], K.contre],
  ];
  for (let i = 0; i < 2; i++) {
    const x = 0.6 + i * 6.25;
    rect(s, x, 2.1, 0.12, 3.6, team[i][3]);
    txt(s, team[i][0], { x: x + 0.45, y: 2.05, w: 5.4, h: 0.7, fontSize: 32, bold: true });
    txt(s, team[i][1].toUpperCase(), { x: x + 0.45, y: 2.85, w: 5.4, h: 0.35, fontSize: 13, bold: true, color: K.jaune, charSpacing: 1.5 });
    hr(s, x + 0.45, 3.4, 5.3);
    txt(s, lines(team[i][2]), { x: x + 0.45, y: 3.6, w: 5.3, h: 2.0, fontSize: 17, color: K.ink });
  }
  txt(s, "Organisation : dépôt GitHub commun, une branche par fonctionnalité, revue croisée des pull requests.", { x: 0.6, y: 6.25, w: 12, h: 0.4, fontSize: 14, color: K.soft });
  s.addNotes("Nous sommes deux, en A3MSI. Paul Morlé porte les smart contracts : architecture, tests, gas et sécurité. Théo Garnier porte l'interface, le déploiement sur Arbitrum Sepolia, le choix du réseau et le budget. Nous travaillons sur un dépôt GitHub commun, avec une branche par fonctionnalité et une revue croisée.");

  // ---------- 3-4. Cas d'usage ----------
  pres.addSection({ title: "Cas d'usage" });
  s = pres.addSlide({ masterName: "Contenu", sectionTitle: "Cas d'usage" });
  s.addText("La résidence Les Tilleuls", { placeholder: "title" });
  kicker(s, "Exemple fictif", "10 lots · 500 m² · 1 000 tantièmes", 0.6, 1.85, 6.6);
  const A = ["left", "right", "right", "right", "right"];
  const lots = [
    head(["Type", "Surface", "Tantièmes / lot", "Lots", "Total"], A),
    row(["T4", "80 m²", "160", "2", "320"], A),
    row(["T3", "64 m²", "128", "2", "256"], A),
    row(["T2", "48 m²", "96", "2", "192"], A),
    row(["T1", "29 m²", "58", "4", "232"], A),
    row(["Résidence", "500 m²", "", "10", "1 000"], A, { bold: true, color: K.jaune }),
  ];
  table(s, lots, { x: 0.6, y: 2.25, w: 6.4, colW: [1.5, 1.2, 1.7, 0.8, 1.2], rowH: 0.42 });
  txt(s, "LE CALCUL", { x: 0.6, y: 4.95, w: 6.4, h: 0.3, fontSize: 12, bold: true, color: K.soft, charSpacing: 1.5 });
  txt(s, [
    { text: "pondérée = surface × coef type × coef situation", options: { fontFace: MONO, fontSize: 13, bold: true, breakLine: true } },
    { text: "tantièmes = pondérée ÷ Σ pondérées × 1 000", options: { fontFace: MONO, fontSize: 13, bold: true, breakLine: true } },
    { text: "Calculé on-chain par figerTantiemes(1000). Un T4 pèse ≈ 2,8 fois un T1.", options: { color: K.soft } },
  ], { x: 0.6, y: 5.3, w: 6.4, h: 1.3, fontSize: 14, paraSpaceAfter: 4 });
  // Registre : le même tableau que l'écran « Registre » de l'interface (adresses du déploiement local)
  kicker(s, "Traçabilité", "écran Registre", 7.4, 1.85, 5.3);
  const W_ = [["n°1", "0x7099…79C8", "T4", 160], ["n°2", "0x3C44…93BC", "T4", 160], ["n°3", "0x90F7…b906", "T3", 128], ["n°4", "0x15d3…6A65", "T3", 128], ["n°5", "0x9965…A4dc", "T2", 96],
    ["n°6", "0x976E…0aa9", "T2", 96], ["n°7", "0x14dC…9955", "T1", 58], ["n°8", "0x2361…1E8f", "T1", 58], ["n°9", "0xa0Ee…9720", "T1", 58], ["n°10", "0xBcd4…4096", "T1", 58]];
  const RA = ["left", "left", "left", "right", "right"];
  table(s, [head(["Copro.", "Wallet", "Lot", "Tantièmes", "Jetons"], RA),
    ...W_.map(([n, a, t, v]) => row([n, { text: a, options: { fontFace: MONO, fontSize: 11, color: K.abst, border: [NB, NB, { type: "solid", pt: 1, color: K.rule }, NB] } }, t, String(v), String(v)], RA))],
    { x: 7.4, y: 2.25, w: 5.3, colW: [0.75, 1.75, 0.65, 1.15, 1.0], rowH: 0.355, fontSize: 12 });
  txt(s, [{ text: "1 tantième = 1 jeton = 1 voix. ", options: { bold: true, color: K.jaune } }, { text: "Qui détient quel poids : lisible par tous." }], { x: 7.4, y: 6.45, w: 5.3, h: 0.45, fontSize: 13, color: K.ink });
  s.addNotes("On illustre tout le projet avec une résidence fictive de 10 lots, du T1 au T4, pour 500 m² et 1 000 tantièmes. Les tantièmes représentent la quote-part de propriété. Le syndic saisit chaque lot avec son type, sa surface et un coefficient de situation ; le contrat calcule la surface pondérée avec un barème par type (logement 100 %, commerce 120 %, parking 50 %, cave 30 %) puis répartit les 1 000 tantièmes au prorata, par la méthode du plus fort reste pour tomber juste. Un T4 de 80 m² obtient 160 tantièmes, un T1 de 29 m² en obtient 58 : environ 2,8 fois moins. À droite, le contenu de l'écran Registre de notre interface : pour chaque wallet, ses lots, ses tantièmes, sa part en millièmes, ses voix et ses jetons. Taux : 1 jeton = 1 tantième. C'est la traçabilité demandée : n'importe qui peut vérifier quel wallet détient quel poids.");

  s = pres.addSlide({ masterName: "Contenu", sectionTitle: "Cas d'usage" });
  s.addText("Un vote dans la résidence", { placeholder: "title" });
  kicker(s, "Ravalement de la façade", "majorité simple, article 24", 0.6, 1.85, 9);
  band(s, 0.6, 2.25, 2.95, 1.05, K.pour, [{ text: "POUR  576", options: { breakLine: true } }, { text: "2 T4 + 2 T3", options: { fontSize: 13, bold: false } }], { fontSize: 19 });
  band(s, 3.65, 2.25, 2.95, 1.05, K.contre, [{ text: "CONTRE  232", options: { breakLine: true } }, { text: "4 T1", options: { fontSize: 13, bold: false } }], { fontSize: 19 });
  band(s, 6.7, 2.25, 2.95, 1.05, K.abst, [{ text: "ABSTENTION  192", options: { breakLine: true } }, { text: "2 T2", options: { fontSize: 13, bold: false } }], { fontSize: 19 });
  txt(s, "MÊME VOTE, TROIS PONDÉRATIONS", { x: 0.6, y: 3.6, w: 9, h: 0.3, fontSize: 12, bold: true, color: K.soft, charSpacing: 1.5 });
  const cmp = [
    ["1 lot = 1 voix", 4, 4, "4 contre 4", "Rejetée", K.contre, false],
    ["Tantièmes (notre choix)", 576, 232, "576 contre 232", "Adoptée", K.pour, true],
    ["Quadratique (√ tantièmes)", 47.9, 30.5, "47,9 contre 30,5", "Adoptée", K.pour, false],
  ];
  for (let i = 0; i < 3; i++) {
    const [lab, p, c, val, verdict, vc, mine] = cmp[i];
    const y = 4.0 + i * 0.72, bx = 3.3, bw = 3.9, pw = bw * p / (p + c);
    txt(s, lab, { x: 0.6, y, w: 2.65, h: 0.5, fontSize: 14, bold: mine, color: mine ? K.jaune : K.ink, valign: "middle" });
    rect(s, bx, y + 0.1, pw, 0.3, K.pour);
    rect(s, bx + pw, y + 0.1, bw - pw, 0.3, K.contre);
    txt(s, val, { x: 7.35, y, w: 1.5, h: 0.5, fontSize: 12, color: K.soft, valign: "middle" });
    txt(s, verdict, { x: 8.75, y, w: 1.0, h: 0.5, fontSize: 14, bold: true, color: vc, valign: "middle" });
  }
  txt(s, [
    { text: "Les tantièmes, seuls conformes à la loi de 1965 (art. 22). ", options: { bold: true } },
    { text: "1 lot = 1 voix : un T1 pèse autant qu'un T4. Quadratique : atténue les grands lots, mais hors loi." , options: { color: K.soft } },
  ], { x: 0.6, y: 6.25, w: 9.1, h: 0.65, fontSize: 13 });
  phone(s, "syndic-10-sur-10", 10.25, 1.85, 4.9);
  txt(s, "L'écran du syndic, avant clôture", { x: 10.25, y: 6.8, w: 2.5, h: 0.25, fontSize: 10, color: K.soft });
  s.addNotes("Même résidence, une résolution de ravalement à la majorité simple de l'article 24 (Pour > Contre). Les grands lots votent Pour : 2 T4 et 2 T3, 576 voix. Les quatre T1 votent Contre, 232 voix. Les deux T2 s'abstiennent, 192. En comptant 1 lot = 1 voix, c'est 4 contre 4 : égalité, donc rejetée. En tantièmes, adoptée 576 contre 232 : c'est la règle légale, la voix suit la quote-part. Le quadratique, à la racine des tantièmes, réduit l'avantage des grands lots mais adopte aussi. Nous retenons les tantièmes. À droite, l'écran du syndic de notre interface, sur ce vote exact, rejoué dans les tests : 10 sur 10 ont voté, et l'écran annonce « Si vous closez maintenant, la question est adoptée ».");

  // ---------- 5-8. Architecture applicative ----------
  pres.addSection({ title: "Architecture applicative" });
  s = pres.addSlide({ masterName: "Contenu", sectionTitle: "Architecture applicative" });
  s.addText("Architecture d'ensemble", { placeholder: "title" });
  const block = (x, y, w, h, title, sub, fill, dark, label) => {
    rect(s, x, y, w, h, fill, fill ? null : K.line);
    if (label) txt(s, label.toUpperCase(), { x: x + 0.25, y: y + 0.18, w: w - 0.5, h: 0.25, fontSize: 10, bold: true, color: dark ? K.dark : K.soft, charSpacing: 1.5 });
    txt(s, title, { x: x + 0.25, y: y + 0.45, w: w - 0.5, h: 0.45, fontSize: 19, bold: true, color: dark ? K.dark : K.ink });
    txt(s, sub, { x: x + 0.25, y: y + 0.95, w: w - 0.5, h: h - 1.05, fontSize: 13, color: dark ? K.dark : K.soft });
  };
  const arrow = (x, y, w, h) => s.addShape(pres.shapes.LINE, { x, y, w, h, line: { color: K.soft, width: 1.5, endArrowType: "triangle" } });
  block(0.6, 1.95, 3.7, 1.7, "Interface Aplats", "HTML + ethers v6, sans build. Un écran, une question, une action.", K.panel, false, "Front-end");
  block(0.6, 4.45, 3.7, 1.7, "Wallet", "MetaMask sur Arbitrum Sepolia, ou comptes du nœud local.", K.panel, false, "Signature");
  block(4.95, 2.75, 3.6, 2.6, "Smart contracts", "CoproWhitelist · CoproToken · AGVoting\nOpenZeppelin 5.6 · Solidity 0.8.28\n29 tests", K.jaune, true, "Source de vérité");
  block(9.2, 1.95, 3.5, 1.7, "Registre et décisions", "Lus directement depuis les contrats et leurs events.", null, false, "Lecture publique");
  block(9.2, 4.45, 3.5, 1.7, "PV en PDF", "Sur IPFS, empreinte stockée on-chain.", null, false, "Piste");
  arrow(2.45, 3.7, 0, 0.7);
  arrow(4.35, 5.0, 0.55, -0.5);
  arrow(4.35, 2.8, 0.55, 0.5);
  arrow(8.6, 3.3, 0.55, -0.55);
  arrow(8.6, 4.8, 0.55, 0.5);
  txt(s, "Tout ce qui fait foi est on-chain. Le front ne fait que lire et mettre en forme : il peut tomber sans compromettre l'AG.", { x: 0.6, y: 6.45, w: 12.1, h: 0.45, fontSize: 14, color: K.soft });
  s.addNotes("Le front est volontairement minimal : une page HTML et ethers v6, sans build, qui parle directement aux contrats via le wallet. Le seul lien avec les contrats est un fichier de configuration généré depuis le déploiement (adresses et ABI). Les contrats sont la source de vérité. Le registre et la liste des décisions sont lus directement on-chain, sans serveur. Piste : le PV en PDF sur IPFS, avec son empreinte enregistrée on-chain.");

  s = pres.addSlide({ masterName: "Contenu", sectionTitle: "Architecture applicative" });
  s.addText("Copropriétaire : voter en 2 clics", { placeholder: "title" });
  const ph = 4.45;
  const steps = [["copro-question", "La question, trois aplats"], ["copro-choix", "Clic 1 : Pour. Clic 2 : Je confirme"], ["copro-a-vote", "Le tampon A voté et le résultat"]];
  for (let i = 0; i < 3; i++) {
    const x = 0.6 + i * 2.75;
    txt(s, String(i + 1), { x, y: 1.85, w: 0.4, h: 0.35, fontSize: 16, bold: true, color: K.jaune });
    phone(s, steps[i][0], x, 2.25, ph);
    txt(s, steps[i][1], { x, y: 6.75, w: 2.5, h: 0.3, fontSize: 11, color: K.soft });
  }
  txt(s, "2", { x: 9.2, y: 1.75, w: 3.5, h: 1.6, fontSize: 110, bold: true, color: K.jaune });
  txt(s, "clics pour voter", { x: 9.2, y: 3.35, w: 3.5, h: 0.45, fontSize: 20, bold: true });
  hr(s, 9.2, 3.95, 3.5);
  txt(s, lines([
    "Signature permit (EIP-2612) et dépôt des jetons sont invisibles : une seule transaction.",
    "≈ 1,4 s sur le nœud local. Avec MetaMask : 1 signature et 1 confirmation en plus.",
    "Les jetons reviennent seuls à la clôture.",
  ]), { x: 9.2, y: 4.1, w: 3.5, h: 2.8, fontSize: 13, color: K.ink });
  s.addNotes("Le copropriétaire n°2 possède un T4 : 160 voix sur 1 000, affiché en haut. L'écran ne montre qu'une chose : la question, avec trois grands aplats. Premier clic sur Pour : les deux autres s'éteignent et un bouton jaune apparaît. Deuxième clic : « Je confirme ». Derrière, le front signe un permit EIP-2612 et appelle voteWithPermit : les jetons sont déposés en une seule transaction, sans approve séparé. Le tampon « A voté » s'affiche avec la barre de résultat. Pas d'emoji, pas d'icône : des aplats et du texte.");

  s = pres.addSlide({ masterName: "Contenu", sectionTitle: "Architecture applicative" });
  s.addText("Syndic : poser, puis clore, en 2 à 3 clics", { placeholder: "title" });
  const ssteps = [["syndic-question", "Quelle question poser ?"], ["syndic-en-cours", "Le vote en cours, et son issue"], ["syndic-clore-confirm", "Clore : 2 clics, confirmés"]];
  for (let i = 0; i < 3; i++) {
    const x = 0.6 + i * 2.75;
    txt(s, String(i + 1), { x, y: 1.85, w: 0.4, h: 0.35, fontSize: 16, bold: true, color: K.jaune });
    phone(s, ssteps[i][0], x, 2.25, ph);
    txt(s, ssteps[i][1], { x, y: 6.75, w: 2.5, h: 0.3, fontSize: 11, color: K.soft });
  }
  txt(s, "GESTES MESURÉS", { x: 9.2, y: 1.9, w: 3.5, h: 0.3, fontSize: 12, bold: true, color: K.soft, charSpacing: 1.5 });
  const G = ["left", "right"];
  table(s, [
    row(["Poser une question", "1 clic + 1 saisie"], G),
    row(["Clore le vote", "2 clics"], G),
    row(["Figer les tantièmes", "2 clics"], G),
    row(["Ajouter un lot", "3 clics + 2 saisies"], G),
    row(["Enregistrer une vente", "3 clics + 1 saisie"], G),
  ], { x: 9.2, y: 2.3, w: 3.5, colW: [1.85, 1.65], rowH: 0.5, fontSize: 13 });
  txt(s, "Une seule chose à l'écran : le vote en cours, ou la question à poser. Le reste est en lien de pied de page.", { x: 9.2, y: 5.2, w: 3.5, h: 1.2, fontSize: 13, color: K.soft });
  s.addNotes("Le syndic voit soit la question à poser, soit le vote en cours. Poser une question : un titre, une précision facultative, la règle de décision, puis « Poser la question ». Pendant le vote, l'écran affiche combien ont voté et ce que donnerait la clôture maintenant. Clore : deux clics, le second confirme que c'est définitif. Les jetons sont rendus dans la même transaction. Les actions plus rares (ajouter un lot, enregistrer une vente, figer les tantièmes) sont en lien de pied de page, à 2 ou 3 clics.");

  s = pres.addSlide({ masterName: "Contenu", sectionTitle: "Architecture applicative" });
  s.addText("Ce qui vit on-chain, ce qui vit off-chain", { placeholder: "title" });
  const A4 = ["left", "left", "left", "left"];
  table(s, [
    head(["Écran", "Ce qu'on y fait", "On-chain", "Off-chain"], A4),
    row([{ text: "Copropriétaire", options: { bold: true, border: [NB, NB, { type: "solid", pt: 1, color: K.rule }, NB] } }, "Voir la question, voter, recevoir le tampon", "Dépôt des jetons, choix, poids", "Rien : l'écran ne fait que lire"], A4),
    row([{ text: "Syndic", options: { bold: true, border: [NB, NB, { type: "solid", pt: 1, color: K.rule }, NB] } }, "Poser, clore, ajouter un lot, vente, figer", "Résolutions, résultats, lots, tantièmes", "Export du PV en PDF (piste)"], A4),
    row([{ text: "Registre et Décisions", options: { bold: true, border: [NB, NB, { type: "solid", pt: 1, color: K.rule }, NB] } }, "Lecture publique, sans wallet", "Wallet ↔ lots ↔ tantièmes ↔ jetons", "Mise en page uniquement"], A4),
  ], { x: 0.6, y: 1.95, w: 12.1, colW: [2.6, 3.7, 3.1, 2.7], rowH: [0.45, 0.8, 0.8, 0.8] });
  const facts = [
    [K.pour, "Pas de compte à créer", "L'identité, c'est l'adresse inscrite par le syndic."],
    [K.jaune, "Une signature, une transaction", "voteWithPermit évite la transaction approve séparée."],
    [K.abst, "Le notaire lit sans wallet", "Registre et décisions sont publics, en lecture seule."],
  ];
  for (let i = 0; i < 3; i++) {
    const x = 0.6 + i * 4.1;
    rect(s, x, 5.35, 3.9, 0.1, facts[i][0]);
    txt(s, facts[i][1], { x, y: 5.6, w: 3.9, h: 0.4, fontSize: 16, bold: true });
    txt(s, facts[i][2], { x, y: 6.05, w: 3.9, h: 0.7, fontSize: 13, color: K.soft });
  }
  s.addNotes("Trois écrans. Pour chacun, ce qui est écrit on-chain et ce qui reste off-chain. Tout ce qui compte est on-chain : le front ne stocke rien. Point d'UX : voteWithPermit (ERC-2612) évite la transaction approve séparée : une signature, une transaction. Le registre et les décisions se lisent sans wallet, par exemple par un notaire lors d'une vente.");

  // ---------- 9-10. Conception SC ----------
  pres.addSection({ title: "Conception du smart contract" });
  s = pres.addSlide({ masterName: "Contenu", sectionTitle: "Conception du smart contract" });
  s.addText("Trois contrats, une responsabilité chacun", { placeholder: "title" });
  const sc = [
    ["CoproWhitelist.sol", "Ownable · AccessControl", ["Lots (type, surface, coef) puis figerTantiemes(1000)", "Wallet = somme de ses lots ; transferLot() à la vente", "Syndic propriétaire ; transferOwnership déplace SYNDIC_ROLE"], K.pour],
    ["CoproToken.sol", "ERC20 · ERC20Permit", ["decimals() = 0 ; jetons = tantièmes × taux (1 par défaut)", "Taux fixé au déploiement, immuable", "_update() n'autorise que mint, dépôt, restitution et burn"], K.abst],
    ["AGVoting.sol", "ReentrancyGuard · SafeERC20", ["Résolutions avec majorité art. 24, 25 ou 26", "vote() ou voteWithPermit() : dépôt des jetons", "closeResolution() puis restituer() par lots de 250"], K.jaune],
  ];
  for (let i = 0; i < 3; i++) {
    const x = 0.6 + i * 4.1, w = 3.9;
    rect(s, x, 1.95, w, 1.05, sc[i][3]);
    txt(s, sc[i][0], { x: x + 0.22, y: 2.03, w: w - 0.4, h: 0.45, fontSize: 18, bold: true, color: K.dark, fontFace: MONO });
    txt(s, sc[i][1], { x: x + 0.22, y: 2.5, w: w - 0.4, h: 0.35, fontSize: 12, color: K.dark });
    txt(s, lines(sc[i][2]), { x, y: 3.25, w, h: 2.3, fontSize: 14 });
  }
  rect(s, 0.6, 5.75, 12.1, 1.0, K.panel);
  txt(s, [{ text: "Déploiement  ", options: { bold: true, color: K.jaune } }, { text: "CoproWhitelist(syndic, immatriculation, adresseBien) → CoproToken(registry, nom, symbole, taux) → AGVoting(registry, token, referenceAG), puis setToken(), setVotingContract(), addLot() × 10 et figerTantiemes(1000)." }], { x: 0.85, y: 5.8, w: 11.6, h: 0.9, fontSize: 13, valign: "middle" });
  s.addNotes("Découpage demandé par le sujet : registre de la whitelist, gestionnaire du jeton, moteur de vote et de restitution. Les rôles et la whitelist n'existent qu'à un endroit, CoproWhitelist ; le jeton et le moteur de vote les lisent. Le jeton a 0 décimale. Tous les mouvements passent par _update() : seuls le mint, le dépôt vers le contrat de vote, la restitution et le burn sont permis, sinon erreur NonWhitelisted. Le passage de relais entre syndics se fait par transferOwnership, qui déplace aussi le rôle syndic.");

  s = pres.addSlide({ masterName: "Contenu", sectionTitle: "Conception du smart contract" });
  s.addText("Cycle de vie, sécurité et gas", { placeholder: "title" });
  rect(s, 0.6, 3.35, 1.9, 0.8, null, K.ink);
  txt(s, "EN COURS", { x: 0.6, y: 3.35, w: 1.9, h: 0.8, fontSize: 15, bold: true, align: "center", valign: "middle", charSpacing: 1 });
  const states = [["ADOPTÉE", K.pour], ["REJETÉE", K.contre], ["CLÔTURÉE", K.abst]];
  for (let i = 0; i < 3; i++) {
    const y = 1.95 + i * 1.4;
    rect(s, 3.3, y, 1.9, 0.8, states[i][1]);
    txt(s, states[i][0], { x: 3.3, y, w: 1.9, h: 0.8, fontSize: 15, bold: true, color: K.dark, align: "center", valign: "middle", charSpacing: 1 });
    const dy = (y + 0.4) - 3.75;
    s.addShape(pres.shapes.LINE, { x: 2.5, y: Math.min(3.75, y + 0.4), w: 0.8, h: Math.abs(dy) || 0.001, flipV: dy < 0, line: { color: K.soft, width: 1.5, endArrowType: "triangle" } });
  }
  txt(s, "closeResolution() fige le résultat selon la majorité choisie. Clôturée = aucun vote Pour ni Contre. Les jetons sont ensuite rendus.", { x: 0.6, y: 6.0, w: 4.9, h: 0.8, fontSize: 12, color: K.soft });
  const pts = [
    [K.contre, "Réentrance", "vote, closeResolution et restituer sont nonReentrant ; statut et curseur écrits avant tout transfert. Testé avec un jeton malveillant."],
    [K.abst, "Whitelist forcée", "Contrôle dans _update() du jeton : tout transfert vers une adresse hors liste échoue avec NonWhitelisted."],
    [K.jaune, "Gas", "Un dépôt = 1 slot (uint8 choix | uint248 poids). Restitution par curseur, par lots de 250. voteWithPermit évite l'approve."],
    [K.pour, "Majorité", "Art. 24 : Pour > Contre. Art. 25 : > 50 % du total. Art. 26 : majorité en nombre et 2/3 des tantièmes. Art. 22 : plafond à 50 %."],
  ];
  for (let i = 0; i < 4; i++) {
    const y = 1.95 + i * 1.22;
    rect(s, 6.2, y + 0.05, 0.1, 1.0, pts[i][0]);
    txt(s, pts[i][1], { x: 6.55, y, w: 6.1, h: 0.38, fontSize: 16, bold: true });
    txt(s, pts[i][2], { x: 6.55, y: y + 0.4, w: 6.1, h: 0.75, fontSize: 13, color: K.soft });
  }
  s.addNotes("À gauche, la machine à états d'une résolution : En cours, puis à la clôture Adoptée, Rejetée, ou Clôturée si personne n'a voté Pour ni Contre. Les couleurs sont celles de l'interface. À droite, les exigences techniques du sujet : protection contre la réentrance pendant la restitution, interdiction des transferts hors whitelist au niveau du token, et optimisation du gas. La restitution se fait par curseur et par lots de 250 : au-delà, restituer(id, max), appelable par tous, termine le travail. Les majorités suivent la loi de 1965, article 26 complet (double majorité), et le plafonnement de l'article 22.");

  // ---------- 11-12. Infra ----------
  pres.addSection({ title: "Infrastructure blockchain" });
  s = pres.addSlide({ masterName: "Contenu", sectionTitle: "Infrastructure blockchain" });
  s.addText("Quel réseau de test pour le projet ?", { placeholder: "title" });
  tag(s, "Testnet uniquement");
  const g = (t) => C(t, K.pour), r = (t) => C(t, K.contre), y_ = (t) => C(t, K.jaune);
  const A5 = ["left", "left", "left", "left", "left"];
  const hh = head(["Critère", "Ethereum Sepolia", "Arbitrum Sepolia", "Polygon Amoy", "Hardhat local"], A5);
  hh[2].options.color = K.jaune; hh[2].options.bold = true;
  table(s, [
    hh,
    row(["Coût pour nous", g("Gratuit (faucet)"), g("Gratuit (faucet)"), g("Gratuit (faucet)"), g("Gratuit")], A5),
    row(["Vérifiable par un tiers", g("Oui, Etherscan"), g("Oui, Arbiscan"), g("Oui, Polygonscan"), r("Non, machine locale")], A5),
    row(["Confirmation d'un vote", y_("~ 12 s"), g("< 1 s"), g("~ 2 s"), g("Instantanée")], A5),
    row(["Si un jour en mainnet", r("~ 290 € / AG"), g("< 1 € / AG"), g("< 1 € / AG"), C("—", K.soft, false)], A5),
  ], { x: 0.6, y: 1.95, w: 12.1, colW: [2.9, 2.35, 2.35, 2.35, 2.15], rowH: [0.5, 0.7, 0.7, 0.7, 0.7], fontSize: 15 });
  txt(s, "Le projet ne va pas en production : tout se teste sur un testnet public. La dernière ligne montre seulement que le choix resterait viable plus tard (résidence Les Tilleuls, voir le budget).", { x: 0.6, y: 5.6, w: 12.1, h: 0.8, fontSize: 14, color: K.soft });
  s.addNotes("Le projet reste sur testnet, sans mise en production. On compare donc des réseaux de test. Les trois testnets publics sont gratuits grâce aux faucets et vérifiables par n'importe qui sur un explorateur, contrairement à un réseau Hardhat local qui ne sert qu'aux tests unitaires et à la démo hors ligne. Arbitrum Sepolia confirme un vote en moins d'une seconde, ce qui rend la démo fluide, et son équivalent mainnet serait le moins cher tout en restant adossé à Ethereum.");

  s = pres.addSlide({ masterName: "Contenu", sectionTitle: "Infrastructure blockchain" });
  s.addText("Notre choix : Arbitrum Sepolia", { placeholder: "title" });
  const why = [
    ["Gratuit et public", "ETH de test via un faucet ; chaque vote est consultable sur Arbiscan par le jury."],
    ["Rapide pour la démo", "Un vote est confirmé en moins d'une seconde : le tampon A voté s'affiche aussitôt."],
    ["Réaliste", "Même EVM et même coût en gas qu'Arbitrum One : nos mesures restent valables."],
  ];
  for (let i = 0; i < 3; i++) {
    const y = 1.95 + i * 1.35;
    txt(s, "0" + (i + 1), { x: 0.6, y, w: 1.0, h: 0.8, fontSize: 36, bold: true, color: K.jaune });
    txt(s, why[i][0], { x: 1.75, y, w: 4.9, h: 0.42, fontSize: 18, bold: true });
    txt(s, why[i][1], { x: 1.75, y: y + 0.45, w: 4.9, h: 0.75, fontSize: 14, color: K.soft });
  }
  rect(s, 7.2, 1.95, 5.5, 4.4, K.panel);
  txt(s, "OÙ TOURNE LE PROJET", { x: 7.5, y: 2.15, w: 5, h: 0.3, fontSize: 12, bold: true, color: K.soft, charSpacing: 1.5 });
  const envs = [
    ["Local", "Hardhat Network", "29 tests, rapport de gas, démo hors ligne", K.ink, K.ink],
    ["Testnet", "Arbitrum Sepolia", "Réseau du projet : déploiement et démo", K.jaune, K.ink],
    ["Perspective", "Arbitrum One", "Hors périmètre, seulement après un audit", K.soft, K.soft],
  ];
  for (let i = 0; i < 3; i++) {
    const y = 2.65 + i * 1.15;
    hr(s, 7.5, y - 0.1, 4.9);
    txt(s, [{ text: envs[i][0].toUpperCase() + "  ", options: { color: K.soft, fontSize: 11, charSpacing: 1.5 } }, { text: envs[i][1], options: { bold: true, color: envs[i][3] } }], { x: 7.5, y, w: 4.9, h: 0.4, fontSize: 17 });
    txt(s, envs[i][2], { x: 7.5, y: y + 0.42, w: 4.9, h: 0.5, fontSize: 13, color: envs[i][4] === K.soft ? K.soft : K.abst });
  }
  txt(s, "Accès RPC : Alchemy ou Infura (offre gratuite). Code source vérifié sur Arbiscan. Le front refuse tout autre réseau que 31337 et 421614.", { x: 0.6, y: 6.15, w: 6.2, h: 0.75, fontSize: 12, color: K.soft });
  s.addNotes("Nous déployons et testons sur Arbitrum Sepolia, et seulement là. Il est gratuit grâce au faucet, public donc vérifiable par le jury sur Arbiscan, et rapide pour la démo. Comme il reproduit Arbitrum One, nos mesures de gas resteraient valables. Hardhat sert aux tests en local. L'interface elle-même refuse tout réseau autre que le nœud local et Arbitrum Sepolia. Une mise en production sur Arbitrum One n'est pas prévue : ce serait une perspective, après un audit de sécurité.");

  // ---------- 13. Budget ----------
  pres.addSection({ title: "Budget opérationnel" });
  s = pres.addSlide({ masterName: "Contenu", sectionTitle: "Budget opérationnel" });
  s.addText("Budget opérationnel", { placeholder: "title" });
  tag(s, "Estimations");
  const stat = (y, big, label, color) => {
    txt(s, big, { x: 0.6, y, w: 4.4, h: 0.9, fontSize: 52, bold: true, color });
    txt(s, label, { x: 0.6, y: y + 0.9, w: 4.3, h: 0.55, fontSize: 13, color: K.soft });
  };
  stat(1.85, "0 €", "pour faire tourner le projet sur Arbitrum Sepolia : gas payé en ETH de test", K.pour);
  stat(3.55, "~ 19 M", "unités de gas pour une AG aux Tilleuls (10 lots, 10 résolutions)", K.ink);
  stat(5.25, "< 1 €", "ce que coûterait cette AG sur Arbitrum One (~ 290 € sur Ethereum)", K.jaune);
  const P = (t) => C(t, K.soft, false);
  const B3 = ["left", "left", "left"];
  table(s, [
    head(["Poste", "Coût", "Remarque"], B3),
    row(["Gas sur Arbitrum Sepolia", "0 €", "ETH de test (faucet)"], B3),
    row(["Hébergement du front", "0 €", "site statique, GitHub Pages"], B3),
    row(["Fournisseur RPC (Alchemy)", "0 €", "offre gratuite"], B3),
    row(["Stockage IPFS des PV (piste)", "0 €", "offre gratuite"], B3),
    row([P("Si production : gas"), P("< 1 €"), P("par AG")], B3),
    row([P("Si production : audit"), P("5 000 à 15 000 €"), P("une fois")], B3),
  ], { x: 5.4, y: 1.95, w: 7.3, colW: [2.9, 1.7, 2.7], rowH: 0.52, fontSize: 14 });
  txt(s, "Mesures Hardhat : question ≈ 160 k gas, vote ≈ 140 k, clôture + restitution de 10 votants ≈ 360 k. Hypothèses mainnet : 0,01 gwei (Arbitrum), 5 gwei (Ethereum), ETH à 3 000 €.", { x: 5.4, y: 6.0, w: 7.3, h: 0.7, fontSize: 12, color: K.soft });
  s.addNotes("Le projet tourne sur testnet : le budget opérationnel est nul, le gas est payé en ETH de test et le front est un simple dossier statique. Ce qui compte, c'est la consommation de gas mesurée par les tests : par résolution, environ 160 000 pour poser la question, 10 votes à 140 000 en moyenne, et 360 000 pour clore et rendre les jetons, soit près de 1,9 M ; environ 19 M pour une AG de 10 résolutions. La mise en place (déploiement 6,6 M, saisie des 10 lots 1 M, calcul des tantièmes 1,9 M) se fait une seule fois. À titre de perspective, la même AG coûterait moins d'un euro sur Arbitrum One, contre près de 290 euros sur Ethereum ; une mise en production demanderait surtout un audit de sécurité.");

  // ---------- 14. Conclusion ----------
  pres.addSection({ title: "Conclusion" });
  s = pres.addSlide({ masterName: "Couverture", sectionTitle: "Conclusion" });
  kicker(s, "Conclusion", null, 0.7, 0.75);
  s.addText("Un vote d'AG incontestable, vérifiable par tous", { placeholder: "title" });
  s.addText("Démo : la résidence Les Tilleuls, de la question au tampon A voté.", { placeholder: "body" });
  stamp(s, 0.7, 5.0, 2.6, 0.95, 32);
  txt(s, "Merci.", { x: 0.7, y: 6.1, w: 4, h: 0.55, fontSize: 28, bold: true });
  txt(s, "Des questions ?", { x: 0.7, y: 6.6, w: 4, h: 0.4, fontSize: 16, color: K.soft });
  txt(s, "CE QUE NOUS LIVRONS", { x: 8.1, y: 1.3, w: 4.6, h: 0.3, fontSize: 12, bold: true, color: K.pour, charSpacing: 1.5 });
  rect(s, 8.1, 1.7, 4.6, 0.06, K.pour);
  txt(s, lines(["3 contrats OpenZeppelin, 29 tests", "Interface copropriétaire, syndic et registre", "Code public sur GitHub"]), { x: 8.1, y: 1.95, w: 4.6, h: 1.7, fontSize: 16 });
  txt(s, "PISTES D'ÉVOLUTION", { x: 8.1, y: 4.0, w: 4.6, h: 0.3, fontSize: 12, bold: true, color: K.jaune, charSpacing: 1.5 });
  rect(s, 8.1, 4.4, 4.6, 0.06, K.jaune);
  txt(s, lines(["Vote par procuration (délégation de jetons)", "Échéance automatique et quorum", "Production sur Arbitrum One, après audit"]), { x: 8.1, y: 4.65, w: 4.6, h: 1.7, fontSize: 16 });
  s.addNotes("En résumé : un vote pondéré par les tantièmes, un PV infalsifiable et public, le tout testé gratuitement sur Arbitrum Sepolia, avec une interface réduite à l'essentiel. Enchaîner sur la démo : le syndic pose la question, deux copropriétaires votent en deux clics, le syndic clôt, les jetons reviennent, puis le registre montre qui détient quel poids. Pistes : procurations, échéance automatique et quorum, et une éventuelle mise en production après audit.");

  await pres.writeFile({ fileName: OUT });
  if (applyTheme) await applyTheme(OUT, THEME);
  console.log("wrote", OUT);
})().catch((e) => { console.error(e); process.exit(1); });
