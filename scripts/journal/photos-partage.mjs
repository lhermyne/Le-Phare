import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {articleHtml, imageMetadata, downloadPhoto} from './illustrer.mjs';
import {develop} from './similigravure.mjs';

const folder = 'site/photos';
const catalog = new Map();
const attempts = new Map();
const deadline = Date.now() + 115000;

function read(name) {
  return JSON.parse(readFileSync('site/' + name + '.json', 'utf8'));
}

/** Prépare une photo locale, sans exposer le navigateur au serveur du média. */
async function prepare(url) {
  const page = await articleHtml(url);
  const photo = imageMetadata(page.html, page.url);
  if (!photo) return null;

  const bytes = await downloadPhoto(photo.src);
  const name = createHash('sha256').update(bytes).digest('hex').slice(0, 24) + '.webp';
  await develop(bytes, undefined, folder + '/' + name);
  catalog.set(url, name);
  writeFileSync(folder + '/index.json', JSON.stringify(Object.fromEntries(catalog)));
  return name;
}

/** Essaie les médias cités dans leur ordre de présentation. */
async function illustrate(topic) {
  for (const source of topic.sources || []) {
    if (Date.now() >= deadline) return false;
    if (source.kind !== 'article' || !source.url?.startsWith('https://')) continue;

    if (!attempts.has(source.url)) {
      attempts.set(source.url, prepare(source.url).catch(() => null));
    }
    if (await attempts.get(source.url)) return true;
  }
  return false;
}

const base = read('brief');
const update = read('update');
const sections = [...base.sections];
if (update.edition === 8 && update.baseDate === base.date) {
  sections.unshift(...update.sections);
}

const queue = sections.flatMap(section => section.topics);
const total = queue.length;
let found = 0;
mkdirSync(folder, {recursive: true});
writeFileSync(folder + '/index.json', '{}');

async function worker() {
  while (queue.length) {
    if (await illustrate(queue.shift())) found++;
  }
}

await Promise.all(Array.from({length: 5}, worker));
console.log('Photos de partage : ' + found + ' sujets illustrés sur ' + total);
