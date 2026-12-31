//! Thin desktop core (SPEC 4.4). It knows about files, processes and time, never about roadmaps.
mod assistant;
mod computer;
mod fetch;
mod hub;
mod install;
mod jobs;
mod model;
mod secrets;
mod store;
#[cfg(windows)]
mod together;
mod update;

use tauri::{Manager, RunEvent};

pub fn run() {
    // Started by an assistant: no window, only the way to the app that is open.
    if std::env::args().nth(1).as_deref() == Some(assistant::WORD) {
        return assistant::run();
    }
    tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(update::Updates::default())
        .manage(model::ModelState::default())
        .manage(hub::Waiting::default())
        .manage(install::InstallState::default())
        .invoke_handler(tauri::generate_handler![
            model::model_list,
            model::model_start,
            model::model_chat,
            model::model_stop,
            computer::computer_scan,
            install::model_install,
            install::model_install_stop,
            install::model_remove,
            jobs::job_ticks,
            fetch::fetch_page,
            fetch::fetch_file,
            fetch::open_link,
            assistant::assistant_listen,
            assistant::assistant_connect,
            assistant::assistant_open,
            assistant::assistant_answer,
            assistant::assistant_stop,
            hub::send_to_hub,
            hub::hub_connect,
            hub::hub_connected,
            hub::hub_me,
            hub::hub_keep,
            hub::hub_exams,
            hub::hub_wishes,
            hub::hub_close_wish,
            hub::hub_open,
            hub::hub_leave,
            store::store_list,
            store::store_put,
            store::store_remove,
            update::update_version,
            update::update_look,
            update::update_get,
            update::update_install,
        ])
        .setup(|app| {
            // The second place is for tests, so that they never touch a learner's roadmaps.
            let folder = match std::env::var_os("MINDROADS_DATA_DIR") {
                Some(folder) => folder.into(),
                None => app.path().app_local_data_dir()?,
            };
            app.manage(store::Store::open(&folder)?);
            app.manage(assistant::Assistant::new(&folder));
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("the window could not be created")
        .run(|app, event| {
            if let RunEvent::Exit = event {
                app.state::<model::ModelState>().kill_now();
                app.state::<assistant::Assistant>().stop();
            }
        });
}
