//! The overlay, which never takes the focus, and the settings window, which exists only while open.

use std::time::Duration;

use tauri::{
    AppHandle, Manager, PhysicalPosition, WebviewUrl, WebviewWindow, WebviewWindowBuilder,
};
use windows::Win32::Foundation::HWND;
use windows::Win32::UI::WindowsAndMessaging::{
    HWND_TOPMOST, SW_HIDE, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SWP_SHOWWINDOW, SetWindowPos,
    ShowWindow,
};

use crate::App;

pub const OVERLAY: &str = "overlay";
pub const SETTINGS: &str = "settings";
const MARGIN: f64 = 10.0;

pub fn create_overlay(app: &AppHandle) -> tauri::Result<()> {
    WebviewWindowBuilder::new(app, OVERLAY, WebviewUrl::App("index.html".into()))
        .title("VoxTidy")
        .inner_size(286.0, 58.0)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .resizable(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .focusable(false)
        .focused(false)
        .visible(false)
        .build()?;
    Ok(())
}

pub fn show_overlay(app: &AppHandle) {
    let Some(window) = app.get_webview_window(OVERLAY) else {
        return;
    };
    app.state::<App>().new_overlay_turn();
    place(app, &window);
    let Some(hwnd) = handle(&window) else {
        return;
    };
    // Windows can drop the overlay behind other windows, even while it is still marked as
    // topmost, so it is brought to the front each time. This never takes the focus.
    let flags = SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_SHOWWINDOW;
    let _ = unsafe { SetWindowPos(hwnd, Some(HWND_TOPMOST), 0, 0, 0, 0, flags) };
}

/// Hides the overlay unless something else has shown it in the meantime.
pub fn hide_overlay_after(app: &AppHandle, delay: Duration) {
    let turn = app.state::<App>().new_overlay_turn();
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(delay);
        let state = app.state::<App>();
        if state.overlay_turn() != turn || !state.dictation.is_idle() {
            return;
        }
        if let Some(hwnd) = app.get_webview_window(OVERLAY).as_ref().and_then(handle) {
            let _ = unsafe { ShowWindow(hwnd, SW_HIDE) };
        }
    });
}

fn handle(window: &WebviewWindow) -> Option<HWND> {
    // Tauri's handle comes from another version of the `windows` crate.
    window.hwnd().ok().map(|hwnd| HWND(hwnd.0))
}

/// Bottom right corner of the screen with the mouse, above the taskbar.
fn place(app: &AppHandle, window: &WebviewWindow) {
    let monitor = app
        .cursor_position()
        .ok()
        .and_then(|p| app.monitor_from_point(p.x, p.y).ok().flatten());
    let Some(monitor) = monitor.or_else(|| app.primary_monitor().ok().flatten()) else {
        return;
    };
    let (area, scale) = (monitor.work_area(), monitor.scale_factor());
    let x = f64::from(area.position.x) + f64::from(area.size.width) - (286.0 + MARGIN) * scale;
    let y = f64::from(area.position.y) + f64::from(area.size.height) - (58.0 + MARGIN) * scale;
    let _ = window.set_position(PhysicalPosition::new(x.round() as i32, y.round() as i32));
}

pub fn open_settings(app: &AppHandle) {
    if let Some(window) = app.get_webview_window(SETTINGS) {
        let _ = window.unminimize();
        let _ = window.set_focus();
        return;
    }
    let app = app.clone();
    // Creating a window inside an event handler can lock up on Windows.
    std::thread::spawn(move || {
        let window =
            WebviewWindowBuilder::new(&app, SETTINGS, WebviewUrl::App("settings.html".into()))
                .title("VoxTidy")
                .inner_size(700.0, 620.0)
                .decorations(false)
                .transparent(true)
                .shadow(false)
                .resizable(false)
                .center()
                .build();
        if let Err(e) = window {
            eprintln!("could not open the settings: {e}");
        }
    });
}
