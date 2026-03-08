import { Router } from "express";
import { requireAuth } from "../middleware/authMiddleware.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import {
  createProject,
  deleteProject,
  getProjects,
  updateProject
} from "../controllers/projectsController.js";

const router = Router();
router.use(requireAuth);

router.get("/", asyncHandler(getProjects));
router.post("/", asyncHandler(createProject));
router.put("/:id", asyncHandler(updateProject));
router.delete("/:id", asyncHandler(deleteProject));

export default router;
