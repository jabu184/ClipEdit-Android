"""
Audio analysis module - Android APK version
Uses librosa when available, falls back to FFmpeg + numpy energy analysis
"""

import os
import numpy as np

try:
    import librosa
    HAS_LIBROSA = True
except ImportError:
    HAS_LIBROSA = False


def analyze_audio_beats(audio_path: str, min_interval: float = 1.0) -> dict:
    """
    Analyzes an audio file to detect beat timestamps.
    Uses librosa if available, otherwise FFmpeg + numpy.
    """
    if not os.path.exists(audio_path):
        raise FileNotFoundError(f"Audio file not found: {audio_path}")

    if HAS_LIBROSA:
        return _analyze_librosa(audio_path, min_interval)
    else:
        from audio_fallback import analyze_audio_beats as _ffmpeg_analyze
        return _ffmpeg_analyze(audio_path, min_interval)


def _analyze_librosa(audio_path: str, min_interval: float = 1.0) -> dict:
    """Beat detection using librosa."""
    print(f"Loading audio file: {audio_path}...")
    y, sr = librosa.load(audio_path, sr=22050)
    duration = float(librosa.get_duration(y=y, sr=sr))

    print("Detecting beat positions...")
    tempo, beat_frames = librosa.beat.beat_track(y=y, sr=sr)

    if isinstance(tempo, np.ndarray):
        tempo = float(tempo[0]) if len(tempo) > 0 else 120.0
    else:
        tempo = float(tempo)

    beat_times = librosa.frames_to_time(beat_frames, sr=sr)
    beat_times = [float(t) for t in beat_times]

    print(f"Detected {len(beat_times)} raw beats. Filtering with min_interval = {min_interval}s...")

    filtered_beats = [0.0]
    last_beat = 0.0
    for beat in beat_times:
        if beat - last_beat >= min_interval:
            if beat < duration - min_interval:
                filtered_beats.append(beat)
                last_beat = beat

    if duration - filtered_beats[-1] >= 0.5:
        filtered_beats.append(duration)

    return {
        "duration": duration,
        "beats": filtered_beats,
        "tempo": float(tempo),
        "engine": "librosa"
    }


def extract_video_audio_waveform(video_path: str) -> list:
    """
    Extract waveform from video for UI display.
    Returns a list of ~800 normalized peak amplitudes.
    """
    if HAS_LIBROSA:
        return _waveform_librosa(video_path)
    else:
        from audio_fallback import extract_video_audio_waveform as _ffmpeg_waveform
        return _ffmpeg_waveform(video_path)


def _waveform_librosa(video_path: str) -> list:
    """Extract waveform using librosa."""
    y, sr = librosa.load(video_path, sr=22050, duration=300)
    block_size = max(1, len(y) // 800)
    waveform = [float(np.max(np.abs(y[i:i + block_size])))
                for i in range(0, len(y), block_size)]
    max_val = max(waveform) if waveform else 1
    return [min(1.0, w / max_val) for w in waveform]
