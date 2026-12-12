import { build } from "esbuild";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import ts from "typescript";

const metadata = JSON.parse(readFileSync("metadata.json", "utf8"));
const appId = metadata.id;

if (!appId || typeof appId !== "string") {
  throw new Error("metadata.json must define a string 'id'");
}

rmSync("dist", { recursive: true, force: true });
mkdirSync("dist", { recursive: true });

// Compile TypeScript down to pure ES5 before esbuild bundles & minifies,
// ensuring Espruino doesn't receive unsupported ES6 syntax (like default params).
const tsEs5Plugin = {
  name: "ts-es5",
  setup(pluginBuild) {
    pluginBuild.onLoad({ filter: /\.ts$/ }, (args) => {
      const source = readFileSync(args.path, "utf8");
      const result = ts.transpileModule(source, {
        fileName: args.path,
        compilerOptions: {
          target: ts.ScriptTarget.ES5,
          module: ts.ModuleKind.ESNext,
        },
      });
      return { contents: result.outputText, loader: "js" };
    });
  },
};

await build({
  bundle: true,
  minify: true,
  format: "iife",
  platform: "node",
  target: "es5",
  plugins: [tsEs5Plugin],
  external: ["Storage", "heatshrink", "locale", "Layout", "clock_info", "sched"],
  entryPoints: ["src/boot.ts"],
  outfile: `dist/${appId}.boot.js`,
});

const infoFile = `${appId}.info`;
const storageFiles = (metadata.storage || []).map((s) => s.name);
const info = {
  id: appId,
  name: metadata.name,
  type: metadata.type,
  version: metadata.version,
  files: [infoFile, ...storageFiles].join(","),
  data: `${appId}.meta.json,${appId}.*.csv`,
};
writeFileSync(`dist/${infoFile}`, `${JSON.stringify(info)}\n`);
