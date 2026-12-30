const express = require("express");
const { v4: uuidv4 } = require("uuid");
const pool = require("../config/db");
const { authenticateToken } = require("../middleware/auth");

const router = express.Router();

function mapBand(row) {
  return {
    id: row.id,
    userId: row.user_id,
    bandName: row.band_name,
    genre: row.genre,
    memberCount: Number(row.member_count),
    contactPhone: row.contact_phone || ""
  };
}

// READ & SEARCH: GET /api/bands?q=
router.get("/", authenticateToken, async (req, res) => {
  try {
    const q = String(req.query.q || "").trim();
    const isAdmin = req.user.role === "ADMIN";
    let rows;

    if (isAdmin) {
      if (q) {
        const like = `%${q}%`;
        [rows] = await pool.query(
          "SELECT * FROM bands WHERE band_name LIKE ? OR genre LIKE ? ORDER BY created_at DESC",
          [like, like]
        );
      } else {
        [rows] = await pool.query("SELECT * FROM bands ORDER BY created_at DESC");
      }
    } else {
      if (q) {
        const like = `%${q}%`;
        [rows] = await pool.query(
          `SELECT * FROM bands
           WHERE user_id = ? AND (band_name LIKE ? OR genre LIKE ?)
           ORDER BY created_at DESC`,
          [req.user.id, like, like]
        );
      } else {
        [rows] = await pool.query(
          "SELECT * FROM bands WHERE user_id = ? ORDER BY created_at DESC",
          [req.user.id]
        );
      }
    }

    return res.json(rows.map(mapBand));
  } catch (err) {
    return res.status(500).json({ message: "Gagal memuat daftar band.", error: err.message });
  }
});

// CREATE: POST /api/bands
router.post("/", authenticateToken, async (req, res) => {
  try {
    const bandName = String(req.body.bandName || "").trim();
    const genre = String(req.body.genre || "").trim();
    const memberCount = Number(req.body.memberCount || 4);
    const contactPhone = String(req.body.contactPhone || "").trim();

    if (!bandName || !genre) {
      return res.status(400).json({ message: "Nama band dan genre wajib diisi." });
    }
    if (!Number.isFinite(memberCount) || memberCount < 1) {
      return res.status(400).json({ message: "Jumlah personel minimal 1 orang." });
    }
    if (contactPhone && !/^\d{9,15}$/.test(contactPhone)) {
      return res.status(400).json({ message: "Nomor kontak wajib berupa angka (9-15 digit)." });
    }

    const id = uuidv4();
    await pool.query(
      `INSERT INTO bands (id, user_id, band_name, genre, member_count, contact_phone)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [id, req.user.id, bandName, genre, memberCount, contactPhone || null]
    );

    const [rows] = await pool.query("SELECT * FROM bands WHERE id = ?", [id]);
    return res.status(201).json(mapBand(rows[0]));
  } catch (err) {
    return res.status(500).json({ message: "Gagal menambahkan profil band.", error: err.message });
  }
});

// UPDATE: PUT /api/bands/:id
router.put("/:id", authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    const [existing] = await pool.query("SELECT * FROM bands WHERE id = ?", [id]);
    if (existing.length === 0) {
      return res.status(404).json({ message: "Profil band tidak ditemukan." });
    }
    if (req.user.role !== "ADMIN" && existing[0].user_id !== req.user.id) {
      return res.status(403).json({ message: "Tidak berhak mengubah profil band milik akun lain." });
    }

    const bandName = String(req.body.bandName ?? existing[0].band_name).trim();
    const genre = String(req.body.genre ?? existing[0].genre).trim();
    const memberCount = Number(req.body.memberCount ?? existing[0].member_count);
    const contactPhone = String(req.body.contactPhone ?? existing[0].contact_phone ?? "").trim();

    if (!bandName || !genre || memberCount < 1) {
      return res.status(400).json({ message: "Data profil band tidak valid." });
    }
    if (contactPhone && !/^\d{9,15}$/.test(contactPhone)) {
      return res.status(400).json({ message: "Nomor kontak wajib berupa angka (9-15 digit)." });
    }

    await pool.query(
      `UPDATE bands
       SET band_name = ?, genre = ?, member_count = ?, contact_phone = ?
       WHERE id = ?`,
      [bandName, genre, memberCount, contactPhone || null, id]
    );

    const [rows] = await pool.query("SELECT * FROM bands WHERE id = ?", [id]);
    return res.json(mapBand(rows[0]));
  } catch (err) {
    return res.status(500).json({ message: "Gagal memperbarui profil band.", error: err.message });
  }
});

// DELETE: DELETE /api/bands/:id
router.delete("/:id", authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    const [existing] = await pool.query("SELECT * FROM bands WHERE id = ?", [id]);
    if (existing.length === 0) {
      return res.status(404).json({ message: "Profil band tidak ditemukan." });
    }
    if (req.user.role !== "ADMIN" && existing[0].user_id !== req.user.id) {
      return res.status(403).json({ message: "Tidak berhak menghapus profil band milik akun lain." });
    }

    await pool.query("DELETE FROM bands WHERE id = ?", [id]);
    return res.status(204).send();
  } catch (err) {
    return res.status(500).json({ message: "Gagal menghapus profil band.", error: err.message });
  }
});

module.exports = router;
