//! Hands a file to the hub, and opens the page where the person decides about it.
use crate::fetch::{AGENT, body, check, client, innermost};
use reqwest::{Client, StatusCode, Url, header::CONTENT_TYPE, redirect::Policy};
use serde::Deserialize;
use std::time::Duration;
use tauri::ipc::{InvokeBody, Request};

const LARGEST_ANSWER: usize = 10_000;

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

#[derive(Deserialize)]
struct Answer {
    url: String,
}

async fn send(hub: &str, file: Vec<u8>) -> Result<Url, String> {
    let hub = Url::parse(hub).map_err(|e| e.to_string())?;
    allowed(&hub)?;
    let own;
    let sender = if is_here(&hub) {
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
    let response = sender
        .post(hub.join("/api/v1/drafts").map_err(|e| e.to_string())?)
        .header(CONTENT_TYPE, "application/octet-stream")
        .timeout(Duration::from_secs(60))
        .body(file)
        .send()
        .await
        .map_err(|e| innermost(&e))?;
    if response.status() != StatusCode::OK {
        return Err(format!(
            "the hub answered with status {}",
            response.status().as_u16()
        ));
    }
    let bytes = body(response, LARGEST_ANSWER).await?;
    let answer: Answer = serde_json::from_slice(&bytes).map_err(|e| e.to_string())?;
    let page = Url::parse(&answer.url).map_err(|e| e.to_string())?;
    if page.origin() != hub.origin() {
        return Err("the hub named a page that is not its own".into());
    }
    Ok(page)
}

#[tauri::command]
pub async fn send_to_hub(request: Request<'_>) -> Result<(), String> {
    let InvokeBody::Raw(file) = request.body() else {
        return Err("there is no file".into());
    };
    let hub = request.headers().get("hub").and_then(|v| v.to_str().ok());
    let page = send(hub.unwrap_or_default(), file.clone()).await?;
    tauri_plugin_opener::open_url(page.as_str(), None::<&str>).map_err(|e| e.to_string())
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
}
