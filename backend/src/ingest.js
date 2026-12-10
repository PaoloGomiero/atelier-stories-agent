import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ChromaClient } from "chromadb";
import dotenv from "dotenv";

dotenv.config({ path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../.env") });

const DOCS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../docs");
const COLLECTION = "policy_guest_relations";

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
  const client = new ChromaClient({ path: process.env.CHROMA_URL || "[localhost](http://localhost:8000)" });

  try {
    await client.deleteCollection({ name: COLLECTION });
    console.log(`Collezione "${COLLECTION}" rimossa, la ricreo.`);
  } catch {
    // non esisteva: va bene
  }

  const collection = await client.createCollection({ name: COLLECTION });

  const files = fs.readdirSync(DOCS_DIR).filter((f) => f.endsWith(".md") || f.endsWith(".txt"));
  if (files.length === 0) {
    console.error(`Nessun documento in ${DOCS_DIR}`);
    process.exit(1);
  }

  for (const file of files) {
    const text = fs.readFileSync(path.join(DOCS_DIR, file), "utf-8");
    const chunks = chunkBySection(text, file);

    // Nessun embedding passato a mano: lo calcola Chroma in locale
    await collection.add({
      ids: chunks.map((c) => c.id),
      documents: chunks.map((c) => c.content),
      metadatas: chunks.map((c) => ({ source: c.source, section: c.section })),
    });
    console.log(`${file}: indicizzati ${chunks.length} chunk`);
  }

  // Verifica che gli embedding siano realmente presenti
  const check = await collection.get({ ids: ["policy_guest_relations.md-1"], include: ["embeddings"] });
  const hasEmb = Array.isArray(check.embeddings) && check.embeddings[0]?.length > 0;
  console.log(hasEmb ? `Embedding presenti, dimensione ${check.embeddings[0].length}` : "ATTENZIONE: nessun embedding trovato");
  console.log("Indicizzazione completata.");
}

main().catch((e) => {
  console.error("Errore durante l'indicizzazione:", e.message);
  process.exit(1);
});
