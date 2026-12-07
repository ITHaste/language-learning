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

function isOpeningQuote(punctText) {
  return punctText === '«' || punctText === '“';
}

function isClosingQuote(punctText) {
  return punctText === '»' || punctText === '”';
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
      const prevPunctText = prevToken && prevToken.isPunctuation
        ? resolvePunctuationText(prevToken, isTargetToken(visibleTokens[idx - 2]))
        : '';
      const isSentenceStart =
        idx === 0 ||
        (prevToken &&
          prevToken.isPunctuation &&
          (['.', '!', '?', ':'].includes(prevToken.baseText) || isOpeningQuote(prevPunctText)));
      if (isSentenceStart && displayText && !isCjkText(displayText)) {
        displayText = displayText.charAt(0).toUpperCase() + displayText.slice(1);
      }

      let afterIdx = idx + 1;
      const nextToken = visibleTokens[afterIdx];
      if (nextToken && nextToken.isPunctuation) {
        const nextPunctText = resolvePunctuationText(nextToken, isTargetShown);
        if (!isCjkText(nextPunctText) && !isOpeningQuote(nextPunctText)) {
          displayText += nextPunctText;
          skipIndices.add(afterIdx);
          afterIdx += 1;

          const afterQuoteToken = visibleTokens[afterIdx];
          if (afterQuoteToken && afterQuoteToken.isPunctuation) {
            const afterQuoteText = resolvePunctuationText(afterQuoteToken, isTargetShown);
            if (isClosingQuote(afterQuoteText)) {
              displayText += afterQuoteText;
              skipIndices.add(afterIdx);
              afterIdx += 1;
            }
          }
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