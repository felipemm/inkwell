import { db } from "../database.ts";
import { now } from "../domain/post.ts";

/**
 * Publishes every due scheduled post. Due-ness is decided at request time, so
 * restarts do not lose schedules and tests do not need to wait for a timer.
 * Selecting and publishing in one transaction makes concurrent sweeps safe.
 */
export function sweepScheduled(): number[] {
  const conn = db();
  const sweep = conn.transaction(() => {
    const cutoff = now();
    const due = conn
      .query(
        "SELECT id FROM posts WHERE status = 'scheduled' AND publish_at IS NOT NULL AND publish_at <= ? ORDER BY id",
      )
      .all(cutoff) as { id: number }[];
    if (due.length === 0) return [];

    conn.run(
      "UPDATE posts SET status = 'published', updated_at = ? WHERE status = 'scheduled' AND publish_at IS NOT NULL AND publish_at <= ?",
      [cutoff, cutoff],
    );
    return due.map((row) => row.id);
  });
  return sweep();
}
