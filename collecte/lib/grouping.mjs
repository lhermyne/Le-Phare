/**
 * Regroupe les tweets qui donnent la même information.
 *   - Médias : textes presque identiques. Si les chiffres diffèrent, ils restent séparés,
 *     car c'est souvent un nouveau bilan.
 *   - Autres comptes : textes identiques seulement, pour ne pas fondre deux avis en un.
 */

import { cleanText } from "./clean-text.mjs";
import { isMediaTweet } from "./media-accounts.mjs";

const MIN_SHARED_WORDS = 5;
const MIN_SIMILARITY = 0.7;

/** @typedef {import("./syndication.mjs").Tweet} Tweet */

/**
 * @typedef {Object} TweetGroup
 * @property {Tweet} lead          Tweet au texte le plus complet, dont le numéro est affiché
 * @property {string} text         Texte nettoyé de `lead`
 * @property {Tweet[]} tweets      Du plus ancien au plus récent
 * @property {boolean} fromMedia
 * @property {Set<string>} words
 * @property {Set<string>} figures
 */

/**
 * @param {Tweet[]} tweets  Du plus ancien au plus récent
 * @returns {TweetGroup[]}
 */
export function groupTweets(tweets) {
    const groups = [];

    for (const tweet of tweets) {
        const text = cleanText(tweet);
        const candidate = {
            lead: tweet,
            text,
            tweets: [tweet],
            fromMedia: isMediaTweet(tweet),
            words: readWords(text),
            figures: readFigures(text),
        };
        const match = groups.find((group) => isSameInformation(group, candidate));

        if (!match) {
            groups.push(candidate);
            continue;
        }

        match.tweets.push(tweet);
        if (text.length > match.text.length) {
            match.lead = tweet;
            match.text = text;
            match.words = candidate.words;
            match.figures = candidate.figures;
        }
    }

    return groups;
}

/**
 * @param {TweetGroup} group
 * @param {TweetGroup} candidate
 */
function isSameInformation(group, candidate) {
    if (candidate.text === "") {
        return false;
    }
    if (group.text === candidate.text) {
        return true;
    }
    if (!group.fromMedia || !candidate.fromMedia) {
        return false;
    }

    const [short, long] = group.words.size <= candidate.words.size ? [group, candidate] : [candidate, group];
    const shared = countShared(short.words, long.words);

    return shared >= MIN_SHARED_WORDS
        && shared / short.words.size >= MIN_SIMILARITY
        && countShared(short.figures, long.figures) === short.figures.size;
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
