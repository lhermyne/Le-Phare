import {photoPath} from './photo-article.mjs?v=tweet4';
import {rubriques, regrouper} from './rubriques.mjs?v=medias';
import {leadTopic, selectEssentials, measureReading} from './lecture.mjs';

(function () {
    "use strict";

    var BASE_PATH = "brief.json";
    var UPDATE_PATH = "update.json";
    var LOAD_TIMEOUT_MS = 10000;
    var REFRESH_AFTER_MS = 15 * 60 * 1000;
    var DEFAULT_WINDOW_HOURS = 24;
    var MAX_UPDATE_DELAY_HOURS = 20;
    var HOUR_IN_MS = 3600 * 1000;

    var NOON_HOUR = 14;
    var DEFAULT_MORNING_EDITION = 8;
    var DEFAULT_EVENING_EDITION = 20;

    var app = document.getElementById("app");
    var staleNote = document.getElementById("stale-note");

    var hasRendered = false;
    var illustration = null;
    var photos = {};
    var isLoading = false;
    var lastLoadedAt = 0;
    

    var clockFormatter = new Intl.DateTimeFormat("fr-FR", {
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZone: "Europe/Paris"
    });

    var hourFormatter = new Intl.DateTimeFormat("fr-FR", {
      hour: "numeric",
      hourCycle: "h23",
      timeZone: "Europe/Paris"
    });

    var dateFormatter = new Intl.DateTimeFormat("fr-FR", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "Europe/Paris"
    });

    document.documentElement.lang = "fr";

    /* ---------- Utilitaires ---------- */

    function createElement(tag, className, text) {
      var node = document.createElement(tag);
      if (className) {
        node.className = className;
      }
      if (text) {
        node.textContent = text;
      }
      return node;
    }

    function appendAll(parent, children) {
      children.forEach(function (child) {
        if (child) {
          parent.appendChild(child);
        }
      });
      return parent;
    }

    function asText(value) {
      if (value === null || value === undefined) {
        return "";
      }
      return String(value).trim();
    }

    function asList(value) {
      return Array.isArray(value) ? value : [];
    }

    function asObject(value) {
      return value && typeof value === "object" && !Array.isArray(value) ? value : {};
    }

    function slugify(value) {
      return String(value).toLowerCase().replace(/[^a-z0-9_-]+/g, "-");
    }

    function topicDomId(topicId) {
      return "topic-" + slugify(topicId);
    }

    function safeUrl(value) {
      try {
        var parsed = new URL(asText(value));
        if (parsed.protocol === "https:" || parsed.protocol === "http:") {
          return parsed.href;
        }
      } catch (error) {
        // Une adresse illisible est simplement ignorée.
      }
      return "";
    }

    function parseDate(value) {
      var parsed = new Date(value);
      return isNaN(parsed.getTime()) ? null : parsed;
    }

    function formatClock(date) {
      return clockFormatter.format(date).replace(":", "h");
    }

    function describeAge(date) {
      var minutes = Math.round((Date.now() - date.getTime()) / 60000);
      if (minutes < 2) {
        return "à l'instant";
      }
      if (minutes < 60) {
        return "il y a " + minutes + " min";
      }
      var hours = Math.round(minutes / 60);
      if (hours < 36) {
        return "il y a " + hours + " h";
      }
      return "il y a " + Math.round(hours / 24) + " j";
    }

    function normalizeSource(raw) {
      var label = asText(raw && raw.label);
      if (!label) {
        return null;
      }
      return {
        kind: raw.kind === "post" ? "post" : "article",
        label: label,
        url: safeUrl(raw.url)
      };
    }

    function normalizeSourceList(value) {
      return asList(value).map(normalizeSource).filter(Boolean);
    }

    function normalizeTopic(raw, sectionIndex, topicIndex, isNew) {
      return {
        id: asText(raw.id) || "s" + sectionIndex + "t" + topicIndex,
        title: asText(raw.title),
        summary: asText(raw.summary),
        detail: asList(raw.detail).map(asText).filter(Boolean),
        sourceCount: Number(raw.sourceCount) || 0,
        sources: normalizeSourceList(raw.sources),
        isNew: isNew,
        additions: []
      };
    }

    function normalizeSections(data, isNew) {
      return asList(data.sections)
        .map(function (rawSection, sectionIndex) {
          var section = asObject(rawSection);
          var topics = asList(section.topics)
            .map(function (rawTopic, topicIndex) {
              return normalizeTopic(asObject(rawTopic), sectionIndex, topicIndex, isNew);
            })
            .filter(function (topic) {
              return topic.title;
            });

          return {
            id: asText(section.id) || "s" + sectionIndex,
            title: asText(section.title),
            raw: section,
            topics: topics
          };
        })
        .filter(function (section) {
          return section.topics.length > 0;
        });
    }

    function normalizeItems(value, isNew) {
      return asList(value)
        .map(function (raw) {
          if (typeof raw === "string") {
            return { text: asText(raw), ref: "", emoji: "", isNew: isNew };
          }
          return {
            text: asText(raw && raw.text),
            ref: asText(raw && raw.ref),
            emoji: asText(raw && raw.emoji),
            isNew: isNew
          };
        })
        .filter(function (item) {
          return item.text;
        });
    }

    function normalizeAdditions(value) {
      return asList(value)
        .map(function (raw) {
          var item = asObject(raw);
          return {
            ref: asText(item.ref),
            kind: item.kind === "correction" ? "correction" : "ajout",
            text: asText(item.text),
            sourceCount: Number(item.sourceCount) || 0,
            sources: normalizeSourceList(item.sources)
          };
        })
        .filter(function (addition) {
          return addition.ref && addition.text;
        });
    }

    function parseEditionNumber(value, generated, fallback) {
      var parsed = parseInt(asText(value), 10);
      if (!isNaN(parsed)) {
        return parsed;
      }
      if (generated) {
        var hour = Number(hourFormatter.format(generated));
        return hour < NOON_HOUR ? DEFAULT_MORNING_EDITION : DEFAULT_EVENING_EDITION;
      }
      return fallback;
    }

    /* ---------- Fusion du brief du soir et des ajouts du matin ---------- */

    function isUpdateForBase(base, update) {
      var baseDate = asText(base.date);
      var updateDate = asText(update.baseDate);
      if (baseDate && updateDate) {
        return baseDate === updateDate;
      }
      var baseGenerated = parseDate(base.generatedAt);
      var updateGenerated = parseDate(update.generatedAt);
      if (!baseGenerated || !updateGenerated) {
        return false;
      }
      var delay = updateGenerated.getTime() - baseGenerated.getTime();
      return delay > 0 && delay < MAX_UPDATE_DELAY_HOURS * HOUR_IN_MS;
    }

    // Un média compte une fois, même si son article et son post sont cités.
    function sourceIdentity(source) {
      const name = source.label.split(/\s+·\s+\d{1,2}:\d{2}|\s*\/\s*AFP\b|\s+avec\s+(?:l['’])?AFP\b/i)[0];
      return name.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
        .replace(/^www\./, '').replace(/\.(fr|com|net|org|eu)$/,'')
        .replace(/[^a-z0-9]/g,'') || source.url;
    }

    function sourceKey(source) {
      return source.url || source.label;
    }

    function mergeSources(baseSources, additions) {
      var merged = baseSources.slice();
      var seen = {};
      merged.forEach(function (source) {
        seen[sourceKey(source)] = true;
      });
      additions.forEach(function (addition) {
        addition.sources.forEach(function (source) {
          var key = sourceKey(source);
          if (!seen[key]) {
            seen[key] = true;
            merged.push(source);
          }
        });
      });
      return merged;
    }

    function attachAdditions(sections, additions) {
      var byTopic = {};
      additions.forEach(function (addition) {
        byTopic[addition.ref] = (byTopic[addition.ref] || []).concat([addition]);
      });
      sections.forEach(function (section) {
        section.topics.forEach(function (topic) {
          topic.additions = byTopic[topic.id] || [];
          topic.additions.forEach(function (addition) {
            topic.sourceCount = Math.max(topic.sourceCount, addition.sourceCount);
          });
          topic.sources = mergeSources(topic.sources, topic.additions);
        });
      });
    }

    function buildView(baseData, updateData) {
      var base = asObject(baseData);
      var update = updateData && isUpdateForBase(base, asObject(updateData))
        ? asObject(updateData)
        : null;

      var baseGenerated = parseDate(base.generatedAt);
      var updateGenerated = update ? parseDate(update.generatedAt) : null;

      const sections = regrouper([
        ...normalizeSections(base, false),
        ...normalizeSections(update || {}, true)
      ]);
      if (update) {
        attachAdditions(sections, normalizeAdditions(update.updates));
      }

      var updateEdition = update
        ? parseEditionNumber(update.edition, updateGenerated, DEFAULT_MORNING_EDITION)
        : 0;

      return {
        hasUpdate: Boolean(update),
        base: base,
        update: update,
        baseGenerated: baseGenerated,
        generated: updateGenerated || baseGenerated,
        editionNumber: update
          ? updateEdition
          : parseEditionNumber(base.edition, baseGenerated, DEFAULT_EVENING_EDITION),
        updateEdition: updateEdition,
        dateLabel: asText(update && update.dateLabel) || asText(base.dateLabel),
        period: update
          ? asText(update.period) || "nouveautés depuis le brief d'hier soir"
          : asText(base.period),
        postsAnalysed: Number(base.postsAnalysed || 0) + Number(update ? update.postsAnalysed || 0 : 0),
        isSample: Boolean(base.sample) || Boolean(update && update.sample),
        notice: asText(update && update.notice),
        alert: update ? [base.alert && "Soir · " + base.alert, update.alert && "Matin · " + update.alert].filter(Boolean).join("\n") : asText(base.alert),
        sections: sections,
        essentialBase: normalizeItems(base.essential, false),
        essentialUpdate: update ? normalizeItems(update.essential, true) : [],
        changed: normalizeItems(base.changed, false).concat(update ? normalizeItems(update.changed, true) : []),
        brief: normalizeItems(base.brief, false).concat(update ? normalizeItems(update.brief, true) : []),
        watch: normalizeItems(base.watch, false).concat(update ? normalizeItems(update.watch, true) : []),
        sourcesArticles: asList(base.sourcesArticles).concat(update ? asList(update.sourcesArticles) : []),
        sourcesAccounts: asList(base.sourcesAccounts).concat(update ? asList(update.sourcesAccounts) : [])
      };
    }

    /* ---------- Temps de lecture ---------- */

    function describeReading(reading, hasUpdate) {
      var text = "⏱ " + reading.core + " min de lecture";
      if (reading.hasDetail && reading.full > reading.core) {
        text += " · " + reading.full + " min avec les détails";
      }
      if (hasUpdate && reading.fresh > 0) {
        text += " · dont " + reading.fresh + " min de nouveautés";
      }
      return text;
    }

    /* ---------- Ouverture et fermeture des sujets ---------- */


    const printAssets = {
  arrow: "<svg class='sign' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' aria-hidden='true'><path d='M5 9l7 7 7-7'/></svg>",
  "clock": "<svg width=\"17\" height=\"17\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M12 7v5l3 2 M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0\"/></svg> ",
  "note": "<svg width=\"17\" height=\"17\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M11 4Q12 2 13 4L22 20H2ZM12 9v5m0 3h.01\"/></svg>"
};
const toggle=document.querySelector('.switch'),back=document.querySelector('.toTop');
function applyMode(dark){
 document.body.classList.toggle('night',dark);
 document.querySelectorAll('.switch').forEach(button=>{
  button.querySelector('span').textContent=dark?'Clair':'Sombre';
  button.setAttribute('aria-pressed',String(dark));
  button.title=dark?'Passer au papier clair':'Passer au papier sombre';
  button.setAttribute('aria-label',button.title);
 });
}
try{applyMode(localStorage.getItem('brief-papier')==='nuit')}catch{applyMode(false)}
toggle.onclick=()=>{applyMode(!document.body.classList.contains('night'));try{localStorage.setItem('brief-papier',document.body.classList.contains('night')?'nuit':'jour')}catch{}};
function scrollButton(){back.classList.toggle('show',scrollY>320)}
window.addEventListener('scroll',scrollButton,{passive:true});scrollButton();


const masthead=document.querySelector('header');
const stickyShell=document.querySelector('.sticky-shell');
const compactBrand=stickyShell.querySelector('.compact-brand');
stickyShell.querySelector('.compact-switch').onclick=()=>toggle.click();

function duplicateHeaderSvg(svg,prefix){
 const copy=svg.cloneNode(true),ids=new Map();
 for(const node of copy.querySelectorAll('[id]')){
  ids.set(node.id,prefix+node.id);
  node.id=prefix+node.id;
 }
 for(const node of [copy,...copy.querySelectorAll('*')]){
  for(const attribute of [...node.attributes]){
   let value=attribute.value;
   for(const [before,after] of ids)value=value.replaceAll('#'+before,'#'+after);
   if(value!==attribute.value)node.setAttribute(attribute.name,value);
  }
 }
 return copy;
}
function syncCompactHeader(view){
 const morning=view.hasUpdate;
 document.body.classList.toggle('edition-matin',morning);
 const logo=duplicateHeaderSvg(masthead.querySelector('.logo'),'compact-logo-');
 const title=document.createElement('span');
 title.className='compact-title';
 title.textContent='Le Phare';
 compactBrand.querySelector('.compact-home').replaceChildren(logo,title);
 compactBrand.querySelector('.compact-stamp').replaceChildren(duplicateHeaderSvg(masthead.querySelector('.stamp'),'compact-stamp-'));
 const date=compactBrand.querySelector('.compact-date');
 date.textContent=document.getElementById('date-label').textContent;
 date.dateTime=(view.update||view.base).date||'';
 compactBrand.querySelector('.compact-edition-label').textContent='Édition du '+(morning?'matin':'soir')+' · heure de Paris';
}
function updateCompactHeader(){
 const compact=scrollY>=masthead.offsetTop+masthead.offsetHeight;
 if(stickyShell.classList.contains('is-compact')===compact)return;
 stickyShell.classList.toggle('is-compact',compact);
 document.body.classList.toggle('compact-header',compact);
 compactBrand.inert=!compact;
 compactBrand.setAttribute('aria-hidden',String(!compact));
}

let refreshNavigation;
(()=>{
 const nav=document.querySelector('nav'),tray=nav.querySelector('div'),line=document.querySelector('.reading-line');
 function getLinks(){return Array.from(nav.querySelectorAll('a'),link=>({link,target:document.getElementById(link.hash.slice(1))}));}
 let sections=[];
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 const root=document.documentElement;
 let pending=false,active=null;
 function update(){
   pending=false;
   updateCompactHeader();
   const available=root.scrollHeight-innerHeight;
   const progress=available>0?Math.max(0,Math.min(1,scrollY/available)):0;
   nav.classList.toggle('pinned',stickyShell.classList.contains('is-compact'));
   line.style.transform='scaleX('+progress+')';
   const marker=stickyShell.offsetHeight+Math.min(125,innerHeight*.18);
   if(!sections.length)return;
   let next=sections[0];
   for(const s of sections)if(s.target && s.target.getBoundingClientRect().top<=marker)next=s;
   if(available>0&&scrollY>=available-2)next=sections.at(-1);
   if(active===next.link)return;
   active?.removeAttribute('aria-current');
   active=next.link;
   active.setAttribute('aria-current','location');
   const center=active.getBoundingClientRect().left+active.offsetWidth/2-innerWidth/2;
   if(tray.scrollWidth>tray.clientWidth)tray.scrollBy({left:center,behavior:reduced.matches?'instant':'smooth'});
 }
 function schedule(){if(!pending){pending=true;requestAnimationFrame(update)}}
 addEventListener('scroll',schedule,{passive:true});
 addEventListener('resize',()=>{active?.removeAttribute('aria-current');active=null;schedule()});
 const observer=new ResizeObserver(schedule);
 observer.observe(document.body);
 observer.observe(masthead);
 document.addEventListener('toggle',schedule,true);
 function fadeTopics(){
   tray.classList.toggle('more-left',tray.scrollLeft>1);
   tray.classList.toggle('more-right',tray.scrollWidth-tray.clientWidth-tray.scrollLeft>1);
 }
 tray.addEventListener('scroll',fadeTopics,{passive:true});
 window.addEventListener('resize',fadeTopics);
 document.fonts.ready.then(fadeTopics);
 function remap(){
   sections=getLinks();
   active=null;
   update();
   fadeTopics();
 }
 refreshNavigation=remap;
})();

    const {clock,note,arrow}=printAssets;
    const icons = rubriques.map(({id,path}) =>
      '<svg class="sign" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path '+(id==='europe'?'fill="currentColor" stroke="none" ':'')+'d="'+path+'"/></svg>'
    );
    const esc=s=>asText(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const tone=i=>'--tone:'+rubriques[i].ink+';--pale:'+rubriques[i].pale;
    const paragraphs=list=>list.map(p=>'<p>'+esc(p)+'</p>').join('');
    const outward='&nbsp;<span class="ext" aria-hidden="true">&#8594;</span>';
    function link(href,label,article=false){
      const url=safeUrl(href);
      const name=asText(label).replace(/\s*·\s*\d{1,2}:\d{2}(?::\d{2})?$/, '');
      return url?'<a class="source-ref"'+(article?' data-article':'')+' href="'+esc(url)+'" rel="noopener noreferrer" target="_blank">'+esc(name)+outward+'</a>':'<span class="source-ref">'+esc(name)+'</span>';
    }
    function leadPhoto(view, topic) {
      const edition=view.update||view.base;
      const image=illustration?.image;
      const src=photoPath(image?.src), source=safeUrl(image?.sourceUrl);
      if(!source||illustration.topicId!==topic.id||illustration.date!==edition.date||illustration.edition!==view.editionNumber)return '';
      const photo=photoPath(photos[source])||photoPath(image.file)||src;
      if (!photo) return '';
      const fallback=src && photo!==src?' data-original="'+esc(src)+'"':'';
      return '<figure class="news-photo"><div class="photo-print"><img src="'+esc(photo)+'" referrerpolicy="no-referrer" crossorigin="anonymous"'+fallback+' alt="'+esc(image.alt||topic.title)+'" decoding="async" fetchpriority="high"></div><figcaption>Source de l’image · <a href="'+esc(source)+'" target="_blank" rel="noopener noreferrer">'+esc(image.source)+outward+'</a></figcaption></figure>';
    }

    function relatedTopic(topics, lead) {
      const ignored=new Set('avec apres avant dans pour sans cette celui celle comme depuis deux trois quatre entre fait faits france francais paris pays jour jours mois annee vendredi samedi dimanche lundi mardi mercredi jeudi matin soir premier derniere nouveau nouvelle selon annonce toujours encore deja'.split(' '));
      const words=text=>new Set((text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().match(/[a-z]{4,}/g)||[])
        .filter(word=>!ignored.has(word)).map(word=>word.length>4&&word.endsWith('s')?word.slice(0,-1):word));
      const leadWords=words(lead.title+' '+lead.summary), leadTitle=words(lead.title);
      const section=topics.get(lead.id).s;
      let best=null, bestScore=2;
      for(const {s,t} of topics.values()){
        if(t.id===lead.id)continue;
        const title=words(t.title), vocabulary=words(t.title+' '+t.summary);
        let score=0;
        for(const word of leadWords){
          if(vocabulary.has(word))score+=1+(leadTitle.has(word)||title.has(word)?2:0);
        }
        if(s.id===section.id&&!/^(france|international|actualités?)$/i.test(s.title))score+=2;
        if(score>bestScore){bestScore=score;best={ref:t.id,text:t.title}}
      }
      return best;
    }
    const shareButton='<button type="button" class="tools-share" aria-label="Partager cet article" title="Partager cet article" aria-haspopup="dialog"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M12 15V2m-5 5 5-5 5 5M5 10H3v11h18V10h-2"/></svg><span>Partager</span></button>';

    document.getElementById('app').addEventListener('click',async event=>{
      const button=event.target.closest('.tools-share');
      if(!button||button.disabled)return;
      const article=button.closest('article');
      button.disabled=true;
      try{
        const {openCard}=await import('./partage.mjs?v=carteqr1');
        openCard(article, photos);
      }catch(error){
        console.warn('Partage indisponible',error);
        const link=new URL(location.href);
        link.hash=article.id;
        window.prompt('Copier le lien de cet article',link.href);
      }finally{
        button.disabled=false;
      }
    });

    function sourceTotal(topic) {
      return new Set(topic.sources.map(sourceIdentity)).size;
    }

    /** La une est déjà visible. Les égalités conservent l’ordre éditorial. */
    function rankSections(sections, lead) {
      return sections.map(s => {
        const rest = s.topics.filter(topic => topic !== lead);
        const counts = new Map(rest.map(topic => [topic, sourceTotal(topic)]));
        rest.sort((a, b) => counts.get(b) - counts.get(a));
        const total = rest.reduce((sum, topic) => sum + counts.get(topic), 0);
        const score = rest.length ? (counts.get(rest[0]) + total / rest.length) / 2 : 0;
        return {s, rest, score};
      }).sort((a, b) => b.score - a.score);
    }

    /** Un seul tirage par rubrique, choisi parmi les médias cités. */
    function preparePhoto(image) {
      const onError = () => {
        if (image.dataset.original) {
          const original = image.dataset.original;
          delete image.dataset.original;
          image.removeAttribute('crossorigin');
          image.src = original;
          return;
        }
        // Certains médias autorisent l’affichage sans permettre le dessin de la carte.
        if (image.crossOrigin && image.src.startsWith('https:') &&
            new URL(image.src).origin !== location.origin) {
          const original = image.src;
          image.removeAttribute('crossorigin');
          image.src = original;
          return;
        }
        image.closest('figure')?.remove();
      };
      image.onerror = onError;
      if (image.complete && !image.naturalWidth) {
        onError();
        return;
      }
      if (new URL(image.src).origin === location.origin) return;

      async function applyScreen() {
        image.onload = null;
        try {
          const {printImage} = await import('./tirage.mjs');
          if (image.isConnected && image.naturalWidth) {
            image.src = printImage(image).toDataURL('image/webp', 0.93);
          }
        } catch {
          // Si le média refuse le canevas, garder sa photo distante.
        }
      }
      if (image.complete) applyScreen();
      else image.onload = applyScreen;
    }

    function openingPhoto(topic) {
      const source = topic.sources.find(item => photoPath(photos[item.url]));
      if (!source) return '';
      const credit = photos['credit:' + source.url] || source;

      return '<figure class="news-photo opening"><img loading="lazy" decoding="async" referrerpolicy="no-referrer" crossorigin="anonymous" src="'
        + esc(photoPath(photos[source.url])) + '" alt="' + esc(topic.title) + '">'
        + '<figcaption>Source de l’image · ' + link(credit.url, credit.label) + '</figcaption></figure>';
    }

    function article(t, sectionTitle, picture=''){
      const id=topicDomId(t.id);
      const sources = t.sources.map(source => link(source.url, source.label, source.kind === 'article'));
      const details=t.detail.length?'<div id="d-'+id+'" class="expanded" hidden>'+paragraphs(t.detail)+'</div><button type="button" class="read-toggle" aria-expanded="false" aria-controls="d-'+id+'"><span>Lire les détails</span>'+arrow+'</button>':'';
      // Les anciennes éditions ne fournissent que la liste de liens.
      const count = sourceTotal(t);
      const label = count === 1 ? '1 source' : count + ' sources';
      const newspaper = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true">'
        + '<path d="M5 20h15a2 2 0 0 0 2-2V8h-4M2 4h16v14a2 2 0 0 0 2 2H5a3 3 0 0 1-3-3Z"/>'
        + '<path d="M5 8h10M5 12h4v4H5zM11 12h4m-4 4h4"/></svg>';
      const references = sources.length
        ? '<button type="button" class="source-toggle" aria-expanded="false" aria-controls="refs-' + id + '" aria-label="' + label + '">' + newspaper + count + arrow + '</button><div hidden class="links" id="refs-'+id+'">' + sources.join('') + '</div>'
        : '';
      const additions = t.additions.map(item => {
        const label = item.kind === 'correction' ? 'Correction du matin' : 'Mise à jour';
        return '<p class="summary"><strong><em>'+label+' —</em></strong> '+esc(item.text)+'</p>';
      }).join('');
      return '<article id="'+id+'" data-category="'+esc(sectionTitle)+'">'+'<h3>'+(t.isNew?'<span class="morning-stamp">Nouveauté</span>':'')+esc(t.title)+'</h3>'+picture+'<p class="summary">'+esc(t.summary)+'</p>'+additions+'<div class="actions">'+details+shareButton+references+'</div></article>';
    }

    const phoneLayout=matchMedia('(max-width:740px)');
    let mobileEssentialsOpen=false;
    let essentialsObserver=null;
    phoneLayout.addEventListener('change',()=>{
      const panel=app.querySelector('.essentials-panel');
      if(panel)panel.open=!phoneLayout.matches||mobileEssentialsOpen;
    });

    function render(view){
      const oldEssentials=app.querySelector('.essentials-panel');
      if(phoneLayout.matches&&oldEssentials)mobileEssentialsOpen=oldEssentials.open;
      const essentialsScroll=app.querySelector('.essentials-content')?.scrollTop||0;
      essentialsObserver?.disconnect();
      const open=new Set([...document.querySelectorAll('article .source-toggle[aria-expanded="true"]')].map(n=>n.closest('article').id));
      const expanded=new Set([...app.querySelectorAll('.expanded:not([hidden])')].map(n=>n.id));
      const topics=new Map(), navItems=[], groups=[];
      view.sections.forEach(s=>{
        s.mark=rubriques.findIndex(item=>item.id===s.id);
        s.topics.forEach(t=>topics.set(t.id,{s,t}));
      });
      const lead = leadTopic(view);
      if(!lead)return showEmpty();
      const selectedEssentials = selectEssentials(view, topics, lead.id);
      const mainSection=topics.get(lead.id).s;
      const date=view.generated;
      const day=(date?dateFormatter.format(date):view.dateLabel||view.base.date||'Le Phare');
      document.querySelector('.top b').textContent=day[0].toUpperCase()+day.slice(1);
      const stamp=document.querySelector('.stamp');
      const morning=view.hasUpdate;
      stamp.classList.toggle('is-morning',morning);
      stamp.querySelector('textPath').textContent=morning?'ÉDITION DU MATIN':'ÉDITION DU SOIR';
      stamp.querySelector('text:last-of-type').firstChild.nodeValue=String(view.editionNumber);
      stamp.setAttribute('aria-label',(morning?'Édition du matin, ':'Édition du soir, ')+view.editionNumber+' h');
      syncCompactHeader(view);
      document.querySelector('#signature-date').textContent=day[0].toUpperCase()+day.slice(1)+' · '+(morning?'Édition du matin':'Édition du soir');
      document.title='Le Phare · '+day+' · '+view.editionNumber+' h';
      const briefs = view.brief.filter(item => !topics.has(item.ref));
      const visible = selectedEssentials.morning.concat(selectedEssentials.evening, view.changed, briefs);
      const times = measureReading(view, visible);
      let reading=describeReading(times,morning).replace(/^⏱ /,'').replaceAll(' · ',' <i>·</i> ');
      const notice=[view.notice,view.isSample?'Édition de démonstration':''].filter(Boolean).join(' ');
      // Le bilan de collecte peut donner la date de fin entre les deux heures.
      const interval = /(\d{2}) h (\d{2}) [^\d.\n]{1,5}(?:\d{2}\/\d{2} à )?(\d{2}) h (\d{2})/g;
      const gaps = [...view.alert.matchAll(interval)];
      const suffix = gaps.length > 1 ? ' créneaux' : ' créneau';
      const label = gaps.length ? ' · ' + gaps.length + suffix : '';
      const alerts = gaps.map(([, h1, m1, h2, m2]) => {
        return h1 + ':' + m1 + '–' + h2 + ':' + m2;
      }).join(' · ');
      const compactReading=times.core+' min'+(times.hasDetail&&times.full>times.core?' · '+times.full+' avec détails':'');
      const coverageText = 'Couverture partielle' + label + (alerts ? ' : ' + alerts : '');
      const keepOpen = document.getElementById('coverage-info')?.textContent === coverageText
        && document.getElementById('coverage-toggle')?.getAttribute('aria-expanded') === 'true';
      const indicator = view.alert
        ? '<button type="button" id="coverage-toggle" aria-label="Couverture partielle" aria-controls="coverage-info" aria-expanded="false">'+note+arrow+'</button>'
        : '';
      document.querySelector('#edition-info').innerHTML='<div class="meta"><span class="reading-times">'+clock+'<span class="reading-full">'+reading+'</span><span class="reading-compact" aria-hidden="true">'+esc(compactReading)+'</span></span>'+indicator+'<span class="stats">'+esc(view.period)+' · '+view.postsAnalysed+' publications · '+topics.size+' sujets</span><button id="expand-all"><span>Tout déplier</span>'+arrow+'</button></div>'+
        (notice?'<p class="note">'+esc(notice)+'</p>':'')+
        (view.alert?'<p id="coverage-info" hidden>'+esc(coverageText)+'</p>':'');
      const toggleCoverage = document.getElementById('coverage-toggle');
      if (toggleCoverage) {
        const info = document.getElementById('coverage-info');
        function showCoverage(open) {
          info.hidden = !open;
          toggleCoverage.setAttribute('aria-expanded', String(open));
        }
        showCoverage(keepOpen);
        toggleCoverage.onclick = () => showCoverage(info.hidden);
      }
      function essentials(items,title){
        if(!items.length)return '';
        const heading=title?'<div class="row"><h2>'+title+'</h2><span class="sub" style="color:var(--red)">'+items.length+' point'+(items.length>1?'s clés':' clé')+'</span></div>':'';
        return heading+items.map((item,i)=>{
          const found=topics.get(item.ref);
          const mark=found?.s.mark??0;
          return '<a class="list" style="'+tone(mark)+'" href="#'+(found?topicDomId(item.ref):'essentiel')+'"><strong>'+String(i+1).padStart(2,'0')+'</strong><em>'+icons[mark]+esc(found?.s.title||'Actualité')+'</em>'+esc(item.text)+'</a>';
        }).join('');
      }
      const essentialCount=selectedEssentials.morning.length+selectedEssentials.evening.length;
      const essentialHtml=essentials(selectedEssentials.morning,'Ce matin')+essentials(selectedEssentials.evening,morning?'Hier soir':'');
      navItems.push(essentialHtml?'<a href="#essentiel">✦ &nbsp; L’essentiel</a>':'<a href="#'+topicDomId(lead.id)+'">✦ &nbsp; La une</a>');
      const anchor=item=>topics.has(item.ref)?'#'+topicDomId(item.ref):'#essentiel';
      const feature=relatedTopic(topics,lead);
      const photo=leadPhoto(view,lead);
      const leadHtml='<div class="grid"><div class="lead" style="'+tone(mainSection.mark)+'"><div class="headline-band">'+icons[mainSection.mark]+'<span>'+esc(mainSection.title)+' <span class="separator">/</span> À la une</span></div>'+
        article(lead,mainSection.title,photo)+(feature?'<a class="focus" href="'+anchor(feature)+'"><b>À voir aussi</b>'+esc(feature.text)+'</a>':'')+
        '</div>'+(essentialHtml?'<aside id="essentiel"><details class="essentials-panel"'+(!phoneLayout.matches||mobileEssentialsOpen?' open':'')+'><summary class="essentials-toggle"><b><span aria-hidden="true" class="essential-star">✦</span>L’essentiel</b><span>'+essentialCount+(essentialCount===1?' sujet':' sujets')+'</span>'+arrow+'</summary><div class="essentials-content" role="region" aria-label="Sommaire des essentiels" tabindex="0">'+essentialHtml+'</div></details></aside>':'')+'</div>';
      // Le classement du menu ne doit pas changer la une choisie par la rédaction.
      rankSections(view.sections, lead).forEach(({s, rest}) => {
        let illustrated = false;
        const articles = rest.map(topic => {
          const photo = illustrated ? '' : openingPhoto(topic);
          if (photo) illustrated = true;
          return article(topic, s.title, photo);
        });
        const id='rub-'+s.id;
        const target=rest.length?id:topicDomId(lead.id);
        const linkHtml='<a style="'+tone(s.mark)+'" href="#'+target+'">'+icons[s.mark]+esc(s.title)+'</a>';
        if(!rest.length){
          // La une précède les autres feuilles dans le suivi du défilement.
          navItems.splice(1,0,linkHtml);
          return;
        }
        navItems.push(linkHtml);
        groups.push('<section id="'+id+'" style="'+tone(s.mark)+'"><div class="row"><h2>'+icons[s.mark]+esc(s.title)+'</h2><span class="sub">'+(s===mainSection?'À lire aussi':rest.length+' sujet'+(rest.length>1?'s':''))+'</span></div><div class="columns">'+articles.join('')+'</div></section>');
      });
      for(const [title,items] of [['Ce qui a changé',view.changed],['En bref',briefs]]){
        if(items.length)groups.push('<section><h2>'+title+'</h2>'+items.map(i=>'<p class="short"><a href="'+anchor(i)+'">'+esc(i.text)+'</a></p>').join('')+'</section>');
      }
      const refs = new Map();
      for (const a of view.sourcesArticles.concat(view.sourcesAccounts)) {
        const title = [a.media || a.name, a.title || a.handle].filter(Boolean).join(' · ');
        if (title) {
          refs.set(a.url || title, '<p class="short">' + link(a.url, title) + '</p>');
        }
      }
      groups.push('<section id="sources"><details><summary class="row"><h2>Sources</h2>'+arrow+'</summary>'+[...refs.values()].join('')+'</details></section>');
      navItems.push('<a href="#sources">Sources</a>');
      document.querySelector('nav div').innerHTML=navItems.join('');
      app.innerHTML=leadHtml+groups.join('');
      const essentialsPanel=app.querySelector('.essentials-panel');
      if(essentialsPanel){
        const content=essentialsPanel.querySelector('.essentials-content');
        const leadElement=app.querySelector('.lead');
        const matchHeight=()=>leadElement.parentElement.style.setProperty('--lead-height',leadElement.getBoundingClientRect().height+'px');
        matchHeight();
        essentialsObserver=new ResizeObserver(matchHeight);
        essentialsObserver.observe(leadElement);
        content.scrollTop=essentialsScroll;
        essentialsPanel.addEventListener('toggle',()=>{
          if(phoneLayout.matches)mobileEssentialsOpen=essentialsPanel.open;
        });
        document.querySelector('nav a[href="#essentiel"]').onclick=()=>{essentialsPanel.open=true};
      }
      app.querySelectorAll('.news-photo img').forEach(preparePhoto);
      // Chaque feuille recouvre la suivante, quel que soit le nombre de rubriques.
      Array.from(app.children).forEach((sheet,i,sheets)=>{sheet.style.zIndex=String(sheets.length-i)});
      const all=document.getElementById('expand-all');
      const buttons=[...app.querySelectorAll('.read-toggle')];
      function set(button,on){
        document.getElementById(button.getAttribute('aria-controls')).hidden=!on;
        button.setAttribute('aria-expanded',String(on));
        button.querySelector('span').textContent=on?'Moins de détails':'Lire les détails';
      }
      function adjust(){all.querySelector('span').textContent=buttons.every(b=>b.getAttribute('aria-expanded')==='true')?'Tout replier':'Tout déplier'}
      for(const btn of buttons){
        const panel=document.getElementById(btn.getAttribute('aria-controls'));
        set(btn,expanded.has(panel.id));
        btn.onclick=()=>{
          const before=btn.getBoundingClientRect().top;
          set(btn,panel.hidden);
          const after=btn.getBoundingClientRect().top;
          if(panel.hidden&&after<65)scrollBy({top:after-before,behavior:'instant'});
          adjust();
        };
      }
      all.hidden=!buttons.length;
      all.onclick=()=>{const on=buttons.some(b=>b.getAttribute('aria-expanded')==='false');buttons.forEach(b=>set(b,on));adjust()};
      adjust();
      app.querySelectorAll('article .source-toggle').forEach(button => {
        const links = document.getElementById(button.getAttribute('aria-controls'));
        function setSources(visible) {
          links.hidden = !visible;
          button.setAttribute('aria-expanded', String(visible));
        }
        setSources(open.has(button.closest('article').id));
        button.onclick = () => setSources(links.hidden);
      });
      document.querySelector('nav a[href="#sources"]').onclick=()=>app.querySelector('#sources details').open=true;
      refreshNavigation();
      if(!hasRendered&&location.hash)document.getElementById(location.hash.slice(1))?.scrollIntoView();
      hasRendered=true;
    }

    function showStatus(title, message) {
      app.textContent = "";
      var status = createElement("div", "status");
      status.appendChild(createElement("p", "status-title", title));
      status.appendChild(createElement("p", "", message));
      app.appendChild(status);
    }

    function showEmpty() {
      hasRendered = false;
      showStatus(
        "Aucune édition publiée pour l'instant",
        "La prochaine édition arrive à 20h. Rouvre cette page à ce moment-là."
      );
    }

    var lastDocumentsKey = null;
    function fetchDocument(path, signal) {
      return fetch(path, { cache: "no-cache", signal: signal }).then(function (response) {
        if (response.status === 404) {
          return { missing: true, data: null };
        }
        if (!response.ok) {
          throw new Error("HTTP " + response.status);
        }
        return response.json().then(function (data) {
          return { missing: false, data: data };
        });
      });
    }

    function handleDocuments(baseResult, updateResult) {
      if (baseResult.missing || !baseResult.data) {
        showEmpty();
        return;
      }
      var updateData = updateResult.missing ? null : updateResult.data;
      var view = buildView(baseResult.data, updateData);
      var documentsKey = JSON.stringify([baseResult.data, updateData, illustration, photos]);
      if (!hasRendered || documentsKey !== lastDocumentsKey) {
        render(view);
        lastDocumentsKey = documentsKey;
      }
      var overdue = view.generated && Date.now() - view.generated.getTime() > 14 * HOUR_IN_MS;
      staleNote.hidden = !overdue;
      staleNote.textContent = "Cette édition date de plus de 14 h. La prochaine parution est en retard.";
    }

    function handleLoadFailure() {
      if (hasRendered) {
        staleNote.textContent = "Actualisation impossible. La dernière édition chargée reste affichée.";
        staleNote.hidden = false;
        return;
      }
      showStatus(
        "Le Phare ne se charge pas",
        "Les fichiers n'ont pas pu être récupérés. Vérifie ta connexion et recharge la page."
      );
    }

    function load() {
      if (isLoading) {
        return;
      }
      isLoading = true;

      var controller = new AbortController();
      var timer = setTimeout(function () {
        controller.abort();
      }, LOAD_TIMEOUT_MS);

      var baseRequest = fetchDocument(BASE_PATH, controller.signal);
      var updateRequest = fetchDocument(UPDATE_PATH, controller.signal);

      var imageRequest=fetchDocument("une.json", controller.signal).catch(function(){return {data:illustration}});
      const photoRequest = fetchDocument('photos/index.json', controller.signal)
        .catch(() => ({data: photos}));
      Promise.all([baseRequest, updateRequest, imageRequest, photoRequest])
        .then(function (results) {
          clearTimeout(timer);
          isLoading = false;
          lastLoadedAt = Date.now();
          staleNote.hidden = true;
          illustration = results[2].data;
          photos = results[3].data || {};
          handleDocuments(results[0], results[1]);
        })
        .catch(function () {
          clearTimeout(timer);
          isLoading = false;
          handleLoadFailure();
        });
    }

    function refreshWhenVisible() {
      var isVisible = document.visibilityState === "visible";
      if (isVisible && Date.now() - lastLoadedAt >= REFRESH_AFTER_MS - 5000) {
        load();
      }
    }

    setInterval(refreshWhenVisible, REFRESH_AFTER_MS);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    load();
  })();
