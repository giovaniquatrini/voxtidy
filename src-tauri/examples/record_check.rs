//! Records the default microphone for three seconds and prints only measurements; no audio is saved.
use std::thread::sleep;
use std::time::{Duration, Instant};
use voxtidy_lib::recorder::{Recorder, encode_flac};

fn main() {
    // With a path, writes a test tone there so another program can check the file format.
    if let Some(path) = std::env::args().nth(1) {
        let tone: Vec<i16> = (0..32000)
            .map(|i| ((f64::from(i) * 0.2).sin() * 8000.0) as i16)
            .collect();
        std::fs::write(path, encode_flac(&tone).unwrap()).unwrap();
        return;
    }
    for microphone in [None, Some("a microphone that is gone".to_owned())] {
        let clicked = Instant::now();
        let recorder = Recorder::start(microphone).unwrap();
        let opened = clicked.elapsed().as_millis();
        sleep(Duration::from_millis(1500));
        let peak = recorder.take_peak();
        let samples = recorder.stop().unwrap();
        let encoding = Instant::now();
        let flac = encode_flac(&samples).unwrap();
        println!(
            "opened in {opened} ms, {:.2} s of audio, peak {peak:.4}, FLAC {} KB (raw {} KB) in {} ms",
            samples.len() as f32 / 16000.0,
            flac.len() / 1024,
            samples.len() * 2 / 1024,
            encoding.elapsed().as_millis()
        );
    }
}
