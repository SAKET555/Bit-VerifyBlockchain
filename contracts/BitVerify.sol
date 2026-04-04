// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

contract BitVerify {
    struct Document {
        uint256 timestamp;
        address owner;
    }

    mapping(bytes32 => Document) private notarizedDocuments;

    event DocumentNotarized(
        bytes32 indexed fileHash,
        uint256 timestamp,
        address indexed notarizer
    );

    error InvalidHash();
    error AlreadyNotarized();

    function notarizeDocument(bytes32 fileHash) external {
        if (fileHash == bytes32(0)) revert InvalidHash();
        if (notarizedDocuments[fileHash].timestamp != 0) revert AlreadyNotarized();

        uint256 currentTimestamp = block.timestamp;
        notarizedDocuments[fileHash] = Document({
            timestamp: currentTimestamp,
            owner: msg.sender
        });

        emit DocumentNotarized(fileHash, currentTimestamp, msg.sender);
    }

    function verifyDocument(bytes32 fileHash) external view returns (uint256, address) {
        Document memory doc = notarizedDocuments[fileHash];
        return (doc.timestamp, doc.owner);
    }
}
