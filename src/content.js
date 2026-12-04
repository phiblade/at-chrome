import wasmBase64 from "vscode-oniguruma/release/onig.wasm";
import { loadGrammar, colorFor } from "./grammar.js";
import { atBlob, cells, readCell, embeddedLines, addRanges } from "./blob.js";

const prefix = "phiblade-at-";
const observer = new MutationObserver(records => {
  if (records.some(record => {
    if (record.type === "attributes" && record.target.matches(cells)) return true;
    const target = record.target.parentElement;
    if (target?.closest(cells) || record.target.closest?.(cells)) return true;
    return [...record.addedNodes, ...record.removedNodes].some(node =>
      node.nodeType === Node.ELEMENT_NODE && (node.matches(cells) || node.querySelector(cells)));
  })) schedule();
});
let path;
let pending;
let revision = 0;
let grammar;
let cache = [];
let painted = [];

function clear() {
  for (const name of painted) CSS.highlights.delete(name);
  painted = [];
}

function schedule() {
  revision++;
  if (pending) return;
  pending = requestAnimationFrame(() => {
    pending = 0;
    paint(revision).catch(error => {
      clear();
      console.warn("At syntax highlighting is unavailable.", error.message);
    });
  });
}

async function paint(version) {
  const rows = Array.from(document.querySelectorAll(cells), cell => ({
    index: Number(cell.dataset.lineNumber ?? cell.id.slice(2)) - 1,
    ...readCell(cell),
  }));
  if (!rows.length) { clear(); return; }
  const last = rows.at(-1).index;
  if (!Number.isSafeInteger(last) || last < 0 || last >= 20000) { clear(); return; }
  const contiguous = rows.every((r, i) => r.index === i);
  const source = contiguous ? null : embeddedLines(path, rows);
  if (!contiguous && !source) { clear(); return; }

  // Decode the bundled engine only when a file actually needs it.
  grammar ??= loadGrammar(Uint8Array.from(atob(wasmBase64), c => c.charCodeAt(0)).buffer);
  const tokenizer = await grammar;
  if (version !== revision) return;
  const groups = new Map();
  let visible = 0;
  let sliceStart = performance.now();
  for (let i = 0; i <= last; i++) {
    const row = rows[visible]?.index === i ? rows[visible++] : null;
    const text = row?.text ?? source?.[i];
    if (typeof text !== "string" || text.length > 20000) { clear(); return; }
    if (cache[i]?.text !== text) {
      cache.length = i;
      const result = tokenizer.tokenizeLine(text, cache[i - 1]?.state ?? null, 50);
      if (result.stoppedEarly) { clear(); return; }
      cache.push({ text, state: result.ruleStack, tokens: result.tokens });
    }
    if (row) addRanges(groups, cache[i].tokens, row.nodes, colorFor);
    if (performance.now() - sliceStart > 12) {
      await new Promise(resolve => setTimeout(resolve, 0));
      if (version !== revision) return;
      sliceStart = performance.now();
    }
  }
  clear();
  for (const [kind, group] of groups) {
    const name = prefix + kind;
    CSS.highlights.set(name, group);
    painted.push(name);
  }
}

function navigate() {
  if (path === location.pathname) return;
  path = location.pathname;
  revision++;
  observer.disconnect();
  if (pending) cancelAnimationFrame(pending);
  pending = 0;
  cache = [];
  clear();
  if (!atBlob(path)) return;
  observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributeFilter: ["data-line-number", "id"] });
  schedule();
}

window.navigation?.addEventListener("currententrychange", navigate);
window.addEventListener("popstate", navigate);
document.addEventListener("turbo:load", navigate);
navigate();
