//! Measures the time from the end of a recording to the text being ready to paste, for the chart
//! in the README. Prints one line per run: seconds of audio, milliseconds.
//!
//! cargo run --release --example speed_check -- <data folder> <16 kHz mono 16-bit speech.wav>
use std::time::{Duration, Instant};

use voxtidy_lib::cleanup::{Mode, clean};
use voxtidy_lib::{groq, recorder::encode_flac, settings::Store};

const RATE: usize = 16_000;

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let key = Store::at(args[1].clone().into())
        .api_key()
        .expect("no key in that folder");
    let wav = std::fs::read(&args[2]).unwrap();
    let samples: Vec<i16> = wav[44..]
        .chunks_exact(2)
        .map(|b| i16::from_le_bytes([b[0], b[1]]))
        .collect();
    tauri::async_runtime::block_on(async {
        for run in 0..5 {
            for seconds in [5, 10, 20, 30, 60, 90] {
                // Another part of the speech each time, so no answer can come from a cache.
                let spare = samples
                    .len()
                    .checked_sub(seconds * RATE)
                    .expect("speech too short");
                let audio = &samples[spare * run / 5..][..seconds * RATE];
                let started = Instant::now();
                // A new client each time: this includes connecting, like the first dictation of the day.
                let client = reqwest::Client::new();
                let flac = encode_flac(audio).unwrap();
                let raw = groq::transcribe(&client, &key, flac, Some("en".into()))
                    .await
                    .unwrap();
                let text = clean(&raw, Mode::Light, true, &[]);
                println!(
                    "{seconds} {} {}",
                    started.elapsed().as_millis(),
                    text.split(' ').count()
                );
                // Groq's free plan allows 20 requests a minute.
                std::thread::sleep(Duration::from_millis(3200));
            }
        }
    });
}
