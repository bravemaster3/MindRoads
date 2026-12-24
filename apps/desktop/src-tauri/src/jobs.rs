use serde::Serialize;
use std::time::{Duration, Instant};
use tauri::ipc::Channel;
use ts_rs::TS;

#[derive(Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../src/generated/")]
pub struct JobTick {
    pub sequence: u32,
    /// Milliseconds since the job started.
    #[ts(type = "number")]
    pub elapsed_ms: u64,
}

const LONGEST: Duration = Duration::from_secs(60 * 60);

/// Wakes the page on a steady beat. Page timers slow down in hidden windows, this clock does not.
#[tauri::command]
pub async fn job_ticks(every_ms: u64, ticks: u32, on_tick: Channel<JobTick>) -> Result<(), String> {
    let every = Duration::from_millis(every_ms);
    if every_ms < 100 || every.saturating_mul(ticks) > LONGEST {
        return Err("a job beat must be at least 100 ms and end within an hour".into());
    }
    let started = Instant::now();
    let mut beat = tokio::time::interval(every);
    beat.tick().await;
    for sequence in 1..=ticks {
        beat.tick().await;
        let elapsed_ms = started.elapsed().as_millis() as u64;
        // The page went away.
        if on_tick
            .send(JobTick {
                sequence,
                elapsed_ms,
            })
            .is_err()
        {
            break;
        }
    }
    Ok(())
}
