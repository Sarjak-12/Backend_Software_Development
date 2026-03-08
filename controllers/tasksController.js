import { z } from "zod";
import pool from "../db/pool.js";

const taskStatus = z.enum(["todo", "in_progress", "done"]);
const taskPriority = z.enum(["low", "medium", "high"]);

const createTaskSchema = z.object({
  project_id: z.string().uuid().nullable().optional(),
  title: z.string().trim().min(1).max(255),
  description: z.string().trim().max(5000).nullable().optional(),
  status: taskStatus.optional(),
  priority: taskPriority.optional(),
  due_date: z.string().date().nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(32)).max(20).optional(),
  position: z.number().int().min(0).optional()
});

const updateTaskSchema = z.object({
  project_id: z.string().uuid().nullable().optional(),
  title: z.string().trim().min(1).max(255).optional(),
  description: z.string().trim().max(5000).nullable().optional(),
  status: taskStatus.optional(),
  priority: taskPriority.optional(),
  due_date: z.string().date().nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(32)).max(20).optional(),
  position: z.number().int().min(0).optional()
});

const updateStatusSchema = z.object({
  status: taskStatus,
  position: z.number().int().min(0).optional()
});

function parsePagination(query) {
  const page = Math.max(1, Number.parseInt(query.page || "1", 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(query.limit || "20", 10) || 20));
  return { page, limit, offset: (page - 1) * limit };
}

export async function getTasks(req, res) {
  const { page, limit, offset } = parsePagination(req.query);
  const values = [req.user.id];
  const where = ["user_id = $1"];

  if (req.query.status) {
    values.push(req.query.status);
    where.push(`status = $${values.length}`);
  }
  if (req.query.priority) {
    values.push(req.query.priority);
    where.push(`priority = $${values.length}`);
  }
  if (req.query.project) {
    values.push(req.query.project);
    where.push(`project_id = $${values.length}`);
  }
  if (req.query.q) {
    values.push(`%${req.query.q.trim()}%`);
    where.push(`(title ILIKE $${values.length} OR COALESCE(description, '') ILIKE $${values.length})`);
  }

  const whereClause = where.join(" AND ");

  const countQuery = await pool.query(
    `SELECT COUNT(*)::int AS total FROM tasks WHERE ${whereClause}`,
    values
  );

  values.push(limit, offset);
  const tasksQuery = await pool.query(
    `
      SELECT id, user_id, project_id, title, description, status, priority, due_date, tags, position, created_at, updated_at
      FROM tasks
      WHERE ${whereClause}
      ORDER BY
        CASE status WHEN 'todo' THEN 1 WHEN 'in_progress' THEN 2 ELSE 3 END,
        position ASC,
        due_date ASC NULLS LAST,
        created_at DESC
      LIMIT $${values.length - 1}
      OFFSET $${values.length}
    `,
    values
  );

  const total = countQuery.rows[0]?.total || 0;
  return res.status(200).json({
    items: tasksQuery.rows,
    page,
    limit,
    total,
    pages: Math.max(1, Math.ceil(total / limit))
  });
}

export async function createTask(req, res, next) {
  const parsed = createTaskSchema.safeParse(req.body);
  if (!parsed.success) {
    return next({ status: 400, message: "Validation failed", details: parsed.error.flatten() });
  }

  const data = parsed.data;
  const status = data.status || "todo";

  let position = data.position;
  if (position === undefined) {
    const positionResult = await pool.query(
      "SELECT COALESCE(MAX(position), -1) + 1 AS next_position FROM tasks WHERE user_id = $1 AND status = $2",
      [req.user.id, status]
    );
    position = positionResult.rows[0].next_position;
  }

  const created = await pool.query(
    `
      INSERT INTO tasks (user_id, project_id, title, description, status, priority, due_date, tags, position)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      RETURNING id, user_id, project_id, title, description, status, priority, due_date, tags, position, created_at, updated_at
    `,
    [
      req.user.id,
      data.project_id || null,
      data.title,
      data.description ?? null,
      status,
      data.priority || "medium",
      data.due_date ?? null,
      data.tags || [],
      position
    ]
  );

  return res.status(201).json(created.rows[0]);
}

export async function updateTask(req, res, next) {
  const parsed = updateTaskSchema.safeParse(req.body);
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
      UPDATE tasks
      SET ${fields.join(", ")}
      WHERE id = $${idx} AND user_id = $${idx + 1}
      RETURNING id, user_id, project_id, title, description, status, priority, due_date, tags, position, created_at, updated_at
    `,
    values
  );

  if (updated.rowCount === 0) {
    return next({ status: 404, message: "Task not found" });
  }
  return res.status(200).json(updated.rows[0]);
}

export async function deleteTask(req, res, next) {
  const deleted = await pool.query("DELETE FROM tasks WHERE id = $1 AND user_id = $2 RETURNING id", [
    req.params.id,
    req.user.id
  ]);

  if (deleted.rowCount === 0) {
    return next({ status: 404, message: "Task not found" });
  }

  return res.status(200).json({ message: "Task deleted" });
}

export async function patchTaskStatus(req, res, next) {
  const parsed = updateStatusSchema.safeParse(req.body);
  if (!parsed.success) {
    return next({ status: 400, message: "Validation failed", details: parsed.error.flatten() });
  }

  const { status, position = 0 } = parsed.data;
  const updated = await pool.query(
    `
      UPDATE tasks
      SET status = $1, position = $2
      WHERE id = $3 AND user_id = $4
      RETURNING id, user_id, project_id, title, description, status, priority, due_date, tags, position, created_at, updated_at
    `,
    [status, position, req.params.id, req.user.id]
  );

  if (updated.rowCount === 0) {
    return next({ status: 404, message: "Task not found" });
  }

  return res.status(200).json(updated.rows[0]);
}
