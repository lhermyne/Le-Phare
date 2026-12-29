/**
 * Fichiers de l'édition en cours, écrasés à chaque relevé puis figés au bouclage :
 *   - a-lire.txt : ce que l'IA lit, une ligne par information, dans l'ordre des reprises ;
 *   - sources.json : pour chaque numéro, les posts et articles que la publication affiche.
 */

import { writeFile } from "node:fs/promises";

import { findArticles, unresolvedMediaLink } from "./articles.mjs";
import { cleanQuote } from "./clean-text.mjs";
import { describeCoverage, findEdition, selectTweets } from "./edition.mjs";
import { groupTweets } from "./grouping.mjs";
import { readJson, writeJson } from "./json-file.mjs";
import { countSources, findSpeaker } from "./media-accounts.mjs";
import { formatParis } from "./paris-time.mjs";
import { isPreferredSite, isPreferredTweet, readPreferredSources } from "./preferred-sources.mjs";
import { shorten } from "./shorten.mjs";
import { buildStories } from "./stories.mjs";

const MAX_TEXT_LENGTH = 500;
/** En dessous, et sans article, le texte ne contient pas d'information. */
const MIN_TEXT_LENGTH = 40;
/** En dessous, la description de l'article complète le texte. */
const SHORT_TEXT_LENGTH = 150;
/** Une citation sert à comprendre le propos : inutile de la reprendre en entier. */
const MAX_QUOTE_LENGTH = 200;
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
/** @typedef {import("./preferred-sources.mjs").PreferredSources} PreferredSources */
/** @typedef {import("./store.mjs").TweetStore} TweetStore */

/**
 * @typedef {Object} Information
 * @property {TweetGroup} group
 * @property {number} sourceCount                Sources distinctes de tout le sujet
 * @property {number} storyNumber                Numéro de la première information du sujet
 * @property {import("./articles.mjs").Article[]} articles   Sources préférées en premier
 * @property {{url: string, media: string}|null} fallback  Lien court non résolu
 * @property {boolean} isPreferred               Publiée ou relayée par une source préférée
 * @property {string} latestAt                   Dernière publication (ISO)
 */

/**
 * @typedef {Object} SourcePost
 * @property {string} account
 * @property {string} published_at   Heure de Paris
 * @property {string} url
 * @property {"publication"|"relais"} role
 */

/**
 * @typedef {Object} SourceEntry
 * @property {number} number         Numéro affiché dans a-lire.txt
 * @property {number[]} aliases      Numéros des tweets réunis sous cette information
 * @property {number} source_count   Sources distinctes de tout le sujet
 * @property {number} story          Numéro commun aux informations d'un même sujet
 * @property {SourcePost[]} posts
 * @property {import("./articles.mjs").Article[]} articles
 */

/**
 * @typedef {Object} SourcesFile
 * @property {string} date
 * @property {8|20} edition
 * @property {string} period_start   ISO
 * @property {string} period_end     ISO
 * @property {string} generated_at   ISO
 * @property {string} coverage       Alerte de couverture, ou chaîne vide
 * @property {number} post_count
 * @property {SourceEntry[]} entries
 */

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
 * @property {{text: string}[]} [essential]
 * @property {{topics: PublishedTopic[]}[]} sections
 */

/**
 * Écrit a-lire.txt et sources.json, sauf si l'édition a déjà été figée après son bouclage :
 * l'IA et la publication travaillent ainsi sur le même contenu.
 * @param {TweetStore} store
 * @param {Date} now
 * @param {{reading: string, sources: string, published: string, preferred: string}} paths
 */
export async function prepareEdition(store, now, paths) {
    const edition = findEdition(now);
    if (isFrozen(await readJson(paths.sources, null), edition)) {
        return;
    }

    const published = await readJson(paths.published, null);
    const tweets = selectTweets(store, edition);
    const preferred = await readPreferredSources(paths.preferred);
    const infos = collectInformation(store, tweets, preferred);

    await writeJson(paths.sources, buildSources(store, edition, tweets.length, infos));
    await writeFile(paths.reading, buildReading(store, edition, tweets.length, infos, preferred.sites, published), "utf8");
}

/**
 * @param {SourcesFile|null} sources
 * @param {Edition} edition
 */
function isFrozen(sources, edition) {
    return sources?.date === edition.date
        && sources.edition === edition.hour
        && sources.generated_at >= edition.end;
}

/**
 * Informations utiles, des plus relayées aux moins relayées.
 * @param {TweetStore} store
 * @param {import("./syndication.mjs").Tweet[]} tweets
 * @param {PreferredSources} preferred
 * @returns {Information[]}
 */
export function collectInformation(store, tweets, preferred) {
    const groups = groupTweets(tweets, (tweet) => findArticles(store, tweet));
    const stories = buildStories(groups)
        .map((story) => describeStory(story, preferred, store))
        .sort((a, b) => b.sourceCount - a.sourceCount
            || b.isPreferred - a.isPreferred
            || a.infos[0].latestAt.localeCompare(b.infos[0].latestAt));

    return stories.flatMap((story) => story.infos).filter(isUseful);
}

/**
 * Compte les sources du sujet entier : reprises, relais et formulations différentes.
 * @param {TweetGroup[]} groups
 * @param {TweetStore} store
 * @param {PreferredSources} preferred
 * @returns {{sourceCount: number, isPreferred: boolean, infos: Information[]}}
 */
function describeStory(groups, preferred, store) {
    const tweets = groups.flatMap((group) => [...group.tweets, ...group.relays]);
    const sourceCount = countSources(tweets);
    const storyNumber = groups[0].lead.number;
    const infos = groups.map((group) => createInformation(group, sourceCount, storyNumber, preferred, store));
    return {
        sourceCount,
        isPreferred: infos.some((info) => info.isPreferred),
        infos,
    };
}

/**
 * @param {TweetGroup} group
 * @param {TweetStore} store
 * @param {number} sourceCount
 * @param {number} storyNumber
 * @param {PreferredSources} preferred
 * @returns {Information}
 */
function createInformation(group, sourceCount, storyNumber, preferred, store) {
    const preferredArticles = group.articles.filter((article) => isPreferredSite(article.url, preferred));
    const otherArticles = group.articles.filter((article) => !preferredArticles.includes(article));

    return {
        group,
        sourceCount,
        storyNumber,
        articles: [...preferredArticles, ...otherArticles],
        fallback: unresolvedMediaLink(store, group.tweets),
        isPreferred: preferredArticles.length > 0 || group.tweets.some((tweet) => isPreferredTweet(tweet, preferred)),
        latestAt: group.tweets.at(-1).created_at,
    };
}

/** @param {Information} info */
function isUseful({ group, articles }) {
    if (PROMOTION_PATTERN.test(group.text)) {
        return false;
    }
    return group.text.length >= MIN_TEXT_LENGTH
        || (!group.subject && cleanQuote(group.lead).length >= MIN_TEXT_LENGTH)
        || (!group.subject && articles.some((article) => article.title !== ""));
}

// ---------------------------------------------------------------------------
// sources.json
// ---------------------------------------------------------------------------

/**
 * @param {TweetStore} store
 * @param {Edition} edition
 * @param {number} postCount
 * @param {Information[]} infos
 * @returns {SourcesFile}
 */
export function buildSources(store, edition, postCount, infos) {
    return {
        date: edition.date,
        edition: edition.hour,
        period_start: edition.start,
        period_end: edition.end,
        generated_at: store.updated_at,
        coverage: describeCoverage(store, edition),
        post_count: postCount,
        entries: infos.map(({ group, sourceCount, storyNumber, articles }) => ({
            number: group.lead.number,
            aliases: group.tweets.map((tweet) => tweet.number),
            source_count: sourceCount,
            story: storyNumber,
            posts: [
                ...group.tweets.map((tweet) => describePost(tweet, "publication")),
                ...group.relays.map((tweet) => describePost(tweet, "relais")),
            ],
            articles,
        })),
    };
}

/**
 * @param {import("./syndication.mjs").Tweet} tweet
 * @param {"publication"|"relais"} role
 * @returns {SourcePost}
 */
function describePost(tweet, role) {
    return {
        account: tweet.author_name,
        published_at: formatParis(tweet.created_at),
        url: tweet.url,
        ...(tweet.photo ? {photo: tweet.photo} : {}),
        role,
    };
}

// ---------------------------------------------------------------------------
// a-lire.txt
// ---------------------------------------------------------------------------

/**
 * @param {TweetStore} store
 * @param {Edition} edition
 * @param {number} postCount
 * @param {Information[]} infos
 * @param {string[]} sites
 * @param {PublishedEdition|null} previous   Dernière édition de 20 h en ligne
 * @returns {string}
 */
export function buildReading(store, edition, postCount, infos, sites, previous) {
    const parts = [
        buildHeader(store, edition, postCount, infos.length, sites),
        ...buildPreviousTopics(edition, previous),
        "## INFOS",
        ...buildLines(infos),
    ];
    return `${parts.join("\n")}\n`;
}

/**
 * Les lignes d'un même sujet se suivent ; « ↳ » les rattache à la première.
 * @param {Information[]} infos
 * @returns {string[]}
 */
function buildLines(infos) {
    return infos.map((info, index) => {
        const isContinuation = infos[index - 1]?.storyNumber === info.storyNumber;
        return `${isContinuation ? "  ↳ " : ""}${describeInformation(info, isContinuation)}`;
    });
}

/**
 * @param {TweetStore} store
 * @param {Edition} edition
 * @param {number} postCount
 * @param {number} infoCount
 * @param {string[]} sites
 */
function buildHeader(store, edition, postCount, infoCount, sites) {
    const lines = [
        `# Le Phare, édition ${edition.date} ${edition.hour} h`,
        `Période : ${formatParis(edition.start)} → ${formatParis(edition.end)} (Paris). Dernier relevé : ${formatParis(store.updated_at)}.`,
        `${postCount} posts, ${infoCount} infos, des plus reprises aux moins reprises.`,
        "Format : numéro, « + » si un article est lié, « ★ » si l'info vient d'une source préférée, « xN » pour N sources distinctes sur le sujet, heure, « @compte : » si c'est le propos d'une personne, texte, « // » résumé de l'article, « <adresse> » de l'article à lire. « ↳ » : même sujet que la ligne du dessus.",
        "Si deux bilans diffèrent, l'heure la plus tardive fait foi.",
        `Sites préférés : ${sites.join(", ")}.`,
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
    const essential = (previous.essential ?? []).map(({ text }) => text);
    const visible = countWords([...essential, ...topics.flatMap(({ title, summary }) => [title, summary])]);
    const details = countWords(topics.flatMap(({ detail }) => detail));
    return [
        `## SUJETS DE LA VEILLE (déjà en ligne : ${visible} mots visibles, ${visible + details} avec les détails)`,
        ...topics.map((topic) => `${topic.id} | ${topic.title} | ${firstSentence(topic.summary)}`),
    ];
}

/** @param {string[]} texts */
function countWords(texts) {
    return texts.join(" ").split(/\s+/).filter(Boolean).length;
}

/** @param {string} text */
function firstSentence(text) {
    return text.match(/^.+?[.!?](?=\s+\p{Lu}|$)/u)?.[0] ?? text;
}

/**
 * @param {Information} info
 * @param {boolean} isContinuation   La ligne précédente donne déjà le nombre de sources
 */
function describeInformation({ group, sourceCount, articles, fallback, isPreferred, latestAt }, isContinuation) {
    const [article] = articles;

    const marks = [`${group.lead.number}${article ? "+" : ""}${isPreferred ? "★" : ""}`];
    if (sourceCount > 1 && !isContinuation) {
        marks.push(`x${sourceCount}`);
    }
    marks.push(formatParis(latestAt).slice(11).replace(":", "h"));
    if (!group.fromMedia) {
        marks.push(`@${findSpeaker(group.lead)} :`);
    }

    const text = group.text.length >= MIN_TEXT_LENGTH ? group.text : completeText(group.text, article);
    const parts = [...marks, shorten(text, MAX_TEXT_LENGTH), describeQuote(group), describeArticle(text, article)];
    if (article && (sourceCount > 1 || fallback)) {
        parts.push(`<${article.url}>`);
    } else if (fallback) {
        parts.push(`[${fallback.media} à vérifier : ${fallback.url}]`);
    }
    return parts.filter(Boolean).join(" ");
}

/**
 * Renvoie au numéro de l'information citée si elle est dans la liste, sinon en donne un extrait.
 * @param {TweetGroup} group
 */
function describeQuote(group) {
    if (group.subject) {
        return `[à propos du ${group.subject.lead.number}]`;
    }
    const quote = cleanQuote(group.lead);
    return quote === "" ? "" : `[cite @${group.lead.quoted_author} : ${shorten(quote, MAX_QUOTE_LENGTH)}]`;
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
    const description = article?.description ?? "";
    if (description === "" || text.length >= SHORT_TEXT_LENGTH || text.includes(description.slice(0, MIN_TEXT_LENGTH))) {
        return "";
    }
    return `// ${description}`;
}
