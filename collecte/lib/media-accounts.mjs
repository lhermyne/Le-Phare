/**
 * Ce que le crawler sait des comptes : médias, éditions d'un même média et sources préférées.
 */

/**
 * Comptes de médias et d'institutions, en minuscules, avec le nom de leur rédaction.
 * Deux comptes d'une même rédaction ne comptent que pour une source.
 */
const OUTLETS = new Map([
    ["cnews", "cnews"], ["cnews_sport", "cnews"],
    ["le_parisien", "le-parisien"], ["leparisien_pol", "le-parisien"],
    ["le_figaro", "le-figaro"], ["figaro_culture", "le-figaro"],
    ["valeurs", "valeurs-actuelles"], ["vaplus_", "valeurs-actuelles"],
    ["f_desouche", "fdesouche"], ["frdesouche", "fdesouche"],
    ["europe1", "europe-1"], ["bvoltaire", "boulevard-voltaire"], ["lemediaen442", "media-en-442"],
    ["omerta_officiel", "omerta"], ["lejdd", "le-jdd"], ["sudradio", "sud-radio"],
    ["breizh_info", "breizh-info"], ["tvlofficiel", "tvl"], ["euro_libertes", "eurolibertes"],
    ["maglincorrect", "l-incorrect"], ["franctireurmag", "franc-tireur"], ["agoravox", "agoravox"],
    ["lepoint", "le-point"], ["lexpress", "l-express"], ["afpfr", "afp"], ["causeur", "causeur"],
    ["burdigalapresse", "burdigala-presse"], ["infomdia", "medias-presse-info"],
    ["lecrayonmedia", "le-crayon"], ["gendarmerie", "gendarmerie"], ["policenationale", "police"],
    ["armees_gouv", "armees"], ["gouvernementfr", "gouvernement"],
    ["observatoireid", "observatoire-immigration"], ["hexagone_org", "hexagone"],
]);

/** Sites à consulter en priorité, repris de redaction/SOURCES.md. */
const PREFERRED_SITES = [
    "frontieresmedia.fr", "bvoltaire.fr", "rc.fr", "cnews.fr", "europe1.fr", "lemediaen442.fr",
    "omertamedia.fr", "lejdd.fr", "valeursactuelles.com", "sudradio.fr", "fdesouche.com", "tvl.fr",
    "eurolibertes.com", "breizh-info.com", "lincorrect.org", "revue-elements.com", "frontpopulaire.fr",
    "lecourrierdesstrateges.fr", "tribunepopulaire.com", "unebonnedroite.fr", "lafuria.fr",
    "ripostelaique.com", "polemia.com", "occidentis.fr", "marc-vanguard.com", "lemediapourtous.fr",
    "francesoir.fr", "lefigaro.fr",
];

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
    return OUTLETS.has(findSpeaker(tweet).toLowerCase());
}

/**
 * Nombre de sources distinctes de la liste parmi ces tweets.
 * @param {Tweet[]} tweets
 */
export function countSources(tweets) {
    const sources = tweets.map((tweet) => {
        const account = tweet.author.toLowerCase();
        return OUTLETS.get(account) ?? account;
    });
    return new Set(sources).size;
}

/** @param {string} url */
export function isPreferredSite(url) {
    const { hostname } = new URL(url);
    return PREFERRED_SITES.some((site) => hostname === site || hostname.endsWith(`.${site}`));
}
