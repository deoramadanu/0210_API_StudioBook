require("dotenv").config();

const express = require("express");
const cors = require("cors");
const pool = require("./config/db");
const { purgeExpiredBookings } = require("./utils/autoPurge");

const authRoutes = require("./routes/auth");
const studioRoutes = require("./routes/studios");
const equipmentRoutes = require("./routes/equipment");
const bookingRoutes = require("./routes/bookings");
const bandRoutes = require("./routes/bands");

const app = express();
const PORT = Number(process.env.PORT || 3000);

app.use(cors());
app.use(express.json());

// Request logger sederhana untuk memantau koneksi dari Android Emulator
app.use((req, _res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl}`);
  next();
});

// Root endpoint info
app.get("/", (_req, res) => {
  res.json({
    service: "0210_API_StudioBook",
    version: "1.0.0",
    author: "Alfilla Deo Ramadanu (20240140210)",
    healthCheck: "/api/health"
  });
});

// Health check & verifikasi koneksi MySQL (XAMPP)
app.get("/api/health", async (_req, res) => {
  try {
    await pool.query("SELECT 1 AS ok");
    return res.json({
      status: "ok",
      database: "connected",
      timestamp: new Date().toISOString()
    });
  } catch (err) {
    return res.status(503).json({
      status: "error",
      database: "disconnected",
      message: "Tidak dapat terhubung ke MySQL. Pastikan XAMPP MySQL aktif dan database studiobook_db sudah diimport.",
      error: err.message
    });
  }
});

// Mount semua REST API routes sesuai ApiService.kt & SRS v1.0
app.use("/api", authRoutes);
app.use("/api/studios", studioRoutes);
app.use("/api/equipment", equipmentRoutes);
app.use("/api/bookings", bookingRoutes);
app.use("/api/bands", bandRoutes);

// 404 fallback
app.use((req, res) => {
  res.status(404).json({
    message: `Endpoint ${req.method} ${req.originalUrl} tidak ditemukan.`
  });
});

// Global error handler
app.use((err, _req, res, _next) => {
  console.error("[StudioBook API Error]", err);
  res.status(err.status || 500).json({
    message: err.message || "Terjadi kesalahan internal pada server."
  });
});

// Auto-purge berkala setiap 5 menit untuk jadwal yang sudah lewat batas tanggal & jam selesai
const AUTO_PURGE_INTERVAL_MS = 5 * 60 * 1000;
setInterval(() => {
  purgeExpiredBookings()
    .then((deletedCount) => {
      if (deletedCount > 0) {
        console.log(`[Auto-Purge] Menghapus ${deletedCount} jadwal kadaluarsa.`);
      }
    })
    .catch((err) => {
      console.warn(`[Auto-Purge] Lewati pengecekan sementara: ${err.message}`);
    });
}, AUTO_PURGE_INTERVAL_MS);

app.listen(PORT, "0.0.0.0", () => {
  console.log(`StudioBook API berjalan di http://localhost:${PORT}`);
  console.log(`Android Emulator URL : http://10.0.2.2:${PORT}/api/`);
  console.log(`Health Check         : http://localhost:${PORT}/api/health`);

  purgeExpiredBookings()
    .then((deletedCount) => {
      if (deletedCount > 0) {
        console.log(`[Auto-Purge Startup] Menghapus ${deletedCount} jadwal kadaluarsa.`);
      }
    })
    .catch(() => {
      // Abaikan jika tabel belum diimport saat pertama kali server dijalankan
    });
});
