//! Puts text on the clipboard and pastes it into the window the user is typing in.
//!
//! Sending Ctrl+V only works if the clipboard really holds the text, no other modifier is down
//! and a window of another app has the focus, so each of these is checked first.

use std::fmt;
use std::thread::sleep;
use std::time::{Duration, Instant};

use windows::Win32::Foundation::{GlobalFree, HANDLE, HGLOBAL, HWND};
use windows::Win32::System::DataExchange::{
    CloseClipboard, EmptyClipboard, GetClipboardData, OpenClipboard, SetClipboardData,
};
use windows::Win32::System::Memory::{
    GMEM_MOVEABLE, GlobalAlloc, GlobalLock, GlobalSize, GlobalUnlock,
};
use windows::Win32::System::Threading::GetCurrentProcessId;
use windows::Win32::UI::Input::KeyboardAndMouse::*;
use windows::Win32::UI::WindowsAndMessaging::{
    GetForegroundWindow, GetWindowThreadProcessId, IsWindow, SetForegroundWindow,
};

const CF_UNICODETEXT: u32 = 13;
const POLL: Duration = Duration::from_millis(5);

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PasteError {
    /// Another program kept the clipboard open; the text is not on it.
    Clipboard(String),
    /// The text is on the clipboard, but there was no window to paste into.
    NoTarget,
    /// The text is on the clipboard, but Windows refused the keystroke.
    Blocked,
}

impl fmt::Display for PasteError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Clipboard(e) => write!(f, "clipboard unavailable: {e}"),
            Self::NoTarget => f.write_str("no window to paste into"),
            Self::Blocked => f.write_str("Windows blocked the paste keystroke"),
        }
    }
}

impl std::error::Error for PasteError {}

/// A window of another app, remembered when dictation starts.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Target(isize);

impl Target {
    pub fn from_raw(handle: isize) -> Self {
        Self(handle)
    }

    /// The focused window, unless it is one of ours.
    pub fn focused() -> Option<Self> {
        let hwnd = unsafe { GetForegroundWindow() };
        let mut pid = 0;
        unsafe { GetWindowThreadProcessId(hwnd, Some(&mut pid)) };
        (!hwnd.is_invalid() && pid != unsafe { GetCurrentProcessId() })
            .then_some(Self(hwnd.0 as isize))
    }

    fn focus(self) -> bool {
        let hwnd = HWND(self.0 as *mut _);
        if !unsafe { IsWindow(Some(hwnd)) }.as_bool() {
            return false;
        }
        let _ = unsafe { SetForegroundWindow(hwnd) };
        wait_until(Duration::from_millis(300), || Self::focused() == Some(self))
    }
}

/// Copies `text` and pastes it into the focused window. `fallback` is used when no other app has
/// the focus, which can happen just after our own window hides.
pub fn paste(text: &str, fallback: Option<Target>) -> Result<(), PasteError> {
    set_clipboard(text)?;
    // The user may still be holding the dictation hotkey; Ctrl+Shift+V is not the same command.
    wait_until(Duration::from_millis(600), || held_modifiers().is_empty());
    if Target::focused().is_none() && !fallback.is_some_and(Target::focus) {
        return Err(PasteError::NoTarget);
    }
    send_ctrl_v()
}

pub fn set_clipboard(text: &str) -> Result<(), PasteError> {
    let wide: Vec<u16> = text.encode_utf16().chain([0]).collect();
    with_clipboard(|| unsafe {
        EmptyClipboard()?;
        let memory = GlobalAlloc(GMEM_MOVEABLE, wide.len() * 2)?;
        let bytes = GlobalLock(memory).cast::<u16>();
        if bytes.is_null() {
            let _ = GlobalFree(Some(memory));
            return Err(windows::core::Error::from_win32());
        }
        bytes.copy_from_nonoverlapping(wide.as_ptr(), wide.len());
        let _ = GlobalUnlock(memory);
        // On success Windows owns the memory.
        SetClipboardData(CF_UNICODETEXT, Some(HANDLE(memory.0)))
            .map(|_| ())
            .inspect_err(|_| {
                let _ = GlobalFree(Some(memory));
            })
    })
}

pub fn clipboard_text() -> Result<String, PasteError> {
    with_clipboard(|| unsafe {
        let memory = HGLOBAL(GetClipboardData(CF_UNICODETEXT)?.0);
        let data = GlobalLock(memory).cast::<u16>();
        if data.is_null() {
            return Err(windows::core::Error::from_win32());
        }
        let units = std::slice::from_raw_parts(data, GlobalSize(memory) / 2);
        let text = String::from_utf16_lossy(units.split(|&u| u == 0).next().unwrap_or_default());
        let _ = GlobalUnlock(memory);
        Ok(text)
    })
}

/// Clipboard managers and other apps open the clipboard for short moments, so opening it is retried.
fn with_clipboard<T>(action: impl FnOnce() -> windows::core::Result<T>) -> Result<T, PasteError> {
    let deadline = Instant::now() + Duration::from_secs(1);
    while let Err(e) = unsafe { OpenClipboard(None) } {
        if Instant::now() >= deadline {
            return Err(PasteError::Clipboard(e.message()));
        }
        sleep(POLL);
    }
    let result = action();
    let _ = unsafe { CloseClipboard() };
    result.map_err(|e| PasteError::Clipboard(e.message()))
}

fn held_modifiers() -> Vec<VIRTUAL_KEY> {
    [
        VK_LSHIFT,
        VK_RSHIFT,
        VK_LCONTROL,
        VK_RCONTROL,
        VK_LMENU,
        VK_RMENU,
        VK_LWIN,
        VK_RWIN,
    ]
    .into_iter()
    .filter(|key| unsafe { GetAsyncKeyState(key.0.into()) } < 0)
    .collect()
}

fn send_ctrl_v() -> Result<(), PasteError> {
    let mut inputs = vec![key(VK_LCONTROL, false)];
    // Still held after waiting: release them, or the app would get another shortcut. This comes
    // after Ctrl goes down because releasing Alt on its own opens the menu of many apps.
    inputs.extend(
        held_modifiers()
            .into_iter()
            .filter(|&vk| vk != VK_LCONTROL)
            .map(|vk| key(vk, true)),
    );
    inputs.extend([key(VK_V, false), key(VK_V, true), key(VK_LCONTROL, true)]);
    let sent = unsafe { SendInput(&inputs, size_of::<INPUT>() as i32) };
    if sent as usize == inputs.len() {
        Ok(())
    } else {
        Err(PasteError::Blocked)
    }
}

fn key(vk: VIRTUAL_KEY, up: bool) -> INPUT {
    let mut flags = KEYBD_EVENT_FLAGS(0);
    if up {
        flags |= KEYEVENTF_KEYUP;
    }
    if [VK_RCONTROL, VK_RMENU, VK_LWIN, VK_RWIN].contains(&vk) {
        flags |= KEYEVENTF_EXTENDEDKEY;
    }
    // Some apps read the scan code instead of the virtual key.
    let scan = unsafe { MapVirtualKeyW(vk.0.into(), MAPVK_VK_TO_VSC) } as u16;
    INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 {
            ki: KEYBDINPUT {
                wVk: vk,
                wScan: scan,
                dwFlags: flags,
                time: 0,
                dwExtraInfo: 0,
            },
        },
    }
}

fn wait_until(limit: Duration, mut done: impl FnMut() -> bool) -> bool {
    let deadline = Instant::now() + limit;
    while !done() {
        if Instant::now() >= deadline {
            return false;
        }
        sleep(POLL);
    }
    true
}
