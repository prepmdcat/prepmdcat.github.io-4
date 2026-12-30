const DAY_MS = 24 * 60 * 60 * 1000;

function timeValue(value) {
  if (value?.toMillis) return value.toMillis();
  if (value?.toDate) return value.toDate().getTime();
  if (value instanceof Date) return value.getTime();
  if (typeof value === "number") return value;
  const parsed = value ? new Date(value).getTime() : 0;
  return Number.isFinite(parsed) ? parsed : 0;
}

function questionTopic(question) {
  const subject = String(question.subject || "General").trim() || "General";
  const chapter = String(question.chapter || question.topic || "General").trim() || "General";
  return `${subject} · ${chapter}`;
}

function accuracy(stats) {
  return stats.attempted > 0 ? (stats.correct + 1) / (stats.attempted + 2) : 0.5;
}

/**
 * An explainable adaptive-practice selector.
 * It ranks due reviews and weak chapters first, gives unseen questions useful
 * exposure, and diversifies the selected set across topics.
 */
export function buildSmartPractice({ questions = [], attempts = [], limit = 12, subject = "all", now = Date.now() } = {}) {
  const maximum = Math.max(1, Math.min(30, Math.floor(Number(limit) || 12)));
  const wantedSubject = String(subject || "all").trim().toLowerCase();
  const validQuestions = questions.filter((item) =>
    item && item.id && String(item.question || "").trim()
    && Array.isArray(item.options) && item.options.length >= 2
    && item.options.every((option) => String(option || "").trim())
    && Number.isInteger(item.correctIndex)
    && item.correctIndex >= 0 && item.correctIndex < item.options.length
  ).filter((item) => wantedSubject === "all" || String(item.subject || "General").toLowerCase() === wantedSubject);

  const questionStats = new Map();
  const topicStats = new Map();
  const questionById = new Map(questions.filter((item) => item?.id).map((item) => [String(item.id), item]));
  const ensureStats = (map, key) => {
    if (!map.has(key)) map.set(key, { correct: 0, attempted: 0, lastSeen: 0, wrongCount: 0 });
    return map.get(key);
  };

  const chronologicalAttempts = [...attempts].sort((a, b) => timeValue(a.submittedAt || a.createdAt) - timeValue(b.submittedAt || b.createdAt));
  chronologicalAttempts.forEach((attempt) => {
    const submittedAt = timeValue(attempt.submittedAt || attempt.createdAt) || now;
    (Array.isArray(attempt.review) ? attempt.review : []).forEach((review) => {
      const id = String(review.questionId || review.id || "");
      if (!id) return;
      const qStats = ensureStats(questionStats, id);
      const sourceQuestion = questionById.get(id) || {};
      const topicKey = questionTopic({
        ...sourceQuestion,
        ...review,
        subject: review.subject || sourceQuestion.subject || "General",
        chapter: review.chapter || review.topic || sourceQuestion.chapter || sourceQuestion.topic || "General",
      });
      const tStats = ensureStats(topicStats, topicKey);
      const isAnswered = Number.isInteger(review.selectedIndex) || ["correct", "wrong"].includes(review.status);
      if (!isAnswered) return;
      const isCorrect = review.status === "correct"
        || (Number.isInteger(review.selectedIndex) && Number.isInteger(review.correctIndex) && review.selectedIndex === review.correctIndex);
      // Recent practice contributes slightly more, while old results still matter.
      const ageDays = Math.max(0, (now - submittedAt) / DAY_MS);
      const weight = Math.max(0.35, Math.exp(-ageDays / 45));
      qStats.attempted += weight;
      tStats.attempted += weight;
      if (isCorrect) {
        qStats.correct += weight;
        tStats.correct += weight;
      } else {
        qStats.wrongCount += 1;
        tStats.wrongCount += 1;
      }
      qStats.lastSeen = Math.max(qStats.lastSeen, submittedAt);
      tStats.lastSeen = Math.max(tStats.lastSeen, submittedAt);
    });
  });

  const topicInsights = [...topicStats.entries()].map(([topic, stats]) => ({
    topic,
    accuracy: Math.round(accuracy(stats) * 100),
    attempted: Math.round(stats.attempted),
    wrong: stats.wrongCount,
    lastSeen: stats.lastSeen,
  })).sort((a, b) => a.accuracy - b.accuracy || b.wrong - a.wrong || a.topic.localeCompare(b.topic));

  const scored = validQuestions.map((question) => {
    const qStats = questionStats.get(question.id) || { correct: 0, attempted: 0, lastSeen: 0, wrongCount: 0 };
    const topicKey = questionTopic(question);
    const tStats = topicStats.get(topicKey) || { correct: 0, attempted: 0, lastSeen: 0, wrongCount: 0 };
    const qAccuracy = accuracy(qStats);
    const tAccuracy = accuracy(tStats);
    const daysSinceSeen = qStats.lastSeen ? Math.max(0, (now - qStats.lastSeen) / DAY_MS) : Infinity;
    const intervalDays = qAccuracy < 0.60 ? 1 : qAccuracy < 0.75 ? 3 : qAccuracy < 0.90 ? 7 : 14;
    const overdue = qStats.lastSeen ? daysSinceSeen >= intervalDays : false;
    const dueBoost = !qStats.lastSeen ? 0.72 : overdue ? 1 : Math.max(0.18, daysSinceSeen / intervalDays * 0.45);
    const difficulty = String(question.difficulty || "medium").toLowerCase();
    const difficultyBoost = difficulty === "hard" ? 0.06 : difficulty === "easy" ? -0.025 : 0;
    const priority = Math.max(0, Math.min(1.5,
      (1 - tAccuracy) * 0.48 + (1 - qAccuracy) * 0.30 + dueBoost * 0.22 + difficultyBoost
    ));
    const reason = !qStats.lastSeen ? "New question" : overdue ? "Review due" : qAccuracy < 0.65 ? "Needs improvement" : tAccuracy < 0.70 ? "Weak topic" : "Reinforcement";
    return { ...question, _topic: topicKey, _priority: priority, _reason: reason, _topicAccuracy: Math.round(tAccuracy * 100), _questionAccuracy: Math.round(qAccuracy * 100), _lastSeen: qStats.lastSeen };
  });

  // Greedy topic balancing: avoid returning a practice set dominated by one chapter.
  const selected = [];
  const topicUse = new Map();
  const pool = [...scored];
  while (pool.length && selected.length < maximum) {
    let bestIndex = 0;
    let bestScore = -Infinity;
    pool.forEach((item, index) => {
      const diversityPenalty = (topicUse.get(item._topic) || 0) * 0.13;
      const score = item._priority - diversityPenalty;
      if (score > bestScore) {
        bestScore = score;
        bestIndex = index;
      }
    });
    const [chosen] = pool.splice(bestIndex, 1);
    selected.push(chosen);
    topicUse.set(chosen._topic, (topicUse.get(chosen._topic) || 0) + 1);
  }

  const questionsForPractice = selected.map(({ _topic, _priority, _reason, _topicAccuracy, _questionAccuracy, _lastSeen, ...question }) => question);
  const selectedTopics = [...new Set(selected.map((item) => item._topic))];
  return {
    questions: questionsForPractice,
    insights: {
      available: validQuestions.length,
      selected: questionsForPractice.length,
      topicCount: selectedTopics.length,
      weakTopics: topicInsights.slice(0, 5),
      newQuestions: selected.filter((item) => item._reason === "New question").length,
      dueReviews: selected.filter((item) => item._reason === "Review due").length,
      recommendations: selected.slice(0, 5).map((item) => ({ id: item.id, topic: item._topic, reason: item._reason, priority: Number(item._priority.toFixed(3)) })),
    },
  };
}

export function summarizePerformance(attempts = []) {
  const results = attempts.map((item) => ({ score: Number(item.score) || 0, total: Number(item.totalQuestions) || 0 }));
  const correct = results.reduce((sum, item) => sum + item.score, 0);
  const total = results.reduce((sum, item) => sum + item.total, 0);
  return {
    attempts: results.length,
    correct,
    total,
    accuracy: total ? Math.round((correct / total) * 100) : 0,
  };
}
