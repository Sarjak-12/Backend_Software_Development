export function notFound(_req, _res, next) {
  next({ status: 404, message: "Route not found" });
}

export function errorHandler(err, _req, res, _next) {
  const status = err.status || 500;
  const message = err.message || "Internal server error";
  const details = err.details || undefined;

  if (status >= 500) {
    console.error(err);
  }

  return res.status(status).json({
    error: {
      message,
      details
    }
  });
}
