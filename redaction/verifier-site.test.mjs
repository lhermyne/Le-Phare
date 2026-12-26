import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {verifySite} from './verifier-site.mjs';
const text='édition attendue';const hash=createHash('sha256').update(text).digest('hex');
test('La vérification attend la bonne édition après une version encore en cache',async()=>{
 let attempts=0;
 await verifySite('brief.json',hash,{sleep:async()=>{},read:async()=>new Response(++attempts<3?'ancienne':text)});
 assert.equal(attempts,3);
});
test('Une version incorrecte échoue avec un nombre borné de tentatives',async()=>{
 let attempts=0;
 await assert.rejects(verifySite('update.json',hash,{attempts:2,sleep:async()=>{},read:async()=>{attempts++;return new Response('autre')}}));
 assert.equal(attempts,2);
 await assert.rejects(verifySite('../autre.json',hash));
});
