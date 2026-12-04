import { build } from "esbuild";
import { copyFile, mkdir } from "node:fs/promises";

await build({
  entryPoints: ["src/content.js"], outfile: "extension/content.js", bundle: true,
  minify: true, target: "chrome111", platform: "browser", format: "iife",
  define: { "process.env.VSCODE_TEXTMATE_DEBUG": "false" },
});
await copyFile("node_modules/vscode-oniguruma/release/onig.wasm", "extension/onig.wasm");
await mkdir("extension/notices", { recursive: true });
for (const [packageName, files] of Object.entries({
  "vscode-oniguruma": ["LICENSE.txt", "NOTICES.txt"],
  "vscode-textmate": ["LICENSE.md", "ThirdPartyNotices.txt"],
})) {
  for (const file of files) {
    await copyFile(`node_modules/${packageName}/${file}`, `extension/notices/${packageName}-${file}`);
  }
}
