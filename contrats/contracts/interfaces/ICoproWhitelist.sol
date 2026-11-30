// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice Vue minimale du registre utilisée par le jeton et le moteur de vote.
interface ICoproWhitelist {
    function SYNDIC_ROLE() external view returns (bytes32);
    function COPROPRIETAIRE_ROLE() external view returns (bytes32);
    function hasRole(bytes32 role, address account) external view returns (bool);
    function isWhitelisted(address compte) external view returns (bool);
    function tantiemes(address compte) external view returns (uint256);
    function totalTantiemes() external view returns (uint256);
    function nombreCoproprietaires() external view returns (uint256);
    function immatriculation() external view returns (string memory);
    function adresseBien() external view returns (string memory);
}
