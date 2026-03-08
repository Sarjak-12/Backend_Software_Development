import { Router } from "express";
import { requireAuth } from "../middleware/authMiddleware.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import {
  createTask,
  deleteTask,
  getTasks,
  patchTaskStatus,
  updateTask
} from "../controllers/tasksController.js";

const router = Router();
router.use(requireAuth);

router.get("/", asyncHandler(getTasks));
router.post("/", asyncHandler(createTask));
router.put("/:id", asyncHandler(updateTask));
router.delete("/:id", asyncHandler(deleteTask));
router.patch("/:id/status", asyncHandler(patchTaskStatus));

export default router;
