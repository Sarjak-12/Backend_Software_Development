import { Router } from "express";
import { asyncHandler } from "../utils/asyncHandler.js";
import { login, logout, refresh, register } from "../controllers/authController.js";

const router = Router();

router.post("/register", asyncHandler(register));
router.post("/login", asyncHandler(login));
router.post("/logout", asyncHandler(logout));
router.post("/refresh", asyncHandler(refresh));

export default router;
