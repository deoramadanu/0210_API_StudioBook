const express = require("express");
const { v4: uuidv4 } = require("uuid");
const pool = require("../config/db");
const { authenticateToken, requireAdmin } = require("../middleware/auth");

const router = express.Router();

function mapEquipment(row) {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    pricePerSession: Number(row.price_per_session),
    stock: Number(row.stock),
    isAvailable: Boolean(row.is_available)
  };
}

// READ & SEARCH: GET /api/equipment?q=
router.get("/", authenticateToken, async (req, res) => {
  try {
    const q = String(req.query.q || "").trim();
    let rows;
    if (q) {
      const like = `%${q}%`;
      [rows] = await pool.query(
        `SELECT * FROM equipment
         WHERE name LIKE ? OR category LIKE ?
         ORDER BY created_at DESC`,
        [like, like]
      );
    } else {
      [rows] = await pool.query("SELECT * FROM equipment ORDER BY created_at DESC");
    }
    return res.json(rows.map(mapEquipment));
  } catch (err) {
    return res.status(500).json({ message: "Gagal memuat data alat musik.", error: err.message });
  }
});

// CREATE (ADMIN): POST /api/equipment
router.post("/", authenticateToken, requireAdmin, async (req, res) => {
  try {
    const name = String(req.body.name || "").trim();
    const category = String(req.body.category || "Umum").trim() || "Umum";
    const pricePerSession = Number(req.body.pricePerSession);
    const stock = Number(req.body.stock);

    if (!name) return res.status(400).json({ message: "Nama alat musik wajib diisi." });
    if (!Number.isFinite(pricePerSession) || pricePerSession < 0) {
      return res.status(400).json({ message: "Tarif alat tidak boleh negatif." });
    }
    if (!Number.isFinite(stock) || stock < 0) {
      return res.status(400).json({ message: "Stok alat tidak boleh negatif." });
    }

    const id = uuidv4();
    const isAvailable = stock > 0;
    await pool.query(
      `INSERT INTO equipment (id, name, category, price_per_session, stock, is_available)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [id, name, category, pricePerSession, stock, isAvailable]
    );

    const [rows] = await pool.query("SELECT * FROM equipment WHERE id = ?", [id]);
    return res.status(201).json(mapEquipment(rows[0]));
  } catch (err) {
    return res.status(500).json({ message: "Gagal menambahkan alat musik.", error: err.message });
  }
});

// UPDATE (ADMIN): PUT /api/equipment/:id
router.put("/:id", authenticateToken, requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const [existing] = await pool.query("SELECT * FROM equipment WHERE id = ?", [id]);
    if (existing.length === 0) {
      return res.status(404).json({ message: "Alat musik tidak ditemukan." });
    }

    const name = String(req.body.name ?? existing[0].name).trim();
    const category = String(req.body.category ?? existing[0].category).trim() || "Umum";
    const pricePerSession = Number(req.body.pricePerSession ?? existing[0].price_per_session);
    const stock = Number(req.body.stock ?? existing[0].stock);
    const isAvailable = stock > 0;

    if (!name || pricePerSession < 0 || stock < 0) {
      return res.status(400).json({ message: "Data alat musik tidak valid." });
    }

    await pool.query(
      `UPDATE equipment
       SET name = ?, category = ?, price_per_session = ?, stock = ?, is_available = ?
       WHERE id = ?`,
      [name, category, pricePerSession, stock, isAvailable, id]
    );

    const [rows] = await pool.query("SELECT * FROM equipment WHERE id = ?", [id]);
    return res.json(mapEquipment(rows[0]));
  } catch (err) {
    return res.status(500).json({ message: "Gagal memperbarui alat musik.", error: err.message });
  }
});

// DELETE (ADMIN): DELETE /api/equipment/:id
router.delete("/:id", authenticateToken, requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const [result] = await pool.query("DELETE FROM equipment WHERE id = ?", [id]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ message: "Alat musik tidak ditemukan." });
    }
    return res.status(204).send();
  } catch (err) {
    return res.status(500).json({ message: "Gagal menghapus alat musik.", error: err.message });
  }
});

module.exports = router;
