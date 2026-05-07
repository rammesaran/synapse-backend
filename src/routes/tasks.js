import { Router } from "express";
import multer from "multer";
import { query } from "../db/index.js";
import { analyzeRoomPhoto, classifyVoiceNote } from "../services/claude.js";
import { wsEvents } from "../services/websocket.js";

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

// ── GET /api/tasks — list tasks (filterable) ──────────────────────────────────
router.get("/tasks", async (req, res) => {
  try {
    const { status, assign_to, urgency, room } = req.query;
    let sql = `SELECT t.*, r.room_number as rn, s.name as assigned_name
               FROM tasks t
               LEFT JOIN rooms r ON t.room_id = r.id
               LEFT JOIN staff s ON t.assigned_staff = s.id
               WHERE 1=1`;
    const params = [];
    if (status)    { params.push(status);    sql += ` AND t.status = $${params.length}`; }
    if (assign_to) { params.push(assign_to); sql += ` AND t.assign_to = $${params.length}`; }
    if (urgency)   { params.push(urgency);   sql += ` AND t.urgency = $${params.length}`; }
    if (room)      { params.push(room);      sql += ` AND t.room_number = $${params.length}`; }
    sql += " ORDER BY CASE urgency WHEN 'urgent' THEN 1 WHEN 'priority' THEN 2 ELSE 3 END, t.created_at DESC";

    const { rows } = await query(sql, params);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── POST /api/tasks/from-voice — NLP classification → persist task ────────────
router.post("/tasks/from-voice", async (req, res) => {
  try {
    const { transcript } = req.body;
    if (!transcript) return res.status(400).json({ error: "transcript required" });

    const ai = await classifyVoiceNote(transcript);
    if (ai.error) return res.status(422).json(ai);

    // Look up room if mentioned
    let roomId = null;
    if (ai.room_number) {
      const { rows } = await query("SELECT id FROM rooms WHERE room_number = $1", [ai.room_number]);
      roomId = rows[0]?.id ?? null;
    }

    const { rows } = await query(
      `INSERT INTO tasks (room_id, room_number, issue_type, urgency, summary, details, assign_to, source, ai_data)
       VALUES ($1,$2,$3,$4,$5,$6,$7,'voice',$8) RETURNING *`,
      [roomId, ai.room_number, ai.issue_type, ai.urgency, ai.summary, ai.details, ai.assign_to, JSON.stringify(ai)]
    );

    wsEvents.taskCreated(rows[0]);
    res.status(201).json({ task: rows[0], ai_analysis: ai });
  } catch (err) {
    console.error("[tasks/from-voice]", err.message);
    res.status(500).json({ error: err.message });
  }
});

// ── POST /api/tasks/from-photo — Vision analysis → persist task + inspection ──
router.post("/tasks/from-photo", upload.single("photo"), async (req, res) => {
  try {
    let imageBase64, mediaType;
    if (req.file) {
      imageBase64 = req.file.buffer.toString("base64");
      mediaType = req.file.mimetype;
    } else if (req.body?.image_base64) {
      imageBase64 = req.body.image_base64;
      mediaType = req.body.media_type || "image/jpeg";
    } else {
      return res.status(400).json({ error: "Provide photo via multipart or image_base64" });
    }

    const roomNumber = req.body.room_number;
    const staffId = req.body.staff_id ? parseInt(req.body.staff_id) : null;

    const ai = await analyzeRoomPhoto(imageBase64, mediaType);
    if (ai.error) return res.status(422).json(ai);

    // Get or create room record
    let roomId = null;
    if (roomNumber) {
      const { rows } = await query("SELECT id FROM rooms WHERE room_number = $1", [roomNumber]);
      roomId = rows[0]?.id ?? null;
    }

    // Save inspection record
    const { rows: inspRows } = await query(
      `INSERT INTO room_inspections (room_id, staff_id, cleanliness_score, ready_for_guest, overall_condition, recommended_action, issues_found, image_analyzed)
       VALUES ($1,$2,$3,$4,$5,$6,$7,true) RETURNING *`,
      [roomId, staffId, ai.cleanliness_score, ai.ready_for_guest, ai.overall_condition, ai.recommended_action, JSON.stringify(ai.issues)]
    );

    // Update room status
    if (roomId) {
      const newStatus = ai.ready_for_guest ? "clean" :
                        ai.recommended_action === "urgent_maintenance" ? "maintenance" : "dirty";
      const { rows: roomRows } = await query(
        `UPDATE rooms SET status=$1, cleanliness_score=$2, last_analyzed_at=NOW(), updated_at=NOW()
         WHERE id=$3 RETURNING *`,
        [newStatus, ai.cleanliness_score, roomId]
      );
      wsEvents.roomUpdated(roomRows[0]);
    }

    // Auto-create tasks for each issue found
    const createdTasks = [];
    for (const issue of ai.issues ?? []) {
      if (issue.severity === "low" && issue.type === "cosmetic") continue; // skip minor cosmetics

      const assignTo = issue.type === "maintenance" || issue.type === "damage" ? "maintenance"
                     : issue.type === "safety" ? "security" : "housekeeping";

      const { rows: taskRows } = await query(
        `INSERT INTO tasks (room_id, room_number, issue_type, urgency, summary, details, assign_to, source, ai_data)
         VALUES ($1,$2,$3,$4,$5,$6,$7,'vision',$8) RETURNING *`,
        [
          roomId, roomNumber,
          issue.type,
          issue.severity === "high" ? "urgent" : issue.severity === "medium" ? "priority" : "routine",
          `${issue.type} in ${roomNumber ?? "room"}: ${issue.location}`,
          issue.description,
          assignTo,
          JSON.stringify({ issue, full_analysis: ai })
        ]
      );
      createdTasks.push(taskRows[0]);
      wsEvents.taskCreated(taskRows[0]);
    }

    wsEvents.inspectionDone({ room_number: roomNumber, score: ai.cleanliness_score, tasks_created: createdTasks.length });

    res.status(201).json({
      inspection: inspRows[0],
      ai_analysis: ai,
      tasks_created: createdTasks,
    });
  } catch (err) {
    console.error("[tasks/from-photo]", err.message);
    res.status(500).json({ error: err.message });
  }
});

// ── PATCH /api/tasks/:id — update status / assign staff ──────────────────────
router.patch("/tasks/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const { status, assigned_staff } = req.body;
    const updates = [], params = [];

    if (status) { params.push(status); updates.push(`status=$${params.length}`); }
    if (assigned_staff !== undefined) { params.push(assigned_staff); updates.push(`assigned_staff=$${params.length}`); }
    if (status === "done") updates.push("resolved_at=NOW()");
    updates.push("updated_at=NOW()");
    params.push(id);

    const { rows } = await query(
      `UPDATE tasks SET ${updates.join(",")} WHERE id=$${params.length} RETURNING *`,
      params
    );
    if (!rows[0]) return res.status(404).json({ error: "Task not found" });

    wsEvents.taskUpdated(rows[0]);
    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
