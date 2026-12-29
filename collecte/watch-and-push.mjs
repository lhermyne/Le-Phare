#!/usr/bin/env node
/**
 * Lanceur local : récupère les tweets à intervalle régulier et publie le résultat
 * sur GitHub, en complément de l'action GitHub dont le cron est peu ponctuel.
 *
 * Les cycles sont calés sur l'horloge, une minute après chaque demi-heure : un relevé
 * a donc lieu à 8 h 01 et à 20 h 01, juste après chaque bouclage. Un cycle qui échoue est
 * retenté sans attendre le suivant, et sa cause est notée dans un journal local.
 *
 * Chaque cycle travaille dans un clone réservé à cet usage :
 *   1. aligne le clone sur la version en ligne ;
 *   2. lance fetch-list-tweets.mjs, qui fusionne sans doublon ;
 *   3. commit et push ; si le push est refusé, recommence depuis l'étape 1.
 * Repartir de la version en ligne évite tout conflit Git sur les fichiers JSON.
 *
 * Usage :
 *   node watch-and-push.mjs [--interval 30] [--once] [--remote <url>] [--clone-dir <dossier>]
 */

import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { appendFile, stat, truncate } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs, promisify } from "node:util";

import { formatParis } from "./lib/paris-time.mjs";

// Le nom d'utilisateur dans l'URL fait utiliser le compte lhermyne pour ce dépôt seulement.
const DEFAULT_REMOTE = "https://lhermyne@github.com/lhermyne/Le-Phare.git";
const DEFAULT_CLONE_DIR = join(homedir(), ".l-hermyne-actu");
const DEFAULT_INTERVAL_MINUTES = "30";
const BRANCH = "main";
const MAX_PUSH_ATTEMPTS = 3;
const PUSH_RETRY_DELAY_MS = 5_000;
const MINUTE_MS = 60_000;
/** Décalage après l'heure ronde, pour que le relevé contienne tout ce qui précède le bouclage. */
const CYCLE_OFFSET_MS = MINUTE_MS;
/** Assez long pour ne pas aggraver une limitation de X. */
const RETRY_DELAY_MS = 10 * MINUTE_MS;
/** Sans limite de durée, une commande réseau bloquée arrêterait la collecte. */
const GIT_TIMEOUT_MS = 5 * MINUTE_MS;
const COLLECTOR_TIMEOUT_MS = 12 * MINUTE_MS;
const MAX_LOG_BYTES = 1_000_000;
const COLLECTOR_PATH = join(dirname(fileURLToPath(import.meta.url)), "fetch-list-tweets.mjs");

const run = promisify(execFile);

/**
 * @typedef {Object} Options
 * @property {string} remote
 * @property {string} cloneDir
 * @property {number} intervalMinutes
 * @property {boolean} once
 */

/** @returns {Options} */
function readOptions() {
    const { values } = parseArgs({
        options: {
            remote: { type: "string", default: DEFAULT_REMOTE },
            "clone-dir": { type: "string", default: DEFAULT_CLONE_DIR },
            interval: { type: "string", default: DEFAULT_INTERVAL_MINUTES },
            once: { type: "boolean", default: false },
        },
    });

    const intervalMinutes = Number(values.interval);
    if (!Number.isInteger(intervalMinutes) || intervalMinutes < 5 || 60 % intervalMinutes !== 0) {
        throw new Error(`--interval invalide (5, 6, 10, 12, 15, 20, 30 ou 60 minutes) : ${values.interval}`);
    }

    return {
        remote: values.remote,
        cloneDir: resolve(values["clone-dir"]),
        intervalMinutes,
        once: values.once,
    };
}

// ---------------------------------------------------------------------------
// Git
// ---------------------------------------------------------------------------

/**
 * @param {string} cwd
 * @param {string[]} args
 * @returns {Promise<string>} Sortie standard, sans espaces de fin
 */
async function git(cwd, args) {
    const { stdout } = await run("git", args, { cwd, timeout: GIT_TIMEOUT_MS });
    return stdout.trim();
}

/**
 * Crée le clone s'il n'existe pas. Le dossier existant doit pointer vers le bon
 * dépôt, car le cycle y exécute un `reset --hard`.
 * @param {Options} options
 */
async function ensureClone(options) {
    if (!existsSync(options.cloneDir)) {
        await run("git", [
            "clone",
            "--depth", "1",
            "--branch", BRANCH,
            "--config", "core.autocrlf=false",
            options.remote,
            options.cloneDir,
        ], { timeout: GIT_TIMEOUT_MS });
    }

    const origin = await git(options.cloneDir, ["remote", "get-url", "origin"]);
    if (origin !== options.remote) {
        throw new Error(`${options.cloneDir} pointe vers ${origin} au lieu de ${options.remote} : dossier refusé.`);
    }

    await completePartialClone(options.cloneDir);
}

/**
 * Une copie limitée à `data` priverait le crawler des sources préférées et de l'édition
 * de la veille, lues dans `redaction` et `site`.
 * @param {string} cloneDir
 */
async function completePartialClone(cloneDir) {
    const isPartial = await git(cloneDir, ["config", "--type=bool", "--default=false", "core.sparseCheckout"]);
    if (isPartial === "true") {
        await git(cloneDir, ["sparse-checkout", "disable"]);
        log("Copie partielle du dépôt complétée.");
    }
}

/** @param {string} cloneDir */
async function alignOnRemote(cloneDir) {
    await git(cloneDir, ["fetch", "--depth", "1", "origin", BRANCH]);
    await git(cloneDir, ["reset", "--hard", "FETCH_HEAD"]);
}

/**
 * Crée un commit avec le dossier data, s'il a changé.
 * @param {string} cloneDir
 * @returns {Promise<boolean>} true si un commit a été créé
 */
async function commitData(cloneDir) {
    const paths = ["data"];
    if (existsSync(join(cloneDir, "site", "photos-secours.json"))) {
        paths.push("site/photos-secours.json");
    }
    await git(cloneDir, ["add", ...paths]);

    const changedFiles = await git(cloneDir, ["diff", "--cached", "--name-only"]);
    if (changedFiles === "") {
        return false;
    }

    const stamp = new Date().toISOString().slice(0, 16).replace("T", " ");
    await git(cloneDir, [
        "-c", "user.name=lhermyne-local",
        "-c", "user.email=lhermyne@users.noreply.github.com",
        "commit",
        "-m", `data: tweets du ${stamp} UTC (local)`,
    ]);
    return true;
}

// ---------------------------------------------------------------------------
// Cycle
// ---------------------------------------------------------------------------

/**
 * Lance le collecteur dans le dossier data du clone et renvoie son compte rendu.
 * @param {string} cloneDir
 */
async function collectTweets(cloneDir) {
    const { stdout } = await run(process.execPath, [COLLECTOR_PATH, "--data-dir", join(cloneDir, "data")], {
        timeout: COLLECTOR_TIMEOUT_MS,
    });
    return stdout.trim().replaceAll("\n", " ");
}

/**
 * Exécute un cycle complet, en recommençant si le push est refusé.
 * @param {Options} options
 */
async function runCycle(options) {
    await ensureClone(options);

    let lastError;
    for (let attempt = 1; attempt <= MAX_PUSH_ATTEMPTS; attempt++) {
        await alignOnRemote(options.cloneDir);
        const summary = await collectTweets(options.cloneDir);

        if (!await commitData(options.cloneDir)) {
            return `${summary} Rien à publier.`;
        }

        try {
            await git(options.cloneDir, ["push", "origin", `HEAD:${BRANCH}`]);
            return `${summary} Publié.`;
        } catch (error) {
            if (isPermissionError(error)) {
                throw new Error(`Compte Git sans droit d'écriture sur ce dépôt : ${error.stderr ?? error.message}`);
            }
            lastError = error;
            log(`Push refusé (essai ${attempt}/${MAX_PUSH_ATTEMPTS}), nouvel essai depuis la version en ligne.`);
            await sleep(PUSH_RETRY_DELAY_MS);
        }
    }

    throw lastError;
}

/**
 * Réessayer ne sert à rien si le compte n'a pas les droits.
 * @param {Error & {stderr?: string}} error
 */
function isPermissionError(error) {
    return /Permission to .* denied|error: 403/.test(error.stderr ?? error.message);
}

function log(message) {
    console.log(`[${formatParis(new Date().toISOString())}] ${message}`);
}

function sleep(ms) {
    return new Promise((done) => setTimeout(done, ms));
}

/**
 * Attente jusqu'au prochain cycle calé sur l'horloge.
 * @param {number} now
 * @param {number} intervalMinutes
 */
function delayUntilNextCycle(now, intervalMinutes) {
    const interval = intervalMinutes * MINUTE_MS;
    return interval - ((now - CYCLE_OFFSET_MS) % interval);
}

/**
 * Note le résultat d'un cycle à côté du clone, hors du dépôt. Le journal est vidé
 * quand il devient trop gros. Une erreur d'écriture n'arrête pas la collecte.
 * @param {Options} options
 * @param {string} message
 */
async function record(options, message) {
    log(message);

    const path = `${options.cloneDir}.log`;
    try {
        if (existsSync(path) && (await stat(path)).size > MAX_LOG_BYTES) {
            await truncate(path);
        }
        await appendFile(path, `[${formatParis(new Date().toISOString())}] ${message}\n`, "utf8");
    } catch (error) {
        log(`Journal local indisponible : ${error.message}`);
    }
}

/** Boucle sans fin : l'échec d'un cycle n'arrête pas les suivants. */
async function watch(options) {
    log(`Démarrage : un cycle toutes les ${options.intervalMinutes} min. Ctrl+C pour arrêter.`);
    log(`Journal des cycles : ${options.cloneDir}.log`);

    while (true) {
        let failed = false;
        try {
            await record(options, await runCycle(options));
        } catch (error) {
            failed = true;
            await record(options, `Échec du cycle : ${describeError(error)}`);
        }

        const delay = delayUntilNextCycle(Date.now(), options.intervalMinutes);
        await sleep(failed ? Math.min(RETRY_DELAY_MS, delay) : delay);
    }
}

/**
 * Cause utile d'un échec : sortie d'erreur de la commande, ou dépassement de durée.
 * @param {Error & {stderr?: string, killed?: boolean}} error
 */
function describeError(error) {
    if (error.killed) {
        return "commande interrompue, durée maximale dépassée.";
    }
    return (error.stderr?.trim() || error.message).replaceAll("\n", " ");
}

async function main() {
    const options = readOptions();

    if (options.once) {
        log(await runCycle(options));
        return;
    }
    await watch(options);
}

main().catch((error) => {
    console.error(`Erreur : ${error.message}`);
    process.exit(1);
});
