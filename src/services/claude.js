import Anthropic from "@anthropic-ai/sdk";

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
const MODEL = "claude-opus-4-5";

function parseClaudeJSON(text) {
  const cleaned = text.replace(/^```json\s*/i, "").replace(/^```\s*/i, "").replace(/\s*```$/i, "").trim();
  return JSON.parse(cleaned);
}

// ── Vision: Analyze room photo ────────────────────────────────────────────────
export async function analyzeRoomPhoto(imageBase64, mediaType = "image/jpeg") {
  const response = await client.messages.create({
    model: MODEL,
    max_tokens: 1024,
    system: `You are an expert hotel quality inspector AI. Assess room readiness with precision.

SCORING RUBRIC (cleanliness_score 0–10):
10=Immaculate/VIP-ready  8=Clean/minor touch-up  6=Light cleaning needed
4=Full clean required  2=Deep clean required  0=Safety/health hazard

ISSUE TYPES: stain|damage|safety|missing_item|cosmetic|maintenance
SEVERITY: low|medium|high

Return ONLY valid JSON, no markdown, no explanation.`,
    messages: [{
      role: "user",
      content: [
        { type: "image", source: { type: "base64", media_type: mediaType, data: imageBase64 } },
        { type: "text", text: `Analyze this hotel room photo and return JSON:
{
  "cleanliness_score": <0-10>,
  "ready_for_guest": <boolean>,
  "overall_condition": "<immaculate|clean|acceptable|needs_cleaning|poor|unacceptable>",
  "issues": [{ "type": "...", "location": "...", "description": "...", "severity": "low|medium|high" }],
  "recommended_action": "<approve|light_clean|full_clean|maintenance|urgent_maintenance|do_not_checkin>",
  "action_notes": "<max 20 words for housekeeper/maintenance>",
  "confidence": "<high|medium|low>"
}
If not a hotel room: { "error": "not_a_room", "message": "..." }` }
      ]
    }]
  });

  const result = parseClaudeJSON(response.content[0].text);
  return { ...result, _meta: { model: response.model, input_tokens: response.usage.input_tokens, output_tokens: response.usage.output_tokens, analyzed_at: new Date().toISOString() } };
}

// ── NLP: Classify voice note ──────────────────────────────────────────────────
export async function classifyVoiceNote(transcript) {
  if (!transcript?.trim() || transcript.trim().length < 3) throw new Error("Transcript too short");

  const response = await client.messages.create({
    model: MODEL,
    max_tokens: 1024,
    system: `You are a hotel operations AI extracting structured task data from housekeeper voice notes.
Staff speak quickly, use shorthand, may mix languages — handle gracefully.
ISSUE TYPES: cleanliness|maintenance|safety|guest_request|inventory|lost_and_found
URGENCY: routine|priority|urgent
ASSIGN TO: housekeeping|maintenance|front_desk|security
Return ONLY valid JSON, no markdown.`,
    messages: [{
      role: "user",
      content: `Housekeeper said: "${transcript.trim()}"

Return JSON:
{
  "room_number": "<or null>",
  "floor": "<or null>",
  "issue_type": "...",
  "urgency": "...",
  "summary": "<one clear sentence>",
  "details": "<max 30 words or null>",
  "assign_to": "...",
  "estimated_minutes": <integer>,
  "tags": ["..."],
  "confidence": "<high|medium|low>"
}
If unclear: { "error": "unclear_input", "message": "..." }`
    }]
  });

  const result = parseClaudeJSON(response.content[0].text);
  return { ...result, original_transcript: transcript.trim(), _meta: { model: response.model, input_tokens: response.usage.input_tokens, output_tokens: response.usage.output_tokens, classified_at: new Date().toISOString() } };
}
