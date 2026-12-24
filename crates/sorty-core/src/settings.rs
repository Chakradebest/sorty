use std::collections::BTreeMap;

use rusqlite::{OptionalExtension, params};

use crate::{Engine, Result};

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum ReviewOrder {
    #[default]
    Newest,
    Oldest,
    Largest,
    Smallest,
    Name,
}

/// What is gone through together before anything else.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum ReviewGroup {
    #[default]
    None,
    Folder,
    Kind,
}

impl ReviewOrder {
    const ALL: [(Self, &'static str); 5] = [
        (Self::Newest, "newest"),
        (Self::Oldest, "oldest"),
        (Self::Largest, "largest"),
        (Self::Smallest, "smallest"),
        (Self::Name, "name"),
    ];

    pub(crate) fn sql(self) -> &'static str {
        match self {
            Self::Newest => "modified_at DESC",
            Self::Oldest => "modified_at",
            Self::Largest => "size DESC",
            Self::Smallest => "size",
            Self::Name => "sort_name",
        }
    }
}

impl ReviewGroup {
    const ALL: [(Self, &'static str); 3] = [
        (Self::None, "none"),
        (Self::Folder, "folder"),
        (Self::Kind, "kind"),
    ];

    /// For `ORDER BY`, with a comma after it.
    pub(crate) fn sql(self) -> &'static str {
        match self {
            Self::None => "",
            Self::Folder => "folder_key(folders.path, parent), folder_id, parent, ",
            Self::Kind => "kind_of(ext), ",
        }
    }
}

/// The value with this name, or the usual one.
fn named<T: Copy + Default>(all: &[(T, &str)], name: Option<&str>) -> T {
    let known = all.iter().find(|(_, known)| Some(*known) == name);
    known.map(|(value, _)| *value).unwrap_or_default()
}

fn name_of<T: PartialEq>(all: &[(T, &'static str)], value: &T) -> &'static str {
    let known = all.iter().find(|(known, _)| known == value);
    known.map_or("", |(_, name)| name)
}

/// Settings that change what the engine does. Appearance belongs to the interface.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Settings {
    pub order: ReviewOrder,
    pub group: ReviewGroup,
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
        Ok(Settings {
            order: named(&ReviewOrder::ALL, read("order")?.as_deref()),
            group: named(&ReviewGroup::ALL, read("group")?.as_deref()),
            include_hidden: read("include_hidden")?.as_deref() == Some("true"),
        })
    }

    /// # Errors
    ///
    /// Fails if the database does.
    pub fn set_settings(&self, settings: Settings) -> Result<()> {
        let database = self.database();
        for (key, value) in [
            ("order", name_of(&ReviewOrder::ALL, &settings.order)),
            ("group", name_of(&ReviewGroup::ALL, &settings.group)),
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

    /// Everything the interface keeps, by key.
    ///
    /// # Errors
    ///
    /// Fails if the database does.
    pub fn interface_memory(&self) -> Result<BTreeMap<String, String>> {
        let database = self.database();
        let mut query = database.prepare(
            "SELECT substr(key, length('interface.') + 1), value FROM settings
             WHERE key LIKE 'interface.%'",
        )?;
        let rows = query.query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    /// Keeps something for the interface. It survives [`Engine::forget_everything`]:
    /// how Sorty looks says nothing about the user's files.
    ///
    /// # Errors
    ///
    /// Fails if the database does.
    pub fn remember_for_interface(&self, key: &str, value: &str) -> Result<()> {
        self.store_value(&format!("interface.{key}"), value)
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
             DELETE FROM folders; DELETE FROM destinations;
             DELETE FROM settings WHERE key NOT LIKE 'interface.%';
             COMMIT;",
        )?;
        *history = crate::operations::History::default();
        Ok(())
    }
}
