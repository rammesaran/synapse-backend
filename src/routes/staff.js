import { Router } from "express";
import { query } from "../db/index.js";

const router = Router();

router.get("/staff", async (_req, res) => {
  try {
    const { rows } = await query(
      "SELECT id, name, role FROM staff WHERE active=true ORDER BY name"
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
