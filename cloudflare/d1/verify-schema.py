"""Check workspace integrity with two synthetic accounts."""
from pathlib import Path
import sqlite3

schema = Path(__file__).with_name("migrations") / "0001_workspace.sql"
with sqlite3.connect(":memory:") as db:
    db.execute("PRAGMA foreign_keys = ON")
    db.executescript(schema.read_text(encoding="utf-8"))
    db.executescript("""
    INSERT INTO profiles (id) VALUES ('alice'), ('bob');
    INSERT INTO courses (id, user_id, name)
    VALUES ('alice-course', 'alice', 'History'), ('bob-course', 'bob', 'Math');
    INSERT INTO projects (id, user_id, name, course_id)
    VALUES ('alice-project', 'alice', 'Research', 'alice-course'),
           ('other-project', 'alice', 'Practice', NULL);
    INSERT INTO milestones (id, user_id, project_id, title)
    VALUES ('milestone', 'alice', 'alice-project', 'First draft');
    INSERT INTO tasks (id, user_id, course_id, project_id, milestone_id, title)
    VALUES ('task', 'alice', 'alice-course', 'alice-project', 'milestone', 'Outline');
    INSERT INTO subtasks (id, user_id, task_id, title)
    VALUES ('subtask', 'alice', 'task', 'Find references');
    INSERT INTO focus_sessions (id, user_id, task_id, course_id, planned_seconds)
    VALUES ('session', 'alice', 'task', 'alice-course', 1500);
    """)

    invalid_writes = [
        "UPDATE projects SET course_id = 'bob-course' WHERE id = 'alice-project'",
        "UPDATE tasks SET project_id = 'other-project' WHERE id = 'task'",
        "UPDATE tasks SET user_id = 'bob' WHERE id = 'task'",
        "INSERT INTO subtasks (id, user_id, task_id, title) VALUES ('invalid', 'bob', 'task', 'Denied')",
        "INSERT INTO milestones (id, user_id, project_id, title) VALUES ('invalid', 'bob', 'alice-project', 'Denied')",
        "INSERT INTO focus_sessions (id, user_id, task_id, planned_seconds) VALUES ('invalid', 'bob', 'task', 1500)",
    ]
    for statement in invalid_writes:
        try:
            db.execute(statement)
        except sqlite3.IntegrityError:
            continue
        raise AssertionError(f"Invalid write was accepted: {statement}")

    db.execute("DELETE FROM courses WHERE id = 'alice-course'")
    assert db.execute("SELECT course_id FROM tasks WHERE id = 'task'").fetchone() == (None,)
    db.execute("DELETE FROM projects WHERE id = 'alice-project'")
    assert db.execute("SELECT project_id, milestone_id FROM tasks WHERE id = 'task'").fetchone() == (None, None)
    db.execute("DELETE FROM tasks WHERE id = 'task'")
    assert db.execute("SELECT task_id FROM focus_sessions WHERE id = 'session'").fetchone() == (None,)
    assert db.execute("SELECT COUNT(*) FROM subtasks").fetchone() == (0,)
    db.execute("DELETE FROM profiles WHERE id = 'bob'")
    assert db.execute("SELECT COUNT(*) FROM courses WHERE user_id = 'bob'").fetchone() == (0,)
    assert db.execute("PRAGMA foreign_key_check").fetchall() == []

print("D1 schema ownership and relationship checks passed")
