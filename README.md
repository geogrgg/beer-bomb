# Beer Bomb

A pass-the-phone party game. Beat the challenge and pass the phone before the hidden timer runs out.

- The whole game is `site/index.html`. There is no build step and nothing to install.
- Challenges are in `PACKS`, phone games in `MINI`, twists in `TWIST_LIST` and the after-boom rules in `AFTER`.
- Fuse lengths (in seconds) are in `FUSES`.

## Publishing

In Cloudflare, connect this repository under Workers & Pages → Create → Import a repository.
Keep the deploy command `npx wrangler deploy` and leave the build command empty.
After that, every push to `main` publishes to https://beerbomb.maisonpihelpuu.fr, the address set in `wrangler.jsonc`.
