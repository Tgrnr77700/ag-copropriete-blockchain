const { expect } = require("chai");
const { lignesPV, texteImprimable } = require("../../demo-web/front/pv.js");

const AG = {
  referenceAG: "AG ordinaire 2026", immatriculation: "AB1-234-567", adresse: "8 allée des Tilleuls, 69003 Lyon",
  reseau: "Hardhat local", chainId: 31337, contratVote: "0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0", date: "13/12/2026",
  resolutions: [{
    id: 0, titre: "Ravalement", description: "Devis de 84 000 EUR", majorite: 0, statut: "Approuvee",
    pour: 576n, contre: 232n, abst: 192n, total: 1000n, tetes: [4n, 4n, 2n, 10n],
    votes: [{ adresse: "0x70997970C51812dc3A010C7d01b50e0d17dc79C8", choix: 0, poids: 160n }],
  }],
};

describe("Procès-verbal", function () {
  const texte = () => lignesPV(AG).map((l) => l.texte).join("\n");

  it("identifie la copropriété, l'AG et le contrat qui fait foi", function () {
    for (const attendu of ["AB1-234-567", "8 allée des Tilleuls", "AG ordinaire 2026", AG.contratVote, "31337"]) {
      expect(texte()).to.contain(attendu);
    }
  });

  it("donne pour chaque résolution la règle, les voix, la décision et le détail des votes", function () {
    for (const attendu of ["Ravalement", "article 24", "Pour : 576", "Contre : 232", "Abstention : 192", "ADOPTÉE",
      "0x70997970C51812dc3A010C7d01b50e0d17dc79C8", "Pour, 160 voix"]) {
      expect(texte()).to.contain(attendu);
    }
  });

  it("remplace les caractères que les polices PDF standard ne savent pas écrire", function () {
    expect(texteImprimable("1 000 voix — l’AG « 🏠 »")).to.equal("1 000 voix - l'AG « ? »");
  });
});
