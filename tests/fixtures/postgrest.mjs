// Expose the local Supabase REST path to the SDK. No other paths or upstream
// hosts are allowed. The disposable PostgREST instance assumes service_role.
import http from "node:http";
const key = process.env.NEWSLETTER_TEST_DB_KEY;
if (!key) throw new Error("Missing local database fixture key");
http.createServer((request, response) => {
  const { url, headers, method } = request;
  if (!url.startsWith("/rest/v1/") || headers.apikey !== key) {
    response.writeHead(403).end();
    return;
  }
  delete headers.authorization;
  const upstream = http.request(
    { host: "127.0.0.1", port: 3186, path: url.slice(8), headers, method },
    (result) => {
      response.writeHead(result.statusCode, result.headers);
      result.pipe(response);
    },
  );
  upstream.on("error", () => response.writeHead(502).end());
  request.pipe(upstream);
}).listen(3102, "127.0.0.1");
