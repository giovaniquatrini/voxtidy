use std::fmt::Write;
use std::time::Duration;

use reqwest::multipart::{Form, Part};
use reqwest::{Client, RequestBuilder};
use serde_json::{Value, json};

use crate::cleanup::GlossaryEntry;
use crate::message::Message;

const API: &str = "https://api.groq.com/openai/v1";
const TRANSCRIPTION_MODEL: &str = "whisper-large-v3-turbo";
const CLEANUP_MODEL: &str = "openai/gpt-oss-120b";
const CLEANUP_PROMPT: &str = "Clean a speech-to-text transcript for paste. Return only the cleaned text. \
    Keep the original language, meaning, numbers, code, names, and technical terms. \
    Remove filler words, duplicated phrases, and false starts. Do not summarize.";

pub async fn transcribe(
    client: &Client,
    key: &str,
    flac: Vec<u8>,
    language: Option<String>,
) -> Result<String, Message> {
    let file = Part::bytes(flac)
        .file_name("audio.flac")
        .mime_str("audio/flac")
        .map_err(Message::text)?;
    let mut form = Form::new()
        .part("file", file)
        .text("model", TRANSCRIPTION_MODEL);
    if let Some(language) = language {
        form = form.text("language", language);
    }
    let request = client
        .post(format!("{API}/audio/transcriptions"))
        .multipart(form);
    let data = send(
        request,
        key,
        Duration::from_secs(45),
        "transcriptionTimeout",
    )
    .await?;
    Ok(data["text"].as_str().unwrap_or_default().trim().to_owned())
}

pub async fn clean(
    client: &Client,
    key: &str,
    text: &str,
    glossary: &[GlossaryEntry],
) -> Result<String, Message> {
    let mut terms = String::new();
    for entry in glossary {
        let _ = writeln!(terms, "- {} => {}", entry.from, entry.to);
    }
    if terms.is_empty() {
        terms.push_str("- none\n");
    }
    let request = client.post(format!("{API}/chat/completions")).json(&json!({
        "model": CLEANUP_MODEL,
        "temperature": 0.1,
        "reasoning_effort": "low",
        "max_completion_tokens": 8192,
        "messages": [
            { "role": "system", "content": CLEANUP_PROMPT },
            { "role": "user", "content": format!("Glossary replacements:\n{terms}\nTranscript:\n{text}") },
        ],
    }));
    let data = send(request, key, Duration::from_secs(12), "cleanupTimeout").await?;
    match data["choices"][0]["message"]["content"]
        .as_str()
        .map(str::trim)
    {
        Some(cleaned) if !cleaned.is_empty() => Ok(cleaned.to_owned()),
        _ => Ok(text.to_owned()),
    }
}

async fn send(
    request: RequestBuilder,
    key: &str,
    limit: Duration,
    timeout: &'static str,
) -> Result<Value, Message> {
    let failed = |e: reqwest::Error| {
        if e.is_timeout() {
            Message::key(timeout)
        } else {
            Message::text(e)
        }
    };
    let response = request
        .bearer_auth(key)
        .timeout(limit)
        .send()
        .await
        .map_err(failed)?;
    let status = response.status();
    let body = response.text().await.map_err(failed)?;
    let data: Value = serde_json::from_str(&body).unwrap_or_default();
    if status.is_success() {
        return Ok(data);
    }
    let reason = data["error"]["message"].as_str().unwrap_or(&body);
    Err(Message::text(format!("Groq {}: {reason}", status.as_u16())))
}
