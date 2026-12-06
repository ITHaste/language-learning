const STORAGE_KEY = 'gradual_reader_state_v1';
const VALID_THEMES = new Set(['light', 'sepia', 'dark']);
const DEFAULT_LANG = 'zh';

function getSystemTheme() {
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'light';
}

function getStoriesByLang() {
  if (typeof STORIES_BY_LANG === 'object' && STORIES_BY_LANG !== null) {
    return STORIES_BY_LANG;
  }
  if (typeof STORIES_DATA !== 'undefined' && Array.isArray(STORIES_DATA)) {
    return { [DEFAULT_LANG]: STORIES_DATA };
  }
  return { [DEFAULT_LANG]: [] };
}

function getAvailableLangs() {
  const byLang = getStoriesByLang();
  return Object.keys(byLang).filter((lang) => Array.isArray(byLang[lang]) && byLang[lang].length > 0);
}

function resolveLang(lang) {
  const byLang = getStoriesByLang();
  if (lang && Array.isArray(byLang[lang]) && byLang[lang].length > 0) {
    return lang;
  }
  if (Array.isArray(byLang[DEFAULT_LANG]) && byLang[DEFAULT_LANG].length > 0) {
    return DEFAULT_LANG;
  }
  const available = getAvailableLangs();
  return available[0] || DEFAULT_LANG;
}

function getRawStoriesForLang(lang) {
  const byLang = getStoriesByLang();
  const resolved = resolveLang(lang);
  return Array.isArray(byLang[resolved]) ? byLang[resolved] : [];
}

const state = {
  lang: DEFAULT_LANG,
  storiesByLang: {},
  activeStoryIdByLang: {},
  knownWords: [],
  unlockedLemmasByStoryByLang: {},
  historyByStoryByLang: {},
  lastTransformedWordByLang: {},
  justTransformedIdsByLang: {},
  selectedTokenIdByLang: {},
  highlightsEnabled: true,
  wordSpacingEnabled: true,
  theme: getSystemTheme(),
  fontStyle: 'serif'
};

function getCurrentStoriesList() {
  return getRawStoriesForLang(state.lang);
}

function getCurrentStoriesMap() {
  if (!state.storiesByLang[state.lang]) {
    state.storiesByLang[state.lang] = cloneStoriesForLang(state.lang);
  }
  return state.storiesByLang[state.lang];
}

function getActiveStoryId(lang = state.lang) {
  const resolvedLang = resolveLang(lang);
  const list = getRawStoriesForLang(resolvedLang);
  const currentId = state.activeStoryIdByLang[resolvedLang];
  if (currentId && list.some((s) => s.id === currentId)) {
    return currentId;
  }
  return list[0] ? list[0].id : null;
}

function setActiveStoryId(storyId, lang = state.lang) {
  const resolvedLang = resolveLang(lang);
  const list = getRawStoriesForLang(resolvedLang);
  if (storyId && list.some((s) => s.id === storyId)) {
    state.activeStoryIdByLang[resolvedLang] = storyId;
  } else if (list[0]) {
    state.activeStoryIdByLang[resolvedLang] = list[0].id;
  }
}

function cloneStoriesForLang(lang) {
  const list = getRawStoriesForLang(lang);
  const map = {};
  list.forEach((story) => {
    map[story.id] = {
      ...story,
      tokens: story.tokens.map((t) => ({
        ...t,
        status: t.status || 'base'
      }))
    };
  });
  return map;
}

function initAllLanguages() {
  const langs = getAvailableLangs();
  const targetLangs = langs.length ? langs : [DEFAULT_LANG];
  targetLangs.forEach((lang) => {
    state.storiesByLang[lang] = cloneStoriesForLang(lang);
    const firstStory = getRawStoriesForLang(lang)[0];
    state.activeStoryIdByLang[lang] = firstStory ? firstStory.id : null;
    if (!state.unlockedLemmasByStoryByLang[lang]) {
      state.unlockedLemmasByStoryByLang[lang] = {};
    }
    if (!state.historyByStoryByLang[lang]) {
      state.historyByStoryByLang[lang] = {};
    }
    if (!state.lastTransformedWordByLang[lang]) {
      state.lastTransformedWordByLang[lang] = '—';
    }
    if (!state.justTransformedIdsByLang[lang]) {
      state.justTransformedIdsByLang[lang] = [];
    }
    if (!state.selectedTokenIdByLang[lang]) {
      state.selectedTokenIdByLang[lang] = null;
    }
  });
}

function loadState() {
  initAllLanguages();
  state.lang = resolveLang(DEFAULT_LANG);
  state.theme = getSystemTheme();

  const savedRaw = localStorage.getItem(STORAGE_KEY);
  if (!savedRaw) {
    applyTokenStatesForStory(getActiveStoryId(state.lang), state.lang);
    return;
  }

  try {
    const saved = JSON.parse(savedRaw);

    if (saved.lang) {
      state.lang = resolveLang(saved.lang);
    }

    if (Array.isArray(saved.knownWords)) {
      state.knownWords = saved.knownWords.map((w) => w.toLowerCase().trim()).filter(Boolean);
    }

    if (saved.activeStoryIdByLang && typeof saved.activeStoryIdByLang === 'object') {
      Object.entries(saved.activeStoryIdByLang).forEach(([lang, storyId]) => {
        if (getRawStoriesForLang(lang).some((s) => s.id === storyId)) {
          state.activeStoryIdByLang[resolveLang(lang)] = storyId;
        }
      });
    } else if (saved.activeStoryId) {
      if (getRawStoriesForLang(state.lang).some((s) => s.id === saved.activeStoryId)) {
        state.activeStoryIdByLang[state.lang] = saved.activeStoryId;
      }
    }

    if (saved.unlockedLemmasByStoryByLang && typeof saved.unlockedLemmasByStoryByLang === 'object') {
      Object.entries(saved.unlockedLemmasByStoryByLang).forEach(([lang, map]) => {
        state.unlockedLemmasByStoryByLang[resolveLang(lang)] = map || {};
      });
    } else if (saved.unlockedLemmasByStory && typeof saved.unlockedLemmasByStory === 'object') {
      state.unlockedLemmasByStoryByLang[state.lang] = saved.unlockedLemmasByStory;
    }

    if (saved.historyByStoryByLang && typeof saved.historyByStoryByLang === 'object') {
      Object.entries(saved.historyByStoryByLang).forEach(([lang, map]) => {
        state.historyByStoryByLang[resolveLang(lang)] = map || {};
      });
    } else if (saved.historyByStory && typeof saved.historyByStory === 'object') {
      state.historyByStoryByLang[state.lang] = saved.historyByStory;
    }

    if (saved.lastTransformedWordByLang && typeof saved.lastTransformedWordByLang === 'object') {
      Object.entries(saved.lastTransformedWordByLang).forEach(([lang, word]) => {
        state.lastTransformedWordByLang[resolveLang(lang)] = word || '—';
      });
    } else if (typeof saved.lastTransformedWord === 'string') {
      state.lastTransformedWordByLang[state.lang] = saved.lastTransformedWord;
    }

    if (typeof saved.highlightsEnabled === 'boolean') {
      state.highlightsEnabled = saved.highlightsEnabled;
    }
    if (typeof saved.wordSpacingEnabled === 'boolean') {
      state.wordSpacingEnabled = saved.wordSpacingEnabled;
    }
    if (saved.theme && VALID_THEMES.has(saved.theme)) {
      state.theme = saved.theme;
    }
    if (saved.fontStyle) state.fontStyle = saved.fontStyle;

    setActiveStoryId(getActiveStoryId(state.lang), state.lang);
    applyTokenStatesForStory(getActiveStoryId(state.lang), state.lang);
  } catch {
    localStorage.removeItem(STORAGE_KEY);
    initAllLanguages();
    state.lang = resolveLang(DEFAULT_LANG);
    applyTokenStatesForStory(getActiveStoryId(state.lang), state.lang);
  }
}

function saveState() {
  const payload = {
    lang: state.lang,
    activeStoryId: getActiveStoryId(state.lang),
    activeStoryIdByLang: state.activeStoryIdByLang,
    knownWords: state.knownWords,
    unlockedLemmasByStory: state.unlockedLemmasByStoryByLang[state.lang] || {},
    unlockedLemmasByStoryByLang: state.unlockedLemmasByStoryByLang,
    historyByStory: state.historyByStoryByLang[state.lang] || {},
    historyByStoryByLang: state.historyByStoryByLang,
    lastTransformedWord: state.lastTransformedWordByLang[state.lang] || '—',
    lastTransformedWordByLang: state.lastTransformedWordByLang,
    highlightsEnabled: state.highlightsEnabled,
    wordSpacingEnabled: state.wordSpacingEnabled,
    theme: state.theme,
    fontStyle: state.fontStyle
  };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
}

function switchLanguage(nextLang) {
  const resolved = resolveLang(nextLang);
  if (resolved === state.lang && state.storiesByLang[resolved]) return;
  state.lang = resolved;
  if (!state.storiesByLang[resolved]) {
    state.storiesByLang[resolved] = cloneStoriesForLang(resolved);
  }
  setActiveStoryId(getActiveStoryId(resolved), resolved);
  applyTokenStatesForStory(getActiveStoryId(resolved), resolved);
  closePopover();
  saveState();
  renderAll();
}

function getActiveStory(lang = state.lang) {
  const resolvedLang = resolveLang(lang);
  const storiesMap = state.storiesByLang[resolvedLang] || (state.storiesByLang[resolvedLang] = cloneStoriesForLang(resolvedLang));
  const activeId = getActiveStoryId(resolvedLang);
  return activeId ? storiesMap[activeId] : null;
}

function getUnlockedLemmas(storyId, lang = state.lang) {
  const resolvedLang = resolveLang(lang);
  if (!state.unlockedLemmasByStoryByLang[resolvedLang]) {
    state.unlockedLemmasByStoryByLang[resolvedLang] = {};
  }
  if (!state.unlockedLemmasByStoryByLang[resolvedLang][storyId]) {
    state.unlockedLemmasByStoryByLang[resolvedLang][storyId] = [];
  }
  return state.unlockedLemmasByStoryByLang[resolvedLang][storyId];
}

function setUnlockedLemmas(storyId, nextList, lang = state.lang) {
  const resolvedLang = resolveLang(lang);
  if (!state.unlockedLemmasByStoryByLang[resolvedLang]) {
    state.unlockedLemmasByStoryByLang[resolvedLang] = {};
  }
  state.unlockedLemmasByStoryByLang[resolvedLang][storyId] = nextList;
}

function getHistory(storyId, lang = state.lang) {
  const resolvedLang = resolveLang(lang);
  if (!state.historyByStoryByLang[resolvedLang]) {
    state.historyByStoryByLang[resolvedLang] = {};
  }
  if (!state.historyByStoryByLang[resolvedLang][storyId]) {
    state.historyByStoryByLang[resolvedLang][storyId] = [];
  }
  return state.historyByStoryByLang[resolvedLang][storyId];
}

function getJustTransformedIds(lang = state.lang) {
  const resolvedLang = resolveLang(lang);
  if (!state.justTransformedIdsByLang[resolvedLang]) {
    state.justTransformedIdsByLang[resolvedLang] = [];
  }
  return state.justTransformedIdsByLang[resolvedLang];
}

function setJustTransformedIds(ids, lang = state.lang) {
  const resolvedLang = resolveLang(lang);
  state.justTransformedIdsByLang[resolvedLang] = ids;
}

function getLastTransformedWord(lang = state.lang) {
  const resolvedLang = resolveLang(lang);
  return state.lastTransformedWordByLang[resolvedLang] || '—';
}

function setLastTransformedWord(word, lang = state.lang) {
  const resolvedLang = resolveLang(lang);
  state.lastTransformedWordByLang[resolvedLang] = word || '—';
}

function getSelectedTokenId(lang = state.lang) {
  return state.selectedTokenIdByLang[resolveLang(lang)] ?? null;
}

function setSelectedTokenId(tokenId, lang = state.lang) {
  state.selectedTokenIdByLang[resolveLang(lang)] = tokenId;
}

function applyTokenStatesForStory(storyId, lang = state.lang) {
  const resolvedLang = resolveLang(lang);
  const storiesMap = state.storiesByLang[resolvedLang];
  const story = storiesMap && storiesMap[storyId];
  if (!story) return;

  const unlocked = new Set(getUnlockedLemmas(storyId, resolvedLang));
  const knownSet = new Set(state.knownWords);

  story.tokens.forEach((token) => {
    if (token.isPunctuation || !token.lemma) return;
    const lemma = token.lemma.toLowerCase();
    if (knownSet.has(lemma)) {
      token.status = 'known';
    } else if (unlocked.has(lemma)) {
      token.status = 'active';
    } else {
      token.status = 'base';
    }
  });
}

function getCandidateLemmas(story, lang = state.lang) {
  const unlocked = new Set(getUnlockedLemmas(story.id, lang));
  const knownSet = new Set(state.knownWords);
  const byLemma = new Map();

  story.tokens.forEach((t) => {
    if (t.isPunctuation || !t.lemma || typeof t.rank !== 'number') return;
    const lemma = t.lemma.toLowerCase();
    if (unlocked.has(lemma) || knownSet.has(lemma)) return;
    if (!byLemma.has(lemma) || t.rank < byLemma.get(lemma).rank) {
      byLemma.set(lemma, { lemma, rank: t.rank, sample: t.targetText });
    }
  });

  return Array.from(byLemma.values()).sort((a, b) => a.rank - b.rank);
}

function stepNextWord() {
  const story = getActiveStory();
  if (!story) return;
  const candidates = getCandidateLemmas(story);
  if (!candidates.length) return;

  const unlocked = getUnlockedLemmas(story.id);
  const history = getHistory(story.id);
  history.push([...unlocked]);

  const next = candidates[0];
  unlocked.push(next.lemma);
  applyTokenStatesForStory(story.id);

  setJustTransformedIds(
    story.tokens
      .filter((t) => !t.isPunctuation && !t.skipWhenTarget && t.lemma && t.lemma.toLowerCase() === next.lemma)
      .map((t) => t.id)
  );
  setLastTransformedWord(next.sample);

  saveState();
  renderAll();
}

function stepBackWord() {
  const story = getActiveStory();
  if (!story) return;
  const history = getHistory(story.id);
  if (!history.length) return;

  setUnlockedLemmas(story.id, history.pop());
  setJustTransformedIds([]);
  applyTokenStatesForStory(story.id);
  saveState();
  renderAll();
}

function setTransformationPercentage(percent) {
  const story = getActiveStory();
  if (!story) return;
  const unlocked = getUnlockedLemmas(story.id);
  const history = getHistory(story.id);
  history.push([...unlocked]);

  const allRankedLemmas = Array.from(
    new Map(
      story.tokens
        .filter((t) => !t.isPunctuation && t.lemma && typeof t.rank === 'number')
        .sort((a, b) => a.rank - b.rank)
        .map((t) => [t.lemma.toLowerCase(), t.lemma.toLowerCase()])
    ).keys()
  );

  const targetCount = Math.round((percent / 100) * allRankedLemmas.length);
  const knownSet = new Set(state.knownWords);
  const nextUnlocked = [];

  for (const lemma of allRankedLemmas) {
    if (nextUnlocked.length >= targetCount) break;
    if (!knownSet.has(lemma)) nextUnlocked.push(lemma);
  }

  setUnlockedLemmas(story.id, nextUnlocked);
  setJustTransformedIds([]);
  applyTokenStatesForStory(story.id);
  saveState();
  renderAll();
}

function resetActiveStory() {
  const story = getActiveStory();
  if (!story) return;
  setUnlockedLemmas(story.id, []);
  state.historyByStoryByLang[state.lang][story.id] = [];
  setJustTransformedIds([]);
  setLastTransformedWord('—');
  applyTokenStatesForStory(story.id);
  saveState();
  renderAll();
}

function markLemmaKnown(lemma) {
  const normalized = lemma.toLowerCase().trim();
  if (!normalized) return;
  if (!state.knownWords.includes(normalized)) {
    state.knownWords.push(normalized);
  }
  const activeId = getActiveStoryId();
  if (activeId) applyTokenStatesForStory(activeId);
  saveState();
  renderAll();
}

function removeKnownWord(lemma) {
  const normalized = lemma.toLowerCase().trim();
  state.knownWords = state.knownWords.filter((w) => w !== normalized);
  const activeId = getActiveStoryId();
  if (activeId) applyTokenStatesForStory(activeId);
  saveState();
  renderAll();
}

function getStoryMetrics(story, lang = state.lang) {
  const replaceable = story.tokens.filter((t) => !t.isPunctuation && t.targetText && !t.skipWhenTarget);
  const shownInTarget = replaceable.filter((t) => t.status === 'active' || t.status === 'known');
  const percent = replaceable.length
    ? Math.round((shownInTarget.length / replaceable.length) * 100)
    : 0;

  return {
    percent,
    unlockedCount: getUnlockedLemmas(story.id, lang).length
  };
}

function isTargetToken(token) {
  return Boolean(token) && !token.isPunctuation && (token.status === 'active' || token.status === 'known');
}

function isTokenHiddenInTarget(token) {
  return isTargetToken(token) && Boolean(token.skipWhenTarget);
}

function isCjkText(text) {
  return /[\u4e00-\u9fff]/.test(text || '');
}

function resolvePunctuationText(punctToken, useTargetPunct) {
  if (!punctToken) return '';
  if (state.lang === 'zh' && useTargetPunct && punctToken.targetText) {
    return punctToken.targetText;
  }
  return punctToken.baseText;
}

function getGrammarOrderedTokens(tokens) {
  const result = [...tokens];

  let i = 0;
  while (i < result.length) {
    const token = result[i];
    if (token.grammarGroup && typeof token.targetOrder === 'number') {
      const groupId = token.grammarGroup;
      let end = i;
      while (end < result.length && result[end].grammarGroup === groupId) {
        end++;
      }
      const slice = result.slice(i, end);
      if (slice.some(isTargetToken)) {
        slice.sort((a, b) => a.targetOrder - b.targetOrder);
        result.splice(i, slice.length, ...slice);
      }
      i = end;
    } else {
      i++;
    }
  }

  return result;
}

function renderLanguageSelector() {
  const selectEl = document.getElementById('languageSelect');
  const containerEl = document.getElementById('languagePills');
  const langs = getAvailableLangs();

  const labels = {
    zh: 'Mandarin (中文)',
    id: 'Indonesian',
    fr: 'Français',
    ja: '日本語',
    es: 'Español',
    de: 'Deutsch'
  };

  if (selectEl) {
    selectEl.innerHTML = '';
    langs.forEach((lang) => {
      const opt = document.createElement('option');
      opt.value = lang;
      opt.textContent = labels[lang] || lang.toUpperCase();
      opt.selected = lang === state.lang;
      selectEl.appendChild(opt);
    });
  }

  if (containerEl) {
    containerEl.innerHTML = '';
    langs.forEach((lang) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `lang-pill ${lang === state.lang ? 'active' : ''}`;
      btn.dataset.langVal = lang;
      btn.textContent = labels[lang] || lang.toUpperCase();
      btn.addEventListener('click', () => switchLanguage(lang));
      containerEl.appendChild(btn);
    });
  }
}

function renderStoriesBar() {
  const container = document.getElementById('storiesPills');
  if (!container) return;
  container.innerHTML = '';

  const storyList = getCurrentStoriesList();
  const storiesMap = getCurrentStoriesMap();
  const activeStoryId = getActiveStoryId();

  storyList.forEach((storyMeta) => {
    const story = storiesMap[storyMeta.id];
    if (!story) return;
    const metrics = getStoryMetrics(story);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `story-pill ${story.id === activeStoryId ? 'active' : ''}`;
    btn.innerHTML = `
      <span class="story-pill-icon">${story.icon || '📖'}</span>
      <span class="story-pill-info">
        <span class="story-pill-title">${story.title}</span>
        <span class="story-pill-meta">${story.genre} · ${metrics.percent}%</span>
      </span>
    `;
    btn.addEventListener('click', () => {
      setActiveStoryId(story.id);
      setJustTransformedIds([]);
      applyTokenStatesForStory(story.id);
      closePopover();
      saveState();
      renderAll();
    });
    container.appendChild(btn);
  });
}

function renderReader() {
  const story = getActiveStory();
  if (!story) return;
  const metrics = getStoryMetrics(story);

  document.documentElement.setAttribute('data-target-lang', state.lang);
  document.getElementById('readerGenreBadge').textContent = `${story.genre} · ${story.readTime}`;
  document.getElementById('readerTitle').textContent = story.title;
  document.getElementById('readerDescription').textContent = story.description;
  document.getElementById('storyProgressLabel').textContent = `${metrics.percent}% transformed`;
  document.getElementById('statIntroducedCount').textContent = String(metrics.unlockedCount);
  document.getElementById('statTargetTokens').textContent = `${metrics.percent}%`;
  document.getElementById('statLastWord').textContent = getLastTransformedWord();
  document.getElementById('knownCountBadge').textContent = String(state.knownWords.length);

  const slider = document.getElementById('immersionSlider');
  slider.value = String(metrics.percent);

  const body = document.getElementById('readerBody');
  body.classList.toggle('highlights-off', !state.highlightsEnabled);
  body.innerHTML = '';

  const paragraphs = new Map();
  story.tokens.forEach((token) => {
    const pIdx = token.paragraph ?? 0;
    if (!paragraphs.has(pIdx)) paragraphs.set(pIdx, []);
    paragraphs.get(pIdx).push(token);
  });

  const justSet = new Set(getJustTransformedIds());

  paragraphs.forEach((rawTokens) => {
    const orderedTokens = getGrammarOrderedTokens(rawTokens);
    const visibleTokens = orderedTokens.filter((t) => !isTokenHiddenInTarget(t));
    const pEl = document.createElement('p');
    pEl.className = 'reader-paragraph';

    const skipIndices = new Set();

    visibleTokens.forEach((token, idx) => {
      if (skipIndices.has(idx)) return;

      if (token.isPunctuation) {
        const prevToken = visibleTokens[idx - 1];
        const punctText = resolvePunctuationText(token, isTargetToken(prevToken));
        const punct = document.createElement('span');
        punct.className = 'punctuation-token';
        punct.textContent = punctText;
        pEl.appendChild(punct);

        const nextToken = visibleTokens[idx + 1];
        if (nextToken && !nextToken.isPunctuation) {
          const nextIsTarget = isTargetToken(nextToken);
          const nextText = nextIsTarget ? nextToken.targetText : nextToken.baseText;
          const nextIsCjk = nextIsTarget && isCjkText(nextText);
          const punctIsCjk = isCjkText(punctText);

          const shouldInsertSpace = state.wordSpacingEnabled
            ? !(punctIsCjk && nextIsCjk)
            : !(punctIsCjk || nextIsCjk);

          if (shouldInsertSpace) {
            pEl.appendChild(document.createTextNode(' '));
          }
        }
        return;
      }

      const isTargetShown = isTargetToken(token);
      const span = document.createElement('span');
      span.className = 'word-token';
      span.dataset.tokenId = String(token.id);

      let displayText = isTargetShown ? token.targetText : token.baseText;

      const prevToken = visibleTokens[idx - 1];
      const isSentenceStart =
        idx === 0 || (prevToken && prevToken.isPunctuation && ['.', '!', '?', ':'].includes(prevToken.baseText));
      if (isSentenceStart && displayText && !isCjkText(displayText)) {
        displayText = displayText.charAt(0).toUpperCase() + displayText.slice(1);
      }

      let afterIdx = idx + 1;
      const nextToken = visibleTokens[afterIdx];
      if (nextToken && nextToken.isPunctuation) {
        const nextPunctText = resolvePunctuationText(nextToken, isTargetShown);
        if (!isCjkText(nextPunctText)) {
          displayText += nextPunctText;
          skipIndices.add(afterIdx);
          afterIdx += 1;
        }
      }

      if (token.status === 'known') {
        span.classList.add('token-target', 'status-mastered');
        span.textContent = displayText;
      } else if (isTargetShown) {
        span.classList.add('token-target');
        span.textContent = displayText;
      } else {
        span.classList.add('token-base');
        span.textContent = displayText;
      }

      if (justSet.has(token.id)) {
        span.classList.add('token-just-transformed');
      }

      span.addEventListener('click', (e) => {
        e.stopPropagation();
        openPopoverForToken(token, span);
      });

      pEl.appendChild(span);

      const followingToken = visibleTokens[afterIdx];
      if (followingToken && !followingToken.isPunctuation) {
        const currIsCjk = isTargetShown && isCjkText(displayText);
        const nextIsTarget = isTargetToken(followingToken);
        const nextText = nextIsTarget ? followingToken.targetText : followingToken.baseText;
        const nextIsCjk = nextIsTarget && isCjkText(nextText);

        const shouldInsertSpace = state.wordSpacingEnabled
          ? !(currIsCjk && nextIsCjk)
          : !(currIsCjk || nextIsCjk);

        if (shouldInsertSpace) {
          pEl.appendChild(document.createTextNode(' '));
        }
      }
    });

    body.appendChild(pEl);
  });
}

function renderKnownWordsList() {
  const listEl = document.getElementById('knownWordsList');
  const filter = document.getElementById('searchKnownWordInput').value.toLowerCase().trim();
  const filtered = state.knownWords.filter((w) => w.includes(filter));

  listEl.innerHTML = '';
  if (!filtered.length) {
    listEl.innerHTML = '<li class="known-word-item"><span>No words yet</span></li>';
    return;
  }

  filtered.forEach((word) => {
    const li = document.createElement('li');
    li.className = 'known-word-item';
    li.innerHTML = `<span>${word}</span><button class="remove-known-btn" type="button">Remove</button>`;
    li.querySelector('button').addEventListener('click', () => removeKnownWord(word));
    listEl.appendChild(li);
  });
}

function openPopoverForToken(token, anchorEl) {
  setSelectedTokenId(token.id);
  const popover = document.getElementById('wordPopover');
  document.getElementById('popoverTargetWord').textContent = token.targetText || token.baseText;
  document.getElementById('popoverRank').textContent = token.rank ? `#${token.rank}` : '';
  document.getElementById('popoverBaseText').textContent = `Base: "${token.baseText}"`;

  const pinyinEl = document.getElementById('popoverPinyin');
  const reading = token.pinyin || token.reading || token.ipa || '';
  if (pinyinEl) {
    if (reading) {
      pinyinEl.textContent = reading;
      pinyinEl.classList.remove('hidden');
    } else {
      pinyinEl.textContent = '';
      pinyinEl.classList.add('hidden');
    }
  }

  const grammarEl = document.getElementById('popoverGrammarNote');
  if (grammarEl) {
    if (token.grammarNote) {
      grammarEl.textContent = token.grammarNote;
      grammarEl.classList.remove('hidden');
    } else {
      grammarEl.textContent = '';
      grammarEl.classList.add('hidden');
    }
  }

  const rect = anchorEl.getBoundingClientRect();
  const top = Math.min(window.innerHeight - 160, rect.bottom + 8);
  const left = Math.min(window.innerWidth - 236, Math.max(12, rect.left));

  popover.style.top = `${top}px`;
  popover.style.left = `${left}px`;
  popover.classList.remove('hidden');
}

function closePopover() {
  setSelectedTokenId(null);
  document.getElementById('wordPopover').classList.add('hidden');
}

function toggleWordSpacing() {
  state.wordSpacingEnabled = !state.wordSpacingEnabled;
  saveState();
  applyAppearance();
  renderReader();
}

function applyAppearance() {
  document.documentElement.setAttribute('data-theme', state.theme);
  document.documentElement.setAttribute('data-font-style', state.fontStyle);
  document.documentElement.setAttribute('data-word-spacing', state.wordSpacingEnabled ? 'on' : 'off');

  document.querySelectorAll('.theme-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.themeVal === state.theme);
  });

  document.getElementById('toggleHighlightsBtn').textContent =
    `Highlights: ${state.highlightsEnabled ? 'On' : 'Off'}`;

  const spacingBtn = document.getElementById('toggleSpacingBtn');
  if (spacingBtn) {
    spacingBtn.textContent = `Word Spaces: ${state.wordSpacingEnabled ? 'On' : 'Off'}`;
  }
}

function renderAll() {
  applyAppearance();
  renderLanguageSelector();
  renderStoriesBar();
  renderReader();
  renderKnownWordsList();
}

function bindEvents() {
  const selectEl = document.getElementById('languageSelect');
  if (selectEl) {
    selectEl.addEventListener('change', (e) => {
      switchLanguage(e.target.value);
    });
  }

  document.getElementById('nextWordBtn').addEventListener('click', stepNextWord);
  document.getElementById('stepBackBtn').addEventListener('click', stepBackWord);
  document.getElementById('resetStoryBtn').addEventListener('click', resetActiveStory);

  document.getElementById('immersionSlider').addEventListener('input', (e) => {
    setTransformationPercentage(Number(e.target.value));
  });

  document.querySelectorAll('.preset-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      setTransformationPercentage(Number(chip.dataset.preset));
    });
  });

  document.querySelectorAll('.theme-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.theme = btn.dataset.themeVal;
      saveState();
      applyAppearance();
    });
  });

  document.getElementById('toggleFontBtn').addEventListener('click', () => {
    state.fontStyle = state.fontStyle === 'serif' ? 'sans' : 'serif';
    saveState();
    applyAppearance();
  });

  document.getElementById('toggleHighlightsBtn').addEventListener('click', () => {
    state.highlightsEnabled = !state.highlightsEnabled;
    saveState();
    renderReader();
  });

  const spacingBtn = document.getElementById('toggleSpacingBtn');
  if (spacingBtn) {
    spacingBtn.addEventListener('click', toggleWordSpacing);
  }

  const drawer = document.getElementById('knownDrawer');
  document.getElementById('knownWordsBtn').addEventListener('click', () => {
    drawer.classList.remove('hidden');
    renderKnownWordsList();
  });
  document.getElementById('closeDrawerBtn').addEventListener('click', () => {
    drawer.classList.add('hidden');
  });

  document.getElementById('addKnownWordBtn').addEventListener('click', () => {
    const input = document.getElementById('newKnownWordInput');
    markLemmaKnown(input.value);
    input.value = '';
  });

  document.getElementById('searchKnownWordInput').addEventListener('input', renderKnownWordsList);

  document.getElementById('popoverMarkKnownBtn').addEventListener('click', () => {
    const story = getActiveStory();
    const selectedId = getSelectedTokenId();
    const token = story && story.tokens.find((t) => t.id === selectedId);
    if (token && token.lemma) {
      markLemmaKnown(token.lemma);
    }
    closePopover();
  });

  document.getElementById('popoverRevertBtn').addEventListener('click', () => {
    const story = getActiveStory();
    const selectedId = getSelectedTokenId();
    const token = story && story.tokens.find((t) => t.id === selectedId);
    if (token && token.lemma) {
      const lemma = token.lemma.toLowerCase();
      removeKnownWord(lemma);
      setUnlockedLemmas(
        story.id,
        getUnlockedLemmas(story.id).filter((l) => l !== lemma)
      );
      applyTokenStatesForStory(story.id);
      saveState();
      renderAll();
    }
    closePopover();
  });

  document.addEventListener('click', (e) => {
    const popover = document.getElementById('wordPopover');
    if (!popover.contains(e.target) && !e.target.classList.contains('word-token')) {
      closePopover();
    }
  });

  if (typeof window !== 'undefined' && window.matchMedia) {
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    mediaQuery.addEventListener('change', (e) => {
      const savedRaw = localStorage.getItem(STORAGE_KEY);
      let hasSavedTheme = false;
      if (savedRaw) {
        try {
          const parsed = JSON.parse(savedRaw);
          hasSavedTheme = Boolean(parsed && parsed.theme && VALID_THEMES.has(parsed.theme));
        } catch {
          hasSavedTheme = false;
        }
      }
      if (!hasSavedTheme) {
        state.theme = e.matches ? 'dark' : 'light';
        applyAppearance();
      }
    });
  }
}

loadState();
bindEvents();
renderAll();