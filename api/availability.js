// GET /api/availability?month=YYYY-MM
// Retorna { "YYYY-MM-DD": ["08:30", ...], ... } com os horários ocupados
// (reservados, bloqueados manualmente e dias inteiros bloqueados)
// daquele mês, lidos do Vercel KV.
const { kv } = require('@vercel/kv');

const TIMES = ['08:30', '10:30', '13:30', '15:30', '17:30', '19:30'];

module.exports = async (req, res) => {
  try {
    const month = String((req.query && req.query.month) || '').trim();
    if (!/^\d{4}-\d{2}$/.test(month)) {
      return res.status(400).json({ ok: false, error: 'month must be YYYY-MM' });
    }
    const taken = {};
    // As chaves são booking:AAAA-MM-DD:HH:MM e blocked:AAAA-MM-DD:HH:MM.
    for (const pattern of [`booking:${month}*`, `blocked:${month}*`]) {
      const keys = await kv.keys(pattern);
      for (const key of keys) {
        const parts = key.split(':');
        const date = parts[1];
        // O horário tem ":" dentro ("08:30"), então junta tudo depois da data.
        const time = parts.slice(2).join(':');
        if (!date || !time) continue;
        if (!taken[date]) taken[date] = [];
        if (!taken[date].includes(time)) taken[date].push(time);
      }
    }
    // Dias inteiros bloqueados (blocked-day:AAAA-MM-DD): todos os
    // horários do dia ficam ocupados e somem da lista no site.
    const dayKeys = await kv.keys(`blocked-day:${month}*`);
    for (const key of dayKeys) {
      const date = key.split(':')[1];
      if (date) taken[date] = [...TIMES];
    }
    for (const date of Object.keys(taken)) taken[date].sort();
    return res.status(200).json(taken);
  } catch (err) {
    console.error('availability error', err);
    return res.status(500).json({ ok: false, error: 'internal' });
  }
};
