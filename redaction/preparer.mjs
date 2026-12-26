import {readFileSync,writeFileSync,mkdirSync,readdirSync,unlinkSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {slot,fromHistory} from './flux.mjs';
import {indexedPosts} from './references.mjs';

const MAX_INDEX_BYTES=64000, PAGE_BYTES=14500;
const read=p=>JSON.parse(readFileSync(p,'utf8'));
const bytes=v=>Buffer.byteLength(JSON.stringify(v));
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
const preview=(text,n)=>{
  const plain=text.replace(/https?:\/\/\S+/g,'').replace(/\s+/g,' ').trim();
  return plain.length<=n?plain:plain.slice(0,n).replace(/\s+\S*$/,'')+'…';
};

// Tous les messages sont conservés dans les lectures. Seul l'index est abrégé.
export function dossier(input, revision, base, current) {
  const {meta,tweets}=input;
  const packet={version:1,date:meta.date,edition:meta.edition,revision,status:'ready',meta};
  if(current?.date===meta.date&&current?.edition===meta.edition){
    return {packet:{...packet,status:'published'},pages:[]};
  }
  if(!tweets.length)return {packet:{...packet,status:'no_data'},pages:[]};
  if(meta.edition===8&&base?.date!==meta.baseDate){
    return {packet:{...packet,status:'missing_base',expectedBase:meta.baseDate},pages:[]};
  }
  if(meta.edition===8)packet.veille=base.sections.flatMap(s=>s.topics.map(t=>({id:t.id,title:t.title,summary:t.summary})));
  // Les mêmes textes relayés plusieurs fois n'occupent qu'une ligne d'index.
  const groups=new Map();
  for(const {id,post:p} of indexedPosts(tweets)){
    const key=p.text.replace(/\s+/g,' ').trim();
    if(!groups.has(key))groups.set(key,{post:p,id,count:0});
    groups.get(key).count++;
  }
  const pages=[];let page=[];
  for(const {post,id,count} of groups.values()){
    const row=[id,post.published_at,post.author_name,post.text,count];
    if(page.length&&bytes([...page,row])>PAGE_BYTES){pages.push(page);page=[];}
    page.push(row);
  }
  if(page.length)pages.push(page);
  packet.format={index:'[id, aperçu non exhaustif, nombre de relais]',lectures:'[id, heure Paris, compte, texte intégral, relais]',source:'Lire le texte intégral de la publication retenue avant de vérifier ses faits. Les aperçus ne sont pas des preuves.'};
  const total=pages.reduce((n,p)=>n+p.length,0);
  let length=Math.min(180,Math.max(24,Math.floor(52000/Math.max(1,total))-13));
  // Construire depuis les originaux à chaque tentative, sans perte cumulative.
  const index=n=>pages.map((rows,i)=>({path:'redaction/lectures/'+String(i+1).padStart(3,'0')+'.json',rows:rows.length,posts:rows.map(r=>[r[0],preview(r[3],n),r[4]])}));
  packet.lectures=index(length);
  while(bytes(packet)>MAX_INDEX_BYTES&&length>24){length=Math.max(24,length-4);packet.lectures=index(length);}
  packet.stats={originalPosts:tweets.length,indexedTexts:total,previewChars:length,indexBytes:0,readingBytes:pages.reduce((n,p)=>n+bytes(p),0)};
  for(let i=0;i<3;i++)packet.stats.indexBytes=bytes(packet);
  // Une journée exceptionnelle bloque le lecteur plutôt que de lui envoyer un contexte illimité.
  if(bytes(packet)>MAX_INDEX_BYTES)return {packet:{version:1,date:meta.date,edition:meta.edition,revision,status:'too_large',meta,stats:packet.stats},pages:[]};
  return {packet,pages};
}

export function prepare(now=Date.now()) {
  // Préparer le bouclage dès les dix dernières minutes, sans inclure le futur.
  const window=slot(now+10*60000);
  const revision=git('log','-1','--format=%H','--','data/tweets-compact.json');
  const input=fromHistory(window,revision);
  const {packet,pages}=dossier(input,revision,read('site/brief.json'),read(window.edition===8?'site/update.json':'site/brief.json'));
  const folder='redaction/lectures';mkdirSync(folder,{recursive:true});
  const wanted=new Set();
  for(let i=0;i<pages.length;i++){
    const file=String(i+1).padStart(3,'0')+'.json';wanted.add(file);
    writeFileSync(folder+'/'+file,JSON.stringify({version:1,date:window.date,edition:window.edition,revision,posts:pages[i]})+'\n');
  }
  for(const f of readdirSync(folder))if(/^\d{3}\.json$/.test(f)&&!wanted.has(f))unlinkSync(folder+'/'+f);
  writeFileSync('redaction/dossier.json',JSON.stringify(packet)+'\n');
  console.log(JSON.stringify({status:packet.status,date:packet.date,edition:packet.edition,pages:pages.length,...packet.stats}));
  return packet;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))prepare();
