import { Router } from "express";
import { requireAuth } from "../middleware/authMiddleware.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import {
  createEvent,
  deleteEvent,
  getEvents,
  updateEvent
} from "../controllers/eventsController.js";

const router = Router();
router.use(requireAuth);

router.get("/", asyncHandler(getEvents));
router.post("/", asyncHandler(createEvent));
router.put("/:id", asyncHandler(updateEvent));
router.delete("/:id", asyncHandler(deleteEvent));

export default router;
