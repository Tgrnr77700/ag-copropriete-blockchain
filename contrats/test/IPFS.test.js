const { expect } = require("chai");
const { empreinte, envoyerIPFS } = require("../../demo-web/front/ipfs.js");

describe("PV : empreinte et envoi IPFS", function () {
  it("calcule l'empreinte SHA-256 au format bytes32", async function () {
    expect(await empreinte(new TextEncoder().encode("abc"))).to.equal(
      "0xba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });

  it("envoie le fichier à Pinata avec le jeton et renvoie le CID", async function () {
    let appel;
    const faux = async (url, options) => { appel = { url, options }; return { ok: true, json: async () => ({ IpfsHash: "bafyExemple" }) }; };
    expect(await envoyerIPFS(new Blob(["pv"]), "PV.pdf", "jeton-de-test", faux)).to.equal("bafyExemple");
    expect(appel.url).to.equal("https://api.pinata.cloud/pinning/pinFileToIPFS");
    expect(appel.options.headers.Authorization).to.equal("Bearer jeton-de-test");
    expect(appel.options.body.get("file").name).to.equal("PV.pdf");
  });

  it("signale un refus du service", async function () {
    const faux = async () => ({ ok: false, status: 401 });
    let erreur;
    await envoyerIPFS(new Blob(["pv"]), "PV.pdf", "mauvais", faux).catch((e) => (erreur = e.message));
    expect(erreur).to.contain("401");
  });
});
