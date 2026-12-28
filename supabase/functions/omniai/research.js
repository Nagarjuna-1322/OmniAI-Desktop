// Search adapters convert each provider to the same evidence format.
// Only model-generated public search terms are passed here, never the full chat.
export function braveResults(data) {
  const hits = Array.isArray(data?.web?.results) ? data.web.results : [];
  return { results: hits.slice(0, 5).map(hit => ({
    url: hit?.url,
    title: hit?.title,
    content: typeof hit?.description === "string"
      ? hit.description.replace(/<[^>]*>/g, " ").slice(0, 1800)
      : "",
  })) };
}
export async function searchEvidence(requests, adapters) {
  if (!Array.isArray(requests) || !requests.length || requests.length > 2 ||
      requests.some(r => !r || typeof r.query !== "string" || !r.query.trim() || r.query.length > 360))
    throw Error("Invalid public search terms");
  if (!adapters.length) throw Error("No search provider configured");
  // Bound to at most two queries across two independent providers.
  const calls = requests.flatMap(request => adapters.slice(0, 2).map(adapter =>
    Promise.resolve().then(() => adapter(request))
      .then(json => {
        if (!Array.isArray(json?.results)) throw Error("Invalid search response");
        return { json };
      })
  ));
  const settled = await Promise.allSettled(calls);
  const results = settled.flatMap(r => r.status === "fulfilled" ? [r.value] : []);
  if (!results.length) throw Error("All search providers failed");
  return { results, attempted: calls.length, successful: results.length };
}
