/**
 * Loads the example pages in headless Chrome with the built script and checks what
 * a site owner relies on. Fails on any console error or warning. Set CHROME to use
 * a particular browser.
 */
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { rendererNames } from "mariner-js";
import { serve } from "./serve.mjs";

const findChrome = () => {
  if (process.env.CHROME) return process.env.CHROME;
  const cache = join(homedir(), "Library/Caches/ms-playwright");
  for (const build of existsSync(cache)
    ? readdirSync(cache).filter((d) => d.startsWith("chromium_headless_shell-"))
    : []) {
    const folder = readdirSync(join(cache, build)).find((d) => d.startsWith("chrome-"));
    if (folder) return join(cache, build, folder, "chrome-headless-shell");
  }
  const installed = [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
  ];
  const found = installed.find((path) => existsSync(path));
  if (!found) throw new Error("No Chrome found: set CHROME to its path");
  return found;
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
/** A diagram file the check can change. It invites caching, as a real server might. */
const watched = { body: "", status: 200, delay: 0, reads: 0, open: 0, mostOpen: 0 };
const answer = (response) => {
  watched.reads++;
  watched.mostOpen = Math.max(watched.mostOpen, ++watched.open);
  setTimeout(() => {
    watched.open--;
    response.writeHead(watched.status, { "Content-Type": "text/plain", "Cache-Control": "max-age=3600" });
    response.end(watched.body);
  }, watched.delay);
};
const server = await serve(0, new Map([["/watched.mariner", answer]]));
const profile = mkdtempSync(join(tmpdir(), "mariner-viewer-check-"));
const chrome = spawn(
  findChrome(),
  [
    "--headless",
    "--remote-debugging-port=0",
    "--use-angle=default",
    "--enable-unsafe-swiftshader",
    `--user-data-dir=${profile}`,
    "about:blank",
  ],
  { stdio: "ignore" },
);
const problems = [];
let failures = 0;

try {
  const portFile = join(profile, "DevToolsActivePort");
  for (let i = 0; i < 100 && !existsSync(portFile); i++) await sleep(100);
  const port = readFileSync(portFile, "utf8").split("\n")[0];
  const pages = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  const socket = new WebSocket(pages.find((page) => page.type === "page").webSocketDebuggerUrl);
  await new Promise((resolve) => (socket.onopen = resolve));

  let id = 0;
  const pending = new Map();
  socket.onmessage = ({ data }) => {
    const { id, error, result, method, params } = JSON.parse(data);
    pending.get(id)?.({ error, result });
    if (method === "Runtime.exceptionThrown")
      problems.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
    if (method === "Runtime.consoleAPICalled" && ["error", "warning", "assert"].includes(params.type))
      problems.push(params.args.map((arg) => arg.value ?? arg.description).join(" "));
    // What the browser itself reports, such as a file that could not be fetched. Its GPU driver's
    // performance notes (GL Driver Message) depend on the machine, so they are not the site's.
    if (method === "Log.entryAdded" && ["error", "warning"].includes(params.entry.level) && !params.entry.text.includes("GL Driver Message"))
      problems.push(`${params.entry.text} ${params.entry.url ?? ""}`);
  };
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      pending.set(++id, ({ error, result }) =>
        error ? reject(new Error(`${method}: ${error.message}`)) : resolve(result),
      );
      socket.send(JSON.stringify({ id, method, params }));
    });
  const evaluate = async (expression) => {
    const { result, exceptionDetails } = await send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };

  const check = (name, passed) => {
    console.log(`${passed ? "ok  " : "FAIL"} ${name}`);
    if (!passed) failures++;
  };
  /** Waits up to 10 s for `expression` to be truthy, then records whether it was. */
  const expect = async (name, expression) => {
    let passed = false;
    for (let i = 0; i < 100 && !(passed = await evaluate(expression)); i++) await sleep(100);
    check(name, passed);
  };
  const open = async (path) => {
    await send("Page.navigate", { url: server.url + path });
    for (let i = 0; i < 100 && !(await evaluate("document.readyState === 'complete'")); i++) await sleep(100);
    // What the tests below ask of a viewer, all from what it puts on the page.
    await evaluate(`
      window.viewer = (id) => document.getElementById(id);
      window.text = (id) => viewer(id)?.shadowRoot?.textContent ?? "";
      window.canvas = (id) => viewer(id)?.shadowRoot?.querySelector("canvas");
      window.draws = (id, label) => canvas(id)?.width > 0 && text(id).includes(label);
    `);
  };

  await send("Runtime.enable");
  await send("Log.enable");
  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 1200, height: 900, deviceScaleFactor: 1, mobile: false });

  await open("");
  await evaluate(`
    window.size = (element) => element && [element.clientWidth, element.clientHeight].join();
    window.labelSize = (id, label) => {
      const found = [...viewer(id).shadowRoot.querySelectorAll("*")]
        .find((element) => !element.children.length && element.textContent === label);
      return found && getComputedStyle(found).fontSize;
    };
  `);
  await expect("a viewer draws its file", "draws('network', 'Postgres')");
  await expect("a second viewer draws its own file", "draws('office', 'File server')");
  await expect(
    "the built script is the only one loaded",
    `performance.getEntriesByType("resource").filter((e) => e.initiatorType === "script").map((e) => e.name)
      .join() === new URL("mariner-viewer.js", location).href`,
  );
  await expect(
    "labels are in the embedded pixel font",
    "[...document.fonts].some((face) => face.family === 'mariner-pixel' && face.status === 'loaded')",
  );
  await expect("there is no properties panel after a click on a diagram", `(() => {
    canvas('network').click();
return viewer("network").shadowRoot.querySelectorAll("select").length === 1 &&
      ![...viewer("network").shadowRoot.querySelectorAll("input, textarea, aside, dialog")]
      .some((element) => element.checkVisibility());
  })()`);

  await evaluate(`
    const added = document.createElement("mariner-viewer");
    added.id = "added";
    added.setAttribute("src", "./network.mariner");
    document.body.append(added);
  `);
  await expect("a viewer added by script draws itself", "draws('added', 'Postgres')");
  await evaluate("viewer('added').setAttribute('src', 'office.mariner')");
  await expect("changing src loads the new file", "draws('added', 'Gateway') && !text('added').includes('Postgres')");
  await expect("and leaves one diagram", "[...viewer('added').shadowRoot.querySelectorAll('canvas')].filter((c) => c.checkVisibility()).length === 1");

  await expect(
    "a viewer is full width and 400px high by default",
    "size(viewer('network')) === [document.body.clientWidth - 32, 400].join() && size(canvas('network')) === size(viewer('network'))",
  );
  await expect("a viewer takes a CSS size", "size(viewer('office')) === '600,300' && size(canvas('office')) === '600,300'");
  await evaluate("viewer('office').style.width = '450px'; viewer('office').style.height = '350px'");
  await expect("a resized viewer is redrawn to fit", "size(canvas('office')) === '450,350'");
  await expect("the header's label settings are honoured", "labelSize('office', 'Gateway') === '14px'");
  await evaluate(`window.rendererNames = ${JSON.stringify(rendererNames())}`);
  await expect(
    "the dropdown lists every renderer",
    `[...viewer('network').shadowRoot.querySelector('select')?.options ?? []].map((option) => option.value).join() === rendererNames.join()`,
  );
  await expect(
    "and starts at the renderer the diagram is drawn with",
    "viewer('network').shadowRoot.querySelector('select')?.value === 'standard'",
  );
  await expect(
    "a diagram whose header names a renderer starts there",
    "viewer('office').shadowRoot.querySelector('select')?.value === 'iso-pixel'",
  );

  await evaluate(`
    window.gone = canvas("added");
    viewer("added").remove();
  `);
  await expect("removing a viewer frees its graphics context", "gone.getContext('webgl2').isContextLost()");
  await expect("and leaves the others drawing", "!canvas('network').getContext('webgl2').isContextLost()");

  await evaluate(`
    const late = document.createElement("mariner-viewer");
    late.id = "late";
    document.body.append(late);
  `);
  await sleep(300);
  await evaluate("viewer('late').setAttribute('src', 'network.mariner')");
  await expect("a viewer given its src later draws", "draws('late', 'Postgres')");
  await evaluate("viewer('late').remove()");

  await evaluate(`
    // Two servers far apart, with nothing between them: at the library's own zoom neither is in view.
    for (const [id, header] of [["large", ""], ["saved", "%25%25{ camera: 0,0,1,0 }%25%25%0A"]]) {
      const element = document.createElement("mariner-viewer");
      element.id = id;
      element.setAttribute("src", "data:text/plain," + header + "server first [at: 0,0]%0Aserver last [at: 600,300]");
      document.body.append(element);
    }
    window.inView = (id, label) => {
      const found = [...viewer(id).shadowRoot.querySelectorAll("*")]
        .find((element) => !element.children.length && element.textContent === label && element.checkVisibility());
      if (!found) return false;
      const [a, b] = [found.getBoundingClientRect(), viewer(id).getBoundingClientRect()];
      return a.left >= b.left && a.right <= b.right && a.top >= b.top && a.bottom <= b.bottom;
    };
  `);
  await expect("a large diagram opens with all of it in view", "inView('large', 'first') && inView('large', 'last')");
  await evaluate("viewer('large').shadowRoot.querySelector('[data-mariner=reset]').click()");
  await sleep(300);
  check("and Reset view keeps it so", await evaluate("inView('large', 'first') && inView('large', 'last')"));
  await expect("a camera saved in the header is kept", "canvas('saved') && viewer('saved').shadowRoot.querySelector('select')");
  check("however large the diagram", !(await evaluate("inView('saved', 'first') || inView('saved', 'last')")));
  await evaluate("viewer('large').remove(); viewer('saved').remove()");

  // Long enough for a few frames of animation, which compiles the traffic shader.
  await sleep(1000);
  check("no console errors or warnings", problems.length === 0);

  await open("end-of-body.html");
  await expect("the script works at the end of the body", "draws('network', 'Postgres')");
  await expect(
    "and reads its file once",
    "performance.getEntriesByType('resource').filter((e) => e.name.endsWith('.mariner')).length === 1",
  );
  check("with no console errors or warnings", problems.length === 0);

  // Activation, with the browser's own wheel, mouse, touch and keys, on a page long enough to scroll.
  await open("");
  await expect("viewers to activate are drawn", "draws('network', 'Postgres') && draws('office', 'File server')");
  await evaluate(`
    document.body.style.paddingBottom = "3000px";
    // Where a label sits in its viewer: it moves when, and only when, the view does.
    window.at = (id, label) => {
      const found = [...viewer(id).shadowRoot.querySelectorAll("*")]
        .find((element) => !element.children.length && element.textContent === label);
      const [a, b] = [found.getBoundingClientRect(), viewer(id).getBoundingClientRect()];
      return [a.x - b.x, a.y - b.y].map(Math.round).join();
    };
    window.canvasClicks = 0;
    canvas("network").addEventListener("click", () => canvasClicks++);
    window.hinted = (id) => [...viewer(id).shadowRoot.querySelectorAll("*")]
      .some((element) => /click .*to activate/i.test(element.textContent) && element.checkVisibility());
  `);
  /** A point in a viewer, well clear of its corners, after scrolling the page back to the top. */
  const point = async (id) => {
    await evaluate("window.scrollTo(0, 0)");
    await sleep(100);
    return evaluate(`(() => {
      const box = viewer('${id}').getBoundingClientRect();
      return { x: box.x + box.width / 3, y: box.y + box.height / 2 };
    })()`);
  };
  const mouse = (type, at, more) => send("Input.dispatchMouseEvent", { type, ...at, ...more });
  const click = async (at, clickCount = 1) => {
    await mouse("mouseMoved", at);
    await mouse("mousePressed", at, { button: "left", clickCount });
    await mouse("mouseReleased", at, { button: "left", clickCount });
  };
  const wheel = (at) => mouse("mouseWheel", at, { deltaX: 0, deltaY: 120 });
  const escape = async () => {
    const key = { key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 };
    await send("Input.dispatchKeyEvent", { type: "keyDown", ...key });
    await send("Input.dispatchKeyEvent", { type: "keyUp", ...key });
  };
  const drag = async (from) => {
    await mouse("mousePressed", from, { button: "left", clickCount: 1 });
    for (let step = 1; step <= 5; step++)
      await mouse("mouseMoved", { x: from.x + step * 20, y: from.y }, { button: "left", buttons: 1 });
    await mouse("mouseReleased", { x: from.x + 100, y: from.y }, { button: "left", clickCount: 1 });
  };
  /** Whether the wheel over a viewer scrolls the page and leaves the view alone. */
  const scrollsPast = async (name, id, label) => {
    const over = await point(id);
    const before = await evaluate(`at('${id}', '${label}')`);
    await wheel(over);
    await expect(name, "scrollY > 0");
    check("and the view stays put", (await evaluate(`at('${id}', '${label}')`)) === before);
  };
  /** Whether the wheel over a viewer moves its view and leaves the page alone. */
  const takesWheel = async (name, id, label) => {
    const over = await point(id);
    const before = await evaluate(`at('${id}', '${label}')`);
    await wheel(over);
    await expect(name, `at('${id}', '${label}') !== '${before}'`);
    await sleep(300);
    check("and the page stays put", (await evaluate("scrollY")) === 0);
  };

  await expect("an inactive diagram hints that a click activates it", "hinted('network')");
  await scrollsPast("the wheel over an inactive diagram scrolls the page", "network", "Postgres");

  await click(await point("network"));
  await sleep(100);
  check("the activating click doesn't reach the diagram", (await evaluate("canvasClicks")) === 0);
  await expect("and the hint goes", "!hinted('network')");
  await takesWheel("the wheel over an active diagram moves the view", "network", "Postgres");
  const from = await point("network");
  const undragged = await evaluate("at('network', 'Postgres')");
  await drag(from);
  await expect("a drag moves the view of an active diagram", `at('network', 'Postgres') !== '${undragged}'`);
  check("and it stays active after the drag", !(await evaluate("hinted('network')")));

  await escape();
  await expect("Escape deactivates it", "hinted('network')");
  await scrollsPast("so the wheel scrolls the page again", "network", "Postgres");

  await click(await point("network"));
  await click(await point("office"));
  await expect("a click on another diagram deactivates the first", "hinted('network') && !hinted('office')");
  await evaluate("window.scrollTo(0, 0)");
  await click({ x: 1100, y: 20 });
  await expect("a click outside deactivates", "hinted('office')");

  await send("Emulation.setTouchEmulationEnabled", { enabled: true });
  const swipe = async (id) =>
    send("Input.synthesizeScrollGesture", { ...(await point(id)), yDistance: -200, gestureSourceType: "touch" });
  const unswiped = await evaluate("at('network', 'Postgres')");
  // Some browsers, such as headless Chrome on Linux, do not scroll the page for a touch gesture at all.
  // Probe for that first, and check the scroll only where the probe shows the page moves.
  await send("Input.synthesizeScrollGesture", { x: 1100, y: 600, yDistance: -200, gestureSourceType: "touch" });
  await sleep(1000);
  const pageScrollsByTouch = (await evaluate("scrollY")) > 0;
  await evaluate("window.scrollTo(0, 0)");
  await swipe("network");
  if (pageScrollsByTouch) await expect("a swipe over an inactive diagram scrolls the page", "scrollY > 0");
  else console.log("skip a swipe over an inactive diagram scrolls the page: this browser does not scroll the page for a touch gesture");
  check("and leaves it inactive and unmoved", await evaluate(`hinted('network') && at('network', 'Postgres') === '${unswiped}'`));
  const tapped = await point("network");
  await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [tapped] });
  await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect("a tap activates it", "!hinted('network')");
  await swipe("network");
  await expect("a swipe over an active diagram moves the view", `at('network', 'Postgres') !== '${unswiped}'`);
  check("and not the page", (await evaluate("scrollY")) === 0);
  await send("Emulation.setTouchEmulationEnabled", { enabled: false });
  check("activation causes no console errors or warnings", problems.length === 0);

  // Failures. The browser itself reports the missing file, so the console is judged above, before these.
  const alert = (id) => `(viewer('${id}')?.shadowRoot?.querySelector('[role=alert]')?.textContent ?? "")`;
  await evaluate(`
    for (const [id, src] of [
      ["missing", "nowhere.mariner"],
      ["broken", "data:text/plain,server web%0Aweb --> "],
    ]) {
      const element = document.createElement("mariner-viewer");
      element.id = id;
      element.setAttribute("src", src);
      document.body.append(element);
    }
  `);
  await expect("a missing file is named in the box", `${alert("missing")}.includes("nowhere.mariner")`);
  await expect("a Source that doesn't parse shows the error in the box", `/line 2|2:/i.test(${alert("broken")})`);
  await expect("other viewers keep working", "draws('network', 'Postgres') && !viewer('network').shadowRoot.querySelector('[role=alert]')");
  await evaluate("viewer('missing').setAttribute('src', 'network.mariner')");
  await expect("a viewer that failed loads a new src", `draws('missing', 'Postgres') && !${alert("missing")}`);

  // Watching. Every read is of a file the check holds, changed under the viewer's feet.
  const source = (database, extra = "") =>
    `region eu "EU West" {\n  server web "Web"\n  database db "${database}"\n}\nweb --> db${extra}\n`;
  watched.body = source("Postgres");
  await evaluate(`
    document.body.replaceChildren();
    window.add = (id, attributes) => {
      const element = document.createElement("mariner-viewer");
      element.id = id;
      for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
      document.body.append(element);
    };
    add("watched", { src: "watched.mariner", watch: "0.2" });
  `);
  await expect("a watched viewer draws its file", "draws('watched', 'Postgres')");
  await evaluate("window.first = canvas('watched'); window.notReloaded = true");
  watched.body = source("MySQL");
  await expect("a change to a watched file appears without a reload", "notReloaded && draws('watched', 'MySQL')");
  await expect("in the same view", "canvas('watched') === first");

  watched.body = source("SQLite");
  await expect("and so does the next one", "draws('watched', 'SQLite')");
  await sleep(500);
  await evaluate(`
    window.changes = 0;
    window.observer = new MutationObserver((list) => (changes += list.length));
    observer.observe(viewer("watched").shadowRoot, { subtree: true, childList: true, characterData: true, attributes: true });
  `);
  let reads = watched.reads;
  await sleep(1000);
  check("unchanged text is still read", watched.reads >= reads + 3);
  check("and redraws nothing", (await evaluate("changes")) === 0);
  await evaluate("observer.disconnect()");

  Object.assign(watched, { delay: 600, mostOpen: 0 });
  reads = watched.reads;
  await sleep(2000);
  check("reads of a slow server never overlap", watched.reads >= reads + 2 && watched.mostOpen === 1);
  await evaluate("viewer('watched').setAttribute('watch', '0.1')");
  await sleep(1000);
  check("nor when watch changes during one", watched.mostOpen === 1);
  watched.delay = 0;
  await sleep(700);

  await evaluate("viewer('watched').setAttribute('src', 'office.mariner')");
  await expect("changing src leaves the old file", "draws('watched', 'Gateway')");
  reads = watched.reads;
  await sleep(600);
  check("and stops reading it", watched.reads === reads);
  await evaluate("viewer('watched').setAttribute('src', 'watched.mariner')");
  await expect("and back again", "draws('watched', 'SQLite')");
  await evaluate("viewer('watched').remove()");
  await sleep(200);
  reads = watched.reads;
  await sleep(600);
  check("removing a viewer stops its reads", watched.reads === reads);

  await evaluate("add('once', { src: 'watched.mariner' })");
  await expect("without watch a viewer draws", "draws('once', 'SQLite')");
  reads = watched.reads;
  await sleep(600);
  check("and reads its file once", watched.reads === reads);
  await evaluate("viewer('once').setAttribute('watch', '0.2')");
  watched.body = source("Redis");
  await expect("watch added later starts reading", "draws('once', 'Redis')");
  await evaluate("viewer('once').removeAttribute('watch')");
  await sleep(300);
  reads = watched.reads;
  await sleep(600);
  check("and taken away stops", watched.reads === reads);
  await evaluate("viewer('once').remove()");

  // What a visitor has done to the view survives a re-read. All of it through the mouse, judged by the labels.
  const view = (mail, header = "") =>
    `${header}region eu "EU West" {\n  server web "Web"\n  database db "Postgres"\n}\nserver mail "${mail}"\nweb --> db\n`;
  watched.body = view("Mail");
  await evaluate(`
    add("kept", { src: "watched.mariner", watch: "0.2" });
    window.label = (text) => [...viewer("kept").shadowRoot.querySelectorAll("div, span")]
      .find((element) => element.checkVisibility() &&
        [...element.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent.trim() === text));
    window.middle = (text) => {
      const box = label(text).getBoundingClientRect();
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    };
    window.apart = (a, b) => Math.hypot(middle(a).x - middle(b).x, middle(a).y - middle(b).y);
  `);
  await expect("a viewer to look around in draws", "draws('kept', 'Mail')");
  await sleep(1000);
  /** Clicks here and there round a label, nearest first and mostly above it, where its object is, until `done`. */
  const clickNear = async (text, done, clicks = 1) => {
    const offsets = [];
    for (let x = -60; x <= 60; x += 30) for (let y = -60; y <= 30; y += 15) offsets.push({ x, y });
    offsets.sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y));
    const { x, y } = await evaluate(`middle('${text}')`);
    for (const offset of offsets) {
      const at = { x: x + offset.x, y: y + offset.y };
      for (let i = 1; i <= clicks; i++) await click(at, i);
      await sleep(400);
      if (await evaluate(done)) return true;
    }
    return false;
  };
  /** Whether a Node is selected: a wheel zoom holds the selection still, and otherwise the point under the pointer. */
  const heldStill = async (text) => {
    const was = await evaluate(`middle('${text}')`);
    const far = { x: was.x + 350, y: was.y - 100 };
    await mouse("mouseWheel", far, { deltaX: 0, deltaY: -100 });
    await sleep(600);
    const now = await evaluate(`middle('${text}')`);
    await mouse("mouseWheel", far, { deltaX: 0, deltaY: 100 });
    await sleep(600);
    return Math.hypot(now.x - was.x, now.y - was.y) < 15;
  };
  const centre = await evaluate(
    "(({ x, y, width, height }) => ({ x: x + width / 2, y: y + height / 2 }))(canvas('kept').getBoundingClientRect())",
  );
  const fresh = await evaluate("apart('EU West', 'Mail')");
  // The first click activates the diagram.
  await click({ x: centre.x - 420, y: centre.y + 170 });
  await mouse("mouseWheel", centre, { deltaX: 0, deltaY: -200 });
  await sleep(600);
  const zoomed = await evaluate("apart('EU West', 'Mail')");
  check("the visitor can zoom", zoomed > fresh * 1.1);
  check("and collapse a Platform", await clickNear("EU West", "!label('Web') && label('EU West')", 2));
  check("a Node that isn't selected moves with a wheel zoom elsewhere", !(await heldStill("Mail")));
  // Its object is above its name.
  const name = await evaluate("middle('Mail')");
  await click({ x: name.x, y: name.y - 60 });
  await sleep(600);
  check("and select a Node", await heldStill("Mail"));
  const before = await evaluate("apart('EU West', 'Mail')");
  watched.body = view("Post");
  await expect("a change to the file is shown", "draws('kept', 'Post')");
  await sleep(1000);
  check("with the camera kept", Math.abs((await evaluate("apart('EU West', 'Post')")) / before - 1) < 0.05);
  check("and the Platform still collapsed", await evaluate("!label('Web') && !label('Postgres')"));
  check("and the selection kept", await heldStill("Post"));

  watched.body = view("Post", "%%{ camera: 0,0,0.5,0 }%%\n");
  await expect("a camera new in the header applies", `apart('EU West', 'Post') < ${before} * 0.8`);
  await sleep(1000);
  const headed = await evaluate("apart('EU West', 'Post')");
  watched.body = view("Mailbox", "%%{ camera: 0,0,2,0 }%%\n");
  await expect("and so does a changed one", `label('Mailbox') && apart('EU West', 'Mailbox') > ${headed} * 1.5`);
  await evaluate("viewer('kept').remove()");

  // A bad save or a failed read leaves the last good diagram up, with the error over it.
  const good = (name) => `server a "${name}"\n`;
  const bad = "server a\na --> \n";
  const up = (label) =>
    `draws('mend', '${label}') && canvas('mend') === first && canvas('mend').checkVisibility()`;
  const over = `(() => {
    const box = viewer('mend').shadowRoot.querySelector('[role=alert]')?.getBoundingClientRect();
    const all = viewer('mend').getBoundingClientRect();
    return box?.height > 0 && box.height <= all.height / 2 && box.bottom <= all.bottom + 1;
  })()`;
  watched.body = good("One");
  await evaluate("add('mend', { src: 'watched.mariner', watch: '0.2' })");
  await expect("a viewer to break draws", "draws('mend', 'One')");
  await evaluate("window.first = canvas('mend')");
  const logged = problems.length;

  watched.body = bad;
  await expect("a save that doesn't parse shows the error", `/2:/.test(${alert("mend")})`);
  check("clear of the activation hint", await evaluate(`(() => {
    const [hint, error] = [".shield span", "[role=alert]"]
      .map((selector) => viewer('mend').shadowRoot.querySelector(selector).getBoundingClientRect());
    return hint.height > 0 && hint.bottom <= error.top;
  })()`));
  check("over the last good diagram", await evaluate(`${up("One")} && ${over}`));
  await evaluate(`
    window.changes = 0;
    window.observer = new MutationObserver((list) => (changes += list.length));
    observer.observe(viewer("mend").shadowRoot, { subtree: true, childList: true, characterData: true, attributes: true });
  `);
  await sleep(700);
  check("and stays as it is while the file does", (await evaluate("changes")) === 0);
  await evaluate("observer.disconnect()");
  watched.body = good("Two");
  await expect("the error clears once the file is fixed", `!${alert("mend")} && ${up("Two")}`);
  watched.body = bad;
  await expect("broken again", `/2:/.test(${alert("mend")})`);
  watched.body = good("Two");
  await expect("and put back as it was, the error clears", `!${alert("mend")} && ${up("Two")}`);

  watched.body = `%%{ renderer: nonsense }%%\n${good("Three")}`;
  await expect("a renderer there isn't shows the error", `${alert("mend")}.includes("nonsense")`);
  check("over the last good diagram", await evaluate(`${up("Two")} && ${over}`));
  check("none of which reaches the console", problems.length === logged);

  watched.status = 500;
  await expect("a failed read names the file", `${alert("mend")}.includes("watched.mariner")`);
  check("over the last good diagram", await evaluate(`${up("Two")} && ${over}`));
  watched.status = 200;
  await expect("and gives way to the file's own error", `${alert("mend")}.includes("nonsense")`);
  watched.status = 500;
  watched.body = good("Two");
  await expect("a failed read again", `${alert("mend")}.includes("watched.mariner")`);
  watched.status = 200;
  await expect("clears once the file can be read", `!${alert("mend")} && ${up("Two")}`);
  await evaluate("viewer('mend').remove()");

  // A viewer that failed on first load recovers on a later read, however it failed.
  for (const [how, status, body] of [
    ["a file that wasn't there", 404, ""],
    ["a Source that didn't parse", 200, bad],
  ]) {
    Object.assign(watched, { status, body });
    await evaluate("add('late', { src: 'watched.mariner', watch: '0.2' })");
    await expect(`${how} on first load shows the error`, alert("late"));
    await sleep(500);
    Object.assign(watched, { status: 200, body: good("Saved") });
    await expect("and the viewer recovers", `draws('late', 'Saved') && !${alert("late")}`);
    await evaluate("viewer('late').remove()");
  }

  // Renderer choice. Until the visitor chooses, the header decides; after that the choice is kept.
  const drawn = (renderer, name) =>
    `${renderer ? `%%{ renderer: ${renderer} }%%\n` : ""}${good(name)}`;
  const chosen = (id) => `viewer('${id}').shadowRoot.querySelector('select')?.value`;
  watched.body = drawn("", "Plain");
  await evaluate("add('look', { src: 'watched.mariner', watch: '0.2' })");
  await expect("a watched viewer for renderer choice draws", "draws('look', 'Plain')");
  await expect("and its dropdown starts at the default renderer", `${chosen("look")} === 'standard'`);
  watched.body = drawn("iso-pixel", "Plain");
  await expect("until the visitor chooses, the header decides", `${chosen("look")} === 'iso-pixel'`);
  await evaluate(`
    const select = viewer('look').shadowRoot.querySelector('select');
    select.value = 'iso-lowpoly';
    select.dispatchEvent(new Event('change'));
  `);
  await expect("a visitor can choose another renderer", `${chosen("look")} === 'iso-lowpoly'`);
  watched.body = drawn("iso-pixel", "Renamed");
  await expect("a re-read of the file is shown", "draws('look', 'Renamed')");
  check("and the visitor's renderer choice survives it", (await evaluate(chosen("look"))) === "iso-lowpoly");
  watched.body = drawn("minimal", "Renamed");
  await sleep(600);
  check("even when the header names a different renderer", (await evaluate(chosen("look"))) === "iso-lowpoly");
  await evaluate("viewer('look').remove()");

  // Fullscreen. The diagram is already active there; a browser that cannot fullscreen an element gets no button.
  await evaluate(`
    document.body.replaceChildren();
    add("full", { src: "network.mariner" });
    window.fullscreenButton = (id) => [...viewer(id).shadowRoot.querySelectorAll("button")]
      .find((button) => /fullscreen/i.test(button.textContent) || /fullscreen/i.test(button.getAttribute("aria-label") ?? ""));
  `);
  await expect("a viewer to fullscreen draws", "draws('full', 'Postgres')");
  await expect("there is a fullscreen button", "fullscreenButton('full')?.checkVisibility()");
  const fullscreenCentre = () => evaluate(`(() => {
    const button = fullscreenButton('full');
    if (!button) return { x: 0, y: 0 };
    const box = button.getBoundingClientRect();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  })()`);
  await click(await fullscreenCentre());
  await expect("the fullscreen button enters fullscreen", "document.fullscreenElement === viewer('full')");
  check("where the diagram is already active", !(await evaluate("hinted('full')")));
  await click(await fullscreenCentre());
  await expect("and leaves fullscreen", "document.fullscreenElement !== viewer('full')");

  await click(await fullscreenCentre());
  await expect("the fullscreen button enters fullscreen again", "document.fullscreenElement === viewer('full')");
  await escape();
  await expect(
    "leaving fullscreen with Escape deactivates the diagram",
    "document.fullscreenElement !== viewer('full') && hinted('full')",
  );

  await evaluate(`
    window.requestFullscreen = Element.prototype.requestFullscreen;
    delete Element.prototype.requestFullscreen;
    document.body.replaceChildren();
    add("plain", { src: "network.mariner" });
  `);
  await expect("a viewer on a browser without element fullscreen draws", "draws('plain', 'Postgres')");
  check("and has no fullscreen button", !(await evaluate("fullscreenButton('plain')")));
  await evaluate("Element.prototype.requestFullscreen = window.requestFullscreen");

} finally {
  chrome.kill();
  await new Promise((resolve) => chrome.once("exit", resolve));
  // Chrome's helper processes can still be writing to the profile for a moment after it exits.
  rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  server.close();
}

if (failures && problems.length) console.log(`\nConsole:\n${[...new Set(problems)].join("\n")}`);
if (failures) {
  console.error(`\n${failures} check(s) failed`);
  process.exitCode = 1;
}
