import { Router } from "express";
import { requireAuth } from "../middleware/authMiddleware.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import {
  createNote,
  deleteNote,
  getNotes,
  patchNotePin,
  updateNote
} from "../controllers/notesController.js";

const router = Router();
router.use(requireAuth);

router.get("/", asyncHandler(getNotes));
router.post("/", asyncHandler(createNote));
router.put("/:id", asyncHandler(updateNote));
router.delete("/:id", asyncHandler(deleteNote));
router.patch("/:id/pin", asyncHandler(patchNotePin));

export default router;
