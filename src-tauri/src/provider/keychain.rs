use keyring::Entry;

const SERVICE_NAME: &str = "pointer";

pub fn is_available() -> bool {
    let entry = match Entry::new(SERVICE_NAME, "probe_health") {
        Ok(e) => e,
        Err(_) => return false,
    };
    match entry.delete_credential() {
        Ok(_) => true,
        Err(keyring::Error::NoEntry) => true,
        Err(keyring::Error::NoStorageAccess(_)) => false,
        Err(_) => true,
    }
}

pub fn store_key(provider_id: &str, key: &str) -> Result<(), String> {
    let entry = Entry::new(SERVICE_NAME, provider_id)
        .map_err(|e| format!("keychain init: {}", e))?;
    entry.set_password(key).map_err(|e| format!("keychain set: {}", e))
}

pub fn get_key(provider_id: &str) -> Option<String> {
    let entry = Entry::new(SERVICE_NAME, provider_id).ok()?;
    entry.get_password().ok()
}

pub fn delete_key(provider_id: &str) -> Result<(), String> {
    let entry = Entry::new(SERVICE_NAME, provider_id)
        .map_err(|e| format!("keychain init: {}", e))?;
    entry.delete_credential().map_err(|e| format!("keychain delete: {}", e))
}
