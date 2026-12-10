

export async function analyzeData(question) {
  const DATA_AGENT_URL = process.env.DATA_AGENT_URL || "localhosthttp://localhost:8001";
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 180000); // 3 minuti

  try {
    const res = await fetch(`${DATA_AGENT_URL}/analyze`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question }),
      signal: controller.signal,
    });

    if (!res.ok) {
      const body = await res.text();
      throw new Error(`Data agent error (${res.status}): ${body.slice(0, 300)}`);
    }

    const data = await res.json();
    const chartUrl = data.chart_url ? `${DATA_AGENT_URL}${data.chart_url}` : null;
    return { summary: data.summary, chartUrl };
  } finally {
    clearTimeout(timeout);
  }
}
