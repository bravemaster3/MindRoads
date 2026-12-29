//! Starts, talks to and stops one llama-server process on a loopback port with a random key.
use futures_util::StreamExt;
use serde::Serialize;
use serde_json::Value;
use std::{
    net::TcpListener,
    path::{Path, PathBuf},
    process::Stdio,
    sync::Mutex,
    time::{Duration, Instant},
};
use tauri::{AppHandle, Manager, State, ipc::Channel};
use tokio::process::{Child, Command};
use ts_rs::TS;

const LOAD_TIMEOUT: Duration = Duration::from_secs(180);

struct Running {
    child: Child,
    port: u16,
    key: String,
}

#[derive(Default)]
pub struct ModelState(Mutex<Option<Running>>);

impl ModelState {
    fn take(&self) -> Option<Running> {
        self.0.lock().unwrap_or_else(|e| e.into_inner()).take()
    }
    fn put(&self, running: Running) {
        *self.0.lock().unwrap_or_else(|e| e.into_inner()) = Some(running);
    }
    fn address(&self) -> Option<(u16, String)> {
        let guard = self.0.lock().unwrap_or_else(|e| e.into_inner());
        guard.as_ref().map(|r| (r.port, r.key.clone()))
    }
    pub fn kill_now(&self) {
        if let Some(mut running) = self.take() {
            let _ = running.child.start_kill();
        }
    }
}

#[derive(Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../src/generated/")]
pub struct ModelReady {
    #[ts(type = "number")]
    pub load_ms: u64,
}

/// Holds `llama-<build>/llama-server` and `models/*.gguf`. The page never supplies a path.
pub fn runtime_dir(app: &AppHandle) -> Result<PathBuf, String> {
    if let Some(dir) = std::env::var_os("MINDROADS_RUNTIME_DIR") {
        return Ok(dir.into());
    }
    app.path()
        .app_local_data_dir()
        .map(|d| d.join("runtime"))
        .map_err(|e| e.to_string())
}

fn models_in(dir: &Path) -> Vec<String> {
    let mut names: Vec<String> = std::fs::read_dir(dir.join("models"))
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|entry| entry.file_name().into_string().ok())
        .filter(|name| name.ends_with(".gguf"))
        .collect();
    names.sort();
    names
}

fn random_key() -> Result<String, String> {
    let mut bytes = [0u8; 32];
    getrandom::fill(&mut bytes).map_err(|e| e.to_string())?;
    Ok(bytes.iter().map(|b| format!("{b:02x}")).collect())
}

/// Loopback only, and never through a proxy configured on the computer.
fn client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .no_proxy()
        .build()
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn model_list(app: AppHandle) -> Result<Vec<String>, String> {
    Ok(models_in(&runtime_dir(&app)?))
}

#[tauri::command]
pub async fn model_start(
    app: AppHandle,
    state: State<'_, ModelState>,
    model: String,
    context_tokens: u32,
) -> Result<ModelReady, String> {
    let dir = runtime_dir(&app)?;
    if !models_in(&dir).contains(&model) {
        return Err(format!("there is no model named {model} on this computer"));
    }
    if !(512..=131_072).contains(&context_tokens) {
        return Err("the context size is out of range".into());
    }
    state.kill_now();
    // The graphics card is used when there is one. Some drivers cannot do it, then the processor
    // does the work.
    let (running, load_ms) = match load(&dir, &model, context_tokens, false).await {
        Ok(ready) => ready,
        Err(_) => load(&dir, &model, context_tokens, true).await?,
    };
    state.put(running);
    Ok(ModelReady { load_ms })
}

async fn load(
    dir: &Path,
    model: &str,
    context_tokens: u32,
    processor_only: bool,
) -> Result<(Running, u64), String> {
    let started = Instant::now();
    let port = TcpListener::bind(("127.0.0.1", 0))
        .and_then(|l| l.local_addr())
        .map_err(|e| e.to_string())?
        .port();
    let key = random_key()?;
    let program = format!("llama-server{}", std::env::consts::EXE_SUFFIX);
    // Older downloads are in `llama`.
    let folder = Some(crate::install::program_dir(dir))
        .filter(|d| d.exists())
        .unwrap_or_else(|| dir.join("llama"));
    let mut command = Command::new(folder.join(program));
    command
        .arg("--model")
        .arg(dir.join("models").join(model))
        .args(["--host", "127.0.0.1", "--port", &port.to_string()])
        .args(["--ctx-size", &context_tokens.to_string(), "--parallel", "1"])
        .args(["--offline", "--no-ui"])
        // In the environment, because other programs can read a command line.
        .env("LLAMA_API_KEY", &key)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .kill_on_drop(true);
    if processor_only {
        command.args(["--device", "none"]);
    }
    #[cfg(windows)]
    command.creation_flags(0x0800_0000); // CREATE_NO_WINDOW

    let mut child = command
        .spawn()
        .map_err(|e| format!("llama-server did not start: {e}"))?;
    #[cfg(windows)]
    crate::together::end_with_app(&child);
    let http = client()?;
    let health = format!("http://127.0.0.1:{port}/health");
    loop {
        if let Some(status) = child.try_wait().map_err(|e| e.to_string())? {
            return Err(format!(
                "llama-server stopped while loading the model ({status})"
            ));
        }
        let ready = http
            .get(&health)
            .timeout(Duration::from_secs(2))
            .send()
            .await;
        if ready.is_ok_and(|r| r.status().is_success()) {
            break;
        }
        if started.elapsed() > LOAD_TIMEOUT {
            return Err("the model took too long to load".into());
        }
        tokio::time::sleep(Duration::from_millis(200)).await;
    }
    Ok((
        Running { child, port, key },
        started.elapsed().as_millis() as u64,
    ))
}

/// Forwards one chat request and passes back each event of the answer unchanged.
#[tauri::command]
pub async fn model_chat(
    state: State<'_, ModelState>,
    body: Value,
    on_event: Channel<String>,
) -> Result<(), String> {
    let (port, key) = state.address().ok_or("no model is running")?;
    let response = client()?
        .post(format!("http://127.0.0.1:{port}/v1/chat/completions"))
        .bearer_auth(key)
        .json(&body)
        .send()
        .await
        .map_err(|e| e.to_string())?;
    if !response.status().is_success() {
        let status = response.status();
        return Err(format!(
            "{status}: {}",
            response.text().await.unwrap_or_default()
        ));
    }
    let mut stream = response.bytes_stream();
    let mut buffer: Vec<u8> = Vec::new();
    while let Some(chunk) = stream.next().await {
        buffer.extend_from_slice(&chunk.map_err(|e| e.to_string())?);
        while let Some(end) = buffer.iter().position(|b| *b == b'\n') {
            let line: Vec<u8> = buffer.drain(..=end).collect();
            if let Some(event) = event_data(&line) {
                // The page went away: dropping the response tells the model to stop.
                if on_event.send(event).is_err() {
                    return Ok(());
                }
            }
        }
    }
    Ok(())
}

fn event_data(line: &[u8]) -> Option<String> {
    let text = std::str::from_utf8(line).ok()?.trim();
    let data = text.strip_prefix("data:")?.trim();
    (!data.is_empty() && data != "[DONE]").then(|| data.to_owned())
}

#[tauri::command]
pub async fn model_stop(state: State<'_, ModelState>) -> Result<(), String> {
    if let Some(mut running) = state.take() {
        running.child.kill().await.map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_only_event_data() {
        assert_eq!(
            event_data(b"data: {\"a\":1}\r\n").as_deref(),
            Some("{\"a\":1}")
        );
        assert_eq!(event_data(b"data: [DONE]\n"), None);
        assert_eq!(event_data(b": keep alive\n"), None);
        assert_eq!(event_data(b"\n"), None);
    }

    /// The model writes the fields in this order. Sorted, it answers before it has reasoned, and
    /// can no longer write some kinds of question at all.
    #[test]
    fn a_request_keeps_the_order_of_its_fields() {
        let request = r#"{"schema":{"reasoning":1,"kind":2,"answer":3},"messages":[]}"#;
        let body: Value = serde_json::from_str(request).unwrap();
        assert_eq!(serde_json::to_string(&body).unwrap(), request);
    }

    #[test]
    fn keys_are_long_and_different() {
        let (a, b) = (random_key().unwrap(), random_key().unwrap());
        assert_eq!(a.len(), 64);
        assert_ne!(a, b);
    }

    #[test]
    fn lists_only_model_files() {
        let dir = std::env::temp_dir().join(format!("mindroads-{}", random_key().unwrap()));
        std::fs::create_dir_all(dir.join("models")).unwrap();
        std::fs::write(dir.join("models/a.gguf"), "").unwrap();
        std::fs::write(dir.join("models/notes.txt"), "").unwrap();
        assert_eq!(models_in(&dir), ["a.gguf"]);
        std::fs::remove_dir_all(dir).unwrap();
    }
}
