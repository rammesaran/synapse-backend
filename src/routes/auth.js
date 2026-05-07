import { Router } from "express";
import { loginWithPin, setStaffPin, requireAuth, requireRole } from "../services/auth.js";
import { query } from "../db/index.js";

const router = Router();

// POST /api/auth/login  { pin: "1234" }
router.post("/auth/login", async (req, res) => {
  const { pin } = req.body;
  if (!pin || !/^\d{4,6}$/.test(pin)) {
    return res.status(400).json({ error: "PIN must be 4–6 digits" });
  }
  const result = await loginWithPin(pin);
  if (!result) {
    return res.status(401).json({ error: "invalid_pin", message: "PIN not recognised" });
  }
  res.json(result); // { token, staff: { id, name, role } }
});

// POST /api/auth/set-pin  (manager only)
// Body: { staff_id: 3, pin: "5678" }
router.post("/auth/set-pin", requireAuth, requireRole("manager"), async (req, res) => {
  const { staff_id, pin } = req.body;
  if (!staff_id || !pin || !/^\d{4,6}$/.test(pin)) {
    return res.status(400).json({ error: "staff_id and 4–6 digit pin required" });
  }
  await setStaffPin(staff_id, pin);
  res.json({ success: true, message: `PIN set for staff ${staff_id}` });
});

// GET /api/auth/me  — validate token + return staff info
router.get("/auth/me", requireAuth, async (req, res) => {
  const { rows } = await query(
    "SELECT id, name, role FROM staff WHERE id=$1", [req.staff.sub]
  );
  if (!rows[0]) return res.status(404).json({ error: "Staff not found" });
  res.json(rows[0]);
});

export default router;
