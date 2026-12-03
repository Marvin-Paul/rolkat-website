const { handleRequest } = require("../server.js");

module.exports = async (request, response) => {
  try {
    await handleRequest(request, response);
  } catch (error) {
    console.error("Request failed:", error);
    if (response.headersSent) {
      response.end();
      return;
    }
    response.writeHead(error.statusCode || 500, { "Content-Type": "application/json; charset=utf-8" });
    response.end(JSON.stringify({ error: "Could not complete the request." }));
  }
};
