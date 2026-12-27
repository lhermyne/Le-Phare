import assert from 'node:assert/strict';
import {readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, unlinkSync} from 'node:fs';
import {join} from 'node:path';
import {formatParis} from './paris-time.mjs';
import {slot,coverage,stamp} from './creneau.mjs';

const size = s => Buffer.byteLength(s);
const read = p => JSON.parse(readFileSync(p,'utf8'));


export function pack(rows, meta, base, limit=10000) {
  const files = {};
  const parts = [];
  let batch=[], bytes=2;
  function flush(){
    if(!batch.length)return;
    const name='lot-'+(parts.length+1)+'.json';
    const body=JSON.stringify(batch);
    files[name]=body;
    parts.push([name,batch.length,size(body)]);
    batch=[];bytes=2;
  }
  // Références locales au lot : chaque téléchargement est autonome.
  const seen=new Map();
  for(const [i,row] of rows.entries()){
    const id=i+1;
    const make=()=>{
      const at=row.published_at;
      const when=(at.slice(0,10)===meta.date?'':'J-1 ')+at.slice(11);
      const rt=row.text.match(/^\[Retweet de @([^\]]+)\] /);
      const body=rt?row.text.slice(rt[0].length):row.text;
      const line=[id,when,row.author_name,body];
      if(rt)line.push(rt[1]);
      const previous=seen.get(body);
      if(previous && row.text.length>=16)line[3]=previous;
      return line;
    };
    let line=make();
    if(batch.length && bytes+size(JSON.stringify(line))+1>limit){
      flush();seen.clear();line=make();
    }
    if(typeof line[3]==='string')seen.set(line[3],id);
    assert(size(JSON.stringify(line))+2<=limit,"Publication trop longue pour un lot");
    batch.push(line);bytes+=size(JSON.stringify(line))+1;
  }
  flush();
  const index={version:1,date:meta.date,edition:meta.edition,fin:meta.generatedAt,
    releve:meta.lastCollection,alerte:meta.alert,total:rows.length,lots:parts};
  if(meta.edition===8 && base?.date===meta.baseDate){
    index.veille={date:base.date,sujets:base.sections.flatMap(s=>s.topics.map(t=>[t.id,t.title,t.summary]))};
    base.sections.forEach((s,i)=>{files['veille-'+(i+1)+'.json']=JSON.stringify(s.topics.map(t=>[t.id,t.detail]));});
    index.veille.details=base.sections.map((s,i)=>['veille-'+(i+1)+'.json',s.topics.map(t=>t.id)]);
  }
  files['index.json']=JSON.stringify(index);
  return files;
}

export function unpack(index,readPart){
  assert.equal(index.version,1);
  const rows=[];
  const yesterday=new Date(Date.parse(index.date+'T00:00Z')-86400000).toISOString().slice(0,10);
  for(const [i,[name,count,bytes]] of index.lots.entries()){
    assert.equal(name,'lot-'+(i+1)+'.json');
    const body=readPart(name);
    assert.equal(size(body),bytes);
    const lines=JSON.parse(body);
    assert.equal(lines.length,count);
    const first=rows.length+1;
    const bodies=new Map();
    for(const [id,when,author_name,value,rt] of lines){
      assert.equal(id,rows.length+1);
      const bodyText=typeof value==='string'?value:(Number.isInteger(value)&&value>=first&&value<id?bodies.get(value):null);
      assert(bodyText);bodies.set(id,bodyText);
      const text=rt?'[Retweet de @'+rt+'] '+bodyText:bodyText;
      assert(text && author_name && /^(J-1 )?\d\d:\d\d$/.test(when));
      rows.push({author_name,published_at:(when.startsWith('J-1 ')?yesterday:index.date)+' '+when.slice(-5),text});
    }
  }
  assert.equal(rows.length,index.total);
  return rows;
}

export function save(dir,files){
  mkdirSync(dir,{recursive:true});
  for(const [name,body] of Object.entries(files))writeFileSync(join(dir,name),body);
  for(const name of readdirSync(dir))if(/^(lot|veille)-\d+\.json$/.test(name)&&!Object.hasOwn(files,name))unlinkSync(join(dir,name));
}

export function prepare(root,store,prior,runs){
  const now=Date.parse(store.updated_at);
  const current=slot(now);
  const next=slot(current.end+13*3600000);
  const base=read(join(root,'site/brief.json'));
  for(const w of [current,next]){
    const dir=join(root,'data/ia',String(w.edition));
    const file=join(dir,'index.json');
    const old=existsSync(file)?read(file):null;
    if(old?.date===w.date && (old.releve>=stamp(w.end)||now-w.end>7200000)){
      if(w.edition===8 && old.veille?.date!==w.baseDate && base.date===w.baseDate){
        const previous=unpack(old,name=>readFileSync(join(dir,name),'utf8'));
        save(dir,pack(previous,{...w,generatedAt:old.fin,lastCollection:old.releve,alert:old.alerte},base));
      }
      continue;
    }

    const entries=new Map();
    for(const t of [...(prior?.tweets||[]),...store.tweets]){
      const ms=Date.parse(t.created_at);
      if(ms<w.start||ms>=w.end||(!t.text&&!t.quoted_text))continue;
      const rt=t.type==='retweet'?'[Retweet de @'+t.retweeted_author+'] ':'';
      const quote=t.quoted_text?'\n[Cite @'+t.quoted_author+'] '+t.quoted_text:'';
      entries.set(t.id,{author_name:t.author_name,published_at:stamp(ms),text:rt+t.text+quote});
    }
    const rows=[...entries.values()].sort((a,b)=>a.published_at.localeCompare(b.published_at));
    const first=stamp(Date.parse(prior?.window_start||store.window_start));

    const last=stamp(now);
    const gaps=runs.flatMap(r=>{
      const pair=r.gap_detected&&r.message.match(/entre (\d{4}-\d\d-\d\d \d\d:\d\d) et (\d{4}-\d\d-\d\d \d\d:\d\d)/);
      return pair?[{from:pair[1],to:pair[2]}]:[];
    });
    for(const gap of store.possible_gaps??[])gaps.push({from:formatParis(gap.from),to:formatParis(gap.to)});
    if(prior?.updated_at && prior.updated_at<store.window_start)gaps.push({from:formatParis(prior.updated_at),to:formatParis(store.window_start)});
    const files=pack(rows,{...w,generatedAt:new Date(w.end).toISOString(),lastCollection:last,
      alert:coverage(w,last,gaps,store.coverage_complete,first)},base);
    assert.deepEqual(unpack(JSON.parse(files['index.json']),name=>files[name]),rows);
    save(dir,files);
  }
}
