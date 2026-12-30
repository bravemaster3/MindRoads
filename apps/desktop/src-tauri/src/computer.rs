//! Reads what this computer has and what is free of it right now. Nothing leaves the computer.
//! What to make of these numbers is decided in the page.
use crate::model::runtime_dir;
use serde::Serialize;
use sysinfo::{Disks, Gpus, MemoryRefreshKind, RefreshKind, System};
use tauri::AppHandle;
use ts_rs::TS;

#[derive(Debug, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../src/generated/")]
pub struct Graphics {
    pub name: String,
    #[ts(type = "number")]
    pub total: u64,
    #[ts(type = "number")]
    pub free: u64,
}

/// All sizes in bytes.
#[derive(Debug, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../src/generated/")]
pub struct Computer {
    #[ts(type = "number")]
    pub memory_total: u64,
    #[ts(type = "number")]
    pub memory_free: u64,
    /// Null when the disk could not be read.
    #[ts(type = "number | null")]
    pub disk_free: Option<u64>,
    pub threads: u32,
    /// The graphics card uses the memory of the computer, as on every Mac with an M processor.
    pub shared_memory: bool,
    /// Cards with memory of their own.
    pub graphics: Vec<Graphics>,
    /// There is a ready model program for this kind of computer.
    pub supported: bool,
}

fn disk_free(folder: &std::path::Path) -> Option<u64> {
    let disks = Disks::new_with_refreshed_list().ok()?;
    disks
        .iter()
        .filter(|d| folder.starts_with(d.mount_point()))
        // The deepest mount point is the disk that holds the folder.
        .max_by_key(|d| d.mount_point().components().count())
        .map(|d| d.available_space())
}

/// The counter of the Task Manager. `sysinfo` only knows what this one program uses.
/// The sum of all cards, so with two cards it says rather too little is free than too much.
#[cfg(windows)]
fn used_on_cards() -> Option<u64> {
    use windows_sys::{
        Win32::System::Performance::{
            PDH_FMT_COUNTERVALUE_ITEM_W, PDH_FMT_LARGE, PDH_MORE_DATA, PdhAddEnglishCounterW,
            PdhCloseQuery, PdhCollectQueryData, PdhGetFormattedCounterArrayW, PdhOpenQueryW,
        },
        w,
    };
    let mut query = std::ptr::null_mut();
    // SAFETY: every pointer is valid during its call, and the buffer is as large and as aligned
    // as the first call of PdhGetFormattedCounterArrayW asked for.
    unsafe {
        if PdhOpenQueryW(std::ptr::null(), 0, &mut query) != 0 {
            return None;
        }
        let mut counter = std::ptr::null_mut();
        let path = w!("\\GPU Adapter Memory(*)\\Dedicated Usage");
        let (mut size, mut count) = (0u32, 0u32);
        let ready = PdhAddEnglishCounterW(query, path, 0, &mut counter) == 0
            && PdhCollectQueryData(query) == 0
            && PdhGetFormattedCounterArrayW(
                counter,
                PDH_FMT_LARGE,
                &mut size,
                &mut count,
                std::ptr::null_mut(),
            ) == PDH_MORE_DATA;
        let mut used = None;
        if ready {
            let item = size_of::<PDH_FMT_COUNTERVALUE_ITEM_W>();
            let mut items: Vec<PDH_FMT_COUNTERVALUE_ITEM_W> =
                Vec::with_capacity((size as usize).div_ceil(item));
            if PdhGetFormattedCounterArrayW(
                counter,
                PDH_FMT_LARGE,
                &mut size,
                &mut count,
                items.as_mut_ptr(),
            ) == 0
            {
                let first = items.as_ptr();
                used = Some(
                    (0..count as usize)
                        .map(|i| (*first.add(i)).FmtValue.Anonymous.largeValue.max(0) as u64)
                        .sum(),
                );
            }
        }
        PdhCloseQuery(query);
        used
    }
}

fn read(folder: &std::path::Path) -> Result<Computer, String> {
    let system = System::new_with_specifics(
        RefreshKind::nothing().with_memory(MemoryRefreshKind::nothing().with_ram()),
    )
    .map_err(|e| e.to_string())?;
    #[cfg(windows)]
    let used_now = used_on_cards();
    #[cfg(not(windows))]
    let used_now: Option<u64> = None;
    let graphics = Gpus::new_with_refreshed_list()
        .map(|gpus| {
            gpus.iter()
                .filter_map(|g| {
                    let total = g.total_memory()?;
                    Some(Graphics {
                        name: g.model().unwrap_or_default().trim().to_owned(),
                        total,
                        free: total.saturating_sub(used_now.or(g.used_memory()).unwrap_or(0)),
                    })
                })
                .collect()
        })
        .unwrap_or_default();
    Ok(Computer {
        memory_total: system.total_memory(),
        memory_free: system.available_memory(),
        disk_free: disk_free(folder),
        threads: std::thread::available_parallelism().map_or(1, |n| n.get() as u32),
        shared_memory: cfg!(all(target_os = "macos", target_arch = "aarch64")),
        graphics,
        supported: crate::install::program().is_some(),
    })
}

#[tauri::command]
pub async fn computer_scan(app: AppHandle) -> Result<Computer, String> {
    let folder = runtime_dir(&app)?;
    tokio::task::spawn_blocking(move || read(&folder))
        .await
        .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    #[test]
    fn this_computer_has_memory_and_a_disk() {
        let found = super::read(&std::env::temp_dir()).unwrap();
        println!("{found:?}");
        assert!(found.memory_total > 0 && found.memory_free <= found.memory_total);
        assert!(found.disk_free.is_some());
        assert!(found.graphics.iter().all(|g| g.free <= g.total));
    }
}
