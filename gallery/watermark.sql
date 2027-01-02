-- Additive migration. Original object names never change.
CREATE TABLE IF NOT EXISTS wm_settings (album TEXT PRIMARY KEY, style TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS wm_active (photo TEXT PRIMARY KEY REFERENCES photos(id) ON DELETE CASCADE, prefix TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS wm_jobs (album TEXT PRIMARY KEY REFERENCES albums(id), job TEXT UNIQUE NOT NULL, style TEXT NOT NULL, phase TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS wm_files (
 job TEXT REFERENCES wm_jobs(job), photo TEXT REFERENCES photos(id), prefix TEXT UNIQUE NOT NULL,
 previous TEXT NOT NULL, sizes TEXT NOT NULL, bytes INTEGER NOT NULL, oldbytes INTEGER NOT NULL,
 ready INTEGER DEFAULT 0, PRIMARY KEY(job,photo));
