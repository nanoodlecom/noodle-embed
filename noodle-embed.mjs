// noodle-embed — render a nanoodle workflow read-only inside any page.
//
//   See demo.html for complete, working graph links.
//
// The whole workflow travels inside the share URL's fragment, so the element
// decodes and draws it entirely locally — no fetch, no analytics, nothing
// leaves the page. One ES module, zero dependencies. The pure helpers are
// exported for tests; the custom element registers itself only in browsers.

/** Share-link fragment tags understood by decodeShareUrl (mirrors nanoodle):
 *   #g=  base64url(gzip(graph JSON))      #j=  base64url(graph JSON)
 *   #a=  base64url(gzip(app JSON))        #a=u base64url(app JSON)
 * App payloads contribute their `graph` (and `name`, used as the title). */
export function b64urlToBytes(s) {
  // Bound the input before atob allocates, including uncompressed fragments.
  if (s.length > Math.ceil(MAX_INFLATED_BYTES / 3) * 4) throw new Error("payload too large");
  s = s.replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  const bin = atob(s);
  if (bin.length > MAX_INFLATED_BYTES) throw new Error("payload too large");
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Decompressed-size ceiling — a hostile embed src must not balloon memory. */
const MAX_INFLATED_BYTES = 8 * 1024 * 1024;

export async function gunzipText(bytes, maxBytes = MAX_INFLATED_BYTES, signal) {
  signal?.throwIfAborted();
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  const reader = stream.getReader();
  const chunks = [];
  let total = 0;
  const abort = () => { void reader.cancel().catch(() => {}); };
  signal?.addEventListener("abort", abort, { once: true });
  try {
    for (;;) {
      const { done, value } = await reader.read();
      signal?.throwIfAborted();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) { await reader.cancel(); throw new Error("payload too large"); }
      chunks.push(value);
    }
    const out = new Uint8Array(total);
    let off = 0;
    for (const c of chunks) { out.set(c, off); off += c.byteLength; }
    return new TextDecoder().decode(out);
  } finally {
    signal?.removeEventListener("abort", abort);
    reader.releaseLock();
  }
}

/**
 * Decode a nanoodle share URL (or bare "#g=..." fragment) into
 * {graph, name} — name only when an app payload carries one.
 * Throws on anything undecodable; the element catches and falls back.
 */
export async function decodeShareUrl(src, { signal } = {}) {
  signal?.throwIfAborted();
  const hash = src.startsWith("#") ? src : new URL(src).hash;
  let m;
  if ((m = hash.match(/^#([gj])=(.+)$/))) {
    const bytes = b64urlToBytes(m[2]);
    const json = m[1] === "g" ? await gunzipText(bytes, MAX_INFLATED_BYTES, signal) : new TextDecoder().decode(bytes);
    return { graph: JSON.parse(json), name: null };
  }
  if ((m = hash.match(/^#a=(u?)(.+)$/))) {
    const bytes = b64urlToBytes(m[2]);
    const json = m[1] ? new TextDecoder().decode(bytes) : await gunzipText(bytes, MAX_INFLATED_BYTES, signal);
    const app = JSON.parse(json);
    if (!app || typeof app !== "object" || !app.graph) throw new Error("app payload has no graph");
    return { graph: app.graph, name: typeof app.name === "string" ? app.name : null };
  }
  throw new Error("not a nanoodle share link (expected #g= / #j= / #a=)");
}

/** Emoji + label per node type — mirrors the editor's NODE_TYPES registry. */
export const TYPE_META = {
  "text": ["📝", "Text"],
  "upload": ["📷", "Image input"],
  "aupload": ["🎤", "Audio input"],
  "vupload": ["📹", "Video input"],
  "slice-3d": ["🧩", "Slice 3D"],
  "sprite-stack-render": ["🎞️", "Sprite stack render"],
  "render3d": ["🧊", "Render 3D"],
  "mupload": ["📦", "3D input"],
  "choice": ["🔘", "Choice"],
  "join": ["🔗", "Join"],
  "llm": ["🧠", "LLM"],
  "image": ["🖼", "Image"],
  "edit": ["✂️", "Edit"],
  "inpaint": ["🩹", "Inpaint"],
  "resize": ["📐", "Resize / crop"],
  "vision": ["👁", "Vision"],
  "decide": ["⚖️", "Decide"],
  "tvideo": ["🎬", "Text→Video"],
  "ivideo": ["📽️", "Image→Video"],
  "model3d": ["🧊", "3D model"],
  "vedit": ["🎞️", "Video edit"],
  "vframes": ["🎞", "Video → frames"],
  "combine": ["🎬", "Combine videos"],
  "soundtrack": ["🎚", "Soundtrack"],
  "lipsync": ["🎭", "Avatar / lipsync"],
  "music": ["🎵", "Music"],
  "remix": ["🎛", "Remix audio"],
  "tts": ["🗣️", "Speech"],
  "trim": ["✂️", "Trim audio"],
  "extractaudio": ["🔊", "Extract audio"],
  "transcribe": ["🎙️", "Transcribe"],
  "cleanvoice": ["🎧", "Clean voice"],
  "endpoint": ["🔌", "Custom endpoint"],
  "comment": ["💬", "Comment"],
  "draw": ["🎨", "Draw"],
  "audio": ["🗣️", "Speech"],
  "decide-branch": ["⚖️", "Decide"],
  "depthshift": ["🌄", "Depth Shift"],
};

// Shared coordinates for the proportional helper and the responsive component.
function points(graph) {
  const source = Array.isArray(graph?.nodes) ? graph.nodes : [];
  const nodes = [];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const n of source) {
    if (typeof n?.type !== "string" || !Number.isFinite(n.x) || !Number.isFinite(n.y)) continue;
    const x = n.x + (Number.isFinite(n.w) ? n.w : 220) / 2, y = n.y + 60;
    if (!Number.isFinite(x)) continue;
    const [emoji, type] = Object.hasOwn(TYPE_META, n.type) ? TYPE_META[n.type] : ["·", n.type];
    const label = typeof n.name === "string" && n.name.trim() ? n.name.trim() : type;
    nodes.push({ id: n.id, x, y, emoji, label, type });
    x0 = Math.min(x0, x); x1 = Math.max(x1, x);
    y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  if (!nodes.length || !Number.isFinite(x1 - x0) || !Number.isFinite(y1 - y0)) return null;
  return { nodes, x0, y0, dx: x1 - x0, dy: y1 - y0 };
}

function connections(graph, nodes) {
  const at = new Map(nodes.map(n => [n.id, n]));
  const pairs = [];
  for (const link of Array.isArray(graph.links) ? graph.links : []) {
    const a = link?.from && at.get(link.from.node), b = link?.to && at.get(link.to.node);
    if (a && b) pairs.push([a, b]);
  }
  return pairs;
}

/** Fit node centers into the given box while preserving the original proportions. */
export function layoutGraph(graph, w, h, padX = 40, padY = padX) {
  const bounds = points(graph);
  if (!bounds) return null;
  const { x0, y0, dx, dy } = bounds;
  const iw = Math.max(1, w - 2 * padX), ih = Math.max(1, h - 2 * padY);
  const s = Math.min(iw / Math.max(1, dx), ih / Math.max(1, dy));
  const nodes = bounds.nodes.map(({ id, x, y, emoji, label }) => ({
    id, x: padX + (x - x0) * s + (iw - dx * s) / 2,
    y: padY + (y - y0) * s + (ih - dy * s) / 2, emoji, label,
  }));
  const wires = connections(graph, nodes).map(([a,b]) => ({ x1:a.x, y1:a.y, x2:b.x, y2:b.y }));
  return { nodes, wires };
}

const CARD_HEIGHT = 54;
const GAP = 24;
const MARGIN = 10;

/** Keep labels legible at any width. Retain the order of editor columns and
 * the order within each column. On narrow pages, read those columns as rows. */
export function layoutPreview(graph, width, height, cardHeight = CARD_HEIGHT) {
  const bounds = points(graph);
  if (!bounds) return null;
  const columns = [];
  for (const node of bounds.nodes.sort((a, b) => a.x - b.x)) {
    // Small offsets between cards in the editor still read as one column.
    if (!columns.length || node.x - columns.at(-1)[0].x > 140) columns.push([]);
    columns.at(-1).push(node);
  }
  for (const column of columns) column.sort((a, b) => a.y - b.y);
  const inner = Math.max(1, width - MARGIN * 2);
  const capacity = Math.max(1, Math.floor((inner + GAP) / (116 + GAP)));
  const stacked = columns.length > capacity;
  const lines = [];
  for (const column of columns) {
    if (stacked) {
      for (let i = 0; i < column.length; i += capacity) lines.push(column.slice(i, i + capacity));
    } else lines.push(column);
  }
  const longest = lines.reduce((n, line) => Math.max(n, line.length), 0);
  const [across, down] = stacked ? [longest, lines.length] : [lines.length, longest];
  const cardWidth = Math.min(204, Math.floor((inner + GAP) / across) - GAP);
  const fullHeight = Math.max(height, (cardHeight + GAP) * down - GAP + MARGIN * 2);
  const xStep = Math.min(cardWidth + 100, (inner - cardWidth) / Math.max(1, across - 1));
  const yStep = Math.min(Math.max(132, cardHeight + GAP), (fullHeight - cardHeight - MARGIN * 2) / Math.max(1, down - 1));
  const nodes = lines.flat();
  const counts = new Map(), seen = new Map();
  for (const n of nodes) counts.set(n.label, (counts.get(n.label) || 0) + 1);
  let number = 0;
  lines.forEach((line, i) => line.forEach((node, j) => {
    const major = i - (lines.length - 1) / 2, minor = j - (line.length - 1) / 2;
    node.x = width / 2 + xStep * (stacked ? minor : major);
    node.y = fullHeight / 2 + yStep * (stacked ? major : minor);
    node.number = ++number;
    node.sources = [];
    if (counts.get(node.label) > 1) {
      const rank = (seen.get(node.label) || 0) + 1;
      seen.set(node.label, rank);
      node.label += " " + rank;
    }
  }));
  const wires = connections(graph, nodes).map(([a, b]) => {
    b.sources.push(a.number);
    const vertical = stacked ? a.y !== b.y : a.x === b.x;
    if (vertical) {
      const dy = Math.sign(b.y - a.y) * cardHeight / 2;
      return { x1:a.x, y1:a.y + dy, x2:b.x, y2:b.y - dy, vertical };
    }
    const dx = Math.sign(b.x - a.x) * cardWidth / 2;
    return { x1:a.x + dx, y1:a.y, x2:b.x - dx, y2:b.y, vertical };
  });
  return { nodes, wires, cardWidth, cardHeight, fullHeight };
}

/** The URL the "Open in nanoodle" button targets: the share link itself
 *  (normalized to a string), so what opens is exactly what was embedded. */
export function openUrl(src) {
  if (src.startsWith("#")) return "https://nanoodle.com/" + src;
  const u = new URL(src);
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error("expected an HTTP(S) share URL");
  return u.href;
}

// --- the custom element (browser only) ---------------------------------------

const CSS = `
:host { display:block; container-type:inline-size; }
.frame { background:#10131b; border:1px solid #2d3344; border-radius:14px;
  overflow:hidden; font:14px/1.45 system-ui,sans-serif; color:#eff1fa; color-scheme:dark; }
.heading { font-size:16px; font-weight:650; padding:12px 16px 0; overflow-wrap:anywhere; }
.viewport { overflow:auto; scrollbar-width:thin; }
.viewport:focus-visible { outline:2px solid #98dacf; outline-offset:-3px; }
.canvas { position:relative; background:radial-gradient(#292f40 .9px,transparent 1px) 0 0/18px 18px; }
svg { position:absolute; inset:0; width:100%; height:100%; }
path { stroke:#83b7c1; stroke-width:2; fill:none; }
polygon { fill:#83b7c1; }
.node { position:absolute; box-sizing:border-box; height:var(--card-height); width:var(--card-width);
  transform:translate(-50%,-50%); display:flex; align-items:center; gap:7px;
  background:#202534; border:1px solid #474f68; border-radius:10px; padding:6px 10px; }
.node .lbl { max-height:calc(var(--card-height) - 14px); min-width:0;
  overflow:hidden; overflow-wrap:anywhere; font-weight:600; line-height:1.25; }
details { border-top:1px solid #2d3344; padding:0 14px; }
summary { cursor:pointer; padding:11px 0; color:#b5eee3; font-weight:600; }
ol { margin:0 0 16px; padding-left:1.6em; overflow-wrap:anywhere; }
li { padding:4px; }
li::marker { color:#b5eee3; }
li span, .more { color:#bbbed1; }
.more { padding:6px 14px; font-size:12px; }
.foot { display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap;
  padding:10px 14px; background:#191d29; border-top:1px solid #2d3344; }
.brand { color:#f4f4f8; font-weight:600; text-decoration:none; }
.tag { color:#bbbed1; font-size:12px; margin-left:6px; }
.open { background:#bef5e8; color:#111823; font-weight:650; text-decoration:none;
  padding:8px 12px; border-radius:8px; overflow-wrap:anywhere; }
.open:hover { background:#fff; }
.err { padding:28px 16px; text-align:center; color:#c5cada; }
@container (max-width: 480px) { .tag { display:none; } }
@container (max-width: 320px) {
  .brand, .node, .open { font-size:13px; }
  .node { padding:4px 6px; gap:5px; }
  .foot { padding:8px; }
}
@container (max-width: 220px) { .node > [aria-hidden] { display:none; } }
`;

function diagram(lay, title, height, expanded) {
  const { nodes, wires, cardWidth, cardHeight, fullHeight } = lay;
  const paths = wires.map(({ x1, y1, x2, y2, vertical }) => {
    const dx = vertical ? 0 : (x2 - x1) / 2;
    const dy = vertical ? (y2 - y1) / 2 : 0;
    return `<path d="M ${x1} ${y1} C ${x1+dx} ${y1+dy}, ${x2-dx} ${y2-dy}, ${x2} ${y2}" marker-end="url(#arrow)"/>`;
  }).join("");
  const cards = nodes.map(n =>
    `<div class="node" style="left:${n.x}px;top:${n.y}px" title="${esc(n.label)}"><span aria-hidden="true">${esc(n.emoji)}</span><span class="lbl">${esc(n.label)}</span></div>`
  ).join("");
  const steps = nodes.map(({ label, type, sources }) => {
    const kind = type === label ? "" : " · " + esc(type);
    const inputs = sources.length ? ` · From step${sources.length === 1 ? "" : "s"} ${sources.join(", ")}` : "";
    return `<li><strong>${esc(label)}</strong><span>${kind}${inputs}</span></li>`;
  }).join("");
  const summary = `${nodes.length} step${nodes.length === 1 ? "" : "s"} · ${wires.length} connection${wires.length === 1 ? "" : "s"}`;
  const scroll = fullHeight > height;
  return `${title ? `<div class="heading">${esc(title)}</div>` : ""}
    <div class="viewport" style="max-height:${height}px"${scroll ? ' tabindex="0" role="region" aria-label="Scrollable workflow"' : ""}>
      <div class="canvas" style="height:${fullHeight}px;--card-width:${cardWidth}px;--card-height:${cardHeight}px" role="img" aria-label="Workflow with ${summary}. Open the step list for details.">
        <svg aria-hidden="true"><defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="4" markerHeight="4" orient="auto"><polygon points="0,0 10,5 0,10"/></marker></defs>${paths}</svg>
        ${cards}
      </div>
    </div>
    ${scroll ? '<div class="more">Scroll the diagram to see more steps</div>' : ""}
    <details${expanded ? " open" : ""}><summary>${summary}</summary><ol>${steps}</ol></details>`;
}

// Defined only in browsers — Node (tests) has no HTMLElement.
const NoodleEmbed = typeof HTMLElement === "undefined" ? null : class NoodleEmbed extends HTMLElement {
  #revision = 0;
  #decode = null;
  #observer = null;
  #decoded = null;
  static get observedAttributes() { return ["src", "height"]; }
  attributeChangedCallback(name) {
    if (!this.isConnected) return;
    if (name === "height") this.#draw();
    else this.#render();
  }
  connectedCallback() {
    if (!this.#observer && typeof ResizeObserver !== "undefined") {
      let width = this.clientWidth;
      this.#observer = new ResizeObserver(() => {
        if (width === this.clientWidth) return;
        width = this.clientWidth;
        this.#draw();
      });
      this.#observer.observe(this);
    }
    this.#render();
  }
  disconnectedCallback() {
    this.#revision++;
    this.#decode?.abort();
    this.#decode = null;
    this.#observer?.disconnect();
    this.#observer = null;
  }

  async #render() {
    const revision = ++this.#revision;
    this.#decode?.abort();
    const controller = this.#decode = new AbortController();
    const src = this.getAttribute("src") || "";
    this.#decoded = null;
    this.#draw();
    let decoded = null;
    try { decoded = await decodeShareUrl(src, { signal: controller.signal }); } catch {}
    if (!this.isConnected || revision !== this.#revision) return;
    this.#decode = null;
    this.#decoded = decoded;
    this.#draw();
  }

  #draw() {
    if (!this.isConnected) return;
    const src = this.getAttribute("src") || "";
    const decoded = this.#decoded;
    const height = Math.max(160, Math.min(1200, Number(this.getAttribute("height")) || 340));
    const root = this.shadowRoot || this.attachShadow({ mode: "open" });
    const link = (() => { try { return openUrl(src); } catch { return "https://nanoodle.com/"; } })();
    const width = Math.max(1, (this.clientWidth || 640) - 2);
    const lay = decoded && layoutPreview(decoded.graph, width, height);
    const foot = `
      <div class="foot">
        <span><a class="brand" href="https://nanoodle.com/" target="_blank" rel="noopener">🍜 nanoodle</a>
        <span class="tag">Read-only preview</span></span>
        <a class="open" href="${esc(link)}" target="_blank" rel="noopener">Open in nanoodle →</a>
      </div>`;
    const drawFrame = content => {
      root.innerHTML = `<style>${CSS}</style><div class="frame">${content}${foot}</div>`;
    };
    if (lay) {
      const expanded = root.querySelector?.("details")?.open;
      drawFrame(diagram(lay, decoded.name, height, expanded));
      // The same label can wrap differently with each system font. Read
      // all heights together, then fit the diagram once with room for text.
      // Keep exceptional names bounded. The list always has their full text.
      let measured = CARD_HEIGHT;
      for (const label of root.querySelectorAll?.(".lbl") || []) {
        measured = Math.max(measured, Math.min(156, label.scrollHeight + 16));
      }
      if (measured > CARD_HEIGHT) {
        const fitted = layoutPreview(decoded.graph, width, height, measured);
        drawFrame(diagram(fitted, decoded.name, height, expanded));
      }
    } else {
      let message = "Couldn’t read this share link.";
      if (this.#decode && src) message = "Loading workflow…";
      else if (decoded) message = "Nothing to draw in this noodle.";
      else if (/^#(?:example|library|field)=/.test(new URL(link).hash)) {
        message = "This shortcut opens in the editor. Use a full share link to see a preview here.";
      }
      drawFrame(`<div class="err">${message}</div>`);
    }
  }
};

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

if (NoodleEmbed && typeof window !== "undefined" && window.customElements && !customElements.get("noodle-embed")) {
  customElements.define("noodle-embed", NoodleEmbed);
}
