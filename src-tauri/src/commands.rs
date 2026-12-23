//! What the interface can ask for. They are async so none of them runs on the window thread.

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_global_shortcut::GlobalShortcutExt;

use crate::message::Message;
use crate::recorder::{Recorder, level, microphones};
use crate::settings::Settings;
use crate::{App, dictation, startup, windows};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SettingsPage {
    settings: Settings,
    api_key: String,
    microphones: Vec<String>,
    start_at_login: bool,
    hotkey_active: bool,
}

/// Called when the overlay loads and when the language changes, with the tray labels.
#[tauri::command]
pub async fn overlay_ready(
    app: AppHandle,
    open: String,
    settings: String,
    quit: String,
) -> Result<Settings, String> {
    let handle = app.clone();
    app.run_on_main_thread(move || {
        let menu = tauri::menu::MenuBuilder::new(&handle)
            .text("open", open)
            .text("settings", settings)
            .separator()
            .text("quit", quit)
            .build();
        if let (Some(tray), Ok(menu)) = (handle.tray_by_id("tray"), menu) {
            let _ = tray.set_menu(Some(menu));
        }
    })
    .map_err(|e| e.to_string())?;
    Ok(app.state::<App>().settings())
}

#[tauri::command]
pub async fn toggle_dictation(app: AppHandle) {
    dictation::toggle(&app);
}

#[tauri::command]
pub async fn open_settings(app: AppHandle) {
    windows::open_settings(&app);
}

#[tauri::command]
pub async fn load_settings(app: AppHandle, state: State<'_, App>) -> Result<SettingsPage, String> {
    let settings = state.settings();
    Ok(SettingsPage {
        api_key: state.store.api_key().unwrap_or_default(),
        microphones: microphones(),
        start_at_login: startup::enabled(),
        hotkey_active: app
            .global_shortcut()
            .is_registered(settings.hotkey.as_str()),
        settings,
    })
}

#[tauri::command]
pub async fn save_settings(
    app: AppHandle,
    state: State<'_, App>,
    settings: Settings,
    api_key: String,
    start_at_login: bool,
) -> Result<(), Message> {
    let settings = settings.sanitized();
    if api_key.trim().len() > 500 {
        return Err(Message::key("apiKeyTooLong"));
    }
    use_hotkey(&app, &state.settings().hotkey, &settings.hotkey)?;
    state.store.save_api_key(&api_key).map_err(Message::text)?;
    state.store.save(&settings).map_err(Message::text)?;
    startup::set(start_at_login).map_err(Message::text)?;
    *state.settings.lock().unwrap() = settings.clone();
    let _ = app.emit("settings-changed", settings);
    Ok(())
}

fn use_hotkey(app: &AppHandle, current: &str, new: &str) -> Result<(), Message> {
    let shortcuts = app.global_shortcut();
    if shortcuts.is_registered(new) {
        return Ok(());
    }
    // The current one stays until the new one works.
    shortcuts
        .register(new)
        .map_err(|_| Message::key("hotkeyUnavailable"))?;
    let _ = shortcuts.unregister(current);
    Ok(())
}

/// Opens a microphone to show its level, replacing the one open before.
#[tauri::command]
pub async fn preview_microphone(
    state: State<'_, App>,
    microphone: Option<String>,
) -> Result<(), String> {
    let mut preview = state.preview.lock().unwrap();
    *preview = None;
    *preview = Some(Recorder::start(microphone)?);
    Ok(())
}

#[tauri::command]
pub async fn preview_level(state: State<'_, App>) -> Result<f32, String> {
    let preview = state.preview.lock().unwrap();
    Ok(preview.as_ref().map_or(0.0, |recorder| {
        recorder.discard();
        level(recorder.take_peak())
    }))
}
