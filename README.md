# At syntax for GitHub

Read At source (`.at`) and generated interfaces (`.ati`) on GitHub in color. The extension runs the At VS Code TextMate grammar in your browser and uses GitHub’s theme colors. Open a source file, a commit, or the **Files changed** tab of a pull request. [Example file](https://github.com/phiblade/at/blob/main/examples/point-demo/src/main.at) · [Example PR diff](https://github.com/phiblade/at/pull/50/files)

## Install in Chrome

1. Clone this repository or download and extract its ZIP. [Download ZIP](https://github.com/phiblade/at-chrome/archive/refs/heads/main.zip)
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and select the **extension** folder inside the checkout. It contains `manifest.json` and the built tokenizer.
4. Refresh an open GitHub tab and open a `.at` file. In `import * as geo, Point from "./geometry"`, check the keyword color on `import`, `as` and `from`, the namespace color on `geo`, and the string color on the path.

Keep that folder on disk. To update, pull the repository or replace the extracted files, click **Reload** on the extension card, and refresh the GitHub tab. Use Chrome 130 or newer in a profile that allows unpacked extensions.

## Scope and privacy

Chrome grants the content script access to `https://github.com/*` so following a link into an At file also works during GitHub’s client-side navigation. It colors ordinary `.at` and `.ati` file views and the changed lines and surrounding context in unified and split diffs on commits and pull requests. Public and signed-in private repositories use the same code. GitHub keeps its own colors for diff markers, review comments, and other file types.

The content script includes the grammar, a TextMate tokenizer, and a JavaScript regex engine. Highlighting makes no network requests. The extension has no backend, telemetry, storage, account integration, or background service. It reads the file GitHub has already displayed and sets browser highlight ranges on its existing text. Selection, copying, and line anchors continue to use GitHub’s original DOM.

On a diff, the tokenizer tracks old and new line numbers separately and starts fresh after a gap in the displayed source. Expand more context to include the opening lines of a multiline construct. For partially mounted file views, the renderer uses preceding lines from GitHub’s embedded page data when they match the visible file. It leaves unsupported views in GitHub’s own colors. Tokenization is bounded at 20,000 lines and 20,000 UTF-16 code units per line to keep large or minified files responsive.

## Development

Use Node.js 22 or newer. The checked-in `extension/` folder is ready to install. To rebuild and run the tests:

```sh
npm ci
npm run build
npx playwright-core install chromium
npm test
npm run test:live
```

The default browser test installs the actual extension in a temporary Chromium profile and serves a local fixture under a GitHub file URL. It exercises highlighting, client-side navigation, nested text nodes, recycled rows, and copying. The live smoke test opens a pinned public At file, both layouts of a public PR, and an At file in a standalone commit. Set `CHROME_BIN` to a compatible local Chromium 137+ executable to use it for these tests. In a managed browser that prohibits unpacked extensions, `npm run test:harness` exercises the packaged renderer on the fixture without installing it.

## Grammar and artwork

`grammar/at.tmLanguage.json` is an unchanged copy of the At VS Code grammar at revision `2016cd0`. Refresh it by copying `editors/vscode/syntaxes/at.tmLanguage.json` from an At checkout, updating this revision, rebuilding, and running the tests. The icons are scaled copies of the PhiBlade artwork in that extension. The browser engine translates one Oniguruma keep operator in the exception rule into an equivalent JavaScript lookbehind. `node tests/parity.mjs [file.at ...]` compares token boundaries and scopes with VS Code’s Oniguruma engine. Runtime dependency notices ship in `extension/notices/`. [At grammar](https://github.com/phiblade/at/blob/2016cd054abf5b2b81627b1305418d9ec5e02e49/editors/vscode/syntaxes/at.tmLanguage.json) · [PhiBlade artwork](https://github.com/phiblade/at/blob/69024ddc1c058dce9ca350bcdfdb0e58969c1650/editors/vscode/phiblade.jpg)
