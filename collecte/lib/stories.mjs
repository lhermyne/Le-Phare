/**
 * Rapproche les informations qui parlent du même événement avec des mots différents.
 * Elles gardent chacune leur texte, mais leurs sources sont comptées ensemble.
 */

/** Similarité minimale avec le premier texte du sujet, entre 0 et 1. */
const MIN_SIMILARITY = 0.25;
const MIN_SHARED_WORDS = 3;
const MIN_WORD_LENGTH = 4;

/** @typedef {import("./grouping.mjs").TweetGroup} TweetGroup */
/** @typedef {Map<string, number>} WordWeights */

/**
 * Seules les informations des médias sont rapprochées : un avis reste isolé.
 * Chacune est comparée au premier texte du sujet, pour éviter les rapprochements en chaîne.
 * @param {TweetGroup[]} groups
 * @returns {TweetGroup[][]}
 */
export function buildStories(groups) {
    const wordsByGroup = new Map(groups.map((group) => [group, readWords(group)]));
    const rarity = measureRarity([...wordsByGroup.values()]);
    const stories = [];

    for (const group of groups) {
        const weights = weighWords(wordsByGroup.get(group), rarity);
        const story = group.fromMedia ? findClosestStory(stories, weights) : null;

        if (story) {
            story.groups.push(group);
        } else {
            stories.push({ groups: [group], weights, isOpen: group.fromMedia });
        }
    }
    return stories.map((story) => story.groups);
}

/**
 * @param {{groups: TweetGroup[], weights: WordWeights, isOpen: boolean}[]} stories
 * @param {WordWeights} weights
 */
function findClosestStory(stories, weights) {
    let closest = null;
    let best = MIN_SIMILARITY;

    for (const story of stories) {
        if (!story.isOpen) {
            continue;
        }
        const similarity = compare(story.weights, weights);
        if (similarity >= best) {
            best = similarity;
            closest = story;
        }
    }
    return closest;
}

/**
 * Le titre et le résumé de l'article précisent un tweet souvent allusif.
 * @param {TweetGroup} group
 * @returns {Set<string>}
 */
function readWords(group) {
    const [article] = group.articles;
    const text = `${group.text} ${article?.title ?? ""} ${article?.description ?? ""}`;
    const plain = text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
    return new Set((plain.match(/[a-z0-9]+/g) ?? []).filter((word) => word.length >= MIN_WORD_LENGTH));
}

/**
 * Un mot rare, comme un nom propre, rapproche plus qu'un mot courant.
 * @param {Set<string>[]} wordSets
 * @returns {Map<string, number>}
 */
function measureRarity(wordSets) {
    const frequency = new Map();
    for (const words of wordSets) {
        for (const word of words) {
            frequency.set(word, (frequency.get(word) ?? 0) + 1);
        }
    }

    const rarity = new Map();
    for (const [word, count] of frequency) {
        rarity.set(word, Math.log(1 + wordSets.length / count));
    }
    return rarity;
}

/**
 * Poids ramenés à une norme de 1, pour que la longueur du texte ne joue pas.
 * @param {Set<string>} words
 * @param {Map<string, number>} rarity
 * @returns {WordWeights}
 */
function weighWords(words, rarity) {
    const norm = Math.hypot(...[...words].map((word) => rarity.get(word))) || 1;
    return new Map([...words].map((word) => [word, rarity.get(word) / norm]));
}

/**
 * @param {WordWeights} left
 * @param {WordWeights} right
 */
function compare(left, right) {
    let similarity = 0;
    let shared = 0;
    for (const [word, weight] of left) {
        if (right.has(word)) {
            similarity += weight * right.get(word);
            shared++;
        }
    }
    return shared >= MIN_SHARED_WORDS ? similarity : 0;
}
