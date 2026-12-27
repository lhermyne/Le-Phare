import {unpack} from '../../collecte/lib/lecture.mjs';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {slot,coverage,stamp} from '../../collecte/lib/creneau.mjs';
export {slot,coverage};
const HOUR = 3600000;
const git = (...args)=>execFileSync('git',args,{encoding:'utf8',maxBuffer:16000000}).trim();

export function select(window,files,runs) {
  const first=stamp(window.start),last=stamp(window.end);
  const latest=files[0];
  const entries=new Map();
  for(const file of files){
    assert.equal(file.timezone,'Europe/Paris');
    for(const t of [...file.context,...file.new]){
      if(t.published_at>=first && t.published_at<last) {
        const identity=[t.author_name,t.published_at,t.text].join('\n');
        entries.set(identity,t);
      }
    }
  }
  const gaps=[];
  for(const r of runs) {
    if(!r.gap_detected || r.run_at>latest.generated_at)continue;
    const pair=r.message.match(/entre (\d{4}-\d\d-\d\d \d\d:\d\d) et (\d{4}-\d\d-\d\d \d\d:\d\d)/);
    if(pair)gaps.push({from:pair[1],to:pair[2]});
  }
  const beginning=files.at(-1).period.slice(3,19);
  const tweets=[...entries.values()].sort((a,b)=>a.published_at.localeCompare(b.published_at));
  const {date,edition,baseDate,start,end}=window;
  const meta={date,edition,baseDate,generatedAt:new Date(end).toISOString(),windowHours:(end-start)/HOUR,
    postsAnalysed:tweets.length,period:edition===8?'La nuit de 20 h à 8 h':'Les dernières 24 heures',
    alert:coverage(window,latest.generated_at,gaps,latest.coverage_complete,beginning),
    lastCollection:latest.generated_at};
  return {meta,tweets};
}

// Le compact glisse après chaque collecte. Prendre aussi la dernière version
// antérieure au début de la purge pour compléter les premières minutes du soir.
export function fromHistory(window,head='HEAD',useLots=true) {
  assert(head==='HEAD'||/^[a-f0-9]{40}$/.test(head));
  git('merge-base','--is-ancestor',head,'HEAD');
  const dir='data/ia/'+window.edition+'/';
  if(useLots && git('ls-tree','--name-only',head,'--',dir+'index.json')){
    const index=JSON.parse(git('show',head+':'+dir+'index.json'));
    if(index.date===window.date && index.edition===window.edition && index.fin===new Date(window.end).toISOString()){

      assert(index.releve>=stamp(window.end)||index.releve===JSON.parse(git('show',head+':data/tweets-compact.json')).generated_at,'Lots obsolètes : relancer la collecte locale');
      const tweets=unpack(index,name=>git('show',head+':'+dir+name));
      const {date,edition,baseDate,start,end}=window;
      assert(tweets.every(t=>t.published_at>=stamp(start)&&t.published_at<stamp(end)));
      return {tweets,shortRefs:true,meta:{date,edition,baseDate,generatedAt:index.fin,windowHours:(end-start)/HOUR,
        postsAnalysed:tweets.length,period:edition===8?'La nuit de 20 h à 8 h':'Les dernières 24 heures',
        alert:index.alerte,lastCollection:index.releve}};
    }
  }
  const path='data/tweets-compact.json';
  const commits=git('log','-500','--format=%H',head,'--',path).split('\n');
  const files=[];
  let runs;
  for(const commit of commits){
    const file=JSON.parse(git('show',commit+':'+path));
    if(!runs)runs=JSON.parse(git('show',commit+':data/gaps.json')).runs;
    if(!files.length || file.period.slice(3,19)<=stamp(window.start)){
      files.push(file);
      if(file.period.slice(3,19)<=stamp(window.start))break;
    }
  }
  assert(files.length,'Compact introuvable');
  return select(window,files,runs);
}
