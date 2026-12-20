#!/usr/bin/env node
// Stage a self-contained native distribution of `sasso/native`: the modern
// API modules it imports, its types, the licenses, and the addon for ONE
// target as `sasso.node` with its SHA-256 beside it. `_nativecore.mjs` loads
// that addon and nothing else when the digest file is present.
//
//   node napi/package-native.mjs <addon> <outDir>
//
// The output directory is what CI archives per target (see
// .github/workflows/native-dist.yml); consumers pin the archive by digest.

import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const npm = resolve(here, "../wasm/npm");
const root = resolve(here, "..");

// `native.mjs` and every module it reaches. A test (napi/test-packaged.mjs) imports the
// staged copy, so a module missing from this list fails there.
const MODULES = [
  "native.mjs",
  "native.d.ts",
  "_addon.mjs",
  "_deprecations.mjs",
  "_exception.mjs",
  "_immutable.mjs",
  "_importer.mjs",
  "_nativecore.mjs",
  "_realpath.mjs",
  "_syntax.mjs",
  "_utf8.mjs",
  "_value.mjs",
];

const [addon, outDir] = process.argv.slice(2);
if (!addon || !outDir) {
  console.error("usage: node napi/package-native.mjs <addon> <outDir>");
  process.exit(2);
}

const version = /^version\s*=\s*"([^"]+)"/m.exec(readFileSync(join(root, "Cargo.toml"), "utf8"))?.[1];
if (!version) throw new Error("no workspace version in Cargo.toml");

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
for (const file of MODULES) copyFileSync(join(npm, file), join(outDir, file));
for (const file of ["LICENSE-MIT", "LICENSE-APACHE"]) copyFileSync(join(root, file), join(outDir, file));
const binary = readFileSync(addon);
writeFileSync(join(outDir, "sasso.node"), binary);
writeFileSync(join(outDir, "sasso.node.sha256"), `${createHash("sha256").update(binary).digest("hex")}\n`);
writeFileSync(
  join(outDir, "package.json"),
  `${JSON.stringify(
    {
      name: "sasso-native-dist",
      version,
      private: true,
      type: "module",
      license: "MIT OR Apache-2.0",
      exports: { ".": { types: "./native.d.ts", default: "./native.mjs" } },
    },
    null,
    2,
  )}\n`,
);
console.log(`staged sasso ${version} native distribution in ${outDir}`);
