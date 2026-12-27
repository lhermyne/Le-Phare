/**
 * Réunit sous une seule information tous les comptes qui la donnent ou la relaient.
 *   - Médias : textes presque identiques ou même article. Deux textes proches dont les
 *     chiffres diffèrent restent séparés, car c'est souvent un nouveau bilan.
 *   - Autres comptes : textes identiques seulement, pour ne pas fondre deux avis en un.
 *   - Commentaires : un tweet qui cite une information, ou en partage l'article avec son
 *     propre texte, est crédité comme relais et garde sa ligne.
 */

import { cleanText, cleanQuote } from "./clean-text.mjs";
import { isMediaTweet } from "./media-accounts.mjs";

const MIN_SHARED_WORDS = 5;
const MIN_SIMILARITY = 0.7;
/** Début de texte comparé pour reconnaître un tweet cité, que X tronque. */
const QUOTE_KEY_LENGTH = 60;
const MIN_QUOTE_KEY_LENGTH = 30;

/** @typedef {import("./articles.mjs").Article} Article */
/** @typedef {import("./syndication.mjs").Tweet} Tweet */

/**
 * @typedef {Object} TweetGroup
 * @property {Tweet} lead              Tweet affiché, dont le numéro désigne le groupe
 * @property {string} text             Texte nettoyé de `lead`, sans la citation
 * @property {Tweet[]} tweets          Tweets qui donnent l'information, du plus ancien au plus récent
 * @property {Tweet[]} relays          Tweets qui la commentent
 * @property {TweetGroup|null} subject Information commentée par ce groupe
 * @property {Article[]} articles
 * @property {boolean} fromMedia
 * @property {Set<string>} words
 * @property {Set<string>} figures
 */

/**
 * @param {Tweet[]} tweets  Du plus ancien au plus récent
 * @param {(tweet: Tweet) => Article[]} findArticles
 * @returns {TweetGroup[]}
 */
export function groupTweets(tweets, findArticles) {
    const groups = [];
    for (const tweet of tweets) {
        const candidate = createGroup(tweet, findArticles(tweet));
        const match = groups.find((group) => isSameInformation(group, candidate));

        if (match) {
            absorb(match, candidate);
        } else {
            groups.push(candidate);
        }
    }

    linkComments(groups);
    return groups;
}

/**
 * @param {Tweet} tweet
 * @param {Article[]} articles
 * @returns {TweetGroup}
 */
function createGroup(tweet, articles) {
    const text = cleanText(tweet);
    return {
        lead: tweet,
        text,
        tweets: [tweet],
        relays: [],
        subject: null,
        articles,
        fromMedia: isMediaTweet(tweet),
        words: readWords(text),
        figures: readFigures(text),
    };
}

/**
 * @param {TweetGroup} group
 * @param {TweetGroup} candidate
 */
function isSameInformation(group, candidate) {
    if (!group.fromMedia || !candidate.fromMedia) {
        return candidate.text !== ""
            && group.text === candidate.text
            && group.lead.quoted_text === candidate.lead.quoted_text;
    }
    if (shareArticle(group, candidate)) {
        return true;
    }
    if (candidate.text === "" || group.text === "") {
        return false;
    }
    if (group.text === candidate.text) {
        return true;
    }

    const [short, long] = group.words.size <= candidate.words.size ? [group, candidate] : [candidate, group];
    const shared = countShared(short.words, long.words);

    return shared >= MIN_SHARED_WORDS
        && shared / short.words.size >= MIN_SIMILARITY
        && hasCompatibleFigures(group, candidate);
}

/**
 * @param {TweetGroup} left
 * @param {TweetGroup} right
 */
function shareArticle(left, right) {
    return left.articles.some((article) => right.articles.some(({ url }) => url === article.url));
}

/**
 * @param {TweetGroup} left
 * @param {TweetGroup} right
 */
function hasCompatibleFigures(left, right) {
    const shared = countShared(left.figures, right.figures);
    return shared === Math.min(left.figures.size, right.figures.size);
}

/**
 * Ajoute un tweet au groupe. Le texte le plus complet est affiché ; si les chiffres ont
 * changé pour un même article, c'est le plus récent.
 * @param {TweetGroup} group
 * @param {TweetGroup} candidate
 */
function absorb(group, candidate) {
    group.tweets.push(...candidate.tweets);

    const isMoreComplete = candidate.text.length > group.text.length;
    const isUpdate = candidate.figures.size > 0 && !hasCompatibleFigures(group, candidate);
    if (isMoreComplete || isUpdate) {
        group.lead = candidate.lead;
        group.text = candidate.text;
        group.words = candidate.words;
        group.figures = candidate.figures;
    }

    const known = new Set(group.articles.map((article) => article.url));
    group.articles.push(...candidate.articles.filter((article) => !known.has(article.url)));
}

/**
 * Crédite les commentaires à l'information qu'ils citent ou partagent.
 * @param {TweetGroup[]} groups
 */
function linkComments(groups) {
    const byText = new Map();
    const byArticle = new Map();
    for (const group of groups) {
        for (const tweet of group.tweets) {
            byText.set(buildQuoteKey(cleanText(tweet)), group);
        }
        if (group.fromMedia) {
            group.articles.forEach((article) => byArticle.set(article.url, group));
        }
    }

    for (const group of groups) {
        const quoteKey = buildQuoteKey(cleanQuote(group.lead));
        const quoted = quoteKey.length >= MIN_QUOTE_KEY_LENGTH ? byText.get(quoteKey) : undefined;
        const shared = group.fromMedia ? undefined : byArticle.get(group.articles[0]?.url);
        const subject = quoted ?? shared;

        if (subject && subject !== group && subject.subject !== group) {
            subject.relays.push(...group.tweets);
            group.subject = subject;
        }
    }
}

/** @param {string} text */
function buildQuoteKey(text) {
    return text.slice(0, QUOTE_KEY_LENGTH).toLowerCase();
}

/**
 * @param {Set<string>} left
 * @param {Set<string>} right
 */
function countShared(left, right) {
    let count = 0;
    for (const value of left) {
        if (right.has(value)) {
            count++;
        }
    }
    return count;
}

/** @param {string} text */
function readWords(text) {
    const plain = text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
    return new Set(plain.match(/[a-z0-9]{4,}/g) ?? []);
}

const NUMBER_WORDS = /\b(?:deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingt|trente|quarante|cinquante|soixante|cent|mille)\b/g;

/** @param {string} text */
function readFigures(text) {
    const lower = text.toLowerCase();
    return new Set([...(lower.match(/\d+/g) ?? []), ...(lower.match(NUMBER_WORDS) ?? [])]);
}
