import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import textmate from "vscode-textmate";
import oniguruma from "vscode-oniguruma";
import upstream from "../grammar/at.tmLanguage.json" with {type: "json"};
import { loadGrammar } from "../src/grammar.js";

await oniguruma.loadWASM(await readFile(new URL("../node_modules/vscode-oniguruma/release/onig.wasm", import.meta.url)));
const reference = await new textmate.Registry({
  onigLib: Promise.resolve({
    createOnigScanner: patterns => new oniguruma.OnigScanner(patterns),
    createOnigString: text => new oniguruma.OnigString(text),
  }),
  loadGrammar: async () => upstream,
}).loadGrammar(upstream.scopeName);
const browser = loadGrammar();

const files = process.argv.slice(2);
const sources = [
  ["language constructs", [
    "import game.world as w", "import flecs:", "    Entity,", "    World",
    'import * from "./geometry"', 'import * as geo, Point, distance as d from "./geometry"',
    'import from as start from "ranges"', "import", "    * as io,", "    puts, # print",
    'from "stdio"', "from := 5", 'header "cpu.h"', 'size := (x: Int): Int => ...',
    "identity := <T>(value: T) => value", "n: ~I64 := ?initial", "initial = 4",
    "struct Player: health: ~I64", "alias Action = (I64): I64 throws Broken",
    "enum Code from 0 to 10 by 2:", '    Name = "😄"', "render := (actor: ~w.Actor@): Void =>",
    "    for i from n to (limit + 1) by 2:", "        actors[i] @= @actor",
    "    move(actor)!", "    move(actor)  !: *: cleanup()", "    move(actor) != 0",
    "    move(actor) !*: cleanup()", "    move(actor) ?*:", "    read() ?_: 0", "    read() !_: 0",
    "    read()!_: 42", "    n := ?_count", "    read()?*2",
    "    unless ok: panic Broken{}", "    flags := 0xff | 0o10", "    spawn(..parts)?",
    '    print("😄\\n") # punctuation !: @=', '    byte := b"\\x0a"', '    rune := c"\\u{1234}"',
  ]],
  ...await Promise.all(files.map(async file => [file, (await readFile(file, "utf8")).split(/\r?\n/)])),
];
let count = 0;
for (const [name, lines] of sources) {
  let expectedState = null, actualState = null;
  for (const [index, line] of lines.entries()) {
    const expected = reference.tokenizeLine(line, expectedState);
    const actual = browser.tokenizeLine(line, actualState);
    assert.deepEqual(actual.tokens, expected.tokens, `${name}:${index + 1}`);
    expectedState = expected.ruleStack;
    actualState = actual.ruleStack;
    count++;
  }
}
console.log(`Matched VS Code token boundaries and scopes on ${count} lines.`);
