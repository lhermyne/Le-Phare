function decode(value) {
  const named = {amp:'&', quot:'"', apos:"'", lt:'<', gt:'>', nbsp:' '};
  return value.replace(/&(#x[\da-f]+|#\d+|amp|quot|apos|lt|gt|nbsp);/gi, (all, key) => {
    if (!key.startsWith('#')) return named[key.toLowerCase()];
    const number = key[1].toLowerCase() === 'x' ? parseInt(key.slice(2), 16) : Number(key.slice(1));
    return number > 0 && number <= 0x10ffff ? String.fromCodePoint(number) : '';
  });
}

export function httpsUrl(value, base) {
  try {
    const url = new URL(value, base);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : '';
  } catch { return ''; }
}

function attributes(tag) {
  const pairs = tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g);
  return Object.fromEntries([...pairs].map(m => [m[1].toLowerCase(), decode(m[2] ?? m[3] ?? m[4])]));
}

/** Ignore les adresses factices et les habillages du média. */
export function articleImageUrl(value, base) {
  if (typeof value !== 'string' || !value.trim() || /^(?:#|\?)/.test(value.trim())) return '';
  const src = httpsUrl(value.trim(), base);
  if (!src) return '';
  const path = new URL(src).pathname;
  if (/(?:^|\/)(?:null|undefined|none|false)\/?$|logo|placeholder|sprite|avatar|favicon|wp-content\/plugins\/|wp-includes\/|gravatar|blank\.gif|default[-_]image|pixel\.gif|\.svg$/i.test(path)) return '';
  return src;
}

/** Ne lire que l’image de l’article, jamais celle de l’éditeur ou d’une recommandation. */
function* structuredImages(html) {
  for (const block of html.matchAll(/<script\b([^>]{0,1500})>([\s\S]*?)<\/script\s*>/gi)) {
    if (!/\bapplication\/ld\+json\b/i.test(block[1]) || block[2].length > 500000) continue;
    let data;
    try {
      data = JSON.parse(block[2]);
    } catch {
      continue;
    }
    const nodes = [data].flat().filter(Boolean).flatMap(item => item['@graph'] || item);
    const byId = new Map(nodes.filter(item => item?.['@id']).map(item => [item['@id'], item]));
    for (const item of nodes) {
      const types = [item?.['@type']].flat().map(t => String(t).split('/').pop());
      const article = types.some(t => /^(?:\w*Article|BlogPosting|LiveBlogPosting|Report|NewsStory)$/i.test(t));
      const primary = item?.primaryImageOfPage;
      if (!article && !primary) continue;
      for (const ref of [primary, article && item.image].flat().filter(Boolean)) {
        const image = byId.get(ref['@id'] || ref) || ref;
        const src = typeof image === 'string' ? image : image.contentUrl || image.url;
        yield {src, width:image.width, alt:image.caption || ''};
      }
    }
  }
}

/** Les candidats restent dans l’ordre de préférence du média. */
export function imageCandidates(html, pageUrl) {
  const photos = new Map();
  function add(src, alt = '', width = 0) {
    if (photos.size >= 10 || Number(width) > 0 && Number(width) < 320) return;
    const address = articleImageUrl(src, pageUrl);
    if (address && !photos.has(address)) {
      photos.set(address, {src:address, alt:typeof alt === 'string' ? alt.trim() : ''});
    }
  }

  const tags = html.match(/<(?:meta|link)\b(?:[^"'<>]|"[^"]*"|'[^']*')*>/gi) || [];
  const social = [];
  const links = [];
  for (const tag of tags) {
    const attr = attributes(tag);
    const name = (attr.property || attr.name || attr.itemprop || '').trim().toLowerCase();
    if (/^(?:og:image(?::(?:secure_url|url))?|twitter:image(?::src)?|image)$/.test(name)) {
      social.push({name, src:attr.content});
    } else if (name.startsWith('og:image:') || name === 'twitter:image:alt') {
      const previous = social.at(-1);
      if (previous) previous[name.split(':').at(-1)] = attr.content;
    }
    if (attr.rel?.toLowerCase() === 'image_src') links.push(attr.href);
  }
  const rank = key => key === 'og:image:secure_url' ? 0 : key.startsWith('og:') ? 1 : key.startsWith('twitter:') ? 2 : 3;
  for (const item of social.sort((a,b) => rank(a.name) - rank(b.name))) {
    add(item.src, item.alt, item.width);
  }
  for (const item of structuredImages(html)) add(item.src, item.alt, item.width);
  for (const url of links) add(url);

  // Uniquement la première figure du corps éditorial pour éviter les portraits et publicités annexes.
  const body = html.match(/<article\b[^>]*>([\s\S]*?)<\/article\s*>/i)?.[1];
  const figure = body?.match(/<figure\b[^>]*>([\s\S]*?)<\/figure\s*>/i)?.[1];
  const tag = figure?.match(/<img\b(?:[^"'<>]|"[^"]*"|'[^']*')*>/i)?.[0];
  if (tag) {
    const img = attributes(tag);
    const variants = (img['data-srcset'] || img.srcset || '').split(',')
      .map(entry => entry.trim().split(/\s+/)).filter(([,w]) => /^\d+w$/.test(w))
      .sort((a,b) => parseInt(b[1],10) - parseInt(a[1],10));
    if (variants.length) add(variants[0][0],img.alt,parseInt(variants[0][1],10));
    add(img['data-src'] || img['data-original'] || img.src, img.alt, img.width);
  }
  return [...photos.values()];
}

export function imageMetadata(html, pageUrl) {
  return imageCandidates(html, pageUrl)[0] || null;
}

/** Lecture anonyme des seuls articles cités, si le média autorise le navigateur. */
async function readMedia(url, type, limit, signal) {
  const response = await fetch(url, {
    mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer',
    cache: 'no-cache', signal
  });
  const mime = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  if (!response.ok || !httpsUrl(response.url) || !type.test(mime) ||
      Number(response.headers.get('content-length')) > limit) {
    await response.body?.cancel();
    throw new Error('Média non exploitable');
  }

  let length = 0;
  const reader = response.body.getReader();
  const chunks = [];
  while (true) {
    const {done, value} = await reader.read();
    if (done) break;
    length += value.length;
    if (length > limit) {
      await reader.cancel();
      throw new Error('Média trop volumineux');
    }
    chunks.push(value);
  }
  return new Blob(chunks, {type: mime});
}

/** @returns {Promise<Blob|null>} Photo originale à imprimer sur la carte. */
export async function findPhoto(url, signal) {
  if (!httpsUrl(url)) return null;
  const page = await readMedia(url, /^text\/html$/, 2_000_000, signal);
  for (const photo of imageCandidates(await page.text(), url).slice(0, 3)) {
    if (signal?.aborted) break;
    const image = await linkedPhoto(photo.src, signal).catch(() => null);
    if (image) return image;
  }
  return null;
}

/** Une entrée du catalogue est un lien HTTPS ou le nom d’un tirage de secours. */
export function photoPath(value) {
  if (typeof value !== 'string') return '';
  if (/^[a-f0-9]{24}\.webp$/.test(value)) return './photos/' + value;
  return httpsUrl(value);
}

/** Lecture directe par adresse connue, sans téléverser le fichier. */
export function linkedPhoto(url, signal) {
  return readMedia(url, /^image\/(jpeg|png|webp|avif|gif)$/, 12_000_000, signal);
}

/** URL d’une photo native, jamais l’avatar ou l’aperçu d’une vidéo. */
export function postPhoto(value) {
  return typeof value === 'string' && /^https:\/\/pbs\.twimg\.com\/media\/[A-Za-z0-9_-]+\.(?:jpeg|jpg|webp|png)$/i.test(value)
    ? value : '';
}
