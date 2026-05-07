import { WebSocketServer } from "ws";

let wss = null;

export function initWebSocket(server) {
  wss = new WebSocketServer({ server, path: "/ws" });

  wss.on("connection", (ws, req) => {
    const ip = req.socket.remoteAddress;
    console.log(`[WS] Client connected: ${ip} (total: ${wss.clients.size})`);

    ws.send(JSON.stringify({ type: "connected", message: "Synapse real-time feed active" }));

    ws.on("close", () => {
      console.log(`[WS] Client disconnected (remaining: ${wss.clients.size})`);
    });

    ws.on("error", (err) => {
      console.error("[WS] Client error:", err.message);
    });
  });

  console.log("✅  WebSocket server ready at ws://localhost/ws");
  return wss;
}

// ── Broadcast to all connected dashboard clients ──────────────────────────────
export function broadcast(type, payload) {
  if (!wss) return;

  const message = JSON.stringify({
    type,
    payload,
    timestamp: new Date().toISOString(),
  });

  let sent = 0;
  wss.clients.forEach((client) => {
    if (client.readyState === 1) { // OPEN
      client.send(message);
      sent++;
    }
  });

  if (sent > 0) {
    console.log(`[WS] Broadcast '${type}' → ${sent} client(s)`);
  }
}

// ── Event helpers (call these from routes after DB writes) ────────────────────
export const wsEvents = {
  taskCreated: (task)   => broadcast("task:created", task),
  taskUpdated: (task)   => broadcast("task:updated", task),
  roomUpdated: (room)   => broadcast("room:updated", room),
  inspectionDone: (data) => broadcast("inspection:done", data),
};
