# Static hosting with Cloudflare Workers

The game page needs no server code; any static host can serve it. This
working directory can also hold ignored local ROMs and contains the Nintendo manuals.
Both editions ship the page, its images, source modules, styles and the ROM-free data package
from the [static build](../tools/build-web.mjs). Package files that only tools
read (`TOOLS_ONLY_ASSETS` in [serve-browser.mjs](../tools/serve-browser.mjs): the SNES
sound driver bytes, raw bytes, header, unreferenced scripts and fillers) are neither
served nor copied. Each output includes
`_headers` with the cross-origin isolation headers (COOP/COEP) that the
page needs for `SharedArrayBuffer`; without them the game runs with delayed
input and says so.

The game data stays copyrighted material of the original game. Keep any
hosted copy private: on Cloudflare, protect it with Cloudflare Access
(Zero Trust) and a policy that admits only your own account, and check that
the `workers.dev` address and preview addresses are covered too. An address
that is merely unlisted is still public.

## Cloudflare Workers

| Edition    | Build command               | Deployment command          | Address                                                            |
| ---------- | --------------------------- | --------------------------- | ------------------------------------------------------------------ |
| Production | `npm run build:web`         | `npm run deploy:production` | `https://shadowrun-snes.de`                                        |
| Preview    | `npm run build:web:preview` | `npm run deploy:preview`    | `https://<preview-name>-shadowrun.<account-subdomain>.workers.dev` |

[Production](../wrangler.jsonc) publishes `dist/production/` to the custom
domain. The domain must be in the Cloudflare account that manages the
`shadowrun` Worker. [Preview](../wrangler.preview.jsonc) uploads
`dist/preview/` through `wrangler preview` to an isolated Preview of that same
Worker. Wrangler uses the current branch as the Preview name. For a stable
shared link, use `npm run deploy:preview -- --name preview`. Cloudflare prints
the exact Preview and deployment URLs after upload. See [Worker Previews](https://developers.cloudflare.com/workers/previews/).

Keep both editions in the same GitHub repository. Connect the Worker to the
repository in Workers Builds, select `main` as the production branch, and set
the production deploy command to `npm run deploy:production`. Enable Preview
builds for non-production branches and set the Preview command to
`npm run deploy:preview`. Use the repository root and leave the separate build
command empty because the deployment commands build the correct edition. See
[Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/).

Both deployment commands also work from a local checkout with Wrangler
authenticated. The checkout needs Git LFS contents for the game data and, for
Preview, the twelve OGG files. If the build checkout has Git LFS pointer files,
hydrate it with `git lfs pull` before building. The build rejects pointers.

## Soundtrack edition boundary

The development server and Preview use the [Tribute soundtrack](TRIBUTE-SOUNDTRACK.md).
Preview includes the OGG files, soundtrack controls, artist credit, player,
cache, and the separate effects mix. Production removes the marked Preview HTML
and omits the associated assets and modules. Its build supplies the
[original-only adapters](../tools/web-production/) for the page, game worker
and worklet and uses the ordinary APU. The analog filter, profiles, and
original soundtrack credit are shared. Browser settings and local saves are
per origin. Use the existing save export and import to move a save between
the two domains.

The build adds two delivery optimizations to both output directories; the local
development page is unchanged:

- Cloudflare compresses JSON, JavaScript and HTML with Brotli, but not
  `image/bmp`. Each package BMP therefore also ships as `.bmp.gz`, about 0.29 MB
  instead of 1.38 MB for all twelve. The built page carries
  `<meta name="asset-encoding" content="bmp-gzip">`, so the
  [asset reader](../src/browser/asset-reader.mjs) fetches the `.gz` files and
  inflates them with `DecompressionStream`. When a host has already decoded the
  file in transit, the missing gzip magic bytes leave it as it is.
- The built page preloads the whole static import graph of `start.mjs`.
  The browser then fetches the modules in parallel
  instead of discovering one import level per round trip.

Startup measurements, the live Worker header check and the browser-side loading
optimizations are recorded in [STARTUP-PERFORMANCE.md](STARTUP-PERFORMANCE.md).
The development server's `no-store` header is local; Workers Static Assets use
their own revalidating cache policy. The current unversioned deployment keeps
that policy to avoid long-lived stale copies after updates.
