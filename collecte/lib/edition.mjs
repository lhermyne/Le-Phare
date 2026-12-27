/**
 * Fenêtre de l'édition à préparer et tweets qu'elle couvre :
 *   - 8 h : depuis 20 h la veille (12 heures) ;
 *   - 20 h : depuis 20 h la veille (24 heures).
 */

import { findLastParisHour, formatParis } from "./paris-time.mjs";

const HOUR_MS = 3_600_000;
const MORNING_HOUR = 8;
const EVENING_HOUR = 20;
/** Après un bouclage, l'édition reste celle qui vient de se finir pendant ce délai. */
const GRACE_MS = 2 * HOUR_MS;

/** @typedef {import("./store.mjs").TweetStore} TweetStore */
/** @typedef {import("./syndication.mjs").Tweet} Tweet */

/**
 * @typedef {Object} Edition
 * @property {string} date    Jour de parution à Paris, « AAAA-MM-JJ »
 * @property {8|20} hour
 * @property {string} start   Début inclus (ISO)
 * @property {string} end     Fin exclue (ISO)
 */

/**
 * Édition en cours : la dernière bouclée pendant le délai de grâce, puis la suivante.
 * @param {Date} now
 * @returns {Edition}
 */
export function findEdition(now) {
    const reference = new Date(now.getTime() - GRACE_MS);
    const lastDeadline = findLastParisHour(reference, [MORNING_HOUR, EVENING_HOUR]);
    const end = findNextDeadline(lastDeadline);
    const start = findLastParisHour(new Date(end.getTime() - HOUR_MS), [EVENING_HOUR]);
    const parisEnd = formatParis(end.toISOString());

    return {
        date: parisEnd.slice(0, 10),
        hour: Number(parisEnd.slice(11, 13)),
        start: start.toISOString(),
        end: end.toISOString(),
    };
}

/**
 * Un bouclage suit le précédent de 11 à 13 h selon les changements d'heure.
 * @param {Date} deadline
 */
function findNextDeadline(deadline) {
    return findLastParisHour(new Date(deadline.getTime() + 13 * HOUR_MS), [MORNING_HOUR, EVENING_HOUR]);
}

/**
 * Tweets de la fenêtre, du plus ancien au plus récent.
 * @param {TweetStore} store
 * @param {Edition} edition
 * @returns {Tweet[]}
 */
export function selectTweets(store, edition) {
    return store.tweets
        .filter((tweet) => tweet.created_at >= edition.start && tweet.created_at < edition.end)
        .sort((a, b) => a.created_at.localeCompare(b.created_at));
}

/**
 * Explique ce que la collecte n'a pas pu couvrir, ou renvoie une chaîne vide.
 * @param {TweetStore} store
 * @param {Edition} edition
 * @returns {string}
 */
export function describeCoverage(store, edition) {
    const notices = [];

    if (store.covered_since && store.covered_since > edition.start) {
        notices.push(`Collecte commencée seulement le ${formatParis(store.covered_since)}.`);
    }
    if (store.updated_at < edition.end) {
        notices.push(`Collecte arrêtée le ${formatParis(store.updated_at)}, avant le bouclage.`);
    }

    const gaps = store.possible_gaps.filter((gap) => gap.to > edition.start && gap.from < edition.end);
    if (gaps.length > 0) {
        const periods = gaps.map((gap) => `${formatParis(gap.from)} → ${formatParis(gap.to).slice(11)}`);
        notices.push(`Trous possibles : ${periods.join(", ")}.`);
    }

    return notices.join(" ");
}
