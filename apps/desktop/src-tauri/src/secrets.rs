//! Small secrets in the key store of the system. The page never gets to see one.
use keyring_core::{Entry, Error};
use std::sync::OnceLock;

const SERVICE: &str = "io.github.bravemaster3.mindroads";

fn ready() -> Result<(), String> {
    static DONE: OnceLock<Result<(), String>> = OnceLock::new();
    DONE.get_or_init(|| {
        #[cfg(windows)]
        let store = windows_native_keyring_store::Store::new();
        #[cfg(target_os = "macos")]
        let store = apple_native_keyring_store::keychain::Store::new();
        #[cfg(target_os = "linux")]
        let store = zbus_secret_service_keyring_store::Store::new();
        store
            .map(|s| keyring_core::set_default_store(s))
            .map_err(|e| e.to_string())
    })
    .clone()
}

/// The key store may ask the person something, so it never blocks the window.
async fn with<T: Send + 'static>(
    name: &str,
    act: impl FnOnce(Entry) -> Result<T, Error> + Send + 'static,
) -> Result<T, String> {
    let name = name.to_owned();
    tauri::async_runtime::spawn_blocking(move || {
        ready()?;
        Entry::new(SERVICE, &name)
            .and_then(act)
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

pub async fn put(name: &str, secret: String) -> Result<(), String> {
    with(name, move |entry| entry.set_password(&secret)).await
}

pub async fn get(name: &str) -> Result<Option<String>, String> {
    with(name, |entry| match entry.get_password() {
        Ok(secret) => Ok(Some(secret)),
        Err(Error::NoEntry) => Ok(None),
        Err(e) => Err(e),
    })
    .await
}

pub async fn remove(name: &str) -> Result<(), String> {
    with(name, |entry| match entry.delete_credential() {
        Ok(()) | Err(Error::NoEntry) => Ok(()),
        Err(e) => Err(e),
    })
    .await
}

#[cfg(all(test, windows))]
mod tests {
    #[tokio::test]
    async fn keeps_a_secret_and_forgets_it() {
        let name = format!("test {}", std::process::id());
        assert_eq!(super::get(&name).await.unwrap(), None);
        super::put(&name, "one".into()).await.unwrap();
        super::put(&name, "two".into()).await.unwrap();
        assert_eq!(super::get(&name).await.unwrap().as_deref(), Some("two"));
        super::remove(&name).await.unwrap();
        super::remove(&name).await.unwrap();
        assert_eq!(super::get(&name).await.unwrap(), None);
    }
}
