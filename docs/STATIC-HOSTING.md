# Private static hosting

The game page needs no server code; any static host can serve it. This
working directory can also hold ignored local ROMs and contains the Nintendo manuals, so never
publish the repository root. `npm run build:web` ([build-web.mjs](../tools/build-web.mjs))
copies only the files that the local server serves into `dist/`: the page, its
images, source modules, the shared [overlay stylesheet](../src/browser/overlays.css),
the data package (no ROM) and the twelve OGG files
of the [alternative soundtrack](TRIBUTE-SOUNDTRACK.md). It also writes
`dist/_headers` with the cross-origin isolation headers (COOP/COEP) that the
page needs for `SharedArrayBuffer`; without them the game runs with delayed
input and says so.

The game data stays copyrighted material of the original game. Keep any
hosted copy private: on Cloudflare, protect it with Cloudflare Access
(Zero Trust) and a policy that admits only your own account, and check that
the `workers.dev` address and preview addresses are covered too. An address
that is merely unlisted is still public.

## Cloudflare Workers

[wrangler.jsonc](../wrangler.jsonc) deploys `dist/` as static assets; its
`name` must equal the Worker's name in the dashboard.

- Build from Git: build command `npm run build:web`, deploy command
  `npx wrangler deploy`, root directory `/`. The data package lies in Git
  LFS; if the build host does not fetch LFS files, the build stops with
  "is a Git LFS pointer" instead of deploying a broken game.
- Deploy from this computer instead (no LFS question): `npm run build:web`,
  then `npx wrangler deploy`.

The build adds two delivery optimizations to `dist/` only; the local
development page is unchanged:

- Cloudflare compresses JSON, JavaScript and HTML with Brotli, but not
  `image/bmp`. Each package BMP therefore also ships as `.bmp.gz`, about 0.29 MB
  instead of 1.38 MB for all twelve. `dist/index.html` carries
  `<meta name="asset-encoding" content="bmp-gzip">`, so the
  [asset reader](../src/browser/asset-reader.mjs) fetches the `.gz` files and
  inflates them with `DecompressionStream`. When a host has already decoded the
  file in transit, the missing gzip magic bytes leave it as it is.
- `dist/index.html` preloads the whole static import graph of `start.mjs`, 178
  modules at the time of writing. The browser then fetches them in parallel
  instead of discovering one import level per round trip.

Startup measurements, the live Worker header check and the browser-side loading
optimizations are recorded in [STARTUP-PERFORMANCE.md](STARTUP-PERFORMANCE.md).
The development server's `no-store` header is local; Workers Static Assets use
their own revalidating cache policy. The current unversioned deployment keeps
that policy to avoid long-lived stale copies after updates.
