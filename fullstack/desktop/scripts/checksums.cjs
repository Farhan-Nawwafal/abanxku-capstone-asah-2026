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
  const arch = process.env.INSTALLER_ARCH || process.arch;
  if (!["x64", "arm64"].includes(arch)) throw new Error("Unsupported target architecture");
  for (const name of files) {
    // A macOS Intel runner can also package an Apple Silicon DMG.
    if (name.endsWith(".dmg") && !name.endsWith("-mac-" + arch + ".dmg"))
      throw new Error("DMG target does not match the checksum architecture");
    const hash = createHash("sha256");
    for await (const chunk of createReadStream(path.join(directory, name)))
      hash.update(chunk);
    lines.push(`${hash.digest("hex")}  ${name}`);
  }
  await fs.writeFile(
    path.join(directory, `SHA256SUMS-${process.platform}-${arch}.txt`),
    lines.join("\n") + "\n",
  );
  console.log(`Checksums created for ${files.length} installer(s).`);
})().catch(() => {
  console.error("Installer checksums could not be generated.");
  process.exitCode = 1;
});
