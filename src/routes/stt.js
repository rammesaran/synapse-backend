import { Router } from "express";
import multer from "multer";
import { transcribeAudio } from "../services/stt.js";

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } });

// POST /api/transcribe
// Accepts: multipart audio file (field: "audio")
// Returns: { transcript: "Room 412 drain blocked..." }
router.post("/transcribe", upload.single("audio"), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: "No audio file. Send field 'audio'." });

    const transcript = await transcribeAudio(
      req.file.buffer,
      req.file.mimetype,
      req.file.originalname ?? "recording.m4a"
    );

    if (!transcript) return res.status(422).json({ error: "Could not transcribe audio" });

    res.json({ transcript });
  } catch (err) {
    console.error("[STT]", err.message);
    const status = err.message.includes("OPENAI_API_KEY") ? 501 : 500;
    res.status(status).json({ error: err.message });
  }
});

export default router;
