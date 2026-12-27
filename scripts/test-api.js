/**
 * End-to-End API Smoke Test untuk 0210_API_StudioBook
 * Menguji: Health Check, Register USER, Login USER/ADMIN, Refresh Token Rotation,
 * CRUDS Studios, CRUDS Equipment, CRUDS Bands, Booking + Anti-Bentrok 409,
 * ACC Transfer Admin (Pending -> Confirmed), Delete, dan Logout.
 *
 * Cara jalan: pastikan XAMPP MySQL + `npm start` aktif, lalu jalankan `npm test`.
 */

const BASE_URL = process.env.API_BASE_URL || "http://127.0.0.1:3000/api";

async function req(method, path, { token, body } = {}) {
  const headers = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers["Authorization"] = `Bearer ${token}`;

  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });

  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch (_) {
    json = text;
  }
  return { status: res.status, data: json };
}

function assert(condition, label) {
  if (!condition) {
    throw new Error(`GAGAL: ${label}`);
  }
  console.log(`  [OK] ${label}`);
}

async function runTests() {
  console.log(`\n=== StudioBook E2E API Test (${BASE_URL}) ===\n`);

  // 1. Health Check
  const health = await req("GET", "/health");
  assert(health.status === 200 && health.data?.database === "connected", "GET /health -> MySQL connected");

  // 2. Register akun USER baru (unik per run)
  const testEmail = `test_${Date.now()}@studiobook.id`;
  const reg = await req("POST", "/auth/register", {
    body: { name: "Tester Band", email: testEmail, password: "password123" }
  });
  assert(reg.status === 201 && reg.data?.user?.role === "USER", "POST /auth/register -> role USER & JWT terbit");

  // 3. Refresh Token Rotation
  const rotated = await req("POST", "/auth/refresh", {
    body: { refreshToken: reg.data.refreshToken }
  });
  assert(
    rotated.status === 200 && rotated.data?.accessToken && rotated.data.refreshToken !== reg.data.refreshToken,
    "POST /auth/refresh -> rotasi Access & Refresh Token"
  );
  const userToken = rotated.data.accessToken;
  const userRefresh = rotated.data.refreshToken;

  // 4. GET /users/me
  const me = await req("GET", "/users/me", { token: userToken });
  assert(me.status === 200 && me.data?.email === testEmail, "GET /users/me -> verifikasi Bearer JWT");

  // 5. Login Admin
  const adminLogin = await req("POST", "/auth/login", {
    body: { email: "admin@studiobook.id", password: "admindeo2026" }
  });
  assert(adminLogin.status === 200 && adminLogin.data?.user?.role === "ADMIN", "POST /auth/login -> ADMIN sukses");
  const adminToken = adminLogin.data.accessToken;

  // 6. CRUDS 1: Studios (Create -> Read/Search -> Update -> Delete nanti setelah booking)
  const createdStudio = await req("POST", "/studios", {
    token: adminToken,
    body: {
      name: "Studio SmokeTest",
      capacity: 5,
      pricePerHour: 75000,
      facilities: "Drum, Amp Gitar, Mic"
    }
  });
  assert(createdStudio.status === 201 && createdStudio.data?.id, "CRUDS 1 Studios: POST create (Admin)");
  const studioId = createdStudio.data.id;

  const searchStudio = await req("GET", "/studios?q=SmokeTest", { token: userToken });
  assert(searchStudio.status === 200 && searchStudio.data.some((s) => s.id === studioId), "CRUDS 1 Studios: GET search");

  const updatedStudio = await req("PUT", `/studios/${studioId}`, {
    token: adminToken,
    body: {
      name: "Studio SmokeTest Updated",
      capacity: 6,
      pricePerHour: 80000,
      facilities: "Drum, Amp Gitar, Keyboard",
      isAvailable: true
    }
  });
  assert(updatedStudio.status === 200 && updatedStudio.data?.capacity === 6, "CRUDS 1 Studios: PUT update (Admin)");

  // 7. CRUDS 2: Equipment (Create -> Search -> Update -> Delete)
  const createdEq = await req("POST", "/equipment", {
    token: adminToken,
    body: { name: "Bass Active Test", category: "Bass", pricePerSession: 20000, stock: 2 }
  });
  assert(createdEq.status === 201 && createdEq.data?.id, "CRUDS 2 Equipment: POST create (Admin)");
  const eqId = createdEq.data.id;

  const searchEq = await req("GET", "/equipment?q=Bass", { token: userToken });
  assert(searchEq.status === 200 && searchEq.data.some((e) => e.id === eqId), "CRUDS 2 Equipment: GET search");

  const updatedEq = await req("PUT", `/equipment/${eqId}`, {
    token: adminToken,
    body: { name: "Bass Active Test", category: "Bass", pricePerSession: 25000, stock: 3 }
  });
  assert(updatedEq.status === 200 && updatedEq.data?.stock === 3, "CRUDS 2 Equipment: PUT update");

  // 8. CRUDS 4: Bands (Create -> Search -> Update -> Delete)
  const createdBand = await req("POST", "/bands", {
    token: userToken,
    body: { bandName: "Test Echoes", genre: "Rock", memberCount: 4, contactPhone: "08123456789" }
  });
  assert(createdBand.status === 201 && createdBand.data?.id, "CRUDS 4 Bands: POST create (User)");
  const bandId = createdBand.data.id;

  const updatedBand = await req("PUT", `/bands/${bandId}`, {
    token: userToken,
    body: { bandName: "Test Echoes Live", genre: "Indie Rock", memberCount: 5, contactPhone: "08123456789" }
  });
  assert(updatedBand.status === 200 && updatedBand.data?.memberCount === 5, "CRUDS 4 Bands: PUT update");

  // 9. CRUDS 3: Bookings + Anti-Bentrok 409 + ACC Admin + Delete
  const futureDate = "2027-01-15";
  const bookingPayload = {
    studioId,
    equipmentId: eqId,
    bandId,
    bandName: "Test Echoes Live",
    bookerName: "Tester Band",
    date: futureDate,
    timeSlot: "19:00 - 21:00",
    durationHours: 2,
    transferConfirmed: true
  };

  const createdBooking = await req("POST", "/bookings", { token: userToken, body: bookingPayload });
  assert(
    createdBooking.status === 201 && createdBooking.data?.status === "Pending",
    "CRUDS 3 Bookings: POST create -> status Pending"
  );
  const bookingId = createdBooking.data.id;

  const clashBooking = await req("POST", "/bookings", { token: userToken, body: bookingPayload });
  assert(clashBooking.status === 409, "CRUDS 3 Bookings: Anti-bentrok Studio+Tanggal+Jam -> HTTP 409 Conflict");

  const userTryAcc = await req("PATCH", `/bookings/${bookingId}/status`, {
    token: userToken,
    body: { status: "Confirmed" }
  });
  assert(userTryAcc.status === 403, "Authorization: USER ditolak saat mencoba ACC booking -> HTTP 403");

  const adminAcc = await req("PATCH", `/bookings/${bookingId}/status`, {
    token: adminToken,
    body: { status: "Confirmed" }
  });
  assert(adminAcc.status === 200 && adminAcc.data?.status === "Confirmed", "CRUDS 3 Bookings: Admin ACC Pending -> Confirmed");

  // 10. Cleanup semua data uji
  assert((await req("DELETE", `/bookings/${bookingId}`, { token: adminToken })).status === 204, "DELETE booking (Admin)");
  assert((await req("DELETE", `/bands/${bandId}`, { token: userToken })).status === 204, "DELETE band (Owner)");
  assert((await req("DELETE", `/equipment/${eqId}`, { token: adminToken })).status === 204, "DELETE equipment (Admin)");
  assert((await req("DELETE", `/studios/${studioId}`, { token: adminToken })).status === 204, "DELETE studio (Admin)");

  // 11. Logout & verifikasi refresh token dicabut
  const logoutRes = await req("POST", "/auth/logout", { body: { refreshToken: userRefresh } });
  assert(logoutRes.status === 200, "POST /auth/logout -> sukses");

  const reuseRefresh = await req("POST", "/auth/refresh", { body: { refreshToken: userRefresh } });
  assert(reuseRefresh.status === 401, "POST /auth/refresh setelah logout ditolak -> HTTP 401");

  console.log("\n=== SEMUA 17 PENGUJIAN END-TO-END LULUS 100%! ===\n");
}

runTests().catch((err) => {
  console.error(`\n[TEST ERROR] ${err.message}`);
  console.error("Pastikan XAMPP MySQL aktif dan server berjalan (`npm start`).\n");
  process.exit(1);
});
