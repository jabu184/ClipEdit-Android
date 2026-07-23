import librosa
import numpy as np
import os

def analyze_audio_beats(audio_path: str, min_interval: float = 1.0) -> dict:
    """
    Analyzes an audio file to detect beat timestamps and filters them 
    to ensure that no two cuts are closer than min_interval seconds.
    
    Returns a dictionary containing:
        - duration: float, total duration of the audio in seconds.
        - beats: list of float, filtered beat timestamps starting at 0.0 and ending near duration.
        - tempo: float, estimated tempo in beats per minute (BPM).
    """
    if not os.path.exists(audio_path):
        raise FileNotFoundError(f"Audio file not found: {audio_path}")
        
    print(f"Loading audio file: {audio_path}...")
    # Load audio (resample to 22050Hz for faster processing)
    y, sr = librosa.load(audio_path, sr=22050)
    duration = float(librosa.get_duration(y=y, sr=sr))
    
    print("Detecting beat positions...")
    tempo, beat_frames = librosa.beat.beat_track(y=y, sr=sr)
    
    # Convert tempo to float
    if isinstance(tempo, np.ndarray):
        tempo = float(tempo[0]) if len(tempo) > 0 else 120.0
    else:
        tempo = float(tempo)
        
    # Convert frames to time
    beat_times = librosa.frames_to_time(beat_frames, sr=sr)
    beat_times = [float(t) for t in beat_times]
    
    print(f"Detected {len(beat_times)} raw beats. Filtering with min_interval = {min_interval}s...")
    
    # Filter beats to ensure min_interval
    filtered_beats = [0.0]  # Start the timeline at 0.0
    
    last_beat = 0.0
    for beat in beat_times:
        if beat - last_beat >= min_interval:
            # Check that it's also not too close to the end of the song
            if duration - beat >= min_interval:
                filtered_beats.append(beat)
                last_beat = beat
                
    # Append the final duration as the last boundary
    if duration - filtered_beats[-1] >= min_interval:
        filtered_beats.append(duration)
    else:
        filtered_beats[-1] = duration
        
    print(f"Filtered to {len(filtered_beats)} cut positions (including start/end).")
    
    # Downsample to get waveform visualization data (envelope)
    # We downsample the absolute values of the audio array 'y' to exactly 800 peak chunks.
    num_peaks = 800
    hop = max(1, len(y) // num_peaks)
    waveform = []
    for i in range(0, len(y), hop):
        chunk = y[i:i+hop]
        if len(chunk) > 0:
            peak = float(np.max(np.abs(chunk)))
            waveform.append(peak)
            
    # Normalize peaks to [0.0, 1.0] for easy rendering
    max_peak = max(waveform) if waveform else 1.0
    if max_peak > 0:
        waveform = [float(np.round(p / max_peak, 3)) for p in waveform]
        
    return {
        "duration": duration,
        "tempo": tempo,
        "beats": filtered_beats,
        "waveform": waveform
    }

def extract_video_audio_waveform(video_path: str) -> list:
    """
    Extracts audio waveform envelope (800 peaks) directly from an MP4 video file.
    """
    try:
        print(f"Extracting video audio waveform from: {video_path}...")
        y, sr = librosa.load(video_path, sr=22050, mono=True)
        if len(y) == 0:
            return []
        num_peaks = 800
        hop = max(1, len(y) // num_peaks)
        waveform = []
        for i in range(0, len(y), hop):
            chunk = y[i:i+hop]
            if len(chunk) > 0:
                peak = float(np.max(np.abs(chunk)))
                waveform.append(peak)
        max_peak = max(waveform) if waveform else 1.0
        if max_peak > 0:
            waveform = [float(np.round(p / max_peak, 3)) for p in waveform]
        return waveform
    except Exception as e:
        print(f"Warning: Could not extract video audio waveform: {e}")
        return []

if __name__ == "__main__":
    # Small test runner
    import sys
    if len(sys.argv) > 1:
        res = analyze_audio_beats(sys.argv[1])
        print(f"Tempo: {res['tempo']:.2f} BPM")
        print(f"Duration: {res['duration']:.2f}s")
        print("First 10 beat boundaries:", res['beats'][:10])
