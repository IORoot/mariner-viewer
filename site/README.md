# Documentation site for Mariner Viewer

This branch holds only the documentation site, built with [VitePress](https://vitepress.dev). The viewer's code is on `main`. The two share no history, so do not merge one into the other.

The diagrams on the pages are drawn by the viewer itself, so keep a checkout of `main` beside this one, as `../mariner-viewer`, and build it with `npm run build`. `MARINER_VIEWER` says where it is if it is somewhere else.

| Command | Does |
|---|---|
| `npm ci` | Installs |
| `npm run viewer` | Copies the built viewer and its example diagrams into `public/`, and its `CHANGELOG.md` to `changelog.md` |
| `npm run dev` | Shows the site while you write |
| `npm run build` | Builds the site, and fails on a link to a missing page |

Every push to this branch builds the viewer from `main`, then builds the site and publishes it to <https://ioroot.github.io/mariner-viewer/>. A push to `main` does not. When the viewer changes, update the pages here, `architecture.md` included. The changelog page is `CHANGELOG.md` on `main`, as it was at the last push to this branch.
