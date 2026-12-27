/**
 * Comptes de médias et d'institutions, en minuscules. Leurs informations sont données
 * sans auteur ; pour les autres comptes, l'auteur est indiqué car c'est un propos à attribuer.
 */
const MEDIA_ACCOUNTS = new Set([
    "cnews", "cnews_sport", "le_parisien", "leparisien_pol", "f_desouche", "europe1", "lepoint", "sudradio", "lejdd",
    "le_figaro", "figaro_culture", "bvoltaire", "valeurs", "vaplus_", "lexpress", "afpfr", "causeur",
    "breizh_info", "burdigalapresse", "infomdia", "franctireurmag", "agoravox", "tvlofficiel",
    "euro_libertes", "maglincorrect", "omerta_officiel", "lecrayonmedia", "gendarmerie",
    "policenationale", "armees_gouv", "gouvernementfr", "observatoireid", "hexagone_org",
]);

/** @typedef {import("./syndication.mjs").Tweet} Tweet */

/**
 * Compte à l'origine du texte : celui d'origine pour un retweet.
 * @param {Tweet} tweet
 */
export function findSpeaker(tweet) {
    return tweet.retweeted_author ?? tweet.author;
}

/** @param {Tweet} tweet */
export function isMediaTweet(tweet) {
    return MEDIA_ACCOUNTS.has(findSpeaker(tweet).toLowerCase());
}
