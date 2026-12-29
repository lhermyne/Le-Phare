import {join} from 'node:path';
import {extractUrls} from './articles.mjs';
import {readJson, writeJson} from './json-file.mjs';
import {articleKey, origin} from '../../scripts/journal/illustrer.mjs';
import {postPhoto} from '../../site/photo-article.mjs';

/** @typedef {import('./store.mjs').TweetStore} TweetStore */
/** @typedef {{url:string, label:string, photo:string}} Credit */
/** @typedef {{generatedAt:string, pictures:Record<string, Credit>}} Supplements */

/** Identifiant du post d'origine, quel que soit le compte qui le relaie.
 * @param {string} url
 */
function postId(url) {
    return /^https:\/\/(?:www\.)?(?:x|twitter)\.com\/\w+\/status\/(\d+)/i.exec(url)?.[1];
}

/** Une citation peut illustrer un autre événement. Seuls les liens du texte principal comptent.
 * @param {TweetStore} store
 */
function photoIndex(store) {
    const posts = new Map();
    const articles = new Map();
    for (const tweet of store.tweets) {
        if (!postPhoto(tweet.photo)) continue;
        const url = tweet.original_url || tweet.url;
        const id = postId(url);
        if (!id) continue;
        const credit = {url, label: '@' + (tweet.retweeted_author || tweet.author), photo: tweet.photo};
        posts.set(id, credit);

        const urls = new Set(extractUrls({...tweet, quoted_text: null}));
        if (urls.size !== 1) continue;
        const [address] = urls;
        const direct = store.links?.[address]?.article?.url || address;
        if (direct.startsWith('https://') && URL.canParse(direct)) {
            articles.set(articleKey(direct), credit);
        }
    }
    return {posts, articles};
}

/** Cherche une photo sur les seules sources citées, sans rapprochement par titre.
 * @param {TweetStore} store
 * @param {object[]} topics
 * @param {Record<string,string>} catalog
 * @param {Record<string,Credit>} known
 */
export function missingPictures(store, topics, catalog, known) {
    const {posts, articles} = photoIndex(store);
    const additions = {};
    for (const topic of topics) {
        if (topic.sources.some(source => catalog[source.url] || known[source.url])) continue;
        const links = topic.sources.filter(source => source.kind === 'article');
        const cited = topic.sources.filter(source => source.kind === 'post');
        for (const source of [...cited, ...links]) {
            const credit = source.kind === 'post'
                ? posts.get(postId(source.url))
                : articles.get(articleKey(source.url));
            if (credit && !topic.sources.some(item => item.photo === credit.photo)) {
                additions[source.url] = credit;
                break;
            }
        }
    }
    return additions;
}

/** Le fichier ne change qu'en présence d'une nouvelle piste pour l'édition courante.
 * @param {TweetStore} store
 * @param {string} folder
 * @param {Date} now
 */
export async function supplementPictures(store, folder, now) {
    const base = await readJson(join(folder, 'brief.json'), null);
    if (!base?.sections) return 0;
    const update = await readJson(join(folder, 'update.json'), {});
    const morning = update.edition === 8 && update.baseDate === base.date;
    const {generatedAt} = morning ? update : base;
    const age = now.getTime() - Date.parse(generatedAt);
    if (!(age >= 0 && age < 86400000)) return 0;

    const path = join(folder, 'photos-secours.json');
    const previous = await readJson(path, {});
    const known = previous.generatedAt === generatedAt ? previous.pictures : {};
    const sections = morning ? [...update.sections, ...base.sections] : base.sections;
    const topics = sections.flatMap(section => section.topics);
    const candidates = missingPictures(store, topics, {}, known);
    const targets = topics.filter(topic => topic.sources.some(source => candidates[source.url]));
    if (!targets.length) return 0;

    const response = await fetch(origin + '/Le-Phare/photos/index.json', {
        signal: AbortSignal.timeout(5000),
        cache: 'no-store',
    });
    if (!response.ok) throw new Error('Catalogue HTTP ' + response.status);
    const catalog = await response.json();
    if (!catalog || Array.isArray(catalog) || typeof catalog !== 'object') {
        throw new Error('Catalogue de photos invalide');
    }
    const additions = {};
    for (const topic of targets) {
        if (topic.sources.some(source => catalog[source.url])) continue;
        for (const source of topic.sources) {
            if (candidates[source.url]) additions[source.url] = candidates[source.url];
        }
    }
    const count = Object.keys(additions).length;
    if (count) {
        await writeJson(path, {generatedAt, pictures: {...known, ...additions}});
    }
    return count;
}
