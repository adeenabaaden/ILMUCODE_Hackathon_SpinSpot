// SpinSpot — KK12 Laundry Board (zero-dependency Node server + PWA)
// Run: node server.js → http://localhost:3000
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');

const PORT = process.env.PORT || 3000;
const DATA_FILE = path.join(__dirname, 'data.json');

// ---- Rooms: residents of A/B/C check rooms C & D (per the About copy) ----
const ROOMS = {
  'block-c': { name: 'Block C laundry room', washers: 3, dryers: 3 },
  'block-d': { name: 'Block D laundry room', washers: 3, dryers: 3 },
};
const CYCLE_MINUTES = { washer: 45, dryer: 60 };

// ---- State ----
// machine: { status: 'not_checked'|'available'|'in_use'|'awaiting',
//            by, startedAt, endsAt, updatedAt, note }
function freshMachine() { return { status: 'not_checked', by: null, startedAt: null, endsAt: null, updatedAt: null }; }
function loadState() {
  try {
    const s = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    // ensure shape
    for (const rid of Object.keys(ROOMS)) {
      s[rid] = s[rid] || {};
      for (const key of ['washers', 'dryers']) {
        s[rid][key] = s[rid][key] || {};
        for (let i = 1; i <= ROOMS[rid][key === 'washers' ? 'washers' : 'dryers']; i++) {
          s[rid][key][i] = s[rid][key][i] || freshMachine();
        }
      }
    }
    s.log = s.log || [];
    s.helped = s.helped || 0;
    s.users = s.users || {};
    return s;
  } catch {
    const fresh = { log: [], helped: 0, users: {} };
    for (const rid of Object.keys(ROOMS)) {
      fresh[rid] = { washers: {}, dryers: {} };
      for (let i = 1; i <= 3; i++) fresh[rid].washers[i] = freshMachine();
      for (let i = 1; i <= 3; i++) fresh[rid].dryers[i] = freshMachine();
    }
    return fresh;
  }
}
let state = loadState();
function saveState() { fs.writeFileSync(DATA_FILE, JSON.stringify(state, null, 2)); }
function addLog(code, text) {
  state.log.unshift({ code, text, at: Date.now() });
  state.log = state.log.slice(0, 30);
}
function expireCycles() {
  let changed = false;
  for (const rid of Object.keys(ROOMS)) for (const key of ['washers', 'dryers']) {
    for (const [num, m] of Object.entries(state[rid][key])) {
      if (m.status === 'in_use' && m.endsAt && Date.now() >= m.endsAt) {
        m.status = 'awaiting';
        addLog(machineCode(rid, key, num), 'Cycle finished — awaiting collection');
        changed = true;
      }
    }
  }
  if (changed) saveState();
}
function machineCode(rid, key, num) {
  return `${rid === 'block-c' ? 'C' : 'D'}-${key === 'washers' ? 'W' : 'D'}${num}`;
}

// ---- API ----
function json(res, code, obj) {
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(JSON.stringify(obj));
}
function readBody(req) {
  return new Promise((resolve) => {
    let d = '';
    req.on('data', (c) => (d += c));
    req.on('end', () => { try { resolve(JSON.parse(d)); } catch { resolve({}); } });
  });
}

async function api(req, res, pathname) {
  if (req.method === 'OPTIONS') return json(res, 204, {});
  expireCycles();

  if (req.method === 'GET' && pathname === '/api/status') {
    const now = Date.now();
    const rooms = {};
    for (const [rid, room] of Object.entries(ROOMS)) {
      const r = { name: room.name, washers: [], dryers: [] };
      for (const key of ['washers', 'dryers']) {
        for (let i = 1; i <= 3; i++) {
          const m = state[rid][key][i];
          r[key].push({
            id: `${rid}-${key[0]}${i}`, code: machineCode(rid, key, i),
            type: key === 'washers' ? 'washer' : 'dryer', number: i,
            status: m.status, by: m.by, byPhone: m.byPhone || null, updatedAt: m.updatedAt,
            endsAt: m.endsAt, minutesLeft: m.endsAt ? Math.max(0, Math.ceil((m.endsAt - now) / 60000)) : null,
          });
        }
      }
      rooms[rid] = r;
    }
    return json(res, 200, { now, rooms, log: state.log.slice(0, 8), helped: state.helped });
  }

  if (req.method === 'POST') {
    const body = await readBody(req);
    const { roomId, type, number, by } = body;

    if (pathname === '/api/helped') {
      state.helped++;
      saveState();
      return json(res, 200, { ok: true, helped: state.helped });
    }

    if (pathname === '/api/login') {
      const phone = String(body.phone || '').replace(/\D/g, '');
      const name = String(body.name || '').trim().slice(0, 30);
      if (!name) return json(res, 400, { error: 'Please enter your name' });
      if (phone.length < 9) return json(res, 400, { error: 'Please enter a valid phone number' });
      state.users[phone] = { name, at: Date.now() };
      saveState();
      return json(res, 200, { ok: true, name, phone });
    }

    const room = ROOMS[roomId];
    if (!room || (type !== 'washer' && type !== 'dryer')) return json(res, 400, { error: 'Bad request' });
    const key = type + 's';
    if (!(String(number) in state[roomId][key])) return json(res, 400, { error: 'No such machine' });
    const m = state[roomId][key][number];
    const code = machineCode(roomId, key, number);
    const who = String(by || '').trim().slice(0, 20) || 'A resident';
    const now = Date.now();

    switch (pathname) {
      case '/api/start': {
        if (m.status === 'in_use') return json(res, 409, { error: 'Machine already in use' });
        m.status = 'in_use';
        m.by = who;
        m.byPhone = String(body.byPhone || '').replace(/\D/g, '').slice(0, 15) || null;
        m.startedAt = now;
        m.endsAt = now + CYCLE_MINUTES[type] * 60000;
        m.updatedAt = now;
        addLog(code, `Cycle started by ${who}`);
        break;
      }
      case '/api/collect': {
        if (m.status !== 'awaiting' && m.status !== 'in_use') return json(res, 409, { error: 'Nothing to collect' });
        m.status = 'available';
        m.by = null; m.byPhone = null; m.startedAt = null; m.endsAt = null;
        m.updatedAt = now;
        addLog(code, 'Load collected — confirmed empty');
        break;
      }
      case '/api/empty': {
        // "It's empty" — mark a not_checked machine as available
        if (m.status === 'in_use') return json(res, 409, { error: 'Machine is running' });
        m.status = 'available';
        m.by = null; m.byPhone = null; m.startedAt = null; m.endsAt = null;
        m.updatedAt = now;
        addLog(code, 'Confirmed empty');
        break;
      }
      case '/api/issue': {
        m.status = 'not_checked';
        m.by = null; m.byPhone = null; m.startedAt = null; m.endsAt = null;
        m.updatedAt = now;
        addLog(code, 'Issue reported — status reset');
        break;
      }
      case '/api/check': {
        // "Be the first to check this machine" → open check modal client-side; here accept verdict
        m.status = body.empty ? 'available' : 'in_use';
        m.by = body.empty ? null : who;
        m.startedAt = body.empty ? null : now;
        m.endsAt = body.empty ? null : now + CYCLE_MINUTES[type] * 60000;
        m.updatedAt = now;
        addLog(code, body.empty ? 'Confirmed empty' : `Cycle started by ${who}`);
        break;
      }
      case '/api/helped':
        break;
      default:
        return json(res, 404, { error: 'Not found' });
    }
    saveState();
    return json(res, 200, { ok: true });
  }
  return json(res, 404, { error: 'Not found' });
}

// ---- Static ----
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
};
function serveStatic(res, pathname) {
  let file = pathname === '/' ? '/index.html' : pathname;
  const full = path.join(__dirname, 'public', path.normalize(file).replace(/^([/\\])+/, ''));
  if (!full.startsWith(path.join(__dirname, 'public'))) { res.writeHead(403); return res.end('Forbidden'); }
  fs.readFile(full, (err, data) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(full)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(data);
  });
}

http.createServer(async (req, res) => {
  const { pathname } = new URL(req.url, `http://${req.headers.host}`);
  if (pathname.startsWith('/api/')) return api(req, res, pathname);
  serveStatic(res, pathname);
}).listen(PORT, () => {
  expireCycles();
  let lanIp = 'localhost';
  for (const list of Object.values(os.networkInterfaces()))
    for (const n of list || []) if (n.family === 'IPv4' && !n.internal) lanIp = n.address;
  console.log('SpinSpot running!');
  console.log(`  On this PC   : http://localhost:${PORT}`);
  console.log(`  On your phone (same WiFi): http://${lanIp}:${PORT}  ← open this on your phone, then "Install app"`);
});
