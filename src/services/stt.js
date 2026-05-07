// ─────────────────────────────────────────────────────────────────────────────
// Whisper STT Service
//
// Transcribes audio from Expo's Audio.Recording using OpenAI's Whisper API.
// Falls back gracefully if OPENAI_API_KEY is not set.
//
// Add to .env:
//   OPENAI_API_KEY=sk-...
//   STT_LANGUAGE=en   (optional — omit to auto-detect)
// ─────────────────────────────────────────────────────────────────────────────

import FormData from "form-data";
import { Readable } from "stream";

export async function transcribeAudio(audioBuffer, mimeType = "audio/m4a", filename = "recording.m4a") {
  if (!process.env.OPENAI_API_KEY) {
    throw new Error("OPENAI_API_KEY not set — Whisper STT unavailable");
  }

  const form = new FormData();

  // Whisper expects a file — stream the buffer as a named file
  const stream = new Readable();
  stream.push(audioBuffer);
  stream.push(null);
  form.append("file", stream, { filename, contentType: mimeType });
  form.append("model", "whisper-1");
  form.append("response_format", "json");
  if (process.env.STT_LANGUAGE) {
    form.append("language", process.env.STT_LANGUAGE);
  }
  // Hotword hints help Whisper recognise hotel vocabulary
  form.append("prompt", "Hotel room numbers, housekeeping terms: stain, drain, towels, checkout, minibar, maintenance.");

  const res = await fetch("https://api.openai.com/v1/audio/transcriptions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      ...form.getHeaders(),
    },
    body: form,
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Whisper API error ${res.status}: ${err}`);
  }

  const data = await res.json();
  return data.text?.trim() ?? "";
}
