// POST /api/admin
// Body: { action, password, ... }
// A senha é conferida no servidor contra process.env.ADMIN_PASSWORD
// (nunca fica no código). Ações:
//   list              { month: "AAAA-MM" }   -> agendamentos + bloqueios do mês
//   cancel            { date, time }         -> cancela agendamento / libera horário
//   block             { date, time, reason } -> bloqueia um horário
//   book              { date, time, name, phone, service }
//                                            -> agenda para uma cliente (manual)
//   block-day         { date, reason }       -> bloqueia o dia inteiro
//   unblock-day       { date }               -> desbloqueia o dia
//   list-blocked-days {}                     -> todos os dias bloqueados
//   save-services     { services: [{id,name,price}] }
//                                            -> salva procedimentos e valores
//   add-photo         { image: "<base64 jpeg>" }
//                                            -> adiciona foto na galeria (primeira)
//   delete-photo      { id }                 -> apaga foto da galeria
//   get-price-table   {}                     -> foto atual da tabela de valores
//   set-price-table   { image: "<base64 jpeg>" }
//                                            -> troca/adiciona a foto da tabela
//   remove-price-table {}                    -> remove a foto da tabela do site
//   get-course        {}                     -> curso atual (banner e textos)
//   save-course       { nome, descricao, valor }
//                                            -> salva nome/descrição/valor do curso
//   set-course-banner { image: "<base64 jpeg>" }
//                                            -> troca/adiciona o banner do curso
//   remove-course-banner {}                  -> remove o banner do curso do site
const store = require('./_store');

const TIMES = store.TIMES;

// Tamanho máximo da foto depois de decodificada (a página da área dela
// já comprime a foto antes de enviar; isto é só uma trava de segurança).
const MAX_PHOTO_BYTES = 4 * 1024 * 1024;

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

// Aceita "85", "85,00", "85.00", "85,5", "R$ 85,00" e devolve "85,00".
// Vazio devolve "" (procedimento sem valor no site).
// Retorna null se não for um valor válido.
function normalizePrice(input) {
  let s = String(input == null ? '' : input).trim();
  if (!s) return '';
  s = s.replace(/R\$/gi, '').replace(/\s+/g, '');
  if (!/^[\d.,]+$/.test(s)) return null;
  if (s.includes(',') && s.includes('.')) {
    s = s.replace(/\./g, '').replace(',', '.'); // 1.234,56 -> 1234.56
  } else if (s.includes(',')) {
    s = s.replace(',', '.'); // 85,00 -> 85.00
  } else if (/^\d{1,3}(\.\d{3})+$/.test(s)) {
    s = s.replace(/\./g, ''); // 1.200 -> 1200 (ponto de milhar)
  }
  const value = Number(s);
  if (!isFinite(value) || value < 0) return null;
  return value.toFixed(2).replace('.', ',');
}

function serviceLabel(service) {
  return service.price ? `${service.name} (R$${service.price})` : service.name;
}

// Fotos que já estavam na galeria do site, na mesma ordem. É o ponto de
// partida do índice quando ela adiciona/apaga uma foto antes da primeira
// gravação. ATENÇÃO: esta lista também existe em gallery.js. Se mudar
// aqui, mude lá também.
const DEFAULT_GALLERY = [
  { type: 'url', url: 'https://i.postimg.cc/1XQM9YgY/13003a05-f621-4017-892d-01fa7a211c53.jpg', alt: 'Unha decorada 1' },
  { type: 'url', url: 'https://i.postimg.cc/jjBZ1jRT/29451d5e-e3de-40cc-b639-df91c37e7cba.jpg', alt: 'Unha decorada 2' },
  { type: 'url', url: 'https://i.postimg.cc/prJCyYzV/7c68f463-ccf3-493c-b34b-1164bd0d7406.jpg', alt: 'Unha decorada 3' },
  { type: 'url', url: 'https://i.postimg.cc/vm40XnFX/91447065-8d8d-4815-8540-76b6c21ac3af.jpg', alt: 'Unha decorada 4' },
  { type: 'url', url: 'https://i.postimg.cc/XJFQ60vC/ba49b8d7-3777-4dcd-a01e-dcf469014df1.jpg', alt: 'Unha decorada 5' },
  { type: 'url', url: 'https://i.postimg.cc/qRCZB31g/d7946088-4316-4629-9666-5c5bb0e402ff.jpg', alt: 'Unha decorada 6' },
];

async function loadGalleryIndex() {
  const saved = await store.getConfig('gallery');
  if (Array.isArray(saved)) return saved;
  // Cópia da lista padrão (para não alterar a constante).
  return DEFAULT_GALLERY.map((entry) => ({ ...entry }));
}

function galleryToPublic(entry) {
  return { id: entry.url, src: entry.url, alt: entry.alt || 'Unha decorada' };
}

// Foto da tabela de valores que já estava no site. É o ponto de
// partida antes da primeira gravação: enquanto ela não trocar nem
// remover, o site continua mostrando esta foto. ATENÇÃO: esta URL
// também existe em price-table.js e como src inicial da imagem em
// public/index.html. Se mudar aqui, mude lá também.
const DEFAULT_PRICE_TABLE =
  'https://i.postimg.cc/dVXPdBns/tabela-atualizada.jpg';

// Foto atual da tabela: URL, ou null se ela removeu a foto.
async function loadPriceTable() {
  const saved = await store.getConfig('price-table');
  if (saved && typeof saved === 'object') return saved.url || null;
  return DEFAULT_PRICE_TABLE;
}

// Banner do curso que já estava no site. É o ponto de partida antes
// da primeira gravação: enquanto ela não trocar nem remover, o site
// continua mostrando este banner. ATENÇÃO: esta URL também existe em
// course.js e como src inicial da imagem em public/index.html. Se
// mudar aqui, mude lá também.
const DEFAULT_COURSE_BANNER =
  'https://i.postimg.cc/26npnmcH/Curso-manicure-prospectar-clientes-moderno-branco-dourado-story-zip-1.png';

// Curso atual: { bannerUrl (URL ou null se removeu), nome, descricao,
// valor }. Sem nada guardado, é o banner padrão e textos vazios.
async function loadCourse() {
  const saved = await store.getConfig('course');
  if (saved && typeof saved === 'object') {
    return {
      bannerUrl: saved.bannerUrl || null,
      nome: String(saved.nome || ''),
      descricao: String(saved.descricao || ''),
      valor: String(saved.valor || ''),
    };
  }
  return { bannerUrl: DEFAULT_COURSE_BANNER, nome: '', descricao: '', valor: '' };
}

async function saveCourse(course) {
  await store.putConfig('course', {
    bannerUrl: course.bannerUrl || null,
    nome: course.nome || '',
    descricao: course.descricao || '',
    valor: course.valor || '',
    updatedAt: new Date().toISOString(),
  });
}

function courseToPublic(course) {
  return {
    banner: course.bannerUrl || null,
    nome: course.nome || '',
    descricao: course.descricao || '',
    valor: course.valor || '',
  };
}

// Decodifica a foto JPEG enviada pela área dela (base64, com ou sem o
// prefixo "data:image/jpeg;base64,"). Devolve { buffer } ou
// { error, status } com o mesmo erro de sempre da galeria.
function decodeJpegImage(input) {
  let image = String(input || '').trim();
  const comma = image.indexOf(',');
  if (image.startsWith('data:') && comma !== -1) {
    image = image.slice(comma + 1);
  }
  if (!image) {
    return { error: 'invalid-image', status: 400 };
  }
  // Tamanho aproximado depois de decodificar, antes de decodificar.
  if (image.length * 0.75 > MAX_PHOTO_BYTES) {
    return { error: 'image-too-large', status: 413 };
  }
  const buffer = Buffer.from(image, 'base64');
  if (buffer.length > MAX_PHOTO_BYTES) {
    return { error: 'image-too-large', status: 413 };
  }
  // A página comprime para JPEG; confere a assinatura do arquivo.
  if (buffer.length < 3 || buffer[0] !== 0xff || buffer[1] !== 0xd8 || buffer[2] !== 0xff) {
    return { error: 'invalid-image', status: 400 };
  }
  return { buffer };
}

// Só apaga o arquivo se a foto foi enviada pela área dela (Vercel
// Blob); a foto que já estava no site tem URL externa e fica.
async function deleteUploadedPhoto(url) {
  if (url && url.includes('.public.blob.vercel-storage.com')) {
    await store.deleteBlobUrl(url);
  }
}

async function listBlockedDays(month) {
  return store.listBlockedDays(month);
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'method' });
  }
  const body = parseBody(req);
  if (body === null) {
    return res.status(400).json({ ok: false, error: 'invalid json' });
  }

  const adminPassword = process.env.ADMIN_PASSWORD;
  if (!adminPassword || body.password !== adminPassword) {
    return res.status(401).json({ ok: false, error: 'unauthorized' });
  }

  const action = body.action;

  try {
    if (action === 'list') {
      const month = String(body.month || '').trim();
      if (!/^\d{4}-\d{2}$/.test(month)) {
        return res.status(400).json({ ok: false, error: 'invalid month' });
      }
      const items = [];
      const [bookings, blockedSlots] = await Promise.all([
        store.listBookings(month),
        store.listBlockedSlots(month),
      ]);
      for (const booking of bookings) {
        items.push({ date: booking.date, time: booking.time, type: 'booking', ...(booking.data || {}) });
      }
      for (const blocked of blockedSlots) {
        items.push({ date: blocked.date, time: blocked.time, type: 'blocked', ...(blocked.data || {}) });
      }
      items.sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));
      const blockedDays = await listBlockedDays(month);
      return res.status(200).json({ ok: true, items, blockedDays });
    }

    if (action === 'cancel') {
      const date = String(body.date || '').trim();
      const time = String(body.time || '').trim();
      if (!isRealDate(date) || !TIMES.includes(time)) {
        return res.status(400).json({ ok: false, error: 'invalid slot' });
      }
      await store.deleteBooking(date, time);
      await store.deleteBlockedSlot(date, time);
      return res.status(200).json({ ok: true });
    }

    if (action === 'block') {
      const date = String(body.date || '').trim();
      const time = String(body.time || '').trim();
      const reason = String(body.reason || '').trim().slice(0, 120);
      if (!isRealDate(date) || !TIMES.includes(time)) {
        return res.status(400).json({ ok: false, error: 'invalid slot' });
      }
      const existing = await store.hasBooking(date, time);
      if (existing) {
        return res.status(409).json({ ok: false, error: 'booked' });
      }
      await store.putBlockedSlot({
        date,
        time,
        reason: reason || null,
        createdAt: new Date().toISOString(),
      });
      return res.status(200).json({ ok: true });
    }

    // Agendamento feito pela própria Raíssa (cliente pediu pelo WhatsApp).
    // Mesma validação do agendamento do site, sem ir para o WhatsApp.
    if (action === 'book') {
      const date = String(body.date || '').trim();
      const time = String(body.time || '').trim();
      const name = String(body.name || '').trim();
      const phone = String(body.phone || '').trim();
      const service = String(body.service || '').trim();
      if (!isRealDate(date) || date < todaySP()) {
        return res.status(400).json({ ok: false, error: 'invalid date' });
      }
      if (!TIMES.includes(time)) {
        return res.status(400).json({ ok: false, error: 'invalid time' });
      }
      if (!name || !phone || !service) {
        return res.status(400).json({ ok: false, error: 'missing fields' });
      }
      if (name.length > 120 || phone.length > 40 || service.length > 120) {
        return res.status(400).json({ ok: false, error: 'field too long' });
      }
      const [existingBooking, existingBlock, blockedDay] = await Promise.all([
        store.hasBooking(date, time),
        store.getBlockedSlot(date, time),
        store.getBlockedDay(date),
      ]);
      if (blockedDay) {
        return res.status(409).json({ ok: false, error: 'blocked-day' });
      }
      if (existingBooking || existingBlock) {
        return res.status(409).json({ ok: false, error: 'taken' });
      }
      await store.putBooking({
        date,
        time,
        name,
        phone,
        service,
        coupon: null,
        createdAt: new Date().toISOString(),
      });
      return res.status(200).json({ ok: true });
    }

    if (action === 'block-day') {
      const date = String(body.date || '').trim();
      const reason = String(body.reason || '').trim().slice(0, 120);
      if (!isRealDate(date) || date < todaySP()) {
        return res.status(400).json({ ok: false, error: 'invalid date' });
      }
      await store.putBlockedDay({
        date,
        reason: reason || null,
        createdAt: new Date().toISOString(),
      });
      // Avisa se já havia agendamento nesse dia (eles continuam marcados;
      // ela cancela na lista se precisar).
      const existingBookings = await store.countBookingsOnDate(date);
      return res.status(200).json({ ok: true, existingBookings });
    }

    if (action === 'unblock-day') {
      const date = String(body.date || '').trim();
      if (!isRealDate(date)) {
        return res.status(400).json({ ok: false, error: 'invalid date' });
      }
      await store.deleteBlockedDay(date);
      return res.status(200).json({ ok: true });
    }

    if (action === 'list-blocked-days') {
      const blockedDays = await listBlockedDays(null);
      return res.status(200).json({ ok: true, blockedDays });
    }

    if (action === 'save-services') {
      const incoming = body.services;
      if (!Array.isArray(incoming) || incoming.length === 0 || incoming.length > 100) {
        return res.status(400).json({ ok: false, error: 'invalid services' });
      }
      const seenIds = new Set();
      const cleaned = [];
      for (const item of incoming) {
        const name = String((item && item.name) || '').trim();
        if (!name || name.length > 120) {
          return res.status(400).json({ ok: false, error: 'invalid service name' });
        }
        const price = normalizePrice(item && item.price);
        if (price === null) {
          return res.status(400).json({ ok: false, error: 'invalid-price', service: name });
        }
        let id = String((item && item.id) || '').trim();
        if (!/^[A-Za-z0-9_-]{1,80}$/.test(id) || seenIds.has(id)) {
          id = `svc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
        }
        seenIds.add(id);
        cleaned.push({ id, name, price });
      }
      await store.putConfig('services', cleaned);
      return res.status(200).json({
        ok: true,
        services: cleaned.map((s) => ({ ...s, label: serviceLabel(s) })),
      });
    }

    if (action === 'add-photo') {
      const decoded = decodeJpegImage(body.image);
      if (decoded.error) {
        return res.status(decoded.status).json({ ok: false, error: decoded.error });
      }
      const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
      const blob = await store.putPhoto(id, decoded.buffer);
      const index = await loadGalleryIndex();
      // Foto nova entra em primeiro lugar na galeria.
      index.unshift({ type: 'url', url: blob.url, alt: 'Unha decorada' });
      await store.putConfig('gallery', index);
      return res.status(200).json({ ok: true, photos: index.map(galleryToPublic) });
    }

    if (action === 'delete-photo') {
      const id = String(body.id || '').trim();
      if (!id) {
        return res.status(400).json({ ok: false, error: 'invalid photo' });
      }
      const index = await loadGalleryIndex();
      const pos = index.findIndex((entry) => entry.url === id);
      if (pos === -1) {
        return res.status(404).json({ ok: false, error: 'photo-not-found' });
      }
      const [removed] = index.splice(pos, 1);
      await store.putConfig('gallery', index);
      await deleteUploadedPhoto(removed.url);
      return res.status(200).json({ ok: true, photos: index.map(galleryToPublic) });
    }

    if (action === 'get-price-table') {
      const image = await loadPriceTable();
      return res.status(200).json({ ok: true, image });
    }

    // Troca (ou adiciona, se estava removida) a foto da tabela de
    // valores: a foto nova vai para o Vercel Blob e a URL pública
    // dela fica guardada na configuração.
    if (action === 'set-price-table') {
      const decoded = decodeJpegImage(body.image);
      if (decoded.error) {
        return res.status(decoded.status).json({ ok: false, error: decoded.error });
      }
      const previous = await loadPriceTable();
      const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
      const blob = await store.putPriceTablePhoto(id, decoded.buffer);
      await store.putConfig('price-table', {
        url: blob.url,
        updatedAt: new Date().toISOString(),
      });
      // Apaga o arquivo da foto anterior, se ela tinha sido enviada
      // pela área dela (a foto padrão externa fica onde está).
      if (previous && previous !== blob.url) {
        await deleteUploadedPhoto(previous);
      }
      return res.status(200).json({ ok: true, image: blob.url });
    }

    // Remove a foto da tabela do site: guarda { url: null } e o site
    // não mostra foto nenhuma ali. Ela pode adicionar outra depois.
    if (action === 'remove-price-table') {
      const previous = await loadPriceTable();
      await store.putConfig('price-table', {
        url: null,
        updatedAt: new Date().toISOString(),
      });
      await deleteUploadedPhoto(previous);
      return res.status(200).json({ ok: true, image: null });
    }

    if (action === 'get-course') {
      const course = await loadCourse();
      return res.status(200).json({ ok: true, course: courseToPublic(course) });
    }

    // Salva nome, descrição e valor do curso (o banner não muda aqui).
    // Valor vazio = site não mostra preço.
    if (action === 'save-course') {
      const nome = String(body.nome || '').trim();
      const descricao = String(body.descricao || '').trim();
      if (nome.length > 120 || descricao.length > 1000) {
        return res.status(400).json({ ok: false, error: 'field too long' });
      }
      const valor = normalizePrice(body.valor);
      if (valor === null) {
        return res.status(400).json({ ok: false, error: 'invalid-price', service: 'o curso' });
      }
      const course = await loadCourse();
      course.nome = nome;
      course.descricao = descricao;
      course.valor = valor;
      await saveCourse(course);
      return res.status(200).json({ ok: true, course: courseToPublic(course) });
    }

    // Troca (ou adiciona, se estava removido) o banner do curso: a
    // imagem nova vai para o Vercel Blob e a URL pública dela fica
    // guardada na configuração, junto dos textos já salvos.
    if (action === 'set-course-banner') {
      const decoded = decodeJpegImage(body.image);
      if (decoded.error) {
        return res.status(decoded.status).json({ ok: false, error: decoded.error });
      }
      const course = await loadCourse();
      const previous = course.bannerUrl;
      const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
      const blob = await store.putCourseBanner(id, decoded.buffer);
      course.bannerUrl = blob.url;
      await saveCourse(course);
      if (previous && previous !== blob.url) {
        await deleteUploadedPhoto(previous);
      }
      return res.status(200).json({ ok: true, course: courseToPublic(course) });
    }

    // Remove o banner do curso do site (nome/descrição/valor ficam).
    // Ela pode adicionar outro banner depois, quando quiser.
    if (action === 'remove-course-banner') {
      const course = await loadCourse();
      const previous = course.bannerUrl;
      course.bannerUrl = null;
      await saveCourse(course);
      await deleteUploadedPhoto(previous);
      return res.status(200).json({ ok: true, course: courseToPublic(course) });
    }

    return res.status(400).json({ ok: false, error: 'unknown action' });
  } catch (err) {
    console.error('admin error', err);
    return res.status(500).json({ ok: false, error: 'internal' });
  }
};
