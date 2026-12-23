/** `<mariner-viewer src="…">`: draws the Source in a file, read-only. */
import { parse, render } from "mariner-js";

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
`;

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
  /** The text of the diagram on screen, and the Map parsed from it once that is needed. */
  #source;
  #map;
  /** The next read of a watched file, and whether one is under way. */
  #timer;
  #reading = false;
  #abort;
  /** Counts loads, so that one overtaken by another can tell and give up. */
  #load = 0;
  #connected = false;
  /** Lies over the diagram while it is inactive; a click or tap on it activates. */
  #shield = makeShield(() => (this.#shield.hidden = true));
  /** Ends the page-wide listeners that deactivate. */
  #listening;

  connectedCallback() {
    this.#connected = true;
    this.#listening = new AbortController();
    const options = { capture: true, signal: this.#listening.signal };
    // A click or tap elsewhere. Not "click", which iOS keeps from the document for most of a page;
    // a swipe that scrolls ends in "pointercancel", so it doesn't count.
    document.addEventListener("pointerup", (event) => event.composedPath().includes(this) || this.#deactivate(), options);
    document.addEventListener("keydown", (event) => event.key === "Escape" && this.#deactivate(), options);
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
    this.#shield.hidden = false;
  }

  /** Starts afresh with the file at `src`. What is shown stays until that has been read. */
  #show() {
    this.#stop();
    this.#text = this.#rejection = this.#source = this.#map = undefined;
    if (!this.getAttribute("src")) return void this.#empty();
    this.#read();
  }

  /** Gives up any read under way and any to come. */
  #stop() {
    this.#load++;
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
    const load = this.#load;
    const src = this.getAttribute("src");
    this.#reading = true;
    this.#abort = new AbortController();
    let text, unread;
    try {
      text = await read(src, this.#abort.signal);
    } catch (error) {
      unread = `Could not read ${src}: ${error.message}`;
    }
    if (load !== this.#load) return;
    if (!unread && text !== this.#text) {
      this.#text = text;
      this.#rejection = undefined;
      try {
        await this.#draw(text, load);
      } catch (error) {
        if (load === this.#load) this.#rejection = error.message;
      }
      if (load !== this.#load) return;
    }
    this.#report(unread ?? this.#rejection);
    this.#reading = false;
    this.#schedule();
  }

  async #draw(text, load) {
    // A view of an earlier `src` is replaced, not updated.
    if (this.#view && this.#source !== undefined) {
      this.#map ??= await parse(this.#source);
      // Starting from the Map on screen keeps each Node where it was.
      const map = await parse(text, { previous: this.#map });
      if (load !== this.#load) return;
      this.#view.setMap(map);
      this.#map = map;
    } else {
      const box = this.#empty();
      const view = await render(text, box);
      if (load !== this.#load) return view?.dispose();
      this.#view = view;
      // The library has put its error in the box instead: leave that free to be scrolled and copied.
      if (!view) this.#shield.remove();
    }
    this.#source = text;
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
