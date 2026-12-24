# Changelog

## 0.1.0 (2026-12-24)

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
