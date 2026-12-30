const express = require("express");
const { v4: uuidv4 } = require("uuid");
const pool = require("../config/db");
const { authenticateToken, requireAdmin } = require("../middleware/auth");
const { isBookingExpired, purgeExpiredBookings } = require("../utils/autoPurge");

function isSlotStartPassed(bookingDate, timeSlot, nowMs = Date.now()) {
  if (isBookingExpired(bookingDate, timeSlot, nowMs)) return true;
  if (!bookingDate || !timeSlot) return false;
  const dateParts = String(bookingDate).slice(0, 10).split("-").map(Number);
  if (dateParts.length !== 3 || dateParts.some(Number.isNaN)) return false;
  const startRaw = String(timeSlot).split("-")[0].trim();
  const timeParts = startRaw.split(":").map(Number);
  if (timeParts.length !== 2 || timeParts.some(Number.isNaN)) return false;
  const [year, month, day] = dateParts;
  const [hour, minute] = timeParts;
  const startDate = new Date(year, month - 1, day, hour, minute, 0, 0);
  return nowMs > startDate.getTime();
}

const router = express.Router();

function mapBooking(row) {
  return {
    id: row.id,
    userId: row.user_id,
    bandId: row.band_id || null,
    bandName: row.band_name,
    bookerName: row.booker_name,
    studioId: row.studio_id,
    studioName: row.studio_name || "",
    equipmentId: row.equipment_id || null,
    equipmentName: row.equipment_name || null,
    date: String(row.booking_date).slice(0, 10),
    timeSlot: row.time_slot,
    durationHours: Number(row.duration_hours),
    totalPrice: Number(row.total_price),
    transferConfirmed: Boolean(row.transfer_confirmed),
    status: row.status
  };
}

const BASE_SELECT = `
  SELECT b.*, s.name AS studio_name, e.name AS equipment_name
  FROM bookings b
  JOIN studios s ON s.id = b.studio_id
  LEFT JOIN equipment e ON e.id = b.equipment_id
`;

// READ & SEARCH (+ Auto-Purge): GET /api/bookings?q=
router.get("/", authenticateToken, async (req, res) => {
  try {
    await purgeExpiredBookings();
    const q = String(req.query.q || "").trim();
    let rows;

    if (q) {
      const like = `%${q}%`;
      [rows] = await pool.query(
        `${BASE_SELECT}
         WHERE b.band_name LIKE ? OR b.booker_name LIKE ? OR s.name LIKE ?
            OR DATE_FORMAT(b.booking_date, '%Y-%m-%d') LIKE ? OR b.status LIKE ?
         ORDER BY b.created_at DESC`,
        [like, like, like, like, like]
      );
    } else {
      [rows] = await pool.query(`${BASE_SELECT} ORDER BY b.created_at DESC`);
    }

    return res.json(rows.map(mapBooking));
  } catch (err) {
    return res.status(500).json({ message: "Gagal memuat daftar booking.", error: err.message });
  }
});

// CREATE (+ Anti-Bentrok Studio+Tanggal+Jam & Non-Refundable): POST /api/bookings
router.post("/", authenticateToken, async (req, res) => {
  try {
    await purgeExpiredBookings();

    const studioId = String(req.body.studioId || "").trim();
    const equipmentId = req.body.equipmentId ? String(req.body.equipmentId).trim() : null;
    const bandId = req.body.bandId ? String(req.body.bandId).trim() : null;
    const bandName = String(req.body.bandName || "").trim();
    const bookerName = String(req.body.bookerName || "").trim();
    const date = String(req.body.date || "").trim();
    const timeSlot = String(req.body.timeSlot || "").trim();
    const durationHours = Number(req.body.durationHours || 2);
    const transferConfirmed = req.body.transferConfirmed === undefined ? true : Boolean(req.body.transferConfirmed);

    if (!studioId || !bandName || !bookerName || !date || !timeSlot) {
      return res.status(400).json({ message: "Studio, Nama Band, Nama Pemesan, Tanggal, dan Jam/Slot wajib diisi." });
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return res.status(400).json({ message: "Format tanggal wajib YYYY-MM-DD." });
    }
    if (!transferConfirmed) {
      return res.status(400).json({ message: "Konfirmasi transfer non-refundable wajib dicentang." });
    }
    if (isSlotStartPassed(date, timeSlot)) {
      return res.status(400).json({
        message: "Tanggal atau jam slot sudah lewat! Pilih jadwal yang akan datang."
      });
    }

    // Cek studio
    const [studioRows] = await pool.query("SELECT * FROM studios WHERE id = ?", [studioId]);
    if (studioRows.length === 0) {
      return res.status(404).json({ message: "Ruang studio tidak ditemukan." });
    }
    const studio = studioRows[0];
    if (!studio.is_available) {
      return res.status(400).json({ message: "Ruang studio sedang dalam perawatan." });
    }

    // Cek equipment opsional
    let equipmentPrice = 0;
    if (equipmentId) {
      const [eqRows] = await pool.query("SELECT * FROM equipment WHERE id = ?", [equipmentId]);
      if (eqRows.length === 0) {
        return res.status(404).json({ message: "Alat musik tambahan tidak ditemukan." });
      }
      equipmentPrice = Number(eqRows[0].price_per_session);
    }

    // Validasi bandId opsional agar tidak gagal FK jika band sudah dihapus
    let validBandId = null;
    if (bandId) {
      const [bandRows] = await pool.query("SELECT id FROM bands WHERE id = ?", [bandId]);
      if (bandRows.length > 0) {
        validBandId = bandId;
      }
    }

    // Validasi anti-bentrok spesifik Studio + Tanggal + Jam/Slot
    const [clash] = await pool.query(
      `SELECT id FROM bookings
       WHERE studio_id = ? AND booking_date = ? AND time_slot = ?`,
      [studioId, date, timeSlot]
    );
    if (clash.length > 0) {
      return res.status(409).json({
        message: `Slot ${timeSlot} pada ${date} untuk ${studio.name} sudah terbooking!`
      });
    }

    const totalPrice = (Number(studio.price_per_hour) * durationHours) + equipmentPrice;
    const id = uuidv4();

    await pool.query(
      `INSERT INTO bookings
       (id, user_id, studio_id, equipment_id, band_id, band_name, booker_name, booking_date, time_slot, duration_hours, total_price, transfer_confirmed, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, TRUE, 'Pending')`,
      [id, req.user.id, studioId, equipmentId, validBandId, bandName, bookerName, date, timeSlot, durationHours, totalPrice]
    );

    const [created] = await pool.query(`${BASE_SELECT} WHERE b.id = ?`, [id]);
    return res.status(201).json(mapBooking(created[0]));
  } catch (err) {
    if (err.code === "ER_DUP_ENTRY") {
      return res.status(409).json({
        message: "Slot studio pada tanggal dan jam tersebut sudah terbooking!"
      });
    }
    return res.status(500).json({ message: "Gagal membuat booking.", error: err.message });
  }
});

// UPDATE STATUS / ACC TRANSFER (ADMIN ONLY): PATCH /api/bookings/:id/status
router.patch("/:id/status", authenticateToken, requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const status = String(req.body.status || "").trim();

    if (status !== "Pending" && status !== "Confirmed") {
      return res.status(400).json({
        message: "Status tidak valid. Aturan non-refundable hanya mengizinkan 'Pending' atau 'Confirmed'."
      });
    }

    const [result] = await pool.query("UPDATE bookings SET status = ? WHERE id = ?", [status, id]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ message: "Jadwal booking tidak ditemukan." });
    }

    const [rows] = await pool.query(`${BASE_SELECT} WHERE b.id = ?`, [id]);
    return res.json(mapBooking(rows[0]));
  } catch (err) {
    return res.status(500).json({ message: "Gagal memperbarui status booking.", error: err.message });
  }
});

// DELETE JADWAL (ADMIN ONLY): DELETE /api/bookings/:id
router.delete("/:id", authenticateToken, requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const [result] = await pool.query("DELETE FROM bookings WHERE id = ?", [id]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ message: "Jadwal booking tidak ditemukan." });
    }
    return res.status(204).send();
  } catch (err) {
    return res.status(500).json({ message: "Gagal menghapus jadwal booking.", error: err.message });
  }
});

module.exports = router;
