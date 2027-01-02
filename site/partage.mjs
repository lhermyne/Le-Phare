import {encode} from './uqr.mjs';
import {findPhoto, photoPath, linkedPhoto} from './photo-article.mjs?v=tweet4';

// Préparation locale des cartes de presse. Ce module ne se charge qu’au premier partage.
const $=s=>document.querySelector(s);
const box=document.getElementById('sharebox'),card=$('#card'),ctx=card.getContext('2d');
const brand=$('.brand .logo');

const ink='#2c251d',red='#963e30';
let current,personal,version=0,cardFile;
function noise(){
 let seed=843;
 const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 const c=document.createElement('canvas');
 c.width=c.height=540;
 const pen=c.getContext('2d'),pixels=pen.createImageData(540,540);
 for(let k=0;k<pixels.data.length;k+=4){
   pixels.data[k]=65;pixels.data[k+1]=42;pixels.data[k+2]=14;
   pixels.data[k+3]=Math.pow(random(),4)*116;
 }
 pen.putImageData(pixels,0,0);
 for(let i=0;i<1700;i++){
   pen.strokeStyle=random()>.36?'#5031154a':'#fffde680';
   pen.lineWidth=.3+random()*.9;
   let x=random()*540,y=random()*540;
   pen.beginPath();pen.moveTo(x,y);pen.lineTo(x+random()*8-4,y+random()*5-2);pen.stroke();
 }
 return c;
}
const paper=noise();
let pendingPhoto;
let search;

async function loadCatalog(signal) {
  try {
    const response = await fetch('./photos/index.json', {cache:'no-store', signal});
    if (response.ok) return await response.json();
  } catch {
    // Les sources restent utilisables si le catalogue est indisponible.
  }
  return {};
}

/** Une recherche par ouverture, commune aux trois formats. */
async function articlePhoto(target, signal, catalog) {
  const lead = target.querySelector('.news-photo img');
  if (lead) {
    await lead.decode().catch(() => {});
    if (lead.naturalWidth) {
      let image = lead;
      if (new URL(lead.src).origin !== location.origin && !lead.src.startsWith('data:image/')) {
        try {
          const {printImage} = await import('./tirage.mjs');
          image = printImage(lead);
        } catch {
          // Une image distante protégée peut rester visible sans être exportable.
          image = null;
        }
      }
      if (image) return {image, credit:target.querySelector('figcaption a')?.textContent};
    }
  }

  const links = [...target.querySelectorAll('a.source-ref')];
  const known = links.some(link => photoPath(catalog?.[link.getAttribute('href')]));
  const photos = known ? catalog : await loadCatalog(signal);
  // Si une illustration est déjà publiée, aucune page de presse ne doit être relue.
  let recorded = false;
  for (const link of links) {
    const path = photoPath(photos?.[link.getAttribute('href')]);
    if (!path || signal.aborted) continue;
    recorded = true;
    const image = await (path.startsWith('https:')
      ? linkedPhoto(path, signal).then(printFile)
      : loadPicture(path)).catch(() => null);
    if (image) {
      const credit = photos['credit:' + link.getAttribute('href')];
      return {image, credit:credit?.label || link.textContent};
    }
  }

  if (recorded || lead) return null;

  for (const link of links) {
    if (signal.aborted) break;
    if (!link.hasAttribute('data-article')) continue;
    try {
      const blob = await findPhoto(link.href, signal);
      if (!blob) continue;
      const image = await printFile(blob);
      return {image, credit:link.textContent};
    } catch {
      // Une source peut refuser la lecture depuis le navigateur.
    }
  }
  return null;
}

function loadPicture(path){
 const image=new Image();
 image.src=path;
 return image.decode().then(()=>image);
}
function icon(svg,color){
 const copy=svg.cloneNode(true);
 if(color!=='#f7e8cb')copy.querySelector('.outline-ink')?.remove();
 color=ink;

 copy.querySelector(evening?'.sunrise':'.sunset')?.remove();
 copy.querySelector('.sun-disc,.sunset circle')?.setAttribute('fill',evening?'#984d38':'#b3813f');
 copy.setAttribute('xmlns','http://www.w3.org/2000/svg');
 copy.setAttribute('width','880');copy.setAttribute('height','592');
 copy.setAttribute('color','#29251f');
 copy.querySelector('.sunrise')?.setAttribute('color','#b3813f');
 const beam=copy.querySelector('.beam-body');
 if(beam){beam.setAttribute('opacity','.22');beam.setAttribute('fill','#b68d48')}
 return loadPicture('data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(copy)));
}
// L’édition est celle de la page affichée, même si la carte est partagée plus tard.
const originalSeal=document.querySelector('.brand .stamp');
let evening,issueDate,darkPrint;
function outlineSeal(svg,night){
 const group=svg.querySelector('g[mask]');
 for(const arc of svg.querySelectorAll('textPath')){
   const lower=arc.getAttribute('href')==='#under';
   const label=lower?'HEURE DE PARIS':night?'ÉDITION DU SOIR':'ÉDITION DU MATIN';
   const step=lower?8.6:9.2;
   for(const [i,ch] of Array.from(label).entries()){
     const node=document.createElementNS('http://www.w3.org/2000/svg','text');
     const tilt=(i-(label.length-1)*.5)*step*(lower?-1:1);
     node.setAttribute('transform','rotate('+tilt+' 70 70)');
     node.setAttribute('x','70');
     node.setAttribute('y',lower?'128':'19');
     node.setAttribute('text-anchor','middle');
     node.setAttribute('font-size',lower?'11.4':'12.2');
     node.textContent=ch;
     group.append(node);
   }
   arc.parentElement.remove();
 }
}
function sealImage(stampColor=red){
 const svg=originalSeal.cloneNode(true);
 svg.querySelector(evening?'.stamp-morning':'.stamp-evening')?.remove();
 svg.removeAttribute('class');
 svg.setAttribute('xmlns','http://www.w3.org/2000/svg');
 svg.setAttribute('width','560');
 svg.setAttribute('height','560');
 svg.setAttribute('color',stampColor);
 svg.setAttribute('font-family','Georgia,serif');
 svg.setAttribute('font-weight','bold');
 svg.querySelector('text[x="70"]').firstChild.nodeValue=evening?'20':'8';
 outlineSeal(svg,evening);
 return loadPicture('data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(svg)));
}
let logoReady;
function prepareEdition(){
 evening=!document.body.classList.contains('edition-matin');
 issueDate=$('#date-label').textContent.trim().toUpperCase();
 darkPrint=Promise.all([icon(brand,'#f7e8cb'),sealImage('#f2aa87')]);
}

function rule(y,x=60,end=1020,color=ink){
 ctx.fillStyle=color;ctx.fillRect(x,y,end-x,2);
}
function print(text,x,y,font,color=ink,align='left'){
 ctx.font=font;ctx.textAlign=align;ctx.fillStyle=color;ctx.fillText(text,x,y);
}
function lines(text,font,width=960){
 ctx.font=font;
 const out=[];
 let row='';
 for(const word of text.trim().split(/\s+/)){
   if(ctx.measureText(word).width>width){
     if(row)out.push(row);
     row='';
     for(const char of word){
       if(ctx.measureText(row+char).width>width){out.push(row);row=''}
       row+=char;
     }
   }else if(row&&ctx.measureText(row+' '+word).width>width){out.push(row);row=word}
   else row+=row?' '+word:word;
 }
 if(row)out.push(row);
 return out;
}
function engraving(height,color,logo,section){
 ctx.save();
 ctx.translate(60,213);
 ctx.beginPath();ctx.rect(0,0,960,height);ctx.clip();
 ctx.fillStyle='#dfcda7';ctx.fillRect(0,0,960,height);
 const horizon=height*.69;
 ctx.fillStyle=color;
 ctx.beginPath();ctx.arc(660,horizon-height*.22,height*.31,0,Math.PI*2);ctx.fill();
 ctx.strokeStyle='#f7edd7';ctx.lineWidth=2;
 for(let i=0;i<horizon;i+=6){ctx.beginPath();ctx.moveTo(0,i);ctx.lineTo(960,i);ctx.stroke()}
 ctx.fillStyle='#e5d3b3';ctx.fillRect(0,horizon,960,height);
 for(let i=0;i<height-horizon;i+=4){
   ctx.strokeStyle=i%12?ink:color;
   ctx.lineWidth=i%9?1:2;
   for(let x=0;x<955;x+=65){
     const y=horizon+i+Math.sin(i+x)*2;
     ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+32+21*Math.sin(i*x+1),y+1);ctx.stroke();
   }
 }
 ctx.fillStyle='#e5d3b3';ctx.fillRect(0,height-49,960,49);
 if(logo)ctx.drawImage(logo,90,-height*.018,height*1.55,height*1.04);
 ctx.fillStyle=ink;ctx.fillRect(0,height-44,960,44);
 print('GRAVURE    /    '+section.toUpperCase(),22,height-13,'bold 21px Georgia','#fbefd2');
 ctx.restore();
}
function references(article){
 const names=new Map();
 for(const source of article.querySelectorAll('.source-ref')){
   const label=source.textContent.replace(/[↗→]/g,'').replace(/\s*·\s*\d+:\d+.*$/,'').trim();
   for(let name of label.split(/\s+\/\s+|\s+avec\s+(?:l['’])?/i)){
     name=name.split(' | ')[0].trim();
     const id=name.toLowerCase().replace(/^www\.|\.(fr|com|org|net)$/g,'').replace(/[^a-z0-9éèà]/g,'');
     if(id&&(!names.has(id)||names.get(id).includes('.')))names.set(id,name);
   }
 }
 return [...names.values()];
}
function bodyLines(summary,bs){
 ctx.font=bs+'px Georgia';
 const words=summary.trim().split(/\s+/);
 const first=Array.from(words[0])[0];
 words[0]=words[0].slice(first.length);
 ctx.font='900 '+(bs*2.86)+'px Play,Georgia';
 const indent=ctx.measureText(first).width+bs*.16;
 ctx.font=bs+'px Georgia';
 const rows=[];
 let row='';
 for(const word of words){
   const limit=960-(rows.length<2?indent:0);
   const trial=row?row+' '+word:word;
   if(row&&ctx.measureText(trial).width>limit){rows.push(row);row=word}
   else row=trial;
 }
 if(row)rows.push(row);
 return {rows,first,indent};
}
function justified(row,x,y,bs,last){
 ctx.font=bs+'px Georgia';
 const words=row.split(' ');
 const extra=960-(x-60)-ctx.measureText(row).width;
 if(last||words.length<2){
   print(row,x,y,ctx.font);
   return;
 }
 const step=(extra+ctx.measureText(' ').width*(words.length-1))/(words.length-1);
 for(const w of words){
   print(w,x,y,bs+'px Georgia');
   x+=ctx.measureText(w).width+step;
 }
}
/** Réserver la hauteur du tirage et du bandeau de sources avant de composer le texte. */
function articleCode(url){
 const {size,data}=encode(url,{ecc:'M',border:0});
 const step=Math.max(2,Math.round(100/size));
 const width=size*step;
 return {
   height:width+8*step+20,
   draw(H,floor){
     const left=1020-width;
     const top=Math.round((H+floor-width)/2)+6;
     ctx.fillStyle='#fbefd6';
     data.forEach((row,y)=>row.forEach((dark,x)=>{
       if(dark)ctx.fillRect(left+x*step,top+y*step,step,step);
     }));
   }
 };
}

function layout(title,summary,updates,H,source,code){
 const sourceLines=lines(source,'italic 23px Georgia',652);
 const floor=H-Math.max(code.height,94+28*(sourceLines.length-1));
 const maxPhoto={1080:242,1350:390,1920:715}[H];
 const maxTitle=H===1080?60:H===1350?72:82;
 const maxText=H===1080?37:H===1350?43:51;
 let best=null;
 for(let ts=maxTitle;ts>=26;ts--){
   const headline=lines(title,'900 '+ts+'px Play,Georgia');
   const top=Math.round(241+headline.length*ts*1.065);
   const room=floor-top-50;
   if(room<100)continue;
   let low=14,high=maxText;
   while(low<=high){
     const bs=Math.floor((low+high)/2);
     const body=bodyLines(summary,bs);
     const line=bs*1.235;
     const gap=Math.max(40,bs*1.55);
     const parts=updates.map(({label,text})=>({label,rows:lines(text,bs+'px Georgia')}));
     const height=body.rows.length*line+parts.reduce((n,p)=>n+gap+p.rows.length*line,0);
     const photoH=Math.min(maxPhoto,Math.floor(room-height));
     if(photoH<maxPhoto*.68){high=bs-1;continue}
     const spare=room-height-photoH;
     const score=Math.min(ts/maxTitle,bs/maxText)*2+ts/maxTitle+bs/maxText+photoH/maxPhoto*.65-spare/H;
     if(!best||score>best.score)best={score,ts,bs,headline,body,sourceLines,top,photoH,floor,parts,gap,line,spare};
     low=bs+1;
   }
 }
 return best;
}
// Les deux arêtes varient indépendamment. Leur profil est stable à chaque export.
function paperBand(y,lower){
 const dir=lower?-1:1;
 const start=lower?card.height:0;
 const jagged=new Path2D();
 jagged.moveTo(0,start);
 let seed=lower?237:724;
 let offset=0;
 for(let x=0;x<=1080;x+=2){
   seed=(Math.imul(seed,1664525)+1013904223)>>>0;
   const fibre=seed/4294967296-.5;
   offset=.86*offset+fibre*4.5;
   const undulation=3*Math.sin(x*.024+dir)+2*Math.sin(x*.057+dir*3);
   jagged.lineTo(x,y+offset+undulation+fibre*5);
 }
 jagged.lineTo(1080,start);jagged.closePath();
 ctx.save();
 ctx.shadowColor='#30241446';ctx.shadowBlur=6;ctx.shadowOffsetY=dir*3;
 ctx.fillStyle='#fff6df';ctx.translate(0,dir*4);ctx.fill(jagged);
 ctx.restore();
 ctx.fillStyle='#241f1b';ctx.fill(jagged);
 ctx.save();ctx.clip(jagged);
 ctx.globalAlpha=.22;ctx.strokeStyle='#f2dfbb';ctx.lineWidth=1.3;ctx.stroke(jagged);
 ctx.restore();
}
function masthead(logo,seal){
 const ivory='#f8ecd3';
 paperBand(156,false);
 if(logo)ctx.drawImage(logo,45,18,182,124);
 const font='900 110px Play,Georgia';
 ctx.font=font;
 const m=ctx.measureText('Le Phare');
 const scale=Math.min(530/m.width,97/(m.actualBoundingBoxAscent+m.actualBoundingBoxDescent));
 ctx.save();ctx.translate(533,81);ctx.scale(scale,scale);
 print('Le Phare',0,(m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2,font,ivory,'center');
 ctx.restore();
 if(seal){
   ctx.save();ctx.translate(932,81);ctx.rotate(.095);ctx.globalAlpha=.95;
   ctx.drawImage(seal,-64,-64,128,128);ctx.restore();
 }else print(evening?'ÉDITION DU SOIR':'ÉDITION DU MATIN',1016,95,'bold 23px Georgia',ivory,'right');

}
function draw(){
 return compose().catch(()=>{
    $('#share-state').textContent='Tirage indisponible. Tu peux copier le lien.';
    $('#share-native').hidden=$('#others').hidden=true;
    showDirect(true);
 });
}
async function compose(){
 // Si le format change pendant le décodage, seul le dernier rendu sera proposé.
 const seq=++version;
 const target=current;
 cardFile=null;
 $('#share-save').disabled=true;
 $('#share-native').disabled=true;
 showDirect(!navigator.share);
 $('#share-state').textContent='Recherche de la photo et préparation du tirage…';
 await document.fonts.ready;

 const [logo,seal]=await darkPrint;
 const photo=await pendingPhoto;
 const original=photo?.image;
 const img=original||personal;
 if(seq!==version)return;
 const kind=img?(img===original?'original':'personal'):'engrave';
 $('#pickPhoto').hidden=kind==='original';
 card.height=Number($('#formats [aria-pressed=true]').dataset.height);
 const H=card.height;
 const title=target.querySelector('h3').cloneNode(true);
 title.querySelector('.morning-stamp')?.remove();
 const [intro,...paragraphs]=target.querySelectorAll('p.summary');
 const updates=paragraphs.map(p=>{
   const prefix=p.querySelector('strong')?.textContent||'';
   const label=prefix.startsWith('Correction')?'CORRECTION DU MATIN':'MISE À JOUR DU MATIN';
   return {label,text:p.textContent.slice(prefix.length).trim()};
 });
 const code=articleCode($('#share-url').textContent);
 const section=target.dataset.category?.trim() || 'Actualité';
 const color=getComputedStyle(target.closest('section,.lead')||target).getPropertyValue('--tone').trim()||red;

 const sources=references(target);
 const source=(sources.length===1?'Source : ':'Sources : ')+(sources.join('  ·  ')||'Voir l’article');
 const result=layout(title.textContent,intro.textContent,updates,H,source,code);
 if(!result){showDirect(true);$('#share-state').textContent='Texte trop long pour ce format : choisis un format plus haut.';return}
 const {headline,body,ts,bs,photoH,top,sourceLines,floor,parts,gap,line,spare}=result;
 ctx.fillStyle='#f6ead0';ctx.fillRect(0,0,1080,H);
 masthead(logo,seal);
 const container=target.closest('.lead,section');
 const symbol=container?.querySelector('.headline-band .sign path,h2 .sign path');
 if(symbol){
   ctx.save();
   ctx.translate(60,174);
   ctx.scale(1.4,1.4);
   ctx.lineWidth=1.65;
   ctx.lineCap=ctx.lineJoin='round';
   ctx.strokeStyle=ctx.fillStyle=color;
   const path=new Path2D(symbol.getAttribute('d'));
   if(symbol.getAttribute('stroke')==='none')ctx.fill(path);
   else ctx.stroke(path);
   ctx.restore();
 }
 print(section.toUpperCase(),symbol?106:60,202,'bold 24px Georgia',color);
 rule(216);
 rule(222);
 print(issueDate,1020,202,'bold 21px Georgia',ink,'right');
 let titleY=232+ts*.9;
 for(const row of headline){
   print(row,60,titleY,'900 '+ts+'px Play,Georgia');
   titleY+=ts*1.065;
 }
 ctx.save();
 ctx.translate(0,top-213);
 if(img){
   const w=img.naturalWidth||img.width,h=img.naturalHeight||img.height;
   const scale=Math.max(960/w,photoH/h);
   ctx.save();ctx.beginPath();ctx.rect(60,213,960,photoH);ctx.clip();
   ctx.drawImage(img,540-w*scale/2,213+(photoH-h*scale)/2,w*scale,h*scale);
   ctx.restore();
   if(kind==='original'){
     const credit=(photo.credit||'').split(/[↗→·]/)[0].trim();
     const caption='Photo · '+(credit&&credit.length<=62?credit:'Source de la une');
     ctx.font='italic 21px Georgia';
     ctx.fillStyle='#f8edd8';
     ctx.fillRect(60,213+photoH-34,Math.min(960,ctx.measureText(caption).width+22),34);
     print(caption,70,213+photoH-10,'italic 21px Georgia');
   }
 }else engraving(photoH,color,await logoReady,section);
 ctx.strokeStyle=ink;ctx.lineWidth=2;ctx.strokeRect(56,209,968,photoH+8);
 ctx.restore();
 let y=top+photoH+29+bs*.86+Math.max(0,spare*.32);
 print(body.first,58,y+line,'900 '+(bs*2.86)+'px Play,Georgia',color);
 for(const [index,row] of body.rows.entries()){
   justified(row,60+(index<2?body.indent:0),y,bs,index===body.rows.length-1);
   y+=line;
 }
 for(const part of parts){
   const size=Math.max(18,Math.min(30,Math.round(bs*.8)));
   const font='bold '+size+'px Georgia';
   const middle=y-line+gap*.62;
   ctx.font=font;
   const offset=ctx.measureText(part.label).width/2+22;
   rule(middle,60,540-offset,color);
   rule(middle,540+offset,1020,color);
   print(part.label,540,middle+size*.34,font,color,'center');
   y+=gap;
   for(const [i,row] of part.rows.entries()){
     justified(row,60,y,bs,i===part.rows.length-1);
     y+=line;
   }
 }
 const footerInk='#fbefd6';
 paperBand(floor+9,true);
 const baseline=(floor+H)/2-5-(sourceLines.length-1)*14;
 for(const [i,row] of sourceLines.entries())print(row,60,baseline+i*28,'italic 23px Georgia',footerInk);
 print('lhermyne.github.io/Le-Phare',60,baseline+28*sourceLines.length+5,'italic 22px Georgia',footerInk);
 code.draw(H,floor);
 ctx.globalAlpha=.42;
 ctx.fillStyle=ctx.createPattern(paper,'repeat');ctx.fillRect(0,0,1080,H);ctx.globalAlpha=1;
 const blob=await new Promise(resolve=>card.toBlob(resolve,'image/png'));
 if(seq!==version)return;
 if(!blob)throw Error('Image vide');
 cardFile=new File([blob],target.id+'-'+H+'.png',{type:'image/png'});
 $('#share-save').disabled=false;$('#share-native').disabled=false;refreshShare();
 $('#share-state').textContent='';
}
let uploadId=0;
/** @param {HTMLElement} article Sujet affiché dans la page. */
export function openCard(article, catalogue){
 prepareEdition();
 logoReady=icon(brand,ink).catch(()=>null);
 ++uploadId;
 current=article;
 search?.abort();
 search=new AbortController();
 const controller=search;
 const timer=setTimeout(()=>controller.abort(),6000);
 pendingPhoto=articlePhoto(article,controller.signal,catalogue).finally(()=>clearTimeout(timer));
 $('#share-url').hidden=true;showDirect(false);
 const link=new URL(location.href);
 link.search='';
 link.hash=article.id;
 $('#share-url').textContent=link.href;
 personal=null;
 $('#share-photo').value='';
 $('#pickPhoto').hidden=true;
 $('#share-url').hidden=true;
 if(!box.open)box.showModal();
 box.scrollTop=0;
 draw();
}

box.onclose=()=>{search?.abort();pendingPhoto=null;++uploadId;++version;personal=null;cardFile=null;current=null;card.height=1};
$('#dismiss').onclick=()=>box.close();

// Compatibilité avec les navigateurs sans fermeture native sur le fond.
if (!('closedBy' in box)) {
  function outside(event) {
    const rect = box.getBoundingClientRect();
    return event.target === box && (event.clientX < rect.left || event.clientX >= rect.right ||
      event.clientY < rect.top || event.clientY >= rect.bottom);
  }

  let startedOutside = false;
  box.addEventListener('pointerdown', event => {
    startedOutside = outside(event);
  });
  box.addEventListener('click', event => {
    if (startedOutside && outside(event)) box.close();
    startedOutside = false;
  });
}

for(const btn of document.querySelectorAll('#formats button')){
 btn.onclick=()=>{
   for(const item of document.querySelectorAll('#formats button'))item.setAttribute('aria-pressed',String(item===btn));
   draw();
 };
}
async function printFile(file){
 const url=URL.createObjectURL(file);
 try{
   const image=await loadPicture(url);
   const {printImage}=await import('./tirage.mjs');
   return printImage(image);
 }finally{
   URL.revokeObjectURL(url);
 }
}

$('#share-photo').onchange=async e=>{
 const file=e.target.files[0];
 if(!file)return;
 const token=++uploadId;
 if(file.size>24000000){
   $('#share-state').textContent='Photo trop lourde. Choisis une image de moins de 24 Mo.';
   return;
 }
 try{
   $('#share-state').textContent='Impression sur papier journal…';
   const sheet=await printFile(file);
   if(token!==uploadId)return;
   personal=sheet;
   await draw();
 }catch{if(token===uploadId)$('#share-state').textContent='Photo illisible ou trop haute. Essaie une autre image.'}
 finally{e.target.value=''}
};
$('#share-save').onclick=()=>{
 if(!cardFile)return;
 const a=document.createElement('a');
 a.download=cardFile.name;a.href=URL.createObjectURL(cardFile);a.click();
 setTimeout(()=>URL.revokeObjectURL(a.href),15000);
};
$('#share-copy').onclick=async()=>{
 try{await navigator.clipboard.writeText($('#share-url').textContent);$('#share-state').textContent='Lien copié.'}
 catch{$('#share-url').hidden=false;getSelection().selectAllChildren($('#share-url'));$('#share-state').textContent='Lien sélectionné, copie-le manuellement.'}
};
function showDirect(open){
 $('#direct').hidden=!open;
 $('#others').setAttribute('aria-expanded',String(open));
}
function payload(){
 return {title:current.querySelector('h3').textContent.replace('Nouveauté','').trim(),url:$('#share-url').textContent,files:[cardFile]};
}
function refreshShare(){
 let possible=false;
 try{possible=!!(cardFile&&navigator.share&&navigator.canShare?.(payload()))}catch{}
 $('#share-native').hidden=$('#others').hidden=!possible;
 if(!possible)showDirect(true);
}
$('#others').onclick=()=>showDirect($('#direct').hidden);
$('#share-native').onclick=async()=>{
 if(!cardFile)return;
 try{
   await navigator.share(payload());
 }catch(error){
   if(error.name==='AbortError')return;
   showDirect(true);
   $('#share-state').textContent='Partage indisponible. Choisis une action.';
 }
};
