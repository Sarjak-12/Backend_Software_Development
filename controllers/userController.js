import { z } from "zod";
import pool from "../db/pool.js";
import { comparePassword, hashPassword } from "../utils/passwordUtils.js";

const updateProfileSchema = z.object({
  full_name: z.string().trim().min(2).max(100).optional(),
  email: z.string().trim().email().optional(),
  avatar_url: z.string().trim().url().nullable().optional(),
  current_password: z.string().min(1).optional(),
  new_password: z
    .string()
    .min(8)
    .regex(/[A-Z]/)
    .regex(/\d/)
    .optional()
});

export async function getProfile(req, res, next) {
  const result = await pool.query(
    "SELECT id, full_name, email, avatar_url, created_at FROM users WHERE id = $1",
    [req.user.id]
  );

  if (result.rowCount === 0) {
    return next({ status: 404, message: "User not found" });
  }
  return res.status(200).json(result.rows[0]);
}

export async function updateProfile(req, res, next) {
  const parsed = updateProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    return next({ status: 400, message: "Validation failed", details: parsed.error.flatten() });
  }
  if (Object.keys(parsed.data).length === 0) {
    return next({ status: 400, message: "No fields to update" });
  }

  const currentUserQuery = await pool.query("SELECT * FROM users WHERE id = $1", [req.user.id]);
  const currentUser = currentUserQuery.rows[0];
  if (!currentUser) {
    return next({ status: 404, message: "User not found" });
  }

  const data = { ...parsed.data };

  if (data.email) {
    data.email = data.email.toLowerCase();
    const emailTaken = await pool.query("SELECT id FROM users WHERE email = $1 AND id <> $2", [
      data.email,
      req.user.id
    ]);
    if (emailTaken.rowCount > 0) {
      return next({ status: 409, message: "Email is already in use" });
    }
  }

  if (data.new_password || data.current_password) {
    if (!data.new_password || !data.current_password) {
      return next({
        status: 400,
        message: "Both current_password and new_password are required to change password"
      });
    }

    const matches = await comparePassword(data.current_password, currentUser.password_hash);
    if (!matches) {
      return next({ status: 401, message: "Invalid current password" });
    }
    data.password_hash = await hashPassword(data.new_password);
  }

  delete data.current_password;
  delete data.new_password;

  if (Object.keys(data).length === 0) {
    return res.status(200).json({
      id: currentUser.id,
      full_name: currentUser.full_name,
      email: currentUser.email,
      avatar_url: currentUser.avatar_url,
      created_at: currentUser.created_at
    });
  }

  const fields = [];
  const values = [];
  let idx = 1;
  for (const [key, value] of Object.entries(data)) {
    fields.push(`${key} = $${idx}`);
    values.push(value);
    idx += 1;
  }

  values.push(req.user.id);
  const updated = await pool.query(
    `
      UPDATE users
      SET ${fields.join(", ")}
      WHERE id = $${idx}
      RETURNING id, full_name, email, avatar_url, created_at
    `,
    values
  );

  return res.status(200).json(updated.rows[0]);
}
