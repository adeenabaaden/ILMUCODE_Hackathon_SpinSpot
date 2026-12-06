const { loadState, saveState, addLog, expireCycles, machineCode, json, hasRedis } = require('./_state');

module.exports = async (req, res) => {
  if (req.method === 'OPTIONS') return json(res, 204, {});
  if (req.method !== 'GET') return json(res, 405, { error: 'Method not allowed' });

  const s = await loadState();
  if (expireCycles(s)) await saveState(s);

  const now = Date.now();
  const rooms = {};
  for (const [rid, room] of Object.entries(require('./_state').ROOMS)) {
    const r = { name: room.name, washers: [], dryers: [] };
    for (const key of ['washers', 'dryers']) {
      const count = key === 'washers' ? room.washers : room.dryers;
      for (let i = 1; i <= count; i++) {
        const m = s[rid][key][i];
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
  json(res, 200, { now, rooms, log: s.log.slice(0, 8), helped: s.helped, shared: hasRedis });
};
