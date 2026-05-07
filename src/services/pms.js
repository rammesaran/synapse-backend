// ─────────────────────────────────────────────────────────────────────────────
// PMS Adapter — Property Management System Integration
//
// Supports: Apaleo (real REST API), Opera (OHIP REST), Mock (hackathon demo)
//
// Set PMS_PROVIDER in .env:
//   PMS_PROVIDER=mock      ← default, safe for demo
//   PMS_PROVIDER=apaleo    ← requires APALEO_CLIENT_ID + APALEO_CLIENT_SECRET
//   PMS_PROVIDER=opera     ← requires OPERA_BASE_URL + OPERA_AUTH_TOKEN
// ─────────────────────────────────────────────────────────────────────────────

import { query } from "../db/index.js";

// ── Mock PMS (always works, no credentials needed) ────────────────────────────
class MockPMS {
  constructor() {
    this.name = "Mock PMS (Demo Mode)";
    // Fake reservation data for demo
    this._reservations = {
      "101": { guest: "Priya Sharma",    checkIn: "2025-03-12", checkOut: "2025-03-14", status: "checked_in"  },
      "102": { guest: "James Okonkwo",   checkIn: "2025-03-13", checkOut: "2025-03-15", status: "due_in"      },
      "203": { guest: "Sofia Martínez",  checkIn: "2025-03-11", checkOut: "2025-03-13", status: "checked_in"  },
      "301": { guest: null,              checkIn: null,          checkOut: null,          status: "out_of_order"},
      "401": { guest: "Arjun Kapoor",    checkIn: "2025-03-10", checkOut: "2025-03-12", status: "checked_out" },
    };
  }

  async getRoomStatus(roomNumber) {
    const r = this._reservations[roomNumber];
    return r ?? { status: "vacant", guest: null };
  }

  async getAllRoomStatuses() {
    return Object.entries(this._reservations).map(([room_number, data]) => ({
      room_number,
      ...data,
    }));
  }

  async updateHousekeepingStatus(roomNumber, status) {
    // In a real PMS this would push the new HK status back
    console.log(`[Mock PMS] Room ${roomNumber} housekeeping → ${status}`);
    return { success: true, room_number: roomNumber, hk_status: status };
  }

  async getReservation(roomNumber) {
    return this._reservations[roomNumber] ?? null;
  }
}

// ── Apaleo PMS ────────────────────────────────────────────────────────────────
// Docs: https://api.apaleo.com/swagger/index.html
class ApaleoAdapater {
  constructor() {
    this.name = "Apaleo";
    this.baseUrl = "https://api.apaleo.com";
    this.token = null;
    this.tokenExpiry = 0;
  }

  async _getToken() {
    if (this.token && Date.now() < this.tokenExpiry) return this.token;
    const res = await fetch("https://identity.apaleo.com/connect/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "client_credentials",
        client_id: process.env.APALEO_CLIENT_ID,
        client_secret: process.env.APALEO_CLIENT_SECRET,
        scope: "reservations.read inventory.read housekeeping.manage",
      }),
    });
    const data = await res.json();
    this.token = data.access_token;
    this.tokenExpiry = Date.now() + (data.expires_in - 60) * 1000;
    return this.token;
  }

  async _get(path) {
    const token = await this._getToken();
    const res = await fetch(`${this.baseUrl}${path}`, {
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    });
    if (!res.ok) throw new Error(`Apaleo ${path} → ${res.status}`);
    return res.json();
  }

  async _patch(path, body) {
    const token = await this._getToken();
    const res = await fetch(`${this.baseUrl}${path}`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`Apaleo PATCH ${path} → ${res.status}`);
    return res.status === 204 ? { success: true } : res.json();
  }

  async getRoomStatus(roomNumber) {
    const propertyId = process.env.APALEO_PROPERTY_ID;
    const data = await this._get(`/inventory/v1/units?propertyId=${propertyId}&unitGroupId=${roomNumber}`);
    return data?.units?.[0] ?? null;
  }

  async getAllRoomStatuses() {
    const propertyId = process.env.APALEO_PROPERTY_ID;
    const data = await this._get(`/inventory/v1/units?propertyId=${propertyId}&pageSize=100`);
    return (data?.units ?? []).map((u) => ({
      room_number: u.name,
      status: u.condition,
      guest: u.currentReservation?.primaryGuest?.firstName
        ? `${u.currentReservation.primaryGuest.firstName} ${u.currentReservation.primaryGuest.lastName}`
        : null,
    }));
  }

  async updateHousekeepingStatus(roomNumber, status) {
    // Map our internal status → Apaleo condition codes
    const conditionMap = {
      clean:       "Clean",
      dirty:       "Dirty",
      in_progress: "CleaningInProgress",
      maintenance: "OutOfService",
    };
    const propertyId = process.env.APALEO_PROPERTY_ID;
    const units = await this._get(`/inventory/v1/units?propertyId=${propertyId}&unitGroupId=${roomNumber}`);
    const unitId = units?.units?.[0]?.id;
    if (!unitId) throw new Error(`Unit not found for room ${roomNumber}`);
    return this._patch(`/inventory/v1/units/${unitId}`, {
      condition: conditionMap[status] ?? "Dirty",
    });
  }

  async getReservation(roomNumber) {
    const propertyId = process.env.APALEO_PROPERTY_ID;
    const data = await this._get(
      `/reservation/v1/reservations?propertyIds=${propertyId}&unitGroupIds=${roomNumber}&statuses=InHouse,CheckedOut&pageSize=1`
    );
    return data?.reservations?.[0] ?? null;
  }
}

// ── Opera (OHIP) PMS ──────────────────────────────────────────────────────────
// Docs: https://docs.oracle.com/en/industries/hospitality/opera-cloud/
class OperaAdapter {
  constructor() {
    this.name = "Oracle Opera";
    this.baseUrl = process.env.OPERA_BASE_URL; // e.g. https://cloud.opera.com/api
  }

  async _get(path) {
    const res = await fetch(`${this.baseUrl}${path}`, {
      headers: {
        Authorization: `Bearer ${process.env.OPERA_AUTH_TOKEN}`,
        "x-hotelid": process.env.OPERA_HOTEL_ID,
        "Content-Type": "application/json",
      },
    });
    if (!res.ok) throw new Error(`Opera ${path} → ${res.status}`);
    return res.json();
  }

  async getRoomStatus(roomNumber) {
    return this._get(`/hskp/v1/rooms/${roomNumber}`);
  }

  async getAllRoomStatuses() {
    const data = await this._get("/hskp/v1/rooms?limit=200");
    return (data?.rooms ?? []).map((r) => ({
      room_number: r.roomId,
      status: r.housekeepingStatus?.toLowerCase(),
      guest: r.guestName ?? null,
    }));
  }

  async updateHousekeepingStatus(roomNumber, status) {
    const res = await fetch(`${this.baseUrl}/hskp/v1/rooms/${roomNumber}`, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${process.env.OPERA_AUTH_TOKEN}`,
        "x-hotelid": process.env.OPERA_HOTEL_ID,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ housekeepingStatus: status.toUpperCase() }),
    });
    if (!res.ok) throw new Error(`Opera PUT /rooms/${roomNumber} → ${res.status}`);
    return { success: true };
  }

  async getReservation(roomNumber) {
    return this._get(`/rsv/v1/reservations?roomId=${roomNumber}&reservationStatus=INHOUSE`);
  }
}

// ── Factory: pick adapter based on env ───────────────────────────────────────
function createPMSAdapter() {
  const provider = (process.env.PMS_PROVIDER ?? "mock").toLowerCase();
  switch (provider) {
    case "apaleo": return new ApaleoAdapater();
    case "opera":  return new OperaAdapter();
    default:       return new MockPMS();
  }
}

export const pms = createPMSAdapter();
console.log(`✅  PMS adapter: ${pms.name}`);

// ── Sync: pull PMS room statuses → update our DB ──────────────────────────────
export async function syncRoomsFromPMS() {
  try {
    const pmsRooms = await pms.getAllRoomStatuses();
    let updated = 0;

    for (const pr of pmsRooms) {
      // Map PMS status → our internal status
      const statusMap = {
        checked_out: "checked_out", out_of_order: "maintenance",
        checked_in: "dirty", vacant: "clean", due_in: "checked_out",
        clean: "clean", dirty: "dirty",
      };
      const status = statusMap[pr.status] ?? "dirty";

      await query(
        `UPDATE rooms SET status=$1, updated_at=NOW() WHERE room_number=$2`,
        [status, pr.room_number]
      );
      updated++;
    }

    console.log(`[PMS Sync] Updated ${updated} rooms from ${pms.name}`);
    return { synced: updated };
  } catch (err) {
    console.error("[PMS Sync] Failed:", err.message);
    throw err;
  }
}

// ── Push: after we mark a room clean, tell the PMS ───────────────────────────
export async function pushRoomStatusToPMS(roomNumber, status) {
  try {
    const result = await pms.updateHousekeepingStatus(roomNumber, status);
    console.log(`[PMS Push] Room ${roomNumber} → ${status}: OK`);
    return result;
  } catch (err) {
    // Don't block our app if PMS is down — log and move on
    console.warn(`[PMS Push] Room ${roomNumber} → ${status}: FAILED (${err.message})`);
    return { success: false, error: err.message };
  }
}
