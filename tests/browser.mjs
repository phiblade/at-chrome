import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const extension = fileURLToPath(new URL("../extension/", import.meta.url));
const live = process.argv.includes("--live");
const harness = process.argv.includes("--harness");
const context = await chromium.launchPersistentContext("", {
  channel: "chromium",
  executablePath: process.env.CHROME_BIN || undefined,
  headless: true,
  ignoreDefaultArgs: ["--disable-extensions"],
  args: harness ? [] : ["--enable-unsafe-extension-debugging"],
});
const base = "https://github.com/phiblade/at";
const sample = base + "/blob/69024ddc1c058dce9ca350bcdfdb0e58969c1650/examples/count-lines/main.at";
const commit = "https://github.com/phiblade/flecs-at/commit/0c8c897ee5f53d70f90e7e185b4f7b17f9a5f33c";
const page = await context.newPage();
const groups = () => page.evaluate(() =>
  Object.fromEntries([...CSS.highlights].filter(([k]) => k.startsWith("phiblade-at-"))
    .map(([k, v]) => [k.slice(12), Array.from(v, r => r.toString())])));
const waitFor = (kind, text) => page.waitForFunction(([kind, text]) =>
  Array.from(CSS.highlights.get("phiblade-at-" + kind) ?? [], r => r.toString()).includes(text),
  [kind, text], {timeout: 15000});
const rows = lines => '<div aria-hidden="true"><div class="react-code-lines">' + lines.map(([n, html]) =>
  `<div class="react-code-line-contents"><div id="LC${n}" data-testid="code-cell" data-line-number="${n}">${html}</div></div>`
) .join("") + '</div></div>';
const example = rows([[1, 'import * as io, puts from "stdio"'], [2, "struct <span>Po</span>int: x: I64"],
  [3, 'get := () => "🎻&lt;b&gt;" # hi'], [4, ""]]);

const diagnostics = await context.newCDPSession(page);
diagnostics.on("Runtime.exceptionThrown", ({exceptionDetails}) =>
  console.error(exceptionDetails.exception?.description || exceptionDetails.text));
diagnostics.on("Runtime.consoleAPICalled", ({type, args}) => {
  if (type === "warning" || type === "error") console.error(...args.map(arg => arg.value ?? arg.description));
});
await diagnostics.send("Runtime.enable");

try {
  if (harness) {
    // The managed-browser harness runs the shipped JS without an extension install.
    const bundle = await readFile(extension + "content.js", "utf8");
    await page.addInitScript({content:
      `document.addEventListener("DOMContentLoaded", () => { ${bundle}\n }, { once: true });`});

  } else {
    const session = await context.browser().newBrowserCDPSession();
    const { id } = await session.send("Extensions.loadUnpacked", {path: extension});
    assert(id, "Chromium must install the unpacked extension");
    console.log("Installed unpacked extension", id);
  }

  if (live) {
    const response = await page.goto(sample, { waitUntil: "domcontentloaded" });
    assert.equal(response?.status(), 200, "GitHub should serve the public file");
    if (harness) await page.addStyleTag({path: extension + "colors.css"});
    await waitFor("keyword", "import");
    assert((await groups()).function.includes("fgetc"));
    console.log("Public GitHub blob highlighted:", sample);
    for (const layout of ["unified", "split"]) {
      const url = base + "/pull/11/files?diff=" + layout;
      const diff = await page.goto(url, {waitUntil: "domcontentloaded"});
      assert.equal(diff?.status(), 200);
      await waitFor("function", "readLast");
      console.log("Public GitHub PR diff highlighted:", url);
    }
    const diff = await page.goto(commit, {waitUntil: "domcontentloaded"});
    assert.equal(diff?.status(), 200);
    // This commit opens on a Markdown file. Select an At file to mount its diff.
    await page.getByRole("treeitem", {name: "callback.at", exact: true}).locator("a").click();
    await waitFor("type", "CallbackFailed");
    console.log("Public GitHub commit diff highlighted:", commit);
  } else {
    const requests = [];
    await page.route("https://github.com/**", route => {
      requests.push([route.request().method(), route.request().url()]);
      return route.fulfill({
        contentType: "text/html",
        body: '<!doctype html><title>Blob fixture</title><div id="file"></div>',
        headers: harness ? {} : {"Content-Security-Policy": "default-src 'none'; style-src 'self'"},
      });
    });
    await page.goto(base);
    if (harness) await page.addStyleTag({path: extension + "colors.css"});
    await page.locator("#file").evaluate((el, html) => { el.innerHTML = html; }, example);
    assert.deepEqual(await groups(), {});
    await page.evaluate(() => history.pushState({}, "", "/phiblade/at/blob/feature/rooms/src/test.at#L2"));
    await waitFor("keyword", "struct");
    await waitFor("comment", "# hi");
    await waitFor("keyword", "from");
    await waitFor("namespace", "io");
    await waitFor("property", "puts");
    const colors = await page.locator("#LC2").evaluate(el => {
      const property = "--color-prettylights-syntax-keyword";
      return ["rgb(187, 9, 61)", "rgb(251, 112, 135)"].map(color => {
        document.documentElement.style.setProperty(property, color);
        return getComputedStyle(el, "::highlight(phiblade-at-keyword)").color;
      });
    });
    assert.deepEqual(colors, ["rgb(187, 9, 61)", "rgb(251, 112, 135)"]);
    assert((await groups()).type.includes("Po")); // token crosses a nested span
    const original = await page.locator("#LC3").textContent();
    assert.equal(original, 'get := () => "🎻<b>" # hi');
    assert.equal(await page.locator("#LC3").innerHTML(), 'get := () =&gt; "🎻&lt;b&gt;" # hi');
    assert.equal(await page.locator("#LC2 span").count(), 1);
    assert.equal(await page.locator("#LC3").evaluate(el => {
      const selection = getSelection();
      selection.selectAllChildren(el);
      return selection.toString();
    }), original);

    // Reuse a row and replace a whole file during client-side navigation.
    await page.locator("#LC3").evaluate(el => { el.firstChild.data = "return 123"; });
    await waitFor("constant", "123");
    assert(!(await groups()).comment);
    // GitHub also serves a nonvirtualized layout with only an LC id on each source line.
    const fullFile = '<div class="react-code-lines"><div class="react-no-virtualization-wrapper">' +
      '<div id="LC1" class="react-code-text react-file-line">enum Status:</div></div></div>';
    await page.locator("#file").evaluate((el, html) => { el.innerHTML = html; }, fullFile);
    await waitFor("keyword", "enum");
    const legacy = '<table><tr><td class="blob-num">1</td><td id="LC1" class="js-file-line">unless ok: return 0</td></tr></table>';
    await page.locator("#file").evaluate((el, html) => { el.innerHTML = html; }, legacy);
    await waitFor("keyword", "unless");
    await page.evaluate(() => history.pushState({}, "", "/phiblade/at/blob/main/README.md"));
    await page.waitForFunction(() => !CSS.highlights.has("phiblade-at-keyword"));
    await page.goBack();
    await waitFor("keyword", "unless");

    // A virtualized window needs the offscreen opening line of a multiline import.
    const partial = rows([[2, "    World,"], [3, "struct Point: x: I64"]]);
    await page.locator("#file").evaluate((el, html) => {
      const data = document.createElement("script");
      data.type = "application/json";
      data.dataset.target = "react-app.embeddedData";
      data.textContent = JSON.stringify({payload: {codeViewBlobLayoutRoute: {
        path: "src/test.at", StyledBlob: {rawLines: ["import flecs:", "    World,", "struct Point: x: I64"]},
      }}});
      el.innerHTML = html;
      el.append(data);
    }, partial);
    await waitFor("type", "Point");
    assert(!(await groups()).type.includes("World"));
    // The old and new files have independent multiline import state. Their
    // first visible lines may be far from line one, or separated by a hidden hunk.
    const table = (path, body) => `<div class="js-file" data-tagsearch-path="${path}">
      <table class="js-diff-table"><tbody>${body}</tbody></table></div>`;
    const num = (side, n) => n ? `<td class="blob-num" id="diff-test${side}${n}" data-line-number="${n}"></td>`
      : '<td class="blob-num empty-cell"></td>';
    const classic = (marker, code, side = "") => `<td class="js-file-line" ${side && `data-split-side="${side}"`}>
      <span class="blob-code-inner" data-code-marker="${marker}">${code}</span></td>`;
    const unified = (left, right, marker, code) => "<tr>" + num("L", left) + num("R", right)
      + classic(marker, code) + "</tr>";
    const split = "<tr>" + num("L", 9) + classic("-", "import old:", "left")
      + num("R", 15) + classic("+", "struct New", "right") + "</tr><tr>"
      + num("L", 10) + classic("-", "    LeftOnly,", "left") + num("R", 16)
      + classic("+", "    RightOnly,", "right") + "</tr>";
    const diffHtml = table("old.at", split) + table("game.at", unified(41, 50, " ", "import shared:")
      + unified(42, 51, " ", "    Item,") + unified(0, 72, "+", "    AfterGap,")
      + unified(60, 0, "-", "lose()") + unified(0, 73, "+", "gain()"))
      + table("other.c", unified(1, 1, " ", "struct IgnoreMe"));
    await page.evaluate(() => history.pushState({}, "", "/phiblade/at/pull/11/files"));
    await page.locator("#file").evaluate((el, html) => { el.innerHTML = html; }, diffHtml);
    await waitFor("function", "gain");
    const diffColors = await groups();
    assert(diffColors.function.includes("lose"));
    assert(diffColors.type.includes("RightOnly") && diffColors.type.includes("AfterGap"));
    assert(!["LeftOnly", "Item", "IgnoreMe"].some(name => diffColors.type.includes(name)));
    // GitHub's React viewer uses the table label for the path. Only the inner
    // code text may be painted; the marker, line number, and review are UI.
    const modern = '<table data-diff-anchor="diff-file" aria-label="Diff for: src/game.at"><tbody>' +
      '<tr><td class="diff-line-number"><code></code></td><td class="diff-line-number"><code>7</code></td>' +
      '<td class="diff-text-cell" data-line-anchor="diff-fileR7"><code class="diff-text addition">' +
      '<span class="diff-text-marker">+</span><span class="diff-text-inner">struct Modern</span></code></td></tr>' +
      '<tr><td>struct ReviewComment</td></tr></tbody></table>';
    await page.locator("#file").evaluate((el, html) => el.insertAdjacentHTML("beforeend", html), modern);
    await waitFor("type", "Modern");
    assert(!(await groups()).type.includes("ReviewComment"));

    // Signed-in /changes uses data attributes on each cell and on the code's
    // inner element. Exercise this without depending on generated CSS classes.
    await page.evaluate(() => history.pushState({}, "", "/phiblade/at/pull/11/changes"));
    const gutter = (side, n) => n
      ? `<td data-diff-cell="line-number" data-diff-side="${side}" data-line-number="${n}">${n}</td>`
      : `<td data-diff-cell="empty" data-diff-side="${side}"></td>`;
    const codeCell = (side, n, text, marker) => `<td data-diff-cell="text" data-line-number="${n}" data-diff-side="${side}">
      <code><span data-diff-text-marker="true">${marker}</span><div data-diff-text-inner="true">${text}</div></code></td>`;
    const addition = (n, text) => "<tr>" + gutter("left", 0) + gutter("right", n) + codeCell("right", n, text, "+") + "</tr>";
    const section = (path, body) => `<section role="region">
      <div data-diff-header-wrapper><h3><a><code>&lrm;${path}&lrm;</code></a></h3></div>
      <table role="grid"><tbody>${body}</tbody></table></section>`;
    const hunk = '<tr><td data-diff-cell="hunk"><code><div data-diff-text-inner="true">struct Hunk</div></code></td></tr>';
    const pair = "<tr>" + gutter("left", 4) + codeCell("left", 4, "import old:", "-")
      + gutter("right", 6) + codeCell("right", 6, "struct Revised:", "+") + "</tr><tr>"
      + gutter("left", 5) + codeCell("left", 5, "    OldMember,", "-")
      + gutter("right", 7) + codeCell("right", 7, "    NewMember,", "+") + "</tr>";
    await page.locator("#file").evaluate((el, html) => { el.innerHTML = html; },
      section("src/example.at", hunk + addition(1, "import") + addition(2, "    * as geo, Point,")
        + addition(3, 'from "./geometry"') + addition(4, "struct Sample:") + pair)
      + section("src/math.ati", addition(1, "size := (n: I64): I64 => ..."))
      + section("src/plain.c", addition(1, "struct Ignored")));
    await waitFor("type", "Sample");
    const adapted = await groups();
    assert(adapted.keyword.includes("import") && adapted.type.includes("NewMember"));
    assert(adapted.namespace.includes("geo") && adapted.keyword.includes("from"));
    assert(adapted.keyword.includes("...") && adapted.function.includes("size"));
    assert(!["OldMember", "Ignored", "Hunk"].some(name => adapted.type.includes(name)));
    const inSource = await page.evaluate(() => [...CSS.highlights.get("phiblade-at-keyword")].every(
      r => r.startContainer.parentElement.closest('[data-diff-cell="text"] [data-diff-text-inner]')));
    assert(inSource);
    // Enter a standalone commit with just a Markdown diff mounted. GitHub
    // mounts the selected At file later, even when the URL stays the same.
    await page.evaluate(url => history.pushState({}, "", url), commit);
    await page.locator("#file").evaluate((el, html) => { el.innerHTML = html; },
      modern.replace("src/game.at", "README.md").replace("struct Modern", "struct Ignored"));
    await page.waitForFunction(() => !CSS.highlights.has("phiblade-at-keyword"));
    await page.locator("#file").evaluate((el, html) => el.insertAdjacentHTML("beforeend", html),
      modern.replace("src/game.at", "src/callback.at").replace("struct Modern", "struct CallbackFailed:"));
    await waitFor("type", "CallbackFailed");
    assert(!(await groups()).type.includes("Ignored"));
    await page.evaluate(() => history.pushState({}, "", location.pathname + ".patch"));
    await page.waitForFunction(() => !CSS.highlights.has("phiblade-at-keyword"));
    await page.goBack();
    await waitFor("type", "CallbackFailed");
    await page.locator("#file").evaluate(el => el.replaceChildren());
    await page.waitForFunction(() => !CSS.highlights.has("phiblade-at-keyword"));
    assert.equal(requests.length, 1, "the fixture should receive only its initial document request");
    console.log("File views, PR and commit diffs, SPA navigation, virtual rows, and source preservation passed.");
  }
} catch (error) {
  console.error("Blob view", page.url(), await page.title(), "highlight groups", Object.keys(await groups()));
  console.error(await page.evaluate(() => ({
    headings: [...document.querySelectorAll("h1, h2")].slice(0, 8).map(el => el.textContent.trim()),
    cells: document.querySelectorAll('[data-testid="code-cell"]').length,
    firstLine: document.getElementById("LC1")?.outerHTML.slice(0, 700),
    sourceContainer: document.querySelector('[data-testid="code-cell"]')?.parentElement?.parentElement?.className,
    embedded: !!document.querySelector('script[data-target="react-app.embeddedData"]'),
  })));
  throw error;
} finally {
  await context.close();
}
