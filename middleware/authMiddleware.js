import { verifyAccessToken } from "../utils/jwt.js";

export function requireAuth(req, _res, next) {
  const authHeader = req.headers.authorization || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : null;

  if (!token) {
    return next({ status: 401, message: "Unauthorized" });
  }

  try {
    const payload = verifyAccessToken(token);
    req.user = {
      id: payload.sub,
      email: payload.email
    };
    return next();
  } catch {
    return next({ status: 401, message: "Unauthorized" });
  }
}
