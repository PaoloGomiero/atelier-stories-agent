import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

dotenv.config({ path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../.env") });

const DOCS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../docs");
const DATA_AGENT_URL = process.env.DATA_AGENT_URL || "http://localhost:8001";

// Divide il documento per sezioni numerate (## 1. ... , ## 2. ...)
function chunkBySection(text, filename) {
  const parts = text.split(/\n(?=##\s)/g);
  return parts
    .filter((p) => p.trim().length > 0)
    .map((content, i) => {
      const title = content.split("\n")[0].replace(/^#+\s*/, "").trim();
      return { id: `${filename}-${i}`, content: content.trim(), source: filename, section: title };
    });
}

async function main() {
  const files = fs.readdirSync(DOCS_DIR).filter((f) => f.endsWith(".md") || f.endsWith(".txt"));
  if (files.length === 0) {
    console.error(`Nessun documento in ${DOCS_DIR}`);
    process.exit(1);
  }

  const documents = [];
  for (const file of files) {
    const text = fs.readFileSync(path.join(DOCS_DIR, file), "utf-8");
    const chunks = chunkBySection(text, file);
    documents.push(...chunks);
    console.log(`${file}: ${chunks.length} chunk`);
  }

  const res = await fetch(DATA_AGENT_URL + "/ingest", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ documents }),
  });

  if (!res.ok) {
    const body = await res.text();
    console.error(`Errore indicizzazione (${res.status}): ${body.slice(0, 400)}`);
    process.exit(1);
  }

  const data = await res.json();
  console.log(`Indicizzati ${data.count} chunk nel data agent.`);
  console.log("Indicizzazione completata.");
}

main().catch((e) => {
  console.error("Errore durante l'indicizzazione:", e.message);
  process.exit(1);
});
