import { Router } from "express";
import { pms, syncRoomsFromPMS, pushRoomStatusToPMS } from "../services/pms.js";
import { wsEvents } from "../services/websocket.js";
import { query } from "../db/index.js";

const router = Router();

// GET /api/pms/status — health check + current provider
router.get("/pms/status", (_req, res) => {
  res.json({ provider: pms.name, status: "connected" });
});

// POST /api/pms/sync — pull all room statuses from PMS → update our DB
router.post("/pms/sync", async (_req, res) => {
  try {
    const result = await syncRoomsFromPMS();
    // Broadcast updated rooms to dashboard
    const { rows } = await query("SELECT * FROM rooms ORDER BY floor, room_number");
    rows.forEach((r) => wsEvents.roomUpdated(r));
    res.json({ ...result, message: `Synced ${result.synced} rooms from ${pms.name}` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/pms/reservation/:roomNumber — get current guest info
router.get("/pms/reservation/:roomNumber", async (req, res) => {
  try {
    const reservation = await pms.getReservation(req.params.roomNumber);
    if (!reservation) return res.status(404).json({ error: "No active reservation found" });
    res.json(reservation);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/pms/push-status — push a room's HK status back to PMS
// Called automatically when a room is marked clean after inspection
router.post("/pms/push-status", async (req, res) => {
  try {
    const { room_number, status } = req.body;
    if (!room_number || !status) return res.status(400).json({ error: "room_number and status required" });
    const result = await pushRoomStatusToPMS(room_number, status);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
