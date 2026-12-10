const DATA_AGENT_URL = process.env.DATA_AGENT_URL || "http://localhost:8001";

export async function searchKnowledgeBase(query, k = 4) {
  const res = await fetch(`${DATA_AGENT_URL}/search`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, k }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`RAG error (${res.status}): ${body.slice(0, 300)}`);
  }

  const data = await res.json();
  return data.results ?? [];
}
