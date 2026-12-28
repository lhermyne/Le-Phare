// Le sommaire et le compteur du site et de la publication suivent le même calcul.
export const WORDS_PER_MINUTE = 220;

/** @param {object} view Éditions fusionnées avec les compléments par sujet. */
export function leadTopic(view) {
  const news = view.sections.flatMap(section => section.topics).filter(topic => topic.isNew);
  const first = view.essentialUpdate[0]?.ref;
  return news.find(topic => topic.id === first) || news[0] || view.sections[0]?.topics[0];
}

/**
 * @param {object} view Modèle d’affichage.
 * @param {Map} topics Sujets et rubriques indexés par identifiant.
 * @param {string} leadId Identifiant de la une à exclure.
 */
export function selectEssentials(view, topics, leadId) {
  const candidates = new Map();
  const periods = [['morning', view.essentialUpdate], ['evening', view.essentialBase]];

  for (const [period, items] of periods) {
    for (const item of items) {
      const found = topics.get(item.ref);
      if (!found || item.ref === leadId || candidates.has(item.ref)) {
        continue;
      }

      const updated = found.t.additions.length > 0;
      const political = /politi|président|élect|élec|institut|assemblée|sénat|gouvernement|parlement/i
        .test(found.s.title + ' ' + found.s.id);
      const priority = updated ? 0 : political ? 1 : 2;
      candidates.set(item.ref, {item, period, priority});
    }
  }

  const selected = [...candidates.values()].sort((a, b) => a.priority - b.priority).slice(0, 10);
  return {
    morning: selected.filter(entry => entry.period === 'morning').map(entry => entry.item),
    evening: selected.filter(entry => entry.period === 'evening').map(entry => entry.item)
  };
}

function countWords(text) {
  return String(text ?? '').trim().split(/\s+/).filter(Boolean).length;
}

function toMinutes(words) {
  return Math.max(1, Math.round(words / WORDS_PER_MINUTE));
}

/**
 * @param {object} view Rubriques et développements de la page.
 * @param {object[]} items Renvois effectivement visibles.
 */
export function measureReading(view, items) {
  const totals = { core: 0, detail: 0, fresh: 0 };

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
    visibleWords: totals.core,
    totalWords: totals.core + totals.detail,
    core: toMinutes(totals.core),
    full: toMinutes(totals.core + totals.detail),
    fresh: totals.fresh > 0 ? toMinutes(totals.fresh) : 0,
    hasDetail: totals.detail > 0
  };
}

/**
 * Construit uniquement les éléments lus, sans image ni sources.
 * @param {object} base Édition du soir.
 * @param {object} [update] Complément du matin.
 */
export function measurePage(base, update) {
  const matches = update?.baseDate === base.date && update?.edition === 8;
  const morning = matches ? update : null;
  const topics = new Map();
  const sections = [];

  for (const edition of [base, morning]) {
    for (const section of edition?.sections ?? []) {
      const group = {...section, topics: []};
      sections.push(group);

      for (const topic of section.topics) {
        const card = {...topic, isNew: edition === morning, additions: []};
        group.topics.push(card);
        topics.set(topic.id, {s: group, t: card});
      }
    }
  }

  for (const addition of morning?.updates ?? []) {
    topics.get(addition.ref)?.t.additions.push(addition);
  }

  const view = {
    sections,
    essentialBase: base.essential ?? [],
    essentialUpdate: morning?.essential ?? []
  };
  const selected = selectEssentials(view, topics, leadTopic(view)?.id);
  const briefs = [...(base.brief ?? []), ...(morning?.brief ?? [])];
  const visible = [
    ...selected.morning,
    ...selected.evening,
    ...(base.changed ?? []),
    ...(morning?.changed ?? []),
    ...briefs.filter(item => !topics.has(item.ref))
  ];

  return measureReading(view, visible);
}
