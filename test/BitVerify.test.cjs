const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("BitVerify", function () {
    let bitVerify;
    let owner;
    let addr1;

    beforeEach(async function () {
        const BitVerify = await ethers.getContractFactory("BitVerify");
        [owner, addr1] = await ethers.getSigners();
        bitVerify = await BitVerify.deploy();
    });

    describe("Notarization", function () {
        it("Should successfully notarize a valid document hash and exact event args", async function () {
            const fileHash = ethers.id("test file content");
            const tx = await bitVerify.connect(addr1).notarizeDocument(fileHash);
            const receipt = await tx.wait();
            const block = await ethers.provider.getBlock(receipt.blockNumber);

            await expect(tx)
                .to.emit(bitVerify, "DocumentNotarized")
                .withArgs(fileHash, block.timestamp, addr1.address);

            const result = await bitVerify.verifyDocument(fileHash);
            expect(result[0]).to.equal(block.timestamp); // timestamp
            expect(result[1]).to.equal(addr1.address); // owner
        });

        it("Should fail if the hash is 0", async function () {
            const zeroHash = ethers.ZeroHash;
            await expect(bitVerify.notarizeDocument(zeroHash)).to.be.revertedWithCustomError(bitVerify, "InvalidHash");
        });

        it("Should fail if already notarized", async function () {
            const fileHash = ethers.id("test file content");
            await bitVerify.notarizeDocument(fileHash);
            await expect(bitVerify.notarizeDocument(fileHash)).to.be.revertedWithCustomError(bitVerify, "AlreadyNotarized");
        });
    });
});
