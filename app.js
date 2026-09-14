// --- App State ---
let quizData = null;
let currentSubject = '';
let currentTopicIndex = -1;
let currentQuestions = [];
let currentQuestionIndex = 0;

// Safely load progress from Local Storage
let userProgress = {};
try {
    userProgress = JSON.parse(localStorage.getItem('gkgsProgress')) || {};
} catch (e) {
    console.warn("Local storage is disabled or unavailable. Progress won't be saved.");
}

// --- DOM Elements ---
const views = {
    main: document.getElementById('main-menu-view'),
    sub: document.getElementById('sub-menu-view'),
    quiz: document.getElementById('quiz-view')
};

const subjectsGrid = document.getElementById('subjects-grid');
const topicsGrid = document.getElementById('topics-grid');
const subjectTitle = document.getElementById('subject-title');

const questionText = document.getElementById('question-text');
const optionsContainer = document.getElementById('options-container');
const factsContainer = document.getElementById('facts-container');
const factsList = document.getElementById('facts-list');
const prevBtn = document.getElementById('prev-btn');
const nextBtn = document.getElementById('next-btn');
const progressText = document.getElementById('progress-text');
const progressBarFill = document.getElementById('progress-bar-fill');

// --- Initialization ---
async function initApp() {
    try {
        const response = await fetch('gkgs_data.json');
        if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
        quizData = await response.json();
        renderMainMenu();
    } catch (error) {
        console.error("Error loading quiz data:", error);
        subjectsGrid.innerHTML = `
            <div style="grid-column: 1 / -1; color: #ef4444; padding: 20px; text-align: center; border: 2px dashed #ef4444; border-radius: 8px;">
                <strong>Failed to load gkgs_data.json</strong><br><br>
                Make sure you are running this through a local web server (like VS Code Live Server) and that the JSON file is in the same folder.
            </div>`;
    }
}

// --- View Navigation ---
function switchView(viewName) {
    Object.values(views).forEach(view => view.classList.remove('active'));
    views[viewName].classList.add('active');
    window.scrollTo({ top: 0, behavior: 'smooth' }); // Reset scroll position for mobile UX
}

// --- Progress Helpers ---
function saveProgress() {
    try {
        localStorage.setItem('gkgsProgress', JSON.stringify(userProgress));
    } catch (e) {
        // Ignore errors if local storage is blocked
    }
}

function getProgressStats(topicId, totalQuestions) {
    const prog = userProgress[topicId] || { answers: {} };
    const answered = Object.keys(prog.answers).length;
    return {
        answered,
        total: totalQuestions,
        percent: totalQuestions > 0 ? (answered / totalQuestions) * 100 : 0,
        completed: answered === totalQuestions && totalQuestions > 0,
        answers: prog.answers
    };
}

function generateProgressBarHTML(percent, completed) {
    const fillClass = completed ? 'card-progress-fill completed' : 'card-progress-fill';
    return `
        <div class="card-progress-container">
            <div class="${fillClass}" style="width: ${percent}%"></div>
        </div>
    `;
}

// --- Main Menu (Subjects) ---
function renderMainMenu() {
    switchView('main');
    subjectsGrid.innerHTML = '';
    
    // quizData keys are subjects (e.g. "Economics", "Polity")
    const subjects = Object.keys(quizData);
    
    subjects.forEach(subjectName => {
        const topics = quizData[subjectName];
        let subjectAnswered = 0;
        let subjectTotal = 0;
        
        // Tally up total and answered questions across all topics in this subject
        topics.forEach((topic, index) => {
            const topicId = `${subjectName}_${index}`;
            const totalQ = topic.questions.length;
            subjectTotal += totalQ;
            subjectAnswered += getProgressStats(topicId, totalQ).answered;
        });

        const percent = subjectTotal > 0 ? (subjectAnswered / subjectTotal) * 100 : 0;
        const completed = subjectAnswered === subjectTotal && subjectTotal > 0;

        const card = document.createElement('div');
        card.className = 'menu-card';
        card.innerHTML = `
            <h3>${subjectName}</h3>
            <p style="font-size: 0.85rem; margin-top: 5px;">${subjectAnswered} / ${subjectTotal} Completed</p>
            ${generateProgressBarHTML(percent, completed)}
        `;
        card.onclick = () => renderSubMenu(subjectName);
        subjectsGrid.appendChild(card);
    });
}

// --- Sub Menu (Topics) ---
function renderSubMenu(subjectName) {
    currentSubject = subjectName;
    switchView('sub');
    subjectTitle.innerText = subjectName;
    topicsGrid.innerHTML = '';
    
    const topics = quizData[subjectName];
    
    topics.forEach((topic, index) => {
        const topicId = `${subjectName}_${index}`;
        const questionsArr = topic.questions;
        const totalQ = questionsArr.length;
        const stats = getProgressStats(topicId, totalQ);
        
        const card = document.createElement('div');
        card.className = 'menu-card';
        card.innerHTML = `
            <h3 style="font-size: 1.05rem;">${topic.topic_name}</h3>
            <p style="font-size: 0.85rem; margin-top: 10px;">${stats.answered} / ${stats.total} Questions</p>
            ${generateProgressBarHTML(stats.percent, stats.completed)}
        `;
        card.onclick = () => startQuiz(topicId, questionsArr, index);
        topicsGrid.appendChild(card);
    });
}

// --- Quiz Logic ---
function startQuiz(topicId, questionsArr, tIndex) {
    currentTopicIndex = tIndex;
    currentQuestions = questionsArr;
    currentQuestionIndex = 0;
    
    if (!userProgress[topicId]) {
        userProgress[topicId] = { answers: {} };
    }
    
    switchView('quiz');
    updateQuizHeader(topicId);
    renderQuestion();
}

function updateQuizHeader(topicId) {
    const stats = getProgressStats(topicId, currentQuestions.length);
    progressText.innerText = `${stats.answered} / ${stats.total}`;
    progressBarFill.style.width = `${stats.percent}%`;
    
    if (stats.completed) {
        progressBarFill.classList.add('completed');
    } else {
        progressBarFill.classList.remove('completed');
    }
}

// Helper: robustly extract the correct option letter from formats like "(B) - Adam Smith"
function extractCorrectKey(answerStr) {
    // Look for a letter inside parentheses first: "(B)"
    const match = answerStr.match(/\(([A-Za-z])\)/);
    if (match) return match[1].toUpperCase();
    
    // Fallback: just grab the very first alphabetical character in the string
    const fallbackMatch = answerStr.match(/[A-Za-z]/);
    return fallbackMatch ? fallbackMatch[0].toUpperCase() : 'A';
}

function renderQuestion() {
    const q = currentQuestions[currentQuestionIndex];
    const topicId = `${currentSubject}_${currentTopicIndex}`;
    
    questionText.innerText = `Q${currentQuestionIndex + 1}. ${q.question_text}`;
    optionsContainer.innerHTML = '';

    const answersState = userProgress[topicId].answers;
    const previouslyAnsweredKey = answersState[currentQuestionIndex];
    const isAnswered = previouslyAnsweredKey !== undefined;

    const actualCorrectKey = extractCorrectKey(q.answer);

    // Render options dynamically
    for (const [key, text] of Object.entries(q.options)) {
        const uppercaseKey = key.toUpperCase();
        const btn = document.createElement('button');
        btn.className = 'option-btn';
        btn.innerText = `${uppercaseKey}. ${text}`;
        
        if (isAnswered) {
            btn.disabled = true;
            if (uppercaseKey === actualCorrectKey) {
                btn.classList.add('correct'); // Correct is always green
            } else if (uppercaseKey === previouslyAnsweredKey && uppercaseKey !== actualCorrectKey) {
                btn.classList.add('wrong'); // Picked wrong, show red
            }
        } else {
            btn.onclick = () => handleOptionClick(uppercaseKey, actualCorrectKey, topicId);
        }
        
        optionsContainer.appendChild(btn);
    }

    // Toggle Facts display
    if (isAnswered && q.facts && q.facts.length > 0) {
        factsContainer.style.display = 'block';
        factsList.innerHTML = q.facts.map(fact => `<li>${fact}</li>`).join('');
    } else {
        factsContainer.style.display = 'none';
    }

    // Button states
    prevBtn.disabled = currentQuestionIndex === 0;
    nextBtn.disabled = currentQuestionIndex === currentQuestions.length - 1;
    
    // Auto-scroll to top when a new question loads
    if (!isAnswered) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }
}

function handleOptionClick(selectedKey, correctKey, topicId) {
    // Record answer
    userProgress[topicId].answers[currentQuestionIndex] = selectedKey;
    saveProgress();
    updateQuizHeader(topicId);

    // Re-render to show colors, lock buttons, and reveal facts
    renderQuestion();
    
    // Smooth scroll down to facts after answering
    setTimeout(() => {
        factsContainer.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 100);
}

// --- Event Listeners ---
document.getElementById('return-to-main').addEventListener('click', renderMainMenu);
document.getElementById('return-to-sub').addEventListener('click', () => {
    renderSubMenu(currentSubject);
});

prevBtn.addEventListener('click', () => {
    if (currentQuestionIndex > 0) {
        currentQuestionIndex--;
        renderQuestion();
    }
});

nextBtn.addEventListener('click', () => {
    if (currentQuestionIndex < currentQuestions.length - 1) {
        currentQuestionIndex++;
        renderQuestion();
    }
});

// Boot the app
window.addEventListener('DOMContentLoaded', initApp);