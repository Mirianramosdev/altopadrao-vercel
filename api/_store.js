// Armazenamento no Vercel Blob (variante sem KV).
//
// Todo o acesso ao Blob passa por este arquivo. Os nomes (pathnames)
// guardados são:
//   booking/AAAA-MM-DD/HHMM-<aleatorio>.json  reserva (CONTEÚDO CIFRADO)
//   blocked/AAAA-MM-DD/HHMM.json              bloqueio de um horário
//   blocked-day/AAAA-MM-DD.json               bloqueio de um dia inteiro
//   config/services.json                      procedimentos e valores
//   config/gallery.json                       índice da galeria
//   gallery/<id>.jpg                          foto enviada pela área dela
//   config/price-table.json                   foto da tabela de valores
//                                             ({ url } ou { url: null } =
//                                             removida; sem arquivo = foto
//                                             padrão que já estava no site)
//   price-table/<id>.jpg                      foto da tabela enviada
//   config/course.json                        curso: { bannerUrl, nome,
//                                             descricao, valor } (bannerUrl
//                                             null = sem banner; sem arquivo
//                                             = banner padrão do site)
//   course/<id>.jpg                           banner do curso enviado
//
// PRIVACIDADE: as URLs do Blob são públicas para quem souber o
// endereço, e a reserva tem nome e WhatsApp da cliente. Por isso o
// conteúdo da reserva é cifrado com AES-256-GCM antes de gravar,
// usando a chave da variável de ambiente DATA_KEY (32 bytes em
// base64). O arquivo guardado é só texto no formato
// base64(iv).base64(authTag).base64(ciphertext) — sem nome, sem
// telefone, sem nada legível. Se a DATA_KEY faltar ou for inválida,
// as funções dão erro (500): nunca grava em texto puro.
// Bloqueios e configurações não têm dado pessoal e ficam em JSON puro.
const crypto = require('crypto');
const { put, list, del } = require('@vercel/blob');

const TIMES = ['08:30', '10:30', '13:30', '15:30', '17:30', '19:30'];

// ---------------------------------------------------------------------
// Utilidades de Blob
// ---------------------------------------------------------------------

// Lista TODOS os blobs com o prefixo (segue a paginação por cursor).
async function listAll(prefix) {
  const blobs = [];
  let cursor;
  do {
    const page = await list({ prefix, limit: 1000, cursor });
    blobs.push(...page.blobs);
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  return blobs;
}

// Lê o conteúdo de um blob pela URL, sem cache.
async function fetchText(url) {
  const resp = await fetch(url, { cache: 'no-store' });
  if (!resp.ok) throw new Error(`blob fetch failed: ${resp.status}`);
  return resp.text();
}

async function fetchJson(url) {
  return JSON.parse(await fetchText(url));
}

// Grava JSON puro (bloqueios e configurações), sobrescrevendo o
// arquivo de mesmo nome e sem cache, para a leitura seguinte já ver
// o valor novo.
async function putJson(pathname, value) {
  return put(pathname, JSON.stringify(value), {
    access: 'public',
    addRandomSuffix: false,
    allowOverwrite: true,
    cacheControlMaxAge: 0,
    contentType: 'application/json',
  });
}

// ---------------------------------------------------------------------
// Cifragem das reservas (AES-256-GCM)
// ---------------------------------------------------------------------

function getDataKey() {
  const raw = process.env.DATA_KEY;
  if (!raw) {
    throw new Error('DATA_KEY environment variable is not set');
  }
  const key = Buffer.from(String(raw).trim(), 'base64');
  if (key.length !== 32) {
    throw new Error('DATA_KEY must decode to exactly 32 bytes (base64)');
  }
  return key;
}

function encryptJson(value) {
  const key = getDataKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([
    cipher.update(JSON.stringify(value), 'utf8'),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();
  return [
    iv.toString('base64'),
    authTag.toString('base64'),
    ciphertext.toString('base64'),
  ].join('.');
}

function decryptJson(text) {
  const key = getDataKey();
  const parts = String(text).trim().split('.');
  if (parts.length !== 3) throw new Error('invalid encrypted booking format');
  const iv = Buffer.from(parts[0], 'base64');
  const authTag = Buffer.from(parts[1], 'base64');
  const ciphertext = Buffer.from(parts[2], 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  const plain = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]).toString('utf8');
  return JSON.parse(plain);
}

// ---------------------------------------------------------------------
// Reservas (booking/AAAA-MM-DD/HHMM-<aleatorio>.json, cifradas)
// ---------------------------------------------------------------------

function timeDigits(time) {
  return time.replace(':', '');
}

// Prefixo com o horário COMPLETO (4 dígitos): "0830" nunca casa com
// outro horário. O filtro por regex abaixo garante o formato exato.
function bookingPrefix(date, time) {
  return `booking/${date}/${timeDigits(time)}`;
}

const BOOKING_PATH_RE =
  /^booking\/(\d{4}-\d{2}-\d{2})\/(\d{2})(\d{2})(?:-[^/]+)?\.json$/;

function parseBookingPath(pathname) {
  const m = BOOKING_PATH_RE.exec(pathname);
  if (!m) return null;
  const time = `${m[2]}:${m[3]}`;
  if (!TIMES.includes(time)) return null;
  return { date: m[1], time };
}

async function findBookingBlobs(date, time) {
  const blobs = await listAll(bookingPrefix(date, time));
  return blobs.filter((blob) => {
    const parsed = parseBookingPath(blob.pathname);
    return parsed && parsed.date === date && parsed.time === time;
  });
}

// Só existência (não decifra): usado nas checagens de horário ocupado.
async function hasBooking(date, time) {
  const blobs = await findBookingBlobs(date, time);
  return blobs.length > 0;
}

async function putBooking(booking) {
  // Cifra ANTES de gravar: sem DATA_KEY válida, nada é gravado.
  const encrypted = encryptJson(booking);
  const pathname = `booking/${booking.date}/${timeDigits(booking.time)}.json`;
  return put(pathname, encrypted, {
    access: 'public',
    addRandomSuffix: true,
    cacheControlMaxAge: 0,
    contentType: 'text/plain',
  });
}

async function deleteBooking(date, time) {
  const blobs = await findBookingBlobs(date, time);
  if (blobs.length) await del(blobs.map((blob) => blob.url));
}

// Horários reservados do mês, só pelos nomes dos arquivos (sem
// decifrar nada): [{ date, time }, ...]
async function listBookingSlots(month) {
  const blobs = await listAll(`booking/${month}`);
  const slots = [];
  for (const blob of blobs) {
    const parsed = parseBookingPath(blob.pathname);
    if (parsed) slots.push(parsed);
  }
  return slots;
}

// Reservas do mês já decifradas: [{ date, time, data }, ...]
async function listBookings(month) {
  const blobs = await listAll(`booking/${month}`);
  const bookings = [];
  for (const blob of blobs) {
    const parsed = parseBookingPath(blob.pathname);
    if (!parsed) continue;
    const data = decryptJson(await fetchText(blob.url));
    bookings.push({ date: parsed.date, time: parsed.time, data });
  }
  return bookings;
}

// Quantas reservas existem num dia (para o aviso ao bloquear o dia).
async function countBookingsOnDate(date) {
  const blobs = await listAll(`booking/${date}/`);
  return blobs.filter((blob) => parseBookingPath(blob.pathname)).length;
}

// ---------------------------------------------------------------------
// Bloqueio de um horário (blocked/AAAA-MM-DD/HHMM.json, JSON puro)
// ---------------------------------------------------------------------

function blockedPath(date, time) {
  return `blocked/${date}/${timeDigits(time)}.json`;
}

const BLOCKED_PATH_RE = /^blocked\/(\d{4}-\d{2}-\d{2})\/(\d{2})(\d{2})\.json$/;

function parseBlockedPath(pathname) {
  const m = BLOCKED_PATH_RE.exec(pathname);
  if (!m) return null;
  const time = `${m[2]}:${m[3]}`;
  if (!TIMES.includes(time)) return null;
  return { date: m[1], time };
}

async function getBlockedSlot(date, time) {
  const pathname = blockedPath(date, time);
  const blobs = await listAll(pathname);
  const blob = blobs.find((b) => b.pathname === pathname);
  if (!blob) return null;
  return fetchJson(blob.url);
}

async function putBlockedSlot(value) {
  return putJson(blockedPath(value.date, value.time), value);
}

async function deleteBlockedSlot(date, time) {
  const pathname = blockedPath(date, time);
  const blobs = await listAll(pathname);
  const urls = blobs.filter((b) => b.pathname === pathname).map((b) => b.url);
  if (urls.length) await del(urls);
}

// Bloqueios de horário do mês: [{ date, time, data }, ...]
async function listBlockedSlots(month) {
  const blobs = await listAll(`blocked/${month}`);
  const slots = [];
  for (const blob of blobs) {
    const parsed = parseBlockedPath(blob.pathname);
    if (!parsed) continue;
    const data = await fetchJson(blob.url);
    slots.push({ date: parsed.date, time: parsed.time, data });
  }
  return slots;
}

// ---------------------------------------------------------------------
// Bloqueio de um dia inteiro (blocked-day/AAAA-MM-DD.json, JSON puro)
// ---------------------------------------------------------------------

function blockedDayPath(date) {
  return `blocked-day/${date}.json`;
}

const BLOCKED_DAY_PATH_RE = /^blocked-day\/(\d{4}-\d{2}-\d{2})\.json$/;

async function getBlockedDay(date) {
  const pathname = blockedDayPath(date);
  const blobs = await listAll(pathname);
  const blob = blobs.find((b) => b.pathname === pathname);
  if (!blob) return null;
  return fetchJson(blob.url);
}

async function putBlockedDay(value) {
  return putJson(blockedDayPath(value.date), value);
}

async function deleteBlockedDay(date) {
  const pathname = blockedDayPath(date);
  const blobs = await listAll(pathname);
  const urls = blobs.filter((b) => b.pathname === pathname).map((b) => b.url);
  if (urls.length) await del(urls);
}

// Dias bloqueados (do mês, ou todos se month for null):
// [{ date, reason }, ...] ordenados por data.
async function listBlockedDays(month) {
  const prefix = month ? `blocked-day/${month}` : 'blocked-day/';
  const blobs = await listAll(prefix);
  const days = [];
  for (const blob of blobs) {
    const m = BLOCKED_DAY_PATH_RE.exec(blob.pathname);
    if (!m) continue;
    const data = await fetchJson(blob.url);
    days.push({ date: m[1], reason: (data && data.reason) || null });
  }
  days.sort((a, b) => a.date.localeCompare(b.date));
  return days;
}

// ---------------------------------------------------------------------
// Configurações (config/services.json, config/gallery.json)
// ---------------------------------------------------------------------

async function getConfig(name) {
  const pathname = `config/${name}.json`;
  const blobs = await listAll(pathname);
  const blob = blobs.find((b) => b.pathname === pathname);
  if (!blob) return null;
  return fetchJson(blob.url);
}

async function putConfig(name, value) {
  return putJson(`config/${name}.json`, value);
}

// ---------------------------------------------------------------------
// Fotos da galeria (gallery/<id>.jpg)
// ---------------------------------------------------------------------

async function putPhoto(id, buffer) {
  return put(`gallery/${id}.jpg`, buffer, {
    access: 'public',
    contentType: 'image/jpeg',
  });
}

// Foto da tabela de valores enviada pela área dela.
async function putPriceTablePhoto(id, buffer) {
  return put(`price-table/${id}.jpg`, buffer, {
    access: 'public',
    contentType: 'image/jpeg',
  });
}

// Banner do curso enviado pela área dela.
async function putCourseBanner(id, buffer) {
  return put(`course/${id}.jpg`, buffer, {
    access: 'public',
    contentType: 'image/jpeg',
  });
}

async function deleteBlobUrl(url) {
  return del(url);
}

module.exports = {
  TIMES,
  hasBooking,
  putBooking,
  deleteBooking,
  listBookingSlots,
  listBookings,
  countBookingsOnDate,
  getBlockedSlot,
  putBlockedSlot,
  deleteBlockedSlot,
  listBlockedSlots,
  getBlockedDay,
  putBlockedDay,
  deleteBlockedDay,
  listBlockedDays,
  getConfig,
  putConfig,
  putPhoto,
  putPriceTablePhoto,
  putCourseBanner,
  deleteBlobUrl,
};
