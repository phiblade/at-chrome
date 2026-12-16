export const cells = '.react-code-lines [data-testid="code-cell"][data-line-number], .react-code-lines .react-file-line[id^="LC"], td.js-file-line[id^="LC"]';

export function atBlob(path) {
  return /^\/[^/]+\/[^/]+\/blob\/.+\/[^/]+\.ati?$/.test(path);
}

export function readCell(cell) {
  const nodes = [];
  const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
  let text = "";
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const decoration = node.parentElement.closest('button, [aria-hidden="true"]');
    if (decoration && cell.contains(decoration)) continue;
    nodes.push({ node, start: text.length });
    text += node.data;
  }
  return { nodes, text: text === "\n" ? "" : text };
}

// Virtualized file views can mount a window starting halfway through a rule.
// Only use embedded lines belonging to this file and matching the visible rows.
export function embeddedLines(path, rows) {
  for (const script of document.querySelectorAll('script[data-target="react-app.embeddedData"]')) {
    try {
      const json = script.textContent;
      if (json.length > 4_000_000) continue;
      const route = JSON.parse(json)?.payload?.codeViewBlobLayoutRoute;
      const lines = route?.StyledBlob?.rawLines;
      if (!route?.path || !decodeURIComponent(path).endsWith("/" + route.path)) continue;
      if (Array.isArray(lines) && rows.every(r => lines[r.index] === r.text)) return lines;
    } catch { /* GitHub may replace this node during navigation. */ }
  }
  return null;
}

export function addRanges(groups, tokens, nodes, colorFor) {
  // Token offsets and DOM Range offsets both count UTF-16 code units.
  let first = 0;
  for (const token of tokens) {
    const kind = colorFor(token.scopes);
    if (!kind) continue;
    while (first < nodes.length && nodes[first].start + nodes[first].node.length <= token.startIndex) first++;
    for (let i = first; i < nodes.length && nodes[i].start < token.endIndex; i++) {
      const { node, start } = nodes[i];
      const lo = Math.max(0, token.startIndex - start);
      const hi = Math.min(node.length, token.endIndex - start);
      if (hi <= lo) continue;
      const range = new Range();
      range.setStart(node, lo);
      range.setEnd(node, hi);
      if (!groups.has(kind)) groups.set(kind, new Highlight());
      groups.get(kind).add(range);
    }
  }
}
