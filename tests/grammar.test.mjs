import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { loadGrammar, colorFor } from "../src/grammar.js";
import { atBlob } from "../src/blob.js";

const grammar = await loadGrammar(await readFile(new URL("../node_modules/vscode-oniguruma/release/onig.wasm", import.meta.url)));

function tokenize(lines) {
  let state = null;
  return lines.map(line => {
    const result = grammar.tokenizeLine(line, state);
    state = result.ruleStack;
    return result.tokens.map(t => [line.slice(t.startIndex, t.endIndex), t.scopes.at(-1), colorFor(t.scopes)]);
  });
}

test("uses the At scopes for functions, pointer types, escapes and comments", () => {
  const [decl, body] = tokenize(['move := (row: ~World@): Void =>', '    print("🎻\\n") #@']);
  for (const [word, color] of [["move", "function"], [":=", "keyword"], ["World", "type"], ["@", "keyword"]]) {
    assert(decl.some(([text, , kind]) => text === word && color === kind));
  }
  assert(body.some(([text, , kind]) => text === "\\n" && kind === "escape"));
  assert(body.some(([text, , kind]) => text === "#@" && kind === "comment"));
});

test("carries multiline import state and exits it at the next declaration", () => {
  const [, member, end] = tokenize(["import flecs:", "    World,", "struct Point: x: I64"]);
  assert(member.some(([text, scope]) => text === "World" && scope === "variable.other.at"));
  assert(end.some(([text, , kind]) => text === "Point" && kind === "type"));
});

test("activates on repository blob paths only", () => {
  for (const path of ["/org/repo/blob/main/a.at", "/org/repo/blob/feature/rooms/src/a%20b.at"]) assert(atBlob(path));
  for (const path of ["/org/repo/pull/1/files", "/org/repo/tree/main/a.at", "/org/repo/blob/main/README.md", "/org/repo/edit/main/a.at"]) assert(!atBlob(path));
});
