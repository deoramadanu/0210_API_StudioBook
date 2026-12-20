-- ============================================================================
-- StudioBook MySQL Database Schema (Sesuai Kamus Data Bab 6.3 & RAT SRS v1.0)
-- 6 Tabel Relasional Terhubung (Non-Room) + Anti-Bentrok Composite Unique Key
-- ============================================================================

CREATE DATABASE IF NOT EXISTS studiobook_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE studiobook_db;

-- 1. Tabel users
CREATE TABLE IF NOT EXISTS users (
  id VARCHAR(36) PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(120) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('USER', 'ADMIN') NOT NULL DEFAULT 'USER',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 2. Tabel refresh_tokens
CREATE TABLE IF NOT EXISTS refresh_tokens (
  id VARCHAR(36) PRIMARY KEY,
  user_id VARCHAR(36) NOT NULL,
  token_hash VARCHAR(255) NOT NULL UNIQUE,
  expires_at DATETIME NOT NULL,
  revoked_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_refresh_tokens_user
    FOREIGN KEY (user_id) REFERENCES users(id)
    ON DELETE CASCADE
) ENGINE=InnoDB;

-- 3. Tabel studios
CREATE TABLE IF NOT EXISTS studios (
  id VARCHAR(36) PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  capacity INT NOT NULL,
  price_per_hour INT NOT NULL,
  facilities TEXT NOT NULL,
  is_available BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT chk_studios_capacity CHECK (capacity > 0),
  CONSTRAINT chk_studios_price CHECK (price_per_hour >= 0)
) ENGINE=InnoDB;

-- 4. Tabel equipment
CREATE TABLE IF NOT EXISTS equipment (
  id VARCHAR(36) PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  category VARCHAR(50) NOT NULL DEFAULT 'Umum',
  price_per_session INT NOT NULL,
  stock INT NOT NULL DEFAULT 1,
  is_available BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT chk_equipment_price CHECK (price_per_session >= 0),
  CONSTRAINT chk_equipment_stock CHECK (stock >= 0)
) ENGINE=InnoDB;

-- 5. Tabel bands
CREATE TABLE IF NOT EXISTS bands (
  id VARCHAR(36) PRIMARY KEY,
  user_id VARCHAR(36) NOT NULL,
  band_name VARCHAR(100) NOT NULL,
  genre VARCHAR(60) NOT NULL,
  member_count INT NOT NULL DEFAULT 4,
  contact_phone VARCHAR(20) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_bands_user
    FOREIGN KEY (user_id) REFERENCES users(id)
    ON DELETE CASCADE,
  CONSTRAINT chk_bands_member CHECK (member_count >= 1)
) ENGINE=InnoDB;

-- 6. Tabel bookings
-- Aturan bisnis:
--  - Anti-bentrok spesifik: UNIQUE KEY uq_studio_date_slot (studio_id, booking_date, time_slot)
--  - Non-refundable: transfer_confirmed wajib TRUE, status hanya Pending / Confirmed
CREATE TABLE IF NOT EXISTS bookings (
  id VARCHAR(36) PRIMARY KEY,
  user_id VARCHAR(36) NOT NULL,
  studio_id VARCHAR(36) NOT NULL,
  equipment_id VARCHAR(36) NULL,
  band_id VARCHAR(36) NULL,
  band_name VARCHAR(100) NOT NULL,
  booker_name VARCHAR(100) NOT NULL,
  booking_date DATE NOT NULL,
  time_slot VARCHAR(20) NOT NULL,
  duration_hours INT NOT NULL DEFAULT 2,
  total_price INT NOT NULL,
  transfer_confirmed BOOLEAN NOT NULL DEFAULT TRUE,
  status ENUM('Pending', 'Confirmed') NOT NULL DEFAULT 'Pending',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_studio_date_slot (studio_id, booking_date, time_slot),
  CONSTRAINT fk_bookings_user
    FOREIGN KEY (user_id) REFERENCES users(id)
    ON DELETE CASCADE,
  CONSTRAINT fk_bookings_studio
    FOREIGN KEY (studio_id) REFERENCES studios(id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_bookings_equipment
    FOREIGN KEY (equipment_id) REFERENCES equipment(id)
    ON DELETE SET NULL,
  CONSTRAINT fk_bookings_band
    FOREIGN KEY (band_id) REFERENCES bands(id)
    ON DELETE SET NULL,
  CONSTRAINT chk_bookings_price CHECK (total_price >= 0)
) ENGINE=InnoDB;
