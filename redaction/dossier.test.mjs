import test from 'node:test';
import assert from 'node:assert/strict';
import {dossier} from './preparer.mjs';
import {resolvePosts} from './references.mjs';
import {assemble} from './edition.mjs';
import {slot,select} from './flux.mjs';

const meta={date:'2026-12-26',edition:20};
const post={author_name:'Compte',published_at:'2026-12-26 17:00',text:'Une publication complète, avec un élément essentiel situé tout à la fin.'};
const rev='a'.repeat(40);
test('Index borné, textes intégraux, références résolues sans copie par le modèle',()=>{
 const tweets=Array.from({length:1000},(_,i)=>({...post,text:post.text+' '+i}));
 const {packet,pages}=dossier({meta,tweets},rev);
 assert.equal(packet.status,'ready');assert(Buffer.byteLength(JSON.stringify(packet))<=64000);
 assert.equal(pages.flat().length,1000);assert.equal(pages[0][0][3],tweets[0].text);
 assert(packet.lectures[0].posts[0][1].endsWith('…'));
 const draft={date:meta.date,edition:20,essential:[],sections:[{id:'france',title:'France',topics:[{id:'sujet',title:'Titre',summary:'Résumé',detail:['Développement'],p:['p1'],articles:[{media:'Journal',title:'Article',url:'https://example.org/fait'}]}]}]};
 const hydrated=resolvePosts(draft,tweets);
 assert.equal(hydrated.sections[0].topics[0].posts[0].extrait,post.text+' 0');
 assert.equal(assemble({meta,tweets},hydrated).sections[0].topics[0].id,'sujet');
 assert.throws(()=>resolvePosts({...draft,updates:[{p:['p1001']}]},tweets),/inconnue/);
 assert.throws(()=>resolvePosts({...draft,updates:[{p:['p1'],posts:[]}]},tweets),/Deux formats/);
});
test('Un relais identique ne rallonge pas l’index ; des textes différents sont conservés',()=>{
 const {packet,pages}=dossier({meta,tweets:[post,{...post,author_name:'Autre compte'},{...post,text:post.text+' Autre fait.'}]},rev);
 assert.equal(packet.stats.originalPosts,3);assert.equal(packet.stats.indexedTexts,2);
 assert.equal(pages[0][0][4],2);assert.equal(pages[0][1][0],'p3');
});
test('Édition déjà publiée, données absentes et matin sans veille arrêtent la préparation',()=>{
 assert.equal(dossier({meta,tweets:[post]},rev,null,meta).packet.status,'published');
 assert.equal(dossier({meta,tweets:[]},rev).packet.status,'no_data');
 assert.equal(dossier({meta:{...meta,edition:8,baseDate:'2026-12-25'},tweets:[post]},rev,{date:'2026-12-24'}).packet.status,'missing_base');
});
test('Le contexte du matin n’inclut pas les longs détails de la veille',()=>{
 const morning={...meta,edition:8,baseDate:'2026-12-25'};
 const base={date:'2026-12-25',sections:[{topics:[{id:'veille',title:'Titre',summary:'Résumé',detail:['Inutile au dossier'.repeat(1000)]}]}]};
 const {packet}=dossier({meta:morning,tweets:[post]},rev,base);
 assert.deepEqual(packet.veille,[{id:'veille',title:'Titre',summary:'Résumé'}]);
});
test('Les dix dernières minutes préparent le prochain créneau, en excluant le futur',()=>{
 const window=slot(Date.parse('2026-12-26T18:55Z')+10*60000);
 assert.equal(window.edition,20);
 const compact={timezone:'Europe/Paris',generated_at:'2026-12-26 19:55',period:'du 2026-12-25 19:55 au 2026-12-26 19:55',coverage_complete:true,context:[],new:[post,{...post,published_at:'2026-12-26 20:00'}]};
 const input=select(window,[compact],[]);
 assert.equal(input.tweets.length,1);assert.match(input.meta.alert,/19 h 55 à 20 h 00/);
});
test('Une journée excessive conserve la page au lieu de fournir un contexte sans limite',()=>{
 const tweets=Array.from({length:6000},(_,i)=>({...post,text:'Information distincte numéro '+i+' '+post.text}));
 const {packet,pages}=dossier({meta,tweets},rev);
 assert.equal(packet.status,'too_large');assert.equal(pages.length,0);
});
