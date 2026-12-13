// The live query for the notes list (Neon Realtime, beta).
// Defined and sealed only in trusted server code: the browser gets a sealed query it can't read or change.
import { createRealtime, rawSql } from '@neon/realtime/server';

export type Note = { id: string; body: string; created_at: Date };

// Read-only and deterministic, one SELECT with no ';'. The user id comes from the verified token,
// so each sealed query only ever matches that user's rows.
export function notesQuery(userId: string) {
  return rawSql<Note>(
    `SELECT id, body, created_at FROM notes WHERE user_id = $1 ORDER BY created_at DESC LIMIT 20`,
    [userId]
  );
}

// `db` is the database name from DATABASE_URL.
export function createNotesRealtime(secret: string) {
  return createRealtime({ secret, db: 'neondb' });
}
