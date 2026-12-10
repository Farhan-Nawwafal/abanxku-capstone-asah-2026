"use strict";
const fs = require("node:fs/promises");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { createReadStream } = require("node:fs");
(async () => {
  const directory = path.resolve(__dirname, "../dist");
  const files = (await fs.readdir(directory))
    .filter((name) => /\.(exe|dmg|AppImage)$/u.test(name))
    .sort();
  if (!files.length) throw new Error("No installer artifacts found");
  const lines = [];
  for (const name of files) {
    const hash = createHash("sha256");
    for await (const chunk of createReadStream(path.join(directory, name)))
      hash.update(chunk);
    lines.push(`${hash.digest("hex")}  ${name}`);
  }
  await fs.writeFile(
    path.join(directory, `SHA256SUMS-${process.platform}-${process.arch}.txt`),
    lines.join("\n") + "\n",
  );
  console.log(`Checksums created for ${files.length} installer(s).`);
})().catch(() => {
  console.error("Installer checksums could not be generated.");
  process.exitCode = 1;
});
