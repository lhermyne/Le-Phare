import {httpsUrl, imageMetadata} from '../../site/photo-article.mjs';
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

export async function articleHtml(url) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(8000),
    headers: {'User-Agent':'LeBrief/1.0 (+https://lhermyne.github.io/Le-Phare/)', Accept:'text/html'}
  });
  if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) {
    await response.body?.cancel();
    throw new Error('Article indisponible (HTTP ' + response.status + ')');
  }
  const chunks = [];
  let length = 0;
  for await (const chunk of response.body) {
    length += chunk.length;
    if (length > 2_000_000) throw new Error('Page trop volumineuse');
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

export async function downloadPhoto(url) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(10000),
    headers: {Origin: origin, Accept: 'image/jpeg,image/png,image/webp,image/gif'}
  });
  if (!response.ok || !httpsUrl(response.url) ||
      !/^image\/(jpeg|png|webp|avif|gif)(?:;|$)/i.test(response.headers.get('content-type') || '')) {
    await response.body?.cancel();
    throw new Error('Photo indisponible (HTTP ' + response.status + ')');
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
        const page = await articleHtml(source.url);
        const image = imageMetadata(page.html, page.url);
        if (!image) continue;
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

