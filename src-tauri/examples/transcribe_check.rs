//! Transcribes a 16 kHz mono 16-bit WAV with the key in a data folder, to check the Groq request.
//!
//! cargo run --example transcribe_check -- <data folder> <file.wav>
use voxtidy_lib::cleanup::{Mode, clean};
use voxtidy_lib::{groq, recorder::encode_flac, settings::Store};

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
    let flac = encode_flac(&samples).unwrap();
    let client = reqwest::Client::new();
    tauri::async_runtime::block_on(async {
        let started = std::time::Instant::now();
        let raw = groq::transcribe(&client, &key, flac.clone(), Some("pt".into()))
            .await
            .unwrap();
        println!("transcribed in {} ms: {raw}", started.elapsed().as_millis());
        println!("cleaned: {}", clean(&raw, Mode::Light, true, &[]));
        println!(
            "smart: {}",
            groq::clean(&client, &key, &raw, &[]).await.unwrap()
        );
        println!(
            "wrong key: {:?}",
            groq::transcribe(&client, "wrong", flac, None)
                .await
                .unwrap_err()
        );
    });
}
