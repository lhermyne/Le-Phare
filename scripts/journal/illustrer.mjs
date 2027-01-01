import {postPhoto, httpsUrl, imageMetadata, imageCandidates, articleImageUrl} from '../../site/photo-article.mjs';
export {imageMetadata};
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

const read = file => JSON.parse(readFileSync(file, 'utf8'));
const output = 'site/une.json';

export function leadForEdition(base, update) {
  const morning = update.baseDate === base.date && update.edition === 8;
  const news = morning ? update.sections.flatMap(section => section.topics) : [];
  const topic = news.find(item => item.id === update.essential?.[0]?.ref)
    || news[0] || base.sections.flatMap(section => section.topics)[0];
  return {topic, date: morning ? update.date : base.date, edition: morning ? 8 : base.edition};
}

export async function articleHtml(url, accept = 'text/html', limit = 2_000_000, signal) {
  const response = await fetch(url, {
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(8000)]) : AbortSignal.timeout(8000),
    headers: {'User-Agent':'LeBrief/1.0 (+https://lhermyne.github.io/Le-Phare/)', Accept:accept}
  });
  const mime = response.headers.get('content-type') || '';
  if (!response.ok || !httpsUrl(response.url) ||
      (accept === 'text/html' ? !mime.includes('text/html') : !/xml|text\/plain/i.test(mime))) {
    await response.body?.cancel();
    const error = new Error('Article indisponible (HTTP ' + response.status + ')');
    error.status = response.status;
    throw error;
  }
  const chunks = [];
  let length = 0;
  for await (const chunk of response.body) {
    length += chunk.length;
    if (length > limit) {
      // Sur une page lourde, la tête HTML peut déjà suffire.
      if (accept === 'text/html' && /<\/head\s*>/i.test(Buffer.concat(chunks).toString('utf8'))) break;
      throw new Error('Page trop volumineuse');
    }
    chunks.push(chunk);
  }
  return {html: Buffer.concat(chunks).toString('utf8'), url: response.url};
}

export const origin = 'https://lhermyne.github.io';

/** Une adresse seule doit aussi permettre le dessin sur la carte. */
export function directPhoto(response) {
  const allowed = response.headers.get('access-control-allow-origin');
  return allowed === '*' || allowed === origin;
}

export async function downloadPhoto(url, signal) {
  const response = await fetch(url, {
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(10000)]) : AbortSignal.timeout(10000),
    headers: {Origin: origin, Accept: 'image/jpeg,image/png,image/webp,image/gif'}
  });
  if (!response.ok || !httpsUrl(response.url) ||
      !/^image\/(jpeg|png|webp|avif|gif)(?:;|$)/i.test(response.headers.get('content-type') || '')) {
    await response.body?.cancel();
    const error = new Error('Photo indisponible (HTTP ' + response.status + ')');
    error.status = response.status;
    throw error;
  }

  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > 12_000_000) throw new Error('Photo trop volumineuse');
    chunks.push(chunk);
  }
  return {bytes: Buffer.concat(chunks), direct: directPhoto(response)};
}

// Les plans d’actualités publics sont mutualisés par média pour toute l’édition.
const indexes = new Map();

function xmlText(value) {
  return value.trim().replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/, '$1').replaceAll('&amp;', '&');
}

export function articleKey(address) {
  const url = new URL(address);
  url.hash = '';
  for (const key of [...url.searchParams.keys()]) {
    if (/^utm_|^(fbclid|gclid)$/i.test(key)) url.searchParams.delete(key);
  }
  return url.href;
}

/** Correspondance exacte entre une page et la photo indiquée par son éditeur. */
export function newsImages(xml, publisher) {
  const photos = new Map();
  for (const entry of xml.split(/<url(?:\s[^>]*)?>/i).slice(1)) {
    const block = entry.split(/<\/url\s*>/i, 1)[0];
    const loc = block.match(/<loc>([\s\S]*?)<\/loc>/i)?.[1];
    const picture = block.match(/<image:loc>([\s\S]*?)<\/image:loc>/i)?.[1];
    if (!loc || !picture) continue;
    const href = httpsUrl(xmlText(loc));
    const src = articleImageUrl(xmlText(picture));
    if (!href || !src || new URL(href).origin !== publisher || new URL(src).origin !== publisher) continue;
    const alt = block.match(/<image:caption>([\s\S]*?)<\/image:caption>/i)?.[1];
    photos.set(articleKey(href), {src, alt:alt ? xmlText(alt) : ''});
  }
  return photos;
}

async function publicIndex(publisher, signal) {
  const robots = await articleHtml(publisher + '/robots.txt', 'text/plain', 256_000, signal);
  if (new URL(robots.url).origin !== publisher) return new Map();
  const urls = [...robots.html.matchAll(/^\s*Sitemap:[ \t]*(https:\/\/[^\s]+)/gim)].map(m => m[1]);
  const plan = urls.find(url => httpsUrl(url) && new URL(url).origin === publisher &&
    /news|actu(?:alite)?s?/i.test(new URL(url).pathname) && !/index/i.test(new URL(url).pathname));
  if (!plan) return new Map();
  const xml = await articleHtml(plan, 'application/xml,text/xml', 3_000_000, signal);
  if (new URL(xml.url).origin !== publisher) return new Map();
  return newsImages(xml.html, publisher);
}

export async function indexPhoto(url, signal) {
  const publisher = new URL(url).origin;
  if (!indexes.has(publisher)) {
    indexes.set(publisher, publicIndex(publisher, signal).catch(error => {
      console.warn('Plan public', new URL(url).hostname, error.message);
      return new Map();
    }));
  }
  return (await indexes.get(publisher)).get(articleKey(url));
}

/** On passe au candidat suivant si le média a publié un lien mort ou un faux visuel. */
export async function choosePhoto(url, load) {
  let failure;
  const tried = new Set();
  try {
    const page = await articleHtml(url);
    const choices = imageCandidates(page.html, page.url);
    for (const photo of choices.slice(0, 4)) {
      tried.add(photo.src);
      try {
        return await load(photo);
      } catch (error) {
        failure = error;
      }
    }
  } catch (error) {
    failure = error;
  }
  const spare = await indexPhoto(url);
  if (spare && !tried.has(spare.src)) {
    const result = await load(spare);
    console.log('Illustration du plan public :', new URL(url).hostname);
    return result;
  }
  throw failure || new Error('Aucune illustration déclarée pour cet article');
}

/** Après le nettoyage des tirages, conserver uniquement un lien exploitable par le navigateur. */
export async function directLead(lead, record, load = downloadPhoto) {
  const {topic, date, edition} = lead;
  if (!topic) return null;
  const candidates = new Map();
  const image = record?.image;
  if (record?.date === date && record.edition === edition && record.topicId === topic.id &&
      httpsUrl(image?.src) && topic.sources.some(source => source.url === image.sourceUrl)) {
    candidates.set(image.src, {sourceUrl:image.sourceUrl, source:image.source, alt:image.alt});
  }
  for (const source of topic.sources) {
    if (source.kind !== 'post' || !/^https:\/\/x\.com\/\w{1,15}\/status\/\d+$/.test(source.url)) continue;
    const src = postPhoto(source.photo);
    if (src && !candidates.has(src)) {
      candidates.set(src, {sourceUrl:source.url, source:source.label, alt:topic.title});
    }
  }
  const signal = AbortSignal.timeout(18000);
  for (const [src, credit] of candidates) {
    if (signal.aborted) break;
    try {
      const {direct, bytes} = await load(src, signal);
      if (direct && bytes.length) {
        return {date, edition, topicId:topic.id, image:{src, ...credit}};
      }
    } catch {
      // Passer au post cité suivant si le serveur ne répond plus.
    }
  }
  return null;
}

export async function updateImage() {
  const {topic, date, edition} = leadForEdition(read('site/brief.json'), read('site/update.json'));
  const result = {date, edition, topicId:topic?.id || '', image:null};
  const previous = existsSync(output) ? read(output) : null;
  if (topic) {
    // Conserver le lien de ce sujet si le média est temporairement inaccessible.
    if (previous?.date === date && previous.edition === edition && previous.topicId === topic.id
      && previous.image && topic.sources.some(source => source.url === previous.image.sourceUrl)) {
      const {print, ...link} = previous.image;
      result.image = link;
    }
    for (const source of topic.sources.filter(item => item.kind === 'article').slice(0, 3)) {
      try {
        const image = await choosePhoto(source.url, async candidate => {
          await downloadPhoto(candidate.src);
          return candidate;
        });
        result.image = {...image, alt:image.alt || topic.title, sourceUrl:source.url, source:source.label};
        console.log('Illustration distante trouvée pour', topic.id, 'dans', source.label);
        break;
      } catch {
        console.log('Illustration indisponible pour', topic.id, 'dans', source.label);
      }
    }
  }
  writeFileSync(output, JSON.stringify(result, null, 2) + '\n');
  if (!result.image) console.log('Aucune illustration exploitable, la une sera affichée sans photo.');
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await updateImage();

