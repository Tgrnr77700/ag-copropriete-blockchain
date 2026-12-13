/* PV signé : empreinte SHA-256 (inscrite on-chain) et envoi facultatif sur IPFS via Pinata. */
(function (racine) {
  async function empreinte(octets) {
    const h = await globalThis.crypto.subtle.digest("SHA-256", octets);
    return "0x" + [...new Uint8Array(h)].map(o => o.toString(16).padStart(2, "0")).join("");
  }
  // Le jeton Pinata est saisi à l'écran à chaque envoi : il n'est ni enregistré ni écrit dans le dépôt.
  async function envoyerIPFS(fichier, nom, jeton, requete = globalThis.fetch.bind(globalThis)) {
    const corps = new FormData();
    corps.append("file", fichier, nom);
    const r = await requete("https://api.pinata.cloud/pinning/pinFileToIPFS", { method: "POST", headers: { Authorization: `Bearer ${jeton}` }, body: corps });
    if (!r.ok) throw new Error(`Pinata a refusé l'envoi (code ${r.status}).`);
    return (await r.json()).IpfsHash;
  }
  const api = { empreinte, envoyerIPFS };
  if (typeof module === "object" && module.exports) module.exports = api;
  else racine.IPFS = api;
})(typeof window === "undefined" ? globalThis : window);
