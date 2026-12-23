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
.box { position: absolute; inset: 0 }
.failure { overflow: auto; box-sizing: border-box; padding: 16px; font: 13px/18px monospace;
  color: #fff1e8; background: #1d2b53; overflow-wrap: anywhere }
`;

class MarinerViewer extends HTMLElement {
  static observedAttributes = ["src"];
  #root = this.attachShadow({ mode: "open" });
  #view;
  /** Counts loads, so that one overtaken by another can tell and give up. */
  #load = 0;
  #connected = false;

  connectedCallback() {
    this.#connected = true;
    this.#show();
  }

  attributeChangedCallback() {
    // Until connectedCallback has run, it will see to it: an upgraded element gets both.
    if (this.#connected) this.#show();
  }

  disconnectedCallback() {
    this.#connected = false;
    this.#load++;
    this.#empty();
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
  }

  #fail(message) {
    const box = this.#empty();
    box.classList.add("failure");
    box.setAttribute("role", "alert");
    box.textContent = message;
  }

  /** Takes down what is shown and returns a new box to draw in. */
  #empty() {
    this.#view?.dispose();
    this.#view = undefined;
    const style = document.createElement("style");
    style.textContent = STYLE;
    const box = document.createElement("div");
    box.className = "box";
    this.#root.replaceChildren(style, box);
    return box;
  }
}

customElements.define("mariner-viewer", MarinerViewer);
