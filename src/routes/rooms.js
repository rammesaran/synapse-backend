import { Router } from "express";
import { query } from "../db/index.js";
import { wsEvents } from "../services/websocket.js";

const router = Router();

// GET /api/rooms
router.get("/rooms", async (_req, res) => {
  try {
    const { rows } = await query(
      `SELECT r.*, s.name as last_cleaned_by_name,
              COUNT(t.id) FILTER (WHERE t.status='open') as open_tasks
       FROM rooms r
       LEFT JOIN staff s ON r.last_cleaned_by = s.id
       LEFT JOIN tasks t ON t.room_id = r.id
       GROUP BY r.id, s.name
       ORDER BY r.floor, r.room_number`
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PATCH /api/rooms/:id
router.patch("/rooms/:id", async (req, res) => {
  try {
    const { status, notes, last_cleaned_by } = req.body;
    const updates = [], params = [];

    if (status) { params.push(status); updates.push(`status=$${params.length}`); }
    if (notes !== undefined) { params.push(notes); updates.push(`notes=$${params.length}`); }
    if (last_cleaned_by) { params.push(last_cleaned_by); updates.push(`last_cleaned_by=$${params.length}`); }
    updates.push("updated_at=NOW()");
    params.push(req.params.id);

    const { rows } = await query(
      `UPDATE rooms SET ${updates.join(",")} WHERE id=$${params.length} RETURNING *`,
      params
    );
    if (!rows[0]) return res.status(404).json({ error: "Room not found" });

    wsEvents.roomUpdated(rows[0]);
    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
