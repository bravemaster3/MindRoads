//! New versions of the app. Looked for and downloaded here, and put in place only when the page
//! asks for it. The plugin refuses a file that our own key did not sign (SPEC 13).
use crate::{assistant::Assistant, model::ModelState};
use serde::Serialize;
use std::sync::Mutex;
use tauri::{AppHandle, Manager, State, ipc::Channel};
use tauri_plugin_updater::{Error, Update, UpdaterExt};
use ts_rs::TS;

#[derive(Default)]
pub struct Updates {
    found: Mutex<Option<Update>>,
    /// Downloaded, and its signature was right.
    ready: Mutex<Option<(Update, Vec<u8>)>>,
}

#[derive(Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../src/generated/")]
pub struct AppVersion {
    pub version: String,
    /// False for a copy that a developer runs from the source.
    pub installed: bool,
}

#[derive(Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../src/generated/")]
pub struct NewVersion {
    pub version: String,
    pub notes: String,
}

#[derive(Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../src/generated/")]
pub struct UpdateProgress {
    #[ts(type = "number")]
    pub done: u64,
    /// 0 when the other side does not say.
    #[ts(type = "number")]
    pub total: u64,
}

#[tauri::command]
pub fn update_version(app: AppHandle) -> AppVersion {
    AppVersion {
        version: app.package_info().version.to_string(),
        installed: !tauri::is_dev(),
    }
}

#[tauri::command]
pub async fn update_look(
    app: AppHandle,
    updates: State<'_, Updates>,
) -> Result<Option<NewVersion>, String> {
    let before_exit = app.clone();
    let found = app
        .updater_builder()
        // On Windows the installer takes over, and the usual end of the app is skipped.
        .on_before_exit(move || {
            before_exit.state::<ModelState>().kill_now();
            before_exit.state::<Assistant>().stop();
        })
        .build()
        .map_err(|e| e.to_string())?
        .check()
        .await;
    let found = match found {
        // Nothing was released yet, or nothing for this kind of computer.
        Err(Error::ReleaseNotFound | Error::TargetNotFound(_) | Error::TargetsNotFound(_)) => None,
        other => other.map_err(|e| e.to_string())?,
    };
    let new = found.as_ref().map(|u| NewVersion {
        version: u.version.clone(),
        notes: u.body.clone().unwrap_or_default(),
    });
    *updates.found.lock().unwrap() = found;
    Ok(new)
}

#[tauri::command]
pub async fn update_get(
    updates: State<'_, Updates>,
    on_progress: Channel<UpdateProgress>,
) -> Result<(), String> {
    let update = updates.found.lock().unwrap().clone();
    let update = update.ok_or("there is no new version")?;
    let mut done = 0;
    let mut told = 0;
    let bytes = update
        .download(
            |more, total| {
                done += more as u64;
                // Not for every little piece.
                if done - told > 200_000 {
                    told = done;
                    let total = total.unwrap_or(0);
                    let _ = on_progress.send(UpdateProgress { done, total });
                }
            },
            || {},
        )
        .await
        .map_err(|e| e.to_string())?;
    *updates.ready.lock().unwrap() = Some((update, bytes));
    Ok(())
}

/// Closes the app, and opens the new version.
#[tauri::command]
pub async fn update_install(app: AppHandle, updates: State<'_, Updates>) -> Result<(), String> {
    let ready = updates.ready.lock().unwrap().clone();
    let (update, bytes) = ready.ok_or("the new version was not downloaded")?;
    update.install(bytes).map_err(|e| e.to_string())?;
    app.restart()
}
