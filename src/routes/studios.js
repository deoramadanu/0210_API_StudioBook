const express = require("express");
const { v4: uuidv4 } = require("uuid");
const pool = require("../config/db");
const { authenticateToken, requireAdmin } = require("../middleware/auth");

const router = express.Router();

function mapStudio(row) {
  return {
    id: row.id,
    name: row.name,
    capacity: Number(row.capacity),
    pricePerHour: Number(row.price_per_hour),
    facilities: row.facilities,
    isAvailable: Boolean(row.is_available)
  };
}

// READ & SEARCH: GET /api/studios?q=
router.get("/", authenticateToken, async (req, res) => {
  try {
    const q = String(req.query.q || "").trim();
    let rows;
    if (q) {
      const like = `%${q}%`;
      [rows] = await pool.query(
        `SELECT * FROM studios
         WHERE name LIKE ? OR facilities LIKE ?
         ORDER BY created_at DESC`,
        [like, like]
      );
    } else {
      [rows] = await pool.query("SELECT * FROM studios ORDER BY created_at DESC");
    }
    return res.json(rows.map(mapStudio));
  } catch (err) {
    return res.status(500).json({ message: "Gagal memuat data studio.", error: err.message });
  }
});

// CREATE (ADMIN): POST /api/studios
router.post("/", authenticateToken, requireAdmin, async (req, res) => {
  try {
    const name = String(req.body.name || "").trim();
    const capacity = Number(req.body.capacity);
    const pricePerHour = Number(req.body.pricePerHour);
    const facilities = String(req.body.facilities || "Standar Studio Musik").trim();
    const isAvailable = req.body.isAvailable !== undefined ? Boolean(req.body.isAvailable) : true;

    if (!name) return res.status(400).json({ message: "Nama studio wajib diisi." });
    if (!Number.isFinite(capacity) || capacity <= 0) {
      return res.status(400).json({ message: "Kapasitas minimal 1 orang." });
    }
    if (!Number.isFinite(pricePerHour) || pricePerHour < 0) {
      return res.status(400).json({ message: "Harga per jam tidak boleh negatif." });
    }

    const id = uuidv4();
    await pool.query(
      `INSERT INTO studios (id, name, capacity, price_per_hour, facilities, is_available)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [id, name, capacity, pricePerHour, facilities, isAvailable]
    );

    const [rows] = await pool.query("SELECT * FROM studios WHERE id = ?", [id]);
    return res.status(201).json(mapStudio(rows[0]));
  } catch (err) {
    return res.status(500).json({ message: "Gagal menambahkan studio.", error: err.message });
  }
});

// UPDATE (ADMIN): PUT /api/studios/:id
router.put("/:id", authenticateToken, requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const [existing] = await pool.query("SELECT * FROM studios WHERE id = ?", [id]);
    if (existing.length === 0) {
      return res.status(404).json({ message: "Studio tidak ditemukan." });
    }

    const name = String(req.body.name ?? existing[0].name).trim();
    const capacity = Number(req.body.capacity ?? existing[0].capacity);
    const pricePerHour = Number(req.body.pricePerHour ?? existing[0].price_per_hour);
    const facilities = String(req.body.facilities ?? existing[0].facilities).trim();
    const isAvailable = req.body.isAvailable !== undefined
      ? Boolean(req.body.isAvailable)
      : Boolean(existing[0].is_available);

    if (!name || capacity <= 0 || pricePerHour < 0) {
      return res.status(400).json({ message: "Data studio tidak valid." });
    }

    await pool.query(
      `UPDATE studios
       SET name = ?, capacity = ?, price_per_hour = ?, facilities = ?, is_available = ?
       WHERE id = ?`,
      [name, capacity, pricePerHour, facilities, isAvailable, id]
    );

    const [rows] = await pool.query("SELECT * FROM studios WHERE id = ?", [id]);
    return res.json(mapStudio(rows[0]));
  } catch (err) {
    return res.status(500).json({ message: "Gagal memperbarui studio.", error: err.message });
  }
});

// DELETE (ADMIN): DELETE /api/studios/:id
router.delete("/:id", authenticateToken, requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const [result] = await pool.query("DELETE FROM studios WHERE id = ?", [id]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ message: "Studio tidak ditemukan." });
    }
    return res.status(204).send();
  } catch (err) {
    if (err.code === "ER_ROW_IS_REFERENCED_2") {
      return res.status(409).json({
        message: "Studio tidak dapat dihapus karena masih memiliki jadwal booking aktif."
      });
    }
    return res.status(500).json({ message: "Gagal menghapus studio.", error: err.message });
  }
});

module.exports = router;
