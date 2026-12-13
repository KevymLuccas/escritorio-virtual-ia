export const SCHEMA = `
CREATE TABLE IF NOT EXISTS offices (
  id TEXT PRIMARY KEY, data TEXT NOT NULL, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS agents (
  id TEXT PRIMARY KEY, office_id TEXT NOT NULL, data TEXT NOT NULL,
  secret TEXT, created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_agents_office ON agents(office_id);
CREATE TABLE IF NOT EXISTS memories (
  id TEXT PRIMARY KEY, agent_id TEXT NOT NULL, kind TEXT NOT NULL,
  content TEXT NOT NULL, ts INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mem_agent ON memories(agent_id, ts);
CREATE TABLE IF NOT EXISTS activities (
  id TEXT PRIMARY KEY, agent_id TEXT NOT NULL, status TEXT NOT NULL,
  label TEXT NOT NULL, ts INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_act_agent ON activities(agent_id, ts);
CREATE TABLE IF NOT EXISTS conversations (
  id TEXT PRIMARY KEY, office_id TEXT NOT NULL, kind TEXT NOT NULL, title TEXT NOT NULL,
  participants TEXT NOT NULL, active INTEGER NOT NULL, started_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_conv_office ON conversations(office_id, started_at);
CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL, from_id TEXT NOT NULL,
  from_name TEXT NOT NULL, text TEXT NOT NULL, ts INTEGER NOT NULL, simulated INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_msg_conv ON messages(conversation_id, ts);
CREATE TABLE IF NOT EXISTS stories (
  id TEXT PRIMARY KEY, office_id TEXT NOT NULL, data TEXT NOT NULL, material TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_story_office ON stories(office_id, created_at);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY, role TEXT NOT NULL, office_id TEXT, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS ingest_tokens (
  office_id TEXT PRIMARY KEY, token TEXT NOT NULL, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS error_logs (
  id TEXT PRIMARY KEY, office_id TEXT NOT NULL, scope TEXT NOT NULL,
  message TEXT NOT NULL, ts INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_err_office ON error_logs(office_id, ts);
`;
