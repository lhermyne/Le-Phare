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

function decode(value) {
  const named = {amp:'&', quot:'"', apos:"'", lt:'<', gt:'>', nbsp:' '};
  return value.replace(/&(#x[\da-f]+|#\d+|amp|quot|apos|lt|gt|nbsp);/gi, (all, key) => {
    if (!key.startsWith('#')) return named[key.toLowerCase()];
    const number = key[1].toLowerCase() === 'x' ? parseInt(key.slice(2), 16) : Number(key.slice(1));
    return number > 0 && number <= 0x10ffff ? String.fromCodePoint(number) : '';
  });
}

function httpsUrl(value, base) {
  try {
    const url = new URL(value, base);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : '';
  } catch { return ''; }
}

export function imageMetadata(html, pageUrl) {
  const meta = new Map();
  for (const tag of html.match(/<meta\b(?:[^"'<>]|"[^"]*"|'[^']*')*>/gi) || []) {
    const attributes = Object.fromEntries([...tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)]
      .map(match => [match[1].toLowerCase(), decode(match[2] ?? match[3] ?? match[4])]));
    const name = (attributes.property || attributes.name || '').toLowerCase();
    if (!meta.has(name)) meta.set(name, attributes.content || '');
  }
  const src = httpsUrl(meta.get('og:image:secure_url') || meta.get('og:image') || meta.get('twitter:image') || '', pageUrl);
  if (!src || !meta.get('og:image') && !meta.get('og:image:secure_url') && !meta.get('twitter:image')) return null;
  if (/logo|placeholder|sprite|avatar/i.test(new URL(src).pathname)) return null;
  const width = Number(meta.get('og:image:width'));
  if (width && width < 320) return null;
  return {src, alt: meta.get('og:image:alt') || meta.get('twitter:image:alt') || ''};
}

async function articleHtml(url) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(8000),
    headers: {'User-Agent':'LeBrief/1.0 (+https://lhermyne.github.io/L-Hermyne-Actu/)', Accept:'text/html'}
  });
  if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) {
    await response.body?.cancel();
    throw new Error('Article indisponible');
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

async function availableImage(url) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(8000),
    headers: {Range:'bytes=0-1023', Accept:'image/*'}
  });
  await response.body?.cancel();
  return response.ok && /^image\/(jpeg|png|webp|avif|gif)(?:;|$)/i.test(response.headers.get('content-type') || '');
}

export async function updateImage() {
  const {topic, date, edition} = leadForEdition(read('site/brief.json'), read('site/update.json'));
  const result = {date, edition, topicId:topic?.id || '', image:null};
  if (topic) {
    // Conserver une photo déjà trouvée si le média devient temporairement inaccessible.
    if (existsSync(output)) {
      const previous = read(output);
      if (previous.date === date && previous.edition === edition && previous.topicId === topic.id
        && previous.image && topic.sources.some(source => source.url === previous.image.sourceUrl)) {
        result.image = previous.image;
      }
    }
    for (const source of topic.sources.filter(item => item.kind === 'article').slice(0, 3)) {
      try {
        const page = await articleHtml(source.url);
        const image = imageMetadata(page.html, page.url);
        if (!image || !await availableImage(image.src)) continue;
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

