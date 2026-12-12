# Preview a Nanoodle workflow on your page

Give readers a diagram they can follow before opening the editor.
`<noodle-embed>` reads the graph from a share link and draws it in the
browser. The preview is read-only. It doesn't run steps or need an API key.

## Try a greeting

1. Save [noodle-embed.mjs](https://raw.githubusercontent.com/nanoodlecom/noodle-embed/main/noodle-embed.mjs)
   in an empty folder. This is the current source. The published
   [npm package](https://www.npmjs.com/package/noodle-embed) has its own release schedule.
2. Save the following as `index.html` beside the module. The link contains
   the complete [greeting workflow](https://nanoodle.com/guide/greeting.json).

```html
<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>My first workflow</title>
<script type="module" src="./noodle-embed.mjs"></script>
<h1>Make a greeting</h1>
<noodle-embed height="232" src="https://nanoodle.com/#g=H4sIAAAAAAAC_5WPQQ7CIBBFr6KzZmGpKy6gdzAuapgalEJDibZpuLszaUgxaUxcDR8-b_6f4QWqEuCMBnUUYHnWpL3GAdRlBr4AV4GAOPVI54hjJDWS_yBgWkZr0Gr6MC_PCs5orYeURCbIn4QtxNsHq_clo14ZD28cKdd0rE4BMRp3z9QFK-UXdsCerGJHxCs3dc-ioeWGbfAdO7l9bt37EHPmROt9aahXQ1MEtXIDJv-A3Thj-gDGxx5TnQEAAA"></noodle-embed>
</html>
```

3. Start a local server in that folder so the browser can load the module.

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

4. Visit [the page](http://127.0.0.1:8000/). Two Text steps point to
   **Greeting**. Expand the step list to see how they connect.
5. Choose **Open in nanoodle**, then **Run**. You should see `Hello, world!`.
   Change the second text to `reader!` and run again. The result is
   `Hello, reader!`. Both runs are local and free.

## Show your own workflow

Open a graph in [Nanoodle](https://nanoodle.com/), choose **Share workflow**
and copy the entire link into `src`. For an existing recipe, use its
**Portable link**, for example
[Join two shots](https://github.com/nanoodlecom/awesome-noodles/blob/main/recipes/join-two-shots.md).
Keep everything after the `#`. A shortened URL or a link ending in an
ellipsis doesn't contain a complete graph.

**Check the link before posting it.** The diagram shows names and
connections. It hides prompts and uploaded files, but anyone with the link
can decode everything stored in it. Remove private material from the graph
before sharing it. Opening the editor lets the reader run the workflow.
Model calls can spend the reader's balance.

| Attribute | What to put there |
| --- | --- |
| `src` | A complete workflow or app share link, or its fragment. Graphs use `#g=` or `#j=`. Apps use `#a=`, including the uncompressed `#a=u` form. |
| `height` | Diagram height in pixels. The default is 340, with a range of 160 to 1200. Longer diagrams scroll inside that space. |

The preview uses the editor's column order. If the columns don't fit, it
stacks them from top to bottom. Arrows point from a source to the step that
uses it. The expandable list shows full labels and input step numbers.

A shortcut like [the lighthouse exercise](https://nanoodle.com/#library=inspect-four-frames)
names a graph the editor can load. Its URL omits the graph data. The embed
keeps the link and explains how to get a preview. The same applies to
`#field=` and `#example=` shortcuts.

## Use the module in a project

For a bundler, install `noodle-embed` from npm and add `import "noodle-embed";`
to your browser entry point. Include the element from the greeting example.
Load the module only once per page. Use the current source file above for
changes since the last npm release.

- Once loaded, the module makes no network requests to draw the diagram.
  It needs no dependencies or credentials. A content security policy must
  allow its module, styles and inline positioning.
- Replacing `src` cancels any pending decode. Changes in width or height
  reuse the decoded graph. Decoded payloads are limited to 8 MiB, and
  compressed input has the same byte limit.
- Invalid data displays a message. The button keeps HTTP or HTTPS links.
  Missing links and unsupported URL schemes lead to the Nanoodle home page.

## Work on the examples

In a checkout of this repository, run `npm test` with a supported Node
version (see [package.json](package.json)). Start the local server above
and visit [the demo](http://127.0.0.1:8000/demo.html). Try the greeting,
the two-shot edit and the library shortcut on a narrow screen.

To run the browser checks, install Playwright and its Chromium browser for
development. You can also set `NANOODLE_PLAYWRIGHT` to the path of an
existing Playwright `index.mjs` and `NANOODLE_CHROMIUM` to a browser executable.

```sh
npm install --no-save --package-lock=false playwright@1.62.1
npx playwright install chromium
node scripts/check-previews.mjs
```

If you have a sibling [site checkout](https://github.com/nanoodlecom/nanoodle),
use `NANOODLE_SITE=../nanoodle node scripts/check-previews.mjs`. This draws
every editable example at four widths and checks card spacing, text, wires
and destinations. The browser uses local files only.

The module exports `decodeShareUrl`, `layoutGraph`, `layoutPreview`,
`openUrl` and `TYPE_META`. Use `layoutGraph` for the original proportions
and `layoutPreview` for readable cards and a step list.

## Publishing to npm

Configure npm Trusted Publishing for `noodle-embed` with GitHub repository
`nanoodlecom/noodle-embed`, workflow `test.yml`, environment `npm`, and direct
publish enabled. The GitHub environment accepts `main` only.

A version change on `main` runs the tests and publishes the resulting
archive. To release an already-declared version, run the `test` workflow
from `main` and enter that exact package version.

## License

MIT — see [LICENSE](LICENSE). Not affiliated with NanoGPT. Build workflows at
[nanoodle.com](https://nanoodle.com).
