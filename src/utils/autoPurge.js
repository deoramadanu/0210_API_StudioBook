const pool = require("../config/db");

/**
 * Membersihkan otomatis jadwal booking yang sudah melewati batas tanggal & jam selesai.
 * Format booking_date: 'YYYY-MM-DD', time_slot: 'HH:MM - HH:MM' (mis. '19:00 - 21:00').
 */
function isBookingExpired(bookingDate, timeSlot, nowMs = Date.now()) {
  if (!bookingDate || !timeSlot || !String(timeSlot).includes("-")) return false;
  const dateStr = String(bookingDate).slice(0, 10);
  const dateParts = dateStr.split("-").map(Number);
  if (dateParts.length !== 3 || dateParts.some(Number.isNaN)) return false;

  const endTimeRaw = String(timeSlot).split("-").pop().trim();
  const timeParts = endTimeRaw.split(":").map(Number);
  if (timeParts.length !== 2 || timeParts.some(Number.isNaN)) return false;

  const [year, month, day] = dateParts;
  const [hour, minute] = timeParts;
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return false;

  const endDate = new Date(year, month - 1, day, hour, minute, 0, 0);
  return nowMs > endDate.getTime();
}

async function purgeExpiredBookings() {
  const [rows] = await pool.query("SELECT id, booking_date, time_slot FROM bookings");
  if (!rows.length) return 0;

  const nowMs = Date.now();
  const expiredIds = rows
    .filter((row) => isBookingExpired(row.booking_date, row.time_slot, nowMs))
    .map((row) => row.id);

  if (expiredIds.length === 0) return 0;

  await pool.query("DELETE FROM bookings WHERE id IN (?)", [expiredIds]);
  return expiredIds.length;
}

module.exports = {
  isBookingExpired,
  purgeExpiredBookings
};
