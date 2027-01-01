import {articleHtml, articleKey, indexPhoto} from './illustrer.mjs';
import {postPhoto, imageCandidates, articleImageUrl, httpsUrl} from '../../site/photo-article.mjs';

const publisher = 'https://www.leparisien.fr';

/** Lire les fiches publiques du média, sans exécuter le JavaScript de la page. */
export function frontImages(html) {
  const photos = new Map();
  const block = html.match(/\bFusion\.contentCache\s*=\s*(\{[\s\S]*?\})\s*;\s*Fusion\./);
  if (!block) return photos;

  const queue = [JSON.parse(block[1])];
  let limit = 80000;
  while (queue.length && --limit > 0) {
    const record = queue.pop();
    if (!record || typeof record !== 'object') continue;
    const image = record.promo_items?.basic;
    if (typeof record.canonical_url === 'string' && image?.url && !(image.width < 320)) {
      const article = httpsUrl(record.canonical_url, publisher);
      const src = articleImageUrl(image.url);
      if (article && src && new URL(article).origin === publisher &&
          new URL(src).hostname.endsWith('.images.arcpublishing.com') &&
          new URL(src).pathname.startsWith('/leparisien/')) {
        photos.set(articleKey(article), {src, alt: image.caption || ''});
      }
    }
    for (const value of Object.values(record)) {
      if (value && typeof value === 'object') queue.push(value);
    }
  }
  return photos;
}

/** Une requête par adresse et par édition, y compris en cas de demandes simultanées. */
function memoize(load) {
  const responses = new Map();
  return key => {
    if (!responses.has(key)) responses.set(key, load(key));
    return responses.get(key);
  };
}

/** Les passes sont partagées entre tous les sujets. Le tirage est fourni par l'appelant. */
export async function searchEdition(topics, {prepare, save, recover, publish, deadline,
  supplements = {}, page = articleHtml, index = indexPhoto, concurrency = 5}) {
  const signal = AbortSignal.timeout(Math.max(1, deadline - Date.now()));
  const active = () => !signal.aborted && Date.now() < deadline;
  const missing = new Set(topics);
  const articles = new Map();
  const posts = new Map();
  const additions = new Map();
  const choices = new Map();
  const retry = new Set();
  const counts = {};

  for (const topic of topics) {
    const links = new Map();
    for (const source of topic.sources || []) {
      if (source.kind === 'article' && httpsUrl(source.url)) links.set(source.url, source);
    }
    articles.set(topic, [...links.values()]);
    const pictures = (topic.sources || []).filter(source => source.kind === 'post' &&
      /^https:\/\/x\.com\/[\w]{1,15}\/status\/\d+$/.test(source.url) && postPhoto(source.photo));
    posts.set(topic, pictures);
    const extra = [];
    for (const source of topic.sources || []) {
      const credit = supplements[source.url];
      if (postPhoto(credit?.photo) && /^https:\/\/x\.com\/\w{1,15}\/status\/\d+$/.test(credit.url)) {
        extra.push({...source, credit, photo:credit.photo});
      }
    }
    additions.set(topic, extra);
  }

  const used = new Map();
  const attempt = memoize(async url => {
    try {
      const article = await page(url, 'text/html', 2_000_000, signal);
      return imageCandidates(article.html, article.url).slice(0, 4);
    } catch (error) {
      // Une interdiction permanente ne justifie pas de solliciter de nouveau la page.
      if (!error.status || error.status >= 500 || error.status === 408) retry.add(url);
      console.warn('Article', new URL(url).hostname, error.message);
      return [];
    }
  });
  const archive = memoize(url => recover(url, signal).catch(() => null));
  const front = memoize(async host => {
    try {
      const result = await page(host + '/', 'text/html', 3_000_000, signal);
      if (new URL(result.url).origin !== host) return new Map();
      return frontImages(result.html);
    } catch (error) {
      console.warn('Accueil public', new URL(host).hostname, error.message);
      return new Map();
    }
  });

  async function processTopic(topic, candidates, cacheOnly, sources) {
    let spare;
    for (const source of sources.get(topic)) {
      if (!active()) break;
      if (cacheOnly) {
        const previous = await archive(source.url);
        if (previous?.name) return {...previous, source};
        if (previous?.bytes && !spare) spare = {...previous, source};
        continue;
      }
      const options = await candidates(source.url, source);
      for (const photo of options) {
        if (!active() || !photo?.src) break;
        if (!used.has(photo.src)) {
          used.set(photo.src, prepare(photo, signal).catch(error => {
            console.warn('Visuel', new URL(photo.src).hostname, error.message);
            return null;
          }));
        }
        const result = await used.get(photo.src);
        if (!result) continue;
        if (result.name) return {...result, source};
        if (!spare) spare = {...result, source};
        break;
      }
    }
    if (spare && active()) return save(spare);
    return null;
  }

  async function pass(label, candidates, cacheOnly = false, sources = articles) {
    if (!missing.size || !active()) return;
    const queue = [...missing];
    const initial = queue.length;
    async function worker() {
      while (queue.length && active()) {
        const item = queue.shift();
        let result;
        try {
          result = await processTopic(item, candidates, cacheOnly, sources);
        } catch (error) {
          console.warn(label, item.id, error.message);
        }
        if (!result?.name) continue;
        publish(item, result);
        missing.delete(item);
      }
    }
    await Promise.all(Array.from({length: Math.min(concurrency,initial)},worker));
    counts[label] = initial - missing.size;
    console.log(label, ':', counts[label], 'sur', initial, 'sujets à illustrer.');
  }

  if (Object.keys(supplements).length) {
    // Pendant le rattrapage, conserver les tirages publiés avant toute recherche réseau.
    await pass('Articles déjà illustrés', null, true);
    await pass('Posts déjà illustrés', null, true, posts);
    await pass('Photo retrouvée', (url, source) => [{src:source.photo, alt:''}], false, additions);
  }
  // Un média peut publier la photo sur son CDN tout en refusant la lecture de l’article.
  if (topics.some(topic => articles.get(topic).some(source => source.photo))) {
    await pass('Photo indiquée par la rédaction', (url, source) => {
      const src = articleImageUrl(source.photo);
      return src ? [{src, alt:''}] : [];
    });
  }
  await pass('Article', async url => {
    const photos = await attempt(url);
    choices.set(url, photos.slice(1));
    return photos.slice(0, 1);
  });
  await pass('Autres visuels de la page', url => choices.get(url) || []);
  await pass('Plan des actualités', async url => [await index(url, signal)]);
  await pass('Accueil du média', async url => {
    if (new URL(url).origin !== publisher) return [];
    return [(await front(publisher)).get(articleKey(url))];
  });
  await pass('Catalogue précédent', null, true);
  await pass('Photo du post cité', (url, source) => [{src:source.photo, alt:''}], false, posts);
  await pass('Tirage précédent du post cité', null, true, posts);
  if (retry.size) {
    const retryPage = memoize(async url => {
      const result = await page(url, 'text/html', 2_000_000, signal);
      return imageCandidates(result.html, result.url).slice(0, 2);
    });
    await pass('Nouvel essai réseau', url => retry.has(url) ? retryPage(url).catch(() => []) : []);
  }
  return {missing: [...missing], counts};
}
