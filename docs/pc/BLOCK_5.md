# Block 5: Home, stats and Replay

## What was done
- Home logic ported byte-for-byte from Auden Web (`app/src/auden/home/`: composer, data, filter, settings, shelves, useLocalHome, LocalShelfView) and integrated into PC's HomePage (PC feed, skeleton and extension states kept).
- Top Picks (mobile 2.x): `topPicks.ts` (daily lists, date-seeded), `topPickCover.ts` (static Canvas2D covers), `TopPickShelf`, route `/toppick/:kind`.
- Replay logic (pure, tested): `app/src/auden/replay/{summary,rows,year,bestPart}.ts`. Replay Year runs 1 Dec to 30 Nov; banner season 1-31 Dec.
- Replay page `/replay` (Week | Month, period menu, hero cards, shelves with arrow buttons, sections, hour chart, Play/Shuffle), sidebar row, Home banner (season) or chip (outside).
- Replay Year story `/replay/year`: full-window overlay, scroll-snap cards, no auto-advance, summary card with PNG save.
- Liquid backdrop: GLSL port of the mobile AGSL shader, 270 px high canvas scaled by CSS, 30 fps cap, runs only while open, visible and focused; one static frame under reduced motion; CSS gradient fallback; no blur or backdrop-filter in the story.
- Strings in 18 languages (`replay.*`, `replay_year.*`, `top_picks.*`, `home_*`).
- Shots: `pnpm shots --replay-only` (home, home-chip, stats, stats-lower, replay-intro, replay-card-1/2, replay-summary at 1440x900 and 1100x720).

## Checks
Root typecheck clean; vitest 146 files / 1342 tests; build OK; shots assertions pass (WebGL rendered via SwiftShader).

## Differences from mobile
- No audio clips, mute, share video, Drive sync, save-as-playlist, milestones or genre toggles.
- Genres: PC has no ArtistFacts, so genre slides/pages are empty (`genresOf` is injectable).
- In a loop is daily (mobile hourly); random draws use mulberry32, so lists differ from the phone's; covers are our own static drawings.
- Likes = first page of the YouTube library; Deep cuts from the artist's top songs only; offline Top Picks mode not wired.
- Home settings UI not added; no DJ card.
- Summary card shows top 3 artists/songs.

## Unverified
- Real listening data, real YouTube feed, real GPU at 120 Hz (only SwiftShader measured), Electron.
- Top Picks arrow overflow (local-only picks never overflow in the fixture).
- Translations written by us need native review.
- Mobile ReplayYearModelTest contradicts the shipped planner in three cases; we ported the planner's behaviour. Product decision needed.

## Known defects left
Top songs "Time" column empty (no durations); "in june" lowercase (deliberate in monthWord); 1100x720 player bar overlaps Home shelf captions at rest.
