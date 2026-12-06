// Shared state helper for Vercel serverless functions.
// Storage backend (in order of preference):
//   1. Upstash Redis (free) — set UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN
//   2. In-memory fallback — works per-serverless-instance, but resets often (demo only)
const ROOMS = {
  'block-c': { name: 'Block C laundry room', washers: 3, dryers: 3 },
  'block-d': { name: 'Block D laundry room', washers: 3, dryers: 3 },
};
const CYCLE_MINUTES = { washer: 45, dryer: 60 };

function freshMachine() {
  return { status: 'not_checked', by: null, startedAt: null, endsAt: null, updatedAt: null };
}
function freshState() {
  const s = { log: [], helped: 0, users: {} };
  for (const rid of Object.keys(ROOMS)) {
    s[rid] = { washers: {}, dryers: {} };
    for (let i = 1; i <= ROOMS[rid].washers; i++) s[rid].washers[i] = freshMachine();
    for (let i = 1; i <= ROOMS[rid].dryers; i++) s[rid].dryers[i] = freshMachine();
  }
  return s;
}
function normalize(s) {
  const fresh = freshState();
  for (const rid of Object.keys(ROOMS)) {
    s[rid] = s[rid] || {};
    for (const key of ['washers', 'dryers']) {
      s[rid][key] = s[rid][key] || {};
      for (let i = 1; i <= ROOMS[rid][key === 'washers' ? 'washers' : 'dryers']; i++) {
        s[rid][key][i] = Object.assign(freshMachine(), s[rid][key][i] || {});
      }
    }
  }
  s.log = Array.isArray(s.log) ? s.log : [];
  s.helped = s.helped || 0;
  s.users = s.users || {};
  return s;
}

const hasRedis = !!(redisUrl() && redisToken());
function redisUrl() {
  return process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || '';
}
function redisToken() {
  return process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || '';
}
let memState = null;

async function redisCmd(...args) {
  const base = redisUrl().replace(/\/$/, '');
  const res = await fetch(`${base}/${args.map(encodeURIComponent).join('/')}`,
    { headers: { Authorization: `Bearer ${redisToken()}` } });
  if (!res.ok) throw new Error(`Upstash ${res.status}`);
  const data = await res.json();
  return data.result;
}

async function loadState() {
  if (hasRedis) {
    try {
      const raw = await redisCmd('GET', 'spinspot:state');
      return normalize(raw ? JSON.parse(raw) : freshState());
    } catch (e) {
      console.error('Redis read failed, using memory:', e.message);
    }
  }
  memState = memState || freshState();
  return normalize(JSON.parse(JSON.stringify(memState)));
}

async function saveState(s) {
  if (hasRedis) {
    try {
      await redisCmd('SET', 'spinspot:state', JSON.stringify(s));
      return;
    } catch (e) {
      console.error('Redis write failed:', e.message);
    }
  }
  memState = s; // fallback
}

function machineCode(rid, key, num) {
  return `${rid === 'block-c' ? 'C' : 'D'}-${key === 'washers' ? 'W' : 'D'}${num}`;
}
function addLog(s, code, text) {
  s.log.unshift({ code, text, at: Date.now() });
  s.log = s.log.slice(0, 30);
}
function expireCycles(s) {
  let changed = false;
  const now = Date.now();
  for (const rid of Object.keys(ROOMS)) for (const key of ['washers', 'dryers']) {
    for (const [num, m] of Object.entries(s[rid][key])) {
      if (m.status === 'in_use' && m.endsAt && now >= m.endsAt) {
        m.status = 'awaiting';
        addLog(s, machineCode(rid, key, num), 'Cycle finished — awaiting collection');
        changed = true;
      }
    }
  }
  return changed;
}

function json(res, code, obj) {
  res.statusCode = code;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.end(JSON.stringify(obj));
}
async function readBody(req) {
  let d = '';
  for await (const c of req) d += c;
  try { return JSON.parse(d); } catch { return {}; }
}

module.exports = { ROOMS, CYCLE_MINUTES, loadState, saveState, addLog, expireCycles, machineCode, json, readBody, hasRedis };
