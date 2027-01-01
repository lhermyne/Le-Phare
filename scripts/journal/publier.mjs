import assert from 'node:assert/strict';
import {appendFileSync, readFileSync, writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {slot} from './flux.mjs';
import {assemble} from './edition.mjs';
import {measurePage, WORDS_PER_MINUTE} from '../../site/lecture.mjs';

function read(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

function write(path, value) {
  writeFileSync(path, JSON.stringify(value, null, 2) + '\n');
}

/** @param {object} reading Décompte de la page affichée, toutes éditions réunies. */
export function report(reading) {
  const lines = [
    '### Temps de lecture du Phare',
    '',
    'Page complète à ' + WORDS_PER_MINUTE + ' mots/min.',
    '- Visible : ' + reading.core + ' min (' + reading.visibleWords + ' mots)',
    '- Avec détails : ' + reading.full + ' min (' + reading.totalWords + ' mots)'
  ];

  if (reading.visibleWords < WORDS_PER_MINUTE * 8) {
    const missing = WORDS_PER_MINUTE * 8 - reading.visibleWords;
    const message = 'Lecture sous 8 minutes. Déficit en mots visibles avant arrondi : ' + missing + '.';
    console.warn('::warning::' + message);
    lines.push('', '> [!WARNING]', '> ' + message);
  }

  if (reading.visibleWords > WORDS_PER_MINUTE * 16 || reading.totalWords > WORDS_PER_MINUTE * 32) {
    const message = 'Durée de lecture dépassée : ' + reading.visibleWords + ' mots visibles sur 3 520, '
      + reading.totalWords + ' avec détails sur 7 040.';
    console.warn('::warning::' + message);
    lines.push('', '> [!WARNING]', '> ' + message);
  }

  const summary = lines.join('\n') + '\n';
  console.log(summary);
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
  }
  return summary;
}

/**
 * @param {object} options
 * @param {number} [options.now] Horloge de contrôle pour les essais hors ligne.
 * @param {boolean} [options.manual] Relance depuis le workflow GitHub.
 */
export function publish({now = Date.now(), manual = false} = {}) {
  const draft = read('redaction/envoi.json');
  assert([8, 20].includes(draft.edition), 'Édition attendue : 8 ou 20');
  const morning = draft.edition === 8;
  const file = morning ? 'site/update.json' : 'site/brief.json';
  const base = read('site/brief.json');
  const update = read('site/update.json');
  const old = morning ? update : base;
  const same = old.date === draft.date && old.edition === draft.edition;

  // Une relance récupère la page existante même après rotation des numéros du fil.
  if (manual && same) {
    console.log('Redéploiement des fichiers publiés, sans recomposition.');
    report(measurePage(base, update));
    return {file, redeploy: true};
  }

  const input = read('data/sources.json');
  assert.equal(draft.date, input.date, 'Date différente de sources.json');
  assert.equal(draft.edition, input.edition, 'Édition différente de sources.json');

  const current = slot(now);
  assert.equal(draft.date, current.date, 'Jour périmé');
  assert.equal(draft.edition, current.edition, 'Créneau périmé');
  assert(!same, 'Édition déjà publiée');
  assert(!old.date || old.date < current.date, 'Une édition plus récente est en ligne');
  assert(morning || !update.date || update.date <= draft.date, 'Complément plus récent en ligne');

  const result = assemble(input, draft, base);
  const reading = morning ? measurePage(base, result) : measurePage(result);
  report(reading);
  write(file, result);

  if (!morning) {
    write('site/update.json', {});
  }
  return {file, redeploy: false};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = publish({manual: process.env.GITHUB_EVENT_NAME === 'workflow_dispatch'});

  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, 'redeploy=' + result.redeploy + '\n');
  }
}
