use serde::Serialize;

/// Something to tell the user. The interface translates `key`; `text` is shown as it is.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
pub struct Message {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub key: Option<&'static str>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub text: Option<String>,
}

impl Message {
    pub fn key(key: &'static str) -> Self {
        Self {
            key: Some(key),
            text: None,
        }
    }

    pub fn text(text: impl ToString) -> Self {
        Self {
            key: None,
            text: Some(text.to_string()),
        }
    }
}
