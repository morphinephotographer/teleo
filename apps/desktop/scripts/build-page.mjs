// Builds the web app into one HTML file for the Mac app: Resources/app.html in the bundle.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const target = resolve(process.argv[2]);
const out = mkdtempSync(join(tmpdir(), "teleo-page-"));
try {
  execFileSync(
    process.execPath,
    [join(root, "node_modules/vite/bin/vite.js"), "build", "--outDir", out],
    { cwd: root, stdio: "inherit", env: { ...process.env, VITE_DESKTOP: "1" } },
  );
  const file = (path) => readFileSync(join(out, path), "utf8");
  const html = file("index.html")
    .replace(/\s*<link id="teleo-app-manifest"[^>]*>/, "")
    .replace(
      /<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g,
      (_, path) => `<style>${file(path)}</style>`,
    )
    .replace(
      /<script type="module"[^>]*src="([^"]+)"[^>]*><\/script>/g,
      (_, path) =>
        `<script type="module">${file(path)
          .replace(/<\/script/gi, "<\\/script")
          .replace(/<!--/g, "<\\!--")}</script>`,
    );
  if (/(src|href)="\/assets\//.test(html))
    throw Error("app.html still points to separate files");
  writeFileSync(target, html);
  console.log(`${target}: ${(html.length / 1024).toFixed(0)} KB`);
} finally {
  rmSync(out, { recursive: true, force: true });
}
