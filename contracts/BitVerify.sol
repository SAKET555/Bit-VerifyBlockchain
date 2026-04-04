// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

contract BitVerify {
    mapping(bytes32 => uint256) private notarizedAt;

    event DocumentNotarized(bytes32 indexed fileHash, uint256 timestamp, address indexed notarizer);

    function notarizeDocument(bytes32 fileHash) external {
        require(fileHash != bytes32(0), 'Invalid hash');
        require(notarizedAt[fileHash] == 0, 'Hash already notarized');

        uint256 currentTimestamp = block.timestamp;
        notarizedAt[fileHash] = currentTimestamp;

        emit DocumentNotarized(fileHash, currentTimestamp, msg.sender);
    }

    function verifyDocument(bytes32 fileHash) external view returns (uint256) {
        return notarizedAt[fileHash];
    }
}
