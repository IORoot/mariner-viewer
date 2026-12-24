# Mariner Viewer: a single-script, read-only diagram viewer

Status: ready-for-agent

## Problem Statement

Someone with a Mariner diagram file wants to show it on a web page. Today that means either using the playground, which is an editor and needs the development server, or setting up a build step around the `mariner-js` library, as the docs site does. There is no one file they can drop onto a site, point at a diagram file, and have it work.

## Solution

Mariner Viewer is a single JavaScript file. A page includes it with one `<script>` tag and places `<mariner-viewer src="network.mariner">` where each diagram should appear. The viewer reads the Source from that file and draws it. A visitor can look around the diagram and select things, but nothing they do can change the diagram: the only way to change it is to change the file. The viewer can optionally re-read the file on a timer.

It is a thin wrapper over the published `mariner-js` library, which does all parsing, layout and drawing.

## User Stories

### Embedding

1. As a site owner, I want to add the viewer with one `<script>` tag, so that I need no build step or package install.
2. As a site owner, I want to write `<mariner-viewer src="…">` where a diagram should go, so that embedding is plain HTML.
3. As a site owner, I want a relative `src` to resolve against the page, so that I can keep diagram files beside it.
4. As a site owner, I want several viewers on one page, each with its own file, so that one page can document several systems.
5. As a site owner, I want to size a viewer with ordinary CSS, so that it fits my layout.
6. As a site owner, I want a sensible default size (full width, 400px high), so that a viewer is visible without any CSS.
7. As a site owner, I want the viewer to redraw at the right size when its box is resized, so that it works in responsive layouts.
8. As a site owner, I want a viewer added to the page by script to draw itself, so that it works in pages that render on the client.
9. As a site owner, I want changing `src` to load the new file, so that my own script can switch diagrams.
10. As a site owner, I want a removed viewer to stop timers and free its graphics resources, so that single-page sites don't leak.
11. As a site owner, I want the script to work whether it is loaded in the head or at the end of the body, so that placement doesn't matter.

### What is drawn

12. As a diagram author, I want every renderer, Entity type and built-in icon from the published library to be available, so that anything that draws in the playground (at that library version) draws here.
13. As a diagram author, I want the Source's header (renderer, camera, label settings) to be honoured, so that the diagram opens the way I saved it.
14. As a visitor, I want labels in Mariner's pixel font, so that the diagram looks as it does in the playground.

### Looking around

15. As a visitor, I want to pan, orbit, roll and zoom with mouse, trackpad or touch, so that I can look at any part from any angle.
16. As a visitor, I want a "Reset view" button, so that I can get back after getting lost.
17. As a visitor, I want to click a Node or Link to select it and see what it connects to highlighted, so that I can follow connections.
18. As a visitor, I want to select several Nodes with a box, so that I can pick out a group.
19. As a visitor, I want to collapse and open Platforms, so that I can reduce detail.
20. As a visitor, I want nothing I do to move, rename, add or delete anything, so that what I see is what the author wrote.
21. As a visitor, I want to choose a different renderer from a dropdown, so that I can see the diagram in another look.
22. As a visitor, I want my renderer choice to survive a reload of the file, so that an update doesn't undo it.
23. As a visitor, I want a fullscreen button, so that I can read a large diagram.
24. As a visitor on a browser without element fullscreen, I want no fullscreen button, so that I'm not offered something that does nothing.

### Page scrolling

25. As a visitor, I want the mouse wheel to scroll the page as usual when I pass over a diagram, so that I don't get stuck on it.
26. As a visitor on a touch screen, I want a swipe over an inactive diagram to scroll the page, so that a tall diagram doesn't trap me.
27. As a visitor, I want to click or tap a diagram to activate it, after which the wheel zooms and drags move the view, so that I control when the diagram takes input.
28. As a visitor, I want a click outside the diagram, or Escape, to deactivate it, so that the page scrolls normally again.
29. As a visitor in fullscreen, I want the diagram to be active already, so that I don't need an extra click.
30. As a visitor, I want a small hint that clicking activates the diagram, so that I know why the wheel isn't zooming.

### Updates from the file

31. As a diagram author, I want the file read once by default, so that the viewer makes no repeated requests unless asked.
32. As a diagram author, I want `watch="5"` to re-read the file every 5 seconds, so that open pages show my changes without a reload.
33. As a visitor, I want my camera, collapsed Platforms and selection kept when the file is re-read, so that an update doesn't throw me somewhere else.
34. As a visitor, I want nothing to redraw when the file hasn't changed, so that the view doesn't flicker.
35. As a diagram author, I want a re-read to get the current file and not a stale cached copy, so that changes appear promptly.

### Errors

36. As a diagram author, I want a Source that doesn't parse to show the error in the diagram's box, so that I can fix it.
37. As a diagram author, I want a missing or unreadable file to show a message naming the file, so that I can fix the path.
38. As a visitor, I want the last good diagram to stay up, with the error shown over it, when a watched file is saved with a mistake, so that the page doesn't go blank mid-edit.
39. As a diagram author, I want the error to clear and the diagram to update once the file is fixed, so that I don't have to reload.
40. As a diagram author, I want a viewer that failed on first load to recover on a later watched read, so that order of saving doesn't matter.
41. As a site owner, I want one broken viewer to leave the others on the page working, so that one bad file doesn't break the page.

### Building

42. As the maintainer, I want one command to produce the single file, so that rebuilding is trivial.
43. As the maintainer, I want an example page and diagram file served locally, so that I can see the viewer working.
44. As the maintainer, I want the build to report the file's size, raw and compressed, so that I know what I'm asking sites to load.
45. As a site owner, I want a short README with the tag, its attributes and the web server requirement, so that I can embed it without reading code.

## Implementation Decisions

- **Library.** Build on the published `mariner-js` 0.4.1 and its public API (`render`, `parse`, `rendererNames` and the returned View). No parsing or drawing code is written or copied. Unreleased work in the local library checkout is not included.
- **Output.** One classic (non-module) script file containing the library and all its dependencies, with no companion files and no other scripts loaded at run time.
- **Font.** The published library points at a pixel font file that its npm package does not ship. The viewer keeps its own copy of that font (Departure Mono, SIL OFL 1.1, licence included), taken from the library's repository, and embeds it in the script. The build must fail if the reference it rewrites is no longer there.
- **Public interface.** One custom element, `mariner-viewer`, with two attributes: `src` (required, the file's URL) and `watch` (optional, seconds between re-reads). No inline Source, no JavaScript API in this version.
- **Read-only.** The View is made with editing off. The properties panel and edit events are never enabled.
- **Controls.** The library's own gestures and "Reset view" button, plus a renderer dropdown and a fullscreen button added by the viewer. The dropdown starts at the renderer the diagram is drawn with; until the visitor chooses one, the Source's header decides.
- **Opening view.** A diagram too large for its viewer opens zoomed out until all of it shows, never zoomed in. A camera saved in the header is used as it is. "Reset view" goes back to the opening view, not to the library's default, which for a large diagram can be an empty patch in its middle.
- **One layout.** Each Source is parsed once, and `render` is given the Map.
- **Activation.** While inactive, the diagram takes no wheel, drag or touch input, so the page scrolls natively. A click or tap activates it. The activating click selects nothing.
- **Re-reading.** Each read bypasses the HTTP cache's stale copy. If the text is unchanged, nothing happens. If it has changed, it is parsed first and only a successful parse replaces what is shown, through the View's `setMap` so that view state is kept. A camera that is new or changed in the header applies, as it does in the library. Reads never overlap.
- **Trust.** The diagram file is chosen by the site owner and is treated as trusted: the library's default of allowing icons loaded from URLs is left on. Label HTML is already sanitised by the library.
- **Distribution.** Local build only, with an example page. The source and tickets live in the public GitHub repository `IORoot/mariner-viewer`. No npm publish and no released build.

## Testing Decisions

- A good test here exercises what a site owner relies on: the built script in a real page. It does not reach into the viewer's internals or compare pictures.
- One seam: a headless Chrome check that serves the example folder, loads the page with the **built** script, and confirms that the diagram draws, that a change to a `watch`ed file appears without a reload, and that there are no console errors. This was chosen with the user.
- Prior art: the library's `drive smoke` script, which draws every renderer in headless Chrome and fails on console errors.
- What it cannot prove: that the diagram looks right, or that the viewer works in Safari, Firefox or on touch screens. Activation, fullscreen and the dropdown are checked by hand.

## Out of Scope

- Editing of any kind.
- Live values, the poller and the update server.
- Inline diagram code in the page, and a scripting API.
- A command-line viewer, and reading files from a page opened over `file://`.
- Publishing to npm, GitHub releases, and a CDN build.
- Fixing the missing font in `mariner-js` itself.

## Further Notes

- The viewer needs a web server: browsers block reading local files from a page opened from disk.
- A `src` on another origin needs that server to allow it (CORS).
- The file is expected to be a few MB before compression, mostly the layout engine, Three.js and the catalogue. The real figure is to be measured and reported.
