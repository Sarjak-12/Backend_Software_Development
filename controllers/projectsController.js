import { z } from "zod";
import pool from "../db/pool.js";

const createProjectSchema = z.object({
  title: z.string().trim().min(1).max(150),
  color: z.string().trim().max(20).optional(),
  icon: z.string().trim().max(50).optional()
});

const updateProjectSchema = z.object({
  title: z.string().trim().min(1).max(150).optional(),
  color: z.string().trim().max(20).nullable().optional(),
  icon: z.string().trim().max(50).nullable().optional()
});

export async function getProjects(req, res) {
  const result = await pool.query(
    `
      SELECT
        p.id,
        p.user_id,
        p.title,
        p.color,
        p.icon,
        p.created_at,
        COUNT(t.id)::int AS task_count
      FROM projects p
      LEFT JOIN tasks t ON t.project_id = p.id
      WHERE p.user_id = $1
      GROUP BY p.id
      ORDER BY p.created_at DESC
    `,
    [req.user.id]
  );
  return res.status(200).json(result.rows);
}

export async function createProject(req, res, next) {
  const parsed = createProjectSchema.safeParse(req.body);
  if (!parsed.success) {
    return next({ status: 400, message: "Validation failed", details: parsed.error.flatten() });
  }

  const { title, color, icon } = parsed.data;
  const created = await pool.query(
    `
      INSERT INTO projects (user_id, title, color, icon)
      VALUES ($1, $2, $3, $4)
      RETURNING id, user_id, title, color, icon, created_at
    `,
    [req.user.id, title, color || null, icon || null]
  );
  return res.status(201).json(created.rows[0]);
}

export async function updateProject(req, res, next) {
  const parsed = updateProjectSchema.safeParse(req.body);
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
      UPDATE projects
      SET ${fields.join(", ")}
      WHERE id = $${idx} AND user_id = $${idx + 1}
      RETURNING id, user_id, title, color, icon, created_at
    `,
    values
  );

  if (updated.rowCount === 0) {
    return next({ status: 404, message: "Project not found" });
  }

  return res.status(200).json(updated.rows[0]);
}

export async function deleteProject(req, res, next) {
  const deleted = await pool.query("DELETE FROM projects WHERE id = $1 AND user_id = $2 RETURNING id", [
    req.params.id,
    req.user.id
  ]);

  if (deleted.rowCount === 0) {
    return next({ status: 404, message: "Project not found" });
  }

  return res.status(200).json({ message: "Project deleted" });
}
