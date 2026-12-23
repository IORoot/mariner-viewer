/**
 * Loads the example pages in headless Chrome with the built script and checks what
 * a site owner relies on. Fails on any console error or warning. Set CHROME to use
 * a particular browser.
 */
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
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
const server = await serve(0);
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
    // What the browser itself reports, such as a file that could not be fetched.
    if (method === "Log.entryAdded" && ["error", "warning"].includes(params.entry.level))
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
return ![...viewer("network").shadowRoot.querySelectorAll("input, select, textarea, aside, dialog")]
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
  const click = async (at) => {
    await mouse("mousePressed", at, { button: "left", clickCount: 1 });
    await mouse("mouseReleased", at, { button: "left", clickCount: 1 });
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
  await swipe("network");
  await expect("a swipe over an inactive diagram scrolls the page", "scrollY > 0");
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
} finally {
  chrome.kill();
  await new Promise((resolve) => chrome.once("exit", resolve));
  rmSync(profile, { recursive: true, force: true });
  server.close();
}

if (failures && problems.length) console.log(`\nConsole:\n${[...new Set(problems)].join("\n")}`);
if (failures) {
  console.error(`\n${failures} check(s) failed`);
  process.exitCode = 1;
}
