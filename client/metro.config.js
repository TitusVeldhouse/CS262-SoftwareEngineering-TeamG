const http = require("node:http");
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);

const enhanceMiddleware = config.server.enhanceMiddleware;
config.server.enhanceMiddleware = (middleware, server) => {
  const metroMiddleware = enhanceMiddleware(middleware, server);
  return (req, res, next) => {
    const requestUrl = req.url || "/";
    if (requestUrl !== "/api/v1" && !requestUrl.startsWith("/api/v1/")) {
      return metroMiddleware(req, res, next);
    }

    // Reuse Metro's reachable port so phones do not need direct access to port 3000.
    const proxyRequest = http.request(
      {
        hostname: "127.0.0.1",
        port: 3000,
        method: req.method,
        path: requestUrl,
        headers: {
          ...req.headers,
          host: "127.0.0.1:3000",
          connection: "close",
        },
      },
      (proxyResponse) => {
        res.writeHead(proxyResponse.statusCode || 502, proxyResponse.headers);
        proxyResponse.pipe(res);
      },
    );

    proxyRequest.on("error", (error) => {
      console.error(`[metro-api-proxy] ${error.message}`);
      if (res.headersSent) {
        res.destroy(error);
        return;
      }
      res.writeHead(502, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "Local API server is unavailable on port 3000" }));
    });

    req.pipe(proxyRequest);
  };
};

module.exports = config;
