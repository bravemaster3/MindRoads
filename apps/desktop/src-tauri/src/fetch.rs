//! The network guard (SPEC 13): reads public web pages and nothing on this computer or its network.
use futures_util::StreamExt;
use reqwest::{
    Client, Response, StatusCode, Url,
    dns::{Addrs, Name, Resolve, Resolving},
    header::{ACCEPT, CONTENT_TYPE, HeaderName, LOCATION, RETRY_AFTER},
    redirect::Policy,
};
use serde::Serialize;
use std::{
    net::{IpAddr, Ipv4Addr, Ipv6Addr},
    sync::{Arc, OnceLock},
    time::Duration,
};
use ts_rs::TS;

const LARGEST: usize = 8_000_000;
const LARGEST_FILE: usize = 40_000_000;
const REDIRECTS: usize = 5;
pub(crate) const AGENT: &str = "MindroadsApp/0.0 (+https://github.com/bravemaster3/MindRoads)";

fn public_v4(a: Ipv4Addr) -> bool {
    let [x, y, z, _] = a.octets();
    !matches!(
        (x, y, z),
        (0 | 10 | 127, _, _)
            | (100, 64..=127, _)
            | (169, 254, _)
            | (172, 16..=31, _)
            | (192, 0, 0 | 2)
            | (192, 88, 99)
            | (192, 168, _)
            | (198, 18 | 19, _)
            | (198, 51, 100)
            | (203, 0, 113)
            | (224..=255, _, _)
    )
}

/// Only 2000::/3, without the ranges that carry or document other addresses.
fn public_v6(a: Ipv6Addr) -> bool {
    let s = a.segments();
    s[0] & 0xe000 == 0x2000
        && !(s[0] == 0x2001 && s[1] < 0x0200)
        && !(s[0] == 0x2001 && s[1] == 0x0db8)
        && s[0] != 0x2002
}

fn is_public(address: IpAddr) -> bool {
    match address {
        IpAddr::V4(a) => public_v4(a),
        IpAddr::V6(a) => public_v6(a),
    }
}

/// The client connects to exactly the addresses that were checked here.
struct PublicOnly;
impl Resolve for PublicOnly {
    fn resolve(&self, name: Name) -> Resolving {
        Box::pin(async move {
            let host = name.as_str().to_owned();
            let found: Vec<_> = tokio::net::lookup_host((host.as_str(), 0)).await?.collect();
            if found.is_empty() || found.iter().any(|a| !is_public(a.ip())) {
                return Err(format!("{host} is not a public address").into());
            }
            Ok(Box::new(found.into_iter()) as Addrs)
        })
    }
}

pub(crate) fn client() -> Result<&'static Client, String> {
    static CLIENT: OnceLock<Client> = OnceLock::new();
    if let Some(client) = CLIENT.get() {
        return Ok(client);
    }
    let client = Client::builder()
        .dns_resolver(Arc::new(PublicOnly))
        .redirect(Policy::none())
        .no_proxy()
        .user_agent(AGENT)
        .timeout(Duration::from_secs(20))
        .build()
        .map_err(|e| e.to_string())?;
    Ok(CLIENT.get_or_init(|| client))
}

pub(crate) fn check(url: &Url) -> Result<(), String> {
    if !matches!(url.scheme(), "http" | "https") {
        return Err("only http and https addresses can be opened".into());
    }
    if !url.username().is_empty() || url.password().is_some() {
        return Err("addresses with a login are refused".into());
    }
    let host = url.host_str().unwrap_or_default();
    // A bare number never reaches the resolver.
    match host.trim_matches(['[', ']']).parse::<IpAddr>() {
        Ok(ip) if !is_public(ip) => Err(format!("{host} is not a public address")),
        _ if host.is_empty() => Err("the address has no host".into()),
        _ => Ok(()),
    }
}

fn readable(content_type: &str) -> bool {
    let kind = content_type.split(';').next().unwrap_or_default().trim();
    [
        "text/html",
        "text/plain",
        "application/xhtml+xml",
        "application/json",
    ]
    .iter()
    .any(|k| kind.eq_ignore_ascii_case(k))
}

fn is_file(content_type: &str) -> bool {
    let kind = content_type.split(';').next().unwrap_or_default().trim();
    const OFFICE: &str = "application/vnd.openxmlformats-officedocument.";
    [
        "application/pdf",
        "application/octet-stream",
        &format!("{OFFICE}wordprocessingml.document"),
        &format!("{OFFICE}presentationml.presentation"),
    ]
    .iter()
    .any(|k| kind.eq_ignore_ascii_case(k))
}

fn decode(bytes: &[u8], content_type: &str) -> Result<String, String> {
    let label = content_type
        .split(';')
        .filter_map(|p| p.trim().split_once('='))
        .find(|(name, _)| name.eq_ignore_ascii_case("charset"))
        .map_or("utf-8", |(_, value)| value.trim_matches(['"', '\'']));
    encoding_rs::Encoding::for_label(label.as_bytes())
        .map(|e| e.decode(bytes).0.into_owned())
        .ok_or_else(|| format!("unknown text encoding {label}"))
}

#[derive(Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "../../src/generated/")]
pub struct PageAnswer {
    pub url: String,
    pub content_type: String,
    pub body: String,
}

/// Follows redirects by hand, so that every address on the way is checked.
async fn get(mut url: Url, accept: &str, wait: Duration) -> Result<(Url, Response), String> {
    for _ in 0..=REDIRECTS {
        check(&url)?;
        let response = client()?
            .get(url.clone())
            .header(ACCEPT, accept)
            .timeout(wait)
            .send()
            .await
            // The outer message only repeats the address. The reason is inside.
            .map_err(|e| innermost(&e))?;
        if response.status().is_redirection()
            && let Some(next) = header(&response, LOCATION)
        {
            url = url.join(&next).map_err(|e| e.to_string())?;
            continue;
        }
        if response.status() != StatusCode::OK {
            let wait = header(&response, RETRY_AFTER)
                .filter(|v| !v.is_empty() && v.bytes().all(|b| b.is_ascii_digit()))
                .map_or(String::new(), |v| format!(", wait {v}"));
            return Err(format!(
                "the page answered with status {}{wait}",
                response.status().as_u16()
            ));
        }
        return Ok((url, response));
    }
    Err("the page redirects too many times".into())
}

fn header(response: &Response, name: HeaderName) -> Option<String> {
    let value = response.headers().get(name)?;
    value.to_str().ok().map(str::to_owned)
}

pub(crate) async fn body(response: Response, largest: usize) -> Result<Vec<u8>, String> {
    let mut bytes = Vec::new();
    let mut stream = response.bytes_stream();
    while let Some(chunk) = stream.next().await {
        bytes.extend_from_slice(&chunk.map_err(|e| innermost(&e))?);
        if bytes.len() > largest {
            return Err("the page is too large".into());
        }
    }
    Ok(bytes)
}

#[tauri::command]
pub async fn fetch_page(url: String) -> Result<PageAnswer, String> {
    let url = Url::parse(&url).map_err(|e| e.to_string())?;
    let accept = "text/html,application/json;q=0.9,text/plain;q=0.8";
    let (url, response) = get(url, accept, Duration::from_secs(20)).await?;
    let content_type = header(&response, CONTENT_TYPE).unwrap_or_default();
    if !readable(&content_type) {
        return Err(format!("cannot read {content_type}"));
    }
    let bytes = body(response, LARGEST).await?;
    Ok(PageAnswer {
        url: url.into(),
        body: decode(&bytes, &content_type)?,
        content_type,
    })
}

/// The bytes of a PDF, Word or PowerPoint file. The page finds out what is in them.
#[tauri::command]
pub async fn fetch_file(url: String) -> Result<tauri::ipc::Response, String> {
    let url = Url::parse(&url).map_err(|e| e.to_string())?;
    let (_, response) = get(url, "*/*", Duration::from_secs(120)).await?;
    let content_type = header(&response, CONTENT_TYPE).unwrap_or_default();
    if !is_file(&content_type) {
        return Err(format!("cannot read {content_type}"));
    }
    let bytes = body(response, LARGEST_FILE).await?;
    Ok(tauri::ipc::Response::new(bytes))
}

/// Opens a page in the browser of the learner. The app itself never leaves its own pages.
#[tauri::command(async)]
pub fn open_link(url: String) -> Result<(), String> {
    let url = Url::parse(&url).map_err(|e| e.to_string())?;
    check(&url)?;
    tauri_plugin_opener::open_url(url.as_str(), None::<&str>).map_err(|e| e.to_string())
}

pub(crate) fn innermost(error: &dyn std::error::Error) -> String {
    let mut current = error;
    while let Some(source) = current.source() {
        current = source;
    }
    current.to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn knows_files_that_can_be_read() {
        assert!(is_file("application/pdf"));
        assert!(is_file("Application/PDF; qs=0.001"));
        assert!(is_file(
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        ));
        assert!(!is_file("text/html"));
        assert!(!is_file("application/x-msdownload"));
        assert!(!is_file(""));
    }

    #[test]
    fn knows_public_addresses() {
        for a in [
            "127.0.0.1",
            "10.1.2.3",
            "172.31.0.1",
            "192.168.1.1",
            "169.254.169.254",
            "100.100.1.1",
            "0.0.0.0",
            "255.255.255.255",
            "::1",
            "::",
            "fe80::1",
            "fd00::1",
            "::ffff:127.0.0.1",
            "64:ff9b::7f00:1",
            "2002:7f00:1::",
            "2001:db8::1",
            "2001::1",
        ] {
            assert!(!is_public(a.parse().unwrap()), "{a}");
        }
        for a in ["1.1.1.1", "91.198.174.192", "2606:4700:4700::1111"] {
            assert!(is_public(a.parse().unwrap()), "{a}");
        }
    }

    #[tokio::test]
    async fn refuses_everything_that_is_not_a_public_page() {
        for url in [
            "file:///etc/passwd",
            "ftp://example.org/",
            "http://127.0.0.1/",
            "http://2130706433/",
            "http://0x7f.1/",
            "http://[::1]/",
            "http://user:pass@example.org/",
        ] {
            assert!(fetch_page(url.into()).await.is_err(), "{url}");
            assert!(open_link(url.into()).is_err(), "{url}");
        }
    }

    #[tokio::test]
    async fn refuses_a_name_of_this_computer_before_connecting() {
        let server = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        server.set_nonblocking(true).unwrap();
        let port = server.local_addr().unwrap().port();
        let error = fetch_page(format!("http://localhost:{port}/"))
            .await
            .err()
            .unwrap();
        assert!(error.contains("not a public address"), "{error}");
        assert!(server.accept().is_err());
    }

    #[test]
    fn reads_the_text_encoding() {
        assert_eq!(
            decode(b"caf\xe9", "text/html; charset=ISO-8859-1").unwrap(),
            "caf\u{e9}"
        );
        assert!(decode(b"x", "text/html; charset=nonsense").is_err());
        assert!(!readable("image/png"));
    }
}
