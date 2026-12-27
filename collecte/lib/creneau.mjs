import {formatParis,findLastParisHour} from './paris-time.mjs';

const HOUR = 3600000;
export const stamp = time=>formatParis(new Date(time).toISOString());
const clock = time=>time.slice(11).replace(':',' h ');


export function slot(now=Date.now()) {
  const end=findLastParisHour(new Date(now),[8,20]).getTime();
  const date=stamp(end).slice(0,10);
  const edition=Number(stamp(end).slice(11,13));
  const start=edition===8 ? findLastParisHour(new Date(end-HOUR),[20]).getTime() : end-24*HOUR;
  return {date,edition,start,end,...(edition===8?{baseDate:stamp(start).slice(0,10)}:{})};
}

export function coverage(window,last,gaps,complete,first) {
  const start=stamp(window.start), end=stamp(window.end);
  const range=(a,b)=>(a.slice(0,10)===b.slice(0,10)?'du '+a.slice(8,10)+'/'+a.slice(5,7)+' de '+clock(a)+' à '+clock(b):'du '+a.slice(8,10)+'/'+a.slice(5,7)+' à '+clock(a)+' au '+b.slice(8,10)+'/'+b.slice(5,7)+' à '+clock(b));
  const notices=[];
  if(first>start) notices.push('Début absent '+range(start,first<end?first:end)+'.');
  if(last<end) notices.push('Données du fil arrêtées à '+clock(last)+'. Les publications '+range(last>start?last:start,end)+' ne sont pas couvertes.');
  const possible=new Set();
  for(const gap of gaps) {
    if(gap.to<=start || gap.from>=end || gap.from>=last)continue;
    possible.add(range(gap.from<start?start:gap.from,gap.to>end?end:gap.to));
  }
  if(possible.size)notices.push('Publications potentiellement manquantes '+[...possible].reverse().join(', ')+'.');
  if(!complete && !notices.length) {
    return 'Couverture déclarée incomplète sur 24 h. Aucun créneau manquant localisé dans cette fenêtre.';
  }
  if(notices.length) notices.unshift(complete?'Couverture incomplète sur la période demandée.':'Couverture déclarée incomplète.');
  return notices.join('\n');
}
