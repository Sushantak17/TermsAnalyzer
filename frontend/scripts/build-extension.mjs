// Bundle the same inference code used by the Pages app, with a local extension origin.
import { build } from "vite";
import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const src = resolve("../extension");
const out = resolve("dist-extension");
const manifest = JSON.parse(await readFile(resolve(src, "manifest.json"), "utf8"));
if (process.env.EXTENSION_BUILD) {
  const n = Number(process.env.EXTENSION_BUILD);
  if (!Number.isInteger(n) || n < 1 || n > 65535) throw Error("Invalid extension build number");
  manifest.version = manifest.version.split(".").slice(0, 2).concat(n).join(".");
}

await build({
  configFile: false,
  publicDir: false,
  base: "/",
  mode: "extension",
  build: {
    outDir: out,
    emptyOutDir: true,
    target: "chrome120",
    rolldownOptions: {
      input: resolve("src/browser/inference.worker.js"),
      output: { entryFileNames: "worker.js" },
    },
  },
});

// Chrome injects a classic script, so inline the shared HTML extractor.
await build({
  configFile: false,
  publicDir: false,
  build: {
    outDir: out,
    emptyOutDir: false,
    target: "chrome120",
    rolldownOptions: {
      input: resolve(src, "content-script.js"),
      output: { format: "iife", entryFileNames: "content-script.js" },
    },
  },
});

await build({
  configFile: false,
  publicDir: false,
  build: {
    outDir: out,
    emptyOutDir: false,
    target: "chrome120",
    rolldownOptions: {
      input: resolve(src, "sidepanel/sidepanel.js"),
      output: { entryFileNames: "sidepanel/sidepanel.js" },
    },
  },
});
await cp(resolve("src/ask/chat.css"), resolve(out, "sidepanel/chat.css"));

// Only package runtime resources. No server, private data, or project checkout.
for (const name of ["highlights.css", "service-worker.js", "sidepanel/sidepanel.html",
  "sidepanel/sidepanel.css", "icons/icon-16.png",
  "icons/icon-48.png", "icons/icon-128.png"]) {
  await cp(resolve(src, name), resolve(out, name));
}
await cp(resolve("public/reader-NOTICE.txt"), resolve(out, "reader-NOTICE.txt"));
await mkdir(resolve(out, "models"));
for (const name of ["classifier.onnx", "classifier.json", "encoder.onnx", "encoder.json",
  "cases.json", "vectors.bin", "reader.json", "reader.onnx"]) {
  await cp(resolve("public/models", name), resolve(out, "models", name));
}
await writeFile(resolve(out, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
console.log("Built TermsAnalyzer Chrome " + manifest.version);
