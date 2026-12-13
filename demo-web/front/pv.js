/* Procès-verbal d'AG : contenu (lignesPV) et rendu PDF (pdfPV). Lu par app.js et par les tests (Node). */
(function (racine) {
  const MAJORITES = [
    "majorité simple (article 24) : plus de Pour que de Contre",
    "majorité absolue (article 25) : Pour supérieur à la moitié des voix",
    "double majorité (article 26) : deux tiers des voix et majorité des copropriétaires",
  ];
  const DECISIONS = { Approuvee: "ADOPTÉE", Rejetee: "REJETÉE", Cloturee: "SANS DÉCISION (aucun suffrage exprimé)" };
  const CHOIX = ["Pour", "Contre", "Abstention"];

  // Les polices standard des PDF ne connaissent que le Latin-1.
  function texteImprimable(s) {
    return String(s)
      .replace(/[  ]/g, " ")
      .replace(/[‘’]/g, "'")
      .replace(/[–—]/g, "-")
      .replace(/…/g, "...")
      .replace(/€/g, "EUR")
      .replace(/[^\x20-\x7e\xa1-\xff]/gu, "?");
  }

  function lignesPV(ag) {
    const l = [];
    const ajouter = (type, texte) => l.push({ type, texte });
    ajouter("titre", "Procès-verbal d'assemblée générale");
    ajouter("texte", ag.referenceAG);
    ajouter("texte", `Copropriété : ${ag.adresse}`);
    ajouter("texte", `Immatriculation : ${ag.immatriculation}`);
    ajouter("texte", `Édité le ${ag.date}`);
    ajouter("texte", `Réseau : ${ag.reseau} (chainId ${ag.chainId})`);
    ajouter("texte", `Contrat de vote : ${ag.contratVote}`);
    ag.resolutions.forEach((r, i) => {
      ajouter("section", `Résolution ${i + 1} : ${r.titre}`);
      if (r.description) ajouter("texte", r.description);
      ajouter("texte", `Règle : ${MAJORITES[r.majorite]}`);
      ajouter("texte", `Pour : ${r.pour} · Contre : ${r.contre} · Abstention : ${r.abst} · sur ${r.total} voix`);
      ajouter("texte", `En nombre : ${r.tetes[0]} pour, ${r.tetes[1]} contre, ${r.tetes[2]} abstention, sur ${r.tetes[3]} copropriétaires`);
      ajouter("decision", `Décision : ${DECISIONS[r.statut]}`);
      r.votes.forEach((v) => ajouter("vote", `${v.adresse} : ${CHOIX[v.choix]}, ${v.poids} voix`));
    });
    ajouter("section", "Vérification");
    ajouter("texte", "Les résultats ci-dessus sont lus sur la blockchain : ils se contrôlent sur le contrat de vote indiqué en tête.");
    return l;
  }

  const STYLES = { titre: [18, "bold", 10], section: [13, "bold", 8], decision: [11, "bold", 2], texte: [10.5, "normal", 1], vote: [8.5, "normal", 0] };

  function pdfPV(lignes, jsPDF) {
    const doc = new jsPDF({ unit: "mm", format: "a4" });
    const marge = 18;
    let y = marge;
    for (const { type, texte } of lignes) {
      const [taille, graisse, avant] = STYLES[type];
      doc.setFont("helvetica", graisse).setFontSize(taille);
      y += avant;
      for (const morceau of doc.splitTextToSize(texteImprimable(texte), 210 - 2 * marge)) {
        if (y > 297 - marge) { doc.addPage(); y = marge; }
        doc.text(morceau, marge, y);
        y += taille * 0.48;
      }
    }
    return doc;
  }

  const api = { lignesPV, pdfPV, texteImprimable };
  if (typeof module === "object" && module.exports) module.exports = api;
  else racine.PV = api;
})(typeof window === "undefined" ? globalThis : window);
