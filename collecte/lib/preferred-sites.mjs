/**
 * Sites préférés, lus dans redaction/sites-preferes.txt. La liste se modifie sur GitHub,
 * sans toucher au crawler.
 */

import { readFile } from "node:fs/promises";

/**
 * @param {string} path
 * @returns {Promise<string[]>} Domaines, du plus au moins prioritaire ; vide si le fichier manque
 */
export async function readPreferredSites(path) {
    let content;
    try {
        content = await readFile(path, "utf8");
    } catch (error) {
        if (error.code === "ENOENT") {
            return [];
        }
        throw error;
    }

    const sites = content.split(/\r?\n/).map(readDomain).filter(Boolean);
    return [...new Set(sites)];
}

/**
 * Accepte un domaine seul ou une adresse complète collée depuis le navigateur.
 * @param {string} line
 */
function readDomain(line) {
    return line
        .replace(/#.*$/, "")
        .trim()
        .toLowerCase()
        .replace(/^https?:\/\//, "")
        .replace(/^www\./, "")
        .replace(/\/.*$/, "");
}

/**
 * Rang du site dans la liste, ou l'infini s'il n'y est pas.
 * @param {string} url
 * @param {string[]} sites
 */
export function findPreferenceRank(url, sites) {
    const { hostname } = new URL(url);
    const rank = sites.findIndex((site) => hostname === site || hostname.endsWith(`.${site}`));
    return rank === -1 ? Infinity : rank;
}
