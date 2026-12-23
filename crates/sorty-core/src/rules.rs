//! Rules the user writes to move files. They only propose: nothing moves until
//! the user has seen the plan and applies it.

use std::path::PathBuf;
use std::sync::PoisonError;

use rusqlite::{Row, params};

use crate::database::{now, read_path};
use crate::operations::read_file;
use crate::protected::contains;
use crate::{BatchSummary, Engine, Error, IndexedFile, ItemResult, Result};

/// A rule as the user enters it. Conditions left empty or at zero match anything;
/// all others must hold.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct RuleDraft {
    pub name: String,
    pub enabled: bool,
    pub folder_id: Option<i64>,
    /// In lower case and without the dot.
    pub extensions: Vec<String>,
    pub name_contains: String,
    pub min_size: u64,
    pub min_age_days: u32,
    pub destination_id: i64,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Rule {
    pub id: i64,
    pub draft: RuleDraft,
    pub destination: PathBuf,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct PlannedMove {
    pub file: IndexedFile,
    pub rule_id: i64,
    pub destination: PathBuf,
}

/// What the rules would do now.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Plan {
    pub id: i64,
    pub moves: Vec<PlannedMove>,
}

impl Plan {
    pub fn summary(&self) -> BatchSummary {
        BatchSummary {
            count: self.moves.len() as u64,
            bytes: self.moves.iter().map(|planned| planned.file.size).sum(),
        }
    }
}

const DAY: u64 = 24 * 60 * 60 * 10_000_000;
const UNIX_EPOCH: u64 = 116_444_736_000_000_000;

impl RuleDraft {
    fn matches(&self, file: &IndexedFile, extension: &str, now: u64) -> bool {
        let name = file
            .path
            .file_name()
            .unwrap_or_default()
            .to_string_lossy()
            .to_lowercase();
        self.folder_id.is_none_or(|folder| folder == file.folder_id)
            && (self.extensions.is_empty()
                || self.extensions.iter().any(|wanted| wanted == extension))
            && name.contains(&self.name_contains.trim().to_lowercase())
            && file.size >= self.min_size
            && now.saturating_sub(file.modified) >= u64::from(self.min_age_days) * DAY
    }

    /// A rule that matches every file is almost certainly a mistake.
    fn has_condition(&self) -> bool {
        !self.extensions.is_empty()
            || !self.name_contains.trim().is_empty()
            || self.min_size > 0
            || self.min_age_days > 0
    }
}

impl Engine {
    /// In the order they apply.
    ///
    /// # Errors
    ///
    /// Fails if the database does.
    pub fn rules(&self) -> Result<Vec<Rule>> {
        let database = self.database();
        let mut query = database.prepare_cached(
            "SELECT rules.*, destinations.path AS destination FROM rules
             JOIN destinations ON destinations.id = destination_id ORDER BY position, rules.id",
        )?;
        let rows = query.query_map([], read_rule)?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    /// Adds a rule, or changes an existing one.
    ///
    /// # Errors
    ///
    /// Refuses a rule without any condition.
    pub fn save_rule(&self, id: Option<i64>, rule: &RuleDraft) -> Result<i64> {
        if !rule.has_condition() {
            return Err(Error::Unknown("condition"));
        }
        let extensions = rule.extensions.join(",");
        let values = params![
            id,
            rule.name.trim(),
            rule.enabled,
            rule.folder_id,
            extensions,
            rule.name_contains.trim(),
            rule.min_size,
            rule.min_age_days,
            rule.destination_id,
        ];
        Ok(self.database().query_row(
            "INSERT INTO rules (id, position, name, enabled, folder_id, extensions, name_contains,
                                min_size, min_age_days, destination_id)
             VALUES (?1, (SELECT coalesce(max(position), 0) + 1 FROM rules), ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
             ON CONFLICT (id) DO UPDATE SET name = excluded.name, enabled = excluded.enabled,
                folder_id = excluded.folder_id, extensions = excluded.extensions,
                name_contains = excluded.name_contains, min_size = excluded.min_size,
                min_age_days = excluded.min_age_days, destination_id = excluded.destination_id
             RETURNING id",
            values,
            |row| row.get(0),
        )?)
    }

    /// # Errors
    ///
    /// Fails if the database does.
    pub fn delete_rule(&self, id: i64) -> Result<()> {
        self.database()
            .execute("DELETE FROM rules WHERE id = ?1", [id])?;
        Ok(())
    }

    /// Works out what the enabled rules would do with undecided files. The first
    /// rule that matches a file wins.
    ///
    /// # Errors
    ///
    /// Fails if the database does.
    pub fn plan_rules(&self) -> Result<Plan> {
        let rules: Vec<Rule> = self
            .rules()?
            .into_iter()
            .filter(|rule| rule.draft.enabled)
            .collect();
        let time = now() as u64 * 10_000 + UNIX_EPOCH;
        let moves = {
            let database = self.database();
            let mut query = database.prepare_cached(
                "SELECT files.*, folders.path AS folder FROM files
                 JOIN folders ON folders.id = folder_id
                 WHERE available AND state = 'pending' ORDER BY folder_id, sort_name",
            )?;
            let files = query.query_map([], |row| {
                Ok((read_file(row)?, row.get::<_, String>("ext")?))
            })?;
            let mut moves = Vec::new();
            for file in files {
                let (file, extension) = file?;
                let Some(rule) = rules
                    .iter()
                    .find(|rule| rule.draft.matches(&file, &extension, time))
                else {
                    continue;
                };
                let is_there = file.path.parent().is_some_and(|parent| {
                    contains(&rule.destination, parent) && contains(parent, &rule.destination)
                });
                if !is_there {
                    moves.push(PlannedMove {
                        file,
                        rule_id: rule.id,
                        destination: rule.destination.clone(),
                    });
                }
            }
            moves
        };
        let mut current = self.plan.lock().unwrap_or_else(PoisonError::into_inner);
        let plan = Plan {
            id: current.as_ref().map_or(1, |plan| plan.id + 1),
            moves,
        };
        *current = Some(plan.clone());
        Ok(plan)
    }

    /// Carries out the plan that was shown, as one action to undo.
    ///
    /// # Errors
    ///
    /// [`Error::PlanExpired`] if a newer plan was made or this one was used already.
    pub fn apply_plan(&self, id: i64) -> Result<Vec<ItemResult>> {
        let plan = {
            let mut current = self.plan.lock().unwrap_or_else(PoisonError::into_inner);
            current
                .take_if(|plan| plan.id == id)
                .ok_or(Error::PlanExpired)?
        };
        let ids: Vec<i64> = plan.moves.iter().map(|planned| planned.file.id).collect();
        // Showing the plan was the confirmation, but only for files as they were.
        let results = self.many(&ids, Some(plan.summary()), |id| {
            let planned = plan.moves.iter().find(|planned| planned.file.id == id);
            let planned = planned.ok_or(Error::Unknown("file"))?;
            self.move_one(id, &planned.destination, None)
        });
        match results {
            Err(Error::NotConfirmed { .. } | Error::Unknown(_)) => Err(Error::PlanExpired),
            results => results,
        }
    }
}

fn read_rule(row: &Row<'_>) -> rusqlite::Result<Rule> {
    let extensions: String = row.get("extensions")?;
    Ok(Rule {
        id: row.get("id")?,
        draft: RuleDraft {
            name: row.get("name")?,
            enabled: row.get("enabled")?,
            folder_id: row.get("folder_id")?,
            extensions: extensions
                .split(',')
                .filter(|part| !part.is_empty())
                .map(str::to_owned)
                .collect(),
            name_contains: row.get("name_contains")?,
            min_size: row.get("min_size")?,
            min_age_days: row.get("min_age_days")?,
            destination_id: row.get("destination_id")?,
        },
        destination: read_path(row, "destination")?,
    })
}
