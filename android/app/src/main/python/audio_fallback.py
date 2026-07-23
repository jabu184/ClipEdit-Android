"""
FFmpeg-based audio analysis fallback for Android.
Used when librosa is not available (avoids heavy compilation on mobile).
Provides beat detection using FFmpeg + numpy energy analysis.
"""

import os
import subprocess
import json
import numpy as np
import struct


def _extract_raw_audio(audio_path: str) -> tuple:
    """
    Extract raw mono PCM audio data using FFmpeg.
    Returns (samples_array, sample_rate).
    """
    import subprocess
    import tempfile

    # Get audio info first
    probe_cmd = [
        "ffprobe", "-v", "quiet",
        "-print_format", "json",
        "-show_streams",
        audio_path
    ]
    info = json.loads(subprocess.check_output(probe_cmd).decode())

    # Find audio stream
    sample_rate = 22050
    for stream in info.get("streams", []):
        if stream.get("codec_type") == "audio":
            sample_rate = int(stream.get("sample_rate", 22050))
            break

    # Extract raw PCM
    cmd = [
        "ffmpeg", "-y",
        "-i", audio_path,
        "-vn",
        "-acodec", "pcm_s16le",
        "-ar", str(sample_rate),
        "-ac", "1",
        "-f", "s16le",
        "-"
    ]
    proc = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
    raw_bytes = proc.stdout

    # Convert to numpy array
    samples = np.frombuffer(raw_bytes, dtype=np.int16).astype(np.float32) / 32768.0
    return samples, sample_rate


def analyze_audio_beats(audio_path: str, min_interval: float = 1.0) -> dict:
    """
    Analyze audio file to detect beat timestamps.
    Uses librosa if available, otherwise uses FFmpeg + numpy energy analysis.
    """
    try:
        # Try librosa first
        import librosa
        return _analyze_with_librosa(audio_path, min_interval)
    except ImportError:
        # Fallback to FFmpeg + numpy
        return _analyze_with_ffmpeg(audio_path, min_interval)


def _analyze_with_librosa(audio_path: str, min_interval: float = 1.0) -> dict:
    """Beat detection using librosa."""
    import librosa
    y, sr = librosa.load(audio_path, sr=22050)
    duration = float(librosa.get_duration(y=y, sr=sr))

    tempo, beat_frames = librosa.beat.beat_track(y=y, sr=sr)
    if isinstance(tempo, np.ndarray):
        tempo = float(tempo[0]) if len(tempo) > 0 else 120.0
    else:
        tempo = float(tempo)

    beat_times = librosa.frames_to_time(beat_frames, sr=sr)
    beat_times = [float(t) for t in beat_times]

    # Filter
    filtered = [0.0]
    last_beat = 0.0
    for beat in beat_times:
        if beat - last_beat >= min_interval:
            if duration - beat >= min_interval:
                filtered.append(beat)
                last_beat = beat
    if duration - filtered[-1] >= 0.5:
        filtered.append(duration)

    return {
        "duration": duration,
        "beats": filtered,
        "tempo": tempo,
        "engine": "librosa"
    }


def _analyze_with_ffmpeg(audio_path: str, min_interval: float = 1.0) -> dict:
    """
    Simplified beat detection using FFmpeg audio extraction + numpy energy analysis.
    """
    samples, sr = _extract_raw_audio(audio_path)
    duration = float(len(samples)) / sr

    # Energy-based onset detection
    # Compute energy in short windows (50ms = ~1102 samples at 22050)
    window_size = int(0.05 * sr)
    hop_size = int(0.025 * sr)  # 25ms hop

    energies = []
    for i in range(0, len(samples) - window_size, hop_size):
        window = samples[i:i + window_size]
        energy = float(np.sum(window ** 2))
        energies.append(energy)

    # Detect peaks in energy (simple onset detection)
    energies = np.array(energies)
    threshold = np.mean(energies) + 0.5 * np.std(energies)

    # Find peaks
    peaks = []
    for i in range(1, len(energies) - 1):
        if energies[i] > threshold and energies[i] > energies[i - 1] and energies[i] > energies[i + 1]:
            peak_time = i * hop_size / sr
            peaks.append(peak_time)

    # Filter by min_interval
    filtered = [0.0]
    last_beat = 0.0
    for beat in peaks:
        if beat - last_beat >= min_interval:
            if duration - beat >= min_interval:
                filtered.append(beat)
                last_beat = beat
    if duration - filtered[-1] >= 0.5:
        filtered.append(duration)

    # Estimate tempo from beat intervals
    if len(filtered) > 2:
        intervals = np.diff(filtered)
        avg_interval = float(np.mean(intervals[intervals > 0]))
        tempo = 60.0 / avg_interval if avg_interval > 0 else 120.0
    else:
        tempo = 120.0

    return {
        "duration": duration,
        "beats": filtered,
        "tempo": round(tempo, 1),
        "engine": "ffmpeg"
    }


def extract_video_audio_waveform(video_path: str) -> list:
    """
    Extract audio waveform from a video file for UI display.
    Returns a list of peak amplitudes (800 samples).
    """
    try:
        import librosa
        y, sr = librosa.load(video_path, sr=22050, duration=300)
        # Downsample to 800 points
        block_size = max(1, len(y) // 800)
        waveform = [float(np.max(np.abs(y[i:i + block_size]))) for i in range(0, len(y), block_size)]
        # Normalize
        max_val = max(waveform) if waveform else 1
        waveform = [min(1.0, w / max_val) for w in waveform]
        return waveform
    except ImportError:
        # FFmpeg fallback
        return _waveform_with_ffmpeg(video_path)


def _waveform_with_ffmpeg(video_path: str) -> list:
    """
    Extract waveform using FFmpeg's astats filter.
    """
    import tempfile

    # Get short audio segment
    cmd = [
        "ffmpeg", "-y",
        "-i", video_path,
        "-vn",
        "-acodec", "pcm_s16le",
        "-ar", "22050",
        "-ac", "1",
        "-t", "300",
        "-f", "null",
        "-"
    ]
    # Use ffmpeg's astats to get RMS per frame
    cmd = [
        "ffmpeg", "-y",
        "-i", video_path,
        "-vn",
        "-acodec", "pcm_s16le",
        "-ar", "22050",
        "-ac", "1",
        "-t", "300",
        "-f", "s16le",
        "-"
    ]
    proc = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
    raw = proc.stdout

    if len(raw) < 4:
        return [0.0]

    samples = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0

    # Downsample to 800 points
    block_size = max(1, len(samples) // 800)
    waveform = [float(np.max(np.abs(samples[i:i + block_size])))
                for i in range(0, len(samples), block_size)]

    max_val = max(waveform) if waveform else 1
    return [min(1.0, w / max_val) for w in waveform]
