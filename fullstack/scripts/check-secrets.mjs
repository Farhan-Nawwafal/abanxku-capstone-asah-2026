import "dotenv/config";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";

const paths = execFileSync(
  "git",
  ["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
  { encoding: "utf8" },
)
  .split("\0")
  .filter(Boolean);
const privateValues = [
  "SEED_ADMIN_PASSWORD",
  "DATABASE_URL",
  "SMTP_PASSWORD",
  "AI_API_KEY",
  "MODEL_SERVICE_TOKEN",
]
  .map((key) => process.env[key])
  .filter(
    (value) =>
      value &&
      value.length > 8 &&
      !value.includes("example") &&
      !value.includes("ci-only"),
  );
const findings = [];
for (const path of new Set(paths)) {
  if (/^(?:PERINTAH PERBAIKAN\.txt$|(?:Dokumen Capstone|\.vscode|\.work|artifacts)\/)/i.test(path))
    findings.push(`${path}: local project material`);
  if (/(^|\/)\.streamlit\/secrets\.toml$/.test(path))
    findings.push(`${path}: Streamlit secrets`);
  if (/(^|\/)\.env(\.|$)/.test(path) && !path.endsWith(".env.example"))
    findings.push(`${path}: environment file`);
  if (
    !/\.(?:[cm]?[jt]sx?|json|md|txt|ya?ml|sql|sh|ps1|py|html|example)$/.test(path)
  )
    continue;
  let value;
  try {
    value = await readFile(path, "utf8");
  } catch {
    continue;
  }
  if (
    privateValues.some((secret) => value.includes(secret)) ||
    /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/.test(value) ||
    /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{40,})\b/.test(
      value,
    )
  )
    findings.push(`${path}: possible secret`);
}
if (findings.length) {
  console.error(findings.join("\n"));
  process.exit(1);
}
console.log(
  `Secret guard passed for ${new Set(paths).size} versioned/candidate files (values never printed).`,
);
