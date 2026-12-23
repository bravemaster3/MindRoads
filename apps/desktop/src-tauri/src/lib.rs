//! Thin desktop core (SPEC 4.4). It knows about files, processes and time, never about roadmaps.
mod jobs;
mod model;

use tauri::{Manager, RunEvent};

pub fn run() {
    tauri::Builder::default()
        .manage(model::ModelState::default())
        .invoke_handler(tauri::generate_handler![
            model::model_list,
            model::model_start,
            model::model_chat,
            model::model_stop,
            jobs::job_ticks,
        ])
        .build(tauri::generate_context!())
        .expect("the window could not be created")
        .run(|app, event| {
            if let RunEvent::Exit = event {
                app.state::<model::ModelState>().kill_now();
            }
        });
}
