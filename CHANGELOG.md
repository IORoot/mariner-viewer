# Changelog

## Unreleased

Built with Mariner.js 0.8.1.

### Changes

- Updates Mariner.js to 0.8.1.

## 0.3.1 (2026-12-28)

Draws with Mariner.js 0.8.0, so Platforms can be any depth and have rounded corners.

Built with Mariner.js 0.8.0.

### Changes

- Updates Mariner.js to 0.8.0.

## 0.3.0 (2026-12-28)

The viewer is now a file you can download.

Built with Mariner.js 0.7.1.

### New features

- Offers the built script to download with each release.

### Changes

- Updates Mariner.js to 0.7.1.
- Draws labels in installed fonts, as Mariner.js now does, which makes the script smaller.
- Embed the font from whichever mariner-js chunk holds it, and update to 0.5.0.

## 0.2.0 (2026-12-24)

Built with Mariner.js 0.4.1.

Large diagrams open with all of them in view.

### Bug fixes

- "Reset view" goes back to how the diagram opened, not to the middle of it, which could be an empty patch of a large one.

### Changes

- A diagram too large for its viewer opens zoomed out to show all of it, unless its header saves a camera.
- A diagram is laid out once when it first loads, not twice, so it opens sooner.

## 0.1.0 (2026-12-24)

Built with Mariner.js 0.4.1.

The first version: a Mariner diagram on any page, from one script.

### New features

- Draws a diagram from a file with `<mariner-viewer src="...">`.
- Activates a diagram when it is clicked, so that the page scrolls over it until then.
- Watches the file, and draws it again when it changes.
- Adds a menu of renderers and a fullscreen button.

### Bug fixes

- The diagram is deactivated when fullscreen ends.

### Changes

- Uses mariner-js 0.4.1, which removes the `gameboy`, `sketch`, `cobalt` and `specimen` renderers.
