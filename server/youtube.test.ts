import assert from "node:assert/strict";
import test from "node:test";
import { findLearningVideos } from "./youtube";

test("YouTube recommendations use strict search and return at most five verified video references", async t => {
  const previousKey = process.env.YOUTUBE_API_KEY;
  process.env.YOUTUBE_API_KEY = "test-key";
  t.after(() => { if (previousKey === undefined) delete process.env.YOUTUBE_API_KEY; else process.env.YOUTUBE_API_KEY = previousKey; });
  const ids = Array.from({ length: 8 }, (_, index) => `video-id-${index}x`);
  let calls = 0;
  const mock: typeof fetch = async input => {
    const url = new URL(String(input));
    calls++;
    if (url.pathname.endsWith("/search")) {
      assert.equal(url.searchParams.get("q"), "Database keys");
      assert.equal(url.searchParams.get("safeSearch"), "strict");
      assert.equal(url.searchParams.get("videoEmbeddable"), "true");
      return Response.json({ items: [...ids, "malformed"].map(videoId => ({ id: { videoId } })) });
    }
    return Response.json({ items: ids.map((id, index) => ({ id,
      snippet: { title: `Lesson ${index}`, channelTitle: "Example", liveBroadcastContent: "none", thumbnails: { medium: { url: "https://i.ytimg.com/example.jpg" } } },
      status: { privacyStatus: index === 0 ? "private" : "public", embeddable: true, madeForKids: index === 1 },
      contentDetails: { duration: "PT10M", contentRating: index === 2 ? { ytRating: "ytAgeRestricted" } : {} },
    })) });
  };
  const result = await findLearningVideos("Database keys", mock);
  assert.equal(calls, 2);
  assert.equal(result.videos.length, 5);
  assert.equal(result.videos[0].id, ids[1]);
  assert.equal(result.videos[0].embeddable, false);
  assert(result.videos.slice(1).every(video => video.embeddable));
  assert(Date.parse(result.expiresAt) > Date.now());
});
