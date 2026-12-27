import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pack,unpack} from '../../collecte/lib/lecture.mjs';
import {assemble} from './edition.mjs';

const meta={date:'2026-12-27',edition:20};
const row=text=>({author_name:'Auteur',published_at:'2026-12-26 21:25',text});
test('Conserve liens, citations et démentis, même préfixe, même auteur, heure et retweets',()=>{
  const prefix='Un même début ne suffit pas à établir que les faits sont les mêmes. ';
  const tweets=[row(prefix+'oui https://a.fr'),row(prefix+'non https://b.fr'),row('[Retweet de @abc] '+prefix+'oui https://a.fr'),row(prefix+'oui https://a.fr')];
  const files=pack(tweets,meta);
  const manifest=JSON.parse(files['index.json']);
  assert.deepEqual(unpack(manifest,n=>files[n]),tweets);
  assert.equal(JSON.parse(files['lot-1.json'])[2][3],1);
  assert.throws(()=>unpack(manifest,n=>files[n].slice(0,-1)));
  const topic={id:'une',title:'Titre',summary:'Résumé',detail:['Précisions'],posts:[3],articles:[{media:'Journal',url:'https://example.org/article'}]};
  const draft={...meta,sections:[{id:'fr',title:'France',topics:[topic]}],essential:[]};
  assert.equal(assemble({meta,tweets,shortRefs:true},draft,{}).sections[0].topics[0].sources[1].label,'Auteur · 21:25');
  topic.posts=[5];assert.throws(()=>assemble({meta,tweets,shortRefs:true},draft,{}));
});
test('884 publications du comparatif lisibles par lots autonomes',()=>{
  const read=n=>readFileSync('comparatifs/optimise/'+n,'utf8');
  const index=JSON.parse(read('index.json'));
  assert.equal(unpack(index,read).length,884);
  assert(index.lots.every(([,count,bytes])=>count>0&&bytes<=10000));
});

import {prepare} from '../../collecte/lib/lecture.mjs';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
test('Bouclage de Paris : purge, chevauchement, date et mises à jour de la veille',()=>{
  const root=mkdtempSync(join(tmpdir(),'phare-'));
  try{
    mkdirSync(join(root,'site'));
    const base={date:'2026-12-26',sections:[{topics:[{id:'s',title:'Titre',summary:'Résumé',detail:['Suite']}]}]};
    writeFileSync(join(root,'site/brief.json'),JSON.stringify(base));
    const post=(id,created_at)=>({id,created_at,author_name:'Source',text:'Publication '+id});
    const prior={window_start:'2026-12-25T18:50:00Z',updated_at:'2026-12-26T18:50:00Z',tweets:[post('a','2026-12-25T19:01:00Z')]};
    const store={updated_at:'2026-12-26T19:02:00Z',window_start:'2026-12-25T19:02:00Z',coverage_complete:true,tweets:[post('b','2026-12-26T18:59:00Z'),post('c','2026-12-26T19:00:00Z')]};
    prepare(root,store,prior,[]);
    const load=h=>JSON.parse(readFileSync(join(root,'data/ia',String(h),'index.json')));
    assert.equal(load(20).total,2);assert.equal(load(8).total,1);
    assert.equal(load(8).veille.sujets[0][0],'s');
    assert.equal(load(20).date,'2026-12-26');assert.equal(load(8).date,'2026-12-27');
  }finally{rmSync(root,{recursive:true,force:true});}
});
