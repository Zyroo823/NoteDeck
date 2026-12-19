import type { LearningVideo, LearningVideoResults } from "../src/types/api";

const VIDEO_ID = /^[\w-]{11}$/;
const DAY_MS = 24 * 60 * 60 * 1000;

type YouTubeItem = {
  id: string;
  snippet?: { title?: string; channelTitle?: string; liveBroadcastContent?: string; thumbnails?: { medium?: { url?: string }; default?: { url?: string } } };
  status?: { privacyStatus?: string; embeddable?: boolean; madeForKids?: boolean };
  contentDetails?: { duration?: string; contentRating?: { ytRating?: string } };
};

export function youtubeAvailable() {
  return Boolean(process.env.YOUTUBE_API_KEY?.trim());
}

async function youtubeRequest<T>(endpoint: string, params: Record<string, string>, request: typeof fetch): Promise<T> {
  const key = process.env.YOUTUBE_API_KEY?.trim();
  if (!key) throw new Error("YouTube recommendations are currently unavailable.");
  const url = new URL(`https://www.googleapis.com/youtube/v3/${endpoint}`);
  url.search = new URLSearchParams({ ...params, key }).toString();
  const response = await request(url, { signal: AbortSignal.timeout(12_000) });
  if (!response.ok) throw new Error("YouTube search is temporarily unavailable. Try again later.");
  return await response.json() as T;
}

export async function findLearningVideos(query: string, request = fetch): Promise<LearningVideoResults> {
  const search = await youtubeRequest<{ items?: { id?: { videoId?: string } }[] }>("search", {
    part: "snippet", type: "video", q: query, maxResults: "10", safeSearch: "strict",
    videoEmbeddable: "true", videoSyndicated: "true", order: "relevance",
  }, request);
  const ids = [...new Set((search.items ?? []).map(item => item.id?.videoId).filter((id): id is string => Boolean(id && VIDEO_ID.test(id))))];
  const details = ids.length ? await youtubeRequest<{ items?: YouTubeItem[] }>("videos", {
    part: "snippet,status,contentDetails", id: ids.join(","),
  }, request) : { items: [] };
  const videos: LearningVideo[] = [];
  for (const id of ids) {
    const item = details.items?.find(video => video.id === id);
    const snippet = item?.snippet;
    if (!snippet?.title || !snippet.channelTitle || item?.status?.privacyStatus !== "public" ||
        snippet.liveBroadcastContent !== "none" || item.contentDetails?.contentRating?.ytRating === "ytAgeRestricted") continue;
    const thumbnail = snippet.thumbnails?.medium?.url ?? snippet.thumbnails?.default?.url ?? "";
    videos.push({ id, title: snippet.title, channel: snippet.channelTitle,
      thumbnail: /^https:\/\/i\.ytimg\.com\//.test(thumbnail) ? thumbnail : "",
      duration: item.contentDetails?.duration ?? "",
      embeddable: item.status.embeddable === true && item.status.madeForKids === false,
    });
    if (videos.length === 5) break;
  }
  return { query, videos, expiresAt: new Date(Date.now() + DAY_MS).toISOString() };
}
