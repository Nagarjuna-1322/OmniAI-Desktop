import { createServer } from "node:http";
import fs from "node:fs";
for (const name of ["Listen", "Answer"]) {
  const w = JSON.parse(fs.readFileSync("workflows/" + name + ".json"));
  w.id = "TestOmniAI" + name + "01";
  for (const n of w.nodes)
    if (n.parameters.url)
      n.parameters.url =
        "http://127.0.0.1:6998" + new URL(n.parameters.url).pathname;
  fs.writeFileSync("/tmp/" + name + ".json", JSON.stringify(w));
}
fs.writeFileSync(
  "/tmp/fixtures.json",
  JSON.stringify(
    ["Access", "OpenAI", "Tavily"].map((k, i) => ({
      id: "Omni" + k + "Token1",
      name: "OmniAI " + k,
      type: "httpHeaderAuth",
      data: {
        name: i ? "Authorization" : "X-Omni-Key",
        value: i ? "Bearer demo" : "demo",
      },
    })),
  ),
);
createServer(async (req, res) => {
  let data = "";
  for await (const chunk of req) data += chunk;
  console.log(req.url, data.length);
  res.setHeader("Content-Type", "application/json");
  if (req.headers.authorization !== "Bearer demo") {
    res.writeHead(401);
    return res.end("{}");
  }
  if (req.url.endsWith("/transcriptions"))
    return res.end(
      JSON.stringify({
        text:
          data.includes("RIFFmock") && data.includes("whisper-1")
            ? "Hello"
            : "bad file",
      }),
    );
  if (req.url === "/search")
    return res.end(
      JSON.stringify({
        results: [
          {
            url: "https://example.org/" + JSON.parse(data).query,
            content: "Mock evidence",
          },
        ],
      }),
    );
  const body = JSON.parse(data);
  const content = body.response_format
    ? JSON.stringify({
        mode: "direct",
        answer: "Sample",
        queries: ["one", "two"],
      })
    : "Answer [1] [2] [99]";
  res.end(
    JSON.stringify({
      choices: [{ message: { content } }],
      usage: { total_tokens: 12 },
    }),
  );
}).listen(6998, "127.0.0.1");
