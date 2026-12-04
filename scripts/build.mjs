import { build } from "esbuild";
import { copyFile, mkdir, readdir } from "node:fs/promises";

const bundle = await build({
  entryPoints: ["src/content.js"], outfile: "extension/content.js", bundle: true,
  minify: true, target: "chrome130", platform: "browser", format: "iife", metafile: true,
});
await mkdir("extension/notices", { recursive: true });
const packages = new Set(Object.keys(bundle.metafile.inputs)
  .map(path => path.match(/^node_modules\/((?:@[^/]+\/)?[^/]+)/)?.[1]).filter(Boolean));
for (const name of packages) {
  const directory = "node_modules/" + name;
  const notices = (await readdir(directory)).filter(f => /license|notice/i.test(f));
  if (!notices.length) throw new Error("Missing license notice for " + name);
  for (const file of notices) {
    await copyFile(`${directory}/${file}`, `extension/notices/${name.replace("/", "-")}-${file}`);
  }
}
