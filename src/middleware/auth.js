const jwt = require("jsonwebtoken");

const ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || "studiobook_access_secret_2026_0210";

function authenticateToken(req, res, next) {
  const authHeader = req.headers["authorization"] || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : null;

  if (!token) {
    return res.status(401).json({ message: "Access token tidak ditemukan." });
  }

  try {
    const payload = jwt.verify(token, ACCESS_SECRET);
    req.user = {
      id: payload.sub,
      name: payload.name,
      email: payload.email,
      role: payload.role
    };
    return next();
  } catch (err) {
    return res.status(401).json({ message: "Access token tidak valid atau kedaluwarsa." });
  }
}

function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== "ADMIN") {
    return res.status(403).json({ message: "Akses ditolak. Fitur ini khusus peran ADMIN." });
  }
  return next();
}

module.exports = {
  authenticateToken,
  requireAdmin
};
