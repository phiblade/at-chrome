import textmate from "vscode-textmate";
import oniguruma from "vscode-oniguruma";
import grammar from "../grammar/at.tmLanguage.json" with { type: "json" };

export async function loadGrammar(bytes) {
  await oniguruma.loadWASM(bytes);
  const registry = new textmate.Registry({
    onigLib: Promise.resolve({
      createOnigScanner: patterns => new oniguruma.OnigScanner(patterns),
      createOnigString: text => new oniguruma.OnigString(text),
    }),
    loadGrammar: async scope => scope === grammar.scopeName ? grammar : null,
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
    if (scope.startsWith("variable.other.property")) return "property";
  }
  return null;
}
