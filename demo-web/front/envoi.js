/* Envoi des transactions depuis le site.
 * 1. Frais : MetaMask propose souvent un prix maximal égal au prix de base du réseau ; si ce prix monte
 *    d'un cheveu, la transaction reste « en attente » sans fin. On propose 3 fois le prix de base
 *    (sur Arbitrum, seul le prix de base réel est payé).
 * 2. Suivi : on ne suit pas l'identifiant seul, qui change si l'utilisateur clique « Accélérer » ;
 *    on regarde aussi si le compte a avancé au-delà de ce numéro de transaction. */
(function (racine) {
  // Signataire dont les envois portent nos frais et rendent la main dès que MetaMask a accepté.
  function avecFrais(signataire, lecteur) {
    const envoyer = async (tx) => {
      const [base, from] = await Promise.all([lecteur.getBlock("latest").then((b) => b.baseFeePerGas), signataire.getAddress()]);
      const nonce = await lecteur.getTransactionCount(from, "pending");
      const frais = base ? { maxFeePerGas: base * 3n, maxPriorityFeePerGas: base, type: 2 } : {};
      const hash = await signataire.sendUncheckedTransaction({ ...tx, ...frais });
      return { hash, nonce, from, to: tx.to ?? null, data: tx.data ?? "0x", value: tx.value ?? 0n, chainId: 0n, ...frais };
    };
    return new Proxy(signataire, {
      get(cible, nom) {
        if (nom === "sendTransaction") return envoyer;
        const v = Reflect.get(cible, nom);
        return typeof v === "function" ? v.bind(cible) : v;
      },
    });
  }

  // Reçu de la transaction ; null si elle a été remplacée (accélérée) et qu'une version a été validée.
  async function attendreConfirmation(lecteur, tx, { pause = 1000, lent = 20000, onLent = () => {} } = {}) {
    const debut = Date.now();
    let prevenu = false;
    const lireRecu = async () => {
      const recu = await lecteur.getTransactionReceipt(tx.hash).catch(() => null);
      if (recu && recu.status === 0) throw new Error("La transaction a été refusée par le contrat.");
      return recu;
    };
    for (;;) {
      const recu = await lireRecu();
      if (recu) return recu;
      // Le compte a dépassé ce numéro : soit notre transaction vient d'être validée, soit sa remplaçante.
      // ethers garde 250 ms en cache une même requête : relire le reçu après ce délai, quelques fois.
      if (tx.from && tx.nonce != null && (await lecteur.getTransactionCount(tx.from, "latest")) > tx.nonce) {
        for (let essai = 0; essai < 3; essai++) {
          await new Promise((ok) => setTimeout(ok, 300));
          const r = await lireRecu();
          if (r) return r;
        }
        return null;
      }
      if (!prevenu && Date.now() - debut > lent) { prevenu = true; onLent(); }
      await new Promise((ok) => setTimeout(ok, pause));
    }
  }

  const api = { avecFrais, attendreConfirmation };
  if (typeof module === "object" && module.exports) module.exports = api;
  else racine.Envoi = api;
})(typeof window === "undefined" ? globalThis : window);
