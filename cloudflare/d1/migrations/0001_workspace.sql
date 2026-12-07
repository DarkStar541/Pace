-- Identity stays with the auth provider. Profile IDs match its stable user UUIDs.
-- D1 has no Postgres RLS. The application Worker must scope every operation
-- to the ID it verifies from the user's session.
CREATE TABLE profiles (
  id TEXT PRIMARY KEY NOT NULL,
  display_name TEXT,
  school TEXT,
  timezone TEXT NOT NULL DEFAULT 'UTC',
  theme TEXT NOT NULL DEFAULT 'system',
  default_task_view TEXT NOT NULL DEFAULT 'list',
  default_priority TEXT NOT NULL DEFAULT 'medium',
  default_duration_minutes INTEGER NOT NULL DEFAULT 60,
  week_starts_on INTEGER NOT NULL DEFAULT 1,
  dashboard_widgets TEXT NOT NULL DEFAULT '["today","overdue","upcoming","exams","calendar","workload","courses","quickadd","ai"]' CHECK (json_valid(dashboard_widgets)),
  focus_minutes INTEGER NOT NULL DEFAULT 25,
  short_break_minutes INTEGER NOT NULL DEFAULT 5,
  long_break_minutes INTEGER NOT NULL DEFAULT 15,
  long_break_every INTEGER NOT NULL DEFAULT 4,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f','now') || '000Z'),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f','now') || '000Z')
) STRICT;

CREATE TABLE courses (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  code TEXT,
  teacher TEXT,
  color TEXT NOT NULL DEFAULT 'purple',
  icon TEXT NOT NULL DEFAULT 'book',
  semester TEXT,
  aliases TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(aliases) AND json_type(aliases) = 'array'),
  schedule TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(schedule)),
  notes TEXT,
  archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1)),
  last_accessed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f','now') || '000Z'),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f','now') || '000Z')
) STRICT;

CREATE TABLE projects (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  course_id TEXT REFERENCES courses(id) ON DELETE SET NULL,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 160),
  description TEXT,
  due_at TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f','now') || '000Z'),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f','now') || '000Z'),
  UNIQUE (id, user_id)
) STRICT;

CREATE TABLE milestones (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL,
  title TEXT NOT NULL,
  due_at TEXT,
  done INTEGER NOT NULL DEFAULT 0 CHECK (done IN (0, 1)),
  position INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f','now') || '000Z'),
  FOREIGN KEY (project_id, user_id) REFERENCES projects(id, user_id) ON DELETE CASCADE
) STRICT;

CREATE TABLE tasks (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  course_id TEXT REFERENCES courses(id) ON DELETE SET NULL,
  project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
  milestone_id TEXT REFERENCES milestones(id) ON DELETE SET NULL,
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 300),
  description TEXT,
  task_type TEXT NOT NULL DEFAULT 'assignment',
  status TEXT NOT NULL DEFAULT 'todo',
  priority TEXT NOT NULL DEFAULT 'medium',
  due_at TEXT,
  planned_date TEXT,
  estimated_minutes INTEGER,
  tags TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(tags) AND json_type(tags) = 'array'),
  recurrence TEXT NOT NULL DEFAULT 'none',
  recurrence_interval INTEGER NOT NULL DEFAULT 1 CHECK (recurrence_interval BETWEEN 1 AND 365),
  recurrence_days TEXT CHECK (recurrence_days IS NULL OR (json_valid(recurrence_days) AND json_type(recurrence_days) = 'array')),
  recurrence_end TEXT,
  recurrence_parent_id TEXT,
  completed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f','now') || '000Z'),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f','now') || '000Z'),
  UNIQUE (id, user_id)
) STRICT;

CREATE TABLE subtasks (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  task_id TEXT NOT NULL,
  title TEXT NOT NULL,
  done INTEGER NOT NULL DEFAULT 0 CHECK (done IN (0, 1)),
  position INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f','now') || '000Z'),
  FOREIGN KEY (task_id, user_id) REFERENCES tasks(id, user_id) ON DELETE CASCADE
) STRICT;

CREATE TABLE focus_sessions (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  task_id TEXT REFERENCES tasks(id) ON DELETE SET NULL,
  course_id TEXT REFERENCES courses(id) ON DELETE SET NULL,
  kind TEXT NOT NULL DEFAULT 'focus' CHECK (kind IN ('focus', 'short_break', 'long_break')),
  started_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f','now') || '000Z'),
  ended_at TEXT,
  planned_seconds INTEGER NOT NULL,
  duration_seconds INTEGER NOT NULL DEFAULT 0,
  completed INTEGER NOT NULL DEFAULT 0 CHECK (completed IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f','now') || '000Z')
) STRICT;

CREATE INDEX courses_owner_name ON courses(user_id, name);
CREATE INDEX projects_owner_created ON projects(user_id, created_at DESC);
CREATE INDEX projects_course ON projects(course_id);
CREATE INDEX milestones_owner_position ON milestones(user_id, position);
CREATE INDEX milestones_project ON milestones(project_id, user_id);
CREATE INDEX tasks_owner_due ON tasks(user_id, due_at);
CREATE INDEX tasks_owner_planned ON tasks(user_id, planned_date);
CREATE INDEX tasks_owner_recurrence_date ON tasks(user_id, recurrence_parent_id, planned_date) WHERE recurrence_parent_id IS NOT NULL;
CREATE INDEX tasks_course ON tasks(course_id);
CREATE INDEX tasks_project ON tasks(project_id);
CREATE INDEX tasks_milestone ON tasks(milestone_id);
CREATE INDEX subtasks_owner_position ON subtasks(user_id, position);
CREATE INDEX subtasks_task ON subtasks(task_id, user_id);
CREATE INDEX focus_sessions_owner_started ON focus_sessions(user_id, started_at DESC);
CREATE INDEX focus_sessions_task ON focus_sessions(task_id);
CREATE INDEX focus_sessions_course ON focus_sessions(course_id);

-- Optional references must clear just the reference on delete. These checks
-- prevent cross-account links while preserving ON DELETE SET NULL.

CREATE TRIGGER projects_workspace_insert
BEFORE INSERT ON projects
BEGIN
  SELECT RAISE(ABORT, 'course_id must belong to the same user')
  WHERE NEW.course_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM courses WHERE id = NEW.course_id AND user_id = NEW.user_id
  );
END;

CREATE TRIGGER projects_workspace_update
BEFORE UPDATE OF user_id, course_id ON projects
BEGIN
  SELECT RAISE(ABORT, 'course_id must belong to the same user')
  WHERE NEW.course_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM courses WHERE id = NEW.course_id AND user_id = NEW.user_id
  );
END;

CREATE TRIGGER tasks_workspace_insert
BEFORE INSERT ON tasks
BEGIN
  SELECT RAISE(ABORT, 'course_id must belong to the same user')
  WHERE NEW.course_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM courses WHERE id = NEW.course_id AND user_id = NEW.user_id
  );
  SELECT RAISE(ABORT, 'project_id must belong to the same user')
  WHERE NEW.project_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM projects WHERE id = NEW.project_id AND user_id = NEW.user_id
  );
  SELECT RAISE(ABORT, 'milestone_id must belong to the same user')
  WHERE NEW.milestone_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM milestones WHERE id = NEW.milestone_id AND user_id = NEW.user_id
  );
  SELECT RAISE(ABORT, 'Task milestone must belong to its selected project')
  WHERE NEW.project_id IS NOT NULL AND NEW.milestone_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM milestones WHERE id = NEW.milestone_id AND project_id = NEW.project_id
  );
END;

CREATE TRIGGER tasks_workspace_update
BEFORE UPDATE OF user_id, course_id, project_id, milestone_id ON tasks
BEGIN
  SELECT RAISE(ABORT, 'course_id must belong to the same user')
  WHERE NEW.course_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM courses WHERE id = NEW.course_id AND user_id = NEW.user_id
  );
  SELECT RAISE(ABORT, 'project_id must belong to the same user')
  WHERE NEW.project_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM projects WHERE id = NEW.project_id AND user_id = NEW.user_id
  );
  SELECT RAISE(ABORT, 'milestone_id must belong to the same user')
  WHERE NEW.milestone_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM milestones WHERE id = NEW.milestone_id AND user_id = NEW.user_id
  );
  SELECT RAISE(ABORT, 'Task milestone must belong to its selected project')
  WHERE NEW.project_id IS NOT NULL AND NEW.milestone_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM milestones WHERE id = NEW.milestone_id AND project_id = NEW.project_id
  );
END;

CREATE TRIGGER focus_sessions_workspace_insert
BEFORE INSERT ON focus_sessions
BEGIN
  SELECT RAISE(ABORT, 'task_id must belong to the same user')
  WHERE NEW.task_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM tasks WHERE id = NEW.task_id AND user_id = NEW.user_id
  );
  SELECT RAISE(ABORT, 'course_id must belong to the same user')
  WHERE NEW.course_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM courses WHERE id = NEW.course_id AND user_id = NEW.user_id
  );
END;

CREATE TRIGGER focus_sessions_workspace_update
BEFORE UPDATE OF user_id, task_id, course_id ON focus_sessions
BEGIN
  SELECT RAISE(ABORT, 'task_id must belong to the same user')
  WHERE NEW.task_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM tasks WHERE id = NEW.task_id AND user_id = NEW.user_id
  );
  SELECT RAISE(ABORT, 'course_id must belong to the same user')
  WHERE NEW.course_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM courses WHERE id = NEW.course_id AND user_id = NEW.user_id
  );
END;

-- Reassignments would undermine ownership of existing relationships.

CREATE TRIGGER courses_owner_immutable
BEFORE UPDATE OF user_id ON courses
WHEN NEW.user_id <> OLD.user_id
BEGIN
  SELECT RAISE(ABORT, 'Record ownership cannot change');
END;

CREATE TRIGGER projects_owner_immutable
BEFORE UPDATE OF user_id ON projects
WHEN NEW.user_id <> OLD.user_id
BEGIN
  SELECT RAISE(ABORT, 'Record ownership cannot change');
END;

CREATE TRIGGER milestones_owner_immutable
BEFORE UPDATE OF user_id ON milestones
WHEN NEW.user_id <> OLD.user_id
BEGIN
  SELECT RAISE(ABORT, 'Record ownership cannot change');
END;

CREATE TRIGGER tasks_owner_immutable
BEFORE UPDATE OF user_id ON tasks
WHEN NEW.user_id <> OLD.user_id
BEGIN
  SELECT RAISE(ABORT, 'Record ownership cannot change');
END;

CREATE TRIGGER subtasks_owner_immutable
BEFORE UPDATE OF user_id ON subtasks
WHEN NEW.user_id <> OLD.user_id
BEGIN
  SELECT RAISE(ABORT, 'Record ownership cannot change');
END;

CREATE TRIGGER focus_sessions_owner_immutable
BEFORE UPDATE OF user_id ON focus_sessions
WHEN NEW.user_id <> OLD.user_id
BEGIN
  SELECT RAISE(ABORT, 'Record ownership cannot change');
END;
