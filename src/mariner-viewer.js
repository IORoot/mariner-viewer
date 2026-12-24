/** `<mariner-viewer src="…">`: draws the Source in a file, read-only. */
import { parse, render, rendererNames } from "mariner-js";

/** What draws a Source whose header names no renderer. */
const DEFAULT_RENDERER = "standard";

/** The text of the file at `src`, resolved against the page. */
const read = async (src, signal) => {
  // "no-cache" asks the server every time, so a stale cached copy is never taken on trust.
  const response = await fetch(src, { cache: "no-cache", signal });
  if (!response.ok) throw new Error(`${response.status} ${response.statusText}`.trim());
  return response.text();
};

const STYLE = `
:host { display: block; position: relative; width: 100%; height: 400px }
:host([hidden]) { display: none }
:host(:fullscreen) { width: 100%; height: 100% }
.box { position: absolute; inset: 0; isolation: isolate }
/* Lies over an inactive diagram, so that wheel and swipe find nothing that would keep them from the page. */
.shield { position: absolute; inset: 0; display: flex; align-items: flex-end; justify-content: center;
  width: 100%; margin: 0; padding: 8px; border: 0; background: transparent; cursor: pointer;
  user-select: none; -webkit-user-select: none }
.shield[hidden] { display: none }
.shield span { padding: 2px 8px; font: 12px/18px monospace; color: #fff1e8; background: #1d2b53cc }
/* The hint moves clear of an error over the diagram. */
.shield:has(~ .failure) { align-items: flex-start }
/* Along the bottom of a diagram, clear of its buttons; the whole box when there is none. */
.failure { position: absolute; z-index: 1; left: 0; right: 0; bottom: 0; max-height: 50%; overflow: auto; box-sizing: border-box; padding: 16px; font: 13px/18px monospace;
  color: #fff1e8; background: #1d2b53; overflow-wrap: anywhere }
.failure.alone { top: 0; max-height: none }
select { position: absolute; z-index: 2; top: 8px; left: 8px; font: 12px monospace }
.fullscreen { position: absolute; z-index: 2; top: 8px; right: 100px; font: 12px monospace; cursor: pointer }
`;

/** Whether this browser can fullscreen an element. */
const canFullscreen = () =>
  document.fullscreenEnabled && typeof Element.prototype.requestFullscreen === "function";

const fullscreenButtonText = (viewer) =>
  document.fullscreenElement === viewer ? "Exit fullscreen" : "Fullscreen";

/** The library's scale at zoom 1, and the tilt of its isometric view. */
const PIXELS_PER_UNIT = 8;
const TILT = Math.atan(Math.SQRT1_2);

/** The camera a diagram opens at: the one its header saves, or else the library's own, zoomed out if need be to show it all. */
const openingCamera = ({ header, nodes }, { clientWidth, clientHeight }) => {
  if (header?.camera) return header.camera;
  const across = (from, size) =>
    Math.max(...nodes.map((node) => node.position[from] + node.size[size])) -
    Math.min(...nodes.map((node) => node.position[from]));
  // The ground seen corner on: as wide as both its sides, each at 45°.
  const wide = (across("x", "width") + across("y", "depth")) * Math.SQRT1_2;
  const high = wide * Math.sin(TILT) + across("z", "height") * Math.cos(TILT);
  // The margin leaves room for labels and for Links that go round the outside.
  const fits = (0.9 / PIXELS_PER_UNIT) * Math.min(clientWidth / wide, clientHeight / high);
  // With no Nodes, or in a viewer that is hidden, there is nothing to fit.
  return { panX: 0, panY: 0, zoom: fits > 0 ? Math.min(1, fits) : 1, yaw: 0 };
};

const makeShield = (activate) => {
  const shield = document.createElement("button");
  shield.type = "button";
  shield.className = "shield";
  const hint = document.createElement("span");
  hint.textContent = "Click or tap to activate";
  shield.append(hint);
  shield.addEventListener("click", activate);
  return shield;
};

class MarinerViewer extends HTMLElement {
  static observedAttributes = ["src", "watch"];
  #root = this.attachShadow({ mode: "open" });
  #view;
  /** The text last read from `src`, and why it couldn't replace the diagram on screen, if it couldn't. */
  #text;
  #rejection;
  /** The text of the diagram on screen, and the Map parsed from it. */
  #source;
  #map;
  /** The renderer the visitor chose; until then the Source's header decides. */
  #chosen;
  /** The next read of a watched file, and whether one is under way. */
  #timer;
  #reading = false;
  #abort;
  /** Counts generations, so that a load overtaken by another can tell and give up. */
  #generation = 0;
  #connected = false;
  /** Lies over the diagram while it is inactive; a click or tap on it activates. */
  #shield = makeShield(() => (this.#shield.hidden = true));
  /** Ends the page-wide listeners that deactivate. */
  #listening;

  constructor() {
    super();
    // The library's own reset, which has just run, goes to the middle of the diagram however large that is.
    this.#root.addEventListener("click", ({ target }) => {
      if (target.dataset?.mariner === "reset") this.#view?.setCamera(openingCamera(this.#map, this));
    });
  }

  connectedCallback() {
    this.#connected = true;
    this.#listening = new AbortController();
    const options = { capture: true, signal: this.#listening.signal };
    // A click or tap elsewhere. Not "click", which iOS keeps from the document for most of a page;
    // a swipe that scrolls ends in "pointercancel", so it doesn't count.
    document.addEventListener("pointerup", (event) => event.composedPath().includes(this) || this.#deactivate(), options);
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      // Escape leaves fullscreen; #fullscreenChanged deactivates once it has.
      if (document.fullscreenElement === this) document.exitFullscreen();
      else this.#deactivate();
    }, options);
    document.addEventListener("fullscreenchange", () => this.#fullscreenChanged(), options);
    this.#show();
  }

  attributeChangedCallback(name) {
    // Until connectedCallback has run, it will see to it: an upgraded element gets both.
    if (!this.#connected) return;
    if (name === "src") this.#show();
    // A read under way sees to the next one when it is done.
    else if (!this.#reading) this.#schedule();
  }

  disconnectedCallback() {
    this.#connected = false;
    this.#stop();
    this.#listening.abort();
    this.#deactivate();
    this.#empty();
  }

  #deactivate() {
    // In fullscreen the diagram stays active, so the visitor needs no extra click.
    if (document.fullscreenElement === this) return;
    this.#shield.hidden = false;
  }

  #fullscreenChanged() {
    if (document.fullscreenElement === this) this.#shield.hidden = true;
    else this.#deactivate();
    const button = this.#root.querySelector(".fullscreen");
    if (button) button.textContent = fullscreenButtonText(this);
  }

  /** Starts afresh with the file at `src`. What is shown stays until that has been read. */
  #show() {
    this.#stop();
    this.#text = this.#rejection = this.#source = this.#map = this.#chosen = undefined;
    if (!this.getAttribute("src")) return void this.#empty();
    this.#read();
  }

  /** Gives up any read under way and any to come. */
  #stop() {
    this.#generation++;
    this.#reading = false;
    this.#abort?.abort();
    clearTimeout(this.#timer);
  }

  /** Reads again after `watch` seconds, if that is a number above zero. */
  #schedule() {
    clearTimeout(this.#timer);
    const seconds = Number(this.getAttribute("watch"));
    if (seconds > 0 && this.getAttribute("src")) this.#timer = setTimeout(() => this.#read(), seconds * 1000);
  }

  async #read() {
    const generation = this.#generation;
    const src = this.getAttribute("src");
    this.#reading = true;
    this.#abort = new AbortController();
    let text, readError;
    try {
      text = await read(src, this.#abort.signal);
    } catch (error) {
      readError = `Could not read ${src}: ${error.message}`;
    }
    if (generation !== this.#generation) return;
    if (!readError && text !== this.#text) {
      this.#text = text;
      this.#rejection = undefined;
      try {
        await this.#draw(text, generation);
      } catch (error) {
        if (generation === this.#generation) this.#rejection = error.message;
      }
      if (generation !== this.#generation) return;
    }
    this.#report(readError ?? this.#rejection);
    this.#reading = false;
    this.#schedule();
  }

  async #draw(text, generation) {
    // A view of an earlier `src` is replaced, not updated.
    if (this.#view && this.#source !== undefined) {
      // Starting from the Map on screen keeps each Node where it was.
      const map = await parse(text, { previous: this.#map });
      if (generation !== this.#generation) return;
      if (this.#chosen) this.#view.setMap(map, { renderer: this.#chosen });
      else this.#view.setMap(map);
      this.#map = map;
    } else {
      const box = this.#empty();
      // Laid out once. A Source that can't be is for `render`, which shows what is wrong.
      const map = await parse(text).catch(() => undefined);
      const view = await render(map ?? text, box);
      if (generation !== this.#generation) return view?.dispose();
      this.#view = view;
      // The library has put its error in the box instead: leave that free to be scrolled and copied.
      if (!view) this.#shield.remove();
      this.#map = map;
      view?.setCamera(openingCamera(map, box));
    }
    this.#source = text;
    this.#controls();
  }

  /** The renderer dropdown and, where the browser can, a fullscreen button. */
  #controls() {
    if (!this.#view) return;
    let select = this.#root.querySelector("select");
    if (!select) {
      select = document.createElement("select");
      select.setAttribute("aria-label", "Renderer");
      for (const name of rendererNames()) {
        const option = document.createElement("option");
        option.value = option.textContent = name;
        select.append(option);
      }
      select.addEventListener("change", () => {
        this.#chosen = select.value;
        this.#view.setMap(this.#map, { renderer: this.#chosen });
      });
      this.#root.append(select);
    }
    select.value = this.#chosen ?? this.#map?.header?.renderer ?? DEFAULT_RENDERER;
    if (canFullscreen() && !this.#root.querySelector(".fullscreen")) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "fullscreen";
      button.textContent = fullscreenButtonText(this);
      button.addEventListener("click", async () => {
        if (document.fullscreenElement === this) await document.exitFullscreen();
        else {
          await this.requestFullscreen();
          this.#shield.hidden = true;
        }
        this.#fullscreenChanged();
      });
      this.#root.append(button);
    }
  }

  /** Shows what is wrong, over the last good diagram if there is one. With no message, nothing is. */
  #report(message) {
    // A diagram of an earlier `src` is not one to keep.
    if (message && this.#view && this.#source === undefined) this.#empty();
    let failure = this.#root.querySelector(".box ~ .failure");
    if (!message) return void failure?.remove();
    if (!failure) {
      failure = document.createElement("div");
      failure.className = "failure";
      failure.setAttribute("role", "alert");
      this.#root.append(failure);
    }
    failure.classList.toggle("alone", !this.#view);
    // With no diagram there is nothing to activate.
    if (!this.#view) this.#shield.remove();
    // Left alone when it already says so, so that a watched file's error doesn't flicker.
    if (failure.textContent !== message) failure.textContent = message;
  }

  /** Takes down what is shown and returns a new box to draw in. */
  #empty() {
    this.#view?.dispose();
    this.#view = undefined;
    const style = document.createElement("style");
    style.textContent = STYLE;
    const box = document.createElement("div");
    box.className = "box";
    this.#root.replaceChildren(style, box, this.#shield);
    return box;
  }
}

customElements.define("mariner-viewer", MarinerViewer);
