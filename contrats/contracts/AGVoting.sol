// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC20Permit} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Permit.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ICoproWhitelist} from "./interfaces/ICoproWhitelist.sol";

interface ITaux {
    function tauxJetonParTantieme() external view returns (uint256);
}

/// @title AGVoting - moteur de vote et de restitution des jetons d'une AG de copropriété
/// @notice Cycle d'une résolution :
///   1. le syndic crée la résolution (une seule ouverte à la fois) ;
///   2. chaque copropriétaire vote Pour / Contre / Abstention en déposant TOUS ses jetons sur ce contrat
///      (approve + vote, ou voteWithPermit en une seule transaction) ;
///   3. le syndic clôture : le résultat du procès-verbal est figé, puis les jetons sont restitués
///      automatiquement aux votants (par lots si la copropriété est très grande).
contract AGVoting is ReentrancyGuard {
    using SafeERC20 for IERC20;

    enum Choix { Pour, Contre, Abstention }
    enum Statut { EnCours, Approuvee, Rejetee, Cloturee }
    /// @dev Article 24 : majorité des voix exprimées (Pour > Contre, abstentions non comptées).
    ///      Article 25 : majorité absolue des tantièmes de la copropriété (Pour > 50 % du total).
    ///      Article 26 : double majorité : majorité des copropriétaires (en nombre) ET Pour >= 2/3 du total.
    enum Majorite { Article24, Article25, Article26 }

    /// @dev Compteurs, photo de la copropriété et état tassés sur 3 slots, puis 2 chaînes.
    ///      Les compteurs Pour/Contre/Abstention sont en jetons (poids de vote).
    struct Resolution {
        uint128 pour;
        uint128 contre;
        // --- slot 2 ---
        uint128 abstention;
        uint128 totalPoids; // photo : total des tantièmes x taux au moment de la création
        // --- slot 3 ---
        uint32 nbPour; // nombre de copropriétaires (têtes), utile pour l'article 26
        uint32 nbContre;
        uint32 nbAbstention;
        uint32 nbCoproprietaires; // photo au moment de la création
        uint32 restitues; // curseur de restitution (index dans _votants)
        uint32 ag; // numéro de l'AG (voir referenceAGs)
        Statut statut;
        Majorite majorite;
        string titre;
        string description;
    }

    /// @dev Un slot par dépôt : choix (+1, 0 = pas voté) et jetons déposés. Conservé après restitution pour l'audit.
    struct Depot {
        uint8 choixPlusUn;
        uint248 poids;
    }

    uint256 public constant MAX_RESTITUTIONS_PAR_TX = 250;

    ICoproWhitelist public immutable registry;
    IERC20 public immutable token;

    Resolution[] private _resolutions;
    mapping(uint256 => address[]) private _votants;
    mapping(uint256 => mapping(address => Depot)) private _depots;

    /// @notice id + 1 de la résolution ouverte ou en attente de restitution (0 = aucune).
    uint256 private _enCoursPlusUn;

    string[] public referenceAGs;

    /// @dev Empreinte SHA-256 du PV (signé) et, si le syndic l'a publié, son identifiant IPFS.
    struct PV { bytes32 empreinte; string cid; }
    mapping(uint256 => PV) private _pv;
    mapping(uint256 => uint256) private _resolutionsParAG;

    event AGOuverte(uint32 indexed ag, string referenceAG);
    event ResolutionCreated(uint256 indexed id, string titre, Majorite majorite);
    /// @param poids jetons déposés ; poidsCompte = voix retenues après plafonnement (article 22).
    event Voted(uint256 indexed id, address indexed votant, Choix choix, uint256 poids, uint256 poidsCompte);
    event ResolutionClosed(uint256 indexed id, Statut statut, uint256 pour, uint256 contre, uint256 abstention);
    event TokensRestitues(uint256 indexed id, uint256 nombre, bool termine);

    error PasSyndic(address compte);
    error PasCoproprietaire(address compte);
    error ResolutionInconnue(uint256 id);
    error ResolutionDejaOuverte(uint256 id);
    error ResolutionNonOuverte(uint256 id);
    error DejaVote(uint256 id, address compte);
    error AucunJeton(address compte);
    error RestitutionDejaTerminee(uint256 id);
    error ChoixInvalide();
    error PVSansDecision(uint256 ag);
    error PVDejaPublie(uint256 ag);
    error EmpreinteVide();

    event PVPublie(uint256 indexed ag, bytes32 empreinte, string cid);

    modifier onlySyndic() {
        if (!registry.hasRole(registry.SYNDIC_ROLE(), msg.sender)) revert PasSyndic(msg.sender);
        _;
    }

    constructor(address _registry, address _token, string memory referenceAG_) {
        registry = ICoproWhitelist(_registry);
        token = IERC20(_token);
        referenceAGs.push(referenceAG_);
        emit AGOuverte(0, referenceAG_);
    }

    // ------------------------------------------------------------------
    // Syndic
    // ------------------------------------------------------------------

    /// @notice Ouvre une nouvelle AG (nouvelle référence). Impossible pendant une résolution en cours.
    function nouvelleAG(string calldata ref) external onlySyndic {
        _exigerAucuneEnCours();
        referenceAGs.push(ref);
        emit AGOuverte(uint32(referenceAGs.length - 1), ref);
    }

    /// @notice Crée une résolution à la majorité de l'article 24 (cas le plus courant).
    function createResolution(string calldata titre, string calldata description)
        external
        onlySyndic
        returns (uint256)
    {
        return _create(titre, description, Majorite.Article24);
    }

    function createResolutionWithMajority(string calldata titre, string calldata description, Majorite majorite)
        external
        onlySyndic
        returns (uint256)
    {
        return _create(titre, description, majorite);
    }

    /// @notice Clôture le vote, fige le résultat, puis restitue les jetons (jusqu'à MAX_RESTITUTIONS_PAR_TX votants).
    function closeResolution(uint256 id) external onlySyndic nonReentrant {
        Resolution storage r = _get(id);
        if (r.statut != Statut.EnCours) revert ResolutionNonOuverte(id);

        Statut s = _resultat(r);
        r.statut = s; // état figé AVANT tout appel externe (checks-effects-interactions)
        emit ResolutionClosed(id, s, r.pour, r.contre, r.abstention);

        _restituer(id, r, MAX_RESTITUTIONS_PAR_TX);
    }

    /// @notice Inscrit le PV d'une AG. Il ne peut plus être remplacé ; seul un CID absent peut être ajouté.
    function publierPV(uint256 ag, bytes32 empreinte, string calldata cid) external onlySyndic {
        _exigerAucuneEnCours();
        if (_resolutionsParAG[ag] == 0) revert PVSansDecision(ag);
        if (empreinte == bytes32(0)) revert EmpreinteVide();
        PV storage p = _pv[ag];
        if (p.empreinte != bytes32(0) && (p.empreinte != empreinte || bytes(p.cid).length != 0)) revert PVDejaPublie(ag);
        p.empreinte = empreinte;
        p.cid = cid;
        emit PVPublie(ag, empreinte, cid);
    }

    function getPV(uint256 ag) external view returns (bytes32 empreinte, string memory cid) {
        return (_pv[ag].empreinte, _pv[ag].cid);
    }

    function nombreAG() external view returns (uint256) {
        return referenceAGs.length;
    }

    /// @notice Poursuit la restitution si la clôture n'a pas pu tout rendre. Appelable par n'importe qui.
    function restituer(uint256 id, uint256 max) external nonReentrant {
        Resolution storage r = _get(id);
        if (r.statut == Statut.EnCours) revert ResolutionNonOuverte(id);
        if (r.restitues == _votants[id].length) revert RestitutionDejaTerminee(id);
        _restituer(id, r, max);
    }

    // ------------------------------------------------------------------
    // Copropriétaires
    // ------------------------------------------------------------------

    /// @notice Vote avec la totalité de ses jetons. Nécessite un approve préalable de ce contrat.
    function vote(uint256 id, Choix choix) external nonReentrant {
        _vote(id, choix);
    }

    /// @notice Vote en une seule transaction grâce à une signature EIP-2612 (pas d'approve séparé).
    function voteWithPermit(uint256 id, Choix choix, uint256 deadline, uint8 v, bytes32 r, bytes32 s)
        external
        nonReentrant
    {
        uint256 poids = token.balanceOf(msg.sender);
        // try/catch : si quelqu'un a déjà soumis le permit (front-running), on continue avec l'allowance existante.
        try IERC20Permit(address(token)).permit(msg.sender, address(this), poids, deadline, v, r, s) {} catch {}
        _vote(id, choix);
    }

    // ------------------------------------------------------------------
    // Lecture
    // ------------------------------------------------------------------

    function resolutionCount() external view returns (uint256) {
        return _resolutions.length;
    }

    function getResolution(uint256 id)
        external
        view
        returns (
            string memory titre,
            string memory description,
            uint256 pour,
            uint256 contre,
            uint256 abstention,
            Statut statut
        )
    {
        Resolution storage r = _get(id);
        return (r.titre, r.description, r.pour, r.contre, r.abstention, r.statut);
    }

    function getResolutionDetails(uint256 id)
        external
        view
        returns (
            Majorite majorite,
            uint256 totalPoids,
            uint256 nombreVotants,
            uint256 restitues,
            string memory referenceAG_
        )
    {
        Resolution storage r = _get(id);
        return (r.majorite, r.totalPoids, _votants[id].length, r.restitues, referenceAGs[r.ag]);
    }

    /// @notice Décompte en nombre de copropriétaires (têtes), pour le PV et l'article 26.
    function getDecompteTetes(uint256 id)
        external
        view
        returns (uint256 nbPour, uint256 nbContre, uint256 nbAbstention, uint256 nbCoproprietaires)
    {
        Resolution storage r = _get(id);
        return (r.nbPour, r.nbContre, r.nbAbstention, r.nbCoproprietaires);
    }

    function hasVoted(uint256 id, address compte) external view returns (bool) {
        return _depots[id][compte].choixPlusUn != 0;
    }

    /// @notice Choix (0 Pour, 1 Contre, 2 Abstention) et poids d'un votant. Reverte s'il n'a pas voté.
    function getVote(uint256 id, address compte) external view returns (Choix choix, uint256 poids) {
        Depot memory d = _depots[id][compte];
        if (d.choixPlusUn == 0) revert ChoixInvalide();
        return (Choix(d.choixPlusUn - 1), d.poids);
    }

    function getVotants(uint256 id) external view returns (address[] memory) {
        return _votants[id];
    }

    /// @notice Résolution en cours (ouverte ou en attente de restitution) ; existe = false s'il n'y en a pas.
    function resolutionEnCours() external view returns (bool existe, uint256 id) {
        uint256 p = _enCoursPlusUn;
        return (p != 0, p == 0 ? 0 : p - 1);
    }

    function referenceAG() external view returns (string memory) {
        return referenceAGs[referenceAGs.length - 1];
    }

    function immatriculation() external view returns (string memory) {
        return registry.immatriculation();
    }

    function adresseBien() external view returns (string memory) {
        return registry.adresseBien();
    }

    // ------------------------------------------------------------------
    // Interne
    // ------------------------------------------------------------------

    function _create(string calldata titre, string calldata description, Majorite majorite)
        private
        returns (uint256 id)
    {
        _exigerAucuneEnCours();
        id = _resolutions.length;
        Resolution storage r = _resolutions.push();
        r.titre = titre;
        r.description = description;
        r.majorite = majorite;
        r.totalPoids = uint128(registry.totalTantiemes() * ITaux(address(token)).tauxJetonParTantieme());
        r.nbCoproprietaires = uint32(registry.nombreCoproprietaires());
        r.ag = uint32(referenceAGs.length - 1);
        _enCoursPlusUn = id + 1;
        ++_resolutionsParAG[r.ag];
        emit ResolutionCreated(id, titre, majorite);
    }

    function _vote(uint256 id, Choix choix) private {
        Resolution storage r = _get(id);
        if (r.statut != Statut.EnCours) revert ResolutionNonOuverte(id);
        if (!registry.hasRole(registry.COPROPRIETAIRE_ROLE(), msg.sender)) revert PasCoproprietaire(msg.sender);
        Depot storage d = _depots[id][msg.sender];
        if (d.choixPlusUn != 0) revert DejaVote(id, msg.sender);
        uint256 poids = token.balanceOf(msg.sender);
        if (poids == 0) revert AucunJeton(msg.sender);

        d.choixPlusUn = uint8(choix) + 1;
        d.poids = uint248(poids);
        _votants[id].push(msg.sender);

        // Article 22 : un copropriétaire qui détient plus de la moitié des voix voit son poids
        // réduit à la somme des voix des autres copropriétaires. Il dépose quand même tous ses jetons.
        uint256 autres = r.totalPoids > poids ? r.totalPoids - poids : 0;
        uint256 compte = poids > autres ? autres : poids;

        if (choix == Choix.Pour) { r.pour += uint128(compte); ++r.nbPour; }
        else if (choix == Choix.Contre) { r.contre += uint128(compte); ++r.nbContre; }
        else { r.abstention += uint128(compte); ++r.nbAbstention; }

        token.safeTransferFrom(msg.sender, address(this), poids);
        emit Voted(id, msg.sender, choix, poids, compte);
    }

    function _resultat(Resolution storage r) private view returns (Statut) {
        uint256 pour = r.pour;
        uint256 contre = r.contre;
        if (pour + contre == 0) return Statut.Cloturee; // aucun suffrage exprimé : pas de décision
        if (r.majorite == Majorite.Article24) return pour > contre ? Statut.Approuvee : Statut.Rejetee;
        uint256 total = r.totalPoids;
        if (r.majorite == Majorite.Article25) return pour * 2 > total ? Statut.Approuvee : Statut.Rejetee;
        bool majoriteTetes = uint256(r.nbPour) * 2 > r.nbCoproprietaires;
        return (majoriteTetes && pour * 3 >= total * 2) ? Statut.Approuvee : Statut.Rejetee;
    }

    /// @dev Restitution "push" par curseur : aucune écriture par votant (pas de suppression de dépôt),
    ///      une seule écriture du curseur. Le curseur est avancé AVANT les transferts.
    function _restituer(uint256 id, Resolution storage r, uint256 max) private {
        address[] storage votants = _votants[id];
        uint256 debut = r.restitues;
        uint256 fin = votants.length;
        if (fin - debut > max) fin = debut + max;
        r.restitues = uint32(fin);
        bool termine = fin == votants.length;
        if (termine) _enCoursPlusUn = 0;

        mapping(address => Depot) storage depots = _depots[id];
        for (uint256 i = debut; i < fin; ++i) {
            address v = votants[i];
            token.safeTransfer(v, depots[v].poids);
        }
        emit TokensRestitues(id, fin - debut, termine);
    }

    function _get(uint256 id) private view returns (Resolution storage) {
        if (id >= _resolutions.length) revert ResolutionInconnue(id);
        return _resolutions[id];
    }

    function _exigerAucuneEnCours() private view {
        uint256 p = _enCoursPlusUn;
        if (p != 0) revert ResolutionDejaOuverte(p - 1);
    }
}
