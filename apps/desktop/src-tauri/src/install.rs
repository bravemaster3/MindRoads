//! Downloads the model program and models. The page names a model by its id. Addresses and
//! checksums come from the list that was built into the app, so the page cannot add one.
use crate::model::runtime_dir;
use futures_util::StreamExt;
use reqwest::{Client, StatusCode, header::RANGE};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    collections::HashMap,
    fs::{self, File, OpenOptions},
    io::{Read, Write},
    path::{Path, PathBuf},
    sync::{
        OnceLock,
        atomic::{AtomicBool, Ordering},
    },
    time::{Duration, Instant},
};
use tauri::{AppHandle, State, ipc::Channel};
use ts_rs::TS;

#[derive(Deserialize)]
pub struct Program {
    url: String,
    sha256: String,
}
#[derive(Deserialize)]
struct Model {
    id: String,
    file: String,
    url: String,
    size: u64,
    sha256: String,
}
#[derive(Deserialize)]
struct List {
    build: String,
    programs: HashMap<String, Program>,
    models: Vec<Model>,
}

fn list() -> &'static List {
    static LIST: OnceLock<List> = OnceLock::new();
    LIST.get_or_init(|| {
        serde_json::from_str(include_str!("../../src/models.json")).expect("models.json is valid")
    })
}

pub fn program() -> Option<&'static Program> {
    let key = format!("{}-{}", std::env::consts::OS, std::env::consts::ARCH);
    list().programs.get(&key)
}

pub fn program_dir(runtime: &Path) -> PathBuf {
    runtime.join(format!("llama-{}", list().build))
}

#[derive(Default)]
pub struct InstallState {
    busy: AtomicBool,
    stop: AtomicBool,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../src/generated/")]
pub enum InstallStage {
    Download,
    Check,
}

#[derive(Clone, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../src/generated/")]
pub struct InstallProgress {
    pub stage: InstallStage,
    #[ts(type = "number")]
    pub done: u64,
    #[ts(type = "number")]
    pub total: u64,
}

type Report<'a> = &'a (dyn Fn(InstallProgress) + Send + Sync);

const STOPPED: &str = "stopped";

fn part_of(target: &Path) -> PathBuf {
    let mut part = target.as_os_str().to_owned();
    part.push(".part");
    part.into()
}

fn checksum(path: &Path) -> std::io::Result<String> {
    let mut file = File::open(path)?;
    let mut hash = Sha256::new();
    let mut buffer = vec![0u8; 1 << 20];
    loop {
        let read = file.read(&mut buffer)?;
        if read == 0 {
            return Ok(hash.finalize().iter().map(|b| format!("{b:02x}")).collect());
        }
        hash.update(&buffer[..read]);
    }
}

/// Writes to `<target>.part` first, so a file with its real name is always complete and verified.
/// A stopped download goes on where it was.
async fn download(
    client: &Client,
    url: &str,
    target: &Path,
    sha256: &str,
    size: Option<u64>,
    stop: &AtomicBool,
    report: Report<'_>,
) -> Result<(), String> {
    let part = part_of(target);
    let have = fs::metadata(&part).map_or(0, |m| m.len());
    if size.is_none_or(|size| have < size) {
        let mut request = client.get(url);
        if have > 0 {
            request = request.header(RANGE, format!("bytes={have}-"));
        }
        let response = request.send().await.map_err(|e| e.to_string())?;
        // Nothing is left to send: the part was complete.
        if response.status() != StatusCode::RANGE_NOT_SATISFIABLE {
            let response = response.error_for_status().map_err(|e| e.to_string())?;
            let resumed = response.status() == StatusCode::PARTIAL_CONTENT;
            let mut done = if resumed { have } else { 0 };
            let total = size.unwrap_or(done + response.content_length().unwrap_or(0));
            let mut file = OpenOptions::new()
                .create(true)
                .write(true)
                .append(resumed)
                .truncate(!resumed)
                .open(&part)
                .map_err(|e| e.to_string())?;
            let mut stream = response.bytes_stream();
            let mut told: Option<Instant> = None;
            while let Some(chunk) = stream.next().await {
                if stop.load(Ordering::Relaxed) {
                    return Err(STOPPED.into());
                }
                let chunk = chunk.map_err(|e| e.to_string())?;
                file.write_all(&chunk).map_err(|e| e.to_string())?;
                done += chunk.len() as u64;
                if told.is_none_or(|t| t.elapsed() > Duration::from_millis(250)) {
                    told = Some(Instant::now());
                    report(InstallProgress {
                        stage: InstallStage::Download,
                        done,
                        total,
                    });
                }
            }
        }
    }
    let total = fs::metadata(&part).map_err(|e| e.to_string())?.len();
    // The connection ended early. Keep the part for the next try.
    if size.is_some_and(|size| total < size) {
        return Err("the connection ended before the download was complete".into());
    }
    report(InstallProgress {
        stage: InstallStage::Check,
        done: total,
        total,
    });
    let file = part.clone();
    let found = tokio::task::spawn_blocking(move || checksum(&file))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())?;
    if found != sha256 {
        fs::remove_file(&part).map_err(|e| e.to_string())?;
        return Err("the downloaded file was damaged and was removed".into());
    }
    fs::rename(&part, target).map_err(|e| e.to_string())
}

fn find_server(folder: &Path) -> Option<PathBuf> {
    let name = format!("llama-server{}", std::env::consts::EXE_SUFFIX);
    if folder.join(&name).is_file() {
        return Some(folder.to_owned());
    }
    fs::read_dir(folder)
        .ok()?
        .flatten()
        .filter(|e| e.file_type().is_ok_and(|t| t.is_dir()))
        .find_map(|e| find_server(&e.path()))
}

/// Every system the app runs on brings a `tar` that reads these archives.
fn unpack(archive: &Path, target: &Path) -> Result<(), String> {
    let work = target.with_extension("unpacking");
    let _ = fs::remove_dir_all(&work);
    fs::create_dir_all(&work).map_err(|e| e.to_string())?;
    // By its full path on Windows, because another tar may come first and cannot read zip files.
    let tar = std::env::var_os("SystemRoot").map_or_else(
        || PathBuf::from("tar"),
        |root| Path::new(&root).join("System32").join("tar.exe"),
    );
    let mut command = std::process::Command::new(tar);
    command.arg("-xf").arg(archive).arg("-C").arg(&work);
    #[cfg(windows)]
    std::os::windows::process::CommandExt::creation_flags(&mut command, 0x0800_0000);
    let done = command.status().map_err(|e| e.to_string());
    let result = done.and_then(|status| {
        if !status.success() {
            return Err("the model program could not be unpacked".into());
        }
        let folder = find_server(&work).ok_or("the archive has no llama-server")?;
        fs::rename(folder, target).map_err(|e| e.to_string())
    });
    let _ = fs::remove_dir_all(&work);
    result
}

async fn install(
    runtime: &Path,
    id: &str,
    stop: &AtomicBool,
    report: Report<'_>,
) -> Result<(), String> {
    let model = list()
        .models
        .iter()
        .find(|m| m.id == id)
        .ok_or("this model is not in the list")?;
    let client = Client::builder()
        .https_only(true)
        .connect_timeout(Duration::from_secs(30))
        .read_timeout(Duration::from_secs(60))
        .build()
        .map_err(|e| e.to_string())?;
    fs::create_dir_all(runtime.join("models")).map_err(|e| e.to_string())?;
    let target = runtime.join("models").join(&model.file);
    // What an earlier try left, so that nobody thinks it is lost.
    report(InstallProgress {
        stage: InstallStage::Download,
        done: fs::metadata(part_of(&target)).map_or(0, |m| m.len()),
        total: model.size,
    });
    let folder = program_dir(runtime);
    if !folder.exists() {
        let program = program().ok_or("there is no model program for this computer")?;
        let archive = runtime.join("program");
        // Small next to a model, so its progress is not shown.
        download(
            &client,
            &program.url,
            &archive,
            &program.sha256,
            None,
            stop,
            &|_| (),
        )
        .await?;
        let unpacked = {
            let archive = archive.clone();
            tokio::task::spawn_blocking(move || unpack(&archive, &folder))
                .await
                .map_err(|e| e.to_string())?
        };
        let _ = fs::remove_file(archive);
        unpacked?;
    }
    if target.exists() {
        return Ok(());
    }
    download(
        &client,
        &model.url,
        &target,
        &model.sha256,
        Some(model.size),
        stop,
        report,
    )
    .await
}

/// Ends with the error "stopped" after `model_install_stop`. The next call goes on from there.
#[tauri::command]
pub async fn model_install(
    app: AppHandle,
    state: State<'_, InstallState>,
    id: String,
    on_progress: Channel<InstallProgress>,
) -> Result<(), String> {
    let runtime = runtime_dir(&app)?;
    if state.busy.swap(true, Ordering::SeqCst) {
        return Err("another model is being downloaded".into());
    }
    state.stop.store(false, Ordering::SeqCst);
    let result = install(&runtime, &id, &state.stop, &|p| {
        // When the page is gone, the download just goes on.
        let _ = on_progress.send(p);
    })
    .await;
    state.busy.store(false, Ordering::SeqCst);
    result
}

#[tauri::command]
pub fn model_install_stop(state: State<'_, InstallState>) {
    state.stop.store(true, Ordering::SeqCst);
}

/// Removes a model from the list, and what is left of its download.
#[tauri::command]
pub fn model_remove(app: AppHandle, id: String) -> Result<(), String> {
    let model = list()
        .models
        .iter()
        .find(|m| m.id == id)
        .ok_or("this model is not in the list")?;
    let folder = runtime_dir(&app)?.join("models");
    for name in [model.file.clone(), format!("{}.part", model.file)] {
        match fs::remove_file(folder.join(name)) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => return Err(e.to_string()),
            _ => {}
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{
        io::{BufRead, BufReader},
        net::TcpListener,
    };

    const DATA: &[u8] = b"a model of 28 bytes, exactly";

    fn hex(data: &[u8]) -> String {
        Sha256::digest(data)
            .iter()
            .map(|b| format!("{b:02x}"))
            .collect()
    }

    /// Serves DATA, understands ranges, and can hang up after some bytes.
    fn serve(cut: Option<usize>) -> String {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let address = format!("http://{}/m", listener.local_addr().unwrap());
        std::thread::spawn(move || {
            for stream in listener.incoming() {
                let mut stream = stream.unwrap();
                let mut from = 0;
                for line in BufReader::new(stream.try_clone().unwrap()).lines() {
                    let line = line.unwrap().to_lowercase();
                    if let Some(range) = line.strip_prefix("range: bytes=") {
                        from = range.trim_end_matches('-').parse().unwrap();
                    }
                    if line.is_empty() {
                        break;
                    }
                }
                let status = if from > 0 { "206 Partial" } else { "200 OK" };
                let rest = &DATA[from..];
                let head = format!(
                    "HTTP/1.1 {status}\r\ncontent-length: {}\r\nconnection: close\r\n\r\n",
                    rest.len()
                );
                stream.write_all(head.as_bytes()).unwrap();
                stream
                    .write_all(&rest[..cut.unwrap_or(rest.len()).min(rest.len())])
                    .unwrap();
            }
        });
        address
    }

    fn folder(name: &str) -> PathBuf {
        let dir =
            std::env::temp_dir().join(format!("mindroads-install-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    async fn get(url: &str, target: &Path, sha: &str, stop: bool) -> Result<(), String> {
        let client = Client::builder().no_proxy().build().unwrap();
        let size = Some(DATA.len() as u64);
        download(
            &client,
            url,
            target,
            sha,
            size,
            &AtomicBool::new(stop),
            &|_| (),
        )
        .await
    }

    #[tokio::test]
    async fn goes_on_after_a_lost_connection() {
        let dir = folder("resume");
        let target = dir.join("m.gguf");
        assert!(
            get(&serve(Some(10)), &target, &hex(DATA), false)
                .await
                .is_err()
        );
        assert!(!target.exists());
        assert_eq!(fs::read(dir.join("m.gguf.part")).unwrap().len(), 10);
        get(&serve(None), &target, &hex(DATA), false).await.unwrap();
        assert_eq!(fs::read(&target).unwrap(), DATA);
        fs::remove_dir_all(dir).unwrap();
    }

    #[tokio::test]
    async fn stops_when_asked_and_refuses_a_damaged_file() {
        let dir = folder("damaged");
        let target = dir.join("m.gguf");
        let stopped = get(&serve(None), &target, &hex(DATA), true).await;
        assert_eq!(stopped.unwrap_err(), STOPPED);
        let damaged = get(&serve(None), &target, &hex(b"other"), false).await;
        assert!(damaged.unwrap_err().contains("damaged"));
        assert_eq!(fs::read_dir(&dir).unwrap().count(), 0);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn the_list_is_complete_and_safe() {
        assert!(program().is_some());
        for m in &list().models {
            assert!(m.url.starts_with("https://huggingface.co/") && m.sha256.len() == 64);
            assert!(m.file.ends_with(".gguf") && !m.file.contains(['/', '\\']));
        }
        for p in list().programs.values() {
            assert!(p.url.starts_with("https://github.com/ggml-org/llama.cpp/"));
        }
    }
}
