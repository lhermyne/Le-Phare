import {normalizeTweet} from "./syndication.mjs";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { enrichLinks, fetchArticle, parseArticle } from "./articles.mjs";
import { describeCoverage, findEdition, selectTweets } from "./edition.mjs";
import { assignNumbers } from "./numbers.mjs";
import { isPreferredSite, parsePreferredSources, readPreferredSources } from "./preferred-sources.mjs";
import { buildReading, buildSources, collectInformation, prepareEdition } from "./reading.mjs";
import { createEmptyStore, mergeTimeline, purgeTweets } from "./store.mjs";

const EVENING = new Date("2026-12-27T19:01:00Z");
const PREFERRED = parsePreferredSources("bvoltaire.fr\neurope1.fr\n@Frontieresmedia");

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
    mergeTimeline(store, { listName: "Test", tweets }, { now: EVENING, windowHours: 24 });
    return store;
}

function prepare(store) {
    const edition = findEdition(EVENING);
    const tweets = selectTweets(store, edition);
    const infos = collectInformation(store, tweets, PREFERRED);
    const lines = buildReading(store, edition, tweets.length, infos, PREFERRED.sites, null).trim().split("\n");

    return {
        lines: lines.slice(lines.findIndex((line) => line.startsWith("## "))),
        sources: buildSources(store, edition, tweets.length, infos),
    };
}

test("l'édition reste celle du bouclage pendant deux heures", () => {
    const evening = findEdition(new Date("2026-12-27T20:59:00Z"));
    const night = findEdition(new Date("2026-12-27T21:00:00Z"));

    assert.deepEqual([evening.date, evening.hour], ["2026-12-27", 20]);
    assert.deepEqual([night.date, night.hour], ["2026-12-28", 8]);
    assert.equal(Date.parse(evening.end) - Date.parse(evening.start), 24 * 3_600_000);
    assert.equal(Date.parse(night.end) - Date.parse(night.start), 12 * 3_600_000);
});

test("les trous sont écrits au format reconnu par le site", () => {
    const store = createStore([]);
    store.covered_since = "2026-12-01T00:00:00.000Z";
    store.updated_at = "2026-12-27T18:27:00.000Z";
    store.possible_gaps = [{ from: "2026-12-26T22:50:00.000Z", to: "2026-12-26T23:30:00.000Z", minutes: 40 }];

    const coverage = describeCoverage(store, findEdition(EVENING));
    const sitePattern = /\d\d h \d\d à (?:\d\d\/\d\d à )?\d\d h \d\d/g;
    assert.deepEqual(coverage.match(sitePattern), ["19 h 27 à 20 h 00", "23 h 50 à 27/12 à 00 h 30"]);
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
        windowHours: 24,
    });

    assert.equal(store.tweets.find((tweet) => tweet.id === "a").number, 1);
    assert.equal(store.tweets.find((tweet) => tweet.id === "b").number, 2);
});

test("une info reprise n'a qu'un texte et crédite tous les comptes", () => {
    const text = "Cameroun : neuf morts dans une bousculade avant un concert à Yaoundé";
    const store = createStore([
        createTweet("a", "10:00", text),
        createTweet("b", "10:05", `🔴 ${text} samedi`, { author: "Europe1", author_name: "Europe 1" }),
        createTweet("c", "10:10", text, { author: "DamienRieu", author_name: "Damien Rieu", type: "retweet", retweeted_author: "le_Parisien" }),
        createTweet("d", "10:15", text, { author: "leparisien_pol", author_name: "Le Parisien | politique" }),
        createTweet("e", "09:00", "Le Sénat examine un projet de loi sur les chambres d'agriculture"),
    ]);
    const { lines, sources } = prepare(store);

    assert.deepEqual(lines, [
        "## INFOS",
        `3 x3 11h15 ${text} samedi`,
        "1 10h00 Le Sénat examine un projet de loi sur les chambres d'agriculture",
    ]);
    assert.deepEqual(sources.entries[0].aliases, [2, 3, 4, 5]);
    assert.equal(sources.entries[0].source_count, 3);
    assert.deepEqual(
        sources.entries[0].posts.map((post) => post.account),
        ["Le Parisien", "Europe 1", "Damien Rieu", "Le Parisien | politique"],
    );
});

test("deux bilans d'un même événement gardent leur texte et partagent leurs sources", () => {
    const store = createStore([
        createTweet("a", "10:00", "Cameroun : neuf morts dans une bousculade avant un concert à Yaoundé"),
        createTweet("b", "18:00", "Cameroun : 21 morts dans une bousculade avant un concert à Yaoundé", { author: "Europe1", author_name: "Europe 1" }),
        createTweet("c", "12:00", "Le Sénat examine un projet de loi sur les chambres d'agriculture"),
    ]);
    const { lines, sources } = prepare(store);

    assert.match(lines[1], /^1 x2 11h00 Cameroun : neuf morts/);
    assert.match(lines[2], /^ {2}↳ 3 19h00 Cameroun : 21 morts/);
    assert.equal(sources.entries[0].story, sources.entries[1].story);
});

test("un commentaire crédite l'info citée et garde sa ligne", () => {
    const text = "Le gouvernement annonce une réforme des retraites pour les fonctionnaires";
    const quote = { type: "quote", quoted_author: "le_Parisien", quoted_text: text };
    const store = createStore([
        createTweet("a", "10:00", text),
        createTweet("b", "10:05", "Cette réforme est une honte pour tous ceux qui travaillent", { ...quote, author: "f_philippot" }),
        createTweet("c", "10:10", "Honteux", { ...quote, author: "DamienRieu" }),
        createTweet("d", "11:00", "https://youtu.be/abc"),
        createTweet("e", "12:00", ""),
    ]);
    const { lines, sources } = prepare(store);

    assert.deepEqual(lines, [
        "## INFOS",
        `1 x3 11h00 ${text}`,
        "2 11h05 @f_philippot : Cette réforme est une honte pour tous ceux qui travaillent [à propos du 1]",
    ]);
    assert.deepEqual(sources.entries[0].posts.map((post) => post.role), ["publication", "relais", "relais"]);
});

test("un lien court en échec oriente la lecture sans devenir une source vérifiée", async () => {
    const url = "https://l.lepoint.fr/abc";
    const store = createStore([createTweet("a", "10:00", "Le Sénat examine le budget de la défense en séance publique " + url)]);
    await enrichLinks(store, async () => {
        throw new Error("Page indisponible");
    });
    const { lines, sources } = prepare(store);
    assert.ok(lines[1].endsWith("[Le Point à vérifier : " + url + "]"));
    assert.ok(!lines[1].startsWith("1+"));
    assert.deepEqual(sources.entries[0].articles, []);

    const direct = "https://www.lepoint.fr/politique/budget-de-la-defense";
    await enrichLinks(store, async () => ({url: direct, media: "Le Point", title: "Budget", description: ""}));
    assert.ok(!prepare(store).lines[1].includes(url));
});

test("un texte court est complété par le résumé de son article", async () => {
    const store = createStore([createTweet("a", "10:00", "Budget : le Sénat adopte le texte après une nuit de débats https://exemple.fr/a.")]);
    const article = {
        url: "https://www.europe1.fr/politique/budget-adopte", media: "Europe 1", title: "Budget adopté",
        description: "Le texte a été adopté par 180 voix contre 120.", published_at: null,
    };
    await enrichLinks(store, async () => article);
    const { lines, sources } = prepare(store);

    assert.equal(
        lines[1],
        "1+★ 11h00 Budget : le Sénat adopte le texte après une nuit de débats // Le texte a été adopté par 180 voix contre 120.",
    );
    assert.deepEqual(sources.entries[0].articles, [article]);
});

test("l'édition est figée après son bouclage puis remplacée par la suivante", async () => {
    const dir = await mkdtemp(join(tmpdir(), "phare-"));
    const paths = { reading: join(dir, "a-lire.txt"), sources: join(dir, "sources.json"), published: join(dir, "brief.json"), preferred: join(dir, "sources.txt") };
    const store = createStore([createTweet("a", "10:00", "Le Sénat adopte le budget après une nuit entière de débats")]);
    const readEdition = async () => (await readFile(paths.reading, "utf8")).split("\n")[0];

    await prepareEdition(store, EVENING, paths);
    const frozen = await readFile(paths.sources, "utf8");
    store.tweets = [];
    await prepareEdition(store, new Date("2026-12-27T19:16:00Z"), paths);
    assert.equal(await readFile(paths.sources, "utf8"), frozen);
    assert.equal(await readEdition(), "# Le Phare, édition 2026-12-27 20 h");

    await prepareEdition(store, new Date("2026-12-27T21:01:00Z"), paths);
    assert.equal(await readEdition(), "# Le Phare, édition 2026-12-28 8 h");
    await rm(dir, { recursive: true });
});

test("les sources préférées se lisent dans un fichier", async () => {
    const sources = parsePreferredSources("# Mes sources\n\nbvoltaire.fr\r\nhttps://www.Europe1.fr/politique/ # radio\n@Frontieresmedia\n");

    assert.deepEqual(sources, { sites: ["bvoltaire.fr", "europe1.fr"], accounts: new Set(["frontieresmedia"]) });
    assert.ok(isPreferredSite("https://www.europe1.fr/a", sources));
    assert.ok(!isPreferredSite("https://faux-europe1.fr/a", sources));
    assert.deepEqual((await readPreferredSources("/absent.txt")).sites, []);
});

test("à reprises égales, une source préférée passe devant", () => {
    const store = createStore([
        createTweet("a", "09:00", "Le Sénat examine un projet de loi sur les chambres d'agriculture"),
        createTweet("b", "10:00", "Une enquête révèle les subventions versées à une association lyonnaise", { author: "Frontieresmedia", author_name: "Frontières" }),
    ]);
    const { lines } = prepare(store);

    assert.match(lines[1], /^2★ 11h00 Une enquête/);
    assert.match(lines[2], /^1 10h00 Le Sénat/);
});

test("la purge garde 24 heures et libère les numéros", () => {
    const store = createStore([
        createTweet("a", "10:00", "Récent"),
        createTweet("b", "19:00", "Trop ancien", { created_at: "2026-12-26T19:00:30.000Z" }),
    ]);
    assert.equal(store.tweets.length, 2);
    purgeTweets(store);
    assert.deepEqual(store.tweets.map((tweet) => tweet.id), ["a"]);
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

test("La collecte conserve la photo native sans l’injecter dans le texte de rédaction", () => {
    const img = "https://pbs.twimg.com/media/Photo_123.jpg";
    const raw = {
        id_str: "456", created_at: "2026-12-27T17:30:00Z",
        user: {screen_name:"presse", name:"Journal"},
        full_text:"Compte rendu du scrutin https://t.co/media",
        entities:{media:[{type:"photo", url:"https://t.co/media",media_url_https:img}]},
    };
    const tweet = normalizeTweet(raw);
    assert.equal(tweet.photo,img);
    assert.ok(!tweet.text.includes('t.co'));
    const store = createStore([tweet]);
    const {photo, ...without} = tweet;
    mergeTimeline(store,{tweets:[without],listName:"Test"},{now:EVENING,windowHours:24});
    assert.equal(store.tweets[0].photo,img);
    const infos=[{
        group:{lead:store.tweets[0],tweets:store.tweets,relays:[]},
        sourceCount:1,storyNumber:1,articles:[]
    }];
    const sources=buildSources(store,findEdition(EVENING),1,infos);
    assert.equal(sources.entries[0].posts[0].photo,img);
    const relay = normalizeTweet({...raw,retweeted_status:raw});
    assert.equal(relay.photo,img);
    assert.equal(normalizeTweet({...raw,entities:{},quoted_status:raw}).photo,undefined);
    for (const type of ["animated_gif","video"]) {
        assert.equal(normalizeTweet({...raw,entities:{media:[{...raw.entities.media[0],type}]}}).photo,undefined);
    }
});
