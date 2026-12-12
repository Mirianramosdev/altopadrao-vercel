// GET /api/availability?month=YYYY-MM
// Retorna { "YYYY-MM-DD": ["08:30", ...], ... } com os horários ocupados
// (reservados, bloqueados manualmente e dias inteiros bloqueados)
// daquele mês, lidos do Vercel Blob (ver _store.js).
const store = require('./_store');

module.exports = async (req, res) => {
  try {
    const month = String((req.query && req.query.month) || '').trim();
    if (!/^\d{4}-\d{2}$/.test(month)) {
      return res.status(400).json({ ok: false, error: 'month must be YYYY-MM' });
    }
    const taken = {};
    const add = (date, time) => {
      if (!date || !time) return;
      if (!taken[date]) taken[date] = [];
      if (!taken[date].includes(time)) taken[date].push(time);
    };
    // Reservas e bloqueios de horário: só os nomes dos arquivos no
    // Blob já dizem data e horário (não precisa ler o conteúdo).
    const [bookingSlots, blockedSlots] = await Promise.all([
      store.listBookingSlots(month),
      store.listBlockedSlots(month),
    ]);
    for (const slot of bookingSlots) add(slot.date, slot.time);
    for (const slot of blockedSlots) add(slot.date, slot.time);
    // Dias inteiros bloqueados: todos os horários do dia ficam
    // ocupados e somem da lista no site.
    const blockedDays = await store.listBlockedDays(month);
    for (const day of blockedDays) taken[day.date] = [...store.TIMES];
    for (const date of Object.keys(taken)) taken[date].sort();
    return res.status(200).json(taken);
  } catch (err) {
    console.error('availability error', err);
    return res.status(500).json({ ok: false, error: 'internal' });
  }
};
