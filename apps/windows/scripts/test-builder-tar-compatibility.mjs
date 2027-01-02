import assert from "node:assert/strict";
import { createReadStream } from "node:fs";
import { createRequire } from "node:module";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

// app-builder-lib uses tar 7 file APIs; node-gyp 13 supports tar 8.
// Exercise their resolved APIs using synthetic archives only.
const require = createRequire(import.meta.url);
const root = await mkdtemp(path.join(os.tmpdir(), "mk-tar-contract-"));
try {
  const source = path.join(root, "source");
  await mkdir(path.join(source, "fixture"), { recursive: true });
  await writeFile(path.join(source, "fixture", "sample.txt"), "synthetic fixture");
  const rebuildRequire = createRequire(require.resolve("@electron/rebuild"));
  assert.equal(typeof rebuildRequire("node-gyp"), "function");
  for (const consumer of ["app-builder-lib", "node-gyp"]) {
    const entry = consumer === "node-gyp" ? rebuildRequire.resolve(consumer) : require.resolve(consumer);
    const resolveForConsumer = createRequire(entry);
    const tar = resolveForConsumer("tar");
    const archive = path.join(root, consumer + ".tar.gz");
    const output = path.join(root, consumer);
    await mkdir(output);
    await tar.create({ cwd: source, gzip: true, file: archive }, ["fixture"]);
    await tar.extract({ cwd: output, file: archive, strip: 1 });
    assert.equal(await readFile(path.join(output, "sample.txt"), "utf8"), "synthetic fixture");
    if (consumer === "node-gyp") {
      const stream = createReadStream(archive);
      await tar.extract({ cwd: output, strip: 1, input: stream.iterator({ destroyOnReturn: false }) });
      stream.destroy();
      assert.equal(await readFile(path.join(output, "sample.txt"), "utf8"), "synthetic fixture");
    }
  }
} finally {
  await rm(root, { recursive: true, force: true });
}
console.log("✓ Builder and node-gyp tar compatibility");
