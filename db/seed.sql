-- Example data (run after creating a user through /api/auth/register)
-- Update <USER_ID> before running this file.

INSERT INTO projects (user_id, title, color, icon)
VALUES
  ('<USER_ID>', 'Personal', '#6366f1', 'home'),
  ('<USER_ID>', 'Work', '#f59e0b', 'briefcase')
ON CONFLICT DO NOTHING;

INSERT INTO notes (user_id, title, content, pinned)
VALUES
  ('<USER_ID>', 'Welcome', 'Start by creating your first task.', TRUE)
ON CONFLICT DO NOTHING;
