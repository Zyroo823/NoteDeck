import { assessmentPointRewards, DAILY_STUDY_POINT_LIMIT } from "../lib/studyPointPolicy";

const { test, mock } = assessmentPointRewards;
export const studyPointsFaq = {
  question: "How do I earn Study Points?",
  answer: `Earn **Study Points** by finishing verified Tests and Mock Tests. A Test awards up to **${test.completion + test.accuracy + test.perfect} points** and a Mock Test up to **${mock.completion + mock.accuracy + mock.perfect} points**, based on your score. Retaking a Test or Mock Test for the same set and mode on the same day earns only the difference if you improve. In **Games → Match**, a correct pair starts a streak at 10 points. Consecutive matches earn 15, 20, 25, then 30 points each. A miss resets the streak. Sets with at least four cards can earn points, subject to the daily and per-set limits. You can earn up to **${DAILY_STUDY_POINT_LIMIT} points per day**, resetting at midnight UTC.

Open **Study profile** from your account menu to see your balances and point history. Use **available points** to buy avatars, covers, or frames. **Lifetime points** determine your level and stay the same when you spend.`,
};

export function answerStudyPointsFaq(question: string): string | undefined {
  const text = question.trim().replace(/[.!?]+$/, "").trim();
  const explicit = /\bstudy points?\b/i;
  const general = /^(?:how (?:can|do|could|to)\s+(?:(?:i|we|you|u)\s+)?(?:earn|get|gain|spend|use)\s+(?:more\s+)?points|how (?:do|does) points? work)$/i;
  return explicit.test(text) || general.test(text) ? studyPointsFaq.answer : undefined;
}

// Keep these facts aligned with the landing page FAQ, README and shipped features.
export const assistantFaq = [
  {
    question: "What is NoteDeck?",
    topic: /what is notedeck|what (?:can|does) notedeck|how does notedeck work/i,
    answer: "NoteDeck helps you turn class notes into flashcards, study guides, and practice quizzes. You can try samples on the home page. Sign in to create, organize, and save your own materials.",
  },
  {
    question: "How do I generate flashcards?",
    topic: /generat|(?:make|create|add).*(?:flashcards|set)/i,
    answer: "Sign in and select **Generate study materials**. Paste notes or upload a PDF or PowerPoint, then review and edit the draft flashcards and guide summary before saving. To build your own cards, choose **Create a flashcard set** and enter terms and definitions.",
  },
  {
    question: "What can I upload?",
    topic: /upload|file type|file limit|pdf|pptx|powerpoint|word document/i,
    answer: "Upload up to two PDF or PowerPoint (.pptx) files per request, up to 25 MB per file. NoteDeck reviews pages or slides in order, makes cards for explained concepts, and includes a source coverage report. For Word documents, paste the text or export to PDF. Pasted text must be 30 to 50,000 characters.",
  },
  {
    question: "How do I take a practice quiz?",
    topic: /practice|quiz|test mode/i,
    answer: "Open a set and choose **Test**, or use **Practice Test** in Your Library. Choose from one question up to the number of distinct flashcards with definitions, capped at 30. Practice questions use your current flashcards. **Mock Test** in the sidebar or mobile Menu gives you 50 very hard questions, one at a time. Choose Mixed, All Identification, or All Situational before you prepare the test. All Identification needs 10 distinct flashcard terms with definitions. Completed attempts appear in your study history.",
  },
  {
    question: "Where are my saved materials?",
    topic: /librar|folder|saved material|study guide|summary|summaries/i,
    answer: "Open **Library** to find your saved flashcard sets and study guides. A guide contains a summary, key concepts, and important terms. Use folders to organize related sets and guides.",
  },
  {
    question: "How do accounts and billing work?",
    topic: /account|password|bill|pricing|paid|payment|subscri|gmail|sign in|sign up/i,
    answer: "You can create an account with email and password or use **Continue with Gmail** when it is configured. NoteDeck is a project preview and currently has no paid plans or checkout. Settings lets you export or delete your account data.",
  },
  {
    question: "What is the difference between Ask AI and NoteDeck Assistant?",
    topic: /ask ai.*(?:assistant|difference|vs)|(?:assistant|difference|vs).*ask ai/i,
    answer: "**Ask AI** is the chat tab inside a flashcard set. It answers from that set's saved notes or cards, and its conversation is saved with the set. **NoteDeck Assistant** is available throughout the app. It answers NoteDeck questions and can also help with the set or guide you have open. Its conversation stays in the current page session.",
  },
  {
    question: "How do study groups work?",
    topic: /study group|invite code|join.*group/i,
    answer: "Open **Study groups** from the sidebar. Create a group and share its invite code privately, or use **Join with a code** to join a friend's group. The owner can open a **Group Mock Test** lobby. Join before it starts, submit by the shared deadline, and check the leaderboard after the round for rankings and bonus Study Points. Personal study materials stay in each member's library.",
  },
  {
    question: "What do the AI chat features use?",
    topic: /privacy|ask ai|assistant|my notes|data/i,
    answer: "The assistant can answer from the saved set or study guide you have open. Its conversation stays in the current page session. If you send a question while signed in, NoteDeck sends it, limited recent chat turns, and relevant material to Google Gemini. The separate **Ask AI** tab keeps its chat with the set.",
  },
  { ...studyPointsFaq, topic: /\bstudy points?\b/i },
] as const;

export const assistantKnowledge = `NoteDeck product knowledge and FAQ:
${assistantFaq.map(({ question, answer }) => `Q: ${question}\nA: ${answer}`).join("\n\n")}

TODO (owner): confirm supported countries, age policy, inactive-account retention, and public launch details. These are undecided. If asked, say you do not know.`;

export function answerGuestFaq(question: string): string {
  return answerStudyPointsFaq(question)
    ?? assistantFaq.find((entry) => entry.question.toLowerCase() === question.toLowerCase())?.answer
    ?? assistantFaq.find((entry) => entry.topic.test(question))?.answer
    ?? "I don't have an answer for that in the public FAQ. Try one of the suggested questions or sign in to ask about your study materials.";
}
