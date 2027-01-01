import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {assemble} from './edition.mjs';
import {publish, report} from './publier.mjs';
import {measurePage} from '../../site/lecture.mjs';

const article = {media: 'Journal', title: '', url: 'https://example.org/article'};
const post = {
  account: 'Journal',
  published_at: '2026-12-27 21:45',
  url: 'https://x.com/journal/status/12'
};

function snapshot() {
  return {
    date: '2026-12-27',
    edition: 20,
    period_start: '2026-12-26T19:00:00Z',
    period_end: '2026-12-27T19:00:00Z',
    generated_at: '2026-12-27T19:05:00Z',
    post_count: 400,
    coverage: 'Trous possibles',
    entries: [
      {number: 12, aliases: [12, 57], source_count: 6, posts: [post], articles: [article]},
      {number: 31, aliases: [], source_count: 3, posts: [post], articles: []}
    ]
  };
}

function submission() {
  return {
    date: '2026-12-27',
    edition: 20,
    essential: [{ref: 'sujet', text: 'Essentiel'}],
    sections: [{
      id: 'france',
      title: 'France',
      topics: [{id: 'sujet', title: 'Titre', summary: 'Résumé', detail: [], posts: [57, 12, 31]}]
    }],
    updates: [],
    brief: [],
    changed: [],
    watch: []
  };
}

test('Alias, maximum des reprises, dédoublonnage et titre de secours', () => {
  const draft = submission();
  draft.sections[0].topics[0].articles = [article];
  const edition = assemble(snapshot(), draft);
  const topic = edition.sections[0].topics[0];

  assert.equal(topic.sourceCount, 6);
  assert.equal(topic.sources.length, 2);
  assert.equal(topic.sources[1].url, post.url);
  assert.match(topic.sources[1].label, /Journal.*21:45/);
  assert.equal(edition.sourcesArticles[0].title, 'Titre');
  assert.equal(edition.sourcesAccounts.length, 1);
  assert.equal(edition.postsAnalysed, 400);
  assert.equal(edition.alert, 'Trous possibles');
});

test('Un article ajouté par la rédaction suffit si le post en est dépourvu', () => {
  const draft = submission();
  const topic = draft.sections[0].topics[0];
  topic.posts = [31];
  assert.throws(() => assemble(snapshot(), draft), /Aucun article/);
  topic.articles = [{...article, title: 'Enquête'}];
  assert.equal(assemble(snapshot(), draft).sourcesArticles[0].title, 'Enquête');
  topic.posts = [];
  assert.throws(() => assemble(snapshot(), draft), /post/i);
});

test('Rejet des erreurs de créneau, de sources, de texte et de renvoi', () => {
  const input = snapshot();
  const draft = submission();
  assert.throws(() => assemble(input, {...draft, date: '2026-12-24'}), /Date/);
  assert.throws(() => assemble(input, {...draft, edition: 8}), /Édition/);
  assert.throws(() => assemble(input, {...draft, opinion: 'avis'}), /interdite/);
  assert.throws(() => assemble(input, {...draft, watch: [{ref: 'absent', text: 'Fait'}]}), /Renvoi/);
  const topic = draft.sections[0].topics[0];
  topic.posts = [999];
  assert.throws(() => assemble(input, draft), /999/);
  topic.posts = [12];
  topic.detail = [' '];
  assert.throws(() => assemble(input, draft));
  topic.detail = [];
  topic.articles = [{...article, url: 'http://example.org/non'}];
  assert.throws(() => assemble(input, draft), /HTTPS/);
  topic.articles = [];
  draft.sections[0].topics.push(topic);
  assert.throws(() => assemble(input, draft), /double/);
});

test('Le complément reprend le sujet de la veille et contribue au temps de lecture', () => {
  const base = assemble(snapshot(), submission());
  const input = {
    ...snapshot(),
    date: '2026-12-28',
    edition: 8,
    period_start: '2026-12-27T19:00:00Z',
    period_end: '2026-12-28T07:00:00Z'
  };
  const draft = {
    date: input.date,
    edition: 8,
    essential: [],
    sections: [],
    updates: [{ref: 'sujet', kind: 'ajout', text: 'Deux mots', posts: [57]}]
  };
  const update = assemble(input, draft, base);
  assert.equal(update.updates[0].sources.length, 2);
  assert.equal(measurePage(base, update).visibleWords, 4);
  assert.throws(() => assemble(input, draft, {...base, date: '2026-12-22'}), /veille/);
  draft.updates[0].ref = 'absent';
  assert.throws(() => assemble(input, draft, base), /introuvable/);
});

test('Les seuils de lecture préviennent sans bloquer, avant arrondi', t => {
  const messages = [];
  t.mock.method(console, 'warn', msg => messages.push(msg));
  t.mock.method(console, 'log', () => {});
  const draft = submission();
  const topic = draft.sections[0].topics[0];
  topic.summary = 'mot '.repeat(3519);
  topic.detail = ['mot '.repeat(3520)];
  const measure = () => report(measurePage(assemble(snapshot(), draft)));
  assert.doesNotMatch(measure(), /WARNING/);
  topic.detail = ['mot '.repeat(3521)];
  assert.match(measure(), /WARNING/);
  topic.detail = [];
  topic.summary += 'mot';
  assert.match(measure(), /WARNING/);
  assert.equal(messages.length, 2);
  topic.summary = 'mot '.repeat(1759);
  assert.doesNotMatch(measure(), /WARNING/);
  topic.summary = 'mot '.repeat(1758);
  assert.match(measure(), /avant arrondi : 1\./);
  assert.equal(messages.length, 3);
});

test('Relance manuelle sans lecture de sources.json ni réécriture du site', () => {
  const cwd = process.cwd();
  const dir = mkdtempSync(join(tmpdir(), 'phare-'));
  try {
    process.chdir(dir);
    mkdirSync('site');
    mkdirSync('redaction');
    const draft = submission();
    const base = assemble(snapshot(), draft);
    writeFileSync('redaction/envoi.json', JSON.stringify(draft));
    writeFileSync('site/brief.json', JSON.stringify(base));
    writeFileSync('site/update.json', '{}');
    assert.equal(publish({manual: true}).redeploy, true);
    assert.equal(readFileSync('site/brief.json', 'utf8'), JSON.stringify(base));
    assert.equal(readFileSync('site/update.json', 'utf8'), '{}');
  } finally {
    process.chdir(cwd);
    rmSync(dir, {recursive: true, force: true});
  }
});

test('Une correction du matin reprend le titre du sujet lorsque la page est sans titre', () => {
  const base = assemble(snapshot(), submission());
  const sources = {
    ...snapshot(),
    date: '2026-12-28',
    edition: 8,
    period_start: '2026-12-27T19:00:00Z',
    period_end: '2026-12-28T07:00:00Z'
  };
  const draft = {
    date: sources.date,
    edition: 8,
    essential: [],
    updates: [{ref: 'sujet', kind: 'correction', text: 'Rectification', posts: [12]}]
  };
  const result = assemble(sources, draft, base);
  assert.equal(result.sourcesArticles[0].title, 'Titre');
  assert.equal(result.updates[0].sourceCount, 6);
});

test('Le sommaire exclut la une et les renvois dupliqués entre les deux éditions', () => {
  const base = assemble(snapshot(), submission());
  const update = {
    baseDate: base.date,
    edition: 8,
    essential: [{ref: 'sujet', text: 'Suite'}],
    sections: [{id: 'fr', title: 'France', topics: [
      {id: 'neuf', title: 'Autre', summary: 'Résumé', detail: ['Un détail']}
    ]}]
  };
  const reading = measurePage(base, update);
  assert.equal(reading.visibleWords, 5);
  assert.equal(reading.totalWords, 7);
});

test('Les liens des publications et les renvois sont également contrôlés', () => {
  const input = snapshot();
  input.entries[0].posts = [{...post, url: 'http://example.org/post'}];
  assert.throws(() => assemble(input, submission()), /HTTPS/);

  const draft = submission();
  draft.essential.push(draft.essential[0]);
  assert.throws(() => assemble(snapshot(), draft), /double/);
  assert.throws(() => assemble(snapshot(), {...submission(), revision: 'ancien'}), /obsolète/);
});

test('Une fiche conserve les URL distinctes même si les comptes ont le même nom', () => {
  const input = snapshot();
  const entry = input.entries[1];
  entry.posts = [{...post, url: 'https://x.com/autre/status/31'}];
  const edition = assemble(input, submission());
  const topic = edition.sections[0].topics[0];
  assert.equal(topic.sources.length, 3);
  assert.equal(topic.sourceCount, 6);
  assert.equal(edition.sourcesAccounts.length, 2);
});

test('Le soir écrit la base et retire le complément, un créneau incohérent ne touche à rien', () => {
  const cwd = process.cwd();
  const dir = mkdtempSync(join(tmpdir(), 'phare-soir-'));
  try {
    process.chdir(dir);
    for (const name of ['data', 'site', 'redaction']) {
      mkdirSync(name);
    }

    const input = snapshot();
    const now = Date.parse(input.period_end);
    writeFileSync('redaction/envoi.json', JSON.stringify(submission()));
    writeFileSync('site/brief.json', '{}');
    writeFileSync('site/update.json', '{"edition":8}');
    writeFileSync('data/sources.json', JSON.stringify({...input, edition: 8}));
    assert.throws(() => publish({now}), /sources.json/);
    assert.equal(readFileSync('site/brief.json', 'utf8'), '{}');
    assert.equal(readFileSync('site/update.json', 'utf8'), '{"edition":8}');

    writeFileSync('data/sources.json', JSON.stringify(input));
    const result = publish({now});
    assert.equal(result.redeploy, false);
    assert.equal(JSON.parse(readFileSync(result.file)).date, input.date);
    assert.deepEqual(JSON.parse(readFileSync('site/update.json')), {});
    assert.throws(() => publish({now}), /déjà publi/);
  } finally {
    process.chdir(cwd);
    rmSync(dir, {recursive: true, force: true});
  }
});

test('Le classement conserve la une et fusionne les variantes sans titre fourni', () => {
  const draft = submission();
  draft.essential[0].ref = 'article-0';
  const original = draft.sections[0].topics[0];
  draft.sections = ['IMMIGRATIONS', 'Élection', 'Sécurité', 'élections', 'Diplomaties', 'Énergies', 'Union européenne']
    .map((id, index) => ({id, topics: [{...original, id: 'article-' + index}]}));
  const {sections} = assemble(snapshot(), draft);
  assert.deepEqual(sections.map(group => group.title),
    ['Sécurité', 'Élections', 'International', 'Économie', 'Europe']);
  assert.deepEqual(sections[0].topics.map(topic => topic.id), ['article-0', 'article-2']);
  assert.equal(sections[1].topics.length, 2);
});

test('Un titre connu rattrape un code inconnu et le reste rejoint Société', () => {
  const draft = submission();
  draft.essential[0].ref = 'article-0';
  const original = draft.sections[0].topics[0];
  draft.sections = ['inattendu', 'inventé', 'autre', 'societe'].map((id, index) => ({
    id,
    title: index === 0 ? 'PÊCHES' : undefined,
    topics: [{...original, id: 'article-' + index}]
  }));
  const {sections} = assemble(snapshot(), draft);
  assert.deepEqual(sections.map(group => group.id), ['ruralite', 'societe']);
  assert.equal(sections[1].topics.length, 3);
});

test('Le lien photo d’un post passe dans la publication uniquement sur le domaine prévu',()=>{
  const img='https://pbs.twimg.com/media/Photo_123.jpg';
  for (const value of [img, 'https://pbs.twimg.com.example.com/media/x.png', 'https://pbs.twimg.com/profile_images/x.png', 'http://pbs.twimg.com/media/a.png']) {
    const input=snapshot();
    for(const entry of input.entries) entry.posts=[{...post,photo:value}];
    const article=assemble(input,submission()).sections[0].topics[0];
    assert.equal(article.sources.find(s=>s.kind==='post').photo,value===img?img:undefined);
  }
});
