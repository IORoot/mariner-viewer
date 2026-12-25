# Architecture

How Mariner Viewer is built, for anyone changing it. To use it, start with the [Quick start](/quick-start).

<mariner-viewer src="/mariner-viewer/architecture.mariner"></mariner-viewer>

## The parts

[`mariner-js`](https://ioroot.github.io/mariner-docs/) reads the text, lays it out and draws it. The viewer decides when to read the file, when the diagram takes input and what to show when something is wrong.

| File | Does |
|---|---|
| `src/mariner-viewer.js` | Defines the `<mariner-viewer>` element. All of the viewer's own code is here |
| `scripts/build.mjs` | Bundles the viewer, `mariner-js` and the font into `dist/mariner-viewer.js` |
| `scripts/serve.mjs` | Serves the example pages, for you and for the browser check |
| `scripts/check.mjs` | Checks the built script in headless Chrome |
| `scripts/changelog.mjs` | Keeps `CHANGELOG.md` |

A page sees only the element and its [two attributes](/reference#attributes). Everything else can change without breaking a site.

## From file to screen

1. **Read.** The viewer asks the server for the file, never trusting a cached copy. A new `src` cancels a read under way, and a result that arrives too late is ignored.
2. **Compare.** If the text is the same as last time, nothing more happens.
3. **Parse.** `mariner-js` turns the text into a map, which says what goes where. On a re-read it starts from the map on screen, so things stay where they were.
4. **Draw.** The first map is drawn at the [opening view](/looking-around#opening-view). Later ones replace the map in the same view, so the visitor's camera and selection are kept.
5. **Report.** An error goes over the last good diagram, or fills the box if there isn't one.
6. **Wait.** With [`watch`](/reference#watch), the next read is set once this one has finished, so reads never overlap.

## Taking input

An inactive diagram has a transparent button over it. The button takes the click that [activates](/looking-around#activate-it) the diagram, and the page keeps the wheel and swipes. Activating hides the button, and deactivating shows it again.

## The build

The result is one plain script that loads no other script. The npm package of `mariner-js` leaves out its pixel font, so the build puts a copy of the font inside the script. It fails if `mariner-js` changes the line that names the font.

## The browser check

`npm run check` loads the example pages with the built script and uses them as a visitor would, with a mouse, touch and keys. It looks only at what appears on the page, never at the viewer's private code.

## Where it could improve

A review of version 0.2.0 found these. None has been started.

| Idea | Why | Strength |
|---|---|---|
| Split the browser check from the code that drives Chrome | Its 114 checks run in order on shared pages, so one area can't run alone | Strong |
| Move the opening view into `mariner-js` | The viewer copies the library's scale and tilt, and overrides its reset button. The two can drift apart | Worth exploring |
| Give reading the file its own module | Its timing rules are mixed with drawing, and can only be tested in a browser | Worth exploring |
| Name each state of the display | What is on screen is worked out from which fields are set | Speculative |
