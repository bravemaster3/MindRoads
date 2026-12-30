//! Small documents in one SQLite file. The core does not know what is in them.
use rusqlite::{Connection, params};
use std::{path::Path, sync::Mutex};
use tauri::State;

const LARGEST: usize = 32_000_000;

pub struct Store(Mutex<Connection>);

impl Store {
    pub fn open(folder: &Path) -> Result<Self, Box<dyn std::error::Error>> {
        std::fs::create_dir_all(folder)?;
        Self::prepare(Connection::open(folder.join("mindroads.db"))?)
    }

    fn prepare(db: Connection) -> Result<Self, Box<dyn std::error::Error>> {
        db.pragma_update(None, "journal_mode", "WAL")?;
        db.execute_batch(
            "CREATE TABLE IF NOT EXISTS documents (
                kind TEXT NOT NULL,
                id TEXT NOT NULL,
                value TEXT NOT NULL,
                changed INTEGER NOT NULL DEFAULT (unixepoch()),
                PRIMARY KEY (kind, id)
            ) STRICT;",
        )?;
        Ok(Self(Mutex::new(db)))
    }

    fn with<T>(&self, act: impl FnOnce(&Connection) -> rusqlite::Result<T>) -> Result<T, String> {
        let db = self.0.lock().unwrap_or_else(|e| e.into_inner());
        act(&db).map_err(|e| e.to_string())
    }

    fn list(&self, kind: &str) -> Result<Vec<String>, String> {
        self.with(|db| {
            db.prepare("SELECT value FROM documents WHERE kind = ?1 ORDER BY id")?
                .query_map([kind], |row| row.get(0))?
                .collect()
        })
    }

    fn put(&self, kind: &str, id: &str, value: &str) -> Result<(), String> {
        let short = |s: &str| !s.is_empty() && s.len() <= 64;
        if !short(kind) || !short(id) || value.len() > LARGEST {
            return Err("the document has no valid name or is too large".into());
        }
        self.with(|db| {
            db.execute(
                "INSERT INTO documents (kind, id, value) VALUES (?1, ?2, ?3)
                 ON CONFLICT (kind, id) DO UPDATE SET value = ?3, changed = unixepoch()",
                params![kind, id, value],
            )
            .map(|_| ())
        })
    }

    fn remove(&self, kind: &str, id: &str) -> Result<(), String> {
        self.with(|db| {
            db.execute(
                "DELETE FROM documents WHERE kind = ?1 AND id = ?2",
                [kind, id],
            )
            .map(|_| ())
        })
    }
}

#[tauri::command(async)]
pub fn store_list(store: State<'_, Store>, kind: String) -> Result<Vec<String>, String> {
    store.list(&kind)
}

#[tauri::command(async)]
pub fn store_put(
    store: State<'_, Store>,
    kind: String,
    id: String,
    value: String,
) -> Result<(), String> {
    store.put(&kind, &id, &value)
}

#[tauri::command(async)]
pub fn store_remove(store: State<'_, Store>, kind: String, id: String) -> Result<(), String> {
    store.remove(&kind, &id)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_the_last_version_of_each_document() {
        let store = Store::prepare(Connection::open_in_memory().unwrap()).unwrap();
        store.put("project", "a", "one").unwrap();
        store.put("project", "a", "two").unwrap();
        store
            .put("other", "a", "x'); DROP TABLE documents;--")
            .unwrap();
        assert_eq!(store.list("project").unwrap(), ["two"]);
        store.remove("project", "a").unwrap();
        assert!(store.list("project").unwrap().is_empty());
        assert_eq!(store.list("other").unwrap().len(), 1);
        assert!(store.put("", "a", "x").is_err());
    }
}
