import assert from 'node:assert/strict';
import {formatParis, findLastParisHour} from '../../collecte/lib/paris-time.mjs';

/**
 * @typedef {object} Entry
 * @property {number} number
 * @property {number[]} aliases
 * @property {number} source_count
 * @property {{account:string, published_at:string, url:string}[]} posts
 * @property {{media:string, title:string, url:string}[]} articles
 *
 * @typedef {object} SourceFile
 * @property {string} date
 * @property {8|20} edition
 * @property {string} period_start
 * @property {string} period_end
 * @property {string} generated_at
 * @property {string} coverage
 * @property {number} post_count
 * @property {Entry[]} entries
 */

/** @param {SourceFile} file Instantané fourni par la collecte. */
export function metadata(file) {
  assert([8, 20].includes(file.edition), 'Édition de sources.json invalide');
  const start = Date.parse(file.period_start);
  const end = Date.parse(file.period_end);
  const closing = formatParis(file.period_end);
  const hour = String(file.edition).padStart(2, '0');

  assert.equal(closing, file.date + ' ' + hour + ':00', 'Bouclage incohérent dans sources.json');
  assert(start < end, 'Période invalide dans sources.json');
  assert(Number.isInteger(file.post_count) && file.post_count > 0, 'Aucun post analysé');

  const morning = file.edition === 8;
  const meta = {
    date: file.date,
    edition: file.edition,
    generatedAt: new Date(end).toISOString(),
    windowHours: (end - start) / 3600000,
    postsAnalysed: file.post_count,
    period: morning ? 'La nuit de 20 h à 8 h' : 'Les dernières 24 heures',
    alert: file.coverage,
    lastCollection: formatParis(file.generated_at)
  };

  if (morning) {
    meta.baseDate = formatParis(file.period_start).slice(0, 10);
  }
  return meta;
}

/** @param {Entry[]} entries */
export function indexPosts(entries) {
  const index = new Map();

  for (const entry of entries) {
    const numbers = [entry.number, ...(entry.aliases ?? [])];
    for (const number of numbers) {
      assert(Number.isSafeInteger(number), 'Numéro incorrect dans sources.json');
      assert(!index.has(number) || index.get(number) === entry, 'Numéro ambigu : ' + number);
      index.set(number, entry);
    }
  }
  return index;
}

/** @param {number} now Instant courant en millisecondes UTC. */
export function slot(now = Date.now()) {
  const end = findLastParisHour(new Date(now), [8, 20]);
  const stamp = formatParis(end.toISOString());

  return {
    date: stamp.slice(0, 10),
    edition: Number(stamp.slice(11, 13))
  };
}
