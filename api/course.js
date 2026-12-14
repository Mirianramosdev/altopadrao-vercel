// GET /api/course
// Devolve o curso que aparece na parte "Cursos Disponíveis" do site:
//   { ok: true, course: { banner, nome, descricao, valor } }
// banner é a URL da imagem (ou null se ela removeu o banner); nome,
// descricao e valor são os textos que ela escreveu na área dela
// (vazios = não mostra). valor já vem formatado ("499,00") ou vazio.
//
// A escolha fica no Vercel Blob (config/course.json). Se ainda não
// houver nada guardado, devolve o banner que já estava no site, sem
// textos — nada muda visualmente até ela editar na área dela.
const store = require('./_store');

// Banner do curso que já estava no site.
// ATENÇÃO: esta URL também existe em admin.js (é o ponto de partida
// quando ela troca/remove o banner antes da primeira gravação) e como
// src inicial da imagem em public/index.html. Se mudar aqui, mude lá
// também.
const DEFAULT_COURSE_BANNER =
  'https://i.postimg.cc/26npnmcH/Curso-manicure-prospectar-clientes-moderno-branco-dourado-story-zip-1.png';

function courseToPublic(saved) {
  if (saved && typeof saved === 'object') {
    return {
      banner: saved.bannerUrl || null,
      nome: String(saved.nome || ''),
      descricao: String(saved.descricao || ''),
      valor: String(saved.valor || ''),
    };
  }
  return { banner: DEFAULT_COURSE_BANNER, nome: '', descricao: '', valor: '' };
}

module.exports = async (req, res) => {
  try {
    const saved = await store.getConfig('course');
    res.setHeader('Cache-Control', 'no-cache');
    return res.status(200).json({ ok: true, course: courseToPublic(saved) });
  } catch (err) {
    console.error('course error', err);
    // Nunca quebra a página: se algo der errado, devolve o banner
    // padrão (a página também mantém o que já está escrito nela).
    return res
      .status(200)
      .json({ ok: true, course: courseToPublic(null) });
  }
};
