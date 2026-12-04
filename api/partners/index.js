import { json } from '../_lib/db.js';
import { listPublicCategories, listPublicPartners, getHomeCarousels } from '../_lib/parceiros.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return json(res, 405, { error: 'Método não permitido.' });
  }

  try {
    // Status de contratos/campanhas/pagamentos são atualizados pelo cron diário
    // (/api/partners/jobs/tick) e pelo admin, não mais a cada visita pública.
    const view = String(req.query?.view || '');
    const [categories, partners] = await Promise.all([
      listPublicCategories(),
      view === 'home'
        ? Promise.resolve(null)
        : listPublicPartners({
            categoria: req.query?.categoria || req.query?.category,
            q: req.query?.q || req.query?.busca,
          }),
    ]);

    if (view === 'home') {
      const home = await getHomeCarousels();
      res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=600, stale-while-revalidate=3600');
      return json(res, 200, { categories, home });
    }

    res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300, stale-while-revalidate=3600');
    return json(res, 200, { categories, partners });
  } catch (err) {
    console.error('partners list', err);
    return json(res, 500, { error: 'Não foi possível carregar os parceiros.' });
  }
}
