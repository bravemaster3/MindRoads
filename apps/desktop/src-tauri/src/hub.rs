//! Talks to the hub: hands over files, connects the app to an account, and opens pages.
use crate::fetch::{AGENT, body, check, client, innermost};
use crate::secrets;
use reqwest::{Client, StatusCode, Url, header::CONTENT_TYPE, redirect::Policy};
use serde::{Deserialize, de::DeserializeOwned};
use std::{sync::Mutex, time::Duration};
use tauri::{
    State,
    ipc::{InvokeBody, Request},
};

const LARGEST_ANSWER: usize = 10_000;
/// The comments of readers, 500 at most.
const LARGEST_LIST: usize = 5_000_000;
const PATIENCE: Duration = Duration::from_secs(60);
/// Old exams with their pictures, over a slow connection.
const LONG_PATIENCE: Duration = Duration::from_secs(900);

/// A hub on this computer is for trying things out. Everywhere else only https will do.
fn is_here(url: &Url) -> bool {
    url.scheme() == "http" && matches!(url.host_str(), Some("localhost" | "127.0.0.1"))
}

fn allowed(url: &Url) -> Result<(), String> {
    if is_here(url) {
        return Ok(());
    }
    if url.scheme() != "https" {
        return Err("the address of the hub must begin with https".into());
    }
    check(url)
}

fn address(hub: &str) -> Result<Url, String> {
    let hub = Url::parse(hub).map_err(|e| e.to_string())?;
    allowed(&hub)?;
    Ok(hub)
}

/// Asks the hub something, and gives back the status with the answer.
async fn ask(
    hub: &Url,
    path: &str,
    key: Option<&str>,
    file: Option<Vec<u8>>,
) -> Result<(StatusCode, Vec<u8>), String> {
    ask_long(hub, path, key, file, LARGEST_ANSWER, PATIENCE).await
}

async fn ask_long(
    hub: &Url,
    path: &str,
    key: Option<&str>,
    file: Option<Vec<u8>>,
    largest: usize,
    patience: Duration,
) -> Result<(StatusCode, Vec<u8>), String> {
    let own;
    let sender = if is_here(hub) {
        own = Client::builder()
            .redirect(Policy::none())
            .no_proxy()
            .user_agent(AGENT)
            .build()
            .map_err(|e| e.to_string())?;
        &own
    } else {
        client()?
    };
    let to = hub.join(path).map_err(|e| e.to_string())?;
    let mut request = match file {
        Some(file) => sender
            .post(to)
            .header(CONTENT_TYPE, "application/octet-stream")
            .body(file),
        None => sender.get(to),
    };
    if let Some(key) = key {
        request = request.bearer_auth(key);
    }
    let response = request
        .timeout(patience)
        .send()
        .await
        .map_err(|e| innermost(&e))?;
    let status = response.status();
    Ok((status, body(response, largest).await?))
}

fn read<T: DeserializeOwned>((status, bytes): (StatusCode, Vec<u8>)) -> Result<T, String> {
    if status != StatusCode::OK {
        return Err(format!("the hub answered with status {}", status.as_u16()));
    }
    serde_json::from_slice(&bytes).map_err(|e| e.to_string())
}

/// A page of the hub itself. It never sends anybody elsewhere.
fn page(hub: &Url, path: &str) -> Result<Url, String> {
    let page = hub.join(path).map_err(|e| e.to_string())?;
    if page.origin() != hub.origin() {
        return Err("the hub named a page that is not its own".into());
    }
    Ok(page)
}

fn show(page: &Url) -> Result<(), String> {
    tauri_plugin_opener::open_url(page.as_str(), None::<&str>).map_err(|e| e.to_string())
}

/// The key belongs to one hub, and is never sent to another.
fn name_of(hub: &Url) -> String {
    format!("hub {}", hub.origin().ascii_serialization())
}

#[derive(Deserialize)]
struct Answer {
    url: String,
}

async fn send(hub: &str, file: Vec<u8>) -> Result<Url, String> {
    let hub = address(hub)?;
    let answer: Answer = read(ask(&hub, "/api/v1/drafts", None, Some(file)).await?)?;
    page(&hub, &answer.url)
}

fn parts(request: &Request<'_>) -> Result<(String, Vec<u8>), String> {
    let InvokeBody::Raw(file) = request.body() else {
        return Err("there is no file".into());
    };
    let hub = request.headers().get("hub").and_then(|v| v.to_str().ok());
    Ok((hub.unwrap_or_default().to_owned(), file.clone()))
}

#[tauri::command]
pub async fn send_to_hub(request: Request<'_>) -> Result<(), String> {
    let (hub, file) = parts(&request)?;
    show(&send(&hub, file).await?)
}

/// What the app must show the hub to get its key, while the person says yes in the browser.
#[derive(Default)]
pub struct Waiting(Mutex<Option<String>>);

#[derive(Deserialize)]
struct Started {
    code: String,
    secret: String,
    url: String,
}

/// Opens the page where the person signs in, and gives back the code to compare.
#[tauri::command]
pub async fn hub_connect(waiting: State<'_, Waiting>, hub: String) -> Result<String, String> {
    let hub = address(&hub)?;
    let name = sysinfo::System::host_name().unwrap_or_default();
    let answer = ask(&hub, "/api/v1/app/start", None, Some(name.into_bytes())).await?;
    let started: Started = read(answer)?;
    let page = page(&hub, &started.url)?;
    *waiting.0.lock().unwrap_or_else(|e| e.into_inner()) = Some(started.secret);
    show(&page)?;
    Ok(started.code)
}

#[derive(Deserialize)]
struct Given {
    key: String,
}

/// Whether the person said yes. The key goes straight into the key store.
#[tauri::command]
pub async fn hub_connected(waiting: State<'_, Waiting>, hub: String) -> Result<bool, String> {
    let hub = address(&hub)?;
    let secret = waiting.0.lock().unwrap_or_else(|e| e.into_inner()).clone();
    let secret = secret.ok_or("nothing is waiting")?;
    let answer = ask(&hub, "/api/v1/app/finish", None, Some(secret.into_bytes())).await?;
    if answer.0 == StatusCode::ACCEPTED {
        return Ok(false);
    }
    let given: Given = read(answer)?;
    *waiting.0.lock().unwrap_or_else(|e| e.into_inner()) = None;
    secrets::put(&name_of(&hub), given.key).await?;
    Ok(true)
}

/// What the hub says about the person, or nothing when nobody is signed in.
#[tauri::command]
pub async fn hub_me(hub: String) -> Result<Option<serde_json::Value>, String> {
    let hub = address(&hub)?;
    let Some(key) = secrets::get(&name_of(&hub)).await? else {
        return Ok(None);
    };
    let answer = ask(&hub, "/api/v1/app/me", Some(&key), None).await?;
    if answer.0 == StatusCode::UNAUTHORIZED {
        secrets::remove(&name_of(&hub)).await?;
        return Ok(None);
    }
    read(answer).map(Some)
}

#[derive(Deserialize)]
struct Kept {
    path: String,
}

/// Puts a private copy on the hub, and gives back the path of its page.
#[tauri::command]
pub async fn hub_keep(request: Request<'_>) -> Result<String, String> {
    let (hub, file) = parts(&request)?;
    let hub = address(&hub)?;
    let key = key_for(&hub).await?;
    let kept: Kept = read(ask(&hub, "/api/v1/app/keep", Some(&key), Some(file)).await?)?;
    Ok(kept.path)
}

async fn key_for(hub: &Url) -> Result<String, String> {
    secrets::get(&name_of(hub))
        .await?
        .ok_or_else(|| "signed out".into())
}

/// Puts the old exams of a kept roadmap beside it.
#[tauri::command]
pub async fn hub_exams(request: Request<'_>) -> Result<(), String> {
    let (hub, file) = parts(&request)?;
    let hub = address(&hub)?;
    let key = key_for(&hub).await?;
    let path = "/api/v1/app/exams";
    let answer = ask_long(
        &hub,
        path,
        Some(&key),
        Some(file),
        LARGEST_ANSWER,
        LONG_PATIENCE,
    );
    read::<serde_json::Value>(answer.await?).map(|_| ())
}

/// What readers would change in the lessons of this person.
#[tauri::command]
pub async fn hub_wishes(hub: String) -> Result<serde_json::Value, String> {
    let hub = address(&hub)?;
    let key = key_for(&hub).await?;
    let path = "/api/v1/app/wishes";
    read(ask_long(&hub, path, Some(&key), None, LARGEST_LIST, PATIENCE).await?)
}

#[tauri::command]
pub async fn hub_close_wish(hub: String, id: String, how: String) -> Result<(), String> {
    let hub = address(&hub)?;
    let key = key_for(&hub).await?;
    let said = format!("{id} {how}").into_bytes();
    let answer = ask(&hub, "/api/v1/app/wishes", Some(&key), Some(said)).await?;
    read::<serde_json::Value>(answer).map(|_| ())
}

#[tauri::command]
pub fn hub_open(hub: String, path: String) -> Result<(), String> {
    show(&page(&address(&hub)?, &path)?)
}

/// Signs out here also when the hub cannot be reached.
#[tauri::command]
pub async fn hub_leave(hub: String) -> Result<(), String> {
    let hub = address(&hub)?;
    if let Some(key) = secrets::get(&name_of(&hub)).await? {
        let _ = ask(&hub, "/api/v1/app/leave", Some(&key), Some(Vec::new())).await;
    }
    secrets::remove(&name_of(&hub)).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Read, Write};

    /// Answers one request, and gives back what came in.
    fn answering(answer: &'static str) -> (String, std::thread::JoinHandle<Vec<u8>>) {
        let server = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let hub = format!("http://127.0.0.1:{}", server.local_addr().unwrap().port());
        let own = hub.clone();
        let done = std::thread::spawn(move || {
            let (mut stream, _) = server.accept().unwrap();
            let mut got = Vec::new();
            let mut part = [0; 1024];
            while !got.ends_with(b"the file") {
                let n = stream.read(&mut part).unwrap();
                got.extend_from_slice(&part[..n]);
            }
            let text = answer.replace("HUB", &own);
            let size = text.len();
            write!(
                stream,
                "HTTP/1.1 200 OK\r\ncontent-length: {size}\r\n\r\n{text}"
            )
            .unwrap();
            got
        });
        (hub, done)
    }

    #[tokio::test]
    async fn hands_over_the_file_and_learns_the_page() {
        let (hub, done) = answering(r#"{"url":"HUB/share?draft=x"}"#);
        let page = send(&hub, b"the file".to_vec()).await.unwrap();
        assert_eq!(page.as_str(), format!("{hub}/share?draft=x"));
        let got = String::from_utf8(done.join().unwrap()).unwrap();
        assert!(got.starts_with("POST /api/v1/drafts HTTP/1.1"), "{got}");
    }

    #[tokio::test]
    async fn never_opens_a_page_elsewhere() {
        let (hub, _done) = answering(r#"{"url":"https://example.org/"}"#);
        assert!(send(&hub, b"the file".to_vec()).await.is_err());
    }

    #[tokio::test]
    async fn sends_nothing_in_the_open_or_into_the_network_at_home() {
        for hub in [
            "http://example.org",
            "https://192.168.1.1",
            "https://10.0.0.1",
            "file:///c:/",
            "",
        ] {
            assert!(send(hub, b"x".to_vec()).await.is_err(), "{hub}");
        }
    }

    #[test]
    fn stays_on_the_hub_and_keeps_one_key_for_each() {
        let hub = address("https://roads.example.org").unwrap();
        assert!(page(&hub, "/kept/abc").is_ok());
        assert!(page(&hub, "//example.com/kept").is_err());
        assert!(page(&hub, "https://example.com/").is_err());
        let other = address("https://roads.example.org:8443").unwrap();
        assert_ne!(name_of(&hub), name_of(&other));
    }
}
