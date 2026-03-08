import { z } from "zod";
import pool from "../db/pool.js";

const createEventSchema = z
  .object({
    title: z.string().trim().min(1).max(255),
    description: z.string().trim().max(5000).nullable().optional(),
    start_time: z.string().datetime(),
    end_time: z.string().datetime(),
    color: z.string().trim().max(20).optional()
  })
  .refine((data) => new Date(data.end_time).getTime() > new Date(data.start_time).getTime(), {
    message: "end_time must be after start_time",
    path: ["end_time"]
  });

const updateEventSchema = z
  .object({
    title: z.string().trim().min(1).max(255).optional(),
    description: z.string().trim().max(5000).nullable().optional(),
    start_time: z.string().datetime().optional(),
    end_time: z.string().datetime().optional(),
    color: z.string().trim().max(20).nullable().optional()
  })
  .refine(
    (data) =>
      !data.start_time ||
      !data.end_time ||
      new Date(data.end_time).getTime() > new Date(data.start_time).getTime(),
    { message: "end_time must be after start_time", path: ["end_time"] }
  );

function getMonthBounds(month, year) {
  const now = new Date();
  const m = Number(month) || now.getUTCMonth() + 1;
  const y = Number(year) || now.getUTCFullYear();

  const start = new Date(Date.UTC(y, m - 1, 1, 0, 0, 0));
  const end = new Date(Date.UTC(y, m, 1, 0, 0, 0));
  return { start, end };
}

export async function getEvents(req, res) {
  const { start, end } = getMonthBounds(req.query.month, req.query.year);

  const result = await pool.query(
    `
      SELECT id, user_id, title, description, start_time, end_time, color, created_at
      FROM events
      WHERE user_id = $1
      AND start_time < $3
      AND end_time >= $2
      ORDER BY start_time ASC
    `,
    [req.user.id, start.toISOString(), end.toISOString()]
  );

  return res.status(200).json(result.rows);
}

export async function createEvent(req, res, next) {
  const parsed = createEventSchema.safeParse(req.body);
  if (!parsed.success) {
    return next({ status: 400, message: "Validation failed", details: parsed.error.flatten() });
  }

  const { title, description, start_time, end_time, color } = parsed.data;
  const created = await pool.query(
    `
      INSERT INTO events (user_id, title, description, start_time, end_time, color)
      VALUES ($1, $2, $3, $4, $5, $6)
      RETURNING id, user_id, title, description, start_time, end_time, color, created_at
    `,
    [req.user.id, title, description || null, start_time, end_time, color || null]
  );

  return res.status(201).json(created.rows[0]);
}

export async function updateEvent(req, res, next) {
  const parsed = updateEventSchema.safeParse(req.body);
  if (!parsed.success) {
    return next({ status: 400, message: "Validation failed", details: parsed.error.flatten() });
  }
  if (Object.keys(parsed.data).length === 0) {
    return next({ status: 400, message: "No fields to update" });
  }

  const fields = [];
  const values = [];
  let idx = 1;
  for (const [key, value] of Object.entries(parsed.data)) {
    fields.push(`${key} = $${idx}`);
    values.push(value);
    idx += 1;
  }

  values.push(req.params.id, req.user.id);
  const updated = await pool.query(
    `
      UPDATE events
      SET ${fields.join(", ")}
      WHERE id = $${idx} AND user_id = $${idx + 1}
      RETURNING id, user_id, title, description, start_time, end_time, color, created_at
    `,
    values
  );

  if (updated.rowCount === 0) {
    return next({ status: 404, message: "Event not found" });
  }
  return res.status(200).json(updated.rows[0]);
}

export async function deleteEvent(req, res, next) {
  const deleted = await pool.query("DELETE FROM events WHERE id = $1 AND user_id = $2 RETURNING id", [
    req.params.id,
    req.user.id
  ]);

  if (deleted.rowCount === 0) {
    return next({ status: 404, message: "Event not found" });
  }

  return res.status(200).json({ message: "Event deleted" });
}
