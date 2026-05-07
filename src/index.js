import "dotenv/config";
import http from "http";
import express from "express";
import cors from "cors";
import rateLimit from "express-rate-limit";
import { requestLogger } from "./middleware/logger.js";
import { initWebSocket } from "./services/websocket.js";
import { migrate } from "./db/index.js";
import tasksRouter from "./routes/tasks.js";
import roomsRouter from "./routes/rooms.js";
import staffRouter from "./routes/staff.js";
import pmsRouter  from './routes/pms.js';
import authRouter from './routes/auth.js';
import sttRouter  from './routes/stt.js';
import demoRouter from './routes/demo.js';

if (!process.env.ANTHROPIC_API_KEY) {
  console.error("❌  ANTHROPIC_API_KEY not set. Copy .env.example → .env");
  process.exit(1);
}

const app = express();
const server = http.createServer(app);
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json({ limit: "20mb" }));
app.use(requestLogger);

const aiLimiter = rateLimit({ windowMs: 60_000, max: 30, standardHeaders: true, legacyHeaders: false });

app.use("/api", roomsRouter);
app.use("/api", staffRouter);
app.use("/api", aiLimiter, tasksRouter);
app.use('/api', pmsRouter);
app.use('/api', authRouter);
app.use('/api', sttRouter);
app.use('/api', demoRouter);

app.get("/health", (_req, res) => res.json({
  status: "ok",
  service: "synapse-backend",
  uptime: Math.floor(process.uptime()),
  timestamp: new Date().toISOString(),
}));

app.use((_req, res) => res.status(404).json({ error: "not_found" }));
app.use((err, _req, res, _next) => {
  console.error("[Unhandled]", err);
  res.status(500).json({ error: err.message });
});

// Init WebSocket on the same HTTP server (no extra port needed)
initWebSocket(server);

// Run DB migration then start
migrate()
  .then(() => {
    server.listen(PORT, () => {
      console.log(`
╔══════════════════════════════════════════════╗
║        Synapse Backend  —  Running           ║
╠══════════════════════════════════════════════╣
║  http://localhost:${PORT}                       ║
║  ws://localhost:${PORT}/ws  (dashboard)         ║
║                                              ║
║  POST /api/tasks/from-photo  (Vision AI)     ║
║  POST /api/tasks/from-voice  (NLP AI)        ║
║  GET  /api/tasks                             ║
║  GET  /api/rooms                             ║
║  GET  /api/staff                             ║
╚══════════════════════════════════════════════╝
      `);
    });
  })
  .catch((e) => { console.error("DB migration failed:", e.message); process.exit(1); });
