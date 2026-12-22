# Beer Bomb

A pass-the-phone party game. Answer the question, tap, and pass the phone before the hidden timer runs out.

- The whole game is `site/index.html`. There is no build step and nothing to install.
- Questions are in `PACKS`, near the top of the script.
- Fuse lengths (in seconds) are in `FUSES`.

## Publishing

In Cloudflare, connect this repository under Workers & Pages → Create → Import a repository.
Keep the deploy command `npx wrangler deploy` and leave the build command empty.
After that, every push to `main` publishes to https://beerbomb.maisonpihelpuu.fr, the address set in `wrangler.jsonc`.
