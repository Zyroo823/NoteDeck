# Campus Line assets

| File | Source | Processing |
| --- | --- | --- |
| Campus scenery, vehicles and runner | Original Canvas 2D illustration drawn in `campusBackdrop.ts`, `courseCanvas.ts` and `student.ts`. The supplied `campus-line-storyboard.png` guided the palette, silhouettes and architecture. | Section backgrounds and the shuttle nose are cached. The runner uses reusable vector paths. No storyboard pixels, third-party textures or generated images are shipped in the course. |
| `public/campus-line.webp` | Captured directly from the Library Walk checkpoint canvas in `dev/sprint.html` in local Chrome. No image-generation prompt. | 768 × 432 opaque WebP at quality 0.86, 40,262 bytes. Lazy-loaded on Games and the ready screen. |
