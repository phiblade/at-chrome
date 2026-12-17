import { isDiffPage } from "../src/diff.js";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { loadGrammar, colorFor } from "../src/grammar.js";
import { atBlob } from "../src/blob.js";

const grammar = loadGrammar();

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

test("colors the type keyword and name on field-bearing declarations", () => {
  for (const name of ["Blah", "ecs_entities_t"]) {
    const [header, field] = tokenize([`type ${name}:`, "  a: Int"]);
    assert(header.some(([text, , kind]) => text === "type" && kind === "keyword"));
    assert(header.some(([text, , kind]) => text === name && kind === "type"));
    assert(field.some(([text, , kind]) => text === "Int" && kind === "type"));
  }
});

test("activates on repository blob paths only", () => {
  for (const path of ["/org/repo/blob/main/a.at", "/org/repo/blob/main/a.ati", "/org/repo/blob/feature/rooms/src/a%20b.at"]) assert(atBlob(path));
  for (const path of ["/org/repo/pull/1/files", "/org/repo/tree/main/a.at", "/org/repo/blob/main/README.md", "/org/repo/blob/main/a.ati.c", "/org/repo/edit/main/a.at"]) assert(!atBlob(path));
});

test("recognizes PR and standalone commit diffs", () => {
  for (const suffix of ["files", "files/", "changes", "changes/12ab34c", "commits/12ab34c"])
    assert(isDiffPage("/org/repo/pull/12/" + suffix));
  assert(isDiffPage("/phiblade/flecs-at/commit/0c8c897ee5f53d70f90e7e185b4f7b17f9a5f33c"));
  assert(isDiffPage("/org/repo/commit/12ab34c/"));
  for (const path of ["/org/repo/commits/main", "/org/repo/commit/12ab34c.diff",
                      "/org/repo/commit/12ab34c.patch", "/org/repo/pull/12", "/org/repo/pull/12/commits", "/org/repo/issues/12", "/org/repo/pulls/files"])
    assert(!isDiffPage(path));
});

test("highlights current aliases, module paths, enum values and allocator calls", () => {
  const [alias, qualifiedType, enumHeader, call, allocators] = tokenize([
    'alias run = $engine.systems.step',
    'alias Handle = $engine.types.Handle',
    'enum Direction:',
    'answer := valueof(Direction.South)',
    'free(alloc(42)); realloc(ptr, 2); stdlib.free(ptr)',
  ]);
  const has = (tokens, text, scope) => tokens.some(([value, kind]) => value === text && kind === scope);
  assert(has(alias, "alias", "storage.type.alias.at"));
  assert(has(alias, "$engine.systems", "entity.name.namespace.at"));
  assert(has(qualifiedType, "Handle", "entity.name.type.at"));
  assert(has(qualifiedType, "$engine.types", "entity.name.namespace.at"));
  assert(has(enumHeader, "Direction", "entity.name.type.enum.at"));
  assert(has(call, "valueof", "support.function.builtin.at"));
  assert(has(allocators, "alloc", "entity.name.function.at"));
  assert(has(allocators, "free", "entity.name.function.at"));
  assert(has(allocators, "realloc", "support.function.builtin.at"));
});

test("scopes import lists, contextual from, and paths without leaking into other code", () => {
  const [star, mixed, named, , member, rename, source, statement, loop] = tokenize([
    'import * from "./geometry"',
    'import * as geo, Point, measure as distance from "../geometry" # step',
    'import from as start from "ranges"',
    'import',
    '    * as io, # from "comment"',
    '    puts as print,',
    'from "stdio"',
    'from := print("from")',
    'for n from 0 to 5:',
  ]);
  const has = (line, word, color) => assert(line.some(([value, , kind]) => value === word && kind === color), word);
  has(star, "*", "keyword");
  has(star, "from", "keyword");
  has(mixed, "geo", "namespace");
  has(mixed, "Point", "type");
  has(mixed, "distance", "property");
  has(mixed, '"../geometry"', "string");
  has(mixed, "# step", "comment");
  has(named, "from", "property");
  has(named, "from", "keyword");
  has(member, "io", "namespace");
  has(member, '# from "comment"', "comment");
  has(rename, "print", "property");
  has(source, "from", "keyword");
  has(statement, "print", "function");
  assert(!statement.some(([text, , kind]) => text === "from" && kind === "keyword"));
  assert(loop.some(([text, scope]) => text === "from" && scope === "keyword.control.loop.at"));
});

test("distinguishes generic declarations, deferred inputs, and interface bodies", () => {
  const [header, generic, input, call, stub] = tokenize([
    'header "example.h"', 'id := <item>(x: item) => x', 'n := ?initial',
    'read()?', 'size := (x: Int): Int => ...',
  ]);
  const has = (line, word, name) => assert(line.some(([value, scope]) => value === word && scope === name), word);
  has(header, "header", "keyword.control.header.at");
  has(generic, "id", "entity.name.function.at");
  has(generic, "item", "entity.name.type.parameter.at");
  has(input, "initial", "variable.other.placeholder.at");
  has(call, "?", "keyword.operator.exception.at");
  has(stub, "...", "keyword.operator.interface.at");
});

test("recognizes all four single-arm handlers without consuming placeholders or products", () => {
  for (const op of ["?*:", "!*:", "?_:", "!_:"]) {
    for (const gap of [" ", ""]) {
      const [line] = tokenize([`read()${gap}${op} fallback()`]);
      assert(line.some(([token, scope]) => token === op && scope === "keyword.operator.exception.at"), op);
    }
  }
  const [placeholder, multiply] = tokenize(["n := ?_count", "read()?*2"]);
  assert(placeholder.some(([t, scope]) => t === "_count" && scope === "variable.other.placeholder.at"));
  assert(multiply.some(([t, scope]) => t === "*" && scope === "keyword.operator.arithmetic.at"));
});
