// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/// @title TrustReceipt — on-chain anchor for tamper-proof shop invoices
/// @notice The full invoice data stays off-chain (privacy + cost). Only the
///         SHA-256 fingerprint of the invoice fields and its payment status
///         go on-chain, so neither the shop, the customer, nor TrustReceipt
///         can quietly rewrite an issued invoice.
/// @dev Team AVÈRION · DeFy'27 · Open Innovation track
contract TrustReceipt {
    enum Status { Unpaid, Paid, Cancelled }

    struct Record {
        address shop;      // who anchored the invoice
        uint64 anchoredAt; // block timestamp at issue
        Status status;
        bool exists;
    }

    /// invoice hash (SHA-256 of canonical invoice fields) => record
    mapping(bytes32 => Record) public records;

    event InvoiceAnchored(bytes32 indexed invoiceHash, address indexed shop, uint64 anchoredAt);
    event StatusChanged(bytes32 indexed invoiceHash, Status status);

    error AlreadyAnchored(bytes32 invoiceHash);
    error NotFound(bytes32 invoiceHash);
    error NotShop(bytes32 invoiceHash);

    /// @notice Anchor a new invoice hash at issue time. Called by the shop
    ///         (via the TrustReceipt backend) when the invoice + QR is created.
    /// @param invoiceHash SHA-256 of "shop|invoiceNo|amount|date|items|customer"
    function anchor(bytes32 invoiceHash) external {
        if (records[invoiceHash].exists) revert AlreadyAnchored(invoiceHash);
        records[invoiceHash] = Record({
            shop: msg.sender,
            anchoredAt: uint64(block.timestamp),
            status: Status.Unpaid,
            exists: true
        });
        emit InvoiceAnchored(invoiceHash, msg.sender, uint64(block.timestamp));
    }

    /// @notice Shop marks the invoice paid / cancelled (or back to unpaid).
    function setStatus(bytes32 invoiceHash, Status status) external {
        Record storage r = records[invoiceHash];
        if (!r.exists) revert NotFound(invoiceHash);
        if (r.shop != msg.sender) revert NotShop(invoiceHash);
        r.status = status;
        emit StatusChanged(invoiceHash, status);
    }

    /// @notice Public verification: anyone scanning the QR can check that the
    ///         invoice hash was anchored, when, by whom, and its live status —
    ///         without trusting TrustReceipt's server.
    function verify(bytes32 invoiceHash)
        external
        view
        returns (bool exists, address shop, uint64 anchoredAt, Status status)
    {
        Record storage r = records[invoiceHash];
        return (r.exists, r.shop, r.anchoredAt, r.status);
    }
}
