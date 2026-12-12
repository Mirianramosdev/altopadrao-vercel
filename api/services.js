// GET /api/services
// Devolve a lista de procedimentos do site:
//   { ok: true, services: [{ id, name, price, label }, ...] }
// A lista fica guardada no Vercel Blob (config/services.json) e a Raíssa edita
// na área dela (admin.html). Se ainda não houver lista guardada, devolve
// a lista padrão: os procedimentos que já estavam no site.
// label é o texto que aparece no site e vai na mensagem do WhatsApp:
// com valor "Nome (R$85,00)", sem valor só "Nome".
const store = require('./_store');

// Lista padrão: os 17 procedimentos que já estavam no site, na mesma
// ordem, com os mesmos nomes e valores. price vazio = o site mostra só
// o nome do procedimento, sem valor.
const DEFAULT_SERVICES = [
  { id: 'manicure', name: 'Manicure', price: '' },
  { id: 'pedicure', name: 'Pedicure', price: '' },
  { id: 'alongamento-de-unhas', name: 'Alongamento de Unhas', price: '' },
  { id: 'decoracao', name: 'Decoração', price: '' },
  { id: 'manutencao-simples', name: 'Manutenção Simples', price: '85,00' },
  { id: 'manutencao-decorada', name: 'Manutenção Decorada', price: '90,00' },
  { id: 'postica-realista', name: 'Postiça Realista', price: '55,00' },
  { id: 'soft-gel', name: 'Soft Gel', price: '90,00' },
  { id: 'remocao', name: 'Remoção', price: '30,00' },
  { id: 'reconstrucao-unhas-pe', name: 'Reconstrução de unhas do pé', price: '' },
  { id: 'esmaltacao-gel-pe', name: 'Esmaltação em Gel Pé', price: '60,00' },
  { id: 'blindagem', name: 'Blindagem', price: '70,00' },
  { id: 'esmaltacao-gel-mao', name: 'Esmaltação em Gel Mão', price: '55,00' },
  { id: 'banho-de-gel', name: 'Banho de gel', price: '80,00' },
  { id: 'tecnica-hibrida', name: 'Técnica Híbrida', price: '180,00' },
  { id: 'spa-dos-pes', name: 'SPA Dos Pés', price: '45,00' },
  { id: 'cutilagem-esmaltacao-pe', name: 'Cutilagem e Esmaltação Pé', price: '25,00' },
];

function withLabel(service) {
  const price = service.price || '';
  return {
    id: service.id,
    name: service.name,
    price,
    label: price ? `${service.name} (R$${price})` : service.name,
  };
}

module.exports = async (req, res) => {
  try {
    const saved = await store.getConfig('services');
    const list = Array.isArray(saved) && saved.length ? saved : DEFAULT_SERVICES;
    res.setHeader('Cache-Control', 'no-cache');
    return res.status(200).json({ ok: true, services: list.map(withLabel) });
  } catch (err) {
    console.error('services error', err);
    // Nunca quebra a página: se algo der errado, devolve a lista padrão.
    return res.status(200).json({ ok: true, services: DEFAULT_SERVICES.map(withLabel) });
  }
};
