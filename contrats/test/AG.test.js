const { expect } = require("chai");
const { ethers } = require("hardhat");
const { loadFixture } = require("@nomicfoundation/hardhat-toolbox/network-helpers");

const POUR = 0, CONTRE = 1, ABSTENTION = 2;
const EN_COURS = 0, APPROUVEE = 1, REJETEE = 2, CLOTUREE = 3;
const ART24 = 0, ART25 = 1, ART26 = 2;

async function deployFixture() {
  const [syndic, alice, bob, carol, dave, intrus, nouveauSyndic] = await ethers.getSigners();

  const registry = await ethers.deployContract("CoproWhitelist", [
    syndic.address,
    "AA1-234-567",
    "12 rue des Lilas, 75011 Paris",
  ]);
  const token = await ethers.deployContract("CoproToken", [
    await registry.getAddress(),
    "Tantiemes Residence des Lilas",
    "TLIL",
    1,
  ]);
  const voting = await ethers.deployContract("AGVoting", [
    await registry.getAddress(),
    await token.getAddress(),
    "AG ordinaire 2026",
  ]);
  await registry.setToken(await token.getAddress());
  await token.setVotingContract(await voting.getAddress());

  // 1000 tantièmes : alice 400, bob 350, carol 250 (les jetons sont émis automatiquement à l'inscription)
  const lots = [[alice, 400n], [bob, 350n], [carol, 250n]];
  for (const [s, t] of lots) {
    await registry.addCoproprietaire(s.address, t);
  }

  async function voter(signer, id, choix) {
    const bal = await token.balanceOf(signer.address);
    await token.connect(signer).approve(await voting.getAddress(), bal);
    return voting.connect(signer).vote(id, choix);
  }

  return { registry, token, voting, syndic, alice, bob, carol, dave, intrus, nouveauSyndic, voter };
}

describe("CoproWhitelist", function () {
  it("stocke les infos de la copropriété et les tantièmes", async function () {
    const { registry, voting, alice } = await loadFixture(deployFixture);
    expect(await registry.immatriculation()).to.equal("AA1-234-567");
    expect(await voting.adresseBien()).to.equal("12 rue des Lilas, 75011 Paris");
    expect(await voting.referenceAG()).to.equal("AG ordinaire 2026");
    expect(await registry.tantiemes(alice.address)).to.equal(400n);
    expect(await registry.totalTantiemes()).to.equal(1000n);
    expect(await registry.getCoproprietaires()).to.have.lengthOf(3);
    expect(await registry.hasRole(await registry.COPROPRIETAIRE_ROLE(), alice.address)).to.be.true;
  });

  it("réserve la gestion de la whitelist au syndic", async function () {
    const { registry, alice, dave } = await loadFixture(deployFixture);
    await expect(registry.connect(alice).addCoproprietaire(dave.address, 10))
      .to.be.revertedWithCustomError(registry, "AccessControlUnauthorizedAccount");
    await expect(registry.addCoproprietaire(dave.address, 0))
      .to.be.revertedWithCustomError(registry, "TantiemesNuls");
  });

  it("retire un copropriétaire et brûle ses jetons", async function () {
    const { registry, token, bob } = await loadFixture(deployFixture);
    await registry.removeCoproprietaire(bob.address);
    expect(await token.balanceOf(bob.address)).to.equal(0n);
    expect(await registry.isWhitelisted(bob.address)).to.be.false;
    expect(await registry.totalTantiemes()).to.equal(650n);
    expect(await registry.getCoproprietaires()).to.have.lengthOf(2);
    expect(await token.totalSupply()).to.equal(650n);
  });

  it("transfère la propriété et les rôles au nouveau syndic", async function () {
    const { registry, syndic, nouveauSyndic, dave } = await loadFixture(deployFixture);
    const SYNDIC = await registry.SYNDIC_ROLE();
    await registry.transferOwnership(nouveauSyndic.address);
    expect(await registry.owner()).to.equal(nouveauSyndic.address);
    expect(await registry.hasRole(SYNDIC, nouveauSyndic.address)).to.be.true;
    expect(await registry.hasRole(SYNDIC, syndic.address)).to.be.false;
    await expect(registry.addCoproprietaire(dave.address, 10))
      .to.be.revertedWithCustomError(registry, "AccessControlUnauthorizedAccount");
    await registry.connect(nouveauSyndic).addCoproprietaire(dave.address, 10);
  });
});

describe("CoproToken", function () {
  it("a 0 décimale et un solde égal aux tantièmes", async function () {
    const { token, alice } = await loadFixture(deployFixture);
    expect(await token.decimals()).to.equal(0);
    expect(await token.balanceOf(alice.address)).to.equal(400n);
    expect(await token.totalSupply()).to.equal(1000n);
  });

  it("refuse de minter au-delà des tantièmes ou hors whitelist", async function () {
    const { token, alice, intrus } = await loadFixture(deployFixture);
    await expect(token.mint(alice.address, 1)).to.be.revertedWithCustomError(token, "DepasseTantiemes");
    await expect(token.connect(alice).synchroniser(alice.address)).to.be.revertedWithCustomError(token, "PasAutorise");
    await expect(token.mint(intrus.address, 1)).to.be.revertedWithCustomError(token, "NonWhitelisted");
    await expect(token.connect(alice).mint(alice.address, 1)).to.be.revertedWithCustomError(token, "PasSyndic");
  });

  it("refuse tout transfert vers une adresse non whitelistée", async function () {
    const { token, alice, intrus } = await loadFixture(deployFixture);
    await expect(token.connect(alice).transfer(intrus.address, 1))
      .to.be.revertedWithCustomError(token, "NonWhitelisted").withArgs(intrus.address);
  });

  it("refuse aussi les transferts entre copropriétaires (association stricte)", async function () {
    const { token, alice, bob } = await loadFixture(deployFixture);
    await expect(token.connect(alice).transfer(bob.address, 1))
      .to.be.revertedWithCustomError(token, "TransfertNonAutorise");
  });
});

describe("AGVoting", function () {
  it("déroule un vote complet article 24 et restitue les jetons", async function () {
    const { voting, token, alice, bob, carol, voter } = await loadFixture(deployFixture);
    await expect(voting.createResolution("Ravalement", "Ravalement de la façade sur rue"))
      .to.emit(voting, "ResolutionCreated").withArgs(0, "Ravalement", ART24);

    await expect(voter(alice, 0, POUR)).to.emit(voting, "Voted").withArgs(0, alice.address, POUR, 400n, 400n);
    await voter(bob, 0, CONTRE);
    await voter(carol, 0, ABSTENTION);

    expect(await token.balanceOf(alice.address)).to.equal(0n);
    expect(await token.lockedOf(alice.address)).to.equal(400n);
    expect(await token.balanceOf(await voting.getAddress())).to.equal(1000n);

    let r = await voting.getResolution(0);
    expect([r.pour, r.contre, r.abstention, r.statut]).to.deep.equal([400n, 350n, 250n, BigInt(EN_COURS)]);

    await expect(voting.closeResolution(0))
      .to.emit(voting, "ResolutionClosed").withArgs(0, APPROUVEE, 400n, 350n, 250n)
      .and.to.emit(voting, "TokensRestitues").withArgs(0, 3, true);

    r = await voting.getResolution(0);
    expect(r.statut).to.equal(APPROUVEE);
    for (const [s, t] of [[alice, 400n], [bob, 350n], [carol, 250n]]) {
      expect(await token.balanceOf(s.address)).to.equal(t);
    }
    expect(await token.balanceOf(await voting.getAddress())).to.equal(0n);
    // la trace du vote reste consultable après restitution
    const v = await voting.getVote(0, bob.address);
    expect([v.choix, v.poids]).to.deep.equal([BigInt(CONTRE), 350n]);
  });

  it("permet de réutiliser les jetons pour la résolution suivante", async function () {
    const { voting, alice, bob, voter } = await loadFixture(deployFixture);
    await voting.createResolution("R1", "");
    await voter(alice, 0, POUR);
    await voting.closeResolution(0);
    await voting.createResolution("R2", "");
    await voter(alice, 1, CONTRE);
    await voter(bob, 1, POUR);
    await voting.closeResolution(1);
    expect((await voting.getResolution(1)).statut).to.equal(REJETEE); // 350 Pour < 400 Contre
  });

  it("applique les majorités des articles 25 et 26 sur le total des tantièmes", async function () {
    const { voting, alice, bob, carol, voter } = await loadFixture(deployFixture);
    // Art. 25 : 400 Pour seulement -> 400 <= 500 -> rejetée même sans opposition
    await voting.createResolutionWithMajority("Travaux art. 25", "", ART25);
    await voter(alice, 0, POUR);
    await voter(carol, 0, ABSTENTION);
    await voting.closeResolution(0);
    expect((await voting.getResolution(0)).statut).to.equal(REJETEE);

    // Art. 26 : 2 copropriétaires sur 3 ET 400 + 350 = 750 >= 666,67 -> approuvée
    await voting.createResolutionWithMajority("Vente partie commune", "", ART26);
    await voter(alice, 1, POUR);
    await voter(bob, 1, POUR);
    await voter(carol, 1, CONTRE);
    await voting.closeResolution(1);
    expect((await voting.getResolution(1)).statut).to.equal(APPROUVEE);
  });

  it("clôture sans décision quand il n'y a aucun suffrage exprimé", async function () {
    const { voting, carol, voter } = await loadFixture(deployFixture);
    await voting.createResolution("R", "");
    await voter(carol, 0, ABSTENTION);
    await voting.closeResolution(0);
    expect((await voting.getResolution(0)).statut).to.equal(CLOTUREE);
  });

  it("vote en une transaction avec permit (EIP-2612)", async function () {
    const { voting, token, alice } = await loadFixture(deployFixture);
    await voting.createResolution("R", "");
    const deadline = BigInt((await ethers.provider.getBlock("latest")).timestamp + 3600);
    const { chainId } = await ethers.provider.getNetwork();
    const sig = ethers.Signature.from(await alice.signTypedData(
      { name: await token.name(), version: "1", chainId, verifyingContract: await token.getAddress() },
      { Permit: [
        { name: "owner", type: "address" }, { name: "spender", type: "address" },
        { name: "value", type: "uint256" }, { name: "nonce", type: "uint256" },
        { name: "deadline", type: "uint256" },
      ] },
      { owner: alice.address, spender: await voting.getAddress(), value: 400n,
        nonce: await token.nonces(alice.address), deadline },
    ));
    await voting.connect(alice).voteWithPermit(0, POUR, deadline, sig.v, sig.r, sig.s);
    expect((await voting.getResolution(0)).pour).to.equal(400n);
  });

  it("refuse double vote, non-copropriétaire, vote après clôture et contrôle les rôles", async function () {
    const { voting, alice, intrus, voter } = await loadFixture(deployFixture);
    await voting.createResolution("R", "");
    await expect(voting.createResolution("R bis", ""))
      .to.be.revertedWithCustomError(voting, "ResolutionDejaOuverte");
    await expect(voting.connect(alice).createResolution("X", ""))
      .to.be.revertedWithCustomError(voting, "PasSyndic");
    await expect(voting.connect(intrus).vote(0, POUR))
      .to.be.revertedWithCustomError(voting, "PasCoproprietaire");
    await voter(alice, 0, POUR);
    await expect(voting.connect(alice).vote(0, CONTRE))
      .to.be.revertedWithCustomError(voting, "DejaVote");
    await expect(voting.connect(alice).closeResolution(0))
      .to.be.revertedWithCustomError(voting, "PasSyndic");
    await voting.closeResolution(0);
    await expect(voter(alice, 0, POUR)).to.be.revertedWithCustomError(voting, "ResolutionNonOuverte");
  });

  it("empêche de retirer un copropriétaire dont les jetons sont déposés", async function () {
    const { registry, voting, alice, voter } = await loadFixture(deployFixture);
    await voting.createResolution("R", "");
    await voter(alice, 0, POUR);
    await expect(registry.removeCoproprietaire(alice.address))
      .to.be.revertedWithCustomError(registry, "JetonsEnCoursDeVote");
  });

  it("refuse une restitution supplémentaire quand tout a déjà été rendu", async function () {
    const { voting, alice, voter } = await loadFixture(deployFixture);
    await voting.createResolution("R", "");
    await voter(alice, 0, POUR);
    await voting.closeResolution(0);
    await expect(voting.restituer(0, 10)).to.be.revertedWithCustomError(voting, "RestitutionDejaTerminee");
  });
});

describe("Sécurité : réentrance pendant la restitution", function () {
  it("bloque un rappel de restituer() depuis le transfert de restitution", async function () {
    const [syndic, alice, bob] = await ethers.getSigners();
    const registry = await ethers.deployContract("CoproWhitelist", [syndic.address, "X", "Y"]);
    const evil = await ethers.deployContract("ReentrantToken");
    const voting = await ethers.deployContract("AGVoting", [
      await registry.getAddress(), await evil.getAddress(), "AG",
    ]);
    await evil.setVoting(await voting.getAddress());
    for (const s of [alice, bob]) {
      await registry.addCoproprietaire(s.address, 100);
      await evil.mint(s.address, 100);
      await evil.connect(s).approve(await voting.getAddress(), 100);
    }
    await voting.createResolution("R", "");
    await voting.connect(alice).vote(0, POUR);
    await voting.connect(bob).vote(0, CONTRE);
    await evil.arm();
    await expect(voting.closeResolution(0))
      .to.be.revertedWithCustomError(voting, "ReentrancyGuardReentrantCall");
  });
});

// ---------------------------------------------------------------------------
// Lots, calcul des tantièmes et rapport wallet <-> tantièmes
// ---------------------------------------------------------------------------
const { TYPES, LOTS, VOTE_EXEMPLE } = require("../scripts/residence-tilleuls");

async function tilleulsFixture(taux = 1n) {
  const signers = await ethers.getSigners();
  const syndic = signers[0];
  const registry = await ethers.deployContract("CoproWhitelist", [syndic.address, "AB1-234-567", "Les Tilleuls"]);
  const token = await ethers.deployContract("CoproToken", [await registry.getAddress(), "Tilleuls", "TIL", taux]);
  const voting = await ethers.deployContract("AGVoting", [await registry.getAddress(), await token.getAddress(), "AG 2026"]);
  await registry.setToken(await token.getAddress());
  await token.setVotingContract(await voting.getAddress());
  const owners = signers.slice(1, 1 + LOTS.length);
  for (let i = 0; i < LOTS.length; i++) {
    await registry.addLot(owners[i].address, TYPES[LOTS[i].type], LOTS[i].surface, 100);
  }
  return { registry, token, voting, syndic, owners, autre: signers[17], autre2: signers[18] };
}
const tilleuls = () => tilleulsFixture(1n);
const tilleulsTaux10 = () => tilleulsFixture(10n);

describe("Lots et tantièmes : résidence Les Tilleuls", function () {
  it("ne whitelist personne tant que les tantièmes ne sont pas figés", async function () {
    const { registry, token, owners } = await loadFixture(tilleuls);
    expect(await registry.lotCount()).to.equal(10n);
    expect(await registry.isWhitelisted(owners[0].address)).to.be.false;
    expect(await token.totalSupply()).to.equal(0n);
  });

  it("calcule 1 000 tantièmes au prorata des surfaces (T4 = 160, T3 = 128, T2 = 96, T1 = 58)", async function () {
    const { registry, token, owners } = await loadFixture(tilleuls);
    const [apercu] = await registry.simulerTantiemes(1000);
    expect(apercu.map(Number)).to.deep.equal([160, 160, 128, 128, 96, 96, 58, 58, 58, 58]);

    await expect(registry.figerTantiemes(1000)).to.emit(registry, "TantiemesFiges");
    expect(await registry.totalTantiemes()).to.equal(1000n);
    expect(await registry.tantiemes(owners[0].address)).to.equal(160n); // T4
    expect(await registry.tantiemes(owners[9].address)).to.equal(58n); // T1
    expect(await token.balanceOf(owners[0].address)).to.equal(160n); // jetons émis automatiquement
    expect(await token.totalSupply()).to.equal(1000n);
    expect(await registry.nombreCoproprietaires()).to.equal(10n);

    const fiche = await registry.getCoproprietaire(owners[0].address);
    expect(fiche.lots[0].typeLot).to.equal(TYPES.T4);
    expect(fiche.lots[0].surfaceM2).to.equal(80n);
    expect(fiche.tantiemes_).to.equal(160n);
    expect(fiche.milliemes).to.equal(160n);
    expect(fiche.poidsVote).to.equal(160n);

    const rep = await registry.getRepartition();
    expect(rep.comptes).to.have.lengthOf(10);
    expect(rep.tantiemes_.reduce((a, b) => a + b, 0n)).to.equal(1000n);

    await expect(registry.figerTantiemes(1000)).to.be.revertedWithCustomError(registry, "EtatDejaFige");
    await expect(registry.addLot(owners[0].address, TYPES.Cave, 5, 100))
      .to.be.revertedWithCustomError(registry, "EtatDejaFige");
  });

  it("reproduit le vote d'exemple des slides : 576 Pour, 232 Contre, 192 Abstention -> approuvée", async function () {
    const { registry, token, voting, owners } = await loadFixture(tilleuls);
    await registry.figerTantiemes(1000);
    await voting.createResolution("Ravalement de façade", "");
    for (let i = 0; i < owners.length; i++) {
      await token.connect(owners[i]).approve(await voting.getAddress(), await token.balanceOf(owners[i].address));
      await voting.connect(owners[i]).vote(0, VOTE_EXEMPLE[i]);
    }
    const r = await voting.getResolution(0);
    expect([r.pour, r.contre, r.abstention]).to.deep.equal([576n, 232n, 192n]);
    const tetes = await voting.getDecompteTetes(0);
    expect([tetes.nbPour, tetes.nbContre, tetes.nbAbstention]).to.deep.equal([4n, 4n, 2n]);
    await voting.closeResolution(0);
    expect((await voting.getResolution(0)).statut).to.equal(APPROUVEE);
    expect(await token.balanceOf(owners[0].address)).to.equal(160n); // jetons restitués
  });

  it("applique le taux jeton/tantième (10 jetons par tantième)", async function () {
    const { registry, token, owners } = await loadFixture(tilleulsTaux10);
    await registry.figerTantiemes(1000);
    expect(await token.tauxJetonParTantieme()).to.equal(10n);
    expect(await token.balanceOf(owners[0].address)).to.equal(1600n);
    expect(await token.totalSupply()).to.equal(10000n);
    expect((await registry.getCoproprietaire(owners[0].address)).poidsVote).to.equal(1600n);
  });

  it("transfère les tantièmes et les jetons lors de la vente d'un lot", async function () {
    const { registry, token, owners, autre } = await loadFixture(tilleuls);
    await registry.figerTantiemes(1000);
    await expect(registry.transferLot(0, autre.address))
      .to.emit(registry, "LotTransfere").withArgs(0, owners[0].address, autre.address, 160n);
    expect(await registry.isWhitelisted(owners[0].address)).to.be.false;
    expect(await token.balanceOf(owners[0].address)).to.equal(0n);
    expect(await token.balanceOf(autre.address)).to.equal(160n);
    expect(await registry.totalTantiemes()).to.equal(1000n);
    // un wallet peut détenir plusieurs lots : il cumule les tantièmes
    await registry.transferLot(9, autre.address);
    expect(await registry.tantiemes(autre.address)).to.equal(218n);
    expect((await registry.getLotsDe(autre.address)).map(Number)).to.deep.equal([0, 9]);
  });

  it("bloque la vente d'un lot dont les jetons sont déposés sur un vote", async function () {
    const { registry, token, voting, owners, autre } = await loadFixture(tilleuls);
    await registry.figerTantiemes(1000);
    await voting.createResolution("R", "");
    await token.connect(owners[0]).approve(await voting.getAddress(), 160);
    await voting.connect(owners[0]).vote(0, POUR);
    await expect(registry.transferLot(0, autre.address))
      .to.be.revertedWithCustomError(registry, "JetonsEnCoursDeVote");
  });
});

describe("Lots : barème, arrondis et variantes", function () {
  async function vide() {
    const [syndic, a, b, c] = await ethers.getSigners();
    const registry = await ethers.deployContract("CoproWhitelist", [syndic.address, "X", "Y"]);
    const token = await ethers.deployContract("CoproToken", [await registry.getAddress(), "T", "T", 1]);
    await registry.setToken(await token.getAddress());
    return { registry, token, a, b, c };
  }

  it("pondère par type de lot et par situation (barème consultable)", async function () {
    const { registry, a, b } = await loadFixture(vide);
    expect((await registry.getBareme()).map(Number)).to.deep.equal([100, 100, 100, 100, 100, 120, 50, 30, 100]);
    await registry.addLot(a.address, TYPES.T2, 40, 100); // 40 x 100 % x 100 %
    await registry.addLot(b.address, TYPES.Parking, 40, 100); // 40 x 50 % -> moitié moins
    await registry.addLot(b.address, TYPES.T2, 40, 150); // même T2 mais situation 150 % (dernier étage, vue)
    // surfaces pondérées 1 : 0,5 : 1,5 -> 1000 tantièmes = 333 / 167 / 500
    await registry.figerTantiemes(1000);
    expect(await registry.tantiemes(a.address)).to.equal(333n);
    expect(await registry.tantiemes(b.address)).to.equal(667n);
  });

  it("répartit le reste par la méthode du plus fort reste (somme exacte)", async function () {
    const { registry, a, b, c } = await loadFixture(vide);
    for (const s of [a, b, c]) await registry.addLot(s.address, TYPES.T1, 30, 100);
    await registry.figerTantiemes(1000);
    expect(await registry.tantiemes(a.address)).to.equal(334n); // premier saisi en cas d'égalité
    expect(await registry.tantiemes(b.address)).to.equal(333n);
    expect(await registry.totalTantiemes()).to.equal(1000n);
  });

  it("permet de modifier le barème avant le calcul seulement", async function () {
    const { registry, a } = await loadFixture(vide);
    await registry.setCoefType(TYPES.Cave, 20);
    await registry.addLot(a.address, TYPES.Cave, 10, 100);
    await registry.figerTantiemes(100);
    await expect(registry.setCoefType(TYPES.Cave, 25)).to.be.revertedWithCustomError(registry, "EtatDejaFige");
  });

  it("accepte des tantièmes importés de l'état descriptif de division", async function () {
    const { registry, token, a } = await loadFixture(vide);
    await registry.addLotAvecTantiemes(a.address, TYPES.T3, 70, 123);
    expect(await registry.tantiemes(a.address)).to.equal(123n);
    expect(await token.balanceOf(a.address)).to.equal(123n);
  });
});

describe("Règles de majorité liées au poids", function () {
  it("article 22 : plafonne la voix d'un copropriétaire majoritaire à la somme des autres", async function () {
    const [syndic, gros, petit] = await ethers.getSigners();
    const registry = await ethers.deployContract("CoproWhitelist", [syndic.address, "X", "Y"]);
    const token = await ethers.deployContract("CoproToken", [await registry.getAddress(), "T", "T", 1]);
    const voting = await ethers.deployContract("AGVoting", [await registry.getAddress(), await token.getAddress(), "AG"]);
    await registry.setToken(await token.getAddress());
    await token.setVotingContract(await voting.getAddress());
    await registry.addCoproprietaire(gros.address, 700);
    await registry.addCoproprietaire(petit.address, 300);
    await voting.createResolution("R", "");
    await token.connect(gros).approve(await voting.getAddress(), 700);
    await expect(voting.connect(gros).vote(0, POUR))
      .to.emit(voting, "Voted").withArgs(0, gros.address, POUR, 700n, 300n);
    await token.connect(petit).approve(await voting.getAddress(), 300);
    await voting.connect(petit).vote(0, CONTRE);
    await voting.closeResolution(0);
    const r = await voting.getResolution(0);
    expect([r.pour, r.contre, r.statut]).to.deep.equal([300n, 300n, BigInt(REJETEE)]); // égalité -> rejetée
    expect(await token.balanceOf(gros.address)).to.equal(700n); // tous ses jetons lui sont rendus
  });

  it("article 26 : exige aussi la majorité des copropriétaires en nombre", async function () {
    const [syndic, a, b, c, d, e] = await ethers.getSigners();
    const registry = await ethers.deployContract("CoproWhitelist", [syndic.address, "X", "Y"]);
    const token = await ethers.deployContract("CoproToken", [await registry.getAddress(), "T", "T", 1]);
    const voting = await ethers.deployContract("AGVoting", [await registry.getAddress(), await token.getAddress(), "AG"]);
    await registry.setToken(await token.getAddress());
    await token.setVotingContract(await voting.getAddress());
    for (const [s, t] of [[a, 400], [b, 350], [c, 100], [d, 100], [e, 50]]) await registry.addCoproprietaire(s.address, t);
    await voting.createResolutionWithMajority("Vente d'une partie commune", "", ART26);
    // a + b = 750 tantièmes Pour (>= 2/3 de 1000) mais seulement 2 copropriétaires sur 5
    for (const s of [a, b]) {
      await token.connect(s).approve(await voting.getAddress(), await token.balanceOf(s.address));
      await voting.connect(s).vote(0, POUR);
    }
    await voting.closeResolution(0);
    expect((await voting.getResolution(0)).pour).to.equal(750n);
    expect((await voting.getResolution(0)).statut).to.equal(REJETEE);
  });
});

describe("Intégrité d'un vote ouvert", function () {
  it("refuse d'envoyer des jetons au contrat de vote sans voter (ils y resteraient bloqués)", async function () {
    const { token, voting, alice } = await loadFixture(deployFixture);
    await expect(token.connect(alice).transfer(await voting.getAddress(), 400))
      .to.be.revertedWithCustomError(token, "TransfertNonAutorise");
  });

  it("gèle la composition de la copropriété tant qu'une résolution est ouverte", async function () {
    const { registry, voting, bob, carol, dave } = await loadFixture(deployFixture);
    await voting.createResolution("Toiture", "");
    await expect(registry.addCoproprietaire(dave.address, 5000)).to.be.revertedWithCustomError(registry, "VoteOuvert");
    await expect(registry.removeCoproprietaire(bob.address)).to.be.revertedWithCustomError(registry, "VoteOuvert");
    await expect(registry.transferLot(2, dave.address)).to.be.revertedWithCustomError(registry, "VoteOuvert");
    await voting.closeResolution(0);
    await registry.transferLot(2, dave.address);
    expect(await registry.tantiemes(carol.address)).to.equal(0n);
  });
});

describe("Empreinte du procès-verbal", function () {
  const H = ethers.id("pv signé"), AUTRE = ethers.id("autre fichier");

  async function agClose() {
    const f = await loadFixture(deployFixture);
    await f.voting.createResolution("Toiture", "");
    await f.voting.closeResolution(0);
    return f;
  }

  it("enregistre l'empreinte et le CID du PV d'une AG, lisibles par tous", async function () {
    const { voting, intrus } = await agClose();
    await expect(voting.publierPV(0, H, "bafyExemple")).to.emit(voting, "PVPublie").withArgs(0, H, "bafyExemple");
    const [empreinte, cid] = await voting.connect(intrus).getPV(0);
    expect(empreinte).to.equal(H);
    expect(cid).to.equal("bafyExemple");
  });

  it("interdit de remplacer un PV publié, mais permet d'ajouter le CID plus tard", async function () {
    const { voting } = await agClose();
    await voting.publierPV(0, H, "");
    await expect(voting.publierPV(0, AUTRE, "x")).to.be.revertedWithCustomError(voting, "PVDejaPublie");
    await voting.publierPV(0, H, "bafyExemple");
    await expect(voting.publierPV(0, H, "bafyAutre")).to.be.revertedWithCustomError(voting, "PVDejaPublie");
  });

  it("réserve la publication au syndic, après clôture, pour une AG qui existe", async function () {
    const { voting, alice } = await loadFixture(deployFixture);
    await expect(voting.publierPV(0, H, "")).to.be.revertedWithCustomError(voting, "PVSansDecision");
    await voting.createResolution("Toiture", "");
    await expect(voting.publierPV(0, H, "")).to.be.revertedWithCustomError(voting, "ResolutionDejaOuverte");
    await voting.closeResolution(0);
    await expect(voting.connect(alice).publierPV(0, H, "")).to.be.revertedWithCustomError(voting, "PasSyndic");
    await expect(voting.publierPV(7, H, "")).to.be.revertedWithCustomError(voting, "PVSansDecision");
    await expect(voting.publierPV(0, ethers.ZeroHash, "")).to.be.revertedWithCustomError(voting, "EmpreinteVide");
  });
});

describe("Nouvelle AG et son propre PV", function () {
  it("rattache les questions suivantes à la nouvelle AG, qui reçoit son propre PV", async function () {
    const { voting, alice } = await loadFixture(deployFixture);
    await voting.createResolution("Toiture", "");
    await voting.closeResolution(0);
    await voting.publierPV(0, ethers.id("pv 1"), "");
    await expect(voting.connect(alice).nouvelleAG("AG extraordinaire 2026")).to.be.revertedWithCustomError(voting, "PasSyndic");
    await expect(voting.nouvelleAG("AG extraordinaire 2026")).to.emit(voting, "AGOuverte").withArgs(1, "AG extraordinaire 2026");
    expect(await voting.referenceAG()).to.equal("AG extraordinaire 2026");
    await voting.createResolution("Local vélos", "");
    expect((await voting.getResolutionDetails(1))[4]).to.equal("AG extraordinaire 2026");
    await expect(voting.nouvelleAG("Autre")).to.be.revertedWithCustomError(voting, "ResolutionDejaOuverte");
    await voting.closeResolution(1);
    await voting.publierPV(1, ethers.id("pv 2"), "bafyExemple");
    expect((await voting.getPV(1))[1]).to.equal("bafyExemple");
    expect((await voting.getPV(0))[0]).to.equal(ethers.id("pv 1"));
  });
});
