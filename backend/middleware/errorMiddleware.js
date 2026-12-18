function errorMiddleware(error, _request, response, _next) {
  if (error.status) {
    response.status(error.status).json({ error: error.message });
    return;
  }
  if (error.type === "entity.too.large") {
    response.status(413).json({ error: "The upload is too large. CSV files must be under 2 MB." });
    return;
  }
  console.error(error);
  response.status(500).json({ error: "An unexpected server error occurred." });
}

module.exports = errorMiddleware;
