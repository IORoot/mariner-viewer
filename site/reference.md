# Reference

The script defines one element, `<mariner-viewer>`. Load the script once, in the head or at the end of the body, and use as many viewers as you like. A viewer added by a script draws itself too.

```html
<mariner-viewer src="network.mariner" watch="5"></mariner-viewer>
```

## Attributes

### `src` {#src}

Required. The URL of the diagram file. A relative URL starts at the page. Changing it loads the new file from scratch, and the visitor's camera and chosen renderer are not kept.

### `watch` {#watch}

Optional. The number of seconds to wait before reading the file again. Without it, or with anything that isn't a number above zero, the file is read once. See [Update a diagram without a reload](/watch).

## Size

A viewer is as wide as its container and 400px high. Change that with CSS:

```css
mariner-viewer { width: 600px; height: 70vh; }
```

The diagram is redrawn to fit when the size changes.

## Appearance

The renderer, the starting camera and the label settings come from the [header](https://ioroot.github.io/mariner-docs/syntax/header) of the diagram file. Without a saved camera, the viewer chooses the [opening view](/looking-around#opening-view).

## Security

The diagram file is trusted. It can load icons from any URL, so only point `src` at files you control.

## Removing a viewer

Taking a viewer off the page stops its reads and frees its graphics memory.

## What it does not do

- Edit diagrams. The Mariner [playground](https://ioroot.github.io/mariner-docs/playground/) does.
- Show [live values](https://ioroot.github.io/mariner-docs/live-data/).
- Draw diagram text written in the page. [`mariner-js`](https://ioroot.github.io/mariner-docs/quick-start/browser) does.

## Commands

Run these in a checkout of the [repository](https://github.com/IORoot/mariner-viewer).

| Command | Does |
|---|---|
| `npm run build` | Writes `dist/mariner-viewer.js` and prints its size |
| `npm start` | Serves the example page at `http://127.0.0.1:8137`. Build first. `PORT` changes the port |
| `npm run check` | Builds, then checks the example pages in headless Chrome. `CHROME` is the path of the browser to use |

## Licences

The viewer is [MIT](https://github.com/IORoot/mariner-viewer/blob/main/LICENSE). The built script also contains, under their own licences, [mariner-js](https://github.com/IORoot/mariner.js), [three](https://github.com/mrdoob/three.js), [Effect](https://github.com/Effect-TS/effect) and [markdown-it](https://github.com/markdown-it/markdown-it) (MIT), [DOMPurify](https://github.com/cure53/DOMPurify) (Apache 2.0) and [elkjs](https://github.com/kieler/elkjs) (EPL 2.0, source at that link).
