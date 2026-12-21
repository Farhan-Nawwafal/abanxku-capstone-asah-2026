import { build } from "esbuild";
import { randomUUID } from "node:crypto";
import { copyFile, glob, mkdir, unlink, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";

// Use the same dependency tracer as the pinned Next.js standalone build.
const { nodeFileTrace } = createRequire(import.meta.url)(
  "next/dist/compiled/@vercel/nft",
);

export async function buildApi(output) {
  const fn = join(output, "functions", "api.func");
  const entry = "index.mjs";
  // Trace a real entry under the project root, even for isolated test output.
  const outfile = resolve(".work", `express-${randomUUID()}.mjs`);
  await mkdir(fn, { recursive: true });
  await build({
    entryPoints: ["src/api/vercel.ts"],
    bundle: true,
    platform: "node",
    target: "node24",
    format: "esm",
    packages: "external",
    outfile,
  });
  const dependencies = new Set();
  try {
    const { fileList, warnings } = await nodeFileTrace([outfile]);
    for (const warning of warnings) {
      if (warning.message.includes(outfile)) throw warning;
    }
    for (const file of fileList) {
      if (file.startsWith("node_modules" + sep)) dependencies.add(file);
    }
    await copyFile(outfile, join(fn, entry));
  } finally {
    await unlink(outfile);
  }
  if (!dependencies.size) throw new Error("Dependensi API tidak ditemukan.");
  // Sharp opens native libvips binaries dynamically for the build platform.
  for await (const file of glob("node_modules/@img/sharp-*/lib/*", {
    withFileTypes: true,
  })) {
    if (file.isFile())
      dependencies.add(
        relative(process.cwd(), join(file.parentPath, file.name)),
      );
  }
  const files = [
    ...dependencies,
    "public/fonts/report-sans.ttf",
    "public/fonts/LICENSE.txt",
  ];
  for (let offset = 0; offset < files.length; offset += 32) {
    await Promise.all(
      files.slice(offset, offset + 32).map(async (file) => {
        const dest = join(fn, file);
        await mkdir(dirname(dest), { recursive: true });
        await copyFile(file, dest);
      }),
    );
  }
  await writeFile(
    join(fn, ".vc-config.json"),
    JSON.stringify({
      runtime: "nodejs24.x",
      handler: entry,
      launcherType: "Nodejs",
      shouldAddHelpers: false,
      supportsResponseStreaming: true,
      maxDuration: 300,
      regions: ["sin1"],
    }),
  );
  await writeFile(
    join(output, "config.json"),
    JSON.stringify({
      version: 3,
      routes: [{ src: "^/api(?:/.*)?$", dest: "/api" }],
    }),
  );
  console.log("Express untuk Vercel siap (%d berkas pendukung).", files.length);
  return fn;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  // A local rehearsal must never replace the web project's prebuilt output.
  await buildApi(
    resolve(
      process.env.VERCEL === "1" ? "." : ".work/vercel-api",
      ".vercel/output",
    ),
  );
}
