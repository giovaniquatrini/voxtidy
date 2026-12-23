//! Cleans each JSON string read from stdin, to compare with other implementations.
use std::io::BufRead;
use voxtidy_lib::cleanup::{Mode, clean};

fn main() {
    for line in std::io::stdin().lock().lines() {
        let text: String = serde_json::from_str(&line.unwrap()).unwrap();
        println!(
            "{}",
            serde_json::to_string(&clean(&text, Mode::Light, true, &[])).unwrap()
        );
    }
}
