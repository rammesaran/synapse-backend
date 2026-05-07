export function requestLogger(req, res, next) {
  const start = Date.now();
  res.on("finish", () => {
    const ms = Date.now() - start;
    const s = res.statusCode;
    const c = s >= 500 ? "\x1b[31m" : s >= 400 ? "\x1b[33m" : "\x1b[32m";
    console.log(`${c}${req.method} ${req.path} → ${s} (${ms}ms)\x1b[0m`);
  });
  next();
}
