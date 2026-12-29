import {appendFileSync, mkdirSync, readdirSync, unlinkSync, readFileSync, writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {leadForEdition, choosePhoto, downloadPhoto, origin} from './illustrer.mjs';
import {develop} from './similigravure.mjs';

const folder = 'site/photos';
const catalog = new Map();
const attempts = new Map();
const written = new Map();
const deadline = Date.now() + 115000;

function read(name) {
  return JSON.parse(readFileSync('site/' + name + '.json', 'utf8'));
}

// Un secours de la dernière publication n'est réutilisé que pour une source encore citée.
async function previousCatalog() {
  const response = await fetch(origin + '/Le-Phare/photos/index.json', {
    signal: AbortSignal.timeout(4000)
  });
  return response.ok ? response.json() : {};
}

let previous;

async function prepare(photo) {
  const {bytes, direct} = await downloadPhoto(photo.src);
  const {default: sharp} = await import('sharp');
  const meta = await sharp(bytes, {limitInputPixels:32_000_000}).metadata();
  if (meta.width < 320 || meta.height < 100 || meta.pages > 1) {
    throw new Error('Photo trop petite ou animée');
  }
  if (direct) return {name: photo.src, photo};
  return {bytes, photo};
}

async function fallback({bytes, photo, source}) {
  const name = createHash('sha256').update(bytes).digest('hex').slice(0, 24) + '.webp';
  if (!written.has(name)) {
    written.set(name, develop(bytes, folder + '/' + name));
  }
  await written.get(name);
  return {name, photo, source};
}

async function recover(url) {
  previous ??= previousCatalog().catch(() => ({}));
  const name = (await previous)?.[url];
  // Le secours reste lié à la même adresse d’article et doit encore être lisible.
  if (typeof name === 'string' && name.startsWith('https://')) {
    return prepare({src:name});
  }
  if (!/^[a-f0-9]{24}\.webp$/.test(name)) return null;
  const {bytes} = await downloadPhoto(origin + '/Le-Phare/photos/' + name);
  writeFileSync(folder + '/' + name, bytes);
  return {name};
}

/** Essaie les médias cités dans leur ordre de présentation. */
async function illustrate(topic) {
  let spare = null;
  for (const source of topic.sources || []) {
    if (Date.now() >= deadline) break;
    if (source.kind !== 'article' || !source.url?.startsWith('https://')) continue;

    if (!attempts.has(source.url)) {
      attempts.set(source.url, choosePhoto(source.url, prepare).catch(error => {
        console.warn(topic.id, source.url.split('/')[2], error.message);
        return null;
      }));
    }
    const result = await attempts.get(source.url);
    if (result?.name) return {...result, source};
    if (result && !spare) spare = {...result, source};
  }

  if (spare) {
    try {
      return await fallback(spare);
    } catch (error) {
      console.warn(topic.id, error.message);
    }
  }
  for (const source of topic.sources || []) {
    if (source.kind !== 'article') continue;
    const saved = await recover(source.url).catch(() => null);
    if (saved?.name) return {...saved, source};
    if (saved?.bytes) {
      const print = await fallback({...saved, source}).catch(() => null);
      if (print) return print;
    }
  }
  return false;
}

const base = read('brief');
const update = read('update');
const lead = leadForEdition(base, update);

function completeLead({name, photo, source}) {
  const image = {...photo, sourceUrl: source.url, source: source.label};
  if (!name.startsWith('https:')) image.file = name;
  const record = {date: lead.date, edition: lead.edition, topicId: lead.topic.id, image};
  writeFileSync('site/une.json', JSON.stringify(record, null, 2));
}

const sections = [...base.sections];
if (update.edition === 8 && update.baseDate === base.date) {
  sections.unshift(...update.sections);
}

const published = new Date((lead.edition === 8 ? update : base).generatedAt).getTime();
const expired = !Number.isFinite(published) || Date.now() >= published + 24 * 60 * 60 * 1000;
const queue = expired ? [] : sections.flatMap(section => section.topics);
const cleanup = process.argv.includes('--nettoyage');
if (cleanup) {
  const deployed = expired && await previousCatalog();
  const hasFiles = Object.values(deployed || {}).some(name => /^[a-f0-9]{24}\.webp$/.test(name));
  appendFileSync(process.env.GITHUB_OUTPUT, 'publier=' + hasFiles + '\n');
  if (!hasFiles) process.exit(0);
}

const total = queue.length;
let found = 0;
// Chaque déploiement repart avec un catalogue vide.
mkdirSync(folder, {recursive: true});
for (const name of readdirSync(folder)) {
  if (/^[a-f0-9]{24}\.webp$/.test(name)) unlinkSync(folder + '/' + name);
}
writeFileSync(folder + '/index.json', '{}');

const missing = [];
async function worker(retry) {
  while (queue.length) {
    const topic = queue.shift();
    const result = await illustrate(topic);
    if (!result) {
      if (!retry) missing.push(topic);
      continue;
    }

    catalog.set(result.source.url, result.name);
    writeFileSync(folder + '/index.json', JSON.stringify(Object.fromEntries(catalog)));
    found++;
    if (topic.id === lead.topic?.id) completeLead(result);
  }
}

await Promise.all(Array.from({length: 5}, () => worker(false)));
if (missing.length && Date.now() < deadline) {
  attempts.clear();
  queue.push(...missing);
  await Promise.all(Array.from({length: 2}, () => worker(true)));
}
const unmatched = sections.flatMap(section => section.topics)
  .filter(t => !t.sources.some(s => catalog.has(s.url)));
if (!expired && unmatched.length) {
  console.log('Sujets sans photo :', unmatched.map(t => t.id).join(', '));
}
const remote = [...catalog.values()].filter(name => name.startsWith('https://')).length;
console.log('Photos de partage :', found, 'sur', total, 'sujets,', remote, 'liens directs et',
  catalog.size - remote, 'liens avec secours temporaire.');
