import { Registry } from "@shikijs/vscode-textmate";
import { createJavaScriptRegexEngine, defaultJavaScriptRegexConstructor } from "@shikijs/engine-javascript";
import grammar from "../grammar/at.tmLanguage.json" with { type: "json" };

export function loadGrammar() {
  const engine = createJavaScriptRegexEngine({
    regexConstructor(pattern) {
      // Oniguruma's keep operator consumes whitespace but starts the token at '!'.
      // JavaScript can express this one upstream rule with a variable-length lookbehind.
      const keep = String.raw`(?<=\))[ \t]*\K!(?!=)`;
      const behind = String.raw`(?<=\)[ \t]*)!(?!=)`;
      return defaultJavaScriptRegexConstructor(pattern.replace(keep, behind));
    },
  });
  const registry = new Registry({
    onigLib: { createOnigScanner: engine.createScanner, createOnigString: engine.createString },
    loadGrammar: scope => scope === grammar.scopeName ? grammar : null,
  });
  return registry.loadGrammar(grammar.scopeName);
}

// More specific inner scopes win, e.g. an escape inside a quoted string.
export function colorFor(scopes) {
  for (let i = scopes.length - 1; i >= 0; i--) {
    const scope = scopes[i];
    if (scope.startsWith("comment.")) return "comment";
    if (scope.startsWith("constant.character.escape")) return "escape";
    if (scope.startsWith("string.") || scope.startsWith("constant.character.")) return "string";
    if (scope.startsWith("constant.")) return "constant";
    if (scope.startsWith("keyword.") || scope.startsWith("storage.")) return "keyword";
    if (scope.startsWith("support.type.") || scope.startsWith("entity.name.type")) return "type";
    if (scope.startsWith("entity.name.function") || scope.startsWith("support.function.")) return "function";
    if (scope.startsWith("entity.name.namespace")) return "namespace";
    if (scope.startsWith("variable.other.property") || scope === "variable.other.import.at" ||
        scope === "variable.other.placeholder.at") return "property";
  }
  return null;
}
