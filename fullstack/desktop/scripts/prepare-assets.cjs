"use strict";
const fs = require("node:fs/promises");
const path = require("node:path");
const sharp = require("sharp");

// Both installer branding and setup artwork come from the project's own assets.
async function main() {
  const directory = path.resolve(__dirname, "..");
  const publicDirectory = path.resolve(directory, "../public");
  const build = path.join(directory, "build");
  await fs.mkdir(build, { recursive: true });
  const icon = await fs.readFile(path.join(publicDirectory, "icon.svg"));
  await sharp(icon).resize(512, 512).png().toFile(path.join(build, "icon.png"));
  const png = await sharp(icon).resize(256, 256).png().toBuffer();
  // A PNG-compressed 256px ICO is supported by Windows Vista and later.
  const header = Buffer.alloc(22);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(1, 4);
  header.writeUInt16LE(1, 10);
  header.writeUInt16LE(32, 12);
  header.writeUInt32LE(png.length, 14);
  header.writeUInt32LE(22, 18);
  await fs.writeFile(
    path.join(build, "icon.ico"),
    Buffer.concat([header, png]),
  );
  await fs.copyFile(
    path.join(publicDirectory, "hero-dashboard.png"),
    path.join(directory, "ui/hero-dashboard.png"),
  );
  console.log(
    "Desktop assets prepared from public/icon.svg and public/hero-dashboard.png.",
  );
}

main().catch(() => {
  console.error(
    "Desktop assets could not be prepared. Check the project public assets.",
  );
  process.exitCode = 1;
});
