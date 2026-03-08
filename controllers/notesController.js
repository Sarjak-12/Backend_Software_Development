import { z } from "zod";
import pool from "../db/pool.js";

const createNoteSchema = z.object({
  title: z.string().trim().max(255).nullable().optional(),
  content: z.string().trim().max(20000).nullable().optional(),
  pinned: z.boolean().optional()
});

const updateNoteSchema = z.object({
  title: z.string().trim().max(255).nullable().optional(),
  content: z.string().trim().max(20000).nullable().optional(),
  pinned: z.boolean().optional()
});

const updatePinSchema = z.object({
  pinned: z.boolean()
});

function parsePagination(query) {
  const page = Math.max(1, Number.parseInt(query.page || "1", 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(query.limit || "20", 10) || 20));
  return { page, limit, offset: (page - 1) * limit };
}

export async function getNotes(req, res) {
  const { page, limit, offset } = parsePagination(req.query);
  const values = [req.user.id];
  const where = ["user_id = $1"];

  if (req.query.q) {
    values.push(`%${req.query.q.trim()}%`);
    where.push(`(COALESCE(title, '') ILIKE $${values.length} OR COALESCE(content, '') ILIKE $${values.length})`);
  }

  const whereClause = where.join(" AND ");
  const countQuery = await pool.query(
    `SELECT COUNT(*)::int AS total FROM notes WHERE ${whereClause}`,
    values
  );

  values.push(limit, offset);
  const listQuery = await pool.query(
    `
      SELECT id, user_id, title, content, pinned, created_at, updated_at
      FROM notes
      WHERE ${whereClause}
      ORDER BY pinned DESC, updated_at DESC
      LIMIT $${values.length - 1}
      OFFSET $${values.length}
    `,
    values
  );

  const total = countQuery.rows[0]?.total || 0;
  return res.status(200).json({
    items: listQuery.rows,
    page,
    limit,
    total,
    pages: Math.max(1, Math.ceil(total / limit))
  });
}

export async function createNote(req, res, next) {
  const parsed = createNoteSchema.safeParse(req.body);
  if (!parsed.success) {
    return next({ status: 400, message: "Validation failed", details: parsed.error.flatten() });
  }

  const { title, content, pinned } = parsed.data;
  const created = await pool.query(
    `
      INSERT INTO notes (user_id, title, content, pinned)
      VALUES ($1, $2, $3, $4)
      RETURNING id, user_id, title, content, pinned, created_at, updated_at
    `,
    [req.user.id, title || null, content || null, Boolean(pinned)]
  );

  return res.status(201).json(created.rows[0]);
}

export async function updateNote(req, res, next) {
  const parsed = updateNoteSchema.safeParse(req.body);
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
      UPDATE notes
      SET ${fields.join(", ")}
      WHERE id = $${idx} AND user_id = $${idx + 1}
      RETURNING id, user_id, title, content, pinned, created_at, updated_at
    `,
    values
  );

  if (updated.rowCount === 0) {
    return next({ status: 404, message: "Note not found" });
  }

  return res.status(200).json(updated.rows[0]);
}

export async function deleteNote(req, res, next) {
  const deleted = await pool.query("DELETE FROM notes WHERE id = $1 AND user_id = $2 RETURNING id", [
    req.params.id,
    req.user.id
  ]);

  if (deleted.rowCount === 0) {
    return next({ status: 404, message: "Note not found" });
  }

  return res.status(200).json({ message: "Note deleted" });
}

export async function patchNotePin(req, res, next) {
  const parsed = updatePinSchema.safeParse(req.body);
  if (!parsed.success) {
    return next({ status: 400, message: "Validation failed", details: parsed.error.flatten() });
  }

  const updated = await pool.query(
    `
      UPDATE notes
      SET pinned = $1
      WHERE id = $2 AND user_id = $3
      RETURNING id, user_id, title, content, pinned, created_at, updated_at
    `,
    [parsed.data.pinned, req.params.id, req.user.id]
  );

  if (updated.rowCount === 0) {
    return next({ status: 404, message: "Note not found" });
  }

  return res.status(200).json(updated.rows[0]);
}
