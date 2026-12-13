// Envoi des transactions depuis le site : frais suffisants, et suivi qui survit à une accélération dans MetaMask.
const { expect } = require("chai");
const { ethers, network } = require("hardhat");
const { avecFrais, attendreConfirmation } = require("../../demo-web/front/envoi.js");

async function preparer() {
  const [syndic] = await ethers.getSigners();
  const registry = await ethers.deployContract("CoproWhitelist", [syndic.address, "AA1", "Adresse"]);
  const token = await ethers.deployContract("CoproToken", [await registry.getAddress(), "T", "T", 1]);
  const voting = await ethers.deployContract("AGVoting", [await registry.getAddress(), await token.getAddress(), "AG"]);
  await registry.setToken(await token.getAddress());
  await token.setVotingContract(await voting.getAddress());
  // Même chaîne que dans le navigateur : un fournisseur EIP-1193 et son JsonRpcSigner.
  const lecteur = new ethers.BrowserProvider(network.provider);
  const signataire = await lecteur.getSigner(syndic.address);
  return { voting, lecteur, signataire, ag: voting.connect(avecFrais(signataire, lecteur)) };
}

describe("Envoi des transactions depuis le site", function () {
  afterEach(() => network.provider.send("evm_setAutomine", [true]));

  it("propose des frais au-dessus du prix de base du réseau", async function () {
    const { ag, lecteur, voting } = await preparer();
    const base = (await lecteur.getBlock("latest")).baseFeePerGas;
    const tx = await ag.createResolution("Toiture", "");
    const recu = await attendreConfirmation(lecteur, tx, { pause: 10 });
    expect(recu.status).to.equal(1);
    expect((await lecteur.getTransaction(tx.hash)).maxFeePerGas).to.equal(base * 3n);
    expect(await voting.resolutionCount()).to.equal(1n);
  });

  it("termine quand la transaction a été remplacée (accélérée) puis validée", async function () {
    const { ag, lecteur, signataire, voting } = await preparer();
    await network.provider.send("evm_setAutomine", [false]);
    const tx = await ag.createResolution("Toiture", "");
    const remplacante = await voting.createResolution.populateTransaction("Toiture", "");
    await signataire.sendUncheckedTransaction({ ...remplacante, gasLimit: 500000n, nonce: tx.nonce, maxFeePerGas: tx.maxFeePerGas * 2n, maxPriorityFeePerGas: tx.maxPriorityFeePerGas * 2n });
    await network.provider.send("evm_mine");
    expect(await attendreConfirmation(lecteur, tx, { pause: 10 })).to.equal(null);
    expect(await voting.resolutionCount()).to.equal(1n);
  });

  it("prévient quand la confirmation tarde, sans abandonner", async function () {
    const { ag, lecteur } = await preparer();
    await network.provider.send("evm_setAutomine", [false]);
    const tx = await ag.createResolution("Toiture", "");
    let prevenu = false;
    setTimeout(() => network.provider.send("evm_mine"), 300);
    const recu = await attendreConfirmation(lecteur, tx, { pause: 10, lent: 50, onLent: () => (prevenu = true) });
    expect(prevenu).to.equal(true);
    expect(recu.status).to.equal(1);
  });
});
