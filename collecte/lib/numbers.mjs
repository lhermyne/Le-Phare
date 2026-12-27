/**
 * Numéros courts des tweets. Ils remplacent, dans la rédaction, le compte, l'heure
 * et le lien : un programme les retrouve ensuite dans tweets.json.
 */

/** @typedef {import("./syndication.mjs").Tweet} Tweet */

/**
 * Donne à chaque nouveau tweet le plus petit numéro libre, du plus ancien au plus récent.
 * Un numéro ne redevient libre qu'à la purge du tweet : il ne change donc jamais
 * tant que le tweet peut servir à une édition.
 * @param {Tweet[]} tweets
 */
export function assignNumbers(tweets) {
    const used = new Set();
    for (const tweet of tweets) {
        if (tweet.number) {
            used.add(tweet.number);
        }
    }

    const unnumbered = tweets
        .filter((tweet) => !tweet.number)
        .sort((a, b) => a.created_at.localeCompare(b.created_at));

    let candidate = 1;
    for (const tweet of unnumbered) {
        while (used.has(candidate)) {
            candidate++;
        }
        tweet.number = candidate;
        used.add(candidate);
    }
}
