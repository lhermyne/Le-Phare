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
  const photo = imageMetadata(await page.text(), url);
  if (!photo) return null;
  return linkedPhoto(photo.src, signal);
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
