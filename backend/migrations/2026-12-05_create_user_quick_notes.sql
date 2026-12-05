-- ============================================================================
-- Migration: Create user_quick_notes table (Idempotent)
-- Date: 2026-12-05
-- Purpose:
--   Stores one persistent single-page Quick Notes sheet per authenticated user.
--   Note: usuario_id uses INT to match usuarios.id (AUTO_INCREMENT signed INT).
-- ============================================================================

CREATE TABLE IF NOT EXISTS user_quick_notes (
  id INT AUTO_INCREMENT PRIMARY KEY,
  usuario_id INT NOT NULL,
  content LONGTEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uk_user_quick_notes_usuario (usuario_id),
  CONSTRAINT fk_user_quick_notes_usuario
    FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- DOWN (Rollback):
-- ----------------------------------------------------------------------------
-- DROP TABLE IF EXISTS user_quick_notes;
