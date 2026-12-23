import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
const hash = createHash("sha256");
for (const path of ["../schema.yml", "src/schema.d.ts"])
  hash.update(readFileSync(path, "utf8").replaceAll("\r\n", "\n"));
const value = hash.digest("hex") + "\n";
if (process.argv.includes("--write")) writeFileSync("schema.sha256", value);
else if (readFileSync("schema.sha256", "utf8").trim() !== value.trim())
  throw Error("Контракт API изменён. Выполните npm run api:types.");
