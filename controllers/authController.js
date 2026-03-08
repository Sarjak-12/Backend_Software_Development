import { z } from "zod";
import pool from "../db/pool.js";
import { comparePassword, hashPassword } from "../utils/passwordUtils.js";
import {
  clearRefreshCookieOptions,
  refreshCookieOptions,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken
} from "../utils/jwt.js";

const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .regex(/[A-Z]/, "Password must include at least one uppercase letter")
  .regex(/\d/, "Password must include at least one number");

const registerSchema = z
  .object({
    full_name: z.string().trim().min(2).max(100),
    email: z.string().trim().email(),
    password: passwordSchema,
    confirm_password: z.string()
  })
  .refine((values) => values.password === values.confirm_password, {
    message: "Passwords do not match",
    path: ["confirm_password"]
  });

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1)
});

function buildAuthPayload(user) {
  return {
    sub: user.id,
    email: user.email
  };
}

function sanitizeUser(user) {
  return {
    id: user.id,
    full_name: user.full_name,
    email: user.email,
    avatar_url: user.avatar_url,
    created_at: user.created_at
  };
}

function setRefreshCookie(res, token) {
  res.cookie("refreshToken", token, refreshCookieOptions());
}

export async function register(req, res, next) {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    return next({ status: 400, message: "Validation failed", details: parsed.error.flatten() });
  }

  const { full_name, email, password } = parsed.data;
  const normalizedEmail = email.toLowerCase();

  const existing = await pool.query("SELECT id FROM users WHERE email = $1", [normalizedEmail]);
  if (existing.rowCount > 0) {
    return next({ status: 409, message: "Email is already in use" });
  }

  const passwordHash = await hashPassword(password);

  const created = await pool.query(
    `
      INSERT INTO users (full_name, email, password_hash)
      VALUES ($1, $2, $3)
      RETURNING id, full_name, email, avatar_url, created_at
    `,
    [full_name, normalizedEmail, passwordHash]
  );

  const user = created.rows[0];
  const accessToken = signAccessToken(buildAuthPayload(user));
  const refreshToken = signRefreshToken(buildAuthPayload(user));
  setRefreshCookie(res, refreshToken);

  return res.status(201).json({
    accessToken,
    user: sanitizeUser(user)
  });
}

export async function login(req, res, next) {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    return next({ status: 400, message: "Validation failed", details: parsed.error.flatten() });
  }

  const { email, password } = parsed.data;
  const normalizedEmail = email.toLowerCase();

  const result = await pool.query(
    `
      SELECT id, full_name, email, password_hash, avatar_url, created_at
      FROM users
      WHERE email = $1
    `,
    [normalizedEmail]
  );

  const user = result.rows[0];
  const isValid = user ? await comparePassword(password, user.password_hash) : false;
  if (!isValid) {
    return next({ status: 401, message: "Invalid credentials" });
  }

  const accessToken = signAccessToken(buildAuthPayload(user));
  const refreshToken = signRefreshToken(buildAuthPayload(user));
  setRefreshCookie(res, refreshToken);

  return res.status(200).json({
    accessToken,
    user: sanitizeUser(user)
  });
}

export async function logout(_req, res) {
  res.clearCookie("refreshToken", clearRefreshCookieOptions());
  return res.status(200).json({ message: "Logged out" });
}

export async function refresh(req, res, next) {
  const token = req.cookies?.refreshToken;
  if (!token) {
    return next({ status: 401, message: "Unauthorized" });
  }

  let payload;
  try {
    payload = verifyRefreshToken(token);
  } catch {
    return next({ status: 401, message: "Unauthorized" });
  }

  const userResult = await pool.query(
    "SELECT id, full_name, email, avatar_url, created_at FROM users WHERE id = $1",
    [payload.sub]
  );

  if (userResult.rowCount === 0) {
    return next({ status: 401, message: "Unauthorized" });
  }

  const user = userResult.rows[0];
  const nextPayload = buildAuthPayload(user);
  const accessToken = signAccessToken(nextPayload);
  const refreshToken = signRefreshToken(nextPayload);
  setRefreshCookie(res, refreshToken);

  return res.status(200).json({
    accessToken,
    user: sanitizeUser(user)
  });
}
