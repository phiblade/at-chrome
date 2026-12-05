import { readCell, addRanges } from "./blob.js";
import { colorFor } from "./grammar.js";

const markedCell = 'td[data-diff-cell="text"]';
const tables = `table.js-diff-table, table[data-diff-anchor], table[aria-label^="Diff for: "], table:has(> tbody > tr > ${markedCell})`;
const source = `td.js-file-line > .blob-code-inner[data-code-marker], td.diff-text-cell .diff-text .diff-text-inner, ${markedCell} [data-diff-text-inner]`;
export const diffCells = `td.js-file-line, td.diff-text-cell, ${markedCell}, [data-diff-header-wrapper] h3`;
export const diffMetadata = tables + ', .js-file, [data-file-path], [data-line-anchor], [data-diff-cell], .blob-num';
const tokenCache = new WeakMap();

export function isDiffPage(path) {
  if (/^\/[^/]+\/[^/]+\/commit\/[a-f\d]{7,64}\/?$/i.test(path)) return true;
  return /^\/[^/]+\/[^/]+\/pull\/\d+\/(?:(?:files|changes)(?:\/[a-f\d]{7,64})?|commits\/[a-f\d]{7,64})\/?$/.test(path);
}

function filePath(table) {
  const classic = table.closest(".js-file");
  const region = table.closest('[role="region"], [id^="diff-"]');
  const path = classic?.dataset.tagsearchPath ?? classic?.querySelector(".file-header[data-path]")?.dataset.path
    ?? table.closest("[data-file-path]")?.dataset.filePath
    ?? table.getAttribute("aria-label")?.match(/^Diff for: (.+)$/)?.[1]
    ?? region?.querySelector("[data-diff-header-wrapper] h3 code")?.textContent;
  return path?.replace(/[\u200e\u200f\u2066-\u2069]/g, "").trim();
}

// In unified view one context cell belongs to both versions. In split view each
// source cell has its own preceding line-number cell. Hunk headers have neither.
function lineNumbers(cell) {
  const td = cell.closest("td");
  const row = td.parentElement;
  if (td.matches(markedCell)) {
    const lines = [0, 0];
    // Each split cell owns one side. A unified context cell can have both gutters.
    if (row.querySelectorAll(`:scope > ${markedCell}`).length === 1) {
      for (const gutter of row.querySelectorAll(':scope > [data-diff-cell="line-number"]'))
        lines[gutter.dataset.diffSide === "left" ? 0 : 1] = Number(gutter.dataset.lineNumber);
    }
    if (td.dataset.lineNumber)
      lines[td.dataset.diffSide === "left" ? 0 : 1] = Number(td.dataset.lineNumber);
    return lines;
  }
  const numbers = [...row.querySelectorAll(":scope > .blob-num, :scope > .diff-line-number, :scope > .new-diff-line-number")];
  const split = td.hasAttribute("data-split-side") || row.querySelectorAll(":scope > td.diff-text-cell").length > 1;
  if (split) {
    const line = td.dataset.lineAnchor ?? td.previousElementSibling?.id ?? "";
    const anchor = line.match(/([LR])(\d+)$/);
    const left = td.dataset.splitSide === "left" || td.dataset.diffSide === "left" || anchor?.[1] === "L";
    const n = Number(anchor?.[2] ?? td.previousElementSibling?.textContent);
    return left ? [n, 0] : [0, n];
  }
  return numbers.map(num => Number(num.dataset.lineNumber ?? num.textContent));
}

export async function paintDiff(tokenizer, current) {
  const groups = new Map();
  let sliceStart = performance.now();
  let count = 0;
  for (const table of document.querySelectorAll(tables)) {
    if (!filePath(table)?.endsWith(".at")) continue;
    const states = [null, null];
    const previous = [0, 0];
    for (const cell of table.querySelectorAll(source)) {
      if (++count > 20000) return groups;
      const { text, nodes } = readCell(cell);
      const numbers = lineNumbers(cell);
      const saved = tokenCache.get(cell);
      const entries = saved?.text === text ? saved.entries : [];
      let display;
      for (let side = 0; side < 2; side++) {
        const n = numbers[side];
        if (!Number.isSafeInteger(n) || n <= 0) continue;
        const state = previous[side] + 1 === n ? states[side] : null;
        let entry = entries.find(entry => entry.state === state);
        if (!entry) {
          const result = text.length <= 20000 ? tokenizer.tokenizeLine(text, state, 50) : null;
          entry = { state, result };
          if (entries.length >= 2) entries.shift();
          entries.push(entry);
        }
        previous[side] = n;
        display = entry.result;
        states[side] = display && !display.stoppedEarly ? display.ruleStack : null;
      }
      tokenCache.set(cell, { text, entries });
      if (display && !display.stoppedEarly) addRanges(groups, display.tokens, nodes, colorFor);
      if (performance.now() - sliceStart > 12) {
        await new Promise(resolve => setTimeout(resolve, 0));
        if (!current()) return null;
        sliceStart = performance.now();
      }
    }
  }
  return groups;
}
