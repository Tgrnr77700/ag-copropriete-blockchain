// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

interface IRestituer {
    function restituer(uint256 id, uint256 max) external;
}

/// @dev Jeton malveillant (tests uniquement) : pendant une restitution, tente de rappeler AGVoting.restituer.
contract ReentrantToken is ERC20 {
    address public voting;
    bool public armed;

    constructor() ERC20("Evil", "EVIL") {}

    uint256 public constant tauxJetonParTantieme = 1;

    function setVoting(address v) external { voting = v; }
    function arm() external { armed = true; }
    function mint(address to, uint256 a) external { _mint(to, a); }

    function _update(address from, address to, uint256 value) internal override {
        super._update(from, to, value);
        if (armed && from == voting) {
            armed = false;
            IRestituer(voting).restituer(0, 1);
        }
    }
}
