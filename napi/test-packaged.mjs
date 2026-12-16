// The packaged native distribution loads only its own digest-checked addon.
// Run: bash napi/build.sh && node napi/test-packaged.mjs
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
const addon = join(here, "npm", "sasso.node");
const work = mkdtempSync(join(tmpdir(), "sasso-packaged-"));
const dist = join(work, "dist");

function run(code, env = {}) {
  return spawnSync(process.execPath, ["--input-type=module", "-e", code], {
    encoding: "utf8",
    env: { ...process.env, ...env },
  });
}

try {
  const staged = spawnSync(process.execPath, [join(here, "package-native.mjs"), addon, dist], { encoding: "utf8" });
  assert.equal(staged.status, 0, staged.stderr);

  const compile = `import { compileString } from ${JSON.stringify(join(dist, "native.mjs"))};
    process.stdout.write(compileString(".a { .b { c: d } }").css);`;
  const ok = run(compile);
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, /\.a \.b \{/);

  // An override pointing elsewhere is not consulted in packaged mode.
  const ignored = run(compile, { SASSO_NATIVE_BINARY: join(work, "missing.node") });
  assert.equal(ignored.status, 0, ignored.stderr);

  // A digest that does not match the addon refuses to load.
  writeFileSync(join(dist, "sasso.node.sha256"), `${"0".repeat(64)}\n`);
  const tampered = run(compile);
  assert.notEqual(tampered.status, 0);
  assert.match(tampered.stderr, /hashes to [0-9a-f]{64}, but this package was built with 0{64}/);
  console.log("packaged native distribution: 3 checks passed");
} finally {
  rmSync(work, { recursive: true, force: true });
}
