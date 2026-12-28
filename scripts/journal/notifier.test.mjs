import test from 'node:test';
import assert from 'node:assert/strict';
import {notify} from './notifier.mjs';

const evening = {date: '2026-12-28', edition: 20};
const morning = {date: '2026-12-29', edition: 8};

test('Une clé par édition, même en cas de relance', async () => {
  const messages = [];
  async function send(url, options) {
    assert.equal(url, 'https://api.onesignal.com/notifications?c=push');
    messages.push(JSON.parse(options.body));
    return Response.json({id: 'ok'});
  }
  for (const issue of [evening, evening, morning]) {
    await notify(issue, {appId: 'test', key: 'secret', send});
  }
  const [first, retry, next] = messages;
  assert.equal(first.idempotency_key, retry.idempotency_key);
  assert.notEqual(first.idempotency_key, next.idempotency_key);
  assert.match(next.contents.fr, /matin/);
  assert.match(first.web_url, /Le-Phare\/\?edition=2026-12-28-20$/);
  assert.ok(!JSON.stringify(first).includes('secret'));
});

test('Pas d’envoi sans nouveauté ou sans clé', async () => {
  await notify({...morning, notice: 'Aucune nouveauté'}, {});
  await assert.rejects(notify(evening, {}), /incomplète/);
});

test('Un refus du service est signalé', async () => {
  const send = async () => new Response(null, {status: 403});
  await assert.rejects(notify(evening, {appId: 'test', key: 'test', send}), /403/);
});
