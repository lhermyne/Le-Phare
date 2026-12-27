(function () {
    "use strict";

    var BASE_PATH = "brief.json";
    var UPDATE_PATH = "update.json";
    var LOAD_TIMEOUT_MS = 10000;
    var REFRESH_AFTER_MS = 15 * 60 * 1000;
    var DEFAULT_WINDOW_HOURS = 24;
    var MAX_UPDATE_DELAY_HOURS = 20;
    var HOUR_IN_MS = 3600 * 1000;
    var WORDS_PER_MINUTE = 220;
    var NOON_HOUR = 14;
    var DEFAULT_MORNING_EDITION = 8;
    var DEFAULT_EVENING_EDITION = 20;

    var app = document.getElementById("app");
    var staleNote = document.getElementById("stale-note");

    var hasRendered = false;
    var illustration = null;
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
          return section.title && section.topics.length > 0;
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

    function sectionMatches(first, second) {
      return slugify(first.id) === slugify(second.id) ||
        first.title.toLowerCase() === second.title.toLowerCase();
    }

    function mergeSections(baseSections, addedSections) {
      var merged = baseSections.map(function (section) {
        return { id: section.id, title: section.title, raw: section.raw, topics: section.topics.slice() };
      });

      addedSections.forEach(function (added) {
        var target = null;
        merged.forEach(function (section) {
          if (!target && sectionMatches(section, added)) {
            target = section;
          }
        });
        if (target) {
          target.topics = target.topics.concat(added.topics);
        } else {
          merged.push(added);
        }
      });
      return merged;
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

      var sections = normalizeSections(base, false);
      if (update) {
        sections = mergeSections(sections, normalizeSections(update, true));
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
        changed: normalizeItems(base.changed, false),
        brief: normalizeItems(base.brief, false).concat(update ? normalizeItems(update.brief, true) : []),
        watch: normalizeItems(base.watch, false).concat(update ? normalizeItems(update.watch, true) : []),
        sourcesArticles: asList(base.sourcesArticles).concat(update ? asList(update.sourcesArticles) : []),
        sourcesAccounts: asList(base.sourcesAccounts).concat(update ? asList(update.sourcesAccounts) : [])
      };
    }

    /* ---------- Temps de lecture ---------- */

    function countWords(text) {
      return asText(text).split(/\s+/).filter(Boolean).length;
    }

    function toMinutes(words) {
      return Math.max(1, Math.round(words / WORDS_PER_MINUTE));
    }

    function measureReading(view, items) {
      var totals = { core: 0, detail: 0, fresh: 0 };

      function addCore(words, isNew) {
        totals.core += words;
        if (isNew) {
          totals.fresh += words;
        }
      }

      items.forEach(function (item) {
        addCore(countWords(item.text), item.isNew);
      });

      view.sections.forEach(function (section) {
        section.topics.forEach(function (topic) {
          addCore(countWords(topic.title) + countWords(topic.summary), topic.isNew);
          topic.detail.forEach(function (paragraph) {
            totals.detail += countWords(paragraph);
            if (topic.isNew) {
              totals.fresh += countWords(paragraph);
            }
          });
          topic.additions.forEach(function (addition) {
            addCore(countWords(addition.text), true);
          });
        });
      });

      return {
        core: toMinutes(totals.core),
        full: toMinutes(totals.core + totals.detail),
        fresh: totals.fresh > 0 ? toMinutes(totals.fresh) : 0,
        hasDetail: totals.detail > 0
      };
    }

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
  "icons": [
    "<svg class=\"sign\" width=\"17\" height=\"17\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M3 11L12 5L21 11ZM4 19H20M2 22H22M6 13V17M10 13V17M14 13V17M18 13V17M12 2V4H17V2Z\"/></svg>",
    "<svg class=\"sign\" width=\"17\" height=\"17\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M12 3V20M6 21H18M3 7L21 5M5 7L1 14H9L5 7M19 6L15 13H23L19 6M1 14Q5 20 9 14M15 13Q19 19 23 13\"/></svg>",
    "<svg class=\"sign\" width=\"17\" height=\"17\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M12 2L21 5V11Q20 18 12 22Q4 18 3 11V5ZM12 5V19M6 10H18\"/></svg>",
    "<svg class=\"sign\" width=\"17\" height=\"17\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M3 19H22M5 16V12H8V16ZM11 16V9H14V16ZM17 16V6H20V16ZM3 9L11 5L14 6L20 2M16 2H20V5\"/></svg>",
    "<svg class=\"sign\" width=\"17\" height=\"17\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M2 21H22M4 21V13L12 7L20 13V21M12 7V1M9 3H15M10 21V16A2 2 0 0 1 14 16V21M1 14L12 6L23 14M4 12V7L6 5L8 7V9\"/></svg>",
    "<svg class=\"sign\" width=\"17\" height=\"17\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M20.8 4.6a5.2 5.2 0 0 0-7.4 0L12 6l-1.4-1.4a5.2 5.2 0 0 0-7.4 7.4L12 21l8.8-9a5.2 5.2 0 0 0 0-7.4ZM12 9v6m-3-3h6\"/></svg>",
    "<svg class=\"sign\" width=\"17\" height=\"17\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M3 12h18M12 3c5 5 5 13 0 18-5-5-5-13 0-18Z\"/></svg>",
    "<svg class=\"sign\" width=\"17\" height=\"17\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M12 6v15M3 4c4-1 6-1 9 2 3-3 5-3 9-2v15c-4-1-6-1-9 2-3-3-5-3-9-2Z\"/></svg>",
    "<svg class=\"sign\" width=\"17\" height=\"17\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><rect x=\"6\" y=\"6\" width=\"12\" height=\"12\" rx=\"1\"/><path d=\"M9 2v4m6-4v4M9 18v4m6-4v4M2 9h4m-4 6h4m12-6h4m-4 6h4M9 9h6v6H9Z\"/></svg>",
    "<svg class=\"sign\" width=\"17\" height=\"17\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M21 3C9 1 2 8 5 15c3 7 15 5 16-12ZM3 22 16 9M9 16l-1-5m4 1 5 1\"/></svg>",
    "<svg class=\"sign\" width=\"17\" height=\"17\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M12 3a9 9 0 1 0 0 18h1a2 2 0 0 0 1-4c-1-1 0-3 2-3h2a3 3 0 0 0 3-3 9 9 0 0 0-9-8Z\"/><circle cx=\"8\" cy=\"8\" r=\"1\"/><circle cx=\"13\" cy=\"7\" r=\"1\"/><circle cx=\"17\" cy=\"10\" r=\"1\"/><circle cx=\"6\" cy=\"12\" r=\"1\"/></svg>",
    "<svg class=\"sign\" width=\"17\" height=\"17\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><circle cx=\"9\" cy=\"7\" r=\"3\"/><path d=\"M3 21v-3a6 6 0 0 1 12 0v3M17 4a3 3 0 0 1 0 6m1 4a5 5 0 0 1 3 5v2\"/></svg>",
    "<svg class=\"sign\" width=\"17\" height=\"17\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M8 3h8v5a4 4 0 0 1-8 0ZM8 5H4v2c0 3 2 4 5 4m7-6h4v2c0 3-2 4-5 4M12 12v6m-5 3h10m-8-3h6v3\"/></svg>",
    "<svg class=\"sign\" width=\"17\" height=\"17\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"m2 6 6-3 8 3 6-3v15l-6 3-8-3-6 3ZM8 3v15m8-12v15\"/></svg>",
    "<svg class=\"sign\" width=\"17\" height=\"17\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M4 4h17v17H4a2 2 0 0 1-2-2V8h2m2-4v15M9 8h4v4H9Zm7 0h2m-2 4h2m-9 4h9\"/></svg>",
    "<svg class=\"sign\" width=\"17\" height=\"17\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"m16 8-2 6-6 2 2-6Z\"/></svg>"
  ],
  "arrow": "<svg width=\"17\" height=\"17\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M6 9l6 6 6-6\"/></svg>",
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
 function remap(){sections=getLinks();active=null;update()}
 refreshNavigation=remap;
})();

    const {icons,clock,note,arrow}=printAssets;
    const tones=["#984d38","#3f6268","#53634b","#9b7435","#79617d","#975e70","#466c79","#6e6b8a","#4c7476","#64794e","#8a637c","#8d6470","#7a7445","#8b685f","#647178","#716b60"];
    const light=["#dda58e","#a7c5cb","#b4c2a7","#d8bd8b","#c9b4d1","#d8afc0","#a9c8d2","#c0bbd9","#afd1cd","#b9cc9f","#d2b0c9","#d7b7c3","#d1ca99","#d7b8a8","#bdcbd0","#d0c5b0"];
    const esc=s=>asText(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const tone=i=>'--tone:'+tones[i]+';--pale:'+light[i];
    const paragraphs=list=>list.map(p=>'<p>'+esc(p)+'</p>').join('');
    const outward='&nbsp;<span class="ext" aria-hidden="true">&#8594;</span>';
    function link(href,label){
      const url=safeUrl(href);
      const name=asText(label).replace(/\s*·\s*\d{1,2}:\d{2}(?::\d{2})?$/, '');
      return url?'<a class="source-ref" href="'+esc(url)+'" rel="noopener noreferrer" target="_blank">'+esc(name)+outward+'</a>':'<span class="source-ref">'+esc(name)+'</span>';
    }
    function rub(section) {
      const title=section.title.toLowerCase();
      const rules=[
        [5,/santé|médec|hôpit|soin|sanitaire/],
        [7,/éduc|enseign|école|universit/],
        [8,/scien|techno|numérique|recherche|intelligence artificielle/],
        [9,/environ|écolog|climat|agricult|énergie/],
        [12,/sport|compétit|olympi/],
        [1,/justic|droit|libert/],
        [0,/politi|élec|présid|institut|assemblée|parlement/],
        [2,/sécur|guerre|défense|terror/],
        [6,/monde|internat|europe|diplomat/],
        [3,/économ|budget|finance|emploi|industr/],
        [4,/noël|foi|tradition|religio|spirit/],
        [10,/culture|art|patrimoine|histoire|cinéma|musique|livre/],
        [11,/sociét|famille|démograph|immigr|solidarit/],
        [13,/territ|france|région|local|bretagne/],
        [14,/média|presse|journalis|information/]
      ];
      return rules.find(([,pattern])=>pattern.test(title))?.[0]??15;
    }

    function leadPhoto(view, topic) {
      const edition=view.update||view.base;
      const image=illustration?.image;
      const src=safeUrl(image?.src), source=safeUrl(image?.sourceUrl);
      if(!src||!source||illustration.topicId!==topic.id||illustration.date!==edition.date||illustration.edition!==view.editionNumber)return '';
      return '<figure class="news-photo"><div class="photo-print"><img src="'+esc(src)+'" alt="'+esc(image.alt||topic.title)+'" width="1200" height="632" decoding="async" fetchpriority="high"></div><figcaption>Source de l’image · <a href="'+esc(source)+'" target="_blank" rel="noopener noreferrer">'+esc(image.source)+outward+'</a></figcaption></figure>';
    }

    function selectEssentials(view, topics, leadId) {
      const candidates=new Map();
      for(const [period,items] of [['morning',view.essentialUpdate],['evening',view.essentialBase]]){
        for(const item of items){
          const found=topics.get(item.ref);
          if(!found||item.ref===leadId||candidates.has(item.ref))continue;
          const updated=found.t.additions.length>0;
          const political=/politi|président|élect|élec|institut|assemblée|sénat|gouvernement|parlement/i.test(found.s.title+' '+found.s.id);
          candidates.set(item.ref,{item,period,priority:updated?0:political?1:2});
        }
      }
      const selected=[...candidates.values()].sort((a,b)=>a.priority-b.priority).slice(0,10);
      return {
        morning:selected.filter(entry=>entry.period==='morning').map(entry=>entry.item),
        evening:selected.filter(entry=>entry.period==='evening').map(entry=>entry.item)
      };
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
    function article(t, picture=''){
      const id=topicDomId(t.id);
      const sources=t.sources.map(s=>link(s.url,s.label));
      const details=t.detail.length?'<div id="d-'+id+'" class="expanded" hidden>'+paragraphs(t.detail)+'</div><button type="button" class="read-toggle" aria-expanded="false" aria-controls="d-'+id+'"><span>Lire les détails</span>'+arrow+'</button>':'';
      const references=sources.length?'<details><summary>Sources ('+sources.length+') '+arrow+'</summary><div class="links">'+sources.join('')+'</div></details>':'';
      const additions=t.additions.map(a=>'<div class="focus"><b>'+(a.kind==='correction'?'Correction':'Complément')+' du matin</b>'+esc(a.text)+'</div>').join('');
      return '<article id="'+id+'">'+(t.isNew?'<div class="category">Nouveau ce matin</div>':'')+'<h3>'+esc(t.title)+'</h3>'+picture+'<p class="summary">'+esc(t.summary)+'</p>'+additions+'<div class="actions">'+details+references+'</div></article>';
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
      const open=new Set([...document.querySelectorAll('article details[open]')].map(n=>n.closest('article').id));
      const expanded=new Set([...app.querySelectorAll('.expanded:not([hidden])')].map(n=>n.id));
      const topics=new Map(), navItems=[], groups=[];
      view.sections.forEach((s,i)=>{
        s.mark=rub(s,i);
        s.topics.forEach(t=>topics.set(t.id,{s,t}));
      });
      const news=view.sections.flatMap(s=>s.topics).filter(t=>t.isNew);
      const lead=news.find(t=>t.id===view.essentialUpdate[0]?.ref)||news[0]||view.sections[0]?.topics[0];
      if(!lead)return showEmpty();
      const selectedEssentials=selectEssentials(view,topics,lead.id);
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
      document.title='Le Phare · '+day+' · '+view.editionNumber+' h';
      const times=measureReading(view,selectedEssentials.morning.concat(selectedEssentials.evening,view.changed));
      let reading=describeReading(times,morning).replace(/^⏱ /,'').replaceAll(' · ',' <i>·</i> ');
      const notice=[view.notice,view.isSample?'Édition de démonstration':''].filter(Boolean).join(' ');
      const last=asText((view.update||view.base).lastCollection);
      const gaps=view.alert.match(/\d\d h \d\d à \d\d h \d\d/g)||[];
      const label=gaps.length?' · '+gaps.length+' créneau'+(gaps.length>1?'x':''):'';
      const coverage=view.alert
        .replace(/Données du fil arrêtées à [^.]+\. Les publications /g,'').replace(/ ne sont pas couvertes\./g,'.')
        .replace(/Publications potentiellement manquantes /g,'')
        .replace(/Couverture déclarée incomplète\.\s*/g,'')
        .replace(/Couverture déclarée incomplète sur 24 h\. Aucun créneau manquant localisé dans cette fenêtre\./g,'Signal incomplet sur 24 h, sans trou localisé.')
        .replace(/du (\d\d\/\d\d) de (\d\d) h (\d\d) à (\d\d) h (\d\d)/g,'$1 $2:$3–$4:$5')
        .replace(/, /g,' · ');
      const lastLabel=last?'Relevé · '+last.slice(8,10)+'/'+last.slice(5,7)+' '+last.slice(-5):'';
      const alerts=[coverage.trim(),lastLabel].filter(Boolean).join('\n');
      const compactReading=times.core+' min'+(times.hasDetail&&times.full>times.core?' · '+times.full+' avec détails':'');
      document.querySelector('#edition-info').innerHTML='<div class="meta"><span class="reading-times">'+clock+'<span class="reading-full">'+reading+'</span><span class="reading-compact" aria-hidden="true">'+esc(compactReading)+'</span></span><span class="stats">'+esc(view.period)+' · '+view.postsAnalysed+' publications · '+topics.size+' sujets</span><button id="expand-all"><span>Tout déplier</span>'+arrow+'</button></div>'+
        (notice?'<p class="note">'+esc(notice)+'</p>':'')+
        (view.alert?'<details class="note coverage-note"><summary>'+note+'<b>Couverture partielle'+label+'</b>'+arrow+'</summary><p>'+esc(alerts)+'</p></details>':'');
      const essentials=(items,title)=>items.length?'<div class="row"><h2>'+title+'</h2><span class="sub" style="color:var(--red)">'+items.length+' point'+(items.length>1?'s clés':' clé')+'</span></div>'+items.map((item,i)=>{
        const found=topics.get(item.ref);
        const mark=found?.s.mark??0;
        return '<a class="list" style="'+tone(mark)+'" href="#'+(found?topicDomId(item.ref):'essentiel')+'"><strong>'+String(i+1).padStart(2,'0')+'</strong><em>'+icons[mark]+esc(found?.s.title||'Actualité')+'</em>'+esc(item.text)+'</a>';
      }).join(''):'';
      const essentialHtml=essentials(selectedEssentials.morning,'Ce matin')+essentials(selectedEssentials.evening,morning?'Hier soir':'L’essentiel');
      navItems.push(essentialHtml?'<a href="#essentiel">✦ &nbsp; L’essentiel</a>':'<a href="#'+topicDomId(lead.id)+'">✦ &nbsp; La une</a>');
      const anchor=item=>topics.has(item.ref)?'#'+topicDomId(item.ref):'#essentiel';
      const feature=relatedTopic(topics,lead);
      const photo=leadPhoto(view,lead);
      const leadHtml='<div class="grid"><div class="lead"><div class="row"><div class="category" style="'+tone(mainSection.mark)+'">'+icons[mainSection.mark]+esc(mainSection.title)+'</div><span class="sub">À la une</span></div>'+
        article(lead,photo)+(feature?'<a class="focus" href="'+anchor(feature)+'"><b>À voir aussi</b>'+esc(feature.text)+'</a>':'')+
        '</div>'+(essentialHtml?'<aside id="essentiel"><details class="essentials-panel"'+(!phoneLayout.matches||mobileEssentialsOpen?' open':'')+'><summary class="essentials-toggle"><b>L’essentiel</b><span>'+String(selectedEssentials.morning.length+selectedEssentials.evening.length)+' sujets</span>'+arrow+'</summary><div class="essentials-content" role="region" aria-label="Sommaire des essentiels" tabindex="0">'+essentialHtml+'</div></details></aside>':'')+'</div>';
      view.sections.forEach((s,i)=>{
        const rest=s.topics.filter(t=>t!==lead);
        const id='rub-'+slugify(s.id)+'-'+i;
        if(rest.length)navItems.push('<a href="#'+id+'">'+icons[s.mark]+esc(s.title)+'</a>');
        if(!rest.length)return;
        groups.push('<section id="'+id+'"><div class="row"><h2 style="'+tone(s.mark)+'">'+icons[s.mark]+esc(s.title)+'</h2><span class="sub">'+(s===mainSection?'À lire aussi':rest.length+' sujet'+(rest.length>1?'s':''))+'</span></div><div class="columns">'+rest.map(t=>article(t)).join('')+'</div></section>');
      });
      for(const [title,items] of [['Ce qui a changé',view.changed],['En bref',view.brief.filter(item=>!topics.has(item.ref))]]){
        if(items.length)groups.push('<section><h2>'+title+'</h2>'+items.map(i=>'<p class="short"><a href="'+anchor(i)+'">'+esc(i.text)+'</a></p>').join('')+'</section>');
      }
      const refs=new Map();
      for(const a of view.sourcesArticles.concat(view.sourcesAccounts)){
        const title=[a.media||a.name,a.title||a.handle].filter(Boolean).join(' · ');
        if(title)refs.set(a.url||title,'<p class="short">'+link(a.url,title)+'</p>');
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
        document.querySelector('nav a[href="#essentiel"]').onclick=()=>{if(phoneLayout.matches)essentialsPanel.open=true};
      }
      const leadImage=app.querySelector('.news-photo img');
      if(leadImage){
        const hidePhoto=()=>leadImage.closest('figure').remove();
        leadImage.onerror=hidePhoto;
        if(leadImage.complete&&!leadImage.naturalWidth)hidePhoto();
      }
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
      app.querySelectorAll('article details').forEach(d=>d.open=open.has(d.closest('article').id));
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
      var documentsKey = JSON.stringify([baseResult.data, updateData, illustration]);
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
      Promise.all([baseRequest, updateRequest, imageRequest])
        .then(function (results) {
          clearTimeout(timer);
          isLoading = false;
          lastLoadedAt = Date.now();
          staleNote.hidden = true;
          illustration = results[2].data;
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
