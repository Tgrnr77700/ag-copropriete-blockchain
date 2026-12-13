// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {ERC20Permit} from "@openzeppelin/contracts/token/ERC20/extensions/ERC20Permit.sol";
import {ICoproWhitelist} from "./interfaces/ICoproWhitelist.sol";

/// @title CoproToken - jeton de vote de la copropriété
/// @notice Chaque wallet détient exactement `tantièmes x tauxJetonParTantieme` jetons (1 par défaut,
///         conformément au sujet : 1 jeton = 1 tantième). decimals() = 0 : un jeton est indivisible.
///         Les seuls mouvements autorisés sont :
///           - mint / burn de synchronisation avec le registre (inscription, vente ou retrait d'un lot) ;
///           - dépôt d'un copropriétaire vers le contrat de vote ;
///           - restitution du contrat de vote vers le copropriétaire.
///         Tout autre transfert (entre copropriétaires, vers une adresse non whitelistée) est refusé.
contract CoproToken is ERC20, ERC20Permit {
    ICoproWhitelist public immutable registry;
    /// @notice Nombre de jetons émis par tantième. Fixé au déploiement pour que le poids reste stable.
    uint256 public immutable tauxJetonParTantieme;
    address public votingContract;

    /// @notice Jetons émis pour chaque compte (solde + jetons déposés au vote).
    mapping(address => uint256) public minted;

    event VotingContractDefini(address indexed voting);
    event Synchronise(address indexed compte, uint256 ancien, uint256 nouveau);

    error PasSyndic(address compte);
    error PasAutorise(address compte);
    error NonWhitelisted(address compte);
    error DepasseTantiemes(address compte, uint256 demande, uint256 restant);
    error TransfertNonAutorise(address from, address to);
    error JetonsEnCoursDeVote(address compte);
    error VotingDejaDefini();
    error AdresseNulle();
    error TauxNul();

    modifier onlySyndic() {
        if (!registry.hasRole(registry.SYNDIC_ROLE(), msg.sender)) revert PasSyndic(msg.sender);
        _;
    }

    constructor(address _registry, string memory name_, string memory symbol_, uint256 taux)
        ERC20(name_, symbol_)
        ERC20Permit(name_)
    {
        if (_registry == address(0)) revert AdresseNulle();
        if (taux == 0) revert TauxNul();
        registry = ICoproWhitelist(_registry);
        tauxJetonParTantieme = taux;
    }

    function decimals() public pure override returns (uint8) {
        return 0;
    }

    /// @notice Branche le contrat de vote (une seule fois) : seule adresse hors whitelist autorisée à détenir des jetons.
    function setVotingContract(address voting) external onlySyndic {
        if (votingContract != address(0)) revert VotingDejaDefini();
        if (voting == address(0)) revert AdresseNulle();
        votingContract = voting;
        emit VotingContractDefini(voting);
    }

    /// @notice Jetons auxquels le compte a droit d'après ses tantièmes.
    function droits(address account) public view returns (uint256) {
        return registry.tantiemes(account) * tauxJetonParTantieme;
    }

    /// @notice Aligne les jetons émis d'un compte sur ses tantièmes (mint ou burn de la différence).
    /// @dev Appelé automatiquement par le registre à chaque changement de lot ; le syndic peut aussi l'appeler.
    function synchroniser(address account) public {
        if (msg.sender != address(registry) && !registry.hasRole(registry.SYNDIC_ROLE(), msg.sender)) {
            revert PasAutorise(msg.sender);
        }
        uint256 cible = droits(account);
        uint256 actuel = minted[account];
        if (cible == actuel) return;
        minted[account] = cible;
        if (cible > actuel) {
            _mint(account, cible - actuel);
        } else {
            // on ne retire pas de jetons à un compte dont une partie est déposée sur un vote
            if (balanceOf(account) != actuel) revert JetonsEnCoursDeVote(account);
            _burn(account, actuel - cible);
        }
        emit Synchronise(account, actuel, cible);
    }

    /// @notice Distribution manuelle (compatibilité) : émet `amount` jetons dans la limite des droits.
    function mint(address to, uint256 amount) external onlySyndic {
        uint256 d = droits(to);
        if (d == 0) revert NonWhitelisted(to);
        uint256 deja = minted[to];
        if (deja + amount > d) revert DepasseTantiemes(to, amount, d - deja);
        minted[to] = deja + amount;
        _mint(to, amount);
    }

    /// @notice Émet exactement les jetons restant dus à `to` (équivaut à synchroniser).
    function distribuer(address to) external onlySyndic {
        if (droits(to) == 0) revert NonWhitelisted(to);
        synchroniser(to);
    }

    /// @notice Jetons du compte actuellement déposés sur le contrat de vote.
    function lockedOf(address account) external view returns (uint256) {
        return minted[account] - balanceOf(account);
    }

    /// @dev Point de passage unique de tous les mouvements ERC-20 (mint, burn, transfer, transferFrom).
    function _update(address from, address to, uint256 value) internal override {
        address voting = votingContract;
        bool autorise =
            from == address(0) // mint (contrôlé dans synchroniser / mint)
            || to == address(0) // burn (seulement via synchroniser)
            // dépôt de vote : seul le contrat de vote peut le déclencher, via vote() (un envoi direct resterait bloqué)
            || (to == voting && voting != address(0) && msg.sender == voting && registry.isWhitelisted(from))
            || (from == voting && voting != address(0)); // restitution
        if (!autorise) {
            if (to != voting && !registry.isWhitelisted(to)) revert NonWhitelisted(to);
            revert TransfertNonAutorise(from, to);
        }
        super._update(from, to, value);
    }
}
