# 🧾 TrustReceipt

**TrustReceipt turns a small shop's ordinary invoice into a QR-verifiable, tamper-proof receipt.** The shop creates an invoice in under a minute and shares it on WhatsApp like normal; scanning the QR opens a public verify page showing the original details and paid/unpaid status. If anyone edits the bill afterwards, it won't match — so fake or edited invoices are caught in seconds.

Built by **Team AVÈRION** for **DeFy'27** (VIT Chennai) — **Open Innovation** track.

| Member | Role |
|---|---|
| Sukesh M (leader) | RPA automation — Excel-to-invoice import |
| Teajas S | Team member |
| Sujitha T | Team member |
| Vishwa T | Team member |
| Subasri GB | Team member |

## The problem

Small shops, freelancers, and service providers in India still bill with paper receipts, WhatsApp photos, and editable PDFs. A buyer, an employer reimbursing an expense, or a customer claiming warranty has no quick way to confirm an invoice is genuine and hasn't been edited after issue — amounts, dates, and items can be changed in minutes, and disputes end in "trust me" arguments. Shops cope with duplicate bill books and screenshots; customers cope by simply trusting the paper. That breaks down exactly when it matters: reimbursements, warranty claims, returns, and payments between people who don't know each other.

## How it works

1. **Create** — the shop fills a simple form (shop, invoice no., amount, date, items, customer), or imports a whole Excel sheet as CSV in one go (RPA-style auto-fill).
2. **Anchor** — TrustReceipt computes a SHA-256 hash of the invoice fields. In production this fingerprint is anchored in the `TrustReceipt` smart contract; the full invoice data stays off-chain for privacy and cost.
3. **Share** — the invoice gets a QR code. The shop shares it on WhatsApp exactly like today. No app install, no crypto wallet for the customer.
4. **Verify** — scanning the QR opens a public page with the original details, issue time, and live status (unpaid / paid / cancelled). An edited PDF or photo won't match the anchored hash, so tampering is obvious.
5. **Update** — the shop marks the invoice paid or cancelled; the verify page (and the on-chain status) reflects it instantly.

## Why blockchain?

Without blockchain, verification would depend on trusting our own server and database — we, or anyone with access, could quietly edit records, which is the same trust problem TrustReceipt exists to remove. By anchoring each invoice's hash on-chain, neither the shop, the customer, nor we can rewrite history: anyone can verify the bill is genuine and unchanged, without trusting us. That's the whole product — billing where trust is the feature.

## Who pays?

Small shops and freelancers pay a planned **₹99/month** for unlimited verifiable invoices — less than the cost of one disputed bill. Customers and employers verify free for warranty, reimbursement, and returns. It starts with phone-repair shops, electronics and jewellery stores, coaching centres, and freelancers — businesses where fake or edited bills already cause losses — and grows through the invoices themselves, since every QR a customer scans shows the product. Roadmap: GST-ready formats, UPI payment-link status sync, accountant exports.

## Run it locally

Requires Node.js 18+.

```bash
npm install
npm start
# open http://localhost:3000
```

Only dependency: [`qrcode`](https://www.npmjs.com/package/qrcode) for QR images. Invoices are stored in `data/invoices.json` (created on first run, git-ignored).

## Demo steps (2 minutes)

1. Open `http://localhost:3000`, create an invoice (e.g. *Sri Mobiles, INV-1001, ₹4999, screen replacement*).
2. **Scan the QR** with a phone camera (same Wi-Fi: use your laptop's LAN IP instead of `localhost`) — or click *Open public verify page*. It shows ✅ Genuine, original details, **UNPAID**.
3. Click **Mark paid** on the dashboard, refresh the verify page — status is now **PAID**.
4. **Tamper demo:** in the invoice card, type a different amount (e.g. `999`) and click *Check edited copy* → 🚨 **Hash mismatch — this copy was edited!** That's what happens to a forged bill.
5. **CSV import:** paste the sample rows from the import box (or export any Excel sheet to CSV with the same headers) and import — invoices + QRs are created in bulk.

## Project structure

```
trustreceipt/
├── server.js                  # zero-framework Node server + JSON API
├── public/
│   ├── index.html             # shop dashboard: create, import, QR, status, tamper demo
│   └── verify.html            # public QR verify page (no login, no wallet)
├── contracts/
│   └── TrustReceipt.sol       # on-chain hash anchor + status (Solidity ^0.8.20)
└── package.json
```

### API

| Method | Route | Purpose |
|---|---|---|
| `POST` | `/api/invoices` | Create invoice → returns invoice + SHA-256 hash |
| `GET` | `/api/invoices` | List invoices |
| `GET` | `/api/invoices/:id` | One invoice (used by verify page) |
| `GET` | `/api/invoices/:id/qr.png` | QR image linking to `/verify/:id?h=<hash>` |
| `PATCH` | `/api/invoices/:id/status` | `{ "status": "paid" \| "unpaid" \| "cancelled" }` |
| `POST` | `/api/invoices/:id/tamper-check` | Recompute hash from edited fields, compare |
| `POST` | `/api/import` | CSV body: `shop,invoiceNo,amount,date,items,customer` |

## Smart contract / testnet deployment

`contracts/TrustReceipt.sol` anchors `bytes32 invoiceHash → {shop, anchoredAt, status}` with `anchor()`, `setStatus()` (shop-only), and a public `verify()` view, plus `InvoiceAnchored` / `StatusChanged` events.

To deploy on a testnet (not done yet — needs a funded testnet wallet):

1. Open [Remix IDE](https://remix.ethereum.org), paste in `TrustReceipt.sol`, compile with Solidity 0.8.20+.
2. Get free testnet ETH from a faucet (e.g. Sepolia), connect MetaMask to the testnet.
3. Deploy, then call `anchor(0x<sha256-hash-from-the-app>)` and check it with `verify(...)`.
4. Next step: wire `server.js` to call `anchor()` / `setStatus()` via ethers.js and read status from chain on the verify page.

## Status

Hackathon MVP: web app, QR verification, status updates, tamper detection, and CSV/Excel import all work locally; the hash is computed and displayed exactly as it would be anchored. On-chain anchoring is contract-ready and is the first integration step after shortlisting.

---

*Team AVÈRION · DeFy'27 · Open Innovation · Beginner in Web3, learning smart contracts and testnet deployment — strong in general coding and RPA automation; building to learn by shipping.*
