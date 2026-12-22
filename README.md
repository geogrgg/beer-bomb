# Beer Bomb

A party game at https://beerbomb.maisonpihelpuu.fr. Everyone joins with a four-letter code on their own phone. Beat the challenge to throw the bomb to someone else before the hidden timer runs out. It also works on one phone passed around.

- `site/cards.js`: every question and challenge, and the after-boom rules
- `site/engine.js`: the rules, twists and fuse lengths, shared by the page and the server
- `site/app.js`: the screens, sounds and phone games
- `src/worker.js`: online games. Each code is a Durable Object that keeps the fuse secret and deletes itself after an hour with nobody connected

## Running and publishing

Run it locally with `npx wrangler dev`. Every push to `main` is published by Cloudflare. There is no build step.
