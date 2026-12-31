//! Lets the learner's own assistant talk to the running app (SPEC 7.6). The assistant starts this
//! same program with the word "assistant". That copy opens no window: it hands each line it gets to
//! the app, over a local socket, and hands the answer back. What a line means, only the page knows.
use serde::{Deserialize, Serialize};
use std::{
    collections::HashMap,
    io::{BufRead, BufReader, Read, Write},
    net::{Ipv4Addr, TcpStream},
    path::{Path, PathBuf},
    sync::{
        Arc, Mutex,
        atomic::{AtomicU64, Ordering},
    },
    time::Duration,
};
use tauri::{State, ipc::Channel};
use tokio::{
    io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt},
    net::TcpListener,
    sync::oneshot,
};
use ts_rs::TS;

pub const WORD: &str = "assistant";
const FILE: &str = "assistant.json";
const LARGEST: u64 = 4_000_000;
const LONGEST: Duration = Duration::from_secs(50);

/// Where the app listens, and the secret that shows a caller can read the learner's own files.
#[derive(Serialize, Deserialize)]
struct Door {
    port: u16,
    secret: String,
}

#[derive(Clone, Serialize, TS)]
#[ts(export, export_to = "../../src/generated/")]
pub struct Asked {
    #[ts(type = "number")]
    id: u64,
    line: String,
}

#[derive(Default)]
struct Desk {
    page: Mutex<Option<Channel<Asked>>>,
    waiting: Mutex<HashMap<u64, oneshot::Sender<String>>>,
    last: AtomicU64,
}

pub struct Assistant {
    folder: PathBuf,
    desk: Arc<Desk>,
    listening: Mutex<Option<tauri::async_runtime::JoinHandle<()>>>,
}

fn open<T>(lock: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    lock.lock().unwrap_or_else(|e| e.into_inner())
}

impl Assistant {
    pub fn new(folder: &Path) -> Self {
        // From a time when the app did not close properly. Nobody answers there any more.
        let _ = std::fs::remove_file(folder.join(FILE));
        Self {
            folder: folder.to_owned(),
            desk: Arc::default(),
            listening: Mutex::default(),
        }
    }

    pub fn stop(&self) {
        if let Some(task) = open(&self.listening).take() {
            task.abort();
        }
        *open(&self.desk.page) = None;
        open(&self.desk.waiting).clear();
        let _ = std::fs::remove_file(self.folder.join(FILE));
    }

    async fn listen(&self, page: Channel<Asked>) -> Result<(), String> {
        *open(&self.desk.page) = Some(page);
        if open(&self.listening).is_some() {
            return Ok(());
        }
        let server = TcpListener::bind((Ipv4Addr::LOCALHOST, 0))
            .await
            .map_err(|e| e.to_string())?;
        let mut bytes = [0u8; 32];
        getrandom::fill(&mut bytes).map_err(|e| e.to_string())?;
        let secret: String = bytes.iter().map(|b| format!("{b:02x}")).collect();
        let door = Door {
            port: server.local_addr().map_err(|e| e.to_string())?.port(),
            secret: secret.clone(),
        };
        write_door(&self.folder.join(FILE), &door).map_err(|e| e.to_string())?;
        let desk = self.desk.clone();
        let task = tauri::async_runtime::spawn(async move {
            loop {
                let Ok((stream, _)) = server.accept().await else {
                    tokio::time::sleep(Duration::from_millis(200)).await;
                    continue;
                };
                let (desk, secret) = (desk.clone(), secret.clone());
                tauri::async_runtime::spawn(async move {
                    let _ = tokio::time::timeout(LONGEST, serve(stream, &secret, &desk)).await;
                });
            }
        });
        *open(&self.listening) = Some(task);
        Ok(())
    }
}

/// Only the learner's own account may read it.
fn write_door(path: &Path, door: &Door) -> std::io::Result<()> {
    let mut options = std::fs::OpenOptions::new();
    options.write(true).create(true).truncate(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    options
        .open(path)?
        .write_all(serde_json::to_string(door)?.as_bytes())
}

/// One question and one answer. The secret comes first, so a web page that tries is cut off.
async fn serve(stream: tokio::net::TcpStream, secret: &str, desk: &Desk) -> std::io::Result<()> {
    let (from, mut to) = stream.into_split();
    let mut from = tokio::io::BufReader::new(from.take(LARGEST));
    let mut line = String::new();
    from.read_line(&mut line).await?;
    if line.trim_end() != secret {
        return Ok(());
    }
    line.clear();
    from.read_line(&mut line).await?;
    if !line.ends_with('\n') {
        return Ok(());
    }
    let id = desk.last.fetch_add(1, Ordering::Relaxed);
    let (answer, answered) = oneshot::channel();
    open(&desk.waiting).insert(id, answer);
    let line = line.trim_end().to_owned();
    let sent = open(&desk.page)
        .as_ref()
        .is_some_and(|page| page.send(Asked { id, line }).is_ok());
    let text = if sent { answered.await.ok() } else { None };
    open(&desk.waiting).remove(&id);
    if let Some(text) = text {
        to.write_all(format!("{text}\n").as_bytes()).await?;
    }
    to.shutdown().await
}

/// Begins to listen. Gives back the program that an assistant has to start.
#[tauri::command]
pub async fn assistant_listen(
    assistant: State<'_, Assistant>,
    on_asked: Channel<Asked>,
) -> Result<String, String> {
    assistant.listen(on_asked).await?;
    program()
}

/// An AppImage unpacks itself somewhere else each time, so its own file is the one to start.
fn program() -> Result<String, String> {
    let path = match std::env::var_os("APPIMAGE") {
        Some(file) => file.into(),
        None => std::env::current_exe().map_err(|e| e.to_string())?,
    };
    Ok(path.to_string_lossy().into_owned())
}

#[tauri::command]
pub fn assistant_answer(assistant: State<'_, Assistant>, id: u64, text: String) {
    if let Some(answer) = open(&assistant.desk.waiting).remove(&id) {
        let _ = answer.send(text);
    }
}

#[tauri::command]
pub fn assistant_stop(assistant: State<'_, Assistant>) {
    assistant.stop();
}

/// Where programs are. An app that is not started from a terminal knows fewer places on macOS.
fn places() -> Vec<PathBuf> {
    let path = std::env::var_os("PATH").unwrap_or_default();
    let mut places: Vec<PathBuf> = std::env::split_paths(&path).collect();
    if let Some(home) = dirs::home_dir() {
        places.extend([".local/bin", ".npm-global/bin"].map(|x| home.join(x)));
    }
    if cfg!(unix) {
        places.extend(["/opt/homebrew/bin", "/usr/local/bin"].map(PathBuf::from));
    }
    places
}

/// Adds Mindroads to the settings of Claude Code or Codex, with their own command for it. Nothing
/// else is ever run: it starts no conversation. False when that assistant is not on this computer.
async fn add_to(name: &str, places: &[PathBuf], program: &str) -> Result<bool, String> {
    let steps: &[&[&str]] = match name {
        // It refuses a name that is there already, such as from an older place of the app.
        "claude" => &[
            &["mcp", "remove", "--scope", "user", "mindroads"],
            &["mcp", "add", "--scope", "user", "mindroads", program, WORD],
        ],
        "codex" => &[&["mcp", "add", "mindroads", "--", program, WORD]],
        _ => return Err("unknown assistant".into()),
    };
    let endings: &[&str] = if cfg!(windows) {
        &[".exe", ".cmd"]
    } else {
        &[""]
    };
    let found = places
        .iter()
        .flat_map(|place| {
            endings
                .iter()
                .map(move |e| place.join(format!("{name}{e}")))
        })
        .find(|file| file.is_file());
    let Some(file) = found else { return Ok(false) };
    let path = std::env::join_paths(places).map_err(|e| e.to_string())?;
    for (i, args) in steps.iter().enumerate() {
        let mut command = tokio::process::Command::new(&file);
        command
            .args(*args)
            .env("PATH", &path)
            .stdin(std::process::Stdio::null())
            .kill_on_drop(true);
        if let Some(home) = dirs::home_dir() {
            command.current_dir(home);
        }
        #[cfg(windows)]
        command.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
        let done = tokio::time::timeout(LONGEST, command.output())
            .await
            .map_err(|_| "no answer".to_owned())?
            .map_err(|e| e.to_string())?;
        if i + 1 == steps.len() && !done.status.success() {
            let said = [done.stderr, done.stdout].concat();
            return Err(String::from_utf8_lossy(&said)
                .trim()
                .chars()
                .take(500)
                .collect());
        }
    }
    Ok(true)
}

/// Only when the learner presses the button for it.
#[tauri::command]
pub async fn assistant_connect(name: String) -> Result<bool, String> {
    add_to(&name, &places(), &program()?).await
}

/// The link of Claude Code that writes a text in a new window. It is never sent from here.
fn link_with(text: &str, folder: &Path) -> Result<String, String> {
    if text.is_empty() || text.chars().count() > 500 || text.chars().any(char::is_control) {
        return Err("not a text for the assistant".into());
    }
    let mut link = tauri::Url::parse("claude-cli://open").map_err(|e| e.to_string())?;
    // Claude Code asks whether a folder is trusted, and remembers the answer for every folder but
    // the home folder, where it would open by itself.
    link.query_pairs_mut()
        .append_pair("q", text)
        .append_pair("cwd", &folder.to_string_lossy());
    // A form writes a space as "+", a link has to say "%20". A real plus is "%2B" already.
    Ok(link.as_str().replace('+', "%20"))
}

/// Claude Code tells the system about its links after the first message that somebody sends in it.
fn knows_links() -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        std::process::Command::new("reg")
            .args([
                "query",
                r"HKCU\Software\Classes\claude-cli\shell\open\command",
            ])
            .creation_flags(0x0800_0000) // CREATE_NO_WINDOW
            .output()
            .is_ok_and(|done| done.status.success())
    }
    #[cfg(target_os = "macos")]
    {
        dirs::home_dir().is_some_and(|home| {
            home.join("Applications/Claude Code URL Handler.app")
                .exists()
        })
    }
    #[cfg(not(any(windows, target_os = "macos")))]
    {
        dirs::data_dir().is_some_and(|data| {
            data.join("applications/claude-code-url-handler.desktop")
                .exists()
        })
    }
}

/// Only when the learner presses the button for it. False when no link of that kind is known.
#[tauri::command]
pub async fn assistant_open(
    text: String,
    assistant: tauri::State<'_, Assistant>,
) -> Result<bool, String> {
    // Empty and only for this, so that nothing of the learner lies in it.
    let folder = assistant.folder.join("assistant");
    std::fs::create_dir_all(&folder).map_err(|e| e.to_string())?;
    let link = link_with(&text, &folder)?;
    if !knows_links() {
        return Ok(false);
    }
    tauri_plugin_opener::open_url(link, None::<&str>).map_err(|e| e.to_string())?;
    Ok(true)
}

/// The same folder as the window uses, found without one.
fn folder() -> Option<PathBuf> {
    match std::env::var_os("MINDROADS_DATA_DIR") {
        Some(folder) => Some(folder.into()),
        None => Some(dirs::data_local_dir()?.join("io.github.bravemaster3.mindroads")),
    }
}

/// Asks the app. An empty answer means that the line wanted none.
fn hand_over(folder: &Path, line: &str) -> Result<String, String> {
    const CLOSED: &str = "Mindroads is not open, or its assistant connection is off. Ask the user to open Mindroads and to turn it on under Models, Use my own assistant. Then try again.";
    let door: Door = std::fs::read_to_string(folder.join(FILE))
        .ok()
        .and_then(|text| serde_json::from_str(&text).ok())
        .ok_or(CLOSED)?;
    let mut stream =
        TcpStream::connect((Ipv4Addr::LOCALHOST, door.port)).map_err(|_| CLOSED.to_owned())?;
    let _ = stream.set_read_timeout(Some(LONGEST + Duration::from_secs(5)));
    stream
        .write_all(format!("{}\n{line}\n", door.secret).as_bytes())
        .map_err(|e| e.to_string())?;
    let mut answer = String::new();
    BufReader::new(stream.take(LARGEST))
        .read_line(&mut answer)
        .map_err(|e| e.to_string())?;
    Ok(answer.trim_end().to_owned())
}

/// What the copy without a window does until the assistant goes away.
fn pass_on(folder: &Path, input: impl BufRead, mut output: impl Write) -> std::io::Result<()> {
    for line in input.lines() {
        let line = line?;
        // Only a line with an id waits for an answer.
        let id = serde_json::from_str::<serde_json::Value>(&line)
            .ok()
            .and_then(|m| m.get("id").cloned());
        let Some(id) = id else { continue };
        let answer = match hand_over(folder, &line) {
            Ok(answer) if !answer.is_empty() => answer,
            other => {
                let message = other
                    .err()
                    .unwrap_or_else(|| "Mindroads gave no answer. Try again.".into());
                serde_json::json!({
                    "jsonrpc": "2.0",
                    "id": id,
                    "error": { "code": -32000, "message": message },
                })
                .to_string()
            }
        };
        writeln!(output, "{answer}")?;
        output.flush()?;
    }
    Ok(())
}

pub fn run() {
    let Some(folder) = folder() else { return };
    let _ = pass_on(&folder, std::io::stdin().lock(), std::io::stdout().lock());
}

#[cfg(test)]
mod tests {
    use super::*;
    use tauri::ipc::InvokeResponseBody;

    fn new_folder(name: &str) -> PathBuf {
        let folder =
            std::env::temp_dir().join(format!("mindroads-assistant-{name}-{}", std::process::id()));
        std::fs::create_dir_all(&folder).unwrap();
        folder
    }
    fn ask(folder: &Path, text: &str) -> String {
        let mut out = Vec::new();
        pass_on(folder, text.as_bytes(), &mut out).unwrap();
        String::from_utf8(out).unwrap()
    }

    #[test]
    fn says_that_the_app_is_closed() {
        let folder = new_folder("closed");
        let answer = ask(
            &folder,
            "{\"id\":7,\"method\":\"x\"}\n{\"method\":\"note\"}\n",
        );
        assert_eq!(answer.lines().count(), 1);
        assert!(answer.contains("\"id\":7") && answer.contains("not open"));
        std::fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn writes_the_request_in_a_link() {
        assert_eq!(
            link_with("Vérifie a+b & c.", Path::new("/my app/assistant")).unwrap(),
            "claude-cli://open?q=V%C3%A9rifie%20a%2Bb%20%26%20c.&cwd=%2Fmy%20app%2Fassistant"
        );
        let here = Path::new("/x");
        assert!(link_with("", here).is_err() && link_with("a\nb", here).is_err());
        assert!(link_with(&"a".repeat(501), here).is_err());
    }

    #[tokio::test]
    async fn adds_itself_with_the_command_of_the_assistant() {
        let folder = new_folder("add me");
        let mut places = vec![folder.clone()];
        assert_eq!(add_to("claude", &places, "x").await, Ok(false));
        assert!(add_to("rm", &places, "x").await.is_err());
        let log = folder.join("log.txt");
        // Plays Claude Code: it knows nothing to remove, and writes down what it was asked.
        #[cfg(windows)]
        std::fs::write(
            folder.join("claude.cmd"),
            format!(
                "@echo %*>>\"{}\"\r\n@if %2==remove exit /b 1\r\n",
                log.display()
            ),
        )
        .unwrap();
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let file = folder.join("claude");
            let text = format!(
                "#!/bin/sh\necho \"$@\" >> \"{}\"\n[ \"$2\" != remove ]\n",
                log.display()
            );
            std::fs::write(&file, text).unwrap();
            std::fs::set_permissions(&file, std::fs::Permissions::from_mode(0o755)).unwrap();
        }
        places.extend(std::env::split_paths(&std::env::var_os("PATH").unwrap()));
        assert_eq!(
            add_to("claude", &places, "C:/My Apps/m.exe").await,
            Ok(true)
        );
        let said = std::fs::read_to_string(&log).unwrap().replace('"', "");
        assert_eq!(said.lines().count(), 2);
        assert!(said.contains("mcp add --scope user mindroads C:/My Apps/m.exe assistant"));
        std::fs::remove_dir_all(folder).unwrap();
    }

    #[tokio::test]
    async fn hands_a_line_to_the_page_and_back() {
        let folder = new_folder("open");
        let assistant = Assistant::new(&folder);
        let desk = assistant.desk.clone();
        // Plays the page.
        let page = Channel::new(move |body| {
            let InvokeResponseBody::Json(text) = body else {
                panic!("not JSON")
            };
            let asked: serde_json::Value = serde_json::from_str(&text)?;
            let id = asked["id"].as_u64().unwrap();
            let answer = open(&desk.waiting).remove(&id).unwrap();
            let _ = answer.send(format!("got {}", asked["line"].as_str().unwrap()));
            Ok(())
        });
        assistant.listen(page).await.unwrap();
        let place = folder.clone();
        let answer = tokio::task::spawn_blocking(move || ask(&place, "{\"id\":1}\n"));
        assert_eq!(answer.await.unwrap(), "got {\"id\":1}\n");

        // Without the secret nobody gets in.
        let path = folder.join(FILE);
        let mut door: Door =
            serde_json::from_str(&std::fs::read_to_string(&path).unwrap()).unwrap();
        door.secret = "wrong".into();
        write_door(&path, &door).unwrap();
        let place = folder.clone();
        let answer = tokio::task::spawn_blocking(move || ask(&place, "{\"id\":2}\n"));
        assert!(!answer.await.unwrap().contains("got"));

        assistant.stop();
        assert!(!path.exists());
        std::fs::remove_dir_all(folder).unwrap();
    }
}
