// ─────────────────────────────────────────────────────────────────────────────
// Demo Mode Route — GET /api/demo/run
//
// Fires a realistic sequence of events over 30 seconds to show off
// the full system live during the hackathon presentation.
//
// Open the dashboard, hit this endpoint, and narrate while things happen.
// ─────────────────────────────────────────────────────────────────────────────

import { Router } from "express";
import { query } from "../db/index.js";
import { wsEvents } from "../services/websocket.js";
import { classifyVoiceNote } from "../services/claude.js";

const router = Router();

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

router.post("/demo/run", async (_req, res) => {
  res.json({ message: "Demo sequence started. Watch the dashboard." });

  // Run async — don't block the response
  runDemoSequence().catch(e => console.error("[Demo]", e.message));
});

async function runDemoSequence() {
  console.log("[Demo] Starting sequence…");

  // ── Step 1: Housekeeper reports room 102 ready (3s) ──────────────────────
  await sleep(3000);
  const { rows: r102 } = await query(
    "UPDATE rooms SET status='in_progress', updated_at=NOW() WHERE room_number='102' RETURNING *"
  );
  wsEvents.roomUpdated(r102[0]);
  console.log("[Demo] Room 102 → in_progress");

  // ── Step 2: Voice note comes in for room 302 (6s) ─────────────────────────
  await sleep(6000);
  const aiResult = await classifyVoiceNote(
    "Room 302 guest left a phone charger and a pair of glasses on the nightstand"
  );
  const { rows: t1 } = await query(
    `INSERT INTO tasks (room_number, issue_type, urgency, summary, details, assign_to, source, ai_data)
     VALUES ('302','lost_and_found','routine',$1,$2,'front_desk','voice',$3) RETURNING *`,
    [aiResult.summary, aiResult.details, JSON.stringify(aiResult)]
  );
  wsEvents.taskCreated(t1[0]);
  console.log("[Demo] Voice task created for room 302");

  // ── Step 3: Urgent maintenance issue reported (10s) ───────────────────────
  await sleep(10000);
  const { rows: t2 } = await query(
    `INSERT INTO tasks (room_number, issue_type, urgency, summary, details, assign_to, source)
     VALUES ('401','safety','urgent',
     'Water leak detected under sink in room 401 bathroom',
     'Guest reported pooling water. Risk of electrical hazard.',
     'maintenance','voice') RETURNING *`
  );
  wsEvents.taskCreated(t2[0]);
  console.log("[Demo] Urgent safety task created");

  // ── Step 4: Room 102 marked clean after inspection (16s) ─────────────────
  await sleep(16000);
  const { rows: r102b } = await query(
    "UPDATE rooms SET status='clean', cleanliness_score=8, last_analyzed_at=NOW(), updated_at=NOW() WHERE room_number='102' RETURNING *"
  );
  wsEvents.roomUpdated(r102b[0]);
  wsEvents.inspectionDone({ room_number: "102", score: 8, tasks_created: 0 });
  console.log("[Demo] Room 102 → clean (score 8)");

  // ── Step 5: Maintenance task resolved (22s) ───────────────────────────────
  await sleep(22000);
  const { rows: t3 } = await query(
    `UPDATE tasks SET status='done', resolved_at=NOW(), updated_at=NOW()
     WHERE room_number='401' AND urgency='urgent' RETURNING *`
  );
  if (t3[0]) wsEvents.taskUpdated(t3[0]);
  console.log("[Demo] Urgent task resolved");

  // ── Step 6: Checkout rooms updated (28s) ─────────────────────────────────
  await sleep(28000);
  const checkouts = ['103', '204', '303', '403'];
  for (const rn of checkouts) {
    const { rows } = await query(
      "UPDATE rooms SET status='dirty', updated_at=NOW() WHERE room_number=$1 RETURNING *",
      [rn]
    );
    if (rows[0]) wsEvents.roomUpdated(rows[0]);
    await sleep(400);
  }
  console.log("[Demo] Checkout rooms flipped to dirty");

  console.log("[Demo] Sequence complete ✓");
}

export default router;
