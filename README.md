# Mariner Viewer

![Viewer 0.3.0](https://img.shields.io/badge/Viewer-0.3.0-555) ![Mariner.js 0.7.1](https://img.shields.io/badge/Mariner.js-0.7.1-e03a2f) <!-- versions -->

A single script that shows a [Mariner](https://github.com/IORoot/mariner.js) diagram file on a web page, read-only. Visitors can pan, orbit, roll, zoom, select and collapse; the only way to change the diagram is to change the file.

## Get it

[Download `mariner-viewer.js`](https://github.com/IORoot/mariner-viewer/releases/latest/download/mariner-viewer.js) and put it on your site. It is the only file a site needs.

To build it yourself, with Node 22.18 or later, run `npm install`, then `npm run build`. This writes `dist/mariner-viewer.js` and prints its size.

## Use

```html
<script src="mariner-viewer.js"></script>

<mariner-viewer src="network.mariner"></mariner-viewer>
```

The script can go in the head or at the end of the body. Use as many viewers on a page as you like.

| Attribute | Meaning |
|---|---|
| `src` | Required. The URL of the diagram file; a relative one starts at the page. Change it to load another file. |
| `watch` | Optional. Read the file again every this many seconds. Without it the file is read once. |

A viewer is full width and 400px high. Size it with ordinary CSS:

```css
mariner-viewer { width: 600px; height: 70vh; }
```

A diagram too large for its viewer opens zoomed out to show all of it, unless its header saves a camera. "Reset view" goes back to how it opened.

## Activation

A diagram takes no input until a visitor clicks or taps it, so the wheel, trackpad or a swipe over it scrolls the page as usual. A small hint on the diagram says so. The activating click selects nothing; after it, the wheel zooms and drags move the view. A click or tap outside the diagram, or Escape, deactivates it.

A dropdown lists every renderer. It starts at the one the diagram is drawn with. Until the visitor chooses, the file's header decides; after that, the choice is kept when the file is re-read.

A fullscreen button fills the screen with the diagram, already active. There is no button if the browser cannot fullscreen an element.

## Watching the file

```html
<mariner-viewer src="network.mariner" watch="5"></mariner-viewer>
```

An open page then shows changes to the file without a reload. The next read starts 5 seconds after the last one has finished.

- Each read asks the server for the current file. If the text hasn't changed, nothing is redrawn.
- A change keeps the visitor's camera, collapsed Platforms and selection. A camera that is new or changed in the file's header applies.
- If the file is saved with a mistake, or can't be read, the last good diagram stays up with the error over it. It clears once the file is fixed.

## Web server

- **The page must come from a web server.** Browsers don't let a page opened from disk (`file://`) read files.
- **A `src` on another origin needs that server to allow it** with CORS (an `Access-Control-Allow-Origin` header).
- **The diagram file is trusted.** It can load icons from URLs, so only point `src` at files you control.

## Example and check

```sh
npm start       # serves example/ at http://127.0.0.1:8137 (build first; PORT changes the port)
npm run check   # builds, then loads the examples in headless Chrome
```

The check looks for Chrome in the Playwright cache and the usual places; set `CHROME` to use another. It does not judge whether a diagram looks right, and runs no other browser.

## Licences

The viewer is [MIT](LICENSE). The built script also contains, under their own licences, [mariner-js](https://github.com/IORoot/mariner.js), [three](https://github.com/mrdoob/three.js), [Effect](https://github.com/Effect-TS/effect) and [markdown-it](https://github.com/markdown-it/markdown-it) (MIT), [DOMPurify](https://github.com/cure53/DOMPurify) (Apache 2.0) and [elkjs](https://github.com/kieler/elkjs) (EPL 2.0, source at that link).
