/**
 * Fichier a-lire.txt : tout ce que l'IA doit lire pour rédiger l'édition, et rien d'autre.
 * Une ligne par information, avec le numéro qui permet de retrouver sa source.
 */

import { readFile, writeFile } from "node:fs/promises";

import { findArticles } from "./articles.mjs";
import { describeCoverage, selectTweets } from "./edition.mjs";
import { groupTweets } from "./grouping.mjs";
import { findSpeaker } from "./media-accounts.mjs";
import { formatParis } from "./paris-time.mjs";
import { shorten } from "./shorten.mjs";

const MAX_TEXT_LENGTH = 500;
/** En dessous, et sans article, le texte ne contient pas d'information. */
const MIN_TEXT_LENGTH = 40;
/** En dessous, la description de l'article complète le texte. */
const SHORT_TEXT_LENGTH = 150;
const MORNING_HOUR = 8;
const DAY_MS = 24 * 3_600_000;

const PROMOTION_PATTERN = new RegExp([
    "\\[rediff",
    "abonnez-vous",
    "souscrire un abonnement",
    "faites un don",
    "votre don\\b",
    "chaque don\\b",
    "déduction fiscale",
    "réduction d['’]impôt",
    "ne manquez pas",
    "en partenariat avec",
].join("|"), "i");

/** @typedef {import("./edition.mjs").Edition} Edition */
/** @typedef {import("./grouping.mjs").TweetGroup} TweetGroup */
/** @typedef {import("./store.mjs").TweetStore} TweetStore */

/**
 * @typedef {Object} PublishedTopic
 * @property {string} id
 * @property {string} title
 * @property {string} summary
 * @property {string[]} detail
 */

/**
 * @typedef {Object} PublishedEdition   Contenu de site/brief.json
 * @property {string} date
 * @property {{topics: PublishedTopic[]}[]} sections
 */

/**
 * @param {TweetStore} store
 * @param {Edition} edition
 * @param {PublishedEdition|null} previous   Dernière édition de 20 h en ligne
 * @returns {string}
 */
export function buildReading(store, edition, previous) {
    const tweets = selectTweets(store, edition);
    const groups = groupTweets(tweets);
    const kept = groups.filter((group) => isUseful(store, group)).sort(byLatestTweet);

    const parts = [
        buildHeader(store, edition, tweets.length, kept.length),
        ...buildPreviousTopics(edition, previous),
        "## INFOS",
        ...kept.map((group) => describeGroup(store, group)),
    ];
    return `${parts.join("\n")}\n`;
}

/**
 * Sources d'un numéro de a-lire.txt, pour le programme de publication : tous les posts
 * regroupés sous ce numéro et leurs articles.
 * @param {TweetStore} store
 * @param {Edition} edition
 * @param {number} number
 * @returns {{posts: {account: string, published_at: string, url: string}[], articles: import("./articles.mjs").Article[]}|null}
 */
export function resolveNumber(store, edition, number) {
    const groups = groupTweets(selectTweets(store, edition));
    const group = groups.find(({ tweets }) => tweets.some((tweet) => tweet.number === number));
    if (!group) {
        return null;
    }

    return {
        posts: group.tweets.map((tweet) => ({
            account: tweet.author_name,
            published_at: formatParis(tweet.created_at),
            url: tweet.url,
        })),
        articles: findGroupArticles(store, group),
    };
}

/** Les textes proches d'un même article sont souvent partagés par plusieurs comptes. */
function findGroupArticles(store, group) {
    const byUrl = new Map();
    for (const tweet of group.tweets) {
        for (const article of findArticles(store, tweet)) {
            byUrl.set(article.url, article);
        }
    }
    return [...byUrl.values()];
}

/**
 * @param {TweetStore} store
 * @param {TweetGroup} group
 */
function isUseful(store, group) {
    if (PROMOTION_PATTERN.test(group.text)) {
        return false;
    }
    return group.text.length >= MIN_TEXT_LENGTH || findGroupArticles(store, group).some((article) => article.title !== "");
}

/** Place en dernier l'information la plus récente. */
function byLatestTweet(left, right) {
    return left.tweets.at(-1).created_at.localeCompare(right.tweets.at(-1).created_at);
}

/**
 * @param {TweetStore} store
 * @param {Edition} edition
 * @param {number} tweetCount
 * @param {number} lineCount
 */
function buildHeader(store, edition, tweetCount, lineCount) {
    const lines = [
        `# Le Phare, édition ${edition.date} ${edition.hour} h`,
        `Période : ${formatParis(edition.start)} → ${formatParis(edition.end)} (Paris). Dernier relevé : ${formatParis(store.updated_at)}.`,
        `${tweetCount} posts, ${lineCount} infos, de la plus ancienne à la plus récente.`,
        "Format : numéro, « + » si un article est lié, « xN » si N comptes l'ont publiée, « @compte : » si c'est le propos d'une personne, texte, puis « // » et le résumé de l'article.",
        "Si deux bilans diffèrent, le plus bas dans la liste est le plus récent.",
    ];

    const coverage = describeCoverage(store, edition);
    if (coverage !== "") {
        lines.push(`Alerte : ${coverage}`);
    }
    return lines.join("\n");
}

/**
 * Le matin, rappelle les sujets de la veille pour y rattacher les suites.
 * @param {Edition} edition
 * @param {PublishedEdition|null} previous
 * @returns {string[]}
 */
function buildPreviousTopics(edition, previous) {
    if (edition.hour !== MORNING_HOUR) {
        return [];
    }

    const yesterday = new Date(Date.parse(edition.date) - DAY_MS).toISOString().slice(0, 10);
    if (previous?.date !== yesterday) {
        return ["Édition de la veille absente."];
    }

    const topics = previous.sections.flatMap((section) => section.topics);
    const wordCount = topics.reduce((total, topic) => total + countWords(topic), 0);
    return [
        `## SUJETS DE LA VEILLE (${wordCount} mots déjà en ligne)`,
        ...topics.map((topic) => `${topic.id} | ${topic.title} | ${firstSentence(topic.summary)}`),
    ];
}

/** @param {PublishedTopic} topic */
function countWords(topic) {
    return [topic.title, topic.summary, ...topic.detail].join(" ").split(/\s+/).length;
}

/** @param {string} text */
function firstSentence(text) {
    return text.match(/^.+?[.!?](?=\s+\p{Lu}|$)/u)?.[0] ?? text;
}

/**
 * @param {TweetStore} store
 * @param {TweetGroup} group
 */
function describeGroup(store, group) {
    const articles = findGroupArticles(store, group);
    const accounts = new Set(group.tweets.map((tweet) => tweet.author));

    const marks = [`${group.lead.number}${articles.length > 0 ? "+" : ""}`];
    if (accounts.size > 1) {
        marks.push(`x${accounts.size}`);
    }

    if (!group.fromMedia) {
        marks.push(`@${findSpeaker(group.lead)} :`);
    }

    const text = group.text.length >= MIN_TEXT_LENGTH ? group.text : completeText(group.text, articles[0]);
    const line = `${marks.join(" ")} ${shorten(text, MAX_TEXT_LENGTH)}`;
    const addition = describeArticle(text, articles[0]);
    return addition === "" ? line : `${line} // ${addition}`;
}

/**
 * Un tweet réduit à un lien ou à quelques mots prend le titre de son article.
 * @param {string} text
 * @param {import("./articles.mjs").Article|undefined} article
 */
function completeText(text, article) {
    return [text, article?.title].filter(Boolean).join(" — ");
}

/**
 * @param {string} text
 * @param {import("./articles.mjs").Article|undefined} article
 */
function describeArticle(text, article) {
    if (!article || text.length >= SHORT_TEXT_LENGTH) {
        return "";
    }
    const description = article.description;
    return description === "" || text.includes(description.slice(0, MIN_TEXT_LENGTH)) ? "" : description;
}

// ---------------------------------------------------------------------------
// Fichiers
// ---------------------------------------------------------------------------

/**
 * @param {string} path
 * @param {string} content
 */
export async function writeReading(path, content) {
    await writeFile(path, content, "utf8");
}

/**
 * @param {string} path   site/brief.json
 * @returns {Promise<PublishedEdition|null>}
 */
export async function readPublishedEdition(path) {
    try {
        const edition = JSON.parse(await readFile(path, "utf8"));
        return Array.isArray(edition.sections) ? edition : null;
    } catch {
        return null;
    }
}
