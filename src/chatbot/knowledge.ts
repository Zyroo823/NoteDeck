import { assessmentPointRewards, DAILY_STUDY_POINT_LIMIT } from "../lib/studyPointPolicy";

const { test, mock } = assessmentPointRewards;
export const studyPointsFaq = {
  question: "How do I earn Study Points?",
  answer: `Earn **Study Points** by finishing verified Tests and Mock Tests. A Test awards up to **${test.completion + test.accuracy + test.perfect} points** and a Mock Test up to **${mock.completion + mock.accuracy + mock.perfect} points**, based on your score. Retaking a Test or Mock Test for the same set and mode on the same day earns only the difference if you improve. In **Games → Match**, a correct pair starts a streak at 10 points. Consecutive matches earn 15, 20, 25, then 30 points each. A miss resets the streak. Match needs at least four cards to earn rewards. **Study Sprint** awards 3 points per distinct correctly answered prompt, up to 30 per verified round. Group Mock Tests can also award ranking bonuses. Rewards are subject to the daily and per-set limits. You can earn up to **${DAILY_STUDY_POINT_LIMIT} points per day**, resetting at midnight UTC.

Open **Study profile** from your account menu to see your balances and point history. Use **available points** to buy avatars, covers, or frames. **Lifetime points** determine your level and stay the same when you spend.`,
};

export function answerStudyPointsFaq(question: string): string | undefined {
  const text = question.trim().replace(/[.!?]+$/, "").trim();
  const explicit = /\bstudy points?\b/i;
  const general = /^(?:how (?:can|do|could|to)\s+(?:(?:i|we|you|u)\s+)?(?:earn|get|gain|spend|use)\s+(?:more\s+)?points|how (?:do|does) points? work)$/i;
  return explicit.test(text) || general.test(text) ? studyPointsFaq.answer : undefined;
}

const creatorFaq = {
  question: "Who created NoteDeck?",
  topic: /\bwho\s+(?:created|made|built|developed|founded|owns)\s+(?:notedeck|you|(?:this|the) (?:app|website|chatbot|system|platform))\b|\bwho(?:'s| is| was)\s+(?:your|notedeck's)\s+(?:creator|developer|founder|owner)\b|\b(?:creator|developer|founder|owner)\s+of\s+(?:notedeck|this app)\b|\bwho(?:'s| is| was)\s+(?:john mar aledon|zyroo823)\b/i,
  answer: "NoteDeck was created by **John Mar Aledon**, also known as **Zyroo823** on GitHub. NoteDeck is his study app project. Its AI generation and conversational assistant use Google Gemini. You can send project feedback through **Help and Feedback** in NoteDeck.",
};

// Keep these facts aligned with the actual UI and server features.
export const assistantFaq = [
  {
    question: "What is NoteDeck?",
    topic: /what is notedeck|what (?:can|does) notedeck|how does notedeck work/i,
    answer: "NoteDeck is a study app for turning class notes into flashcards, study guides, and quizzes. You can organize your library, customize Practice and Mock Tests, play Match and Study Sprint, earn Study Points, personalize your profile, join study groups with chat and shared mock exams, and discover, like or save publicly published study sets. Try samples on the home page or sign in to use your own materials.",
  },
  creatorFaq,
  {
    question: "How do I generate flashcards?",
    topic: /(?:generat(?:e|ing)|make|create|add).*(?:flashcards|study materials|study guide|study set|flashcard set)|generate with ai/i,
    answer: "Sign in and select **Generate study materials** or **Generate with AI**. Paste notes or upload a PDF, PowerPoint, or Word document. Choose the output language and flashcard difficulty, review and edit the generated draft flashcards and study guide summary, then save. The source coverage report helps you review which topics were covered. You can also choose **Create a flashcard set** and enter your own terms and definitions.",
  },
  {
    question: "What can I upload?",
    topic: /file type|file limit|pdf|pptx|docx|powerpoint|word document|upload (?:a |my |your )?(?:file|notes|document)|google drive|lecture (?:audio|recording)/i,
    answer: "Upload up to two PDF, PowerPoint (.pptx), or Word (.docx) files per request, up to 25 MB per file. NoteDeck reviews pages, slides, or sections in order, makes cards for explained concepts, and includes a source coverage report. Pasted text must be 30 to 50,000 characters. Google Drive import and lecture audio recording are currently unavailable.",
  },
  {
    question: "How do I change my profile picture?",
    topic: /profile (?:photo|picture|image|pic)|upload (?:an? |my )?(?:photo|image|picture|avatar)/i,
    answer: "Open **Study profile** or **Settings → Profile**, select **Upload photo**, crop or zoom the preview, and select **Save photo**. JPG, PNG and WebP images up to 5 MB are supported. You can remove a photo later. Profile photos are visible to your study group members and may appear on your public profile; account emails are excluded from public discovery. The upload requires configured profile photo storage.",
  },
  {
    question: "How do I mute group message notifications?",
    topic: /notification|mute (?:group|chat|message)|message pop.?up/i,
    answer: "When a group member sends a message while you are elsewhere in NoteDeck, a message pop-up can appear. Select the pop-up to open that chat, or dismiss it. To turn off these pop-ups, open **Settings → Notifications** and enable **Mute group message notifications**. Your choice is saved to your account. The Notifications page also shows study-related updates such as completed generations and attempts.",
  },
  {
    question: "How do I chat in a group?",
    topic: /group chat|chat (?:in|with) (?:a |my |the )?(?:study )?group|chat message|reaction|reply to|pin(?:ned)? messages?|edit (?:my |a |a group )?message|delete (?:my |a |a group )?message/i,
    answer: "Open **Study groups**, select a group, then select **Chat**. Only members can read and send messages. Hover over a message on desktop or press and hold on mobile to open its actions. You can reply with a quoted message, react with emoji, copy, or report someone else's message. Select Edit to change your own message or Delete to remove it. Group owners can pin up to three messages and remove messages from the group. Edited messages show an edited label; typing indicators let members know someone is composing a message.",
  },
  {
    question: "How do study groups work?",
    topic: /study group|invite code|join.*group|group mock/i,
    answer: "Open **Study groups** from the sidebar or mobile Menu. Create a group and share its invite code privately, or use **Join with a code** to join a friend's group. The owner can open a **Group Mock Test** lobby. Join before it starts, submit by the shared deadline, and check the group leaderboard after the round for rankings and bonus Study Points. Members can leave, and the owner can reset invitations or delete the group. Personal study materials remain in each member's library.",
  },
  {
    question: "How do I publish or unpublish a study set?",
    topic: /\b(?:publish|unpublish)\b|make.*(?:set|test).*(?:public|private)|visibility/i,
    answer: "Your materials are private by default. Open a flashcard set, Practice Test or prepared Mock Test and select **Publish**. Choose **Public** and confirm. You can add a description and up to eight tags. Each material type has its own visibility, so publishing flashcards does not automatically publish its tests. Other signed-in users can find and view published material. To remove it from public discovery, use Publish again and choose **Private**. Only publish content you have permission to share.",
  },
  {
    question: "How do I save another user's published set?",
    topic: /save.*(?:public|published|someone|another|other|copy|their|friend)|(?:copy|duplicate).*set|save to (?:my |your )?library/i,
    answer: "Find a published flashcard set, Practice Test or Mock Test in Search or on the Leaderboard. Open its public page and select **Save to my library**. NoteDeck creates an independent private copy with credit to the original creator. Edits to your copy leave the original unchanged. If you already saved the material, its public page shows **Already in your library** and **Open copy**. Duplicate saves do not create another copy.",
  },
  {
    question: "How do I report public study material?",
    topic: /report.*(?:set|material|content|profile|user)|report.*(?:spam|copyright|misleading)|moderation|admin view/i,
    answer: "On a public study material or profile page, open **More options → Report**, select a reason, optionally explain the issue, and submit. Reports are private and visible to NoteDeck administrators, who can dismiss them or unpublish reported material where appropriate. Regular users cannot open the administrator view. Group chat also has a message-report action.",
  },
  {
    question: "How do likes and the Leaderboard work?",
    topic: /\blikes?\b|leaderboard|top creators|rank(?:ing|ed)? (?:sets|creators)/i,
    answer: "Give another user's public flashcards, Practice Test or Mock Test a star using the **Like** button. Selecting it again removes your like. Each account can like a material once, and you cannot like your own sets. Open **Leaderboard** to browse the most-liked materials or top creators. Choose All, a specific material type, or Top creators, and filter by This week, This month or All time. Rankings are based on likes received in that period.",
  },
  {
    question: "How do I find public sets and users?",
    topic: /search|discover|find.*(?:public|published|other|user|creator|set)|public profile/i,
    answer: "Use the search bar on desktop or **Search** in the mobile navigation. Search your library or discover public flashcards, Practice Tests, Mock Tests and users by title, tags or display name. Filters help you find the type you want. Public results include only published material and public profile information; other users' private sets and account emails stay private.",
  },
  {
    question: "How do I use Mock Test feedback and sound?",
    topic: /mock test|answer feedback|correct answer|lofi|lo-fi|sound settings|background (?:music|sound)|rainy night|coffee shop|study beats|sunset chill/i,
    answer: "Open **Mock Test** from the sidebar or mobile Menu, choose a set, then choose Mixed, All Identification or All Situational. Each Mock Test has 50 very hard multiple-choice questions, shown one at a time. All Identification needs at least 10 distinct terms with definitions when generating the bank. In the options, turn on **Show answer feedback** to see Correct or Wrong after submitting each answer and the right answer if you were wrong. Choose a Sound track (Off, Rainy Night, Coffee Shop, Study Beats or Sunset Chill). During the test use the speaker button for sound settings, volume or mute. The feedback and track preferences are remembered in your browser.",
  },
  {
    question: "How do I take a practice quiz?",
    topic: /practice|quiz|test mode|custom (?:test|mix)|question (?:type|mix)|multiple.choice|true.or.false|identification/i,
    answer: "Open a set and choose **Test**, or use **Practice Test** in Your Library. For your own flashcards, Practice Test supports All Multiple Choice, All Identification (written answers), All True or False and **Custom question mix**. Enter the number of each question type in a custom mix. You can use up to one question per complete flashcard. A saved public Practice Test copy may have a preprepared question bank. Practice questions are presented in a scrolling test, while Mock Tests use a separate one-question-at-a-time format. Completed attempts appear in study history.",
  },
  {
    question: "What games can I play?",
    topic: /\bgames?\b|\bmatch\b|study sprint|campus line/i,
    answer: "Open **Games** from the sidebar or mobile Menu. Choose **Match** to pair up to six terms with their definitions, or **Study Sprint** to run the Campus Line, switch tracks, jump hurdles, slide under gantries and answer study questions. Choose an eligible set with at least three playable term-definition pairs. Verified rounds can earn Study Points subject to the game's reward and daily limits.",
  },
  {
    question: "How do I watch learning videos?",
    topic: /learning video|youtube|watch.*video|video recommendations/i,
    answer: "Open a flashcard set and select **Videos**. Review or edit the topic, then select **Find videos** to get related YouTube recommendations if enabled. You can play supported videos in NoteDeck or open Search on YouTube when in-app recommendations are unavailable. The search topic is sent to YouTube, so leave out personal information.",
  },
  {
    question: "How do I customize my study profile?",
    topic: /study profile|reward shop|cosmetic|avatar|cover|frame|lifetime points|level/i,
    answer: "Open **Study profile** from the header or account menu to see your level, available and lifetime Study Points, and point history. In the reward shop, preview avatars, profile covers and frames, purchase them with available Study Points, and equip the items you own. Spending points leaves your lifetime total and level intact. You can also upload your own profile photo.",
  },
  {
    question: "Where are my saved materials?",
    topic: /librar|folder|saved material|study guide|summary|summaries/i,
    answer: "Open **Your Library** to find your saved flashcard sets, study guides and saved public copies. A guide contains a summary, key concepts and important terms. Use **Folders → New folder** to organize related sets and guides. Open a flashcard set to review terms, edit cards, or use its Test and Videos tabs. The separate Activities section is marked Soon.",
  },
  {
    question: "How do I customize Settings?",
    topic: /settings|dark mode|light mode|theme|text size|reduced motion|study goal|study preferences|shuffle|output language|difficulty|timer/i,
    answer: "Open **Settings** from your profile menu. Appearance options include light, dark or system theme, text size and reduced motion. Study preferences include a daily card goal, flashcard shuffle, the first card side, quiz elapsed time, AI output language and generation difficulty. You can also edit your display name, manage your photo and notifications, set up a password if eligible, and export or delete account data.",
  },
  {
    question: "How do I navigate NoteDeck on mobile?",
    topic: /mobile (?:navigation|menu|app)|bottom (?:nav|navigation|menu|dock)|find.*(?:mobile|phone)/i,
    answer: "On a narrow screen, use the bottom navigation for **Home, Search, Create, Chatbot and Menu**. Menu opens the library, folders, Games, Study groups, Leaderboard and Mock Test. The navigation slides away while scrolling down and returns when scrolling stops. On desktop, these destinations are in the sidebar and header.",
  },
  {
    question: "How do accounts and billing work?",
    topic: /account|password|bill|pricing|paid|payment|subscri|gmail|sign in|sign up/i,
    answer: "You can create an account with email and password or use **Continue with Gmail** when it is configured. If you open a protected page while signed out, NoteDeck takes you to sign-in and returns you to the requested page afterward. NoteDeck is a project preview and currently has no paid plans or checkout. Settings lets you export or delete your account data.",
  },
  {
    question: "What do the AI chat features use?",
    topic: /privacy|assistant|my notes|data/i,
    answer: "Open **NoteDeck Assistant** using the floating button on desktop or **Chatbot** in the mobile navigation. Guests can ask about the public FAQ. Signed-in users can ask about NoteDeck and the saved set or guide they have open. Questions about the app do not need a study set. Conversation history stays in the current page session and resets when your account or material changes. For AI answers, NoteDeck sends the question, limited recent turns, and relevant material to Google Gemini. The assistant cannot read private materials from other accounts or directly change your settings, sets or messages.",
  },
  { ...studyPointsFaq, topic: /\bstudy points?\b/i },
] as const;

export const assistantKnowledge = `NoteDeck product knowledge and FAQ:
${assistantFaq.map(({ question, answer }) => `Q: ${question}\nA: ${answer}`).join("\n\n")}

Supported countries, minimum user age, inactive-account retention and public launch details have not been confirmed. Do not invent information about these, the developer's personal life, or unverified deployment status.`;

export function answerKnownProductFaq(question: string): string | undefined {
  const normalized = question.trim().replace(/[.!?]+$/, "").toLowerCase();
  return answerStudyPointsFaq(question)
    ?? (creatorFaq.topic.test(question) ? creatorFaq.answer : undefined)
    ?? assistantFaq.find(entry => entry.question.replace(/[.!?]+$/, "").toLowerCase() === normalized)?.answer;
}

export function answerGuestFaq(question: string): string {
  return answerKnownProductFaq(question)
    ?? assistantFaq.find((entry) => entry.topic.test(question))?.answer
    ?? "I don't have an answer for that in the public FAQ. Try one of the suggested questions or sign in to ask about your study materials.";
}
