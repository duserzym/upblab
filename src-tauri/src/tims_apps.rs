//! Outbound links belong to the installed reduction apps, not UPb Lab.
#[cfg(not(target_os = "macos"))]
use tauri_plugin_opener::OpenerExt;

fn validate(link: &str) -> Result<&'static str, String> {
    let (prefix, id) = link
        .rsplit_once('/')
        .ok_or("Invalid TIMS application link")?;
    let app = match prefix {
        "filament://fraction" | "filament://batch" => "filament",
        "idtims://fraction" | "idtims://sample" | "idtims://batch" => "ID-TIMS Reduction",
        _ => return Err("Invalid TIMS application link".into()),
    };
    if id.len() != 36
        || !id.bytes().enumerate().all(|(index, byte)| {
            if [8, 13, 18, 23].contains(&index) {
                byte == b'-'
            } else {
                byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte)
            }
        })
    {
        return Err("Invalid TIMS fraction, sample or batch UUID".into());
    }
    Ok(app)
}

#[tauri::command]
pub async fn tims_reduction_launch(app: tauri::AppHandle, url: String) -> Result<(), String> {
    let name = validate(&url)?;
    // Use the platform's registered protocol handler. This app must not register
    // the filament/idtims schemes itself or intercept those apps' incoming links.
    tauri::async_runtime::spawn_blocking(move || {
        #[cfg(target_os = "macos")]
        {
            let reply = std::process::Command::new("/usr/bin/open")
                .arg(&url)
                .output()
                .map_err(|error| format!("Could not open {name}: {error}"))?;
            if !reply.status.success() {
                return Err(format!(
                    "{name} is not installed or could not be opened. Install it and try again."
                ));
            }
            let _ = app;
            Ok(())
        }
        #[cfg(not(target_os = "macos"))]
        {
            app.opener().open_url(&url, None::<&str>).map_err(|error| {
                format!("Could not open {name}. Check that it is installed: {error}")
            })
        }
    })
    .await
    .map_err(|_| "TIMS application launcher failed".to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    const ID: &str = "11111111-1111-4111-8111-111111111111";
    #[test]
    fn accepts_only_agreed_routes_without_settings_or_credentials() {
        for route in [
            "filament://fraction",
            "filament://batch",
            "idtims://fraction",
            "idtims://sample",
            "idtims://batch",
        ] {
            assert!(validate(&format!("{route}/{ID}")).is_ok());
        }
        for route in [
            "https://fraction",
            "filament://sample",
            "idtims://acquisition",
        ] {
            assert!(validate(&format!("{route}/{ID}")).is_err());
        }
        for suffix in [
            "?server=https://other.example",
            "?token=synthetic",
            "#secret",
            "/extra",
            "%2f",
            "",
        ] {
            if !suffix.is_empty() {
                assert!(validate(&format!("idtims://fraction/{ID}{suffix}")).is_err());
            }
        }
        assert!(validate("idtims://fraction/not-a-uuid").is_err());
    }
}
