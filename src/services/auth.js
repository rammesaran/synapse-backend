import { createHash, randomBytes } from "crypto";
import { query } from "../db/index.js";

// ── Simple PIN auth — no bcrypt dependency, uses SHA-256 + salt ──────────────
// For production swap with bcrypt. Fine for a hackathon.

const JWT_SECRET = process.env.JWT_SECRET ?? "synapse-dev-secret-change-in-prod";
const TOKEN_TTL_HOURS = 12;

function hashPin(pin, salt) {
  return createHash("sha256").update(`${salt}:${pin}`).digest("hex");
}

function generateSalt() {
  return randomBytes(16).toString("hex");
}

// ── Minimal JWT without a library ────────────────────────────────────────────
function b64url(obj) {
  return Buffer.from(JSON.stringify(obj)).toString("base64url");
}

function sign(payload) {
  const header  = b64url({ alg: "HS256", typ: "JWT" });
  const body    = b64url({ ...payload, iat: Math.floor(Date.now() / 1000) });
  const sig     = createHash("sha256").update(`${header}.${body}:${JWT_SECRET}`).digest("base64url");
  return `${header}.${body}.${sig}`;
}

function verify(token) {
  try {
    const [header, body, sig] = token.split(".");
    const expected = createHash("sha256").update(`${header}.${body}:${JWT_SECRET}`).digest("base64url");
    if (sig !== expected) return null;
    const payload = JSON.parse(Buffer.from(body, "base64url").toString());
    if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

// ── DB helpers ────────────────────────────────────────────────────────────────
export async function setStaffPin(staffId, pin) {
  const salt  = generateSalt();
  const hashed = hashPin(pin, salt);
  await query(
    "UPDATE staff SET pin=$1, pin_salt=$2 WHERE id=$3",
    [hashed, salt, staffId]
  );
}

export async function loginWithPin(pin) {
  // Staff enter just their 4-digit PIN — we check all active staff
  // For production: add staff ID or name selection first
  const { rows } = await query(
    "SELECT id, name, role, pin, pin_salt FROM staff WHERE active=true AND pin IS NOT NULL"
  );

  for (const staff of rows) {
    const hashed = hashPin(pin, staff.pin_salt);
    if (hashed === staff.pin) {
      const exp = Math.floor(Date.now() / 1000) + TOKEN_TTL_HOURS * 3600;
      const token = sign({ sub: staff.id, name: staff.name, role: staff.role, exp });
      return { token, staff: { id: staff.id, name: staff.name, role: staff.role } };
    }
  }
  return null;
}

export function verifyToken(token) {
  return verify(token);
}

// ── Express middleware ────────────────────────────────────────────────────────
export function requireAuth(req, res, next) {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    return res.status(401).json({ error: "auth_required", message: "Include Authorization: Bearer <token>" });
  }
  const payload = verifyToken(header.slice(7));
  if (!payload) {
    return res.status(401).json({ error: "invalid_token", message: "Token invalid or expired. Re-login." });
  }
  req.staff = payload;
  next();
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.staff) return res.status(401).json({ error: "auth_required" });
    if (!roles.includes(req.staff.role)) {
      return res.status(403).json({ error: "forbidden", message: `Requires role: ${roles.join(" or ")}` });
    }
    next();
  };
}
