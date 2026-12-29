/**
 * Fiche des articles liés dans les tweets : adresse finale, média, titre, description
 * et date. Seules les métadonnées publiques de la page sont lues, jamais le texte de
 * l'article, car ces fichiers sont publiés.
 */

import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";

import { shorten } from "./shorten.mjs";

const URL_PATTERN = /https?:\/\/[^\s<>"»]+/g;
const TRAILING_PUNCTUATION = /[.,;:!?)\]…]+$/;
/** Le crawler s'annonce : plusieurs médias refusent un faux navigateur mais l'acceptent ainsi. */
const USER_AGENT = "LePhare/1.0 (+https://github.com/lhermyne/Le-Phare)";

const MAX_LINKS_PER_RUN = 150;
const CONCURRENCY = 4;
const MAX_ATTEMPTS = 3;
const MAX_REDIRECTS = 6;
const TIMEOUT_MS = 10_000;
const MAX_HTML_BYTES = 600_000;
const MAX_DESCRIPTION_LENGTH = 300;
/** Un chemin plus court est celui d'un raccourcisseur de liens ou d'une page d'accueil. */
const MIN_ARTICLE_PATH_LENGTH = 25;

/** Réseaux sociaux et vidéos : ce ne sont pas des articles. */
const IGNORED_HOSTS = [
    "x.com", "twitter.com", "t.co", "t.me", "youtube.com", "youtu.be", "facebook.com",
    "instagram.com", "tiktok.com", "odysee.com", "rumble.com", "news.google.com",
];

/** Les liens viennent d'internet : le crawler ne doit jamais visiter le réseau local. */
const PRIVATE_ADDRESSES = new BlockList();
for (const [network, prefix] of [
    ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8],
    ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.168.0.0", 16], ["224.0.0.0", 3],
]) {
    PRIVATE_ADDRESSES.addSubnet(network, prefix, "ipv4");
}
for (const [network, prefix] of [["::", 127], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8]]) {
    PRIVATE_ADDRESSES.addSubnet(network, prefix, "ipv6");
}

/** @typedef {import("./store.mjs").TweetStore} TweetStore */
/** @typedef {import("./syndication.mjs").Tweet} Tweet */

/**
 * @typedef {Object} Article
 * @property {string} url
 * @property {string} media
 * @property {string} title        Vide si le média refuse la lecture automatique
 * @property {string} description  Idem
 * @property {string|null} published_at   Date annoncée par la page
 */

/**
 * @typedef {Object} LinkRecord
 * @property {number} attempts
 * @property {boolean} done               Lien traité, ou abandonné après MAX_ATTEMPTS
 * @property {Article|null} article
 */

/**
 * Complète `store.links` pour les liens encore inconnus et oublie ceux des tweets purgés.
 * @param {TweetStore} store
 * @param {(url: string) => Promise<Article|null>} [readArticle]
 * @returns {Promise<{read: number, failed: number}>}
 */
export async function enrichLinks(store, readArticle = fetchArticle) {
    const urls = new Set(store.tweets.flatMap(extractUrls));
    const known = store.links ?? {};

    store.links = {};
    for (const url of urls) {
        store.links[url] = known[url] ?? { attempts: 0, done: false, article: null };
    }

    const pending = [...urls].filter((url) => !store.links[url].done).slice(0, MAX_LINKS_PER_RUN);
    const result = { read: 0, failed: 0 };

    async function work() {
        while (pending.length > 0) {
            const url = pending.shift();
            const succeeded = await updateRecord(store.links[url], url, readArticle);
            result[succeeded ? "read" : "failed"]++;
        }
    }

    await Promise.all(Array.from({ length: CONCURRENCY }, work));
    return result;
}

/**
 * @param {LinkRecord} record
 * @param {string} url
 * @param {(url: string) => Promise<Article|null>} readArticle
 * @returns {Promise<boolean>}
 */
async function updateRecord(record, url, readArticle) {
    record.attempts++;
    try {
        record.article = await readArticle(url);
        record.done = true;
        return true;
    } catch {
        record.done = record.attempts >= MAX_ATTEMPTS;
        return false;
    }
}

const shortMedia = new Map([
    ["l.leparisien.fr", "Le Parisien"],
    ["l.lepoint.fr", "Le Point"],
]);

/**
 * Un seul raccourci de presse en secours pour le fil, jamais une fiche validée.
 * @param {TweetStore} store
 * @param {Tweet[]} tweets
 * @returns {{url: string, media: string}|null}
 */
export function unresolvedMediaLink(store, tweets) {
    for (const tweet of tweets) {
        for (const url of extractUrls(tweet)) {
            const record = store.links?.[url];
            if (!record?.attempts || record.article || !URL.canParse(url)) {
                continue;
            }
            const target = new URL(url);
            const media = shortMedia.get(target.hostname);
            if (media && target.protocol === "https:" && !target.username && !target.password &&
                !target.port && target.pathname !== "/") {
                return {url, media};
            }
        }
    }
    return null;
}

/**
 * Articles liés dans un tweet, sans doublon.
 * @param {TweetStore} store
 * @param {Tweet} tweet
 * @returns {Article[]}
 */
export function findArticles(store, tweet) {
    const byUrl = new Map();
    for (const url of extractUrls(tweet)) {
        const article = store.links?.[url]?.article;
        if (article) {
            byUrl.set(article.url, article);
        }
    }
    return [...byUrl.values()];
}

/** @param {Tweet} tweet */
export function extractUrls(tweet) {
    const text = `${tweet.text} ${tweet.quoted_text ?? ""}`;
    return (text.match(URL_PATTERN) ?? []).map((url) => url.replace(TRAILING_PUNCTUATION, ""));
}

// ---------------------------------------------------------------------------
// Lecture d'une page
// ---------------------------------------------------------------------------

/**
 * @param {string} url
 * @returns {Promise<Article|null>} null si le lien ne mène pas à un article
 */
export async function fetchArticle(url) {
    const signal = AbortSignal.timeout(TIMEOUT_MS);
    let current = new URL(url);

    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
        if (isIgnored(current)) {
            return null;
        }
        await assertPublic(current);

        const response = await fetch(current, {
            redirect: "manual",
            signal,
            headers: { "User-Agent": USER_AGENT, "Accept-Language": "fr-FR,fr;q=0.9" },
        });

        const location = response.headers.get("location");
        if (response.status >= 300 && response.status < 400 && location) {
            await response.body?.cancel();
            current = new URL(location, current);
            continue;
        }
        if (!response.ok) {
            await response.body?.cancel();
            return describeRefusedPage(response.status, current);
        }
        if (!response.headers.get("content-type")?.includes("html")) {
            await response.body?.cancel();
            return null;
        }

        const html = await readHead(response);
        const target = readMetaRefresh(html, current);
        if (target) {
            current = target;
            continue;
        }
        return parseArticle(html, current);
    }

    throw new Error("Trop de redirections");
}

/**
 * Le refus du média est respecté : seule l'adresse, déjà connue par le lien, est gardée.
 * @param {number} status
 * @param {URL} url
 * @returns {Article}
 */
function describeRefusedPage(status, url) {
    const isRefusal = [401, 402, 403, 429].includes(status);
    if (!isRefusal || url.protocol !== "https:" || url.pathname.length < MIN_ARTICLE_PATH_LENGTH) {
        throw new Error(`HTTP ${status}`);
    }
    return {
        url: withoutTracking(url).href,
        media: url.hostname.replace(/^www\./, ""),
        title: "",
        description: "",
        published_at: null,
    };
}

/** @param {URL} url */
function isIgnored(url) {
    return IGNORED_HOSTS.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`));
}

/** @param {URL} url */
async function assertPublic(url) {
    if (url.protocol !== "https:" && url.protocol !== "http:") {
        throw new Error("Protocole refusé");
    }

    const hostname = url.hostname.replace(/^\[|\]$/g, "");
    const addresses = await lookup(hostname, { all: true });
    for (const { address } of addresses) {
        const family = isIP(address) === 6 ? "ipv6" : "ipv4";
        if (PRIVATE_ADDRESSES.check(address, family)) {
            throw new Error("Adresse privée refusée");
        }
    }
}

/**
 * Redirection écrite dans la page, utilisée par les liens courts de plusieurs médias.
 * @param {string} html
 * @param {URL} pageUrl
 * @returns {URL|null}
 */
function readMetaRefresh(html, pageUrl) {
    const tag = html.match(/<meta\s[^>]*http-equiv=["']refresh["'][^>]*>/i)?.[0];
    const target = tag ? readAttribute(tag, "content")?.match(/url=(.+)$/i)?.[1] : null;
    if (!target || !URL.canParse(target, pageUrl)) {
        return null;
    }

    const url = new URL(target, pageUrl);
    return url.hostname === pageUrl.hostname ? null : url;
}

/**
 * Lit la page jusqu'à la fin de son en-tête, seul endroit utile.
 * @param {Response} response
 */
async function readHead(response) {
    const charset = response.headers.get("content-type").match(/charset=["']?([\w-]+)/i)?.[1] ?? "utf-8";
    const decoder = new TextDecoder(charset);
    let html = "";
    let bytes = 0;

    for await (const chunk of response.body) {
        bytes += chunk.length;
        html += decoder.decode(chunk, { stream: true });
        if (bytes >= MAX_HTML_BYTES || /<\/head>/i.test(html)) {
            break;
        }
    }
    return html;
}

/**
 * @param {string} html
 * @param {URL} pageUrl
 * @returns {Article|null}
 */
export function parseArticle(html, pageUrl) {
    const meta = readMeta(html);
    const url = chooseUrl(html, pageUrl);
    const title = meta.get("og:title") ?? decodeEntities(html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1] ?? "");

    if (url.protocol !== "https:" || url.pathname === "/" || title === "") {
        return null;
    }

    return {
        url: url.href,
        media: meta.get("og:site_name") ?? url.hostname.replace(/^www\./, ""),
        title,
        description: shorten(meta.get("og:description") ?? meta.get("description") ?? "", MAX_DESCRIPTION_LENGTH),
        published_at: meta.get("article:published_time")
            ?? html.match(/"datePublished"\s*:\s*"([^"]+)"/)?.[1]
            ?? null,
    };
}

/**
 * @param {string} html
 * @returns {Map<string, string>}
 */
function readMeta(html) {
    const meta = new Map();
    for (const [tag] of html.matchAll(/<meta\s[^>]*>/gi)) {
        const name = (readAttribute(tag, "property") ?? readAttribute(tag, "name"))?.toLowerCase();
        const content = readAttribute(tag, "content");
        if (name && content && !meta.has(name)) {
            meta.set(name, content);
        }
    }
    return meta;
}

/**
 * @param {string} tag
 * @param {string} name
 */
function readAttribute(tag, name) {
    const match = tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i"));
    return match ? decodeEntities(match[1] ?? match[2]) : null;
}

/**
 * Adresse canonique si elle reste sur le même site, sinon celle de la page sans suivi.
 * @param {string} html
 * @param {URL} pageUrl
 */
function chooseUrl(html, pageUrl) {
    const tag = html.match(/<link\s[^>]*rel=["']canonical["'][^>]*>/i)?.[0];
    const canonical = tag ? readAttribute(tag, "href") : null;

    if (canonical && URL.canParse(canonical, pageUrl)) {
        const candidate = new URL(canonical, pageUrl);
        if (candidate.hostname === pageUrl.hostname && candidate.protocol === "https:" && candidate.pathname !== "/") {
            return withoutTracking(candidate);
        }
    }
    return withoutTracking(pageUrl);
}

/** @param {URL} pageUrl */
function withoutTracking(pageUrl) {
    const url = new URL(pageUrl);
    url.hash = "";
    for (const name of [...url.searchParams.keys()]) {
        if (/^(amp;)*(utm_|at_|ns_|wt\.|xtor|fbclid|gclid|mrfcid|ito$|syn-)/i.test(name)) {
            url.searchParams.delete(name);
        }
    }
    return url;
}

const NAMED_ENTITIES = {
    amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: " ", laquo: "«", raquo: "»",
    rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", hellip: "…", ndash: "–", mdash: "—", euro: "€",
    eacute: "é", egrave: "è", ecirc: "ê", euml: "ë", agrave: "à", acirc: "â", ccedil: "ç",
    icirc: "î", iuml: "ï", ocirc: "ô", ugrave: "ù", ucirc: "û", oelig: "œ", Eacute: "É",
};

/** @param {string} text */
function decodeEntities(text) {
    return text
        .replace(/&#x([\da-f]{1,6});/gi, (entity, code) => decodeCodePoint(entity, Number.parseInt(code, 16)))
        .replace(/&#(\d{1,7});/g, (entity, code) => decodeCodePoint(entity, Number(code)))
        .replace(/&(\w+);/g, (entity, name) => NAMED_ENTITIES[name] ?? entity)
        .replace(/\s+/g, " ")
        .trim();
}

/**
 * @param {string} entity
 * @param {number} code
 */
function decodeCodePoint(entity, code) {
    return code > 0 && code <= 0x10FFFF ? String.fromCodePoint(code) : entity;
}
