pub mod cleanup;
mod commands;
mod dictation;
pub mod groq;
pub mod import;
pub mod message;
pub mod paste;
pub mod recorder;
pub mod settings;
mod startup;
mod windows;

use std::sync::Mutex;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Duration;

use tauri::menu::{MenuBuilder, MenuItemBuilder};
use tauri::tray::TrayIconBuilder;
use tauri::{AppHandle, Manager, RunEvent};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

use crate::dictation::Dictation;
use crate::recorder::Recorder;
use crate::settings::{Settings, Store, roaming};

pub(crate) struct App {
    store: Store,
    settings: Mutex<Settings>,
    dictation: Dictation,
    /// Microphone open in the settings window to show its level.
    preview: Mutex<Option<Recorder>>,
    overlay_turn: AtomicU64,
}

impl App {
    fn load() -> Self {
        let store = Store::locate();
        let settings = store.load().unwrap_or_else(|| first_run(&store));
        Self {
            store,
            settings: Mutex::new(settings),
            dictation: Dictation::default(),
            preview: Mutex::default(),
            overlay_turn: AtomicU64::default(),
        }
    }

    fn settings(&self) -> Settings {
        self.settings.lock().unwrap().clone()
    }

    fn new_overlay_turn(&self) -> u64 {
        self.overlay_turn.fetch_add(1, Ordering::SeqCst) + 1
    }

    fn overlay_turn(&self) -> u64 {
        self.overlay_turn.load(Ordering::SeqCst)
    }
}

/// Brings the settings and key over from VoxTidy 1.x, if it was used on this computer.
fn first_run(store: &Store) -> Settings {
    let old = roaming().join("VoxTidy");
    if store.api_key().is_none()
        && let Some(key) = import::api_key(&old)
    {
        let _ = store.save_api_key(&key);
    }
    let settings = import::settings(&old).unwrap_or_default();
    let _ = store.save(&settings);
    settings
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            windows::open_settings(app)
        }))
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _, event| {
                    if event.state() == ShortcutState::Pressed {
                        dictation::toggle(app);
                    }
                })
                .build(),
        )
        .invoke_handler(tauri::generate_handler![
            commands::overlay_ready,
            commands::toggle_dictation,
            commands::open_settings,
            commands::load_settings,
            commands::save_settings,
            commands::preview_microphone,
            commands::preview_level,
        ])
        .setup(|app| {
            app.manage(App::load());
            let app = app.handle();
            windows::create_overlay(app)?;
            create_tray(app)?;
            let hotkey = app.state::<App>().settings().hotkey;
            if app.global_shortcut().register(hotkey.as_str()).is_err() {
                // Shown in the settings, where another one can be chosen.
                windows::open_settings(app);
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() == windows::SETTINGS && matches!(event, tauri::WindowEvent::Destroyed)
            {
                window.state::<App>().preview.lock().unwrap().take();
            }
        })
        .build(tauri::generate_context!())
        .expect("could not start VoxTidy")
        .run(|_, event| {
            // The app lives in the tray; only its Quit item closes it.
            if let RunEvent::ExitRequested {
                api, code: None, ..
            } = event
            {
                api.prevent_exit();
            }
        });
}

/// Labels are set by the interface, which has the translations.
fn create_tray(app: &AppHandle) -> tauri::Result<()> {
    let item = |id: &str, text: &str| MenuItemBuilder::with_id(id, text).build(app);
    let menu = MenuBuilder::new(app)
        .items(&[&item("open", "Open")?, &item("settings", "Settings")?])
        .separator()
        .item(&item("quit", "Quit")?)
        .build()?;
    TrayIconBuilder::with_id("tray")
        .icon(app.default_window_icon().expect("bundled icon").clone())
        .tooltip("VoxTidy")
        .menu(&menu)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open" => {
                windows::show_overlay(app);
                windows::hide_overlay_after(app, Duration::from_secs(5));
            }
            "settings" => windows::open_settings(app),
            "quit" => app.exit(0),
            _ => {}
        })
        .build(app)?;
    Ok(())
}
