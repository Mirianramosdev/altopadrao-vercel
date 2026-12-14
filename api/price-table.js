// GET /api/price-table
// Devolve a foto da tabela de valores que aparece no site, logo
// abaixo do formulário de agendamento:
//   { ok: true, image: "<url>" }  -> mostra essa foto
//   { ok: true, image: null }     -> ela removeu a foto: não mostra nada
//
// A escolha fica no Vercel Blob (config/price-table.json): { url } com
// a foto atual (enviada pela área dela) ou { url: null } quando ela
// remove. Se ainda não houver nada guardado, devolve a foto que já
// estava no site — nada muda visualmente até ela trocar ou remover.
const store = require('./_store');

// Foto da tabela que já estava no site.
// ATENÇÃO: esta URL também existe em admin.js (é o ponto de partida
// quando ela troca/remove a foto antes da primeira gravação) e como
// src inicial da imagem em public/index.html. Se mudar aqui, mude lá
// também.
const DEFAULT_PRICE_TABLE =
  'https://i.postimg.cc/dVXPdBns/tabela-atualizada.jpg';

module.exports = async (req, res) => {
  try {
    const saved = await store.getConfig('price-table');
    // Sem nada guardado = foto padrão; { url: null } = removida.
    const image =
      saved && typeof saved === 'object' ? saved.url || null : DEFAULT_PRICE_TABLE;
    res.setHeader('Cache-Control', 'no-cache');
    return res.status(200).json({ ok: true, image });
  } catch (err) {
    console.error('price-table error', err);
    // Nunca quebra a página: se algo der errado, devolve a foto padrão
    // (a página também mantém a foto que já está escrita nela).
    return res.status(200).json({ ok: true, image: DEFAULT_PRICE_TABLE });
  }
};
