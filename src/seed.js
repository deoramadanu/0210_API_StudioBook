const bcrypt = require("bcryptjs");
const pool = require("./config/db");

async function seed() {
  const conn = await pool.getConnection();
  try {
    console.log("Menjalankan seed data StudioBook...");

    const adminHash = await bcrypt.hash("admindeo2026", 10);
    const userHash = await bcrypt.hash("user123", 10);

    // 1. Seed Users (2 Admin + 1 User demo)
    await conn.query(
      `INSERT IGNORE INTO users (id, name, email, password_hash, role) VALUES
        ('adm-1', 'Admin StudioBook', 'admin@studiobook.id', ?, 'ADMIN'),
        ('adm-2', 'Admin Staf Studio', 'admin.studiobook@gmail.com', ?, 'ADMIN'),
        ('usr-1', 'Alfilla Deo', 'alfilla@studiobook.id', ?, 'USER')`,
      [adminHash, adminHash, userHash]
    );

    // 2. Seed Studios
    await conn.query(
      `INSERT IGNORE INTO studios (id, name, capacity, price_per_hour, facilities, is_available) VALUES
        ('st-1', 'Studio A - Live Band', 6, 85000, 'Drum Akustik, Amp Gitar & Bass, Mixer, 3 Mic', TRUE),
        ('st-2', 'Studio B - Acoustic & Recording', 4, 65000, 'Keyboard, Condenser Mic, Audio Interface, Monitor', TRUE)`
    );

    // 3. Seed Equipment
    await conn.query(
      `INSERT IGNORE INTO equipment (id, name, category, price_per_session, stock, is_available) VALUES
        ('eq-1', 'Electric Guitar + Cable', 'Gitar', 25000, 3, TRUE),
        ('eq-2', 'Double Pedal Drum', 'Drum', 20000, 2, TRUE),
        ('eq-3', 'Wireless Vocal Mic', 'Vokal', 15000, 4, TRUE)`
    );

    // 4. Seed Bands
    await conn.query(
      `INSERT IGNORE INTO bands (id, user_id, band_name, genre, member_count, contact_phone) VALUES
        ('bnd-1', 'usr-1', 'Neon Distortion', 'Alternative Rock', 4, '081234567890'),
        ('bnd-2', 'usr-1', 'Senja Akustik', 'Indie Folk', 3, '081298765432')`
    );

    console.log("Seed selesai! Akun siap pakai:");
    console.log(" - ADMIN: admin@studiobook.id / admindeo2026");
    console.log(" - USER : alfilla@studiobook.id / user123");
  } catch (err) {
    console.error("Gagal menjalankan seed:", err.message);
    process.exitCode = 1;
  } finally {
    conn.release();
    await pool.end();
  }
}

seed();
