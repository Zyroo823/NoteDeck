export const GROUP_CHAT_PAGE_SIZE = 50;
export const GROUP_MESSAGE_LIMIT = 1000;
export const GROUP_REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "😡"] as const;
export const GROUP_PIN_LIMIT = 3;
export const GROUP_TYPING_TTL = 8_000;
export type GroupReactionEmoji = typeof GROUP_REACTIONS[number];
