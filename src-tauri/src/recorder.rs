//! Records the microphone as 16 kHz mono, the format Whisper uses, and encodes it as FLAC.

use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::mpsc::{Receiver, Sender, channel};
use std::sync::{Arc, Mutex};
use std::thread::{JoinHandle, spawn};

use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use cpal::{FromSample, SampleFormat, SizedSample};
use flacenc::component::BitRepr;
use flacenc::error::Verify;

pub const RATE: u32 = 16_000;

/// Names of the microphones that can be passed to [`Recorder::start`].
pub fn microphones() -> Vec<String> {
    cpal::default_host()
        .input_devices()
        .map(|d| d.filter_map(|d| d.name().ok()).collect())
        .unwrap_or_default()
}

/// Height of a level bar, from 0 to 1, for a peak on a -60 to 0 dB scale.
pub fn level(peak: f32) -> f32 {
    if peak <= 0.0 {
        0.0
    } else {
        (1.0 + 20.0 * peak.log10() / 60.0).clamp(0.0, 1.0)
    }
}

pub struct Recorder {
    stop: Sender<()>,
    thread: JoinHandle<()>,
    audio: Arc<Mutex<Resampler>>,
    level: Arc<AtomicU32>,
    error: Arc<Mutex<Option<String>>>,
}

impl Recorder {
    /// Starts recording. A microphone that is gone is replaced by the default one.
    pub fn start(microphone: Option<String>) -> Result<Self, String> {
        let (stop, stopped) = channel();
        let (ready, started) = channel();
        let audio = Arc::new(Mutex::new(Resampler::new(RATE)));
        let level = Arc::new(AtomicU32::new(0));
        let error = Arc::new(Mutex::new(None));
        let (a, l, e) = (audio.clone(), level.clone(), error.clone());
        // An audio stream has to stay on the thread that created it.
        let thread = spawn(move || run(microphone, &a, &l, &e, &ready, &stopped));
        started
            .recv()
            .map_err(|_| "recording thread stopped".to_owned())??;
        Ok(Self {
            stop,
            thread,
            audio,
            level,
            error,
        })
    }

    /// Loudest sample since the last call, from 0 to 1.
    pub fn take_peak(&self) -> f32 {
        f32::from_bits(self.level.swap(0, Ordering::Relaxed))
    }

    /// Forgets what was recorded so far; used when only the level matters.
    pub fn discard(&self) {
        self.audio.lock().unwrap().output.clear();
    }

    /// Stops and returns the samples, or an error if the microphone failed before any audio came.
    pub fn stop(self) -> Result<Vec<i16>, String> {
        let _ = self.stop.send(());
        let _ = self.thread.join();
        let samples = self.audio.lock().unwrap().finish();
        match self.error.lock().unwrap().take() {
            Some(e) if samples.is_empty() => Err(e),
            _ => Ok(samples),
        }
    }
}

fn run(
    microphone: Option<String>,
    audio: &Arc<Mutex<Resampler>>,
    level: &Arc<AtomicU32>,
    error: &Arc<Mutex<Option<String>>>,
    ready: &Sender<Result<(), String>>,
    stopped: &Receiver<()>,
) {
    match open(microphone, audio, level, error) {
        Ok(_stream) => {
            let _ = ready.send(Ok(()));
            let _ = stopped.recv();
        }
        Err(e) => {
            let _ = ready.send(Err(e));
        }
    }
}

fn open(
    microphone: Option<String>,
    audio: &Arc<Mutex<Resampler>>,
    level: &Arc<AtomicU32>,
    error: &Arc<Mutex<Option<String>>>,
) -> Result<cpal::Stream, String> {
    let host = cpal::default_host();
    let device = microphone
        .and_then(|name| {
            host.input_devices()
                .ok()?
                .find(|d| d.name().is_ok_and(|n| n == name))
        })
        .or_else(|| host.default_input_device())
        .ok_or("no microphone found")?;
    let config = device.default_input_config().map_err(|e| e.to_string())?;
    *audio.lock().unwrap() = Resampler::new(config.sample_rate().0);

    let (audio, level, error) = (audio.clone(), level.clone(), error.clone());
    let format = config.sample_format();
    let config = config.into();
    let stream = match format {
        SampleFormat::F32 => build::<f32>(&device, &config, audio, level, error),
        SampleFormat::I16 => build::<i16>(&device, &config, audio, level, error),
        SampleFormat::I32 => build::<i32>(&device, &config, audio, level, error),
        other => return Err(format!("unsupported microphone format: {other}")),
    }
    .map_err(|e| e.to_string())?;
    stream.play().map_err(|e| e.to_string())?;
    Ok(stream)
}

fn build<T: SizedSample>(
    device: &cpal::Device,
    config: &cpal::StreamConfig,
    audio: Arc<Mutex<Resampler>>,
    level: Arc<AtomicU32>,
    error: Arc<Mutex<Option<String>>>,
) -> Result<cpal::Stream, cpal::BuildStreamError>
where
    f32: FromSample<T>,
{
    let channels = usize::from(config.channels);
    device.build_input_stream(
        config,
        move |data: &[T], _| {
            let mut peak = f32::from_bits(level.load(Ordering::Relaxed));
            let mut audio = audio.lock().unwrap();
            for frame in data.chunks_exact(channels) {
                let mono =
                    frame.iter().map(|&s| f32::from_sample_(s)).sum::<f32>() / channels as f32;
                peak = peak.max(mono.abs());
                audio.push(mono);
            }
            level.store(peak.min(1.0).to_bits(), Ordering::Relaxed);
        },
        move |e| *error.lock().unwrap() = Some(e.to_string()),
        None,
    )
}

/// Windowed-sinc conversion to [`RATE`], done as audio arrives so long dictations stay small.
struct Resampler {
    /// Input samples per output sample.
    step: f64,
    /// Input samples on each side of the filter.
    reach: usize,
    input: Vec<f32>,
    /// Position of the next output sample in `input`.
    position: f64,
    output: Vec<i16>,
}

impl Resampler {
    const ZERO_CROSSINGS: f64 = 16.0;

    fn new(rate: u32) -> Self {
        let step = f64::from(rate) / f64::from(RATE);
        let reach = (Self::ZERO_CROSSINGS * step.max(1.0)).ceil() as usize;
        // Silence before the first sample, so the filter has something to read.
        Self {
            step,
            reach,
            input: vec![0.0; reach],
            position: reach as f64,
            output: Vec::new(),
        }
    }

    fn push(&mut self, sample: f32) {
        self.input.push(sample);
        if self.input.len() >= 8192 {
            self.convert();
        }
    }

    fn convert(&mut self) {
        // Slightly below half the output rate, so higher sounds do not fold back as noise.
        let cutoff = 0.94 / self.step.max(1.0);
        while self.position as usize + self.reach < self.input.len() {
            let center = self.position as usize;
            let sum: f64 = (center + 1 - self.reach..=center + self.reach)
                .map(|i| {
                    let x = i as f64 - self.position;
                    let window = 0.5 + 0.5 * (std::f64::consts::PI * x / self.reach as f64).cos();
                    let t = std::f64::consts::PI * x * cutoff;
                    let sinc = if t.abs() < 1e-9 { 1.0 } else { t.sin() / t };
                    f64::from(self.input[i]) * sinc * window * cutoff
                })
                .sum();
            self.output
                .push((sum * 32767.0).clamp(-32768.0, 32767.0) as i16);
            self.position += self.step;
        }
        let used = (self.position as usize + 1)
            .saturating_sub(self.reach)
            .min(self.input.len());
        self.input.drain(..used);
        self.position -= used as f64;
    }

    fn finish(&mut self) -> Vec<i16> {
        self.input.resize(self.input.len() + self.reach, 0.0);
        self.convert();
        std::mem::take(&mut self.output)
    }
}

pub fn encode_flac(samples: &[i16]) -> Result<Vec<u8>, String> {
    let config = flacenc::config::Encoder::default()
        .into_verified()
        .map_err(|(_, e)| e.to_string())?;
    let wide: Vec<i32> = samples.iter().map(|&s| s.into()).collect();
    let source = flacenc::source::MemSource::from_samples(&wide, 1, 16, RATE as usize);
    let stream = flacenc::encode_with_fixed_block_size(&config, source, config.block_size)
        .map_err(|e| format!("{e:?}"))?;
    let mut sink = flacenc::bitsink::ByteSink::new();
    stream.write(&mut sink).map_err(|e| format!("{e:?}"))?;
    Ok(sink.into_inner())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Level that a tone of 0.5 has after conversion.
    fn level_after(rate: u32, hz: f64) -> f64 {
        let mut resampler = Resampler::new(rate);
        for i in 0..rate {
            resampler.push(
                (0.5 * (std::f64::consts::TAU * hz * f64::from(i) / f64::from(rate)).sin()) as f32,
            );
        }
        let out = resampler.finish();
        assert!(
            out.len().abs_diff(RATE as usize) <= 1,
            "one second in, {} samples out",
            out.len()
        );
        let middle = &out[2000..14000];
        (middle
            .iter()
            .map(|&s| (f64::from(s) / 32767.0).powi(2))
            .sum::<f64>()
            / middle.len() as f64)
            .sqrt()
            * 2f64.sqrt()
    }

    #[test]
    fn keeps_speech_and_removes_what_16khz_cannot_hold() {
        for rate in [48_000, 44_100, 16_000] {
            assert!(
                (level_after(rate, 1_000.0) - 0.5).abs() < 0.01,
                "1 kHz at {rate}"
            );
        }
        for rate in [48_000, 44_100] {
            assert!(level_after(rate, 11_000.0) < 0.005, "11 kHz at {rate}");
        }
    }

    #[test]
    fn flac_is_smaller_than_the_samples() {
        let tone: Vec<i16> = (0..RATE)
            .map(|i| ((f64::from(i) * 0.2).sin() * 8000.0) as i16)
            .collect();
        let flac = encode_flac(&tone).unwrap();
        assert!(flac.starts_with(b"fLaC") && flac.len() < tone.len() * 2);
    }
}
