import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

export interface TerminalSession {
  id: number;
  name: string;
  command: string;
  args: string;
  cwd: string;
  startedAt: string;
  endedAt?: string;
}

export interface Annotation {
  id: number;
  sessionId: number;
  file?: string;
  line?: number;
  comment: string;
  createdAt: string;
}

export function formatAnnotationMessages(annotations: Array<Pick<Annotation, "file" | "line" | "comment">>): string {
  const lines = annotations.map(({ file, line, comment }) => {
    const location = file ? `${file}${line ? `:${line}` : ""}` : "interactive session";
    return `* ${location}: ${comment}`;
  });
  return `Annotation Comments:\n${lines.join("\n")}`;
}

function database(): DatabaseSync {
  const dir = join(process.env.HOME || "/tmp", ".pi", "agent", "extensions", "tui-commands");
  mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(join(dir, "annotations.sqlite"));
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS sessions (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL DEFAULT '',
      command TEXT NOT NULL,
      args TEXT NOT NULL DEFAULT '',
      cwd TEXT NOT NULL,
      started_at TEXT NOT NULL DEFAULT (datetime('now')),
      ended_at TEXT
    );
    CREATE TABLE IF NOT EXISTS annotations (
      id INTEGER PRIMARY KEY,
      session_id INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
      file TEXT,
      line INTEGER,
      comment TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS annotations_session_idx ON annotations(session_id);
  `);
  const columns = new Set((db.prepare("PRAGMA table_info(sessions)").all() as Array<{ name: string }>).map((column) => column.name));
  if (!columns.has("name")) db.exec("ALTER TABLE sessions ADD COLUMN name TEXT NOT NULL DEFAULT ''");
  if (!columns.has("args")) db.exec("ALTER TABLE sessions ADD COLUMN args TEXT NOT NULL DEFAULT ''");
  return db;
}

export function startSession(name: string, command: string, args: string, cwd: string): number {
  const db = database();
  try {
    const result = db.prepare("INSERT INTO sessions(name, command, args, cwd) VALUES (?, ?, ?, ?)").run(name, command, args, cwd);
    return Number(result.lastInsertRowid);
  } finally {
    db.close();
  }
}

export function resumeSession(id: number): void {
  const db = database();
  try {
    db.prepare("UPDATE sessions SET started_at = datetime('now'), ended_at = NULL WHERE id = ?").run(id);
  } finally {
    db.close();
  }
}

export function endSession(id: number): void {
  const db = database();
  try {
    db.prepare("UPDATE sessions SET ended_at = datetime('now') WHERE id = ?").run(id);
  } finally {
    db.close();
  }
}

export function addAnnotation(sessionId: number, comment: string, file?: string, line?: number): void {
  const db = database();
  try {
    db.prepare("INSERT INTO annotations(session_id, file, line, comment) VALUES (?, ?, ?, ?)").run(
      sessionId, file || null, line ?? null, comment,
    );
  } finally {
    db.close();
  }
}

export function listSessions(): TerminalSession[] {
  const db = database();
  try {
    return db.prepare(`
      SELECT s.id, s.name, s.command, s.args, s.cwd, s.started_at AS startedAt, s.ended_at AS endedAt,
        (SELECT COUNT(*) FROM annotations a WHERE a.session_id = s.id) AS annotationCount
      FROM sessions s ORDER BY s.id DESC
    `).all() as unknown as TerminalSession[];
  } finally {
    db.close();
  }
}

export function listAnnotations(sessionId?: number): Annotation[] {
  const db = database();
  try {
    const query = sessionId === undefined
      ? "SELECT id, session_id AS sessionId, file, line, comment, created_at AS createdAt FROM annotations ORDER BY id DESC"
      : "SELECT id, session_id AS sessionId, file, line, comment, created_at AS createdAt FROM annotations WHERE session_id = ? ORDER BY id DESC";
    return (sessionId === undefined ? db.prepare(query).all() : db.prepare(query).all(sessionId)) as unknown as Annotation[];
  } finally {
    db.close();
  }
}

export function deleteAnnotation(id: number): void {
  const db = database();
  try {
    db.prepare("DELETE FROM annotations WHERE id = ?").run(id);
  } finally {
    db.close();
  }
}
