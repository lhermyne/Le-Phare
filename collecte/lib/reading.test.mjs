import assert from "node:assert/strict";
import { test } from "node:test";

import { enrichLinks, fetchArticle, parseArticle } from "./articles.mjs";
import { findEdition } from "./edition.mjs";
import { assignNumbers } from "./numbers.mjs";
import { buildReading, resolveNumber } from "./reading.mjs";
import { createEmptyStore, mergeTimeline } from "./store.mjs";

const EVENING = new Date("2026-12-27T19:01:00Z");

function createTweet(id, time, text, overrides = {}) {
    return {
        id,
        created_at: `2026-12-27T${time}:00.000Z`,
        author: "le_Parisien",
        author_name: "Le Parisien",
        type: "tweet",
        text,
        retweeted_author: null,
        quoted_author: null,
        quoted_text: null,
        lang: "fr",
        url: `https://x.com/le_Parisien/status/${id}`,
        ...overrides,
    };
}

function createStore(tweets) {
    const store = createEmptyStore("1");
    mergeTimeline(store, { listName: "Test", tweets }, { now: EVENING, windowHours: 26 });
    return store;
}

function readLines(store) {
    return buildReading(store, findEdition(EVENING), null).split("## INFOS\n")[1].trim().split("\n");
}

test("l'édition reste celle du bouclage pendant deux heures", () => {
    const evening = findEdition(new Date("2026-12-27T20:59:00Z"));
    const night = findEdition(new Date("2026-12-27T21:00:00Z"));

    assert.deepEqual([evening.date, evening.hour], ["2026-12-27", 20]);
    assert.deepEqual([night.date, night.hour], ["2026-12-28", 8]);
    assert.equal(Date.parse(evening.end) - Date.parse(evening.start), 24 * 3_600_000);
    assert.equal(Date.parse(night.end) - Date.parse(night.start), 12 * 3_600_000);
});

test("les bouclages suivent les changements d'heure", () => {
    const spring = findEdition(new Date("2027-03-28T05:30:00Z"));
    const autumn = findEdition(new Date("2027-10-31T06:30:00Z"));

    assert.deepEqual([spring.date, spring.hour, spring.end], ["2027-03-28", 8, "2027-03-28T06:00:00.000Z"]);
    assert.deepEqual([autumn.date, autumn.hour, autumn.end], ["2027-10-31", 8, "2027-10-31T07:00:00.000Z"]);
});

test("un numéro reste stable puis redevient libre après la purge", () => {
    const tweets = [
        createTweet("a", "10:00", "Premier"),
        createTweet("b", "11:00", "Deuxième"),
        createTweet("c", "12:00", "Troisième"),
    ];
    assignNumbers(tweets);
    assert.deepEqual(tweets.map((tweet) => tweet.number), [1, 2, 3]);

    const remaining = [...tweets.slice(1), createTweet("d", "13:00", "Quatrième"), createTweet("e", "14:00", "Cinquième")];
    assignNumbers(remaining);
    assert.deepEqual(remaining.map((tweet) => tweet.number), [2, 3, 1, 4]);
});

test("un relevé suivant conserve les numéros", () => {
    const first = createTweet("a", "10:00", "Le Sénat adopte le budget après une nuit de débats");
    const store = createStore([first]);
    mergeTimeline(store, { listName: "Test", tweets: [first, createTweet("b", "09:00", "Un autre sujet du jour")] }, {
        now: EVENING,
        windowHours: 26,
    });

    assert.equal(store.tweets.find((tweet) => tweet.id === "a").number, 1);
    assert.equal(store.tweets.find((tweet) => tweet.id === "b").number, 2);
});

test("les reprises d'une info sont réunies, pas les bilans différents", () => {
    const store = createStore([
        createTweet("a", "10:00", "Cameroun : neuf morts dans une bousculade avant un concert à Yaoundé"),
        createTweet("b", "10:05", "🔴 Cameroun : neuf morts dans une bousculade avant un concert à Yaoundé samedi", { author: "Europe1", author_name: "Europe 1" }),
        createTweet("c", "18:00", "Cameroun : 21 morts dans une bousculade avant un concert à Yaoundé"),
    ]);
    const lines = readLines(store);

    assert.equal(lines.length, 2);
    assert.match(lines[0], /^2 x2 Cameroun : neuf morts/);
    assert.match(lines[1], /^3 Cameroun : 21 morts/);
    assert.equal(resolveNumber(store, findEdition(EVENING), 1).posts.length, 2);
    assert.equal(resolveNumber(store, findEdition(EVENING), 99), null);
});

test("un avis n'est pas fondu avec l'info commentée, et les tweets vides restent séparés", () => {
    const text = "Le gouvernement annonce une réforme des retraites pour les fonctionnaires";
    const store = createStore([
        createTweet("a", "10:00", text),
        createTweet("b", "10:05", "C'est une honte", { author: "f_philippot", type: "quote", quoted_author: "le_Parisien", quoted_text: text }),
        createTweet("c", "11:00", "https://youtu.be/abc"),
        createTweet("d", "12:00", ""),
    ]);
    const lines = readLines(store);

    assert.equal(lines.length, 2);
    assert.match(lines[1], /^2 @f_philippot : C'est une honte \[cite @le_Parisien/);
    assert.equal(resolveNumber(store, findEdition(EVENING), 3).posts.length, 1);
});

test("un texte court est complété par le résumé de son article", async () => {
    const store = createStore([createTweet("a", "10:00", "Budget : le Sénat adopte le texte après une nuit de débats https://exemple.fr/a.")]);
    const article = {
        url: "https://exemple.fr/politique/budget", media: "Exemple", title: "Budget adopté",
        description: "Le texte a été adopté par 180 voix contre 120.", published_at: null,
    };
    await enrichLinks(store, async () => article);

    assert.deepEqual(readLines(store), [
        "1+ Budget : le Sénat adopte le texte après une nuit de débats // Le texte a été adopté par 180 voix contre 120.",
    ]);
    assert.deepEqual(resolveNumber(store, findEdition(EVENING), 1).articles, [article]);
});

test("un lien en échec est abandonné après trois essais", async () => {
    const store = createStore([createTweet("a", "10:00", "Info https://exemple.fr/a")]);
    let calls = 0;
    for (let run = 0; run < 5; run++) {
        await enrichLinks(store, async () => {
            calls++;
            throw new Error("HTTP 500");
        });
    }
    assert.equal(calls, 3);
});

test("la fiche d'un article est lue dans l'en-tête de la page", () => {
    const html = `<head><title>Repli</title>
        <meta property="og:title" content="L&#039;&eacute;lection">
        <meta content="Un r&eacute;sum&eacute;" name="description">
        <link rel="canonical" href="https://www.exemple.fr/politique/election"></head>`;

    assert.deepEqual(parseArticle(html, new URL("https://www.exemple.fr/politique/election?utm_source=x")), {
        url: "https://www.exemple.fr/politique/election",
        media: "exemple.fr",
        title: "L'élection",
        description: "Un résumé",
        published_at: null,
    });
});

test("le crawler refuse le réseau local", async () => {
    await assert.rejects(fetchArticle("http://127.0.0.1:8080/article"), /Adresse privée/);
    await assert.rejects(fetchArticle("http://[::1]/article"), /Adresse privée/);
    await assert.rejects(fetchArticle("http://192.168.1.1/article"), /Adresse privée/);
    await assert.rejects(fetchArticle("http://[::ffff:127.0.0.1]/article"), /Adresse privée/);
});
