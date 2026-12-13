// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";

interface ICoproTokenSync {
    function synchroniser(address account) external;
    function lockedOf(address account) external view returns (uint256);
    function tauxJetonParTantieme() external view returns (uint256);
    function votingContract() external view returns (address);
}

interface IVoteEnCours {
    function resolutionEnCours() external view returns (bool existe, uint256 id);
}

/// @title CoproWhitelist - registre des lots, des tantièmes et des copropriétaires
/// @notice Contrat "principal" de la copropriété : il porte la propriété (Ownable = syndic en titre),
///         les rôles (AccessControl), l'état descriptif des lots, la whitelist et les infos de la copropriété.
///
///         Chaîne de calcul (traçable on-chain) :
///           1. le syndic saisit les lots : type (T1..T5, commerce, parking, cave), surface m², coefficient de situation ;
///           2. surface pondérée du lot = surface x coefType[type] x coefSituation (barème consultable : getBareme) ;
///           3. figerTantiemes(base) répartit `base` tantièmes (ex : 1000) au prorata des surfaces pondérées
///              (méthode du plus fort reste pour que la somme fasse exactement `base`) ;
///           4. tantièmes d'un wallet = somme des tantièmes de ses lots ;
///           5. jetons (poids de vote) = tantièmes x taux jeton/tantième (fixé dans CoproToken).
///         Un wallet est whitelisté (et reçoit ses jetons) dès qu'il détient des tantièmes.
///         Variante : addLotAvecTantiemes / addCoproprietaire reprennent des tantièmes déjà fixés
///         par l'état descriptif de division notarié, sans calcul.
contract CoproWhitelist is Ownable, AccessControl {
    bytes32 public constant SYNDIC_ROLE = keccak256("SYNDIC_ROLE");
    bytes32 public constant COPROPRIETAIRE_ROLE = keccak256("COPROPRIETAIRE_ROLE");

    enum TypeLot { T1, T2, T3, T4, T5, Commerce, Parking, Cave, Autre }
    uint256 public constant NB_TYPES = 9;

    struct Lot {
        address proprietaire; // 20 octets
        TypeLot typeLot; //       1 octet
        uint32 surfaceM2; //      4 octets
        uint16 coefSituation; //  2 octets (100 = neutre ; ex. 110 étage élevé, 90 rez-de-chaussée sur cour)
        bool actif; //            1 octet
        bool importe; //          1 octet  -> 1 slot (true = tantièmes saisis, pas calculés)
        uint64 tantiemes; //      slot 2 (0 tant que l'état n'est pas figé pour un lot calculé)
    }

    // --- Informations de la copropriété (fixées au déploiement) ---
    string public immatriculation; // n° d'immatriculation au registre national des copropriétés
    string public adresseBien;

    // --- Barème : coefficient de pondération par type de lot, en % (100 = 1,00) ---
    uint16[NB_TYPES] private _coefType;

    // --- Lots ---
    Lot[] private _lots;
    /// @notice true une fois les tantièmes calculés et figés (une seule fois, comme un état descriptif de division).
    bool public etatFige;
    /// @notice Nombre de tantièmes répartis entre les lots calculés (ex : 1000 = millièmes).
    uint256 public baseTantiemes;
    mapping(address => uint256[]) private _lotsDe;

    // --- Whitelist : association stricte wallet <-> tantièmes ---
    mapping(address => uint256) public tantiemes; // somme des lots ; 0 = non whitelisté
    uint256 public totalTantiemes;
    address[] private _coproprietaires;
    mapping(address => uint256) private _indexPlusUn; // index dans _coproprietaires + 1 (0 = absent)

    /// @notice Jeton de la copropriété, branché une seule fois ; ses soldes suivent automatiquement les tantièmes.
    address public token;

    event LotAjoute(uint256 indexed lotId, address indexed proprietaire, TypeLot typeLot, uint256 surfaceM2, uint256 coefSituation, uint256 tantiemes);
    event LotTransfere(uint256 indexed lotId, address indexed ancien, address indexed nouveau, uint256 tantiemes);
    event LotRetire(uint256 indexed lotId, address indexed proprietaire, uint256 tantiemes);
    event CoproprietaireAjoute(address indexed compte, uint256 tantiemes);
    event CoproprietaireRetire(address indexed compte, uint256 tantiemes);
    event TantiemesModifies(address indexed compte, uint256 ancien, uint256 nouveau);
    event BaremeModifie(TypeLot indexed typeLot, uint256 coefPct);
    event TantiemesFiges(uint256 base, uint256 surfacePondereeTotale, uint256 nombreLots);
    event TokenDefini(address indexed token);

    error AdresseNulle();
    error TantiemesNuls();
    error SurfaceNulle();
    error CoefficientNul();
    error NonInscrit(address compte);
    error LotInconnu(uint256 lotId);
    error LotInactif(uint256 lotId);
    error TokenDejaDefini();
    error JetonsEnCoursDeVote(address compte);
    error EtatDejaFige();
    error AucunLotACalculer();
    error BaseNulle();
    error VoteOuvert(uint256 resolution);

    constructor(address syndic, string memory _immatriculation, string memory _adresseBien) Ownable(syndic) {
        immatriculation = _immatriculation;
        adresseBien = _adresseBien;
        _grantRole(DEFAULT_ADMIN_ROLE, syndic);
        _grantRole(SYNDIC_ROLE, syndic);
        // Barème par défaut (hypothèse, modifiable avant la création du premier lot) :
        // logements 100 %, commerce 120 % (valeur locative), parking 50 %, cave 30 %, autre 100 %.
        _coefType = [uint16(100), 100, 100, 100, 100, 120, 50, 30, 100];
    }

    // ------------------------------------------------------------------
    // Passage de relais entre syndics
    // ------------------------------------------------------------------

    /// @dev Le transfert de propriété déplace aussi les rôles admin et syndic de l'ancien vers le nouveau syndic.
    function _transferOwnership(address newOwner) internal override {
        address ancien = owner();
        super._transferOwnership(newOwner);
        if (ancien != address(0)) {
            _revokeRole(SYNDIC_ROLE, ancien);
            _revokeRole(DEFAULT_ADMIN_ROLE, ancien);
        }
        if (newOwner != address(0)) {
            _grantRole(DEFAULT_ADMIN_ROLE, newOwner);
            _grantRole(SYNDIC_ROLE, newOwner);
        }
    }

    // ------------------------------------------------------------------
    // Paramétrage (SYNDIC_ROLE)
    // ------------------------------------------------------------------

    function setToken(address _token) external onlyRole(SYNDIC_ROLE) {
        if (token != address(0)) revert TokenDejaDefini();
        if (_token == address(0)) revert AdresseNulle();
        token = _token;
        emit TokenDefini(_token);
    }

    /// @notice Modifie le coefficient d'un type de lot (possible jusqu'au calcul des tantièmes).
    function setCoefType(TypeLot typeLot, uint16 coefPct) external onlyRole(SYNDIC_ROLE) {
        if (etatFige) revert EtatDejaFige();
        if (coefPct == 0) revert CoefficientNul();
        _coefType[uint8(typeLot)] = coefPct;
        emit BaremeModifie(typeLot, coefPct);
    }

    // ------------------------------------------------------------------
    // Lots (SYNDIC_ROLE)
    // ------------------------------------------------------------------

    /// @notice Saisit un lot dont les tantièmes seront calculés par figerTantiemes (surface, type, situation).
    function addLot(address proprietaire, TypeLot typeLot, uint32 surfaceM2, uint16 coefSituation)
        external
        onlyRole(SYNDIC_ROLE)
        returns (uint256 lotId)
    {
        if (etatFige) revert EtatDejaFige();
        if (surfaceM2 == 0) revert SurfaceNulle();
        if (coefSituation == 0) revert CoefficientNul();
        return _addLot(proprietaire, typeLot, surfaceM2, coefSituation, false, 0);
    }

    /// @notice Calcule et fige les tantièmes des lots saisis : `base` tantièmes répartis au prorata
    ///         des surfaces pondérées. Émet les jetons de chaque copropriétaire. Une seule fois.
    function figerTantiemes(uint256 base) external onlyRole(SYNDIC_ROLE) {
        if (etatFige) revert EtatDejaFige();
        if (base == 0) revert BaseNulle();
        (uint256[] memory t, uint256 totalSP) = simulerTantiemes(base);
        if (totalSP == 0) revert AucunLotACalculer();
        etatFige = true;
        baseTantiemes = base;

        uint256 n = _lots.length;
        for (uint256 i; i < n; ++i) {
            if (t[i] == 0) continue;
            Lot storage l = _lots[i];
            l.tantiemes = uint64(t[i]);
            totalTantiemes += t[i];
            _modifierTantiemes(l.proprietaire, tantiemes[l.proprietaire] + t[i]);
        }
        emit TantiemesFiges(base, totalSP, n);
    }

    /// @notice Ajoute un lot dont les tantièmes sont déjà fixés (ex : repris de l'état descriptif de division notarié).
    function addLotAvecTantiemes(address proprietaire, TypeLot typeLot, uint32 surfaceM2, uint64 _tantiemes)
        external
        onlyRole(SYNDIC_ROLE)
        returns (uint256 lotId)
    {
        if (_tantiemes == 0) revert TantiemesNuls();
        return _addLot(proprietaire, typeLot, surfaceM2, 100, true, _tantiemes);
    }

    /// @notice Raccourci (compatibilité) : inscrit un wallet avec un lot "Autre" de `_tantiemes` tantièmes.
    function addCoproprietaire(address compte, uint256 _tantiemes) external onlyRole(SYNDIC_ROLE) {
        if (_tantiemes == 0) revert TantiemesNuls();
        _addLot(compte, TypeLot.Autre, 0, 100, true, _tantiemes);
    }

    /// @notice Vente d'un lot : les tantièmes (et donc les jetons) passent du vendeur à l'acheteur.
    function transferLot(uint256 lotId, address nouveau) external onlyRole(SYNDIC_ROLE) {
        if (nouveau == address(0)) revert AdresseNulle();
        Lot storage l = _getActif(lotId);
        address ancien = l.proprietaire;
        uint256 t = l.tantiemes;
        _exigerAucunVote(ancien);

        l.proprietaire = nouveau;
        _retirerLotDe(ancien, lotId);
        _lotsDe[nouveau].push(lotId);
        _modifierTantiemes(ancien, tantiemes[ancien] - t);
        _modifierTantiemes(nouveau, tantiemes[nouveau] + t);
        emit LotTransfere(lotId, ancien, nouveau, t);
    }

    /// @notice Supprime un lot (ex : fusion de lots, erreur de saisie).
    function removeLot(uint256 lotId) external onlyRole(SYNDIC_ROLE) {
        Lot storage l = _getActif(lotId);
        address p = l.proprietaire;
        uint256 t = l.tantiemes;
        _exigerAucunVote(p);
        l.actif = false;
        _retirerLotDe(p, lotId);
        totalTantiemes -= t;
        _modifierTantiemes(p, tantiemes[p] - t);
        emit LotRetire(lotId, p, t);
    }

    /// @notice Retire un copropriétaire et tous ses lots. Ses jetons sont brûlés.
    function removeCoproprietaire(address compte) external onlyRole(SYNDIC_ROLE) {
        if (tantiemes[compte] == 0) revert NonInscrit(compte);
        _exigerAucunVote(compte);
        uint256[] storage ids = _lotsDe[compte];
        for (uint256 i = ids.length; i > 0; --i) {
            uint256 id = ids[i - 1];
            Lot storage l = _lots[id];
            l.actif = false;
            totalTantiemes -= l.tantiemes;
            emit LotRetire(id, compte, l.tantiemes);
            ids.pop();
        }
        _modifierTantiemes(compte, 0);
    }

    // ------------------------------------------------------------------
    // Lecture : whitelist, rôles, métriques
    // ------------------------------------------------------------------

    /// @notice Surface pondérée d'un lot, en m² x 10^-4 (surface x coefType % x coefSituation %).
    function surfacePonderee(TypeLot typeLot, uint256 surfaceM2, uint256 coefSituation) public view returns (uint256) {
        return surfaceM2 * _coefType[uint8(typeLot)] * coefSituation;
    }

    /// @notice Aperçu (sans rien écrire) des tantièmes que figerTantiemes(base) attribuerait à chaque lot.
    /// @return t tantièmes par lotId (0 pour les lots importés ou inactifs) ; totalSP somme des surfaces pondérées.
    function simulerTantiemes(uint256 base) public view returns (uint256[] memory t, uint256 totalSP) {
        uint256 n = _lots.length;
        t = new uint256[](n);
        uint256[] memory restes = new uint256[](n);
        uint256[] memory sp = new uint256[](n);
        for (uint256 i; i < n; ++i) {
            Lot storage l = _lots[i];
            if (!l.actif || l.importe) continue;
            sp[i] = surfacePonderee(l.typeLot, l.surfaceM2, l.coefSituation);
            totalSP += sp[i];
        }
        if (totalSP == 0) return (t, 0);
        uint256 distribue;
        for (uint256 i; i < n; ++i) {
            if (sp[i] == 0) continue;
            t[i] = (sp[i] * base) / totalSP;
            restes[i] = (sp[i] * base) % totalSP;
            distribue += t[i];
        }
        // Méthode du plus fort reste : les tantièmes restants vont aux lots dont la partie décimale est la plus grande
        // (à égalité, au lot saisi en premier).
        for (uint256 k = base - distribue; k > 0; --k) {
            uint256 best;
            uint256 bestReste;
            bool trouve;
            for (uint256 i; i < n; ++i) {
                if (sp[i] != 0 && (!trouve || restes[i] > bestReste)) {
                    best = i;
                    bestReste = restes[i];
                    trouve = true;
                }
            }
            ++t[best];
            restes[best] = 0;
        }
    }

    /// @notice Barème : coefficient (en %) de chaque type, dans l'ordre T1,T2,T3,T4,T5,Commerce,Parking,Cave,Autre.
    function getBareme() external view returns (uint16[NB_TYPES] memory) {
        return _coefType;
    }

    function isWhitelisted(address compte) public view returns (bool) {
        return tantiemes[compte] != 0;
    }

    function isSyndic(address compte) external view returns (bool) {
        return hasRole(SYNDIC_ROLE, compte);
    }

    function getCoproprietaires() external view returns (address[] memory) {
        return _coproprietaires;
    }

    function nombreCoproprietaires() external view returns (uint256) {
        return _coproprietaires.length;
    }

    function lotCount() external view returns (uint256) {
        return _lots.length;
    }

    function getLot(uint256 lotId) external view returns (Lot memory) {
        if (lotId >= _lots.length) revert LotInconnu(lotId);
        return _lots[lotId];
    }

    function getLotsDe(address compte) external view returns (uint256[] memory) {
        return _lotsDe[compte];
    }

    /// @notice Fiche d'un copropriétaire : ses lots détaillés, ses tantièmes, ses millièmes et son poids de vote.
    function getCoproprietaire(address compte)
        external
        view
        returns (Lot[] memory lots, uint256 tantiemes_, uint256 milliemes, uint256 poidsVote)
    {
        uint256[] storage ids = _lotsDe[compte];
        lots = new Lot[](ids.length);
        for (uint256 i; i < ids.length; ++i) lots[i] = _lots[ids[i]];
        tantiemes_ = tantiemes[compte];
        milliemes = totalTantiemes == 0 ? 0 : (tantiemes_ * 1000) / totalTantiemes;
        poidsVote = tantiemes_ * _taux();
    }

    /// @notice Tableau de répartition complet (pour le tableau de bord et le PV).
    /// @dev millièmes = tantièmes x 1000 / total (arrondi inférieur) ; poids = tantièmes x taux.
    function getRepartition()
        external
        view
        returns (address[] memory comptes, uint256[] memory tantiemes_, uint256[] memory milliemes, uint256[] memory poidsVote)
    {
        uint256 n = _coproprietaires.length;
        comptes = _coproprietaires;
        tantiemes_ = new uint256[](n);
        milliemes = new uint256[](n);
        poidsVote = new uint256[](n);
        uint256 total = totalTantiemes;
        uint256 taux = _taux();
        for (uint256 i; i < n; ++i) {
            uint256 t = tantiemes[comptes[i]];
            tantiemes_[i] = t;
            milliemes[i] = (t * 1000) / total;
            poidsVote[i] = t * taux;
        }
    }

    // ------------------------------------------------------------------
    // Interne
    // ------------------------------------------------------------------

    function _addLot(
        address proprietaire,
        TypeLot typeLot,
        uint32 surfaceM2,
        uint16 coefSituation,
        bool importe,
        uint256 t
    ) private returns (uint256 lotId) {
        if (proprietaire == address(0)) revert AdresseNulle();
        lotId = _lots.length;
        _lots.push(Lot(proprietaire, typeLot, surfaceM2, coefSituation, true, importe, uint64(t)));
        _lotsDe[proprietaire].push(lotId);
        emit LotAjoute(lotId, proprietaire, typeLot, surfaceM2, coefSituation, t);
        if (t != 0) {
            totalTantiemes += t;
            _modifierTantiemes(proprietaire, tantiemes[proprietaire] + t);
        }
    }

    /// @dev Met à jour les tantièmes d'un wallet, sa présence dans la whitelist, son rôle et ses jetons.
    function _modifierTantiemes(address compte, uint256 nouveau) private {
        uint256 ancien = tantiemes[compte];
        if (ancien == nouveau) return;
        _exigerAucunVoteOuvert();
        tantiemes[compte] = nouveau;
        emit TantiemesModifies(compte, ancien, nouveau);

        if (ancien == 0) {
            _coproprietaires.push(compte);
            _indexPlusUn[compte] = _coproprietaires.length;
            _grantRole(COPROPRIETAIRE_ROLE, compte);
            emit CoproprietaireAjoute(compte, nouveau);
        } else if (nouveau == 0) {
            uint256 i = _indexPlusUn[compte] - 1;
            uint256 dernier = _coproprietaires.length - 1;
            if (i != dernier) {
                address deplace = _coproprietaires[dernier];
                _coproprietaires[i] = deplace;
                _indexPlusUn[deplace] = i + 1;
            }
            _coproprietaires.pop();
            delete _indexPlusUn[compte];
            _revokeRole(COPROPRIETAIRE_ROLE, compte);
            emit CoproprietaireRetire(compte, ancien);
        }

        if (token != address(0)) ICoproTokenSync(token).synchroniser(compte);
    }

    function _retirerLotDe(address compte, uint256 lotId) private {
        uint256[] storage ids = _lotsDe[compte];
        uint256 n = ids.length;
        for (uint256 i; i < n; ++i) {
            if (ids[i] == lotId) {
                ids[i] = ids[n - 1];
                ids.pop();
                return;
            }
        }
    }

    function _exigerAucunVote(address compte) private view {
        if (token != address(0) && ICoproTokenSync(token).lockedOf(compte) != 0) revert JetonsEnCoursDeVote(compte);
    }

    /// @dev Le total des tantièmes et le nombre de têtes sont photographiés à la création d'une résolution :
    ///      la composition de la copropriété ne doit pas changer tant qu'elle n'est pas close et restituée.
    function _exigerAucunVoteOuvert() private view {
        if (token == address(0)) return;
        address voting = ICoproTokenSync(token).votingContract();
        if (voting == address(0)) return;
        (bool existe, uint256 id) = IVoteEnCours(voting).resolutionEnCours();
        if (existe) revert VoteOuvert(id);
    }

    function _getActif(uint256 lotId) private view returns (Lot storage l) {
        if (lotId >= _lots.length) revert LotInconnu(lotId);
        l = _lots[lotId];
        if (!l.actif) revert LotInactif(lotId);
    }

    function _taux() private view returns (uint256) {
        return token == address(0) ? 1 : ICoproTokenSync(token).tauxJetonParTantieme();
    }
}
