// GET /api/gallery
// Devolve as fotos da galeria na ordem do site:
//   { ok: true, photos: [{ id, src, alt }, ...] }
//
// O índice da galeria fica no Vercel Blob (config/gallery.json): uma lista
// ordenada de { type: "url", url, alt }. As fotos que já estavam no
// site têm a URL original; as fotos enviadas pela área da Raíssa ficam
// no Vercel Blob e a URL pública delas entra no índice do mesmo jeito.
// Se ainda não houver índice guardado, devolve as fotos que já estavam
// no site.
const store = require('./_store');

// Fotos que já estavam na galeria do site, na mesma ordem.
// ATENÇÃO: esta lista também existe em admin.js (é o ponto de partida
// quando a Raíssa adiciona/apaga uma foto antes da primeira gravação do
// índice). Se mudar aqui, mude lá também.
const DEFAULT_GALLERY = [
  { type: 'url', url: 'https://i.postimg.cc/1XQM9YgY/13003a05-f621-4017-892d-01fa7a211c53.jpg', alt: 'Unha decorada 1' },
  { type: 'url', url: 'https://i.postimg.cc/jjBZ1jRT/29451d5e-e3de-40cc-b639-df91c37e7cba.jpg', alt: 'Unha decorada 2' },
  { type: 'url', url: 'https://i.postimg.cc/prJCyYzV/7c68f463-ccf3-493c-b34b-1164bd0d7406.jpg', alt: 'Unha decorada 3' },
  { type: 'url', url: 'https://i.postimg.cc/vm40XnFX/91447065-8d8d-4815-8540-76b6c21ac3af.jpg', alt: 'Unha decorada 4' },
  { type: 'url', url: 'https://i.postimg.cc/XJFQ60vC/ba49b8d7-3777-4dcd-a01e-dcf469014df1.jpg', alt: 'Unha decorada 5' },
  { type: 'url', url: 'https://i.postimg.cc/qRCZB31g/d7946088-4316-4629-9666-5c5bb0e402ff.jpg', alt: 'Unha decorada 6' },
];

function toPublic(entry) {
  return { id: entry.url, src: entry.url, alt: entry.alt || 'Unha decorada' };
}

module.exports = async (req, res) => {
  try {
    const saved = await store.getConfig('gallery');
    // Lista guardada vazia = ela apagou todas as fotos: respeita.
    const list = Array.isArray(saved) ? saved : DEFAULT_GALLERY;
    res.setHeader('Cache-Control', 'no-cache');
    return res.status(200).json({ ok: true, photos: list.map(toPublic) });
  } catch (err) {
    console.error('gallery error', err);
    // Nunca quebra a página: se algo der errado, devolve as fotos padrão.
    return res.status(200).json({ ok: true, photos: DEFAULT_GALLERY.map(toPublic) });
  }
};
