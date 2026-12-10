// Protocol fixture only. This is not a trained or production model.
let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => {
  input += chunk;
});
process.stdin.on("end", () => {
  if (process.env.DATABASE_URL || process.env.SMTP_PASSWORD) process.exit(2);
  const parsed = JSON.parse(input);
  if (parsed.version !== "1") process.exit(3);
  process.stdout.write(
    JSON.stringify({
      version: "1",
      modelVersion: "protocol-test",
      answer: "Adapter protocol verified.",
      findings: [
        {
          category: "stok",
          severity: "warning",
          title: "Uji stok",
          body: "Temuan protokol untuk penerima yang ditetapkan server.",
        },
        {
          category: "keuangan",
          severity: "info",
          title: "Uji keuangan",
          body: "Tidak boleh diteruskan kepada montir.",
        },
      ],
    }),
  );
});
