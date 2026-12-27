/**
 * Sources préférées, lues dans redaction/sources-preferees.txt. La liste se modifie sur
 * GitHub, sans toucher au crawler.
 */

import { readFile } from "node:fs/promises";

/**
 * @typedef {Object} PreferredSources
 * @property {string[]} sites          Domaines, sans « www. »
 * @property {Set<string>} accounts    Comptes X, sans « @ », en minuscules
 */

/** @returns {PreferredSources} */
export function createEmptySources() {
    return { sites: [], accounts: new Set() };
}

/**
 * @param {string} path
 * @returns {Promise<PreferredSources>} Listes vides si le fichier manque
 */
export async function readPreferredSources(path) {
    try {
        return parsePreferredSources(await readFile(path, "utf8"));
    } catch (error) {
        if (error.code === "ENOENT") {
            return createEmptySources();
        }
        throw error;
    }
}

/**
 * @param {string} content
 * @returns {PreferredSources}
 */
export function parsePreferredSources(content) {
    const sources = createEmptySources();
    for (const line of content.split(/\r?\n/)) {
        const entry = line.replace(/#.*$/, "").trim().toLowerCase();
        if (entry.startsWith("@")) {
            sources.accounts.add(entry.slice(1));
        } else if (entry !== "") {
            sources.sites.push(readDomain(entry));
        }
    }
    sources.sites = [...new Set(sources.sites)];
    return sources;
}

/**
 * Accepte un domaine seul ou une adresse complète collée depuis le navigateur.
 * @param {string} entry
 */
function readDomain(entry) {
    return entry
        .replace(/^https?:\/\//, "")
        .replace(/^www\./, "")
        .replace(/\/.*$/, "");
}

/**
 * @param {string} url
 * @param {PreferredSources} sources
 */
export function isPreferredSite(url, sources) {
    const { hostname } = new URL(url);
    return sources.sites.some((site) => hostname === site || hostname.endsWith(`.${site}`));
}

/**
 * @param {import("./syndication.mjs").Tweet} tweet
 * @param {PreferredSources} sources
 */
export function isPreferredTweet(tweet, sources) {
    return [tweet.author, tweet.retweeted_author]
        .some((account) => account !== null && sources.accounts.has(account.toLowerCase()));
}
