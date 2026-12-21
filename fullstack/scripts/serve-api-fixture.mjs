import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

process.chdir(process.argv[2]);
const output = JSON.parse(await readFile("../../config.json", "utf8"));
assert.equal(output.version, 3);
const route = output.routes.find(({ dest }) => dest === "/api");
const matches = new RegExp(route.src);
assert.ok(!matches.test("/login") && !matches.test("/apiary"));
const config = JSON.parse(await readFile(".vc-config.json", "utf8"));
assert.equal(config.runtime, "nodejs24.x");
assert.equal(config.launcherType, "Nodejs");
assert.equal(config.shouldAddHelpers, false);
assert.equal(config.supportsResponseStreaming, true);
assert.ok(config.maxDuration > 270);
const { default: api } = await import(pathToFileURL(resolve(config.handler)));
createServer((req, res) => {
  if (!matches.test(req.url.split("?")[0])) return res.writeHead(404).end();
  return api(req, res);
}).listen(Number(process.env.API_PORT), "127.0.0.1");
