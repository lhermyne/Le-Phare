import {postPhoto} from '../../site/photo-article.mjs';
import {regrouper} from '../../site/rubriques.mjs';
import assert from 'node:assert/strict';
import {indexPosts, metadata} from './flux.mjs';

/**
 * @typedef {object} References
 * @property {number[]} posts Numéros du fil, alias compris.
 * @property {{media:string, title?:string, url:string}[]} [articles]
 *
 * @typedef {object} Draft
 * @property {string} date
 * @property {8|20} edition
 * @property {{id:string, title?:string, topics:object[]}[]} sections
 * @property {(References & {ref:string, kind:string, text:string})[]} updates
 * @property {{ref:string, text:string}[]} essential
 */

const forbidden = /(?:l[\s’'._-]*)?herm[yi]ne\b|point de vue de la rédaction|notre (?:avis|opinion|analyse)|\bje (?:pense|crois)|\bnous (?:estimons|pensons)|"opinion"\s*:|【||turn\d+(?:search|view)\d+/iu;

function valid(value) {
  assert(typeof value === 'string' && value.trim(), 'Texte manquant');
  return value.trim();
}

function identifier(value, used) {
  const id = valid(value);
  assert(/^[a-z][a-z0-9-]*$/.test(id) && !used.has(id), 'Identifiant invalide ou en double : ' + id);
  used.add(id);
  return id;
}

/** @param {string} value Adresse du document.
 * @param {boolean} article Exiger un article hors des réseaux sociaux.
 */
function directLink(value, article) {
  const address = valid(value);
  assert(URL.canParse(address), 'Adresse invalide : ' + address);
  const url = new URL(address);
  const social = /(^|\.)(x\.com|twitter\.com|t\.co)$/i.test(url.hostname);
  assert(url.protocol === 'https:' && !url.username && !url.password && url.pathname !== '/',
    'Lien direct HTTPS requis : ' + value);
  assert(!article || !social, 'Un lien X ne remplace pas un article');
  url.hash = '';
  return url.href;
}

/** Catalogue commun à toutes les fiches d’une édition. */
class Catalogue {
  /** @param {import('./flux.mjs').Entry[]} entries */
  constructor(entries) {
    this.index = indexPosts(entries);
    this.articles = new Map();
    this.accounts = new Map();
  }

  /**
   * @param {References} item Sujet ou mise à jour.
   * @param {string} title Titre de secours de l’article.
   */
  resolve(item, title) {
    assert(Array.isArray(item.posts) && item.posts.length, 'Post requis pour « ' + title + ' »');
    assert(item.articles === undefined || Array.isArray(item.articles), 'Liste d’articles attendue');

    const links = new Map();
    const publications = new Map();
    const entries = new Set();
    let sourceCount = 0;

    for (const number of item.posts) {
      assert(Number.isSafeInteger(number), 'Numéro de post entier requis pour « ' + title + ' »');
      const entry = this.index.get(number);
      assert(entry, 'Numéro inconnu dans sources.json : ' + number + ' (« ' + title + ' »)');
      entries.add(entry);
    }

    for (const entry of entries) {
      assert(Number.isInteger(entry.source_count) && entry.source_count > 0, 'Nombre de sources invalide');
      sourceCount = Math.max(sourceCount, entry.source_count);

      for (const post of entry.posts) {
        const url = directLink(post.url, false);
        const name = valid(post.account);
        const stamp = valid(post.published_at);
        assert(/^\d{4}-\d\d-\d\d \d\d:\d\d$/.test(stamp), 'Heure du post invalide');
        const time = stamp.slice(11, 16);
        const label = name + ' · ' + time;
        const photo = postPhoto(post.photo) || publications.get(url)?.photo;
        publications.set(url, {kind: 'post', label, url, ...(photo ? {photo} : {})});

        const profile = new URL(url);
        profile.pathname = profile.pathname.split('/status/')[0];
        profile.search = '';
        this.accounts.set(profile.href, {name, url: profile.href});
      }

      for (const article of entry.articles) {
        const url = directLink(article.url, true);
        if (!links.has(url) || !links.get(url).title?.trim()) {
          links.set(url, article);
        }
      }
    }

    for (const extra of item.articles ?? []) {
      valid(extra.media);
      const url = directLink(extra.url, true);
      assert(extra.title === undefined || typeof extra.title === 'string', 'Titre d’article invalide');
      links.set(url, extra.title?.trim() ? extra : links.get(url) ?? extra);
    }

    assert(links.size, 'Aucun article pour « ' + title + ' »');
    const sources = [];
    for (const [url, article] of links) {
      const media = valid(article.media);
      const headline = valid(article.title?.trim() || title);
      this.articles.set(url, {media, title: headline, url});
      sources.push({kind: 'article', label: media, url});
    }

    return {sourceCount, sources: [...sources, ...publications.values()]};
  }
}

/**
 * @param {import('./flux.mjs').SourceFile} input
 * @param {Draft} draft
 * @param {object} [base] Journal du soir déjà publié.
 */
export function assemble(input, draft, base) {
  assert.equal(draft.date, input.date, 'Date différente de sources.json');
  assert.equal(draft.edition, input.edition, 'Édition différente de sources.json');

  assert(!Object.hasOwn(draft, 'revision'), 'Champ revision obsolète : utiliser les numéros du fil');
  assert(Array.isArray(input.entries), 'Liste de sources absente de sources.json');
  const meta = metadata(input);
  const morning = meta.edition === 8;
  assert(!forbidden.test(JSON.stringify(draft)), 'Attribution, signature ou citation technique interdite');

  if (morning) {
    assert.equal(base?.date, meta.baseDate, 'Édition de la veille absente');
  }

  const previous = new Map();
  for (const section of morning ? base.sections : []) {
    for (const topic of section.topics) {
      previous.set(topic.id, topic.title);
    }
  }

  const catalogue = new Catalogue(input.entries);

  const ids = new Set(previous.keys());
  const refs = new Set();

  /** @param {References & {id:string, title:string, summary:string, detail?:string[]}} item */
  function topic(item) {
    const id = identifier(item.id, ids);
    const title = valid(item.title);
    const detail = item.detail === undefined ? [] : item.detail;
    assert(Array.isArray(detail), 'Liste de détails attendue');
    refs.add(id);

    return {
      id,
      title,
      summary: valid(item.summary),
      detail: detail.map(valid),
      ...catalogue.resolve(item, title)
    };
  }

  const groups = draft.sections ?? [];
  for (const group of groups) {
    assert(Array.isArray(group.topics) && group.topics.length, 'Rubrique sans sujet');
  }
  const sections = regrouper(groups, section => {
    const name = JSON.stringify([section.id, section.title]);
    console.warn('Rubrique inconnue ' + name + ' classée dans Société (' + section.topics.length + ' sujets).');
  }).map(section => {
    // Contrôle des identifiants et des sources de chaque sujet après fusion.
    return {
      id: section.id,
      title: valid(section.title),
      topics: section.topics.map(topic)
    };
  });

  const updates = (draft.updates ?? []).map(update => {
    assert(previous.has(update.ref), 'Sujet de la veille introuvable : ' + update.ref);
    assert(['ajout', 'correction'].includes(update.kind), 'Type de mise à jour invalide');
    refs.add(update.ref);

    return {
      ref: update.ref,
      kind: update.kind,
      text: valid(update.text),
      ...catalogue.resolve(update, previous.get(update.ref))
    };
  });

  assert(refs.size || (morning && draft.rienDeNouveau === true), 'Édition vide');
  assert(Array.isArray(draft.essential), 'Liste des essentiels requise');
  assert(new Set(draft.essential.map(i => i.ref)).size === draft.essential.length, 'Essentiels en double');

  /** @param {{ref:string, text:string}[]} list Liens du sommaire et des brèves. */
  function items(list = []) {
    assert(Array.isArray(list), 'Liste de renvois attendue');
    return list.map(item => {
      assert(refs.has(item.ref), 'Renvoi sans sujet : ' + item.ref);
      return {ref: item.ref, text: valid(item.text)};
    });
  }

  const edition = {
    ...meta,
    essential: items(draft.essential),
    sections,
    updates,
    brief: items(draft.brief),
    changed: items(draft.changed),
    watch: items(draft.watch),
    sourcesArticles: [...catalogue.articles.values()],
    sourcesAccounts: [...catalogue.accounts.values()]
  };

  assert(!forbidden.test(JSON.stringify(edition)), 'Attribution interdite');
  if (!refs.size) {
    edition.notice = 'Aucune nouveauté vérifiée depuis le bouclage du soir.';
  }
  return edition;
}
