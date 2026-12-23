//! Checks that pasted text really arrives in Notepad and in a browser page.
//! It opens its own windows and stops without typing if another window gets the focus.
//!
//! cargo run --example paste_check

use std::process::{Child, Command};
use std::thread::sleep;
use std::time::{Duration, Instant};

use voxtidy_lib::paste::{self, Target};
use windows::Win32::Foundation::{HWND, LPARAM, WPARAM};
use windows::Win32::System::DataExchange::CountClipboardFormats;
use windows::Win32::UI::Input::KeyboardAndMouse::*;
use windows::Win32::UI::WindowsAndMessaging::*;
use windows::core::{HSTRING, PCWSTR, w};

const ROUNDS: usize = 8;
const PAGE: &str = "<title>voxtidy-check:</title><meta charset=utf-8><textarea autofocus style='width:95%;height:80%' \
    oninput=\"document.title='voxtidy-check:'+encodeURIComponent(this.value);this.value=''\"></textarea>";

fn main() {
    let saved = paste::clipboard_text();
    if saved.is_err() && unsafe { CountClipboardFormats() } > 0 {
        println!("Stopped: the clipboard has something other than text, which would be lost");
        std::process::exit(2);
    }
    let folder = std::env::temp_dir().join(format!("voxtidy-check-{}", std::process::id()));
    std::fs::create_dir_all(&folder).unwrap();

    let mut ok = check_notepad(&folder);
    ok &= check_browser(&folder);

    match saved {
        Ok(text) => paste::set_clipboard(&text).unwrap(),
        Err(_) => println!("(the clipboard had no text to restore)"),
    }
    sleep(Duration::from_millis(500));
    let _ = std::fs::remove_dir_all(&folder);
    std::process::exit(if ok { 0 } else { 1 });
}

fn check_notepad(folder: &std::path::Path) -> bool {
    let file = folder.join("voxtidy-check.txt");
    std::fs::write(&file, "").unwrap();
    let mut app = Command::new("notepad.exe").arg(&file).spawn().unwrap();
    let ok = match find_window("voxtidy-check") {
        Some(window) => {
            let edit = unsafe { FindWindowExW(Some(window), None, w!("Edit"), None) }.unwrap();
            run(
                "Notepad",
                window,
                || {
                    let mut buffer = [0u16; 4096];
                    let read = unsafe {
                        SendMessageW(
                            edit,
                            WM_GETTEXT,
                            Some(WPARAM(buffer.len())),
                            Some(LPARAM(buffer.as_mut_ptr() as isize)),
                        )
                    };
                    String::from_utf16_lossy(&buffer[..read.0 as usize])
                },
                || {
                    let empty = HSTRING::new();
                    unsafe {
                        SendMessageW(
                            edit,
                            WM_SETTEXT,
                            None,
                            Some(LPARAM(empty.as_ptr() as isize)),
                        )
                    };
                },
            )
        }
        None => {
            println!("Notepad: window not found");
            false
        }
    };
    stop(&mut app);
    ok
}

fn check_browser(folder: &std::path::Path) -> bool {
    let page = folder.join("page.html");
    std::fs::write(&page, PAGE).unwrap();
    let mut app = Command::new(r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe")
        .args([
            "--no-first-run",
            "--disable-extensions",
            "--window-size=700,400",
        ])
        .arg(format!(
            "--user-data-dir={}",
            folder.join("profile").display()
        ))
        .arg(format!(
            "--app=file:///{}",
            page.display().to_string().replace('\\', "/")
        ))
        .spawn()
        .unwrap();
    let ok = match find_window("voxtidy-check:") {
        Some(window) => {
            sleep(Duration::from_millis(1500));
            run(
                "Browser",
                window,
                || decode(title(window).trim_start_matches("voxtidy-check:")),
                || {},
            )
        }
        None => {
            println!("Browser: window not found");
            false
        }
    };
    let _ = Command::new("taskkill")
        .args(["/T", "/F", "/PID", &app.id().to_string()])
        .output();
    let _ = app.wait();
    ok
}

fn run(name: &str, window: HWND, read: impl Fn() -> String, clear: impl Fn()) -> bool {
    let target = Target::from_raw(window.0 as isize);
    bring_to_front(window);
    let mut passed = 0;
    let mut times = Vec::new();
    for round in 0..ROUNDS {
        if Target::focused() != Some(target) {
            println!("{name}: stopped, another window has the focus");
            break;
        }
        let text = format!("Ditado {round}: ação, coração e você 😀");
        // Every other round, a hotkey is still held when the paste starts.
        let holder = (round % 2 == 1).then(|| {
            press(VK_LSHIFT, false);
            std::thread::spawn(|| {
                sleep(Duration::from_millis(120));
                press(VK_LSHIFT, true);
            })
        });
        let started = Instant::now();
        let result = paste::paste(&text, Some(target));
        let arrived = loop {
            if read() == text {
                break true;
            }
            if started.elapsed() > Duration::from_secs(2) {
                break false;
            }
            sleep(Duration::from_millis(3));
        };
        let took = started.elapsed().as_millis();
        if let Some(h) = holder {
            h.join().unwrap();
        }
        if arrived {
            passed += 1;
            times.push(took);
        } else {
            println!("{name} {round}: {result:?}, got {:?}", read());
        }
        clear();
        sleep(Duration::from_millis(80));
    }
    println!("{name}: {passed}/{ROUNDS} arrived, ms: {times:?}");
    passed == ROUNDS
}

fn bring_to_front(window: HWND) {
    // Windows only lets a program that just received input change the focus.
    // Ctrl in between keeps the Alt release from opening the window's menu.
    for _ in 0..10 {
        press(VK_LMENU, false);
        let _ = unsafe { SetForegroundWindow(window) };
        press(VK_LCONTROL, false);
        press(VK_LCONTROL, true);
        press(VK_LMENU, true);
        sleep(Duration::from_millis(300));
        if unsafe { GetForegroundWindow() } == window {
            return;
        }
    }
    let mut class = [0u16; 128];
    let length = unsafe { GetClassNameW(GetForegroundWindow(), &mut class) };
    println!(
        "(could not get the focus; it is on a {} window)",
        String::from_utf16_lossy(&class[..length as usize])
    );
}

fn press(vk: VIRTUAL_KEY, up: bool) {
    let flags = if up {
        KEYEVENTF_KEYUP
    } else {
        KEYBD_EVENT_FLAGS(0)
    };
    let input = INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 {
            ki: KEYBDINPUT {
                wVk: vk,
                dwFlags: flags,
                ..Default::default()
            },
        },
    };
    unsafe { SendInput(&[input], size_of::<INPUT>() as i32) };
}

fn find_window(prefix: &str) -> Option<HWND> {
    let started = Instant::now();
    while started.elapsed() < Duration::from_secs(12) {
        let mut window = None;
        while let Ok(next) = unsafe { FindWindowExW(None, window, PCWSTR::null(), PCWSTR::null()) }
        {
            if unsafe { IsWindowVisible(next) }.as_bool() && title(next).starts_with(prefix) {
                return Some(next);
            }
            window = Some(next);
        }
        sleep(Duration::from_millis(100));
    }
    None
}

fn title(window: HWND) -> String {
    let mut buffer = [0u16; 1024];
    let length = unsafe { GetWindowTextW(window, &mut buffer) };
    String::from_utf16_lossy(&buffer[..length as usize])
}

fn decode(value: &str) -> String {
    let bytes = value.as_bytes();
    let mut out = Vec::new();
    let mut i = 0;
    while i < bytes.len() {
        match (
            bytes[i],
            value
                .get(i + 1..i + 3)
                .and_then(|h| u8::from_str_radix(h, 16).ok()),
        ) {
            (b'%', Some(byte)) => {
                out.push(byte);
                i += 3;
            }
            (byte, _) => {
                out.push(byte);
                i += 1;
            }
        }
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn stop(app: &mut Child) {
    let _ = app.kill();
    let _ = app.wait();
}
