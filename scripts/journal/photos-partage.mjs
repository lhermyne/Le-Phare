import {copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {leadForEdition, articleHtml, imageMetadata, downloadPhoto} from './illustrer.mjs';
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
  // Un tirage de secours peut avoir été préparé depuis un autre réseau.
  const backup = createHash('sha256').update(url).digest('hex').slice(0, 24) + '.webp';
  if (existsSync(folder + '/' + backup)) {
    return {name: backup};
  }

  const page = await articleHtml(url);
  const photo = imageMetadata(page.html, page.url);
  if (!photo) throw new Error('Aucune photo exploitable dans les métadonnées');

  const bytes = await downloadPhoto(photo.src);
  const name = createHash('sha256').update(bytes).digest('hex').slice(0, 24) + '.webp';
  const print = await develop(bytes, undefined, folder + '/' + name);
  return {name, print, photo};
}

/** Essaie les médias cités dans leur ordre de présentation. */
async function illustrate(topic) {
  for (const source of topic.sources || []) {
    if (Date.now() >= deadline) return false;
    if (source.kind !== 'article' || !source.url?.startsWith('https://')) continue;

    if (!attempts.has(source.url)) {
      attempts.set(source.url, prepare(source.url).catch(error => {
        console.warn(topic.id, source.url.split('/')[2], error.message);
        return null;
      }));
    }
    const result = await attempts.get(source.url);
    if (result) return {...result, source};
  }
  return false;
}

const base = read('brief');
const update = read('update');
const lead = leadForEdition(base, update);

/** Réutilise le tirage du partage si la première recherche de une a échoué. */
function completeLead(result) {
  const current = read('une');
  if (current.image?.print && current.topicId === lead.topic.id &&
      current.date === lead.date && current.edition === lead.edition) return;

  const {name, print, photo, source} = result;
  copyFileSync(folder + '/' + name, 'site/une.webp');
  const image = {...photo, print, sourceUrl: source.url, source: source.label};
  const record = {date: lead.date, edition: lead.edition, topicId: lead.topic.id, image};
  writeFileSync('site/une.json', JSON.stringify(record, null, 2));
}

const sections = [...base.sections];
if (update.edition === 8 && update.baseDate === base.date) {
  sections.unshift(...update.sections);
}

const queue = sections.flatMap(section => section.topics);
const total = queue.length;
let found = 0;
mkdirSync(folder, {recursive: true});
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
    if (result.print && topic.id === lead.topic?.id) completeLead(result);
  }
}

await Promise.all(Array.from({length: 5}, () => worker(false)));
if (missing.length && Date.now() < deadline) {
  attempts.clear();
  queue.push(...missing);
  await Promise.all(Array.from({length: 2}, () => worker(true)));
}
console.log('Photos de partage : ' + found + ' sujets illustrés sur ' + total);
