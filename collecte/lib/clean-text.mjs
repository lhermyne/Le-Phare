/**
 * Texte d'un tweet débarrassé de ce qui ne sert pas à la rédaction : liens, emojis,
 * renvois vers une chaîne ou une émission.
 */

const URL_PATTERN = /https?:\/\/\S+/g;
const EMOJI_PATTERN = /[\p{Extended_Pictographic}\p{Regional_Indicator}\u{FE0F}\u{200D}\u{20E3}\u{1F3FB}-\u{1F3FF}\u{E0000}-\u{E007F}]/gu;
const BOILERPLATE_PATTERNS = [
    /(?:➡️?|👉|→)?\s*(?:Toute l['’]info(?:rmation)? est à retrouver|Plus d['’]infos?|À lire|Lire l['’]article|Lire la suite)(?: sur| ici)?\s*:?\s*(?=https?:|$)/giu,
    /\bPar (?:Boulevard Voltaire)\b/g,
];

/** @typedef {import("./syndication.mjs").Tweet} Tweet */

/**
 * Texte propre au compte, sans le tweet qu'il cite.
 * @param {Tweet} tweet
 * @returns {string}
 */
export function cleanText(tweet) {
    return clean(tweet.text);
}

/**
 * Texte du tweet cité, ou chaîne vide.
 * @param {Tweet} tweet
 * @returns {string}
 */
export function cleanQuote(tweet) {
    return tweet.quoted_text ? clean(tweet.quoted_text) : "";
}

/** @param {string} raw */
function clean(raw) {
    let text = raw.normalize("NFKC");
    for (const pattern of BOILERPLATE_PATTERNS) {
        text = text.replace(pattern, " ");
    }
    return text
        .replace(URL_PATTERN, " ")
        .replace(EMOJI_PATTERN, " ")
        .replace(/[➡→⬇►▶]/gu, " ")
        .replace(/\s+/g, " ")
        .replace(/[\s|:–-]+$/u, "")
        .trim();
}
