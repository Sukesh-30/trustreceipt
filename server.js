// TrustReceipt — QR-verifiable, tamper-proof shop invoices.
// Zero-framework Node server: only dependency is `qrcode` for QR images.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const QRCode = require('qrcode');

const PORT = process.env.PORT || 3000;
const PUBLIC = path.join(__dirname, 'public');
const DATA_DIR = path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'invoices.json');

// ---------- storage (simple JSON file; swap for a DB in production) ----------
fs.mkdirSync(DATA_DIR, { recursive: true });
let invoices = {};
try { invoices = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')); } catch { invoices = {}; }
const save = () => fs.writeFileSync(DATA_FILE, JSON.stringify(invoices, null, 2));

// ---------- hashing: the tamper-proof fingerprint ----------
// Canonical string of the fields that must never change after issue.
// In production this SHA-256 hash is anchored on-chain (see contracts/TrustReceipt.sol);
// the full invoice data stays off-chain for privacy and cost.
function invoiceHash(inv) {
  const canonical = [
    inv.shop.trim().toLowerCase(),
    inv.invoiceNo.trim(),
    Number(inv.amount).toFixed(2),
    inv.date,
    inv.items.trim().toLowerCase(),
    (inv.customer || '').trim().toLowerCase(),
  ].join('|');
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

function createInvoice(body) {
  const inv = {
    id: crypto.randomBytes(6).toString('hex'),
    shop: String(body.shop || '').trim(),
    invoiceNo: String(body.invoiceNo || '').trim(),
    amount: Number(body.amount),
    date: String(body.date || new Date().toISOString().slice(0, 10)),
    items: String(body.items || '').trim(),
    customer: String(body.customer || '').trim(),
    status: 'unpaid', // unpaid | paid | cancelled
    createdAt: new Date().toISOString(),
  };
  if (!inv.shop || !inv.invoiceNo || !inv.items || !(inv.amount > 0)) {
    return { error: 'shop, invoiceNo, items and a positive amount are required' };
  }
  inv.hash = invoiceHash(inv);
  invoices[inv.id] = inv;
  save();
  return { inv };
}

// ---------- tiny helpers ----------
const sendJson = (res, code, obj) => {
  res.writeHead(code, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(obj));
};
const readBody = (req) => new Promise((resolve) => {
  let data = '';
  req.on('data', (c) => { data += c; if (data.length > 1e6) req.destroy(); });
  req.on('end', () => resolve(data));
});
const serveFile = (res, file, type) => {
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': type });
    res.end(buf);
  });
};

// Minimal CSV parser (handles quoted fields with commas).
function parseCsv(text) {
  const rows = [];
  let row = [], field = '', inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') inQuotes = false;
      else field += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some((c) => c.trim() !== '')) rows.push(row);
      row = [];
    } else field += ch;
  }
  row.push(field);
  if (row.some((c) => c.trim() !== '')) rows.push(row);
  return rows;
}

// ---------- routes ----------
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const p = url.pathname;

  try {
    // Pages
    if (req.method === 'GET' && p === '/') return serveFile(res, path.join(PUBLIC, 'index.html'), 'text/html');
    if (req.method === 'GET' && /^\/verify\/[a-f0-9]+$/.test(p)) return serveFile(res, path.join(PUBLIC, 'verify.html'), 'text/html');

    // Create invoice
    if (req.method === 'POST' && p === '/api/invoices') {
      const body = JSON.parse(await readBody(req) || '{}');
      const { inv, error } = createInvoice(body);
      return error ? sendJson(res, 400, { error }) : sendJson(res, 201, inv);
    }

    // List invoices (newest first)
    if (req.method === 'GET' && p === '/api/invoices') {
      return sendJson(res, 200, Object.values(invoices).sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
    }

    // CSV / Excel-export import: header row shop,invoiceNo,amount,date,items,customer
    if (req.method === 'POST' && p === '/api/import') {
      const rows = parseCsv(await readBody(req));
      if (rows.length < 2) return sendJson(res, 400, { error: 'CSV needs a header row and at least one data row' });
      const header = rows[0].map((h) => h.trim().toLowerCase());
      const created = [], errors = [];
      rows.slice(1).forEach((r, i) => {
        const obj = {};
        header.forEach((h, j) => { obj[h] = (r[j] || '').trim(); });
        const { inv, error } = createInvoice({
          shop: obj.shop, invoiceNo: obj.invoiceno || obj.invoice_no || obj.invoice,
          amount: obj.amount, date: obj.date, items: obj.items, customer: obj.customer,
        });
        if (error) errors.push({ row: i + 2, error }); else created.push(inv);
      });
      return sendJson(res, 200, { created: created.length, invoices: created, errors });
    }

    const m = p.match(/^\/api\/invoices\/([a-f0-9]+)(\/qr\.png|\/status|\/tamper-check)?$/);
    if (m) {
      const inv = invoices[m[1]];
      if (!inv) return sendJson(res, 404, { error: 'Invoice not found' });

      if (req.method === 'GET' && !m[2]) return sendJson(res, 200, inv);

      // QR code image -> public verify page (hash in URL so edits are detectable)
      if (req.method === 'GET' && m[2] === '/qr.png') {
        const verifyUrl = `${url.origin}/verify/${inv.id}?h=${inv.hash}`;
        const png = await QRCode.toBuffer(verifyUrl, { width: 320, margin: 2 });
        res.writeHead(200, { 'Content-Type': 'image/png' });
        return res.end(png);
      }

      // Shop updates status: unpaid -> paid / cancelled
      if (req.method === 'PATCH' && m[2] === '/status') {
        const { status } = JSON.parse(await readBody(req) || '{}');
        if (!['unpaid', 'paid', 'cancelled'].includes(status)) return sendJson(res, 400, { error: 'status must be unpaid, paid or cancelled' });
        inv.status = status;
        save();
        return sendJson(res, 200, inv);
      }

      // Tamper demo: recompute hash from (possibly edited) fields and compare
      if (req.method === 'POST' && m[2] === '/tamper-check') {
        const edited = JSON.parse(await readBody(req) || '{}');
        const recomputed = invoiceHash({ ...inv, ...edited });
        return sendJson(res, 200, {
          match: recomputed === inv.hash,
          originalHash: inv.hash,
          recomputedHash: recomputed,
        });
      }
    }

    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Not found' }));
  } catch (err) {
    sendJson(res, 500, { error: String(err.message || err) });
  }
});

server.listen(PORT, () => console.log(`TrustReceipt running at http://localhost:${PORT}`));
