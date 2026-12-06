import http from "node:http";
import { randomUUID } from "node:crypto";

const messages = [];
const server = http.createServer(async (request, response) => {
  const url = new URL(request.url, "http://127.0.0.1:3103");
  response.setHeader("Content-Type", "application/json");

  if (request.method === "GET" && url.pathname === "/emails") {
    const recipient = url.searchParams.get("recipient");
    response.end(
      JSON.stringify(
        messages.filter(({ to }) => [to].flat().includes(recipient)),
      ),
    );
  } else if (request.method === "POST" && url.pathname === "/emails") {
    let body = "";
    for await (const chunk of request) body += chunk;
    messages.push(JSON.parse(body));
    response.end(JSON.stringify({ id: randomUUID() }));
  } else {
    response.writeHead(404).end();
  }
});

server.listen(3103, "127.0.0.1");
