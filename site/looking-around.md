# Looking around a diagram

Visitors can move the view, select things and change the look. Nothing they do changes the diagram file.

Try it here:

<mariner-viewer src="/mariner-viewer/office.mariner"></mariner-viewer>

## Activate it

A diagram takes no input until it is clicked or tapped, so the wheel, the trackpad or a swipe over it scrolls the page as usual. A hint on the diagram says so. The click that activates it selects nothing.

A click or tap outside the diagram, or Escape, deactivates it.

## The opening view {#opening-view}

A diagram too large for its viewer opens zoomed out to show all of it. A small one is not zoomed in. If the file's [header](https://ioroot.github.io/mariner-docs/syntax/header#camera) saves a camera, the diagram opens there instead, whatever its size.

**Reset view** goes back to the opening view.

On a very large diagram the first zoom jumps, because the diagram opens further out than visitors can zoom.

## Move the view

| To | Mouse | Trackpad | Touch |
|---|---|---|---|
| Pan | Drag | Scroll with two fingers | Drag with one finger |
| Zoom | Wheel | Pinch | Pinch |
| Orbit | Right-drag or Cmd-drag | Cmd-drag | Twist two fingers to spin |
| Roll | Ctrl-drag up or down | Ctrl-drag up or down | |

Orbiting sideways spins the diagram, and orbiting up or down tips it.

## Select

| Do | To |
|---|---|
| Click | Select a node or link, and highlight what it connects to |
| Cmd-click or Ctrl-click | Add to the selection, or take away from it |
| Shift-drag | Select the nodes in a box |
| Double-click a platform | Collapse it into one block, or open it again |

## Change the look

The dropdown lists every [renderer](https://ioroot.github.io/mariner-docs/renderers/). It starts at the one named in the file's [header](https://ioroot.github.io/mariner-docs/syntax/header), or `standard` if there is none.

## Go fullscreen

**Fullscreen** fills the screen with the diagram, already active. The button is missing in browsers that can't show an element fullscreen.
