import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {missingPictures, supplementPictures} from './photos-secours.mjs';
import {normalizeTweet} from './syndication.mjs';
import {searchEdition} from '../../scripts/journal/recherche-photos.mjs';

const photo = 'https://pbs.twimg.com/media/photo123.jpg';
const post = 'https://x.com/media/status/123';
const address = 'https://presse.fr/actualite/le-phare';
const topic = {id:'phare', sources:[{kind:'post', url:post}, {kind:'article', url:address}]};
const original = {
    id_str:'123', created_at:'2026-12-29T19:00:00Z', user:{screen_name:'media', name:'Presse'},
    full_text:'Le phare', extended_entities:{media:[{type:'photo', media_url_https:photo}]},
};
const relay = normalizeTweet({...original, id_str:'456', user:{screen_name:'lecteur'}, retweeted_status:original});

test("Le relais conserve le crédit de l’original et ne provoque qu’un déploiement", async t => {
    const folder = await mkdtemp(join(tmpdir(), 'phare-test-'));
    t.after(() => rm(folder, {recursive:true, force:true}));
    const now = new Date('2026-12-29T20:45:00Z');
    const edition = {date:'2026-12-29', generatedAt: now.toISOString(), sections:[{topics:[topic]}]};
    await writeFile(join(folder,'brief.json'), JSON.stringify(edition));
    const store = {tweets:[relay]};
    const request = t.mock.method(globalThis, 'fetch', async () => Response.json({}));
    assert.equal(await supplementPictures(store, folder, now), 1);
    const path = join(folder, 'photos-secours.json');
    const snapshot = await readFile(path, 'utf8');
    const {pictures} = JSON.parse(snapshot);
    assert.deepEqual(pictures[post], {url:post, label:'@media', photo});
    assert.equal(await supplementPictures(store, folder, now), 0);
    assert.equal(await readFile(path,'utf8'), snapshot);
    assert.equal(request.mock.callCount(), 1);
    assert.equal(await supplementPictures(store, folder, new Date(+now + 86400000)), 0);
});

test("Même article uniquement, sans citation, homonyme, ambiguïté ni remplacement", () => {
    const tweet = {...relay, original_url:undefined, text:address+'?utm_medium=x'};
    const find = item => missingPictures({tweets:[item]}, [topic], {}, {});
    assert.equal(find(tweet)[address].url, tweet.url);
    assert.deepEqual(find({...tweet, text:address+'-bis'}), {});
    assert.deepEqual(find({...tweet, text:'Le phare', quoted_text:address}), {});
    assert.deepEqual(find({...tweet, text:address+' https://autre.fr/article'}), {});
    assert.deepEqual(missingPictures({tweets:[relay]}, [topic], {[address]:'photo'}, {}), {});
    assert.deepEqual(find({...tweet, photo:'https://exemple.fr/avatar.jpg'}), {});
});

test("Le rattrapage réutilise les photos en ligne et transmet le crédit du nouveau post", async () => {
    const other = {id:'autre', sources:[{kind:'article',url:'https://media.fr/autre'}]};
    const published = new Map();
    const supplements = missingPictures({tweets:[relay]}, [topic], {}, {});
    const {missing} = await searchEdition([topic,other], {
        supplements, deadline: Date.now()+5000,
        page: async () => assert.fail('Lecture superflue'),
        recover: async url => url === other.sources[0].url ? {name:'ancienne'} : null,
        prepare: async image => ({name:image.src, photo:image}),
        publish: (item, result) => published.set(item.id, result),
    });
    assert.deepEqual(missing, []);
    assert.equal(published.get('phare').name, photo);
    assert.equal(published.get('phare').source.credit.url, post);
    assert.equal(published.get('autre').name, 'ancienne');
});
