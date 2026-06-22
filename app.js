(() => {
  "use strict";

  const cards = Array.isArray(window.CGAB_CARDS) ? window.CGAB_CARDS : [];
  const STORAGE_KEY = "cgab-flashcards-progress-v1";
  const issueStatuses = new Set(["設問不明", "回答なし"]);

  const elements = {
    mode: document.querySelector("#modeSelect"),
    passage: document.querySelector("#passageSelect"),
    includeIssues: document.querySelector("#includeIssuesCheckbox"),
    start: document.querySelector("#startButton"),
    reset: document.querySelector("#resetProgressButton"),
    sessionStat: document.querySelector("#sessionStat"),
    accuracyStat: document.querySelector("#accuracyStat"),
    masteredStat: document.querySelector("#masteredStat"),
    studiedStat: document.querySelector("#studiedStat"),
    questionCard: document.querySelector("#questionCard"),
    emptyState: document.querySelector("#emptyState"),
    questionId: document.querySelector("#questionIdBadge"),
    language: document.querySelector("#languageBadge"),
    status: document.querySelector("#statusBadge"),
    passagePrimary: document.querySelector("#passagePrimary"),
    passageSecondary: document.querySelector("#passageSecondary"),
    questionPrimary: document.querySelector("#questionPrimary"),
    questionSecondary: document.querySelector("#questionSecondary"),
    choices: document.querySelector("#choices"),
    feedback: document.querySelector("#feedback"),
    feedbackTitle: document.querySelector("#feedbackTitle"),
    correctAnswer: document.querySelector("#correctAnswer"),
    alternateAnswer: document.querySelector("#alternateAnswer"),
    detailStatus: document.querySelector("#detailStatus"),
    detailExtra: document.querySelector("#detailExtra"),
    detailSource: document.querySelector("#detailSource"),
    extraDetailRow: document.querySelector("#extraDetailRow"),
    detailsPanel: document.querySelector("#detailsPanel"),
    next: document.querySelector("#nextButton"),
  };

  let saved = loadSavedState();
  let queue = [];
  let currentCard = null;
  let currentOptions = [];
  let answered = false;
  let sessionAnswered = 0;
  let sessionCorrect = 0;
  let sessionTotal = 0;

  function loadSavedState() {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
      return {
        progress: parsed.progress || {},
        settings: parsed.settings || {},
      };
    } catch {
      return { progress: {}, settings: {} };
    }
  }

  function saveState() {
    saved.settings = {
      mode: elements.mode.value,
      passage: elements.passage.value,
      includeIssues: elements.includeIssues.checked,
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
  }

  function clean(value) {
    return String(value || "").trim();
  }

  function normalized(value) {
    return clean(value)
      .toLocaleLowerCase()
      .replace(/\s+/g, " ")
      .replace(/[.。,，;；:：!?！？'’"“”()（）[\]]/g, "");
  }

  function validQuestion(card) {
    return Boolean(clean(card.questionEn) || clean(card.questionJa));
  }

  function validAnswer(card) {
    return Boolean(clean(card.answerEn) || clean(card.answerJa));
  }

  function isMastered(progress) {
    if (!progress || progress.attempts < 2) return false;
    return progress.streak >= 2 && progress.correct / progress.attempts >= 0.75;
  }

  function isWeak(progress) {
    if (!progress || progress.attempts === 0) return false;
    return progress.wrong > 0 && !isMastered(progress);
  }

  function preferredAnswer(card, language = null) {
    if (language === "en") return clean(card.answerEn);
    if (language === "ja") return clean(card.answerJa);
    return clean(card.answerEn) || clean(card.answerJa);
  }

  function answerLanguage(card) {
    return clean(card.answerEn) ? "en" : "ja";
  }

  function eligibleCards() {
    const includeIssues = elements.includeIssues.checked;
    const passage = elements.passage.value;
    const mode = elements.mode.value;

    return cards.filter((card) => {
      if (!validQuestion(card) || !validAnswer(card)) return false;
      if (!includeIssues && issueStatuses.has(card.status)) return false;
      if (passage !== "all" && card.passageId !== passage) return false;

      const progress = saved.progress[card.id];
      if (mode === "new") return !progress || progress.attempts === 0;
      if (mode === "weak") return isWeak(progress);
      if (mode === "mastered") return isMastered(progress);
      return true;
    });
  }

  function shuffle(values) {
    const copy = [...values];
    for (let index = copy.length - 1; index > 0; index -= 1) {
      const swapIndex = Math.floor(Math.random() * (index + 1));
      [copy[index], copy[swapIndex]] = [copy[swapIndex], copy[index]];
    }
    return copy;
  }

  function priority(card) {
    const progress = saved.progress[card.id];
    if (!progress || progress.attempts === 0) return 30 + Math.random() * 8;
    if (isWeak(progress)) {
      return 70 + progress.wrong * 6 - progress.streak * 2 + Math.random() * 8;
    }
    if (isMastered(progress)) return 5 + Math.random() * 5;
    return 40 - progress.streak * 3 + Math.random() * 8;
  }

  function startSession() {
    saveState();
    const available = eligibleCards();
    queue =
      elements.mode.value === "review"
        ? [...available].sort((a, b) => priority(b) - priority(a))
        : shuffle(available);
    sessionAnswered = 0;
    sessionCorrect = 0;
    sessionTotal = queue.length;
    showNextCard();
    updateStats();
  }

  function makeOptions(card) {
    const language = answerLanguage(card);
    const correctText = preferredAnswer(card, language);
    const seen = new Set([normalized(correctText)]);
    const distractors = [];

    const addCandidates = (candidateCards, strictLanguage = true) => {
      for (const candidate of shuffle(candidateCards)) {
        if (candidate.id === card.id) continue;
        const text = strictLanguage
          ? preferredAnswer(candidate, language)
          : preferredAnswer(candidate);
        const key = normalized(text);
        if (!text || !key || seen.has(key)) continue;
        seen.add(key);
        distractors.push({ text, isCorrect: false });
        if (distractors.length === 3) return true;
      }
      return false;
    };

    const validPool = cards.filter(
      (candidate) =>
        validAnswer(candidate) &&
        !issueStatuses.has(candidate.status) &&
        validQuestion(candidate),
    );

    addCandidates(
      validPool.filter((candidate) => candidate.passageId === card.passageId),
      true,
    );
    if (distractors.length < 3) addCandidates(validPool, true);
    if (distractors.length < 3) addCandidates(validPool, false);

    return shuffle([
      { text: correctText, isCorrect: true },
      ...distractors.slice(0, 3),
    ]);
  }

  function showNextCard() {
    currentCard = queue.shift() || null;
    answered = false;
    elements.feedback.hidden = true;
    elements.detailsPanel.open = false;

    if (!currentCard) {
      elements.questionCard.hidden = true;
      elements.emptyState.hidden = false;
      updateStats();
      return;
    }

    elements.questionCard.hidden = false;
    elements.emptyState.hidden = true;
    currentOptions = makeOptions(currentCard);

    elements.questionId.textContent = currentCard.id;
    elements.language.textContent = clean(currentCard.questionEn)
      ? "英語設問"
      : "日本語のみ";
    elements.status.textContent = currentCard.status || "状態不明";

    elements.passagePrimary.textContent =
      clean(currentCard.passageEn) || clean(currentCard.passageJa) || "本文名なし";
    elements.passageSecondary.textContent =
      clean(currentCard.passageEn) && clean(currentCard.passageJa)
        ? currentCard.passageJa
        : "";
    elements.passageSecondary.hidden = !elements.passageSecondary.textContent;

    elements.questionPrimary.textContent =
      clean(currentCard.questionEn) || clean(currentCard.questionJa);
    elements.questionSecondary.textContent =
      clean(currentCard.questionEn) && clean(currentCard.questionJa)
        ? currentCard.questionJa
        : "";
    elements.questionSecondary.hidden = !elements.questionSecondary.textContent;

    elements.choices.replaceChildren(
      ...currentOptions.map((option, index) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "choice";
        button.dataset.index = String(index);
        button.innerHTML = `<span class="choice-number">${index + 1}</span><span></span>`;
        button.lastElementChild.textContent = option.text;
        button.addEventListener("click", () => answer(index));
        return button;
      }),
    );

    updateStats();
  }

  function answer(index) {
    if (answered || !currentCard || !currentOptions[index]) return;
    answered = true;
    const selected = currentOptions[index];
    const isCorrect = selected.isCorrect;
    const progress = saved.progress[currentCard.id] || {
      attempts: 0,
      correct: 0,
      wrong: 0,
      streak: 0,
    };

    progress.attempts += 1;
    if (isCorrect) {
      progress.correct += 1;
      progress.streak += 1;
      sessionCorrect += 1;
    } else {
      progress.wrong += 1;
      progress.streak = 0;
    }
    progress.lastStudied = new Date().toISOString();
    saved.progress[currentCard.id] = progress;
    sessionAnswered += 1;
    saveState();

    [...elements.choices.children].forEach((button, optionIndex) => {
      button.disabled = true;
      if (currentOptions[optionIndex].isCorrect) button.classList.add("correct");
      if (optionIndex === index && !isCorrect) button.classList.add("incorrect");
    });

    elements.feedbackTitle.textContent = isCorrect
      ? "正解です"
      : "惜しい。正解を確認しましょう";
    elements.feedbackTitle.className = `feedback-title ${
      isCorrect ? "is-correct" : "is-wrong"
    }`;
    elements.correctAnswer.textContent = preferredAnswer(currentCard);

    const alternate =
      answerLanguage(currentCard) === "en"
        ? clean(currentCard.answerJa)
        : clean(currentCard.answerEn);
    elements.alternateAnswer.textContent = alternate;
    elements.alternateAnswer.hidden = !alternate;
    elements.detailStatus.textContent = currentCard.status || "—";
    elements.detailExtra.textContent = clean(currentCard.extra) || "—";
    elements.extraDetailRow.hidden = !clean(currentCard.extra);
    elements.detailSource.textContent = clean(currentCard.source) || "—";
    elements.feedback.hidden = false;
    elements.next.focus({ preventScroll: true });
    updateStats();
  }

  function updateStats() {
    const allProgress = Object.values(saved.progress);
    const totalAttempts = allProgress.reduce(
      (sum, progress) => sum + progress.attempts,
      0,
    );
    const totalCorrect = allProgress.reduce(
      (sum, progress) => sum + progress.correct,
      0,
    );
    const mastered = Object.values(saved.progress).filter(isMastered).length;
    const studied = Object.values(saved.progress).filter(
      (progress) => progress.attempts > 0,
    ).length;

    elements.sessionStat.textContent = `${sessionAnswered} / ${sessionTotal}`;
    elements.accuracyStat.textContent = totalAttempts
      ? `${Math.round((totalCorrect / totalAttempts) * 100)}%`
      : "—";
    elements.masteredStat.textContent = String(mastered);
    elements.studiedStat.textContent = String(studied);
  }

  function populatePassages() {
    const passageMap = new Map();
    for (const card of cards) {
      if (!validQuestion(card) || !validAnswer(card)) continue;
      if (!passageMap.has(card.passageId)) {
        passageMap.set(
          card.passageId,
          clean(card.passageEn) || clean(card.passageJa) || card.passageId,
        );
      }
    }

    const options = [...passageMap.entries()]
      .sort((a, b) => a[0].localeCompare(b[0], "en", { numeric: true }))
      .map(([id, label]) => {
        const option = document.createElement("option");
        option.value = id;
        option.textContent = `${id}｜${label}`;
        return option;
      });
    elements.passage.append(...options);
  }

  function restoreSettings() {
    const { settings } = saved;
    if (settings.mode) elements.mode.value = settings.mode;
    if (
      settings.passage &&
      [...elements.passage.options].some(
        (option) => option.value === settings.passage,
      )
    ) {
      elements.passage.value = settings.passage;
    }
    elements.includeIssues.checked = Boolean(settings.includeIssues);
  }

  elements.start.addEventListener("click", startSession);
  elements.next.addEventListener("click", showNextCard);
  elements.reset.addEventListener("click", () => {
    if (!window.confirm("学習進捗をすべて削除しますか？")) return;
    saved.progress = {};
    saveState();
    startSession();
  });
  elements.mode.addEventListener("change", saveState);
  elements.passage.addEventListener("change", saveState);
  elements.includeIssues.addEventListener("change", saveState);

  document.addEventListener("keydown", (event) => {
    if (
      document.activeElement instanceof HTMLSelectElement ||
      document.activeElement instanceof HTMLInputElement
    ) {
      return;
    }
    if (!answered && ["1", "2", "3", "4"].includes(event.key)) {
      answer(Number(event.key) - 1);
    } else if (answered && event.key === "Enter") {
      showNextCard();
    }
  });

  populatePassages();
  restoreSettings();
  startSession();
})();
