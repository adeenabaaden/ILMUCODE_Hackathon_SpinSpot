const { ROOMS, CYCLE_MINUTES, loadState, saveState, addLog, expireCycles, machineCode, json, readBody } = require('./_state');

module.exports = async (req, res) => {
  if (req.method === 'OPTIONS') return json(res, 204, {});
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });

  const body = await readBody(req);
  const s = await loadState();

  if (expireCycles(s)) await saveState(s);

  if (body.ping) return json(res, 200, { ok: true, shared: require('./_state').hasRedis });

  const path = req.url.split('?')[0].replace(/\/$/, '');

  if (path === '/api/login') {
    const phone = String(body.phone || '').replace(/\D/g, '');
    const name = String(body.name || '').trim().slice(0, 30);
    if (!name) return json(res, 400, { error: 'Please enter your name' });
    if (phone.length < 9) return json(res, 400, { error: 'Please enter a valid phone number' });
    s.users[phone] = { name, at: Date.now() };
    await saveState(s);
    return json(res, 200, { ok: true, name, phone });
  }

  const { roomId, type, number, by } = body;
  const room = ROOMS[roomId];
  if (!room || (type !== 'washer' && type !== 'dryer')) return json(res, 400, { error: 'Bad request' });
  const key = type + 's';
  if (!(String(number) in s[roomId][key])) return json(res, 400, { error: 'No such machine' });
  const m = s[roomId][key][number];
  const code = machineCode(roomId, key, number);
  const who = String(by || '').trim().slice(0, 20) || 'A resident';
  const now = Date.now();

  switch (lastSegment(req)) {
    case 'start': {
      if (m.status === 'in_use') return json(res, 409, { error: 'Machine already in use' });
      m.status = 'in_use'; m.by = who;
      m.byPhone = String(body.byPhone || '').replace(/\D/g, '').slice(0, 15) || null;
      m.startedAt = now;
      m.endsAt = now + CYCLE_MINUTES[type] * 60000; m.updatedAt = now;
      addLog(s, code, `Cycle started by ${who}`);
      break;
    }
    case 'collect': {
      if (m.status !== 'awaiting' && m.status !== 'in_use') return json(res, 409, { error: 'Nothing to collect' });
      m.status = 'available'; m.by = null; m.byPhone = null; m.startedAt = null; m.endsAt = null; m.updatedAt = now;
      addLog(s, code, 'Load collected — confirmed empty');
      break;
    }
    case 'empty': {
      if (m.status === 'in_use') return json(res, 409, { error: 'Machine is running' });
      m.status = 'available'; m.by = null; m.byPhone = null; m.startedAt = null; m.endsAt = null; m.updatedAt = now;
      addLog(s, code, 'Confirmed empty');
      break;
    }
    case 'issue': {
      m.status = 'not_checked'; m.by = null; m.byPhone = null; m.startedAt = null; m.endsAt = null; m.updatedAt = now;
      addLog(s, code, 'Issue reported — status reset');
      break;
    }
    case 'check': {
      m.status = body.empty ? 'available' : 'in_use';
      m.by = body.empty ? null : who;
      m.byPhone = body.empty ? null : (String(body.byPhone || '').replace(/\D/g, '').slice(0, 15) || null);
      m.startedAt = body.empty ? null : now;
      m.endsAt = body.empty ? null : now + CYCLE_MINUTES[type] * 60000;
      m.updatedAt = now;
      addLog(s, code, body.empty ? 'Confirmed empty' : `Cycle started by ${who}`);
      break;
    }
    case 'helped': {
      s.helped++;
      await saveState(s);
      return json(res, 200, { ok: true, helped: s.helped });
    }
    default:
      return json(res, 404, { error: 'Not found' });
  }
  await saveState(s);
  return json(res, 200, { ok: true });
};

function lastSegment(req) {
  const u = req.url.split('?')[0].replace(/\/$/, '');
  return u.split('/').pop();
}
