/** `<mariner-viewer src="…">`: draws the Source in a file, read-only. */
import { render } from "mariner-js";

/** The text of the file at `src`, resolved against the page. */
const read = async (src) => {
  const response = await fetch(src, { cache: "no-cache" });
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
.failure { overflow: auto; box-sizing: border-box; padding: 16px; font: 13px/18px monospace;
  color: #fff1e8; background: #1d2b53; overflow-wrap: anywhere }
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
  static observedAttributes = ["src"];
  #root = this.attachShadow({ mode: "open" });
  #view;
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

  attributeChangedCallback() {
    // Until connectedCallback has run, it will see to it: an upgraded element gets both.
    if (this.#connected) this.#show();
  }

  disconnectedCallback() {
    this.#connected = false;
    this.#load++;
    this.#listening.abort();
    this.#deactivate();
    this.#empty();
  }

  #deactivate() {
    this.#shield.hidden = false;
  }

  async #show() {
    const load = ++this.#load;
    const src = this.getAttribute("src");
    if (!src) return void this.#empty();
    let source;
    try {
      source = await read(src);
    } catch (error) {
      if (load === this.#load) this.#fail(`Could not read ${src}: ${error.message}`);
      return;
    }
    if (load !== this.#load) return;
    const box = this.#empty();
    const view = await render(source, box);
    if (load !== this.#load) return view?.dispose();
    this.#view = view;
    // The library has put its error in the box instead: leave that free to be scrolled and copied.
    if (!view) this.#shield.remove();
  }

  #fail(message) {
    const box = this.#empty();
    box.classList.add("failure");
    box.setAttribute("role", "alert");
    box.textContent = message;
    this.#shield.remove();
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
