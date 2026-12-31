const STORAGE_KEY = "subject_pyqs_progress_v2";
const DATA_URL = "./pyqs_by_subject.json";

const SUBJECT_SPECS = [
  { name: "Computer", slices: [[153, 3], [152, 1]] },
  { name: "Economics", slices: [[186, 12], [175, 1]] },
  { name: "Geography", slices: [[197, 5], [196, 4]] },
  { name: "History", slices: [[191, 9], [190, 3]] },
  { name: "Polity", slices: [[196, 4], [195, 8]] },
  { name: "Science", slices: [[171, 2], [170, 4]] },
  { name: "Static GK", slices: [[196, 14], [195, 12]] }
];

const BORDER_PALETTE = [
  "#38bdf8", "#f97316", "#a855f7", "#22c55e",
  "#eab308", "#ec4899", "#14b8a6", "#f43f5e",
  "#6366f1", "#84cc16", "#06b6d4", "#d946ef"
];

const state = {
  rawBySubject: {},
  subjects: [],
  view: "subjects", // "subjects" | "sets" | "quiz" | "summary"
  activeSubject: null,
  activeSetIndex: null,
  session: null,
  progress: loadProgress()
};

const els = {
  backBtn: document.getElementById("backBtn"),
  pageTitle: document.getElementById("pageTitle"),
  topbarMeta: document.getElementById("topbarMeta"),
  viewContainer: document.getElementById("viewContainer"),
  dialogBackdrop: document.getElementById("dialogBackdrop"),
  dialogCloseBtn: document.getElementById("dialogCloseBtn"),
  dialogTitle: document.getElementById("dialogTitle"),
  dialogMessage: document.getElementById("dialogMessage"),
  dialogActions: document.getElementById("dialogActions")
};

function loadProgress() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { version: 2, sets: {} };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || typeof parsed.sets !== "object") {
      return { version: 2, sets: {} };
    }
    return { version: 2, sets: parsed.sets };
  } catch {
    return { version: 2, sets: {} };
  }
}

function saveProgress() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.progress));
  } catch {
    // Keep session running if localStorage quota is exceeded or blocked
  }
}

function setKey(subjectName, setIndex) {
  return `${subjectName}::${setIndex}`;
}

function getSetRecord(subjectName, setIndex) {
  const key = setKey(subjectName, setIndex);
  const existing = state.progress.sets[key];
  if (!existing || typeof existing !== "object") {
    state.progress.sets[key] = {
      status: "unstarted", // "unstarted" | "in_progress" | "completed"
      currentIndex: 0,
      answers: {},       // qId -> chosenOriginalKey
      wrongIds: [],      // qId[]
      optionOrders: {},  // qId -> shuffled original key array
      lastScore: null
    };
    return state.progress.sets[key];
  }

  existing.status = ["unstarted", "in_progress", "completed"].includes(existing.status)
    ? existing.status
    : "unstarted";
  existing.currentIndex = Number.isInteger(existing.currentIndex) && existing.currentIndex >= 0
    ? existing.currentIndex
    : 0;
  existing.answers = existing.answers && typeof existing.answers === "object"
    ? existing.answers
    : {};
  existing.wrongIds = Array.isArray(existing.wrongIds)
    ? Array.from(new Set(existing.wrongIds.filter((id) => typeof id === "string")))
    : [];
  existing.optionOrders = existing.optionOrders && typeof existing.optionOrders === "object"
    ? existing.optionOrders
    : {};
  existing.lastScore = existing.lastScore && typeof existing.lastScore === "object"
    ? existing.lastScore
    : null;

  return existing;
}

function normalizeSubjectKey(name, availableKeys) {
  if (availableKeys.includes(name)) return name;
  const target = name.toLowerCase().replace(/[^a-z0-9]/g, "");
  return availableKeys.find(
    (k) => k.toLowerCase().replace(/[^a-z0-9]/g, "") === target
  ) || null;
}

function extractCorrectKey(questionObj) {
  const ans = String(questionObj.answer || "").trim();
  const opts = questionObj.options || {};
  const optKeys = Object.keys(opts);

  const parenMatch = ans.match(/^\(?([a-z])\)?[\s).:-]/i);
  if (parenMatch) {
    const candidate = parenMatch[1].toLowerCase();
    if (Object.prototype.hasOwnProperty.call(opts, candidate)) {
      return candidate;
    }
  }

  for (const [key, val] of Object.entries(opts)) {
    if (String(val).trim() === ans) return key;
  }

  return optKeys[0] || null;
}

function shuffleArray(arr) {
  const copy = arr.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function buildSets(rawBySubject) {
  const availableKeys = Object.keys(rawBySubject || {});
  return SUBJECT_SPECS.map((spec, sIdx) => {
    const matchedKey = normalizeSubjectKey(spec.name, availableKeys);
    const allQuestions = matchedKey && Array.isArray(rawBySubject[matchedKey])
      ? rawBySubject[matchedKey]
      : [];

    const sets = [];
    let cursor = 0;

    for (const [size, count] of spec.slices) {
      for (let i = 0; i < count; i++) {
        const chunk = allQuestions.slice(cursor, cursor + size).map((q, qIdx) => {
          const safeQ = q && typeof q === "object" ? q : {};
          const options = safeQ.options && typeof safeQ.options === "object" ? safeQ.options : {};
          return {
            ...safeQ,
            id: safeQ.id || `${spec.name}_s${sets.length + 1}_q${qIdx + 1}`,
            question: String(safeQ.question ?? ""),
            options,
            answer: String(safeQ.answer ?? ""),
            correctKey: extractCorrectKey({ ...safeQ, options })
          };
        });
        cursor += size;
        sets.push({
          index: sets.length,
          label: `Set ${sets.length + 1}`,
          expectedSize: size,
          questions: chunk
        });
      }
    }

    const expectedTotal = spec.slices.reduce((sum, [size, count]) => sum + size * count, 0);
    const leftover = Math.max(0, allQuestions.length - cursor);
    const deficit = Math.max(0, expectedTotal - allQuestions.length);

    return {
      name: spec.name,
      color: BORDER_PALETTE[sIdx % BORDER_PALETTE.length],
      totalQuestions: allQuestions.length,
      expectedTotal,
      leftover,
      deficit,
      sets
    };
  });
}

function closeDialog() {
  els.dialogBackdrop.hidden = true;
  els.dialogActions.innerHTML = "";
}

function openDialog(title, message, actions) {
  els.dialogTitle.textContent = title;
  els.dialogMessage.textContent = message;
  els.dialogActions.innerHTML = "";

  for (const act of actions) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `btn ${act.primary ? "btn-primary" : ""}`;
    btn.textContent = act.label;
    btn.addEventListener("click", () => {
      closeDialog();
      if (typeof act.onClick === "function") act.onClick();
    });
    els.dialogActions.appendChild(btn);
  }

  els.dialogBackdrop.hidden = false;
  const firstBtn = els.dialogActions.querySelector("button") || els.dialogCloseBtn;
  firstBtn?.focus();
}

function buildOptionOrders(questions, existingOrders = {}, forceReshuffle = false) {
  const orders = {};
  for (const q of questions) {
    const keys = Object.keys(q.options || {});
    if (
      !forceReshuffle &&
      Array.isArray(existingOrders[q.id]) &&
      existingOrders[q.id].length === keys.length &&
      keys.every((k) => existingOrders[q.id].includes(k))
    ) {
      orders[q.id] = existingOrders[q.id].slice();
    } else {
      orders[q.id] = shuffleArray(keys);
    }
  }
  return orders;
}

function startSession(subjectObj, setObj, mode, customQuestionIds = null) {
  const rec = getSetRecord(subjectObj.name, setObj.index);
  let questions = setObj.questions;
  const isWrongOnly = mode === "wrong_only";

  if (isWrongOnly) {
    const idSet = new Set(customQuestionIds || rec.wrongIds || []);
    questions = setObj.questions.filter((q) => idSet.has(q.id));
  }

  if (!questions.length) {
    openDialog("No Questions", "There are no questions available for this selection.", [
      { label: "OK", primary: true, onClick: () => {} }
    ]);
    return;
  }

  if (mode === "restart") {
    const freshOrders = buildOptionOrders(questions, {}, true);
    rec.status = "in_progress";
    rec.currentIndex = 0;
    rec.answers = {};
    rec.wrongIds = [];
    rec.optionOrders = freshOrders;
    saveProgress();

    state.session = {
      subjectName: subjectObj.name,
      setIndex: setObj.index,
      mode: "restart",
      isWrongOnly: false,
      reviewMode: false,
      questions,
      optionOrders: freshOrders,
      answers: rec.answers,
      wrongOnlyAnswers: {},
      currentIndex: 0,
      lastScore: null
    };
  } else if (mode === "wrong_only") {
    const freshOrders = buildOptionOrders(questions, {}, true);
    state.session = {
      subjectName: subjectObj.name,
      setIndex: setObj.index,
      mode: "wrong_only",
      isWrongOnly: true,
      reviewMode: false,
      questions,
      optionOrders: freshOrders,
      answers: rec.answers,
      wrongOnlyAnswers: {},
      currentIndex: 0,
      lastScore: null
    };
  } else if (mode === "review") {
    const orders = buildOptionOrders(questions, rec.optionOrders, false);
    rec.optionOrders = orders;
    saveProgress();

    state.session = {
      subjectName: subjectObj.name,
      setIndex: setObj.index,
      mode: "review",
      isWrongOnly: false,
      reviewMode: true,
      questions,
      optionOrders: orders,
      answers: { ...rec.answers },
      wrongOnlyAnswers: {},
      currentIndex: 0,
      lastScore: rec.lastScore
    };
  } else {
    const orders = buildOptionOrders(questions, rec.optionOrders, false);
    if (rec.status !== "completed") {
      rec.status = "in_progress";
    }
    rec.optionOrders = orders;
    saveProgress();

    state.session = {
      subjectName: subjectObj.name,
      setIndex: setObj.index,
      mode: "resume",
      isWrongOnly: false,
      reviewMode: false,
      questions,
      optionOrders: orders,
      answers: rec.answers,
      wrongOnlyAnswers: {},
      currentIndex: Math.min(rec.currentIndex || 0, questions.length - 1),
      lastScore: null
    };
  }

  state.activeSubject = subjectObj.name;
  state.activeSetIndex = setObj.index;
  state.view = "quiz";
  render();
}

function handleSetClick(subjectObj, setObj, bypassCompletedPrompt = false) {
  const rec = getSetRecord(subjectObj.name, setObj.index);
  const answeredCount = Object.keys(rec.answers || {}).length;

  if (!setObj.questions.length) {
    openDialog("Empty Set", `${subjectObj.name} — ${setObj.label} has 0 questions in JSON.`, [
      { label: "Cancel", primary: true, onClick: () => {} }
    ]);
    return;
  }

  if (!bypassCompletedPrompt && rec.status === "completed") {
    const actions = [
      { label: "Review", onClick: () => startSession(subjectObj, setObj, "review") },
      { label: "Restart", onClick: () => startSession(subjectObj, setObj, "restart") }
    ];
    if (rec.wrongIds.length > 0) {
      actions.push({
        label: `Reattempt Wrong (${rec.wrongIds.length})`,
        onClick: () => startSession(subjectObj, setObj, "wrong_only", rec.wrongIds)
      });
    }
    actions.push({ label: "Cancel", primary: true, onClick: () => {} });

    openDialog(
      `${subjectObj.name} — ${setObj.label}`,
      "This set is already completed. Choose how you want to proceed.",
      actions
    );
    return;
  }

  if (!bypassCompletedPrompt && (rec.status === "in_progress" || answeredCount > 0)) {
    openDialog(
      `${subjectObj.name} — ${setObj.label}`,
      "You have an unfinished attempt on this set.",
      [
        { label: "Resume", primary: true, onClick: () => startSession(subjectObj, setObj, "resume") },
        { label: "Restart", onClick: () => startSession(subjectObj, setObj, "restart") },
        { label: "Cancel", onClick: () => {} }
      ]
    );
    return;
  }

  startSession(subjectObj, setObj, "resume");
}

function recomputeWrongIds(setObj, answersMap) {
  const wrongIds = [];
  for (const q of setObj.questions) {
    const chosen = answersMap[q.id];
    if (chosen && q.correctKey && chosen !== q.correctKey) {
      wrongIds.push(q.id);
    }
  }
  return wrongIds;
}

function computeScore(questions, answersMap) {
  let correct = 0;
  let wrong = 0;
  for (const q of questions) {
    const chosen = answersMap[q.id];
    if (!chosen) continue;
    if (q.correctKey && chosen === q.correctKey) correct += 1;
    else wrong += 1;
  }
  return { correct, wrong, total: questions.length };
}

function getSetBorderColor(subjectObj, setIndex) {
  const subjectColorIdx = BORDER_PALETTE.indexOf(subjectObj.color);
  const offset = subjectColorIdx >= 0 ? subjectColorIdx + 1 : 1;
  return BORDER_PALETTE[(setIndex + offset) % BORDER_PALETTE.length];
}

function renderSubjectsView() {
  els.pageTitle.textContent = "Subject PYQs";
  els.backBtn.hidden = true;
  const totalQ = state.subjects.reduce((acc, s) => acc + s.totalQuestions, 0);
  els.topbarMeta.textContent = `7 Subjects • ${totalQ} Qs`;

  const grid = document.createElement("div");
  grid.className = "grid-menu";

  for (const subj of state.subjects) {
    const doneSets = subj.sets.filter(
      (st) => getSetRecord(subj.name, st.index).status === "completed"
    ).length;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "tile-card";
    btn.style.setProperty("--tile-color", subj.color);

    const titleEl = document.createElement("span");
    titleEl.className = "tile-title";
    titleEl.textContent = subj.name;

    const subEl = document.createElement("span");
    subEl.className = "tile-sub";
    subEl.textContent = `${subj.sets.length} sets • ${subj.totalQuestions} questions`;

    const statusEl = document.createElement("span");
    statusEl.className = "tile-status";
    statusEl.textContent = `${doneSets}/${subj.sets.length} completed`;

    btn.append(titleEl, subEl, statusEl);

    if (subj.deficit > 0 || subj.leftover > 0) {
      const warnEl = document.createElement("span");
      warnEl.className = "tile-warning";
      warnEl.textContent = subj.deficit > 0
        ? `Missing ${subj.deficit} vs spec`
        : `Extra ${subj.leftover} beyond spec`;
      btn.appendChild(warnEl);
    }

    btn.addEventListener("click", () => {
      state.activeSubject = subj.name;
      state.view = "sets";
      render();
    });
    grid.appendChild(btn);
  }

  els.viewContainer.replaceChildren(grid);
}

function renderSetsView() {
  const subj = state.subjects.find((s) => s.name === state.activeSubject);
  if (!subj) {
    state.view = "subjects";
    renderSubjectsView();
    return;
  }

  els.pageTitle.textContent = subj.name;
  els.backBtn.hidden = false;
  els.topbarMeta.textContent = `${subj.sets.length} sets`;

  const grid = document.createElement("div");
  grid.className = "grid-menu";

  for (const setObj of subj.sets) {
    const rec = getSetRecord(subj.name, setObj.index);
    const border = getSetBorderColor(subj, setObj.index);
    const answeredCount = Object.keys(rec.answers).length;

    let statusText = "Not started";
    if (rec.status === "completed" && rec.lastScore) {
      statusText = `Completed (${rec.lastScore.correct}/${rec.lastScore.total})`;
    } else if (rec.status === "in_progress" || answeredCount > 0) {
      statusText = `In progress (${answeredCount}/${setObj.questions.length})`;
    }

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "tile-card";
    btn.style.setProperty("--tile-color", border);

    const titleEl = document.createElement("span");
    titleEl.className = "tile-title";
    titleEl.textContent = setObj.label;

    const subEl = document.createElement("span");
    subEl.className = "tile-sub";
    subEl.textContent = `${setObj.questions.length} questions`;

    const statusEl = document.createElement("span");
    statusEl.className = "tile-status";
    statusEl.textContent = statusText;

    btn.append(titleEl, subEl, statusEl);
    btn.addEventListener("click", () => handleSetClick(subj, setObj));
    grid.appendChild(btn);
  }

  els.viewContainer.replaceChildren(grid);
}

function renderQuizView() {
  const sess = state.session;
  const subj = state.subjects.find((s) => s.name === sess?.subjectName);
  const setObj = subj?.sets[sess?.setIndex];
  if (!sess || !subj || !setObj) {
    state.view = "subjects";
    render();
    return;
  }

  const q = sess.questions[sess.currentIndex];
  const activeAnswers = sess.isWrongOnly ? sess.wrongOnlyAnswers : sess.answers;
  const chosenKey = activeAnswers[q.id] || null;
  const isAnswered = chosenKey !== null;
  const isLast = sess.currentIndex === sess.questions.length - 1;
  const order = sess.optionOrders[q.id] || Object.keys(q.options || {});

  els.pageTitle.textContent = `${subj.name} — ${setObj.label}${sess.isWrongOnly ? " (Wrong Only)" : ""}`;
  els.backBtn.hidden = false;
  els.topbarMeta.textContent = sess.reviewMode ? "Review Mode" : "Active Quiz";

  const card = document.createElement("div");
  card.className = "quiz-card";

  const progress = document.createElement("div");
  progress.className = "quiz-progress";
  progress.textContent = `Question ${sess.currentIndex + 1} of ${sess.questions.length}`;
  card.appendChild(progress);

  const qEl = document.createElement("h2");
  qEl.className = "quiz-question";
  qEl.textContent = q.question;
  card.appendChild(qEl);

  const optList = document.createElement("div");
  optList.className = "options-list";

  order.forEach((origKey, displayIdx) => {
    const displayLetter = String.fromCharCode(97 + displayIdx);
    const optBtn = document.createElement("button");
    optBtn.type = "button";
    optBtn.className = "option-btn";
    optBtn.disabled = isAnswered || sess.reviewMode;

    if (isAnswered || sess.reviewMode) {
      if (origKey === q.correctKey) {
        optBtn.classList.add("is-correct");
      } else if (origKey === chosenKey && chosenKey !== q.correctKey) {
        optBtn.classList.add("is-wrong");
      }
    }

    optBtn.textContent = `${displayLetter}. ${q.options[origKey] ?? ""}`;
    optBtn.addEventListener("click", () => {
      if (activeAnswers[q.id] || sess.reviewMode) return;
      activeAnswers[q.id] = origKey;

      const rec = getSetRecord(subj.name, setObj.index);
      if (!sess.isWrongOnly) {
        rec.answers[q.id] = origKey;
        rec.currentIndex = sess.currentIndex;
        if (rec.status !== "completed") rec.status = "in_progress";
        rec.wrongIds = recomputeWrongIds(setObj, rec.answers);
        saveProgress();
      }
      renderQuizView();
    });
    optList.appendChild(optBtn);
  });

  card.appendChild(optList);

  if (isAnswered || sess.reviewMode) {
    const note = document.createElement("div");
    note.className = "quiz-answer-note";
    const correctIdx = order.indexOf(q.correctKey);
    const shuffledLetter = correctIdx >= 0 ? String.fromCharCode(97 + correctIdx) : "?";
    note.textContent = `Correct option now: (${shuffledLetter}) • Raw key: ${q.answer}`;
    card.appendChild(note);
  }

  const nav = document.createElement("div");
  nav.className = "nav-bar";

  const prevBtn = document.createElement("button");
  prevBtn.type = "button";
  prevBtn.className = "btn";
  prevBtn.textContent = "Previous";
  prevBtn.disabled = sess.currentIndex === 0;
  prevBtn.addEventListener("click", () => {
    sess.currentIndex -= 1;
    if (!sess.isWrongOnly && !sess.reviewMode) {
      getSetRecord(subj.name, setObj.index).currentIndex = sess.currentIndex;
      saveProgress();
    }
    renderQuizView();
  });

  const nextOrDoneBtn = document.createElement("button");
  nextOrDoneBtn.type = "button";
  nextOrDoneBtn.className = "btn btn-primary";
  nextOrDoneBtn.textContent = isLast ? "Done" : "Next";
  nextOrDoneBtn.disabled = !sess.reviewMode && !isAnswered;
  nextOrDoneBtn.addEventListener("click", () => {
    if (!isLast) {
      sess.currentIndex += 1;
      if (!sess.isWrongOnly && !sess.reviewMode) {
        getSetRecord(subj.name, setObj.index).currentIndex = sess.currentIndex;
        saveProgress();
      }
      renderQuizView();
      return;
    }

    const rec = getSetRecord(subj.name, setObj.index);
    const score = computeScore(sess.questions, activeAnswers);

    if (sess.isWrongOnly) {
      const merged = { ...rec.answers, ...sess.wrongOnlyAnswers };
      rec.answers = merged;
      rec.wrongIds = recomputeWrongIds(setObj, merged);
      saveProgress();
    } else if (!sess.reviewMode) {
      rec.status = "completed";
      rec.lastScore = score;
      rec.wrongIds = recomputeWrongIds(setObj, rec.answers);
      saveProgress();
    }

    sess.lastScore = score;
    state.view = "summary";
    render();
  });

  nav.append(prevBtn, nextOrDoneBtn);
  card.appendChild(nav);

  els.viewContainer.replaceChildren(card);
}

function createStatCard(label, valueText) {
  const box = document.createElement("div");
  box.className = "summary-stat";
  const span = document.createElement("span");
  span.textContent = label;
  const strong = document.createElement("strong");
  strong.textContent = valueText;
  box.append(span, strong);
  return box;
}

function renderSummaryView() {
  const sess = state.session;
  const subj = state.subjects.find((s) => s.name === sess?.subjectName);
  const setObj = subj?.sets[sess?.setIndex];
  if (!sess || !subj || !setObj) {
    state.view = "subjects";
    render();
    return;
  }

  const activeAnswers = sess.isWrongOnly ? sess.wrongOnlyAnswers : sess.answers;
  const score = sess.lastScore || computeScore(sess.questions, activeAnswers);
  const rec = getSetRecord(subj.name, setObj.index);
  const wrongIds = rec.wrongIds;

  els.pageTitle.textContent = `${subj.name} — ${setObj.label} Result`;
  els.backBtn.hidden = false;
  els.topbarMeta.textContent = sess.isWrongOnly ? "Wrong-Only Summary" : "Summary";

  const wrapper = document.createElement("div");

  const grid = document.createElement("div");
  grid.className = "summary-grid";
  grid.append(
    createStatCard("Correct", `${score.correct} / ${score.total}`),
    createStatCard("Wrong", `${score.wrong} / ${score.total}`),
    createStatCard("Remaining Wrong Pool", `${wrongIds.length}`)
  );
  wrapper.appendChild(grid);

  const actions = document.createElement("div");
  actions.className = "nav-bar";

  const reviewBtn = document.createElement("button");
  reviewBtn.type = "button";
  reviewBtn.className = "btn";
  reviewBtn.textContent = "Review";
  reviewBtn.addEventListener("click", () => startSession(subj, setObj, "review"));

  const restartBtn = document.createElement("button");
  restartBtn.type = "button";
  restartBtn.className = "btn";
  restartBtn.textContent = "Restart";
  restartBtn.addEventListener("click", () => startSession(subj, setObj, "restart"));

  const wrongBtn = document.createElement("button");
  wrongBtn.type = "button";
  wrongBtn.className = "btn";
  wrongBtn.textContent = `Reattempt Wrong (${wrongIds.length})`;
  wrongBtn.disabled = wrongIds.length === 0;
  wrongBtn.addEventListener("click", () => startSession(subj, setObj, "wrong_only", wrongIds));

  const nextSetObj = subj.sets[setObj.index + 1] || null;
  const nextQuizBtn = document.createElement("button");
  nextQuizBtn.type = "button";
  nextQuizBtn.className = "btn btn-primary";
  nextQuizBtn.textContent = "Next Quiz";
  nextQuizBtn.disabled = !nextSetObj;
  nextQuizBtn.addEventListener("click", () => {
    if (nextSetObj) handleSetClick(subj, nextSetObj);
  });

  actions.append(reviewBtn, restartBtn, wrongBtn, nextQuizBtn);
  wrapper.appendChild(actions);

  els.viewContainer.replaceChildren(wrapper);
}

function render() {
  if (state.view === "subjects") renderSubjectsView();
  else if (state.view === "sets") renderSetsView();
  else if (state.view === "quiz") renderQuizView();
  else if (state.view === "summary") renderSummaryView();
}

els.backBtn.addEventListener("click", () => {
  if (state.view === "quiz" || state.view === "summary") {
    state.view = "sets";
    state.session = null;
    render();
  } else if (state.view === "sets") {
    state.view = "subjects";
    state.activeSubject = null;
    render();
  }
});

els.dialogCloseBtn.addEventListener("click", closeDialog);

els.dialogBackdrop.addEventListener("click", (event) => {
  if (event.target === els.dialogBackdrop) closeDialog();
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !els.dialogBackdrop.hidden) {
    closeDialog();
  }
});

async function init() {
  try {
    const res = await fetch(DATA_URL, { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    state.rawBySubject = await res.json();
    state.subjects = buildSets(state.rawBySubject);
    render();
  } catch (err) {
    const box = document.createElement("div");
    box.className = "notice-box";
    const msg = err instanceof Error ? err.message : String(err);
    box.textContent = `Failed to load pyqs_by_subject.json (${msg}). Serve this folder over HTTP (for example, python -m http.server) rather than opening file://.`;
    els.viewContainer.replaceChildren(box);
  }
}

init();