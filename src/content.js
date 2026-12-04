import { loadGrammar, colorFor } from "./grammar.js";
import { atBlob, cells, readCell, embeddedLines, addRanges } from "./blob.js";
import { isPullDiff, diffCells, diffMetadata, paintDiff } from "./diff.js";

const prefix = "phiblade-at-";
let watched = cells;
const observer = new MutationObserver(records => {
  if (records.some(record => {
    if (record.type === "attributes")
      return record.target.matches(watched === diffCells ? diffMetadata : cells);
    const target = record.target.parentElement;
    if (target?.closest(watched) || record.target.closest?.(watched)) return true;
    return [...record.addedNodes, ...record.removedNodes].some(node =>
      node.nodeType === Node.ELEMENT_NODE && (node.matches(watched) || node.querySelector(watched)));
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
  if (isPullDiff(path)) {
    const groups = await paintDiff(grammar ??= loadGrammar(), () => version === revision);
    if (groups && version === revision) publish(groups);
    return;
  }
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

  const tokenizer = grammar ??= loadGrammar();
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
  publish(groups);
}

function publish(groups) {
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
  watched = isPullDiff(path) ? diffCells : cells;
  if (watched === cells && !atBlob(path)) return;
  observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true,
    attributeFilter: ["data-line-number", "data-file-path", "data-tagsearch-path", "aria-label", "data-line-anchor",
      "data-diff-cell", "data-diff-side", "id"] });
  schedule();
}

window.navigation?.addEventListener("currententrychange", navigate);
window.addEventListener("popstate", navigate);
document.addEventListener("turbo:load", navigate);
navigate();
