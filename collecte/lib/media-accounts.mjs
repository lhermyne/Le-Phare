/**
 * Ce que le crawler sait des comptes : médias et éditions d'un même média.
 */

/**
 * Comptes de médias et d'institutions, en minuscules, avec le nom de leur rédaction.
 * Deux comptes d'une même rédaction ne comptent que pour une source.
 */
const OUTLETS = new Map([
    ["cnews", "cnews"], ["cnews_sport", "cnews"],
    ["le_parisien", "le-parisien"], ["leparisien_pol", "le-parisien"],
    ["le_figaro", "le-figaro"], ["figaro_culture", "le-figaro"], ["lefigarobourse", "le-figaro"],
    ["valeurs", "valeurs-actuelles"], ["vaplus_", "valeurs-actuelles"],
    ["f_desouche", "fdesouche"], ["frdesouche", "fdesouche"],
    ["europe1", "europe-1"], ["bvoltaire", "boulevard-voltaire"], ["lemediaen442", "media-en-442"],
    ["omerta_officiel", "omerta"], ["lejdd", "le-jdd"], ["lejdnews", "le-jdd"],
    ["frontieresmedia", "frontieres"], ["linfiltremedia", "frontieres"],
    ["radiocourtoisie", "radio-courtoisie"], ["ligne__droite", "radio-courtoisie"],
    ["cstrateges", "courrier-des-strateges"], ["frontpopoff", "front-populaire"],
    ["occidentismedia", "occidentis"], ["lafuriaoff", "la-furia"], ["france_soir", "france-soir"],
    ["tocsin_media", "tocsin"], ["revueconflits", "conflits"], ["ojim_france", "ojim"],
    ["sudradio", "sud-radio"], ["breizh_info", "breizh-info"], ["tvlofficiel", "tvl"], ["euro_libertes", "eurolibertes"],
    ["maglincorrect", "l-incorrect"], ["franctireurmag", "franc-tireur"], ["agoravox", "agoravox"],
    ["lepoint", "le-point"], ["lesechos", "les-echos"], ["mariannelemag", "marianne"],
    ["lacroix", "la-croix"], ["institutiliade", "institut-iliade"],
    ["lexpress", "l-express"], ["afpfr", "afp"], ["afp", "afp"],
    ["lcp", "lcp"], ["causeur", "causeur"],
    ["burdigalapresse", "burdigala-presse"], ["infomdia", "medias-presse-info"],
    ["lecrayonmedia", "le-crayon"], ["gendarmerie", "gendarmerie"], ["policenationale", "police"],
    ["armees_gouv", "armees"], ["gouvernementfr", "gouvernement"],
    ["interieur_gouv", "interieur"], ["beauvau_alerte", "interieur"], ["justice_gouv", "justice"],
    ["elysee", "elysee"], ["senat", "senat"], ["assembleenat", "assemblee"],
    ["conseil_constit", "conseil-constitutionnel"], ["courdecassation", "cour-de-cassation"],
    ["observatoireid", "observatoire-immigration"], ["hexagone_org", "hexagone"],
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
