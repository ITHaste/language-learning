const STORAGE_KEY = 'gradual_reader_state_v1';
const VALID_THEMES = new Set(['light', 'sepia', 'dark']);

function getSystemTheme() {
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'light';
}

const state = {
  activeStoryId: STORIES_DATA[0].id,
  stories: {},
  knownWords: [],
  unlockedLemmasByStory: {},
  historyByStory: {},
  lastTransformedWord: '—',
  justTransformedIds: [],
  highlightsEnabled: true,
  theme: getSystemTheme(),
  fontStyle: 'serif',
  selectedTokenId: null
};

function cloneStories() {
  const map = {};
  STORIES_DATA.forEach((story) => {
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

function loadState() {
  state.stories = cloneStories();
  state.theme = getSystemTheme();

  const savedRaw = localStorage.getItem(STORAGE_KEY);
  if (!savedRaw) return;

  try {
    const saved = JSON.parse(savedRaw);
    if (Array.isArray(saved.knownWords)) {
      state.knownWords = saved.knownWords.map((w) => w.toLowerCase().trim()).filter(Boolean);
    }
    if (saved.activeStoryId && state.stories[saved.activeStoryId]) {
      state.activeStoryId = saved.activeStoryId;
    }
    if (saved.unlockedLemmasByStory) {
      state.unlockedLemmasByStory = saved.unlockedLemmasByStory;
    }
    if (saved.historyByStory) {
      state.historyByStory = saved.historyByStory;
    }
    if (typeof saved.highlightsEnabled === 'boolean') {
      state.highlightsEnabled = saved.highlightsEnabled;
    }
    if (saved.theme && VALID_THEMES.has(saved.theme)) {
      state.theme = saved.theme;
    }
    if (saved.fontStyle) state.fontStyle = saved.fontStyle;
    applyTokenStatesForStory(state.activeStoryId);
  } catch {
    localStorage.removeItem(STORAGE_KEY);
  }
}

function saveState() {
  const payload = {
    activeStoryId: state.activeStoryId,
    knownWords: state.knownWords,
    unlockedLemmasByStory: state.unlockedLemmasByStory,
    historyByStory: state.historyByStory,
    highlightsEnabled: state.highlightsEnabled,
    theme: state.theme,
    fontStyle: state.fontStyle
  };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
}

function getActiveStory() {
  return state.stories[state.activeStoryId];
}

function getUnlockedLemmas(storyId) {
  if (!state.unlockedLemmasByStory[storyId]) {
    state.unlockedLemmasByStory[storyId] = [];
  }
  return state.unlockedLemmasByStory[storyId];
}

function getHistory(storyId) {
  if (!state.historyByStory[storyId]) {
    state.historyByStory[storyId] = [];
  }
  return state.historyByStory[storyId];
}

function applyTokenStatesForStory(storyId) {
  const story = state.stories[storyId];
  const unlocked = new Set(getUnlockedLemmas(storyId));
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

function getCandidateLemmas(story) {
  const unlocked = new Set(getUnlockedLemmas(story.id));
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
  const candidates = getCandidateLemmas(story);
  if (!candidates.length) return;

  const unlocked = getUnlockedLemmas(story.id);
  const history = getHistory(story.id);
  history.push([...unlocked]);

  const next = candidates[0];
  unlocked.push(next.lemma);
  applyTokenStatesForStory(story.id);

  state.justTransformedIds = story.tokens
    .filter((t) => !t.isPunctuation && !t.skipWhenTarget && t.lemma && t.lemma.toLowerCase() === next.lemma)
    .map((t) => t.id);
  state.lastTransformedWord = next.sample;

  saveState();
  renderAll();
}

function stepBackWord() {
  const story = getActiveStory();
  const history = getHistory(story.id);
  if (!history.length) return;

  state.unlockedLemmasByStory[story.id] = history.pop();
  state.justTransformedIds = [];
  applyTokenStatesForStory(story.id);
  saveState();
  renderAll();
}

function setTransformationPercentage(percent) {
  const story = getActiveStory();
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

  state.unlockedLemmasByStory[story.id] = nextUnlocked;
  state.justTransformedIds = [];
  applyTokenStatesForStory(story.id);
  saveState();
  renderAll();
}

function resetActiveStory() {
  const story = getActiveStory();
  state.unlockedLemmasByStory[story.id] = [];
  state.historyByStory[story.id] = [];
  state.justTransformedIds = [];
  state.lastTransformedWord = '—';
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
  applyTokenStatesForStory(state.activeStoryId);
  saveState();
  renderAll();
}

function removeKnownWord(lemma) {
  const normalized = lemma.toLowerCase().trim();
  state.knownWords = state.knownWords.filter((w) => w !== normalized);
  applyTokenStatesForStory(state.activeStoryId);
  saveState();
  renderAll();
}

function getStoryMetrics(story) {
  const replaceable = story.tokens.filter((t) => !t.isPunctuation && t.targetText && !t.skipWhenTarget);
  const shownInTarget = replaceable.filter((t) => t.status === 'active' || t.status === 'known');
  const percent = replaceable.length
    ? Math.round((shownInTarget.length / replaceable.length) * 100)
    : 0;

  return {
    percent,
    unlockedCount: getUnlockedLemmas(story.id).length
  };
}

function isTargetToken(token) {
  return !token.isPunctuation && (token.status === 'active' || token.status === 'known');
}

function isTokenHiddenInTarget(token) {
  return isTargetToken(token) && Boolean(token.skipWhenTarget);
}

function isCjkText(text) {
  return /[\u4e00-\u9fff]/.test(text || '');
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

function renderStoriesBar() {
  const container = document.getElementById('storiesPills');
  container.innerHTML = '';

  STORIES_DATA.forEach((storyMeta) => {
    const story = state.stories[storyMeta.id];
    const metrics = getStoryMetrics(story);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `story-pill ${story.id === state.activeStoryId ? 'active' : ''}`;
    btn.innerHTML = `
      <span class="story-pill-icon">${story.icon || '📖'}</span>
      <span class="story-pill-info">
        <span class="story-pill-title">${story.title}</span>
        <span class="story-pill-meta">${story.genre} · ${metrics.percent}%</span>
      </span>
    `;
    btn.addEventListener('click', () => {
      state.activeStoryId = story.id;
      state.justTransformedIds = [];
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
  const metrics = getStoryMetrics(story);

  document.getElementById('readerGenreBadge').textContent = `${story.genre} · ${story.readTime}`;
  document.getElementById('readerTitle').textContent = story.title;
  document.getElementById('readerDescription').textContent = story.description;
  document.getElementById('storyProgressLabel').textContent = `${metrics.percent}% transformed`;
  document.getElementById('statIntroducedCount').textContent = String(metrics.unlockedCount);
  document.getElementById('statTargetTokens').textContent = `${metrics.percent}%`;
  document.getElementById('statLastWord').textContent = state.lastTransformedWord;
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

  const justSet = new Set(state.justTransformedIds);

  paragraphs.forEach((rawTokens) => {
    const orderedTokens = getGrammarOrderedTokens(rawTokens);
    const visibleTokens = orderedTokens.filter((t) => !isTokenHiddenInTarget(t));
    const pEl = document.createElement('p');
    pEl.className = 'reader-paragraph';

    visibleTokens.forEach((token, idx) => {
      if (token.isPunctuation) {
        const punct = document.createElement('span');
        punct.className = 'punctuation-token';
        punct.textContent = token.baseText;
        pEl.appendChild(punct);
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

      const nextToken = visibleTokens[idx + 1];
      if (nextToken && !nextToken.isPunctuation) {
        const currIsCjk = isTargetShown && isCjkText(displayText);
        const nextIsTarget = isTargetToken(nextToken);
        const nextText = nextIsTarget ? nextToken.targetText : nextToken.baseText;
        const nextIsCjk = nextIsTarget && isCjkText(nextText);

        if (!(currIsCjk && nextIsCjk)) {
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
  state.selectedTokenId = token.id;
  const popover = document.getElementById('wordPopover');
  document.getElementById('popoverTargetWord').textContent = token.targetText || token.baseText;
  document.getElementById('popoverRank').textContent = token.rank ? `#${token.rank}` : '';
  document.getElementById('popoverBaseText').textContent = `Base: "${token.baseText}"`;

  const pinyinEl = document.getElementById('popoverPinyin');
  if (pinyinEl) {
    if (token.pinyin) {
      pinyinEl.textContent = token.pinyin;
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
  state.selectedTokenId = null;
  document.getElementById('wordPopover').classList.add('hidden');
}

function applyAppearance() {
  document.documentElement.setAttribute('data-theme', state.theme);
  document.documentElement.setAttribute('data-font-style', state.fontStyle);

  document.querySelectorAll('.theme-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.themeVal === state.theme);
  });

  document.getElementById('toggleHighlightsBtn').textContent =
    `Highlights: ${state.highlightsEnabled ? 'On' : 'Off'}`;
}

function renderAll() {
  applyAppearance();
  renderStoriesBar();
  renderReader();
  renderKnownWordsList();
}

function bindEvents() {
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
    const token = story.tokens.find((t) => t.id === state.selectedTokenId);
    if (token && token.lemma) {
      markLemmaKnown(token.lemma);
    }
    closePopover();
  });

  document.getElementById('popoverRevertBtn').addEventListener('click', () => {
    const story = getActiveStory();
    const token = story.tokens.find((t) => t.id === state.selectedTokenId);
    if (token && token.lemma) {
      const lemma = token.lemma.toLowerCase();
      removeKnownWord(lemma);
      state.unlockedLemmasByStory[story.id] = getUnlockedLemmas(story.id).filter((l) => l !== lemma);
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