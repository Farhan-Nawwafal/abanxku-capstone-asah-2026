import { spawn } from "node:child_process";
import { isAbsolute } from "node:path";
import { z } from "zod";
import { modelOutputSchema, type ModelOutput } from "../lib/model-contract";

/** A trusted, administrator-installed adapter receives exactly one JSON line. */
export function runModel(input: unknown): Promise<ModelOutput> {
  const executable = process.env.MODEL_EXECUTABLE;
  if (!executable || !isAbsolute(executable))
    throw new Error("MODEL_EXECUTABLE must be an absolute path");
  const args = z
    .array(z.string().max(1000))
    .max(20)
    .parse(JSON.parse(process.env.MODEL_ARGS ?? "[]"));
  return new Promise((resolve, reject) => {
    // Do not pass database URLs, session/SMTP secrets or the complete web environment.
    const env = {
      NODE_ENV: process.env.NODE_ENV,
      ...Object.fromEntries(
        ["PATH", "SystemRoot", "WINDIR", "TEMP", "TMP", "HOME", "LANG"].flatMap(
          (key) => (process.env[key] ? [[key, process.env[key]!]] : []),
        ),
      ),
    };
    const child = spawn(executable, args, {
      shell: false,
      windowsHide: true,
      env,
      stdio: ["pipe", "pipe", "pipe"],
    });
    const output: Buffer[] = [];
    let bytes = 0,
      settled = false;
    const finish = (error?: Error, value?: ModelOutput) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) {
        child.kill("SIGKILL");
        reject(error);
      } else resolve(value!);
    };
    const timer = setTimeout(
      () => finish(new Error("Model execution timed out")),
      30000,
    );
    child.stdout.on("data", (chunk: Buffer) => {
      bytes += chunk.length;
      if (bytes > 128 * 1024)
        return finish(new Error("Model output exceeded limit"));
      output.push(chunk);
    });
    child.stderr.on("data", (chunk: Buffer) => {
      bytes += chunk.length;
      if (bytes > 128 * 1024) finish(new Error("Model output exceeded limit"));
    });
    child.on("error", () =>
      finish(new Error("Model executable could not start")),
    );
    child.stdin.on("error", () => finish(new Error("Model input rejected")));
    child.on("close", (code) => {
      if (code !== 0) return finish(new Error("Model execution failed"));
      try {
        finish(
          undefined,
          modelOutputSchema.parse(
            JSON.parse(Buffer.concat(output).toString("utf8")),
          ),
        );
      } catch {
        finish(new Error("Model output did not match contract v1"));
      }
    });
    child.stdin.end(JSON.stringify(input) + "\n");
  });
}
