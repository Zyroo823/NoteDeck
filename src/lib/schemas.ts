import { z } from "zod";
import { MIN_PRACTICE_QUESTIONS } from "./quizFormat";

export const matchStartSchema = z.strictObject({ setId: z.string().min(1).max(256) });
export const matchFinishSchema = z.strictObject({ moves: z.array(z.strictObject({ a: z.uuid(), b: z.uuid() })).max(60) });

// Skip generated validators in the browser so validation works under the production CSP.
if (typeof window !== "undefined") z.config({ jitless: true });

const newPassword = z.string().min(8, "Password must be at least 8 characters").max(72, "Password is too long");

export const signupSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(60, "Name is too long"),
  email: z.string().trim().email("Enter a valid email address")
    .refine((email) => !email.toLowerCase().endsWith("@gmai.com"), "Did you mean @gmail.com? Check your email address."),
  password: newPassword,
  acceptTerms: z.literal(true, "You must agree to the Terms of Service to create an account."),
});

export const setPasswordSchema = z.object({ password: newPassword });

export const accountDeletionSchema = z.object({
  email: z.string().trim().email("Enter your account email to confirm deletion."),
  password: z.string().max(72).optional(),
});

export const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid email address"),
  password: z.string().min(1, "Password is required"),
});

export const profileUpdateSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(60, "Name is too long"),
});

export const settingsProfileUpdateSchema = z.strictObject({
  name: z.string()
    .transform((name) => name.replace(/[\u061C\u180E\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/gu, "")
      .replace(/\s/gu, " ").replace(/\p{Cc}/gu, "").replace(/ +/g, " ").trim())
    .pipe(z.string().min(2, "Enter at least 2 characters.").max(60, "Enter no more than 60 characters.")),
});

export const generationLanguageLabels = {
  source: "Same as the source",
  en: "English",
  fil: "Filipino",
  es: "Spanish",
  fr: "French",
  de: "German",
  ja: "Japanese",
  ko: "Korean",
  zh: "Mandarin Chinese",
} as const;

export const generationPreferencesSchema = z.strictObject({
  generationLanguage: z.enum(Object.keys(generationLanguageLabels) as (keyof typeof generationLanguageLabels)[]),
  generationDifficulty: z.enum(["easy", "medium", "hard"]),
});

export type GenerationPreferences = z.infer<typeof generationPreferencesSchema>;
export const quizQuestionCountSchema = z.number().int().min(MIN_PRACTICE_QUESTIONS);

export const accountSettingsSchema = z.strictObject({
  theme: z.enum(["system", "light", "dark"]),
  reduceMotion: z.boolean(),
  textSize: z.enum(["normal", "large"]),
  dailyStudyGoal: z.number().int().min(5).max(200),
  flashcardShuffle: z.boolean(),
  flashcardFirstSide: z.enum(["term", "definition"]),
  quizQuestionCount: quizQuestionCountSchema,
  quizTimer: z.boolean(),
  ...generationPreferencesSchema.shape,
});

export type AccountSettings = z.infer<typeof accountSettingsSchema>;
export const defaultAccountSettings: Readonly<AccountSettings> = {
  theme: "dark",
  reduceMotion: false,
  textSize: "normal",
  dailyStudyGoal: 20,
  flashcardShuffle: false,
  flashcardFirstSide: "term",
  quizQuestionCount: 10,
  quizTimer: false,
  generationLanguage: "source",
  generationDifficulty: "medium",
};

export const accountSettingsPatchSchema = accountSettingsSchema.partial()
  .refine((patch) => Object.values(patch).some((value) => value !== undefined), "Change at least one setting.");

export function resolveAccountSettings(saved?: Partial<AccountSettings>): AccountSettings {
  const settings = { ...defaultAccountSettings, ...saved };
  const count = settings.quizQuestionCount;
  return { ...settings, quizQuestionCount: quizQuestionCountSchema.safeParse(count).success
    ? count : defaultAccountSettings.quizQuestionCount };
}

export const cardInputSchema = z.object({
  term: z.string().trim().min(1, "Term is required").max(300, "Term is too long"),
  definition: z.string().trim().min(1, "Definition is required"),
  sourceGroup: z.number().int().nonnegative().optional(),
});

export const studySetInputSchema = z.object({
  title: z.string().trim().min(1, "Set title is required").max(160, "Set title is too long"),
  cards: z.array(cardInputSchema).min(1, "Add at least one flashcard"),
});

export const folderNameSchema = z.string().trim().min(1, "Enter a folder name.").max(80, "Use 80 characters or fewer.");

export const studyGroupNameSchema = z.object({
  name: z.string().trim().min(2, "Enter a group name with at least 2 characters.").max(60, "Use 60 characters or fewer."),
});

export const studyGroupInviteSchema = z.object({
  code: z.string().trim().max(40).transform((code) => code.replace(/[\s-]/g, "").toUpperCase())
    .refine((code) => /^[0-9A-F]{16}$/.test(code), "Enter the 16-character invite code."),
});

export const folderItemInputSchema = z.object({
  kind: z.enum(["set", "guide"]),
  id: z.string().min(1),
  add: z.boolean(),
});

export const studyGuideConceptSchema = z.object({
  heading: z.string().trim().min(1, "Heading is required").max(160, "Heading is too long"),
  bullets: z.array(z.string().trim().min(1).max(600)).min(1, "Add at least one bullet point"),
});

export const studyGuideContentSchema = z.object({
  summary: z.string().trim().min(1, "Summary is required").max(5000, "Summary is too long"),
  key_concepts: z.array(studyGuideConceptSchema).min(1, "Add at least one key concept"),
  important_terms: z.array(z.string().trim().min(1).max(300)),
});

export const updateGuideSchema = z.object({
  title: z.string().trim().min(1, "Guide title is required").max(160, "Title is too long"),
  content: studyGuideContentSchema,
});

const skippedCardReason = z.enum(["empty term", "empty definition", "placeholder definition", "definition repeats term", "exact duplicate", "no source explanation", "unverified source concept"]);
export type SkippedCardReason = z.infer<typeof skippedCardReason>;

const coverageSchema = z.object({
  totalCards: z.number().int().nonnegative(),
  returnedCards: z.number().int().nonnegative().optional(),
  recoveredFromSource: z.number().int().nonnegative().optional(),
  skippedWithoutDefinition: z.number().int().nonnegative().optional(),
  skippedDuplicates: z.number().int().nonnegative().optional(),
  possibleDuplicates: z.array(z.tuple([z.string(), z.string()])).max(10).optional(),
  files: z.array(z.object({
    name: z.string(),
    kind: z.enum(["page", "slide", "section"]),
    count: z.number().int().positive(),
    groups: z.array(z.object({
      id: z.number().int().nonnegative(),
      topic: z.string(),
      from: z.number().int().positive(),
      to: z.number().int().positive(),
      cards: z.number().int().nonnegative(),
    })),
    noCards: z.array(z.number().int().positive()),
    duplicatesOnly: z.array(z.number().int().positive()),
    skipped: z.array(z.object({
      unit: z.number().int().positive(),
      term: z.string(),
      definition: z.string().optional(),
      reason: skippedCardReason,
    })).optional(),
  })),
});

export const aiGenerationOutputSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(160),
  cards: z.array(cardInputSchema).min(1, "At least one card is required"),
  study_guide: studyGuideContentSchema,
  coverage: coverageSchema.optional(),
});

export const NOTIFICATION_INBOX_LIMIT = 30;

export const markNotificationsReadSchema = z.object({
  ids: z.array(z.string().min(1).max(256)).min(1).max(NOTIFICATION_INBOX_LIMIT),
});

export const MAX_CHAT_QUESTION_CHARS = 1000;

export const studyChatInputSchema = z.object({
  requestId: z.uuid(),
  question: z.string().trim().min(1, "Enter a question.").max(MAX_CHAT_QUESTION_CHARS, "Use 1,000 characters or fewer."),
});

export const pastedTextSchema = z.object({
  text: z
    .string()
    .trim()
    .min(30, "Paste at least 30 characters of notes so AI has enough material")
    .max(50000, "Pasted text exceeds the 50,000 character limit"),
});

export const saveGeneratedResultSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(160),
  cards: z.array(cardInputSchema).min(1, "Keep at least one flashcard").optional(),
  study_guide: studyGuideContentSchema,
});

export type SignupInput = z.infer<typeof signupSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type ProfileUpdateInput = z.infer<typeof profileUpdateSchema>;
export type CardInput = z.infer<typeof cardInputSchema>;
export type StudySetInput = z.infer<typeof studySetInputSchema>;
export type StudyGuideConcept = z.infer<typeof studyGuideConceptSchema>;
export type StudyGuideContent = z.infer<typeof studyGuideContentSchema>;
export type UpdateGuideInput = z.infer<typeof updateGuideSchema>;
export type AiGenerationOutput = z.infer<typeof aiGenerationOutputSchema>;
export type StudyCoverage = z.infer<typeof coverageSchema>;
export type SaveGeneratedResultInput = z.infer<typeof saveGeneratedResultSchema>;
