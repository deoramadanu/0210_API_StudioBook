const express = require("express");
const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const { v4: uuidv4 } = require("uuid");
const pool = require("../config/db");
const { authenticateToken } = require("../middleware/auth");

const router = express.Router();

const ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || "studiobook_access_secret_2026_0210";
const REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || "studiobook_refresh_secret_2026_0210";
const ACCESS_EXPIRES = process.env.JWT_ACCESS_EXPIRES_IN || "30m";
const REFRESH_DAYS = Number(process.env.JWT_REFRESH_EXPIRES_DAYS || 7);

function sha256(value) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function toMySqlDateTime(date) {
  return date.toISOString().slice(0, 19).replace("T", " ");
}

async function issueSessionTokens(user) {
  const payload = {
    sub: user.id,
    name: user.name,
    email: user.email,
    role: user.role
  };

  const accessToken = jwt.sign(payload, ACCESS_SECRET, { expiresIn: ACCESS_EXPIRES });
  const refreshToken = jwt.sign(
    { sub: user.id, jti: uuidv4() },
    REFRESH_SECRET,
    { expiresIn: `${REFRESH_DAYS}d` }
  );

  const expiresAt = new Date(Date.now() + REFRESH_DAYS * 24 * 60 * 60 * 1000);
  await pool.query(
    `INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at)
     VALUES (?, ?, ?, ?)`,
    [uuidv4(), user.id, sha256(refreshToken), toMySqlDateTime(expiresAt)]
  );

  return {
    accessToken,
    refreshToken,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role
    }
  };
}

// POST /api/auth/register (Khusus akun baru role USER)
router.post("/auth/register", async (req, res) => {
  try {
    const name = String(req.body.name || "").trim();
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");

    if (!name || !email || !password) {
      return res.status(400).json({ message: "Nama, email, dan password wajib diisi." });
    }
    if (!email.includes("@") || !email.includes(".")) {
      return res.status(400).json({ message: "Format email tidak valid." });
    }
    if (password.length < 6) {
      return res.status(400).json({ message: "Password minimal 6 karakter." });
    }

    const [existing] = await pool.query("SELECT id FROM users WHERE email = ?", [email]);
    if (existing.length > 0) {
      return res.status(409).json({ message: "Email sudah terdaftar. Silakan login." });
    }

    const userId = uuidv4();
    const passwordHash = await bcrypt.hash(password, 10);

    await pool.query(
      "INSERT INTO users (id, name, email, password_hash, role) VALUES (?, ?, ?, ?, 'USER')",
      [userId, name, email, passwordHash]
    );

    const session = await issueSessionTokens({ id: userId, name, email, role: "USER" });
    return res.status(201).json(session);
  } catch (err) {
    return res.status(500).json({ message: "Gagal mendaftar akun.", error: err.message });
  }
});

// POST /api/auth/login (USER & ADMIN)
router.post("/auth/login", async (req, res) => {
  try {
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");

    if (!email || !password) {
      return res.status(400).json({ message: "Email dan password wajib diisi." });
    }

    const [rows] = await pool.query(
      "SELECT id, name, email, password_hash, role FROM users WHERE email = ?",
      [email]
    );
    if (rows.length === 0) {
      return res.status(401).json({ message: "Email atau password salah." });
    }

    const user = rows[0];
    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
      return res.status(401).json({ message: "Email atau password salah." });
    }

    const session = await issueSessionTokens(user);
    return res.json(session);
  } catch (err) {
    return res.status(500).json({ message: "Gagal login.", error: err.message });
  }
});

// POST /api/auth/refresh (Auto-refresh saat Access Token expired 401)
router.post("/auth/refresh", async (req, res) => {
  try {
    const refreshToken = String(req.body.refreshToken || "").trim();
    if (!refreshToken) {
      return res.status(400).json({ message: "Refresh token wajib disertakan." });
    }

    let decoded;
    try {
      decoded = jwt.verify(refreshToken, REFRESH_SECRET);
    } catch (_) {
      return res.status(401).json({ message: "Refresh token tidak valid atau kedaluwarsa." });
    }

    const tokenHash = sha256(refreshToken);
    const [tokenRows] = await pool.query(
      `SELECT id, user_id, expires_at, revoked_at
       FROM refresh_tokens
       WHERE token_hash = ?`,
      [tokenHash]
    );

    if (tokenRows.length === 0 || tokenRows[0].revoked_at !== null) {
      return res.status(401).json({ message: "Sesi refresh token tidak aktif atau telah dicabut." });
    }

    if (new Date(tokenRows[0].expires_at).getTime() < Date.now()) {
      return res.status(401).json({ message: "Refresh token sudah kedaluwarsa." });
    }

    // Rotasi refresh token lama -> revoked
    await pool.query("UPDATE refresh_tokens SET revoked_at = NOW() WHERE id = ?", [tokenRows[0].id]);

    const [userRows] = await pool.query(
      "SELECT id, name, email, role FROM users WHERE id = ?",
      [decoded.sub]
    );
    if (userRows.length === 0) {
      return res.status(401).json({ message: "Pengguna tidak ditemukan." });
    }

    const session = await issueSessionTokens(userRows[0]);
    return res.json(session);
  } catch (err) {
    return res.status(500).json({ message: "Gagal memperbarui sesi.", error: err.message });
  }
});

// POST /api/auth/logout
router.post("/auth/logout", async (req, res) => {
  try {
    const refreshToken = String(req.body.refreshToken || "").trim();
    if (refreshToken) {
      await pool.query(
        "UPDATE refresh_tokens SET revoked_at = NOW() WHERE token_hash = ?",
        [sha256(refreshToken)]
      );
    }
    return res.json({ message: "Logout berhasil." });
  } catch (err) {
    return res.status(500).json({ message: "Gagal logout.", error: err.message });
  }
});

// GET /api/users/me
router.get("/users/me", authenticateToken, async (req, res) => {
  try {
    const [rows] = await pool.query(
      "SELECT id, name, email, role FROM users WHERE id = ?",
      [req.user.id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ message: "Akun tidak ditemukan." });
    }
    return res.json(rows[0]);
  } catch (err) {
    return res.status(500).json({ message: "Gagal memuat profil pengguna.", error: err.message });
  }
});

module.exports = router;
