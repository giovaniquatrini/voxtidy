import { loadSettings } from "./settings/store";

export async function sendToGroq(audioBlob: Blob): Promise<string> {
  const cfg = loadSettings();
  if (!cfg.apiKey) throw new Error("API key ausente");

  const form = new FormData();
  form.append("file", audioBlob, "audio.webm");
  form.append("model", "whisper-large-v3-turbo");
  if (cfg.language) form.append("language", cfg.language);

  const res = await fetch(
    "https://api.groq.com/openai/v1/audio/transcriptions",
    {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.apiKey}` },
      body: form,
    }
  );
  const txt = await res.text();
  if (!res.ok) throw new Error(`Groq ${res.status}: ${txt}`);
  try {
    const data = JSON.parse(txt);
    return String(data?.text ?? "");
  } catch {
    return txt;
  }
}
