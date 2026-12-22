//! Local cleanup of a transcript: repeated words, stutters, filler words and the user's glossary.

use std::collections::HashSet;
use std::sync::LazyLock;

use fancy_regex::{Captures, Regex, escape};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Mode {
    Off,
    Light,
    Smart,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct GlossaryEntry {
    pub from: String,
    pub to: String,
}

static FILLERS: LazyLock<[Regex; 2]> = LazyLock::new(|| {
    [
        regex(
            r"(?i)\b(tipo assim|tipo|né|ne|ah|hã|hum|entao|então|basicamente|literalmente)\b[\s,]*",
        ),
        regex(r"(?i)\b(you know|like|um|uh|erm|basically|literally)\b[\s,]*"),
    ]
});
/// What is left when a filler was the last thing before the punctuation: "legal, né?".
static LOOSE_PUNCTUATION: LazyLock<Regex> = LazyLock::new(|| regex(r"[\s,]+([.!?]+)(?=\s|$)"));
static REPEATED: LazyLock<Regex> =
    LazyLock::new(|| regex(r"(?i)\b([\p{L}\p{N}_-]+)([\s,.;:!?]+)\1\b"));
static STUTTER: LazyLock<Regex> = LazyLock::new(|| regex(r"(?i)\b(\p{L}{1,3})-\1(\p{L}{2,})\b"));

fn regex(pattern: &str) -> Regex {
    Regex::new(pattern).expect("valid pattern")
}

pub fn clean(raw: &str, mode: Mode, punctuate: bool, glossary: &[GlossaryEntry]) -> String {
    let mut text = normalize_spaces(raw);
    if mode != Mode::Off {
        text = REPEATED.replace_all(&text, "$1").into_owned();
        text = STUTTER.replace_all(&text, "$1$2").into_owned();
        for entry in sanitize_glossary(glossary) {
            text = replace_term(&text, &entry);
        }
        for pattern in FILLERS.iter() {
            text = pattern.replace_all(&text, "").into_owned();
        }
        text = LOOSE_PUNCTUATION.replace_all(&text, "$1").into_owned();
        text = normalize_spaces(&text);
    }
    if punctuate && !text.is_empty() && !text.ends_with(['.', '!', '?']) {
        text.push('.');
    }
    capitalize(&text)
}

/// Trims entries and drops incomplete or repeated ones.
pub fn sanitize_glossary(glossary: &[GlossaryEntry]) -> Vec<GlossaryEntry> {
    let mut seen = HashSet::new();
    glossary
        .iter()
        .map(|e| GlossaryEntry {
            from: normalize_spaces(&e.from),
            to: normalize_spaces(&e.to),
        })
        .filter(|e| !e.from.is_empty() && !e.to.is_empty() && seen.insert(e.from.to_lowercase()))
        .take(100)
        .collect()
}

fn normalize_spaces(text: &str) -> String {
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn replace_term(text: &str, entry: &GlossaryEntry) -> String {
    let pattern = format!(
        r"(?i)(^|[^\p{{L}}\p{{N}}_]){}(?=$|[^\p{{L}}\p{{N}}_])",
        escape(&entry.from)
    );
    match Regex::new(&pattern) {
        Ok(p) => p
            .replace_all(text, |c: &Captures| format!("{}{}", &c[1], entry.to))
            .into_owned(),
        Err(_) => text.to_owned(),
    }
}

fn capitalize(text: &str) -> String {
    let mut chars = text.chars();
    chars
        .next()
        .map(|first| first.to_uppercase().chain(chars).collect())
        .unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn glossary(from: &str, to: &str) -> Vec<GlossaryEntry> {
        vec![GlossaryEntry {
            from: from.into(),
            to: to.into(),
        }]
    }

    #[test]
    fn removes_fillers_and_repeated_words() {
        assert_eq!(
            clean(
                "tipo tipo vamos vamos revisar a API",
                Mode::Light,
                true,
                &[]
            ),
            "Vamos revisar a API."
        );
        assert_eq!(
            clean("API API deve preservar JSON", Mode::Light, true, &[]),
            "API deve preservar JSON."
        );
        assert_eq!(
            clean("vamos lá, né, amanhã", Mode::Light, true, &[]),
            "Vamos lá, amanhã."
        );
        assert_eq!(
            clean("ficou legal, né?", Mode::Light, true, &[]),
            "Ficou legal?"
        );
        assert_eq!(
            clean("abre o .env agora", Mode::Light, true, &[]),
            "Abre o .env agora."
        );
    }

    #[test]
    fn joins_stutters() {
        assert_eq!(
            clean("eu qu-quero café", Mode::Light, true, &[]),
            "Eu quero café."
        );
    }

    #[test]
    fn applies_the_glossary_to_whole_words() {
        assert_eq!(
            clean(
                "abre o grop agora",
                Mode::Light,
                true,
                &glossary("grop", "Groq")
            ),
            "Abre o Groq agora."
        );
        assert_eq!(
            clean("o grupo", Mode::Light, false, &glossary("gru", "X")),
            "O grupo"
        );
    }

    #[test]
    fn off_only_punctuates() {
        assert_eq!(
            clean("tipo grok", Mode::Off, true, &glossary("grok", "Groq")),
            "Tipo grok."
        );
    }

    #[test]
    fn glossary_keeps_the_first_of_each_term() {
        let entries = [
            glossary(" grok ", " Groq "),
            glossary("grok", "Groq API"),
            glossary("", "x"),
        ]
        .concat();
        assert_eq!(sanitize_glossary(&entries), glossary("grok", "Groq"));
    }
}
