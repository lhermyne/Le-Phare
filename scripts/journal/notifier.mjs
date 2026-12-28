import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const home = 'https://lhermyne.github.io/Le-Phare/';

/** Une clé stable par parution, y compris lors d’une reprise après erreur réseau. */
function editionKey(identity) {
  const bytes = createHash('sha256').update(identity).digest();
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  return bytes.toString('hex', 0, 16).replace(
    /(.{8})(.{4})(.{4})(.{4})(.{12})/,
    '$1-$2-$3-$4-$5'
  );
}

/**
 * @param {{date:string, edition:number, notice?:string}} issue Édition vérifiée.
 * @param {{appId:string, key:string, send?:typeof fetch}} options Accès privé du workflow.
 */
export async function notify(issue, {appId, key, send = fetch}) {
  if (issue.edition === 8 && issue.notice) {
    console.log('Aucune nouveauté ce matin, alerte ignorée.');
    return;
  }

  if (![8, 20].includes(issue.edition) || !/^\d{4}-\d{2}-\d{2}$/.test(issue.date)) {
    throw new Error('Date ou édition invalide pour les alertes.');
  }
  if (!appId || !key) throw new Error('Configuration OneSignal incomplète.');

  const edition = issue.edition === 8 ? 'du matin' : 'du soir';
  const identity = issue.date + '-' + issue.edition;
  const message = 'L’édition ' + edition + ' est en ligne.';
  const response = await send('https://api.onesignal.com/notifications?c=push', {
    method: 'POST',
    headers: {
      Authorization: 'Key ' + key,
      'Content-Type': 'application/json'
    },
    signal: AbortSignal.timeout(20000),
    body: JSON.stringify({
      app_id: appId,
      target_channel: 'push',
      included_segments: ['All'],
      headings: {en: 'Le Phare', fr: 'Le Phare'},
      contents: {en: message, fr: message},
      web_url: home + '?edition=' + identity,
      chrome_web_icon: home + 'phare-192.png',
      ttl: 43200,
      idempotency_key: editionKey(appId + ':' + identity)
    })
  });

  if (!response.ok) throw new Error('Envoi OneSignal refusé : HTTP ' + response.status);
  const result = await response.json();
  if (!result.id && !result.errors?.some?.(error => /not subscribed|no matching/i.test(error))) {
    throw new Error('OneSignal n’a pas confirmé l’envoi.');
  }
  console.log(result.id ? 'Envoi accepté par OneSignal.' : 'Aucun abonné pour cette édition.');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const file = resolve(process.env.RUNNER_TEMP, 'parution.json');
  await notify(JSON.parse(readFileSync(file, 'utf8')), {
    appId: process.env.ONESIGNAL_APP_ID,
    key: process.env.ONESIGNAL_REST_API_KEY
  });
}
