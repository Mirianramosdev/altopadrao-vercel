// POST /api/book
// Body: { date, time, name, phone, service, coupon }
// Reserva o horário (grava booking:AAAA-MM-DD:HH:MM no Vercel KV) ou
// retorna 409 quando o horário já está reservado/bloqueado ou o dia
// inteiro está bloqueado.
const { kv } = require('@vercel/kv');

const TIMES = ['08:30', '10:30', '13:30', '15:30', '17:30', '19:30'];

// Na Vercel o corpo JSON já pode vir como objeto; se vier como texto,
// interpreta aqui. Retorna null se o JSON for inválido.
function parseBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string' && req.body) {
    try {
      return JSON.parse(req.body);
    } catch (e) {
      return null;
    }
  }
  return {};
}

// Hoje em America/Sao_Paulo (UTC-3) no formato AAAA-MM-DD.
function todaySP() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
}

function isRealDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const d = new Date(`${s}T00:00:00`);
  return (
    !isNaN(d.getTime()) &&
    d.getFullYear() === Number(m[1]) &&
    d.getMonth() + 1 === Number(m[2]) &&
    d.getDate() === Number(m[3])
  );
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'method' });
  }
  const body = parseBody(req);
  if (body === null) {
    return res.status(400).json({ ok: false, error: 'invalid json' });
  }

  const date = String(body.date || '').trim();
  const time = String(body.time || '').trim();
  const name = String(body.name || '').trim();
  const phone = String(body.phone || '').trim();
  const service = String(body.service || '').trim();
  const coupon = String(body.coupon || '').trim();

  if (!isRealDate(date) || date < todaySP()) {
    return res.status(400).json({ ok: false, error: 'invalid date' });
  }
  if (!TIMES.includes(time)) {
    return res.status(400).json({ ok: false, error: 'invalid time' });
  }
  if (!name || !phone || !service) {
    return res.status(400).json({ ok: false, error: 'missing fields' });
  }
  if (name.length > 120 || phone.length > 40 || service.length > 120 || coupon.length > 60) {
    return res.status(400).json({ ok: false, error: 'field too long' });
  }

  try {
    const bookingKey = `booking:${date}:${time}`;
    const blockedKey = `blocked:${date}:${time}`;
    const [existingBooking, existingBlock, blockedDay] = await Promise.all([
      kv.get(bookingKey),
      kv.get(blockedKey),
      kv.get(`blocked-day:${date}`),
    ]);
    if (existingBooking || existingBlock || blockedDay) {
      return res.status(409).json({ ok: false, error: 'taken' });
    }
    // Nota: a verificação acima e a gravação abaixo não são atômicas — há
    // uma janela mínima de corrida se duas clientes reservarem o mesmo
    // horário no mesmo instante. Para o volume deste salão (poucos
    // agendamentos por dia) isso é aceitável; o site também tira o
    // horário da lista assim que a data é escolhida.
    await kv.set(bookingKey, {
      date,
      time,
      name,
      phone,
      service,
      coupon: coupon || null,
      createdAt: new Date().toISOString(),
    });
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('book error', err);
    return res.status(500).json({ ok: false, error: 'internal' });
  }
};
