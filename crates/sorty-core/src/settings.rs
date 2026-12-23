use rusqlite::{OptionalExtension, params};

use crate::{Engine, Result};

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum ReviewOrder {
    #[default]
    Newest,
    Oldest,
    Largest,
    Name,
}

impl ReviewOrder {
    const ALL: [(Self, &'static str); 4] = [
        (Self::Newest, "newest"),
        (Self::Oldest, "oldest"),
        (Self::Largest, "largest"),
        (Self::Name, "name"),
    ];

    pub(crate) fn sql(self) -> &'static str {
        match self {
            Self::Newest => "modified_at DESC",
            Self::Oldest => "modified_at",
            Self::Largest => "size DESC",
            Self::Name => "sort_name",
        }
    }
}

/// Settings that change what the engine does. Appearance belongs to the interface.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Settings {
    pub order: ReviewOrder,
    pub include_hidden: bool,
}

impl Engine {
    /// # Errors
    ///
    /// Fails if the database does.
    pub fn settings(&self) -> Result<Settings> {
        let database = self.database();
        let read = |key: &str| -> rusqlite::Result<Option<String>> {
            database
                .prepare_cached("SELECT value FROM settings WHERE key = ?1")?
                .query_row([key], |row| row.get(0))
                .optional()
        };
        let order = read("order")?;
        let known = ReviewOrder::ALL
            .iter()
            .find(|(_, name)| Some(*name) == order.as_deref());
        Ok(Settings {
            order: known.map(|(order, _)| *order).unwrap_or_default(),
            include_hidden: read("include_hidden")?.as_deref() == Some("true"),
        })
    }

    /// # Errors
    ///
    /// Fails if the database does.
    pub fn set_settings(&self, settings: Settings) -> Result<()> {
        let order = ReviewOrder::ALL
            .iter()
            .find(|(order, _)| *order == settings.order);
        let database = self.database();
        for (key, value) in [
            ("order", order.map_or("newest", |(_, name)| name)),
            (
                "include_hidden",
                if settings.include_hidden {
                    "true"
                } else {
                    "false"
                },
            ),
        ] {
            database.execute(
                "INSERT INTO settings (key, value) VALUES (?1, ?2)
                 ON CONFLICT (key) DO UPDATE SET value = excluded.value",
                params![key, value],
            )?;
        }
        Ok(())
    }

    /// A choice the app keeps here that the engine doesn't use itself.
    ///
    /// # Errors
    ///
    /// Fails if the database does.
    pub fn stored(&self, key: &str) -> Result<Option<String>> {
        let database = self.database();
        let mut query = database.prepare_cached("SELECT value FROM settings WHERE key = ?1")?;
        Ok(query.query_row([key], |row| row.get(0)).optional()?)
    }

    /// # Errors
    ///
    /// Fails if the database does.
    pub fn store_value(&self, key: &str, value: &str) -> Result<()> {
        self.database().execute(
            "INSERT INTO settings (key, value) VALUES (?1, ?2)
             ON CONFLICT (key) DO UPDATE SET value = excluded.value",
            params![key, value],
        )?;
        Ok(())
    }

    /// Includes or leaves out a folder's subfolders from the next scan on.
    ///
    /// # Errors
    ///
    /// Fails if the database does.
    pub fn set_include_subfolders(&self, folder_id: i64, include: bool) -> Result<()> {
        self.database().execute(
            "UPDATE folders SET include_subfolders = ?2 WHERE id = ?1",
            params![folder_id, include],
        )?;
        Ok(())
    }

    /// Forgets everything Sorty knows: folders, decisions, rules and activity. The
    /// user's files aren't touched, but nothing before this can be undone.
    ///
    /// # Errors
    ///
    /// Fails if the database does.
    pub fn forget_everything(&self) -> Result<()> {
        let mut history = self.history();
        self.database().execute_batch(
            "BEGIN;
             DELETE FROM operations; DELETE FROM rules; DELETE FROM hashes;
             DELETE FROM folders; DELETE FROM destinations; DELETE FROM settings;
             COMMIT;",
        )?;
        *history = crate::operations::History::default();
        Ok(())
    }
}
