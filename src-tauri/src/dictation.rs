//! The dictation itself: record, transcribe, clean and paste, telling the overlay each step.

use std::sync::{Arc, Mutex};
use std::time::Duration;

use reqwest::Client;
use serde::Serialize;
use tauri::async_runtime::{spawn, spawn_blocking};
use tauri::{AppHandle, Emitter, Manager};

use crate::cleanup::{self, Mode};
use crate::message::Message;
use crate::paste::{self, PasteError, Target};
use crate::recorder::{Recorder, encode_flac, level};
use crate::{App, groq, windows as ui};

const MAX_UPLOAD: usize = 25 * 1024 * 1024;

#[derive(Default)]
enum Phase {
    #[default]
    Idle,
    /// Opening the microphone, or working on a finished recording.
    Busy,
    Recording(Recorder, Option<Target>),
}

#[derive(Default)]
pub struct Dictation {
    phase: Arc<Mutex<Phase>>,
    client: Client,
}

#[derive(Clone, Serialize)]
struct Status {
    state: &'static str,
    detail: Message,
}

fn show(app: &AppHandle, state: &'static str, detail: Message) {
    let _ = app.emit_to(ui::OVERLAY, "status", Status { state, detail });
}

impl Dictation {
    pub fn is_idle(&self) -> bool {
        matches!(*self.phase.lock().unwrap(), Phase::Idle)
    }

    fn set(&self, phase: Phase) {
        *self.phase.lock().unwrap() = phase;
    }
}

/// Starts or finishes a dictation. Ignored while one is being processed.
pub fn toggle(app: &AppHandle) {
    let dictation = &app.state::<App>().dictation;
    let previous = std::mem::replace(&mut *dictation.phase.lock().unwrap(), Phase::Busy);
    let app = app.clone();
    match previous {
        Phase::Idle => drop(spawn_blocking(move || start(&app))),
        Phase::Busy => {}
        Phase::Recording(recorder, target) => drop(spawn(async move {
            let result = finish(&app, recorder, target).await;
            app.state::<App>().dictation.set(Phase::Idle);
            match result {
                Ok(()) => {
                    show(&app, "done", Message::key("done"));
                    ui::hide_overlay_after(&app, Duration::from_millis(700));
                }
                Err(message) => {
                    show(&app, "error", message);
                    ui::hide_overlay_after(&app, Duration::from_secs(5));
                }
            }
        })),
    }
}

fn start(app: &AppHandle) {
    let state = app.state::<App>();
    if state.store.api_key().is_none() {
        state.dictation.set(Phase::Idle);
        ui::open_settings(app);
        return;
    }
    let target = Target::focused();
    match Recorder::start(state.settings().microphone) {
        Ok(recorder) => {
            state.dictation.set(Phase::Recording(recorder, target));
            show(app, "recording", Message::key("listening"));
            ui::show_overlay(app);
            report_level(app);
        }
        Err(error) => {
            state.dictation.set(Phase::Idle);
            show(app, "error", Message::text(error));
            ui::show_overlay(app);
            ui::hide_overlay_after(app, Duration::from_secs(5));
        }
    }
}

fn report_level(app: &AppHandle) {
    let state = app.state::<App>();
    loop {
        std::thread::sleep(Duration::from_millis(50));
        let peak = match &*state.dictation.phase.lock().unwrap() {
            Phase::Recording(recorder, _) => recorder.take_peak(),
            _ => return,
        };
        let _ = app.emit_to(ui::OVERLAY, "level", level(peak));
    }
}

async fn finish(
    app: &AppHandle,
    recorder: Recorder,
    target: Option<Target>,
) -> Result<(), Message> {
    let state = app.state::<App>();
    let settings = state.settings();
    let client = &state.dictation.client;
    show(app, "sending", Message::key("transcribingDetail"));

    let flac = spawn_blocking(move || encode_flac(&recorder.stop()?))
        .await
        .map_err(Message::text)?;
    let flac = flac.map_err(Message::text)?;
    if flac.len() > MAX_UPLOAD {
        return Err(Message::key("audioTooLarge"));
    }
    let key = state.store.api_key().ok_or(Message::key("missingApiKey"))?;
    let raw = groq::transcribe(client, &key, flac, settings.language.clone()).await?;

    let punctuate = settings.auto_punctuation;
    let mut text = cleanup::clean(&raw, settings.cleanup_mode, punctuate, &settings.glossary);
    if settings.cleanup_mode == Mode::Smart && !text.is_empty() {
        show(app, "cleaning", Message::key("cleaningDetail"));
        match groq::clean(client, &key, &text, &settings.glossary).await {
            Ok(smart) => text = cleanup::clean(&smart, Mode::Off, punctuate, &settings.glossary),
            Err(_) => drop(app.emit_to(ui::OVERLAY, "toast", Message::key("smartCleanupFallback"))),
        }
    }
    if text.is_empty() {
        return Err(Message::key("textEmpty"));
    }

    let auto = settings.auto_paste;
    show(
        app,
        "pasting",
        Message::key(if auto {
            "pastingDetail"
        } else {
            "copyingDetail"
        }),
    );
    let delay = Duration::from_millis(settings.auto_paste_delay_ms);
    spawn_blocking(move || {
        if !auto {
            return paste::set_clipboard(&text);
        }
        std::thread::sleep(delay);
        paste::paste(&text, target)
    })
    .await
    .map_err(Message::text)?
    .map_err(|e| match e {
        PasteError::Clipboard(_) => Message::text(e),
        PasteError::NoTarget | PasteError::Blocked => Message::key("pasteFailedCopied"),
    })
}
