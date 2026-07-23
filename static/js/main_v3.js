/* Custom Glassmorphism App Dialog Modal System Override */
function showCustomAlert(message, title = 'ClipEdit Message') {
    return new Promise((resolve) => {
        const modal = document.getElementById('custom-app-dialog-modal');
        const titleEl = document.getElementById('custom-dialog-title');
        const msgEl = document.getElementById('custom-dialog-message');
        const inputContainer = document.getElementById('custom-dialog-input-container');
        const cancelBtn = document.getElementById('custom-dialog-cancel-btn');
        const confirmBtn = document.getElementById('custom-dialog-confirm-btn');

        if (!modal) {
            console.log("Alert:", message);
            resolve(true);
            return;
        }

        titleEl.innerText = title;
        msgEl.innerText = message;
        inputContainer.classList.add('hidden');
        cancelBtn.classList.add('hidden');
        confirmBtn.innerText = 'OK';

        modal.classList.remove('hidden');

        const handleConfirm = () => {
            modal.classList.add('hidden');
            confirmBtn.removeEventListener('click', handleConfirm);
            resolve(true);
        };
        confirmBtn.addEventListener('click', handleConfirm);
    });
}

function showCustomConfirm(message, title = 'ClipEdit Confirmation') {
    return new Promise((resolve) => {
        const modal = document.getElementById('custom-app-dialog-modal');
        const titleEl = document.getElementById('custom-dialog-title');
        const msgEl = document.getElementById('custom-dialog-message');
        const inputContainer = document.getElementById('custom-dialog-input-container');
        const cancelBtn = document.getElementById('custom-dialog-cancel-btn');
        const confirmBtn = document.getElementById('custom-dialog-confirm-btn');

        if (!modal) {
            resolve(true);
            return;
        }

        titleEl.innerText = title;
        msgEl.innerText = message;
        inputContainer.classList.add('hidden');
        cancelBtn.classList.remove('hidden');
        cancelBtn.innerText = 'Cancel';
        confirmBtn.innerText = 'Confirm';

        modal.classList.remove('hidden');

        const handleConfirm = () => {
            modal.classList.add('hidden');
            cleanup();
            resolve(true);
        };
        const handleCancel = () => {
            modal.classList.add('hidden');
            cleanup();
            resolve(false);
        };
        const cleanup = () => {
            confirmBtn.removeEventListener('click', handleConfirm);
            cancelBtn.removeEventListener('click', handleCancel);
        };

        confirmBtn.addEventListener('click', handleConfirm);
        cancelBtn.addEventListener('click', handleCancel);
    });
}

function showCustomPrompt(message, title = 'ClipEdit Prompt', defaultValue = '') {
    return new Promise((resolve) => {
        const modal = document.getElementById('custom-app-dialog-modal');
        const titleEl = document.getElementById('custom-dialog-title');
        const msgEl = document.getElementById('custom-dialog-message');
        const inputContainer = document.getElementById('custom-dialog-input-container');
        const inputEl = document.getElementById('custom-dialog-input');
        const cancelBtn = document.getElementById('custom-dialog-cancel-btn');
        const confirmBtn = document.getElementById('custom-dialog-confirm-btn');

        if (!modal) {
            resolve(prompt(message, defaultValue));
            return;
        }

        titleEl.innerText = title;
        msgEl.innerText = message;
        inputContainer.classList.remove('hidden');
        if (inputEl) {
            inputEl.value = defaultValue;
        }
        cancelBtn.classList.remove('hidden');
        cancelBtn.innerText = 'Cancel';
        confirmBtn.innerText = 'Save';

        modal.classList.remove('hidden');

        const handleConfirm = () => {
            modal.classList.add('hidden');
            cleanup();
            resolve(inputEl ? inputEl.value : defaultValue);
        };
        const handleCancel = () => {
            modal.classList.add('hidden');
            cleanup();
            resolve(null);
        };
        const cleanup = () => {
            confirmBtn.removeEventListener('click', handleConfirm);
            cancelBtn.removeEventListener('click', handleCancel);
        };

        confirmBtn.addEventListener('click', handleConfirm);
        cancelBtn.addEventListener('click', handleCancel);
    });
}

// Global Application State
let appState = {
    videoFile: null,
    audioFile: null,
    jsonFile: null, // Optional custom Moments JSON
    sessionId: null,
    videoFilename: null,
    audioFilename: null,
    previewFilename: null,
    beats: [],
    clips: [],
    waveform: [],
    tempo: 120,
    audioDuration: 0,
    strategy: 'full', // 'full' or 'premium'
    soundBlend: 50,
    manualExclusions: new Set(),
    manualInclusions: new Set(),
    generatedResults: {} // Cache: { full: {...}, premium: {...} }
};

// Checklist configuration
const checklistItems = {
    analyze: [
        { key: 'upload', text: 'Uploading media files' },
        { key: 'transcode', text: 'Preparing web-compatible video preview' },
        { key: 'audio', text: 'Beat-tracking background music' },
        { key: 'cuts', text: 'Detecting video scene cuts' },
        { key: 'quality', text: 'Evaluating visual details' },
        { key: 'ai', text: 'Generating AI descriptions' }
    ],
    analyzeJson: [
        { key: 'upload', text: 'Uploading media files' },
        { key: 'transcode', text: 'Preparing web-compatible video preview' },
        { key: 'audio', text: 'Beat-tracking background music' },
        { key: 'cuts', text: 'Importing pre-analyzed AI moments JSON' }
    ],
    generate: [
        { key: 'align', text: 'Aligning clips to beat slots' },
        { key: 'ffmpeg', text: 'Compiling highlights video (FFmpeg)' },
        { key: 'fade', text: 'Applying audio & video fades' }
    ],
    moments_generate: [
        { key: 'detect_cuts', text: 'Detecting scene cuts locally' },
        { key: 'slice_video', text: 'Slicing sub-clips with FFmpeg' },
        { key: 'gemini_upload', text: 'Uploading segments to Gemini API' },
        { key: 'gemini_describe', text: 'Running Gemini Flash Scene Analysis' }
    ]
};

// Polling interval reference
let pollInterval = null;

// DOM Elements
const videoZone = document.getElementById('video-zone');
const videoInput = document.getElementById('video-input');
const videoText = document.getElementById('video-text');
const videoInfo = document.getElementById('video-info');

const musicZone = document.getElementById('music-zone');
const musicInput = document.getElementById('music-input');
const musicText = document.getElementById('music-text');
const musicInfo = document.getElementById('music-info');

const jsonZone = document.getElementById('json-zone');
const jsonInput = document.getElementById('json-input');
const jsonText = document.getElementById('json-text');
const jsonInfo = document.getElementById('json-info');

const apiKeyInput = document.getElementById('api-key-input');
const fadeDurationInput = document.getElementById('fade-duration');
const fadeDurationVal = document.getElementById('fade-duration-val');
const apiDelayInput = document.getElementById('api-delay-slider');
const apiDelayVal = document.getElementById('api-delay-val');
const modelSelect = document.getElementById('model-select');
const soundBlendSlider = document.getElementById('sound-blend-slider');
const soundBlendVal = document.getElementById('sound-blend-val');

const momentsSplitModal = document.getElementById('moments-split-modal');
const momentsSplitList = document.getElementById('moments-split-list');
const momentsSplitTotal = document.getElementById('moments-split-total');
const momentsSplitSelected = document.getElementById('moments-split-selected');
const momentsSplitEstTime = document.getElementById('moments-split-est-time');
const momentsSplitCancelBtn = document.getElementById('moments-split-cancel-btn');
const momentsSplitProceedBtn = document.getElementById('moments-split-proceed-btn');
const momentsSplitPlayer = document.getElementById('moments-split-player');
const momentsSplitPlayingTitle = document.getElementById('moments-split-playing-title');

const analyzeBtn = document.getElementById('analyze-btn');
const generateBtn = document.getElementById('generate-btn');
const downloadLink = document.getElementById('download-link');

const timelinePanel = document.getElementById('timeline-panel');
const clipTrack = document.getElementById('clip-track');
const beatTrack = document.getElementById('beat-track');
const editTrackSection = document.getElementById('edit-track-section');
const editTrack = document.getElementById('edit-track');
const timelineStats = document.getElementById('timeline-stats');
const envStatus = document.getElementById('env-status');

const playerPlaceholder = document.getElementById('player-placeholder');
const previewPlayer = document.getElementById('preview-player');

const loadingOverlay = document.getElementById('loading-overlay');
const loaderStatus = document.getElementById('loader-status');
const loaderSubstatus = document.getElementById('loader-substatus');
const loaderChecklist = document.getElementById('loader-checklist');
const progressBarFill = document.getElementById('progress-bar-fill');
const progressPercentage = document.getElementById('progress-percentage');

const stratFullBtn = document.getElementById('strat-full');
const stratPremiumBtn = document.getElementById('strat-premium');

function handleSingleVideoFile(file) {
    appState.videoFile = file;
    videoText.innerText = 'Video Selected';
    videoInfo.innerText = `${file.name} (${formatBytes(file.size)})`;
    videoInfo.style.display = 'block';

    // Instant client-side Web Audio API Video Waveform Extraction
    extractVideoWaveform(file);

    // Create local object URL for preview player
    if (appState.videoObjectUrl) {
        URL.revokeObjectURL(appState.videoObjectUrl);
    }
    appState.videoObjectUrl = URL.createObjectURL(file);
    previewPlayer.src = appState.videoObjectUrl;
    previewPlayer.load();
    // Reveal timeline panel
    if (timelinePanel) timelinePanel.classList.remove('hidden');
    renderTimeline();

    validateReadyToAnalyze();
}

let currentMultiClipSeries = [];

function handleMultiVideoFiles(files) {
    if (!appState.sessionId) {
        appState.sessionId = `session_${Date.now()}`;
    }

    currentMultiClipSeries = [];

    files.forEach(file => {
        const url = URL.createObjectURL(file);
        currentMultiClipSeries.push({
            file: file,
            name: file.name,
            url: url,
            duration: 0
        });
    });

    openMultiClipStitchModal();
}

function openMultiClipStitchModal() {
    const modal = document.getElementById('multi-clip-stitch-modal');
    if (!modal) return;
    renderMultiClipSeriesList();
    modal.classList.remove('hidden');

    if (currentMultiClipSeries.length > 0) {
        const player = document.getElementById('multi-clip-preview-player');
        const titleEl = document.getElementById('multi-clip-playing-title');
        const firstItem = currentMultiClipSeries[0];
        if (player) {
            player.src = firstItem.url;
            player.load();
            player.play().catch(e => console.log('Autoplay info:', e));
        }
        if (titleEl) {
            titleEl.innerText = `Playing Clip #1: ${firstItem.name}`;
        }
    }
}

function renderMultiClipSeriesList() {
    const listEl = document.getElementById('multi-clip-series-list');
    const totalCountEl = document.getElementById('multi-clip-total-count');
    const totalDurEl = document.getElementById('multi-clip-total-dur');
    const player = document.getElementById('multi-clip-preview-player');
    const titleEl = document.getElementById('multi-clip-playing-title');

    if (!listEl) return;
    listEl.innerHTML = '';

    let totalDur = 0;
    currentMultiClipSeries.forEach((item, idx) => {
        totalDur += (item.duration || 0);

        const card = document.createElement('div');
        card.style.display = 'flex';
        card.style.alignItems = 'center';
        card.style.justifyContent = 'space-between';
        card.style.padding = '8px 12px';
        card.style.background = 'rgba(255,255,255,0.03)';
        card.style.border = '1px solid rgba(255,255,255,0.08)';
        card.style.borderRadius = '6px';
        card.style.cursor = 'pointer';

        card.innerHTML = `
            <div style="display:flex; align-items:center; gap:8px;">
                <span style="font-weight:700; color:var(--accent-pink); font-size:11px;">#${idx + 1}</span>
                <span style="font-size:11px; color:#fff; max-width:180px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${item.name}</span>
                <span style="font-size:10px; color:var(--text-secondary);" id="clip-dur-${idx}">(${item.duration ? item.duration.toFixed(1) : '...'}s)</span>
            </div>
            <div style="display:flex; gap:6px;">
                <button class="btn btn-secondary move-up-btn" style="padding:2px 6px; font-size:10px; height:24px;" ${idx === 0 ? 'disabled' : ''}>⬆️</button>
                <button class="btn btn-secondary move-down-btn" style="padding:2px 6px; font-size:10px; height:24px;" ${idx === currentMultiClipSeries.length - 1 ? 'disabled' : ''}>⬇️</button>
                <button class="btn btn-secondary remove-clip-btn" style="padding:2px 6px; font-size:10px; height:24px; color:#ef4444;">🗑️</button>
            </div>
        `;

        if (!item.duration) {
            const tempVid = document.createElement('video');
            tempVid.src = item.url;
            tempVid.onloadedmetadata = () => {
                item.duration = tempVid.duration;
                const durSpan = document.getElementById(`clip-dur-${idx}`);
                if (durSpan) durSpan.innerText = `(${item.duration.toFixed(1)}s)`;
                let newTotal = 0;
                currentMultiClipSeries.forEach(c => newTotal += (c.duration || 0));
                if (totalDurEl) totalDurEl.innerText = `${newTotal.toFixed(1)}s`;
            };
        }

        card.addEventListener('click', (e) => {
            if (e.target.closest('button')) return;
            if (player) {
                player.src = item.url;
                player.load();
                player.play().catch(e => console.log('Autoplay info:', e));
            }
            if (titleEl) {
                titleEl.innerText = `Playing Clip #${idx + 1}: ${item.name}`;
            }
        });

        card.querySelector('.move-up-btn')?.addEventListener('click', () => {
            if (idx > 0) {
                const temp = currentMultiClipSeries[idx];
                currentMultiClipSeries[idx] = currentMultiClipSeries[idx - 1];
                currentMultiClipSeries[idx - 1] = temp;
                renderMultiClipSeriesList();
            }
        });

        card.querySelector('.move-down-btn')?.addEventListener('click', () => {
            if (idx < currentMultiClipSeries.length - 1) {
                const temp = currentMultiClipSeries[idx];
                currentMultiClipSeries[idx] = currentMultiClipSeries[idx + 1];
                currentMultiClipSeries[idx + 1] = temp;
                renderMultiClipSeriesList();
            }
        });

        card.querySelector('.remove-clip-btn')?.addEventListener('click', () => {
            currentMultiClipSeries.splice(idx, 1);
            renderMultiClipSeriesList();
        });

        listEl.appendChild(card);
    });

    if (totalCountEl) totalCountEl.innerText = `${currentMultiClipSeries.length}`;
    if (totalDurEl) totalDurEl.innerText = `${totalDur.toFixed(1)}s`;
}

// Bind Add More Clips button
const addMoreBtn = document.getElementById('multi-clip-add-more-btn');
const addMoreInput = document.getElementById('multi-clip-add-more-input');
if (addMoreBtn && addMoreInput) {
    addMoreBtn.addEventListener('click', () => addMoreInput.click());
    addMoreInput.addEventListener('change', (e) => {
        if (e.target.files.length > 0) {
            Array.from(e.target.files).forEach(file => {
                currentMultiClipSeries.push({
                    file: file,
                    name: file.name,
                    url: URL.createObjectURL(file),
                    duration: 0
                });
            });
            renderMultiClipSeriesList();
        }
    });
}

// Bind Multi-Clip Modal Buttons
document.getElementById('multi-clip-cancel-btn')?.addEventListener('click', () => {
    document.getElementById('multi-clip-stitch-modal')?.classList.add('hidden');
});

document.getElementById('multi-clip-stitch-btn')?.addEventListener('click', async () => {
    if (currentMultiClipSeries.length === 0) {
        showCustomAlert('No video clips in sequence to stitch.', 'Notice');
        return;
    }

    if (!appState.sessionId) {
        appState.sessionId = `session_${Date.now()}`;
    }

    document.getElementById('multi-clip-stitch-modal')?.classList.add('hidden');
    showLoader('Uploading & stitching video clip series into Master Full-Res + 480p Preview...');

    try {
        const formData = new FormData();
        formData.append('session_id', appState.sessionId);
        currentMultiClipSeries.forEach(c => formData.append('videos', c.file));

        const res = await fetch('/api/upload_and_stitch_series', {
            method: 'POST',
            body: formData
        });

        if (!res.ok) {
            const errData = await res.json().catch(() => ({}));
            throw new Error(errData.detail || `Stitching failed with status ${res.status}`);
        }

        const data = await res.json();
        hideLoader();

        if (data.success) {
            appState.videoFilename = data.video_filename;
            appState.previewFilename = data.preview_filename;
            appState.videoWaveform = data.video_waveform || [];
            appState.videoObjectUrl = null;
            appState.videoFile = { name: 'Stitched_Series_Master.mp4', size: 0 };

            videoText.innerText = 'Multi-Clip Series Stitched';
            videoInfo.innerText = `Series Stitched (${currentMultiClipSeries.length} clips, ${data.duration.toFixed(1)}s)`;
            videoInfo.style.display = 'block';

            previewPlayer.src = `/uploads/${appState.sessionId}/${data.preview_filename}`;
            previewPlayer.load();

            if (timelinePanel) timelinePanel.classList.remove('hidden');
            renderTimeline();
            validateReadyToAnalyze();

            showCustomAlert(`Video clip series stitched successfully! (${currentMultiClipSeries.length} clips, total ${data.duration.toFixed(1)}s)\n\nMaster 1080p source video and 480p preview video are ready for AI analysis.`, 'Series Stitched');
        } else {
            showCustomAlert('Failed to stitch video series.', 'Stitch Error');
        }
    } catch (err) {
        hideLoader();
        showCustomAlert(`Error stitching series: ${err.message}`, 'Stitch Error');
    }
});

// Setup Video Zone for Single MP4 Video Upload
if (videoInput) {
    videoInput.addEventListener('change', (e) => {
        const files = e.target.files;
        if (!files || files.length === 0) return;
        handleSingleVideoFile(files[0]);
        videoInput.value = '';
    });
}

if (videoZone) {
    videoZone.addEventListener('dragover', (e) => {
        e.preventDefault();
        e.stopPropagation();
        videoZone.classList.add('dragover');
    });

    videoZone.addEventListener('dragleave', (e) => {
        e.preventDefault();
        e.stopPropagation();
        videoZone.classList.remove('dragover');
    });

    videoZone.addEventListener('drop', (e) => {
        e.preventDefault();
        e.stopPropagation();
        videoZone.classList.remove('dragover');
        const files = e.dataTransfer ? e.dataTransfer.files : null;
        if (!files || files.length === 0) return;
        handleSingleVideoFile(files[0]);
    });
}

async function extractVideoWaveform(file) {
    // 1. Client-side Web Audio API decoding
    try {
        const reader = new FileReader();
        reader.onload = function(e) {
            const arrayBuffer = e.target.result;
            const AudioCtxClass = window.AudioContext || window.webkitAudioContext;
            if (AudioCtxClass) {
                const audioCtx = new AudioCtxClass();
                audioCtx.decodeAudioData(arrayBuffer, function(buffer) {
                    const rawData = buffer.getChannelData(0);
                    const samples = 800;
                    const blockSize = Math.floor(rawData.length / samples);
                    const peaks = [];
                    for (let i = 0; i < samples; i++) {
                        let max = 0;
                        for (let j = 0; j < blockSize; j++) {
                            const val = Math.abs(rawData[i * blockSize + j] || 0);
                            if (val > max) max = val;
                        }
                        peaks.push(max);
                    }
                    const maxPeak = Math.max(...peaks) || 1.0;
                    appState.videoWaveform = peaks.map(p => parseFloat((p / maxPeak).toFixed(3)));
                    drawWaveform('video-waveform-track', appState.videoWaveform, null, buffer.duration, ['#38bdf8', '#0ea5e9']);
                    if (timelinePanel) timelinePanel.classList.remove('hidden');
                    renderTimeline();
                }, function(err) {
                    console.log('Client Web Audio API video decode fallback:', err);
                });
            }
        };
        reader.readAsArrayBuffer(file);
    } catch (e) {
        console.log('Client video waveform error:', e);
    }

    // 2. Server-side FFmpeg librosa audio extraction (Guaranteed for ALL MP4 formats)
    const sessionId = appState.sessionId || generateUUID();
    appState.sessionId = sessionId;

    const formData = new FormData();
    formData.append('session_id', sessionId);
    formData.append('video', file);

    try {
        const res = await fetch('/api/upload/video_preview', {
            method: 'POST',
            body: formData
        });
        if (res.ok) {
            const data = await res.json();
            if (data.success && data.video_waveform && data.video_waveform.length > 0) {
                appState.videoWaveform = data.video_waveform;
                drawWaveform('video-waveform-track', appState.videoWaveform, null, null, ['#38bdf8', '#0ea5e9']);
                if (timelinePanel) timelinePanel.classList.remove('hidden');
                renderTimeline();
            }
        }
    } catch (err) {
        console.error('Server video preview upload error:', err);
    }
}

// Setup Drag & Drop & File Picker for High-Resolution Video
const highresVideoZone = document.getElementById('highres-video-zone');
const highresVideoInput = document.getElementById('highres-video-input');
const highresVideoText = document.getElementById('highres-video-text');
const highresVideoInfo = document.getElementById('highres-video-info');

if (highresVideoZone && highresVideoInput) {
    setupUploadZone(highresVideoZone, highresVideoInput, async (file) => {
        appState.highresFile = file;
        highresVideoText.innerText = 'Uploading High-Res...';
        highresVideoInfo.innerText = `${file.name} (${formatBytes(file.size)}) - Starting upload...`;
        highresVideoInfo.style.display = 'block';
        
        const sessionId = appState.sessionId || generateUUID();
        appState.sessionId = sessionId;
        
        try {
            const formData = new FormData();
            formData.append('session_id', sessionId);
            formData.append('video', file);
            
            const uploadRes = await new Promise((resolve, reject) => {
                const xhr = new XMLHttpRequest();
                xhr.open('POST', '/api/upload/highres');
                
                xhr.upload.addEventListener('progress', (e) => {
                    if (e.lengthComputable) {
                        const pct = Math.round((e.loaded / e.total) * 100);
                        highresVideoText.innerText = `Uploading High-Res... (${pct}%)`;
                        highresVideoInfo.innerText = `${file.name} (${formatBytes(file.size)}) - ${pct}% uploaded`;
                    }
                });
                
                xhr.onload = () => {
                    if (xhr.status >= 200 && xhr.status < 300) {
                        resolve(JSON.parse(xhr.responseText));
                    } else {
                        reject(new Error(`Upload failed with status ${xhr.status}`));
                    }
                };
                xhr.onerror = () => reject(new Error('Network error uploading high-res video.'));
                xhr.send(formData);
            });
            
            appState.highresFilename = uploadRes.highres_filename;
            highresVideoText.innerText = 'High-Res Video Uploaded';
            highresVideoInfo.innerText = `${file.name} (${formatBytes(file.size)}) - Upload complete!`;
            
        } catch (err) {
            highresVideoText.innerText = 'High-Res Upload Failed';
            highresVideoInfo.innerText = `Error: ${err.message}`;
            alert(`High-Resolution Upload Error: ${err.message}`);
        }
    });
}

// Setup Drag & Drop & File Picker for Music
setupUploadZone(musicZone, musicInput, (file) => {
    handleAudioPreviewUpload(file);
});

// Setup Drag & Drop & File Picker for JSON Moments
setupUploadZone(jsonZone, jsonInput, (file) => {
    appState.jsonFile = file;
    jsonText.innerText = 'Moments JSON Selected';
    jsonInfo.innerText = `${file.name} (${formatBytes(file.size)})`;
    jsonInfo.style.display = 'block';
    validateReadyToAnalyze();
});

// Slider updates
const fadeInDurationInput = document.getElementById('fade-in-duration');
const fadeInDurationVal = document.getElementById('fade-in-duration-val');

if (fadeInDurationInput) {
    fadeInDurationInput.addEventListener('input', (e) => {
        fadeInDurationVal.innerText = `${e.target.value}s`;
    });
}

fadeDurationInput.addEventListener('input', (e) => {
    fadeDurationVal.innerText = `${e.target.value}s`;
});

if (apiDelayInput) {
    apiDelayInput.addEventListener('input', (e) => {
        apiDelayVal.innerText = `${e.target.value}s`;
    });
}

const minClipDurationInput = document.getElementById('min-clip-duration-slider');
const minClipDurationVal = document.getElementById('min-clip-duration-val');

if (minClipDurationInput) {
    minClipDurationInput.addEventListener('input', (e) => {
        minClipDurationVal.innerText = `${parseFloat(e.target.value).toFixed(1)}s`;
    });
}

// Model Registry updater
async function updateModelRegistry(key) {
    if (!modelSelect) return;
    try {
        const res = await fetch(`/api/models?key=${encodeURIComponent(key || '')}`);
        if (res.ok) {
            const data = await res.json();
            const models = data.models || [];
            const prevSel = modelSelect.value;
            
            modelSelect.innerHTML = '';
            models.forEach(model => {
                const opt = document.createElement('option');
                opt.value = model;
                if (model === 'auto') {
                    opt.innerText = 'Auto-Detect Best Model';
                } else if (model === 'local_only' || model === 'local') {
                    opt.innerText = '⚡ Local Only (Offline / No API Tokens)';
                } else if (model === 'gemini-3.1-flash-lite') {
                    opt.innerText = 'Gemini 3.1 Flash Lite (Recommended Default)';
                } else if (model === 'gemini-3.5-flash') {
                    opt.innerText = 'Gemini 3.5 Flash';
                } else {
                    opt.innerText = model;
                }
                modelSelect.appendChild(opt);
            });
            
            if (models.includes(prevSel)) {
                modelSelect.value = prevSel;
            } else if (models.includes('gemini-3.1-flash-lite')) {
                modelSelect.value = 'gemini-3.1-flash-lite';
            } else {
                modelSelect.value = 'gemini-3.1-flash-lite';
            }
        }
    } catch (err) {
        console.error('Error fetching model registry:', err);
    }
}

if (apiKeyInput) {
    apiKeyInput.addEventListener('change', () => updateModelRegistry(apiKeyInput.value.trim()));
    apiKeyInput.addEventListener('blur', () => updateModelRegistry(apiKeyInput.value.trim()));
    // Initial fetch on page load
    updateModelRegistry(apiKeyInput.value.trim());
}

// Strategy Toggle
stratFullBtn.addEventListener('click', () => {
    appState.strategy = 'full';
    stratFullBtn.classList.add('active');
    stratPremiumBtn.classList.remove('active');
    updateTimelineStats();
    
    // Restore cached reel instantly if available
    const cached = appState.generatedResults['full'];
    if (cached) {
        playerPlaceholder.classList.add('hidden');
        previewPlayer.classList.remove('hidden');
        const bustUrl = `${cached.video_url}?t=${cached.timestamp}`;
        previewPlayer.src = bustUrl;
        previewPlayer.load();
        
        // Update download button
        downloadLink.href = bustUrl;
        downloadLink.classList.remove('hidden');
        
        renderEditTimeline(cached.timeline, cached.video_url);
    } else {
        if (editTrackSection) editTrackSection.classList.add('hidden');
        downloadLink.classList.add('hidden');
        renderTimeline();
    }
});

stratPremiumBtn.addEventListener('click', () => {
    appState.strategy = 'premium';
    stratPremiumBtn.classList.add('active');
    stratFullBtn.classList.remove('active');
    updateTimelineStats();
    
    const cached = appState.generatedResults['premium'];
    if (cached) {
        playerPlaceholder.classList.add('hidden');
        previewPlayer.classList.remove('hidden');
        const bustUrl = `${cached.video_url}?t=${cached.timestamp}`;
        previewPlayer.src = bustUrl;
        previewPlayer.load();
        
        // Update download button
        downloadLink.href = bustUrl;
        downloadLink.classList.remove('hidden');
        
        renderEditTimeline(cached.timeline, cached.video_url);
    } else {
        if (editTrackSection) editTrackSection.classList.add('hidden');
        downloadLink.classList.add('hidden');
        renderTimeline();
    }
});

// Analyze Button Action
analyzeBtn.addEventListener('click', async () => {
    if (!appState.videoFile || !appState.audioFile) return;

    // Generate unique session ID locally if not already set (e.g. from loaded project restore)
    const sessionId = appState.sessionId || generateUUID();
    appState.sessionId = sessionId;

    const formData = new FormData();
    formData.append('session_id', sessionId);
    formData.append('video', appState.videoFile);
    formData.append('audio', appState.audioFile);
    
    if (appState.jsonFile) {
        formData.append('moments_json', appState.jsonFile);
    }
    
    const key = apiKeyInput.value.trim();
    if (key) {
        formData.append('gemini_key', key);
    }
    
    const delayVal = apiDelayInput ? apiDelayInput.value : 5;
    formData.append('api_delay', delayVal);

    const modelVal = modelSelect ? modelSelect.value : 'auto';
    formData.append('gemini_model', modelVal);

    // Initialize UI and start polling progress
    showLoader();
    startProgressPolling(sessionId, 'analyze');
    envStatus.innerText = 'Analyzing';

    try {
        const data = await new Promise((resolve, reject) => {
            const xhr = new XMLHttpRequest();
            xhr.open('POST', '/api/analyze');
            
            // Track network upload progress
            xhr.upload.addEventListener('progress', (e) => {
                if (e.lengthComputable) {
                    const uploadPct = Math.round((e.loaded / e.total) * 100);
                    // Scale network upload to represent the first 15% of the overall process
                    const overallPct = Math.round(uploadPct * 0.15);
                    updateProgressBar(overallPct, `Uploading media files... (${uploadPct}% uploaded)`);
                    drawChecklist('analyze', { upload: 'active' });
                }
            });
            
            xhr.onload = () => {
                if (xhr.status >= 200 && xhr.status < 300) {
                    try {
                        const res = JSON.parse(xhr.responseText);
                        resolve(res);
                    } catch (err) {
                        reject(new Error('Invalid response from server.'));
                    }
                } else {
                    try {
                        const errData = JSON.parse(xhr.responseText);
                        reject(new Error(errData.detail || `Upload failed with status ${xhr.status}`));
                    } catch (err) {
                        reject(new Error(`Upload failed with status ${xhr.status}`));
                    }
                }
            };
            
            xhr.onerror = () => reject(new Error('Network connection error during upload.'));
            xhr.send(formData);
        });

        // Store result in appState (preserve custom beats if user modified them before analysis)
        appState.videoFilename = data.video_filename;
        appState.previewFilename = data.preview_filename;
        appState.audioFilename = data.audio_filename;
        if (!appState.beats || appState.beats.length === 0) {
            appState.beats = data.beats || [];
        }
        setAppStateClips(data.clips);
        appState.waveform = data.waveform || [];
        
        if (appState.pendingProjectToRestore && appState.pendingProjectToRestore.session_id === appState.sessionId) {
            const proj = appState.pendingProjectToRestore;
            appState.beats = proj.beats || data.beats;
            setAppStateClips(proj.clips || data.clips);
            appState.waveform = proj.waveform || data.waveform || [];
            appState.manualExclusions = new Set(proj.manual_exclusions || []);
            appState.manualInclusions = new Set(proj.manual_inclusions || []);
            appState.strategy = proj.strategy || 'full';
            if (fadeDurationInput) {
                fadeDurationInput.value = proj.fade_duration || 2.0;
                fadeDurationVal.innerText = `${fadeDurationInput.value}s`;
            }
            if (fadeInDurationInput) {
                fadeInDurationInput.value = proj.fade_in_duration || 0.0;
                fadeInDurationVal.innerText = `${fadeInDurationInput.value}s`;
            }
            appState.pendingProjectToRestore = null;
            appState.generatedResults = {};
        } else {
            // Clear any previous selection overrides and compilation caches
            appState.manualExclusions = new Set();
            appState.manualInclusions = new Set();
            appState.generatedResults = {};
        }
        appState.tempo = data.tempo;
        appState.audioDuration = data.audio_duration;

        // Configure Export Moments JSON button
        const downloadMomentsBtn = document.getElementById('download-moments-btn');
        if (downloadMomentsBtn) {
            const hasGemini = appState.clips.some(c => c.is_gemini_analyzed);
            if (hasGemini) {
                downloadMomentsBtn.href = `/uploads/${appState.sessionId}/moments_gemini.json`;
                downloadMomentsBtn.classList.remove('hidden');
            } else {
                downloadMomentsBtn.classList.add('hidden');
            }
        }

        // Stop polling and hide loader
        stopProgressPolling();
        updateProgressBar(100, 'Analysis completed!');
        setTimeout(() => {
            hideLoader();
            envStatus.innerText = 'Ready';
            const saveBtn = document.getElementById('save-project-btn');
            if (saveBtn) saveBtn.disabled = false;
            
            // Load the server-side uploaded video in the preview player so user can see it
            playerPlaceholder.classList.add('hidden');
            previewPlayer.classList.remove('hidden');
            previewPlayer.src = `/uploads/${appState.sessionId}/${appState.previewFilename}`;
            previewPlayer.load();
            
            // Hide any previous edit track section and reset timeline display
            if (editTrackSection) editTrackSection.classList.add('hidden');
            renderTimeline();
            
            timelinePanel.classList.remove('hidden');
            timelinePanel.scrollIntoView({ behavior: 'smooth' });
        }, 600);

    } catch (err) {
        stopProgressPolling();
        hideLoader();
        envStatus.innerText = 'Error';
        alert(`Analysis Error: ${err.message}`);
    }
});

// Global function to compile highlights reel
async function compileReel(useHighRes = false) {
    if (!appState.sessionId) return;

    showLoader();
    startProgressPolling(appState.sessionId + '_generate', 'generate');

    try {
        const keyMomentsMap = {};
        const clipEditsMap = {};
        appState.clips.forEach(clip => {
            if (clip.key_moment !== undefined && clip.key_moment !== null) {
                keyMomentsMap[clip.id] = clip.key_moment;
            }
            // Populate clip edits parameter dictionary (volume, speed override, resize zoom, rotation transpose)
            if (clip.volume !== undefined || clip.custom_speed !== undefined || clip.resize !== undefined || clip.rotation !== undefined) {
                const clipIdStr = String(clip.id);
                if (appState.keyMoments && appState.keyMoments[clipIdStr] !== undefined) {
                    keyMomentsMap[clipIdStr] = appState.keyMoments[clipIdStr];
                }
                if (appState.clipEdits && appState.clipEdits[clipIdStr] !== undefined) {
                    clipEditsMap[clipIdStr] = appState.clipEdits[clipIdStr];
                }
            }
        });

        const videoFilename = useHighRes 
            ? (appState.highresFilename || appState.videoFilename)
            : (appState.previewFilename || appState.videoFilename);

        const payload = {
            session_id: appState.sessionId,
            video_filename: videoFilename,
            audio_filename: appState.audioFilename,
            beats: appState.beats,
            strategy: appState.strategy,
            fade_duration: parseFloat(fadeDurationInput.value),
            fade_in_duration: fadeInDurationInput ? parseFloat(fadeInDurationInput.value) : 0.0,
            manual_exclusions: Array.from(appState.manualExclusions),
            manual_inclusions: Array.from(appState.manualInclusions),
            key_moments: keyMomentsMap,
            clip_edits: clipEditsMap,
            sound_blend: soundBlendSlider ? parseInt(soundBlendSlider.value, 10) : (appState.soundBlend !== undefined ? appState.soundBlend : 50),
            is_highres: useHighRes
        };
        
        if (appState.clipOrder && appState.clipOrder.length > 0) {
            payload.clip_order = appState.clipOrder;
        }

        const response = await fetch('/api/generate', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(payload)
        });

        const data = await response.json();

        if (!response.ok || !data.success) {
            throw new Error(data.detail || 'Failed to generate highlights video.');
        }

        // Cache compilation results
        if (!useHighRes) {
            appState.previewReelUrl = data.video_url;
            appState.highresReelUrl = null;
            appState.generatedResults[appState.strategy] = {
                video_url: data.video_url,
                duration: data.duration,
                timeline: data.timeline,
                timestamp: Date.now()
            };
        } else {
            appState.highresReelUrl = data.video_url;
        }

        stopProgressPolling();
        
        setTimeout(() => {
            hideLoader();
            
            // Append cache-busting timestamp
            const bustUrl = `${data.video_url}?t=${Date.now()}`;
            
            // Configure Download button
            downloadLink.href = bustUrl;
            downloadLink.classList.remove('hidden');
            
            // Always load generated video into player & render interactive edit timeline
            playerPlaceholder.classList.add('hidden');
            previewPlayer.classList.remove('hidden');
            previewPlayer.src = bustUrl;
            previewPlayer.load();
            previewPlayer.play();
            
            // Render the interactive edit track highlights and update timeline interactivity
            renderEditTimeline(data.timeline, data.video_url);
            
            if (isExportDownload) {
                const a = document.createElement('a');
                a.href = bustUrl;
                a.download = useHighRes ? `highlights_${appState.strategy}_highres.mp4` : `highlights_${appState.strategy}_preview.mp4`;
                a.click();
                showCustomAlert(`Highlights Reel exported successfully! Your download should start automatically.`, 'Reel Exported');
            } else {
                showCustomAlert(`Highlights Reel generated successfully! Play preview below or click Download Reel to export file.`, 'Reel Generated');
            }
        }, 600);

    } catch (err) {
        stopProgressPolling();
        hideLoader();
        alert(`Generation Error: ${err.message}`);
    }
}

async function generateHighlightsReel() {
    await compileReel(false);
}

// Generate Button Action
generateBtn.addEventListener('click', generateHighlightsReel);

// Download button resolver to intercept and show resolution selector modal
if (downloadLink) {
    downloadLink.addEventListener('click', async (e) => {
        e.preventDefault(); // Stop instant download to allow resolution selection
        
        const resModal = document.getElementById('resolution-prompt-modal');
        const highresTitle = document.getElementById('highres-res-title');
        const highresBadge = document.getElementById('highres-res-badge');
        const highresDesc = document.getElementById('highres-res-desc');
        const lowresTitle = document.getElementById('lowres-res-title');
        const lowresBadge = document.getElementById('lowres-res-badge');
        const lowresDesc = document.getElementById('lowres-res-desc');

        if (appState.sessionId) {
            try {
                const res = await fetch(`/api/project/resolutions/${appState.sessionId}`);
                if (res.ok) {
                    const data = await res.json();
                    if (data.fullres) {
                        if (highresTitle) highresTitle.innerHTML = `⭐ Full Resolution (Original Quality)`;
                        if (highresBadge) highresBadge.innerText = `${data.fullres.resolution_str}`;
                        if (highresDesc) highresDesc.innerText = `Render Output: ${data.fullres.resolution_str} @ ${data.fullres.fps}fps • Bitrate: ${data.fullres.bitrate} (Source: ${data.fullres.filename})`;
                    }
                    if (data.preview) {
                        if (lowresTitle) lowresTitle.innerText = `Standard Preview Resolution`;
                        if (lowresBadge) lowresBadge.innerText = `${data.preview.resolution_str}`;
                        if (lowresDesc) lowresDesc.innerText = `Render Output: ${data.preview.resolution_str} @ ${data.preview.fps}fps • Bitrate: ${data.preview.bitrate} (Source: ${data.preview.filename})`;
                    }
                }
            } catch (err) {
                console.warn('Error fetching resolution details:', err);
            }
        }

        if (resModal) {
            resModal.classList.remove('hidden');
            resModal.classList.add('active');
        }
    });
}

// Resolution Prompt Modal Button event bindings
const btnDownloadHighres = document.getElementById('btn-download-highres');
const btnDownloadLowres = document.getElementById('btn-download-lowres');
const btnCancelResolution = document.getElementById('btn-cancel-resolution');
const resModal = document.getElementById('resolution-prompt-modal');

if (btnDownloadHighres) {
    btnDownloadHighres.addEventListener('click', () => {
        if (resModal) {
            resModal.classList.add('hidden');
            resModal.classList.remove('active');
        }
        compileReel(true, true);
    });
}

if (btnDownloadLowres) {
    btnDownloadLowres.addEventListener('click', () => {
        if (resModal) {
            resModal.classList.add('hidden');
            resModal.classList.remove('active');
        }
        compileReel(false, true);
    });
}

if (btnCancelResolution) {
    btnCancelResolution.addEventListener('click', () => {
        if (resModal) {
            resModal.classList.add('hidden');
            resModal.classList.remove('active');
        }
    });
}

// Helper functions for drag and drop
function setupUploadZone(zone, input, onFileSelected) {
    input.addEventListener('change', (e) => {
        if (e.target.files.length > 0) {
            onFileSelected(e.target.files[0]);
        }
    });

    zone.addEventListener('dragover', (e) => {
        e.preventDefault();
        zone.classList.add('dragover');
    });

    zone.addEventListener('dragleave', () => {
        zone.classList.remove('dragover');
    });

    zone.addEventListener('drop', (e) => {
        e.preventDefault();
        zone.classList.remove('dragover');
        if (e.dataTransfer.files.length > 0) {
            onFileSelected(e.dataTransfer.files[0]);
        }
    });
}

function validateReadyToAnalyze() {
    if (appState.videoFile && appState.audioFile) {
        analyzeBtn.removeAttribute('disabled');
    } else {
        analyzeBtn.setAttribute('disabled', 'true');
    }
}

// Progress Polling Controller
function startProgressPolling(sessionId, type) {
    if (pollInterval) clearInterval(pollInterval);
    
    // Setup initial checklist layout
    drawChecklist(type, {});
    updateProgressBar(0, 'Initializing task...');
    
    pollInterval = setInterval(async () => {
        try {
            const response = await fetch(`/api/progress/${sessionId}`);
            if (response.ok) {
                const data = await response.json();
                const percentage = data.percentage || 0;
                const status = data.status || 'Processing...';
                const checklistStatus = data.checklist || {};
                
                updateProgressBar(percentage, status);
                drawChecklist(type, checklistStatus);
                
                const warning = data.warning || null;
                const subStatusEl = document.getElementById('loader-substatus');
                if (warning && subStatusEl) {
                    subStatusEl.innerHTML = `<span style="color:#f87171; font-weight:700;">API Warning:</span> ${warning}`;
                } else if (subStatusEl) {
                    subStatusEl.innerText = 'Please keep this browser window open.';
                }
                
                if (percentage >= 100) {
                    clearInterval(pollInterval);
                    if (type === 'moments_generate') {
                        handleMomentsGenerationComplete();
                    }
                }
            }
        } catch (e) {
            console.warn('Error polling progress:', e);
        }
    }, 500);
}

function stopProgressPolling() {
    if (pollInterval) {
        clearInterval(pollInterval);
        pollInterval = null;
    }
}

function updateProgressBar(percentage, statusText) {
    progressBarFill.style.width = `${percentage}%`;
    progressPercentage.innerText = `${percentage}%`;
    loaderStatus.innerText = statusText;
}

function drawChecklist(type, currentStatus = {}) {
    loaderChecklist.innerHTML = '';
    
    let items = checklistItems[type];
    if (type === 'analyze' && appState.jsonFile) {
        items = checklistItems['analyzeJson'];
    }
    
    items.forEach(item => {
        const itemEl = document.createElement('div');
        const status = currentStatus[item.key] || 'pending'; // completed, active, pending
        
        itemEl.className = `checklist-item ${status}`;
        
        let iconHtml = '';
        if (status === 'completed') {
            // Checkmark
            iconHtml = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`;
        } else if (status === 'active') {
            // Pulse loading dot / small spinner
            iconHtml = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 2a10 10 0 0 1 10 10"/></svg>`;
        } else {
            // Clock/Pending icon
            iconHtml = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>`;
        }
        
        itemEl.innerHTML = `
            <span class="checklist-icon">${iconHtml}</span>
            <span>${item.text}</span>
        `;
        loaderChecklist.appendChild(itemEl);
    });
}

function showLoader() {
    if (!loadingOverlay) return;
    loadingOverlay.classList.remove('hidden');
    loadingOverlay.classList.add('active');
}

function hideLoader() {
    if (!loadingOverlay) return;
    loadingOverlay.classList.add('hidden');
    loadingOverlay.classList.remove('active');
}

function generateUUID() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
    }
    // Fallback
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
        var r = Math.random() * 16 | 0, v = c == 'x' ? r : (r & 0x3 | 0x8);
        return v.toString(16);
    });
}

function formatBytes(bytes) {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

function getTimelineMaxDuration() {
    const chronologicalClips = [...appState.clips].sort((a, b) => a.start - b.start);
    let clipEnd = chronologicalClips.length > 0 ? chronologicalClips[chronologicalClips.length - 1].end : 0;
    let playerDur = (previewPlayer && previewPlayer.duration && !isNaN(previewPlayer.duration) && previewPlayer.duration > 0) ? previewPlayer.duration : 0;
    
    const maxDur = Math.max(playerDur, clipEnd, appState.audioDuration || 0);
    return maxDur > 0 ? maxDur : 1.0;
}

function setAppStateClips(newClips) {
    if (!newClips) return;
    if (!appState.savedClipEdits) {
        appState.savedClipEdits = {};
    }
    newClips.forEach(clip => {
        const cid = String(clip.id || clip.clip_id);
        if (appState.savedClipEdits[cid]) {
            Object.assign(clip, appState.savedClipEdits[cid]);
        }
    });
    appState.clips = newClips;
    if (newClips.length > 0 && (!appState.audioDuration || appState.audioDuration === 0)) {
        const maxEnd = Math.max(...newClips.map(c => c.end || 0));
        if (maxEnd > 0) {
            appState.audioDuration = maxEnd;
        }
    }
}

// Timeline Rendering
function renderTimeline(includedClipIds = null) {
    clipTrack.innerHTML = '';
    beatTrack.innerHTML = '';
    
    // Sort clips chronologically (by original start time) for displaying the source video timeline
    const chronologicalClips = [...appState.clips].sort((a, b) => a.start - b.start);
    
    const timelineMaxDur = getTimelineMaxDuration();
    const actualVideoDur = (previewPlayer && previewPlayer.duration && !isNaN(previewPlayer.duration) && previewPlayer.duration > 0)
        ? previewPlayer.duration
        : (chronologicalClips.length > 0 ? chronologicalClips[chronologicalClips.length - 1].end : 0);
    
    chronologicalClips.forEach((clip, index) => {
        const leftPct = (clip.start / timelineMaxDur) * 100;
        const widthPct = (clip.duration / timelineMaxDur) * 100;
        
        // Determine quality level for color coding
        let scoreClass = 'score-poor';
        if (clip.score >= 0.6) {
            scoreClass = 'score-premium';
        } else if (clip.score >= 0.35) {
            scoreClass = 'score-average';
        }
        
        // Check if clip is excluded (either manually excluded OR because it's left out of the current generated timeline)
        const isExcluded = appState.manualExclusions.has(clip.id) || (includedClipIds && !includedClipIds.has(clip.id));
        const exclusionClass = isExcluded ? 'clip-excluded' : '';
        
        const clipEl = document.createElement('div');
        clipEl.className = `timeline-clip ${scoreClass} ${exclusionClass}`;
        clipEl.style.position = 'absolute';
        clipEl.style.left = `${leftPct}%`;
        clipEl.style.width = `${widthPct}%`;
        
        const warnHtml = !clip.is_gemini_analyzed ? '<span class="clip-warning-badge" style="position:absolute; top:2px; right:4px; color:#ef4444; font-weight:800; font-size:10px; z-index:5;" title="Missing Gemini AI Analysis (using local metrics fallback)">⚠️ !</span>' : '';
        const hasKm = clip.key_moment !== undefined && clip.key_moment !== null;
        const kmHtml = hasKm ? `
            <span style="position:absolute; left:calc(${( (clip.key_moment - clip.start) / clip.duration * 100 ).toFixed(1)}% - 6px); top:1px; font-size:11px; z-index:4; color:var(--accent-pink); filter: drop-shadow(0 0 2px rgba(236,72,153,0.8));" title="Peak Moment Anchor: ${clip.key_moment.toFixed(2)}s">⭐</span>
        ` : '';
        clipEl.innerHTML = `
            <span class="clip-index">#${clip.id} • ${clip.score.toFixed(2)}</span>
            ${warnHtml}
            ${kmHtml}
            <div class="clip-score-bar"></div>
            
            <!-- Tooltip Popover -->
            <div class="clip-popover">
                <div class="popover-title">Clip #${clip.id} (${clip.start.toFixed(1)}s - ${clip.end.toFixed(1)}s)</div>
                <div class="popover-desc">${clip.description || 'Visual Clip'}</div>
                <div class="popover-metric">
                    <span class="popover-metric-name">Sharpness:</span>
                    <span class="popover-metric-val">${(clip.sharpness * 100).toFixed(0)}%</span>
                </div>
                <div class="popover-metric">
                    <span class="popover-metric-name">Stability:</span>
                    <span class="popover-metric-val">${(clip.stability * 100).toFixed(0)}%</span>
                </div>
                <div class="popover-metric">
                    <span class="popover-metric-name">Colorfulness:</span>
                    <span class="popover-metric-val">${(clip.colorfulness * 100).toFixed(0)}%</span>
                </div>
                ${clip.is_gemini_analyzed ? `
                <div class="popover-metric">
                    <span class="popover-metric-name">Cinematic:</span>
                    <span class="popover-metric-val" style="color:var(--accent-pink);">${(clip.cinematic_score * 100).toFixed(0)}%</span>
                </div>
                <div class="popover-metric">
                    <span class="popover-metric-name">Story Value:</span>
                    <span class="popover-metric-val" style="color:var(--accent-pink);">${(clip.story_score * 100).toFixed(0)}%</span>
                </div>
                ` : ''}
                <div class="popover-metric" style="border-top:1px solid rgba(255,255,255,0.1); margin-top:6px; padding-top:4px;">
                    <span class="popover-metric-name" style="color:#fff;">Overall Score:</span>
                    <span class="popover-metric-val" style="color:var(--color-success);">${clip.score.toFixed(2)}</span>
                </div>
            </div>
        `;
        
        // Add click listener to preview/play this specific clip in the player
        clipEl.style.cursor = 'pointer';
        clipEl.title = 'Click to play this clip segment';
        clipEl.addEventListener('click', () => {
            showClipInInspector(clip, false);
            const sourceUrl = getSourceVideoUrl();
            
            // If the player is currently displaying a generated highlights video, switch back to source video
            if (sourceUrl && (previewPlayer.src.includes('highlights_') || previewPlayer.src.includes('_fullres.mp4') || previewPlayer.src.includes('_preview.mp4'))) {
                previewPlayer.src = sourceUrl;
                previewPlayer.load();
            }
            
            // Clamp seek and end times to the actual video duration to prevent player freezes/crashes
            let seekTime = clip.start;
            if (previewPlayer.duration && !isNaN(previewPlayer.duration)) {
                seekTime = Math.min(seekTime, Math.max(0, previewPlayer.duration - 0.1));
            }
            previewPlayer.currentTime = Math.max(0, seekTime);
            
            if (sourceClipPlayhead) {
                const timelineMaxDur = getTimelineMaxDuration();
                const posPct = Math.max(0, Math.min(100, (seekTime / timelineMaxDur) * 100));
                sourceClipPlayhead.style.left = `${posPct}%`;
                sourceClipPlayhead.style.display = 'block';
            }
            updatePlayheads();
            previewPlayer.play();
        });
        
        // Draw override buttons for manual inclusion/exclusion
        const isManualExclude = appState.manualExclusions.has(clip.id);
        const isManualInclude = appState.manualInclusions.has(clip.id);
        
        let badgeChar = '⚪';
        let badgeClass = 'badge-auto';
        let badgeTitle = 'Auto Selection (Click to Exclude)';
        if (isManualExclude) {
            badgeChar = '🚫';
            badgeClass = 'badge-excluded';
            badgeTitle = 'Manually Excluded (Click to Force Feature)';
        } else if (isManualInclude) {
            badgeChar = '⭐';
            badgeClass = 'badge-included';
            badgeTitle = 'Manually Featured (Click to reset to Auto)';
        }
        
        const badgeBtn = document.createElement('button');
        badgeBtn.className = `clip-badge-btn ${badgeClass}`;
        badgeBtn.title = badgeTitle;
        badgeBtn.innerHTML = badgeChar;
        
        badgeBtn.addEventListener('click', (e) => {
            e.stopPropagation(); // Prevent playing clip on toggle
            if (!isManualExclude && !isManualInclude) {
                // Auto -> Excluded
                appState.manualExclusions.add(clip.id);
                appState.manualInclusions.delete(clip.id);
            } else if (isManualExclude) {
                // Excluded -> Featured
                appState.manualExclusions.delete(clip.id);
                appState.manualInclusions.add(clip.id);
            } else {
                // Featured -> Auto
                appState.manualExclusions.delete(clip.id);
                appState.manualInclusions.delete(clip.id);
            }
            // Refresh display of source timeline immediately
            renderTimeline(includedClipIds);
        });
        
        clipEl.appendChild(badgeBtn);
        
        clipTrack.appendChild(clipEl);
    });
    
    // Render beat ticks along the timeline
    appState.beats.forEach((beatTime) => {
        const posPct = (beatTime / timelineMaxDur) * 100;
        if (posPct > 100) return;
        
        const tickEl = document.createElement('div');
        tickEl.className = 'beat-tick';
        tickEl.style.left = `${posPct}%`;
        tickEl.dataset.beatTime = beatTime; // Store beat time for drag/delete reference
        
        const lineEl = document.createElement('div');
        lineEl.className = 'beat-tick-line';
        tickEl.appendChild(lineEl);
        
        if (beatTime === 0 || Math.floor(beatTime) % 5 === 0 || beatTime === appState.audioDuration) {
            const labelEl = document.createElement('span');
            labelEl.className = 'beat-tick-label';
            labelEl.innerText = `${beatTime.toFixed(0)}s`;
            tickEl.appendChild(labelEl);
        }
        
        // Right-click context menu to delete
        tickEl.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            e.stopPropagation();
            
            const bTime = parseFloat(tickEl.dataset.beatTime);
            appState.pendingDeleteBeatTime = bTime;
            
            const menu = document.getElementById('beat-context-menu');
            if (menu) {
                menu.style.left = `${e.clientX}px`;
                menu.style.top = `${e.clientY}px`;
                menu.classList.remove('hidden');
            }
        });
        
        beatTrack.appendChild(tickEl);
    });
    
    // Render Video Audio Waveform (Cyan/Teal) - Proportional to Video Duration
    const videoWaveformTrack = document.getElementById('video-waveform-track');
    if (videoWaveformTrack) {
        videoWaveformTrack.innerHTML = '';
        const videoPct = Math.min(100, (actualVideoDur / timelineMaxDur) * 100);
        videoWaveformTrack.style.width = `${videoPct}%`;
        if (appState.videoWaveform && appState.videoWaveform.length > 0) {
            drawWaveform('video-waveform-track', appState.videoWaveform, null, null, ['#38bdf8', '#0ea5e9']);
        }
    }
    
    // Render Background Music Waveform (Pink/Purple) - Proportional to Music Duration
    const sourceWaveformTrack = document.getElementById('source-waveform-track');
    if (sourceWaveformTrack) {
        sourceWaveformTrack.innerHTML = '';
        const musicPct = Math.min(100, ((appState.audioDuration || 0) / timelineMaxDur) * 100);
        sourceWaveformTrack.style.width = `${musicPct}%`;
        if (appState.waveform && appState.waveform.length > 0) {
            const compiledReel = appState.generatedResults[appState.strategy];
            const activeDur = compiledReel ? compiledReel.duration : null;
            drawWaveform('source-waveform-track', appState.waveform, activeDur, appState.audioDuration, ['#f472b6', '#c084fc']);
        }
    }
    
    updateTimelineStats();
}

function updateTimelineStats() {
    if (appState.clips.length === 0) return;
    
    const premiumCount = appState.clips.filter(c => c.score >= 0.6).length;
    const totalBeats = appState.beats.length - 1; // Number of available cut slots
    
    let reelDuration = appState.audioDuration;
    let strategyText = '';
    
    // Calculate actual clips counts taking manual exclusions into account
    const excludedCount = appState.manualExclusions.size;
    const availableClipsCount = appState.clips.length - excludedCount;
    
    if (appState.strategy === 'premium') {
        // Premium highlights only
        const activeClipsCount = Math.min(premiumCount, totalBeats);
        if (activeClipsCount < totalBeats && activeClipsCount < appState.clips.length) {
            reelDuration = appState.beats[activeClipsCount];
        }
        strategyText = `Premium Highlights Reel (using ${activeClipsCount}/${premiumCount} top clips). Video ends early, fading out at ${reelDuration.toFixed(1)}s.`;
    } else {
        // Full length reel - cuts short if unique clips run out (no looping)
        const activeClipsCount = Math.min(availableClipsCount, totalBeats);
        if (activeClipsCount < totalBeats) {
            reelDuration = appState.beats[activeClipsCount];
            strategyText = `Full Length Reel (using ${activeClipsCount}/${availableClipsCount} unique clips). Video ends early due to lack of clips, fading out at ${reelDuration.toFixed(1)}s.`;
        } else {
            strategyText = `Full Length Reel (filling all ${totalBeats} beat slots). Includes lower-scoring clips to match soundtrack length (${reelDuration.toFixed(1)}s).`;
        }
    }
    
    // Scan if Gemini was used in this session
    const isGemini = appState.clips.some(c => c.is_gemini_analyzed);
    const modeBadge = isGemini 
        ? '<span class="badge badge-purple" style="font-size:10px; margin-left: 8px; vertical-align: middle;">Gemini AI Powered</span>'
        : '<span class="badge" style="font-size:10px; margin-left: 8px; vertical-align: middle; background:rgba(255,255,255,0.05); color:var(--text-secondary);">Local CV Fallback</span>';
    
    timelineStats.innerHTML = `
        Tempo: <strong>${appState.tempo.toFixed(0)} BPM</strong> | 
        Total Clips: <strong>${appState.clips.length}</strong> (Premium: <strong>${premiumCount}</strong>) | 
        Duration: <strong>${reelDuration.toFixed(1)}s</strong> | 
        Engine: ${modeBadge}<br>
        <span style="font-size:11px; color:var(--accent-indigo);">${strategyText}</span>
    `;
}

// Render Edit composition timeline
function renderEditTimeline(timeline, videoUrl) {
    if (!timeline || timeline.length === 0) return;
    
    editTrack.innerHTML = '';
    const editWaveformTrack = document.getElementById('edit-waveform-track');
    if (editWaveformTrack) editWaveformTrack.innerHTML = '';
    editTrackSection.classList.remove('hidden');
    
    // Highlight included source clips, dimming out the ones left out
    const includedIds = new Set(timeline.map(item => item.clip_id));
    renderTimeline(includedIds);
    
    // Total duration of highlights video
    const totalEditDur = timeline[timeline.length - 1].timeline_end;
    
    timeline.forEach((item, index) => {
        const widthPct = (item.duration / totalEditDur) * 100;
        
        let scoreClass = 'score-poor';
        if (item.score >= 0.6) {
            scoreClass = 'score-premium';
        } else if (item.score >= 0.35) {
            scoreClass = 'score-average';
        }
        
        const itemEl = document.createElement('div');
        itemEl.className = `timeline-clip ${scoreClass}`;
        itemEl.style.position = 'absolute';
        itemEl.style.left = `${(item.timeline_start / totalEditDur) * 100}%`;
        itemEl.style.width = `${widthPct}%`;
        itemEl.style.cursor = 'grab';
        itemEl.title = 'Drag to swap sequence order | Right click to remove | Left click to play';
        
        // Support HTML5 Drag and Drop API
        itemEl.setAttribute('draggable', 'true');
        
        const warnHtml = !item.is_gemini_analyzed ? '<span class="clip-warning-badge" style="position:absolute; top:2px; right:4px; color:#ef4444; font-weight:800; font-size:10px; z-index:5;" title="Missing Gemini AI Analysis (using local metrics fallback)">⚠️ !</span>' : '';
        itemEl.innerHTML = `
            <span class="clip-index">#${item.clip_id} • ${item.score.toFixed(2)}</span>
            ${warnHtml}
            <div class="clip-score-bar"></div>
            
            <!-- Tooltip Popover -->
            <div class="clip-popover">
                <div class="popover-title">Reel Segment (${item.timeline_start.toFixed(1)}s - ${item.timeline_end.toFixed(1)}s)</div>
                <div class="popover-desc">${item.description || 'Highlights Clip'}</div>
                <div class="popover-metric" style="border-bottom: 1px solid rgba(255,255,255,0.05); padding-bottom: 4px; margin-bottom: 4px;">
                    <span class="popover-metric-name">Source Location:</span>
                    <span class="popover-metric-val" style="color:#fff;">${item.clip_start.toFixed(1)}s - ${item.clip_end.toFixed(1)}s</span>
                </div>
                <div class="popover-metric">
                    <span class="popover-metric-name">Sharpness:</span>
                    <span class="popover-metric-val">${(item.sharpness * 100).toFixed(0)}%</span>
                </div>
                <div class="popover-metric">
                    <span class="popover-metric-name">Stability:</span>
                    <span class="popover-metric-val">${(item.stability * 100).toFixed(0)}%</span>
                </div>
                <div class="popover-metric">
                    <span class="popover-metric-name">Colorfulness:</span>
                    <span class="popover-metric-val">${(item.colorfulness * 100).toFixed(0)}%</span>
                </div>
                <div class="popover-metric" style="border-top:1px solid rgba(255,255,255,0.1); margin-top:6px; padding-top:4px;">
                    <span class="popover-metric-name" style="color:#fff;">Quality Score:</span>
                    <span class="popover-metric-val" style="color:var(--color-success);">${item.score.toFixed(2)}</span>
                </div>
            </div>
        `;
        
        // Clicking seeks highlights video player to the correct timeline_start position
        itemEl.addEventListener('click', () => {
            showClipInInspector(item, true, item.timeline_start, item.timeline_end);
            if (previewPlayer.src !== window.location.origin + videoUrl && !previewPlayer.src.endsWith(videoUrl)) {
                previewPlayer.src = videoUrl;
                previewPlayer.load();
            }
            
            previewPlayer.currentTime = item.timeline_start;
            updatePlayheads();
            previewPlayer.play();
        });
        
        // Right click context menu to remove clip
        itemEl.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            e.stopPropagation();
            
            appState.pendingDeleteClipId = item.clip_id;
            
            const menu = document.getElementById('clip-context-menu');
            if (menu) {
                menu.style.left = `${e.clientX}px`;
                menu.style.top = `${e.clientY}px`;
                menu.classList.remove('hidden');
            }
        });
        
        // HTML5 Drag and Drop event listeners to rearrange clips
        itemEl.addEventListener('dragstart', (e) => {
            e.dataTransfer.setData('text/plain', item.clip_id);
            e.dataTransfer.effectAllowed = 'move';
            itemEl.classList.add('dragging');
        });
        
        itemEl.addEventListener('dragend', () => {
            itemEl.classList.remove('dragging');
            document.querySelectorAll('.timeline-clip').forEach(el => el.classList.remove('drag-over'));
        });
        
        itemEl.addEventListener('dragover', (e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
        });
        
        itemEl.addEventListener('dragenter', (e) => {
            e.preventDefault();
            itemEl.classList.add('drag-over');
        });
        
        itemEl.addEventListener('dragleave', () => {
            itemEl.classList.remove('drag-over');
        });
        
        itemEl.addEventListener('drop', (e) => {
            e.preventDefault();
            itemEl.classList.remove('drag-over');
            
            const draggedId = e.dataTransfer.getData('text/plain');
            const targetId = item.clip_id;
            
            if (draggedId && draggedId !== targetId) {
                // Ensure appState.clipOrder is defined
                if (!appState.clipOrder || appState.clipOrder.length === 0) {
                    appState.clipOrder = timeline.map(t => t.clip_id);
                }
                
                const dragIdx = appState.clipOrder.indexOf(draggedId);
                const targetIdx = appState.clipOrder.indexOf(targetId);
                
                if (dragIdx > -1 && targetIdx > -1) {
                    // Swap positions
                    appState.clipOrder[dragIdx] = targetId;
                    appState.clipOrder[targetIdx] = draggedId;
                    
                    // Recompile
                    generateHighlightsReel();
                }
            }
        });

        // Horizontal popover edge clamping on hover
        itemEl.addEventListener('mouseenter', () => {
            adjustPopoverPosition(itemEl);
        });
        
        editTrack.appendChild(itemEl);
    });
    
    // Render beat ticks for the Edit Timeline
    const editBeatTrack = document.getElementById('edit-beat-track');
    if (editBeatTrack) {
        editBeatTrack.innerHTML = '';
        appState.beats.forEach((beatTime) => {
            if (beatTime > totalEditDur) return;
            
            const posPct = (beatTime / totalEditDur) * 100;
            const tickEl = document.createElement('div');
            tickEl.className = 'beat-tick';
            tickEl.style.left = `${posPct}%`;
            tickEl.dataset.beatTime = beatTime;
            
            const lineEl = document.createElement('div');
            lineEl.className = 'beat-tick-line';
            tickEl.appendChild(lineEl);
            
            if (beatTime === 0 || Math.floor(beatTime) % 5 === 0 || beatTime === totalEditDur) {
                const labelEl = document.createElement('span');
                labelEl.className = 'beat-tick-label';
                labelEl.innerText = `${beatTime.toFixed(0)}s`;
                tickEl.appendChild(labelEl);
            }
            
            editBeatTrack.appendChild(tickEl);
        });
    }
    
    // Render waveform envelope for the Edit Timeline
    if (appState.waveform && appState.waveform.length > 0) {
        const limitIndex = Math.min(appState.waveform.length, Math.floor((totalEditDur / appState.audioDuration) * appState.waveform.length));
        const slicedPeaks = appState.waveform.slice(0, limitIndex);
        drawWaveform('edit-waveform-track', slicedPeaks, totalEditDur, totalEditDur);
    }
}

// Clamping popovers inside track container to prevent clipping on edges
function adjustPopoverPosition(clipEl) {
    const popover = clipEl.querySelector('.clip-popover');
    if (!popover) return;
    
    // Reset standard styles
    popover.style.left = '50%';
    popover.style.transform = 'translateX(-50%)';
    
    const container = clipEl.closest('.timeline-track-container');
    if (!container) return;
    
    const popoverRect = popover.getBoundingClientRect();
    const containerRect = container.getBoundingClientRect();
    
    const leftOverflow = containerRect.left - popoverRect.left;
    const rightOverflow = popoverRect.right - containerRect.right;
    
    if (leftOverflow > 0) {
        popover.style.left = `calc(50% + ${leftOverflow + 8}px)`;
    } else if (rightOverflow > 0) {
        popover.style.left = `calc(50% - ${rightOverflow + 8}px)`;
    }
}

// Global listener for hover popover adjustment
document.addEventListener('mouseenter', (e) => {
    const clip = e.target.closest('.timeline-clip');
    if (clip) {
        adjustPopoverPosition(clip);
    }
}, true);

// Initialize Zoom Slider Control with direct inline style fallbacks
const zoomSlider = document.getElementById('timeline-zoom-slider');
if (zoomSlider) {
    const applyZoom = (val) => {
        document.documentElement.style.setProperty('--timeline-zoom', val);
        const pct = val * 100;
        
        // Direct inline style overrides to bypass browser style caching
        const sourceWrapper = document.getElementById('source-timeline-wrapper');
        const editWrapper = document.getElementById('edit-timeline-wrapper');
        
        if (sourceWrapper) sourceWrapper.style.width = `${pct}%`;
        if (editWrapper) editWrapper.style.width = `${pct}%`;
    };
    
    // Apply initial zoom
    applyZoom(zoomSlider.value);
    
    zoomSlider.addEventListener('input', (e) => {
        applyZoom(e.target.value);
    });
}

// Playhead tracker & Drag Scrubbing logic
const sourceClipPlayhead = document.getElementById('source-clip-playhead');
const editPlayhead = document.getElementById('edit-playhead');

let activeScrubbingTrack = null; // 'source' or 'edit'
let isScrubbingPlayhead = false;

function isPlayingHighlightsReel() {
    if (!previewPlayer || !previewPlayer.src) return false;
    return previewPlayer.src.includes('highlights_');
}

function updatePlayheads() {
    if (!previewPlayer) return;
    
    const isHighlights = isPlayingHighlightsReel();
    const isOriginal = !isHighlights;
    const currentTime = previewPlayer.currentTime || 0;
    
    if (isOriginal) {
        if (editPlayhead) editPlayhead.style.display = 'none';
        if (sourceClipPlayhead) {
            const timelineMaxDur = getTimelineMaxDuration();
            const posPct = Math.max(0, Math.min(100, (currentTime / (timelineMaxDur || 1)) * 100));
            sourceClipPlayhead.style.left = `${posPct}%`;
            sourceClipPlayhead.style.display = 'block';

            // Auto update clip in inspector as playhead moves across source timeline
            if (!activeScrubbingTrack && appState.clips && appState.clips.length > 0) {
                const activeClip = appState.clips.find(c => currentTime >= c.start && currentTime <= c.end);
                if (activeClip && appState.selectedClip !== activeClip) {
                    showClipInInspector(activeClip, false);
                }
            }
        }
    } else {
        if (sourceClipPlayhead) sourceClipPlayhead.style.display = 'none';
        if (editPlayhead) {
            const compiledReel = appState.generatedResults[appState.strategy];
            const reelDur = compiledReel ? compiledReel.duration : (previewPlayer.duration || 1);
            
            if (reelDur > 0) {
                const posPct = Math.max(0, Math.min(100, (currentTime / reelDur) * 100));
                editPlayhead.style.left = `${posPct}%`;
                editPlayhead.style.display = 'block';
            } else {
                editPlayhead.style.display = 'block';
            }
        }
    }
}

function getSourceVideoUrl() {
    if (appState.videoObjectUrl) return appState.videoObjectUrl;
    if (appState.previewFilename && appState.sessionId) return `/uploads/${appState.sessionId}/${appState.previewFilename}`;
    if (appState.videoFilename && appState.sessionId) return `/uploads/${appState.sessionId}/${appState.videoFilename}`;
    return null;
}

// Draggable Playhead Scrubbing Handlers
function setupPlayheadDragging(playheadEl, wrapperEl, isEditTrack = false) {
    if (!playheadEl || !wrapperEl) return;
    
    const trackName = isEditTrack ? 'edit' : 'source';

    const performScrub = (e) => {
        if (activeScrubbingTrack !== trackName) return;

        const rect = wrapperEl.getBoundingClientRect();
        if (rect.width <= 0) return;

        const mouseX = Math.max(0, Math.min(e.clientX - rect.left, rect.width));
        const pct = mouseX / rect.width;
        playheadEl.style.left = `${(pct * 100).toFixed(2)}%`;

        const currentlyHighlights = isPlayingHighlightsReel();
        
        if (!isEditTrack) {
            // Source timeline scrubbing
            if (currentlyHighlights) {
                const sourceUrl = getSourceVideoUrl();
                if (sourceUrl) {
                    previewPlayer.src = sourceUrl;
                    previewPlayer.load();
                }
            }
            const timelineMaxDur = getTimelineMaxDuration();
            const targetTime = pct * timelineMaxDur;
            if (previewPlayer.duration && !isNaN(previewPlayer.duration)) {
                previewPlayer.currentTime = Math.max(0, Math.min(previewPlayer.duration, targetTime));
            } else {
                previewPlayer.currentTime = targetTime;
            }
            // Sync inspector clip info during manual playhead drag
            if (appState.clips && appState.clips.length > 0) {
                const matchingClip = appState.clips.find(c => targetTime >= c.start && targetTime <= c.end);
                if (matchingClip && appState.selectedClip !== matchingClip) {
                    showClipInInspector(matchingClip, false);
                }
            }
        } else {
            // Edit timeline scrubbing
            const compiledReel = appState.generatedResults[appState.strategy];
            if (!compiledReel) return;

            if (!currentlyHighlights || !previewPlayer.src || !previewPlayer.src.includes(compiledReel.video_url)) {
                const reelBustUrl = `${compiledReel.video_url}?t=${Date.now()}`;
                previewPlayer.src = reelBustUrl;
                previewPlayer.load();
            }

            const reelDur = compiledReel.duration || (previewPlayer.duration || 1);
            const targetTime = pct * reelDur;
            if (previewPlayer.duration && !isNaN(previewPlayer.duration)) {
                previewPlayer.currentTime = Math.max(0, Math.min(previewPlayer.duration, targetTime));
            } else {
                previewPlayer.currentTime = targetTime;
            }
        }
    };

    wrapperEl.addEventListener('mousedown', (e) => {
        if (e.target.closest('.timeline-clip') && !e.target.classList.contains('playhead-knob') && !e.target.classList.contains('timeline-playhead')) {
            return;
        }
        activeScrubbingTrack = trackName;
        isScrubbingPlayhead = true;
        performScrub(e);
    });

    window.addEventListener('mousemove', (e) => {
        if (activeScrubbingTrack === trackName) {
            performScrub(e);
        }
    });

    window.addEventListener('mouseup', () => {
        if (activeScrubbingTrack === trackName) {
            activeScrubbingTrack = null;
            isScrubbingPlayhead = false;
        }
    });
}

if (previewPlayer) {
    previewPlayer.addEventListener('timeupdate', () => {
        if (!activeScrubbingTrack) updatePlayheads();
    });
    previewPlayer.addEventListener('play', updatePlayheads);
    previewPlayer.addEventListener('pause', updatePlayheads);
    previewPlayer.addEventListener('seeking', updatePlayheads);
    previewPlayer.addEventListener('seeked', updatePlayheads);
}

// Initialize playhead drag scrubbing for source and edit wrappers
setupPlayheadDragging(sourceClipPlayhead, document.getElementById('source-timeline-wrapper'), false);
setupPlayheadDragging(editPlayhead, document.getElementById('edit-timeline-wrapper'), true);

// Setup Interactive Beat Ticks editing
function setupInteractiveBeats() {
    const beatTrack = document.getElementById('beat-track');
    if (!beatTrack) return;
    
    // 1. Click on empty space to ADD a beat tick
    beatTrack.addEventListener('click', (e) => {
        if (e.target.closest('.beat-tick')) return;
        
        const rect = beatTrack.getBoundingClientRect();
        const clickX = e.clientX - rect.left;
        
        const timelineMaxDur = getTimelineMaxDuration();
        if (timelineMaxDur <= 0) return;
        
        const clickedTime = (clickX / rect.width) * timelineMaxDur;
        
        appState.beats.push(parseFloat(clickedTime.toFixed(3)));
        appState.beats = [...new Set(appState.beats)].sort((a, b) => a - b);
        
        renderTimeline();
    });
    
    // Dragging variables
    let dragTick = null;
    let originalTime = null;
    
    beatTrack.addEventListener('mousedown', (e) => {
        const tick = e.target.closest('.beat-tick');
        if (!tick) return;
        
        e.preventDefault();
        e.stopPropagation();
        
        dragTick = tick;
        originalTime = parseFloat(tick.dataset.beatTime);
        
        const onMouseMove = (moveEvent) => {
            if (!dragTick) return;
            const rect = beatTrack.getBoundingClientRect();
            const mouseX = moveEvent.clientX - rect.left;
            
            let dragPct = (mouseX / rect.width) * 100;
            dragPct = Math.max(0, Math.min(100, dragPct));
            dragTick.style.left = `${dragPct}%`;
        };
        
        const onMouseUp = (upEvent) => {
            if (dragTick) {
                const rect = beatTrack.getBoundingClientRect();
                const mouseX = upEvent.clientX - rect.left;
                
                const timelineMaxDur = getTimelineMaxDuration();
                let newTime = (mouseX / rect.width) * timelineMaxDur;
                newTime = Math.max(0, Math.min(timelineMaxDur, newTime));
                
                appState.beats = appState.beats.filter(b => Math.abs(b - originalTime) > 0.01);
                appState.beats.push(parseFloat(newTime.toFixed(3)));
                appState.beats = [...new Set(appState.beats)].sort((a, b) => a - b);
                
                dragTick = null;
                renderTimeline();
            }
            document.removeEventListener('mousemove', onMouseMove);
            document.removeEventListener('mouseup', onMouseUp);
        };
        
        document.addEventListener('mousemove', onMouseMove);
        document.addEventListener('mouseup', onMouseUp);
    });
    
    // Dismiss context menu on click anywhere
    document.addEventListener('click', () => {
        const menu = document.getElementById('beat-context-menu');
        if (menu) menu.classList.add('hidden');
    });
    
    // Context menu delete beat marker click event
    const deleteBeatMenuItem = document.getElementById('delete-beat-menu-item');
    if (deleteBeatMenuItem) {
        deleteBeatMenuItem.addEventListener('click', () => {
            const beatTime = appState.pendingDeleteBeatTime;
            if (beatTime === undefined || beatTime === null) return;
            
            if (beatTime === 0 || Math.abs(beatTime - appState.audioDuration) < 0.05) {
                alert("Cannot delete start or end beat boundaries.");
                return;
            }
            
            appState.beats = appState.beats.filter(b => Math.abs(b - beatTime) > 0.01);
            renderTimeline();
            
            const menu = document.getElementById('beat-context-menu');
            if (menu) menu.classList.add('hidden');
        });
    }
}

// Call on startup
setupInteractiveBeats();
setupProjectSessionHandlers();

function setupProjectSessionHandlers() {
    const saveProjectBtn = document.getElementById('save-project-btn');
    const loadProjectBtn = document.getElementById('load-project-btn');
    const resetSessionBtn = document.getElementById('reset-session-btn');
    const projectFileInput = document.getElementById('project-file-input');
    
    if (saveProjectBtn) {
        saveProjectBtn.addEventListener('click', async () => {
            if (!appState.sessionId) return;
            
            const defaultFileName = `clipedit_session_${appState.sessionId.substring(0, 8)}.json`;
            const userFileName = await showCustomPrompt(
                'Enter a filename for your saved project session file:', 
                'Save Session', 
                defaultFileName
            );
            
            if (userFileName === null) return; // User cancelled prompt
            
            const finalFileName = userFileName.trim() ? (userFileName.trim().endsWith('.json') ? userFileName.trim() : `${userFileName.trim()}.json`) : defaultFileName;
            
            const projectData = {
                project_version: "2.0",
                session_id: appState.sessionId,
                video_filename: appState.videoFilename,
                preview_filename: appState.previewFilename,
                audio_filename: appState.audioFilename,
                beats: appState.beats,
                clips: appState.clips,
                waveform: appState.waveform,
                video_waveform: appState.videoWaveform || [],
                tempo: appState.tempo,
                audio_duration: appState.audioDuration,
                manual_exclusions: Array.from(appState.manualExclusions),
                manual_inclusions: Array.from(appState.manualInclusions),
                strategy: appState.strategy,
                sound_blend: appState.soundBlend !== undefined ? appState.soundBlend : 50,
                fade_duration: parseFloat(fadeDurationInput.value),
                fade_in_duration: fadeInDurationInput ? parseFloat(fadeInDurationInput.value) : 0.0,
                highres_filename: appState.highresFilename || null,
                clip_order: appState.clipOrder || null,
                generated_results: appState.generatedResults || {}
            };
            
            const jsonString = JSON.stringify(projectData, null, 4);

            // Native OS Save File Dialog via File System Access API
            if (window.showSaveFilePicker) {
                try {
                    const handle = await window.showSaveFilePicker({
                        suggestedName: finalFileName,
                        types: [{
                            description: 'ClipEdit Project Session (*.json)',
                            accept: { 'application/json': ['.json'] }
                        }]
                    });
                    const writable = await handle.createWritable();
                    await writable.write(jsonString);
                    await writable.close();
                    showCustomAlert('Project session saved successfully!', 'Session Saved');
                    return;
                } catch (err) {
                    if (err.name === 'AbortError') return; // User cancelled native save dialog
                    console.warn('showSaveFilePicker failed, falling back to download anchor:', err);
                }
            }

            // Fallback to standard download anchor with user specified filename
            const blob = new Blob([jsonString], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = finalFileName;
            a.click();
            URL.revokeObjectURL(url);
        });
    }
    
    if (loadProjectBtn && projectFileInput) {
        loadProjectBtn.addEventListener('click', () => {
            projectFileInput.click();
        });
        
        projectFileInput.addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (file) {
                loadProjectFile(file);
            }
            projectFileInput.value = ''; // Reset to allow loading same file again
        });
    }

    if (resetSessionBtn) {
        resetSessionBtn.addEventListener('click', async () => {
            const confirmReset = await showCustomConfirm(
                'Are you sure you want to reset the current session and clear all temporary files?',
                'Reset Session'
            );
            if (!confirmReset) return;

            if (appState.sessionId) {
                try {
                    await fetch(`/api/reset/${appState.sessionId}`, { method: 'POST' });
                } catch (err) {
                    console.warn('Failed to call server reset API:', err);
                }
            }

            // Cleanly reset global app state
            appState = {
                videoFile: null,
                audioFile: null,
                jsonFile: null,
                sessionId: null,
                videoFilename: null,
                audioFilename: null,
                previewFilename: null,
                beats: [],
                clips: [],
                waveform: [],
                videoWaveform: [],
                tempo: 120,
                audioDuration: 0,
                strategy: 'full',
                soundBlend: 50,
                manualExclusions: new Set(),
                manualInclusions: new Set(),
                generatedResults: {}
            };

            if (appState.videoObjectUrl) {
                URL.revokeObjectURL(appState.videoObjectUrl);
                appState.videoObjectUrl = null;
            }

            // Reset UI Labels & Cards
            if (videoText) videoText.innerText = 'Drag & drop MP4 clip(s) or click';
            if (videoInfo) {
                videoInfo.innerText = '';
                videoInfo.style.display = 'none';
            }
            const highresVideoText = document.getElementById('highres-video-text');
            const highresVideoInfo = document.getElementById('highres-video-info');
            if (highresVideoText) highresVideoText.innerText = 'Drag & drop high-res MP4';
            if (highresVideoInfo) {
                highresVideoInfo.innerText = '';
                highresVideoInfo.style.display = 'none';
            }
            if (musicText) musicText.innerText = 'Drag & drop MP3 or click';
            if (musicInfo) {
                musicInfo.innerText = '';
                musicInfo.style.display = 'none';
            }
            if (jsonText) jsonText.innerText = 'Drag & drop AI JSON or click';
            if (jsonInfo) {
                jsonInfo.innerText = '';
                jsonInfo.style.display = 'none';
            }

            // Reset File Inputs
            if (videoInput) videoInput.value = '';
            const highresVideoInput = document.getElementById('highres-video-input');
            if (highresVideoInput) highresVideoInput.value = '';
            if (musicInput) musicInput.value = '';
            if (jsonInput) jsonInput.value = '';

            // Reset Player
            if (previewPlayer) {
                previewPlayer.pause();
                previewPlayer.removeAttribute('src');
                previewPlayer.load();
                previewPlayer.classList.add('hidden');
            }
            if (playerPlaceholder) playerPlaceholder.classList.remove('hidden');

            // Hide Panels
            if (timelinePanel) timelinePanel.classList.add('hidden');
            const inspectorPanel = document.getElementById('inspector-panel');
            if (inspectorPanel) inspectorPanel.classList.add('hidden');

            // Reset Buttons & Badges
            if (saveProjectBtn) saveProjectBtn.disabled = true;
            if (analyzeBtn) analyzeBtn.disabled = true;
            if (downloadLink) downloadLink.classList.add('hidden');
            if (envStatus) envStatus.innerText = 'Idle';

            showCustomAlert('Session has been reset successfully.', 'Session Reset');
        });
    }
}

async function loadProjectFile(file) {
    const reader = new FileReader();
    reader.onload = async (e) => {
        try {
            const projectData = JSON.parse(e.target.result);
            if (projectData.project_version !== '2.0') {
                showCustomAlert("Unsupported project file version.", "Load Project Error");
                return;
            }
            
            // Check if files exist on server
            const checkRes = await fetch('/api/project/check', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    session_id: projectData.session_id,
                    video_filename: projectData.video_filename,
                    audio_filename: projectData.audio_filename
                })
            });
            
            if (!checkRes.ok) {
                throw new Error(`Server check returned status ${checkRes.status}`);
            }
            
            const checkData = await checkRes.json();
            
            if (checkData.exists) {
                // Restore state immediately
                appState.sessionId = projectData.session_id;
                appState.videoFilename = projectData.video_filename;
                appState.previewFilename = projectData.preview_filename;
                appState.audioFilename = projectData.audio_filename;
                appState.beats = projectData.beats;
                appState.clips = projectData.clips;
                appState.waveform = projectData.waveform || [];
                appState.videoWaveform = projectData.video_waveform || [];
                appState.manualExclusions = new Set(projectData.manual_exclusions || []);
                appState.manualInclusions = new Set(projectData.manual_inclusions || []);
                appState.strategy = projectData.strategy || 'full';
                appState.soundBlend = projectData.sound_blend !== undefined ? projectData.sound_blend : 50;
                if (soundBlendSlider) {
                    soundBlendSlider.value = appState.soundBlend;
                }
                if (soundBlendVal) {
                    soundBlendVal.innerText = `${appState.soundBlend}%`;
                }
                appState.tempo = projectData.tempo || 120;
                appState.audioDuration = projectData.audio_duration || 0;
                appState.generatedResults = {};
                appState.highresFilename = projectData.highres_filename || null;
                
                // If video_waveform was not saved in project file, re-extract from server video file
                if ((!appState.videoWaveform || appState.videoWaveform.length === 0) && appState.videoFilename) {
                    try {
                        const videoUrl = `/uploads/${appState.sessionId}/${appState.videoFilename}`;
                        const response = await fetch(videoUrl);
                        if (response.ok) {
                            const blob = await response.blob();
                            const file = new File([blob], appState.videoFilename, { type: 'video/mp4' });
                            extractVideoWaveform(file);
                        }
                    } catch (e) {
                        console.warn('Could not re-extract video waveform on project load:', e);
                    }
                }
                
                if (appState.highresFilename) {
                    const highresText = document.getElementById('highres-video-text');
                    const highresInfo = document.getElementById('highres-video-info');
                    if (highresText) highresText.innerText = 'High-Res Video Loaded';
                    if (highresInfo) {
                        highresInfo.innerText = `${appState.highresFilename}`;
                        highresInfo.style.display = 'block';
                    }
                }
                
                if (fadeDurationInput) {
                    fadeDurationInput.value = projectData.fade_duration || 2.0;
                    fadeDurationVal.innerText = `${fadeDurationInput.value}s`;
                }
                if (fadeInDurationInput) {
                    fadeInDurationInput.value = projectData.fade_in_duration || 0.0;
                    fadeInDurationVal.innerText = `${fadeInDurationInput.value}s`;
                }
                
                // Update strategy buttons
                if (appState.strategy === 'full') {
                    stratFullBtn.classList.add('active');
                    stratPremiumBtn.classList.remove('active');
                } else {
                    stratPremiumBtn.classList.add('active');
                    stratFullBtn.classList.remove('active');
                }
                
                // Show player
                playerPlaceholder.classList.add('hidden');
                previewPlayer.classList.remove('hidden');
                previewPlayer.src = `/uploads/${appState.sessionId}/${appState.previewFilename}`;
                previewPlayer.load();
                
                const saveBtn = document.getElementById('save-project-btn');
                if (saveBtn) saveBtn.disabled = false;
                envStatus.innerText = 'Ready';
                
                // Restore composition details
                appState.clipOrder = projectData.clip_order || null;
                appState.generatedResults = projectData.generated_results || {};
                
                // Hide any previous edit track section and reset timeline display
                if (editTrackSection) editTrackSection.classList.add('hidden');
                renderTimeline();
                
                // Restore composition timeline view if available
                if (appState.generatedResults && appState.generatedResults[appState.strategy]) {
                    const cached = appState.generatedResults[appState.strategy];
                    downloadLink.href = cached.video_url;
                    downloadLink.classList.remove('hidden');
                    
                    playerPlaceholder.classList.add('hidden');
                    previewPlayer.classList.remove('hidden');
                    previewPlayer.src = `${cached.video_url}?t=${Date.now()}`;
                    previewPlayer.load();
                    
                    renderEditTimeline(cached.timeline, cached.video_url);
                }
                
                timelinePanel.classList.remove('hidden');
                timelinePanel.scrollIntoView({ behavior: 'smooth' });
                
                showCustomAlert("Project loaded successfully!", "Session Loaded");
            } else {
                // Files are missing from the server
                const confirmRestore = await showCustomConfirm(
                    `This project session has expired or is missing from the server.\n\n` +
                    `To restore it, please select the original files:\n` +
                    `- Video: ${projectData.video_filename}\n` +
                    `- Audio: ${projectData.audio_filename}\n\n` +
                    `Click Confirm, then select these files in the media upload panel. Your custom timeline configuration will be restored automatically.`,
                    "Session Expired"
                );
                
                if (confirmRestore) {
                    // Set as pending restore project
                    appState.sessionId = projectData.session_id; // reuse session ID!
                    appState.pendingProjectToRestore = projectData;
                    
                    showCustomAlert("Please select the Video and Audio files in the upload zones now, then click 'Analyze Media'.", "Action Required");
                }
            }
        } catch (err) {
            console.error(err);
            showCustomAlert("Failed to parse project file: " + err.message, "Load Project Error");
        }
    };
    reader.readAsText(file);
}

// Draw waveform SVG path representing the audio peaks
function drawWaveform(containerId, peaks, limitDur = null, totalDur = null, colors = ['#f472b6', '#c084fc']) {
    const container = document.getElementById(containerId);
    if (!container) return;
    
    container.innerHTML = '';
    if (!peaks || peaks.length === 0) return;
    
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'waveform-svg');
    svg.setAttribute('viewBox', `0 0 ${peaks.length} 48`);
    svg.setAttribute('preserveAspectRatio', 'none');

    // Gradient definitions
    const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
    const grad = document.createElementNS('http://www.w3.org/2000/svg', 'linearGradient');
    const gradId = `grad-${containerId}`;
    grad.setAttribute('id', gradId);
    grad.setAttribute('x1', '0%');
    grad.setAttribute('y1', '0%');
    grad.setAttribute('x2', '100%');
    grad.setAttribute('y2', '0%');

    const stop1 = document.createElementNS('http://www.w3.org/2000/svg', 'stop');
    stop1.setAttribute('offset', '0%');
    stop1.setAttribute('stop-color', colors[0] || '#f472b6');

    const stop2 = document.createElementNS('http://www.w3.org/2000/svg', 'stop');
    stop2.setAttribute('offset', '100%');
    stop2.setAttribute('stop-color', colors[1] || '#c084fc');

    grad.appendChild(stop1);
    grad.appendChild(stop2);
    defs.appendChild(grad);
    svg.appendChild(defs);

    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('stroke', `url(#${gradId})`);
    path.setAttribute('stroke-width', '2.2');
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke-linecap', 'round');
    
    let d = '';
    peaks.forEach((peak, i) => {
        const h = Math.max(1, peak * 21);
        const yTop = 24 - h;
        const yBottom = 24 + h;
        d += `M ${i} ${yTop.toFixed(1)} L ${i} ${yBottom.toFixed(1)} `;
    });
    path.setAttribute('d', d);
    svg.appendChild(path);
    
    container.appendChild(svg);
}

function updateClipAdjustments(clipId, updates) {
    const cidStr = String(clipId);
    // 1. Update in appState.clips
    if (appState.clips) {
        const srcClip = appState.clips.find(c => String(c.id) === cidStr || String(c.clip_id) === cidStr);
        if (srcClip) {
            Object.assign(srcClip, updates);
        }
    }
    // 2. Update in appState.generatedResults / highlights compiled timeline items
    if (appState.generatedResults) {
        Object.values(appState.generatedResults).forEach(res => {
            if (res && res.timeline) {
                res.timeline.forEach(item => {
                    if (String(item.clip_id) === cidStr || String(item.id) === cidStr) {
                        Object.assign(item, updates);
                    }
                });
            }
        });
    }
    // 3. Update in appState.selectedClip if active
    if (appState.selectedClip && (String(appState.selectedClip.id) === cidStr || String(appState.selectedClip.clip_id) === cidStr)) {
        Object.assign(appState.selectedClip, updates);
    }
}

function applyAdjustmentToAllClips(updates) {
    if (appState.clips) {
        appState.clips.forEach(clip => {
            const cid = String(clip.id || clip.clip_id);
            updateClipAdjustments(cid, updates);
        });
    }
}

function showClipInInspector(clip, isHighlights = false, timelineStart = null, timelineEnd = null) {
    const inspectorPanel = document.getElementById('inspector-panel');
    const inspectorContent = document.getElementById('inspector-content');
    if (!inspectorPanel || !inspectorContent) return;
    
    inspectorPanel.classList.remove('hidden');
    
    const id = clip.id || clip.clip_id || 'N/A';
    appState.selectedClip = clip;
    appState.selectedClipIsHighlights = isHighlights;
    const score = clip.score !== undefined ? clip.score : 0.5;
    const desc = clip.description || 'Visual Clip';
    const sharpness = clip.sharpness !== undefined ? clip.sharpness : 1.0;
    const stability = clip.stability !== undefined ? clip.stability : 1.0;
    const colorfulness = clip.colorfulness !== undefined ? clip.colorfulness : 1.0;
    const start = clip.start !== undefined ? clip.start : (clip.clip_start !== undefined ? clip.clip_start : 0);
    const end = clip.end !== undefined ? clip.end : (clip.clip_end !== undefined ? clip.clip_end : 0);
    const duration = clip.duration !== undefined ? clip.duration : (end - start);
    
    let html = `
        <div class="inspector-row">
            <span class="inspector-label">Clip ID:</span>
            <span class="inspector-value" style="font-weight:700; color:var(--accent-purple);">#${id}</span>
        </div>
        <div class="inspector-row">
            <span class="inspector-label">Source Range:</span>
            <span class="inspector-value">${start.toFixed(2)}s - ${end.toFixed(2)}s (${duration.toFixed(2)}s)</span>
        </div>
    `;
    
    if (isHighlights && timelineStart !== null && timelineEnd !== null) {
        html += `
            <div class="inspector-row">
                <span class="inspector-label">Reel Position:</span>
                <span class="inspector-value" style="font-weight:700; color:var(--accent-pink);">${timelineStart.toFixed(2)}s - ${timelineEnd.toFixed(2)}s</span>
            </div>
        `;
    }
    
    const cinematicScore = clip.cinematic_score !== undefined && clip.cinematic_score !== null ? clip.cinematic_score : null;
    const storyScore = clip.story_score !== undefined && clip.story_score !== null ? clip.story_score : null;
    
    html += `
        <div class="inspector-row">
            <span class="inspector-label">Aesthetic score:</span>
            <span class="inspector-value" style="font-weight:700; color:var(--accent-indigo);">${score.toFixed(2)}</span>
        </div>
        ${cinematicScore !== null ? `
        <div class="inspector-row" style="display:flex; justify-content:space-between; font-size:11px; color:var(--accent-pink); border-bottom:none; padding-top:2px;">
            <span>🎬 Cinematic: ${(cinematicScore * 100).toFixed(0)}%</span>
            <span>📖 Story Value: ${(storyScore * 100).toFixed(0)}%</span>
        </div>` : ''}
        <div class="inspector-row" style="display:flex; justify-content:space-between; font-size:11px; color:var(--text-secondary); border-bottom:none; padding-top:4px;">
            <span>Sharpness: ${(sharpness * 100).toFixed(0)}%</span>
            <span>Stability: ${(stability * 100).toFixed(0)}%</span>
            <span>Colorfulness: ${(colorfulness * 100).toFixed(0)}%</span>
        </div>
        <div class="inspector-row" style="border-bottom:none; margin-top:4px; padding-bottom:0;">
            <span class="inspector-label">Analysis Reason & Gemini Description:</span>
        </div>
        <div class="inspector-desc">${desc}</div>
    `;

    const hasKm = clip.key_moment !== undefined && clip.key_moment !== null;
    html += `
        <div class="inspector-row" style="border-top: 1px solid rgba(255,255,255,0.05); margin-top: 12px; padding-top: 12px; display: flex; flex-direction: column; gap: 8px;">
            <div style="display: flex; justify-content: space-between; align-items: center; font-size: 11px;">
                <span class="inspector-label" style="color:#fff;">🎯 Peak Beat Moment:</span>
                <span class="inspector-value" style="color:var(--accent-pink); font-weight:700;">
                    ${hasKm ? `${clip.key_moment.toFixed(2)}s` : 'Not Set'}
                </span>
            </div>
            <div style="display: flex; gap: 8px; width: 100%;">
                <button id="inspector-mark-km-btn" class="btn-primary" style="flex:1; font-size:11px; padding: 6px 10px; background: var(--accent-pink); border-color: var(--accent-pink);" title="Keyboard shortcut: Press 'X'">
                    ⭐ Mark Peak at Playhead (X)
                </button>
                ${hasKm ? `
                    <button id="inspector-clear-km-btn" style="background: rgba(239, 68, 68, 0.2); border: 1px solid #ef4444; color: #ef4444; border-radius: 4px; padding: 6px 10px; font-size: 11px; cursor: pointer;">
                        Clear
                    </button>
                ` : ''}
            </div>
            <div style="font-size: 10px; color: var(--text-secondary); font-style: italic;">
                Center this clip around the playhead when trimming to the beat. Press <strong>X</strong> anytime during playback to mark playhead.
            </div>
        </div>
    `;
    
    // Add dynamic basic edit functions (volume, speed setting override, resize zoom, rotation transpose)
    const initVol = clip.volume !== undefined ? clip.volume : 100;
    const volText = initVol === 100 ? '100% (Original Audio)' : (initVol === 0 ? '0% (Soundtrack Only)' : `${initVol}%`);

    html += `
        <div class="inspector-row" style="border-top: 1px solid rgba(255,255,255,0.05); margin-top: 12px; padding-top: 12px; display: flex; flex-direction: column; gap: 10px;">
            <div style="font-weight: 700; color: #fff; font-size: 11px; margin-bottom: 4px; text-transform: uppercase; letter-spacing: 0.5px;">🎬 Clip Adjustments</div>
            
            <!-- Sound Volume -->
            <div style="display: flex; flex-direction: column; gap: 4px;">
                <div style="display: flex; justify-content: space-between; font-size: 11px; color: var(--text-secondary);">
                    <span>Sound Volume:</span>
                    <span id="inspector-vol-val" style="color: #fff; font-weight: 700;">${volText}</span>
                </div>
                <input type="range" id="inspector-vol-slider" min="0" max="100" value="${initVol}" style="width: 100%; height: 4px; background: rgba(255,255,255,0.1); border-radius: 2px; outline: none; -webkit-appearance: none;">
                <label style="font-size:10px; color:var(--text-secondary); cursor:pointer; display:flex; align-items:center; gap:4px; margin-top:2px;">
                    <input type="checkbox" id="apply-all-vol"> Apply volume to all clips
                </label>
            </div>
            
            <!-- Speed Override -->
            <div style="display: flex; flex-direction: column; gap: 4px; margin-top: 4px;">
                <div style="display: flex; align-items: center; justify-content: space-between;">
                    <div style="display: flex; align-items: center; gap: 6px;">
                        <input type="checkbox" id="inspector-speed-enable" style="cursor: pointer;">
                        <label for="inspector-speed-enable" style="font-size: 11px; color: var(--text-secondary); cursor: pointer;">Override Speed</label>
                    </div>
                </div>
                <div style="display: flex; align-items: center; gap: 8px; margin-left: 20px;">
                    <input type="number" id="inspector-speed-input" min="0.5" max="50.0" step="0.1" value="1.0" style="width: 60px; background: rgba(0,0,0,0.2); border: 1px solid rgba(255,255,255,0.1); color: #fff; padding: 2px 6px; border-radius: 4px; font-size: 11px;" disabled>
                    <span style="font-size: 11px; color: var(--text-secondary);">x (0.5 - 50.0)</span>
                </div>
                <label style="font-size:10px; color:var(--text-secondary); cursor:pointer; display:flex; align-items:center; gap:4px; margin-top:2px; margin-left:20px;">
                    <input type="checkbox" id="apply-all-speed"> Apply speed to all clips
                </label>
            </div>
            
            <!-- Resize / Scale -->
            <div style="display: flex; flex-direction: column; gap: 4px; margin-top: 4px;">
                <div style="display: flex; justify-content: space-between; font-size: 11px; color: var(--text-secondary);">
                    <span>Resize (Scale):</span>
                    <span id="inspector-resize-val" style="color: #fff; font-weight: 700;">100%</span>
                </div>
                <input type="range" id="inspector-resize-slider" min="0" max="500" value="100" style="width: 100%; height: 4px; background: rgba(255,255,255,0.1); border-radius: 2px; outline: none; -webkit-appearance: none;">
                <label style="font-size:10px; color:var(--text-secondary); cursor:pointer; display:flex; align-items:center; gap:4px; margin-top:2px;">
                    <input type="checkbox" id="apply-all-resize"> Apply scale to all clips
                </label>
            </div>
            
            <!-- Rotation -->
            <div style="display: flex; flex-direction: column; gap: 4px; margin-top: 4px;">
                <div style="display: flex; justify-content: space-between; align-items: center;">
                    <span style="font-size: 11px; color: var(--text-secondary);">Rotation:</span>
                    <select id="inspector-rotation-select" style="background: rgba(0,0,0,0.2); border: 1px solid rgba(255,255,255,0.1); color: #fff; padding: 2px 6px; border-radius: 4px; font-size: 11px; outline: none; cursor: pointer;">
                        <option value="0">0° (Normal)</option>
                        <option value="90">90° CW</option>
                        <option value="180">180°</option>
                        <option value="270">270° CW</option>
                    </select>
                </div>
                <label style="font-size:10px; color:var(--text-secondary); cursor:pointer; display:flex; align-items:center; gap:4px; margin-top:2px;">
                    <input type="checkbox" id="apply-all-rotation"> Apply rotation to all clips
                </label>
            </div>
        </div>
    `;
    
    inspectorContent.innerHTML = html;

    const markKmBtn = document.getElementById('inspector-mark-km-btn');
    const clearKmBtn = document.getElementById('inspector-clear-km-btn');
    
    if (markKmBtn) {
        markKmBtn.addEventListener('click', () => {
            if (previewPlayer && !isNaN(previewPlayer.currentTime)) {
                const now = previewPlayer.currentTime;
                updateClipAdjustments(id, { key_moment: now });
                showClipInInspector(clip, isHighlights, timelineStart, timelineEnd);
                renderTimeline();
            }
        });
    }
    
    if (clearKmBtn) {
        clearKmBtn.addEventListener('click', () => {
            updateClipAdjustments(id, { key_moment: undefined });
            showClipInInspector(clip, isHighlights, timelineStart, timelineEnd);
            renderTimeline();
        });
    }

    // Set initial values and wire up listeners for Basic Edit Controls
    const volSlider = document.getElementById('inspector-vol-slider');
    const volVal = document.getElementById('inspector-vol-val');
    const applyAllVol = document.getElementById('apply-all-vol');
    
    const speedEnable = document.getElementById('inspector-speed-enable');
    const speedInput = document.getElementById('inspector-speed-input');
    const applyAllSpeed = document.getElementById('apply-all-speed');

    const resizeSlider = document.getElementById('inspector-resize-slider');
    const resizeVal = document.getElementById('inspector-resize-val');
    const applyAllResize = document.getElementById('apply-all-resize');

    const rotationSelect = document.getElementById('inspector-rotation-select');
    const applyAllRotation = document.getElementById('apply-all-rotation');

    if (volSlider && volVal) {
        const curVol = clip.volume !== undefined ? clip.volume : 100;
        volSlider.value = curVol;
        volVal.innerText = curVol === 100 ? '100% (Original Audio)' : (curVol === 0 ? '0% (Soundtrack Only)' : `${curVol}%`);
        
        const processVolUpdate = (val) => {
            if (applyAllVol && applyAllVol.checked) {
                applyAdjustmentToAllClips({ volume: val });
            } else {
                updateClipAdjustments(id, { volume: val });
            }
        };

        volSlider.addEventListener('input', (e) => {
            const val = parseInt(e.target.value, 10);
            volVal.innerText = val === 100 ? '100% (Original Audio)' : (val === 0 ? '0% (Soundtrack Only)' : `${val}%`);
            processVolUpdate(val);
        });

        if (applyAllVol) {
            applyAllVol.addEventListener('change', (e) => {
                if (e.target.checked) {
                    processVolUpdate(parseInt(volSlider.value, 10));
                }
            });
        }
    }

    if (speedEnable && speedInput) {
        const hasSpeed = clip.custom_speed !== undefined && clip.custom_speed !== null;
        speedEnable.checked = hasSpeed;
        speedInput.disabled = !hasSpeed;
        speedInput.value = hasSpeed ? clip.custom_speed : 1.0;

        const processSpeedUpdate = (val) => {
            if (applyAllSpeed && applyAllSpeed.checked) {
                applyAdjustmentToAllClips({ custom_speed: val });
            } else {
                updateClipAdjustments(id, { custom_speed: val });
            }
        };
        
        speedEnable.addEventListener('change', (e) => {
            const active = e.target.checked;
            speedInput.disabled = !active;
            const val = active ? parseFloat(speedInput.value) : undefined;
            processSpeedUpdate(val);
        });
        
        speedInput.addEventListener('input', (e) => {
            let val = parseFloat(e.target.value);
            if (isNaN(val)) val = 1.0;
            if (val < 0.5) val = 0.5;
            if (val > 50.0) val = 50.0;
            processSpeedUpdate(val);
        });

        if (applyAllSpeed) {
            applyAllSpeed.addEventListener('change', (e) => {
                if (e.target.checked) {
                    const active = speedEnable.checked;
                    const val = active ? parseFloat(speedInput.value) : undefined;
                    processSpeedUpdate(val);
                }
            });
        }
    }

    if (resizeSlider && resizeVal) {
        const curResize = clip.resize !== undefined ? clip.resize : 100;
        resizeSlider.value = curResize;
        resizeVal.innerText = `${curResize}%`;

        const processResizeUpdate = (val) => {
            if (applyAllResize && applyAllResize.checked) {
                applyAdjustmentToAllClips({ resize: val });
            } else {
                updateClipAdjustments(id, { resize: val });
            }
        };

        resizeSlider.addEventListener('input', (e) => {
            const val = parseInt(e.target.value, 10);
            resizeVal.innerText = `${val}%`;
            processResizeUpdate(val);
        });

        if (applyAllResize) {
            applyAllResize.addEventListener('change', (e) => {
                if (e.target.checked) {
                    processResizeUpdate(parseInt(resizeSlider.value, 10));
                }
            });
        }
    }

    if (rotationSelect) {
        const curRot = clip.rotation !== undefined ? clip.rotation : 0;
        rotationSelect.value = curRot;

        const processRotationUpdate = (val) => {
            if (applyAllRotation && applyAllRotation.checked) {
                applyAdjustmentToAllClips({ rotation: val });
            } else {
                updateClipAdjustments(id, { rotation: val });
            }
        };

        rotationSelect.addEventListener('change', (e) => {
            const val = parseInt(e.target.value, 10);
            processRotationUpdate(val);
        });

        if (applyAllRotation) {
            applyAllRotation.addEventListener('change', (e) => {
                if (e.target.checked) {
                    processRotationUpdate(parseInt(rotationSelect.value, 10));
                }
            });
        }
    }
}

// Splits modal interaction logic
let currentDetectedSplits = [];

function renderSplitsList() {
    if (!momentsSplitList) return;
    momentsSplitList.innerHTML = '';
    
    currentDetectedSplits.forEach((clip, idx) => {
        const row = document.createElement('div');
        row.style.display = 'flex';
        row.style.justifyContent = 'space-between';
        row.style.alignItems = 'center';
        row.style.padding = '8px 12px';
        row.style.background = 'rgba(255, 255, 255, 0.05)';
        row.style.border = '1px solid rgba(255, 255, 255, 0.08)';
        row.style.borderRadius = '4px';
        row.style.transition = 'all 0.2s ease';
        row.style.cursor = 'pointer';
        
        // Label info
        const info = document.createElement('div');
        info.style.display = 'flex';
        info.style.flexDirection = 'column';
        info.style.gap = '2px';
        
        const name = document.createElement('span');
        name.style.fontSize = '12px';
        name.style.fontWeight = '600';
        name.style.color = '#fff';
        name.innerText = `Segment ${clip.id}`;
        
        const times = document.createElement('span');
        times.style.fontSize = '10px';
        times.style.color = 'var(--text-secondary)';
        times.innerText = `${clip.start.toFixed(1)}s - ${clip.end.toFixed(1)}s (${clip.duration.toFixed(1)}s)`;
        
        info.appendChild(name);
        info.appendChild(times);
        
        // Toggle action buttons
        const actions = document.createElement('div');
        actions.style.display = 'flex';
        actions.style.alignItems = 'center';
        actions.style.gap = '12px';
        
        // Delete trash icon button
        const delBtn = document.createElement('button');
        delBtn.innerHTML = '🗑️';
        delBtn.style.background = 'none';
        delBtn.style.border = 'none';
        delBtn.style.color = 'var(--text-secondary)';
        delBtn.style.cursor = 'pointer';
        delBtn.style.fontSize = '12px';
        delBtn.style.padding = '4px';
        delBtn.title = "Delete/Exclude Segment";
        delBtn.addEventListener('click', (e) => {
            e.stopPropagation(); // Stop row click triggers
            currentDetectedSplits = currentDetectedSplits.filter(c => c.id !== clip.id);
            renderSplitsList();
            updateSplitsStats();
        });
        
        // Play clip in preview player on row click
        row.addEventListener('click', () => {
            // Reset standard styles on all other rows
            Array.from(momentsSplitList.children).forEach(child => {
                child.style.border = '1px solid rgba(255, 255, 255, 0.08)';
                child.style.boxShadow = 'none';
            });
            
            // Highlight clicked row
            row.style.border = '1px solid var(--accent-purple)';
            row.style.boxShadow = '0 0 10px rgba(168, 85, 247, 0.2)';
            
            if (momentsSplitPlayer) {
                const filename = appState.previewFilename || appState.videoFilename;
                const videoUrl = `/uploads/${appState.sessionId}/${filename}`;
                if (!momentsSplitPlayer.src.endsWith(videoUrl)) {
                    momentsSplitPlayer.src = videoUrl;
                    momentsSplitPlayer.load();
                }
                
                momentsSplitPlayer.currentTime = clip.start;
                momentsSplitPlayer.play();
                
                const checkTime = () => {
                    if (momentsSplitPlayer.currentTime >= clip.end) {
                        momentsSplitPlayer.pause();
                        momentsSplitPlayer.removeEventListener('timeupdate', checkTime);
                    }
                };
                
                if (momentsSplitPlayer._listener) {
                    momentsSplitPlayer.removeEventListener('timeupdate', momentsSplitPlayer._listener);
                }
                momentsSplitPlayer._listener = checkTime;
                momentsSplitPlayer.addEventListener('timeupdate', checkTime);
                
                if (momentsSplitPlayingTitle) {
                    momentsSplitPlayingTitle.innerHTML = `Playing Segment: <span style="color:var(--accent-purple); font-weight:700;">#${clip.id}</span> (${clip.start.toFixed(1)}s - ${clip.end.toFixed(1)}s)`;
                }
            }
        });
        
        actions.appendChild(delBtn);
        
        row.appendChild(info);
        row.appendChild(actions);
        
        momentsSplitList.appendChild(row);
    });
    
    updateSplitsStats();
}

function updateSplitsStats() {
    const total = currentDetectedSplits.length;
    const delay = apiDelayInput ? parseInt(apiDelayInput.value, 10) : 5;
    const estSec = total * delay;
    
    let timeStr = `${estSec}s`;
    if (estSec >= 60) {
        const m = Math.floor(estSec / 60);
        const s = estSec % 60;
        timeStr = `${m}m ${s}s`;
    }
    
    if (momentsSplitTotal) momentsSplitTotal.innerText = total;
    if (momentsSplitEstTime) momentsSplitEstTime.innerText = timeStr;
    
    if (momentsSplitProceedBtn) {
        momentsSplitProceedBtn.disabled = (total === 0);
        momentsSplitProceedBtn.style.opacity = (total === 0) ? '0.5' : '1';
    }
}

if (momentsSplitCancelBtn) {
    momentsSplitCancelBtn.addEventListener('click', () => {
        if (momentsSplitPlayer) {
            momentsSplitPlayer.pause();
            momentsSplitPlayer.src = '';
        }
        if (momentsSplitPlayingTitle) {
            momentsSplitPlayingTitle.innerText = 'No clip selected (Click a clip to play)';
        }
        if (momentsSplitModal) {
            momentsSplitModal.classList.add('hidden');
            momentsSplitModal.classList.remove('active');
        }
    });
}

if (momentsSplitProceedBtn) {
    momentsSplitProceedBtn.addEventListener('click', async () => {
        if (momentsSplitPlayer) {
            momentsSplitPlayer.pause();
            momentsSplitPlayer.src = '';
        }
        if (momentsSplitPlayingTitle) {
            momentsSplitPlayingTitle.innerText = 'No clip selected (Click a clip to play)';
        }
        
        const selectedClips = currentDetectedSplits.filter(c => c.selected).map(c => ({
            id: c.id,
            start: c.start,
            end: c.end,
            duration: c.duration
        }));
        
        if (selectedClips.length === 0) return;
        
        if (momentsSplitModal) {
            momentsSplitModal.classList.add('hidden');
            momentsSplitModal.classList.remove('active');
        }
        
        showLoader();
        updateProgressBar(40, 'Starting Gemini API analysis for selected clips...');
        
        try {
            const sessionId = appState.sessionId;
            const key = apiKeyInput.value.trim();
            const delayVal = apiDelayInput ? apiDelayInput.value : 5;
            const modelVal = modelSelect ? modelSelect.value : 'auto';
            const detectPeakCheckbox = document.getElementById('ai-detect-peak-highlight');
            const detectPeakVal = detectPeakCheckbox ? detectPeakCheckbox.checked : true;
            
            const minClipDurSlider = document.getElementById('min-clip-duration-slider');
            const minClipDurVal = minClipDurSlider ? parseFloat(minClipDurSlider.value) : 3.0;

            const genResponse = await fetch('/api/moments/generate', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    session_id: sessionId,
                    gemini_key: key,
                    delay: delayVal,
                    gemini_model: modelVal,
                    clips: selectedClips,
                    min_clip_dur: minClipDurVal,
                    detect_peak_highlights: detectPeakVal
                })
            });
            
            if (!genResponse.ok) {
                const errData = await genResponse.json();
                throw new Error(errData.detail || 'Failed to start moments generation.');
            }
            
            startProgressPolling(sessionId, 'moments_generate');
            
        } catch (err) {
            hideLoader();
            alert(`AI Moments Extraction Error: ${err.message}`);
        }
    });
}

// Auto-Extract Moments (Gemini Flash) button click listener
const aiExtractBtn = document.getElementById('ai-extract-moments-btn');
if (aiExtractBtn) {
    aiExtractBtn.addEventListener('click', async () => {
        if (!appState.videoFile) {
            alert('Please select a Video File (MP4) in Media Uploads first before auto-extracting AI moments.');
            return;
        }
        
        const sessionId = appState.sessionId || generateUUID();
        appState.sessionId = sessionId;
        
        showLoader();
        updateProgressBar(10, 'Uploading video for AI moments analysis...');
        
        try {
            const formData = new FormData();
            formData.append('session_id', sessionId);
            formData.append('video', appState.videoFile);
            
            const uploadRes = await new Promise((resolve, reject) => {
                const xhr = new XMLHttpRequest();
                xhr.open('POST', '/api/moments/upload');
                
                xhr.upload.addEventListener('progress', (e) => {
                    if (e.lengthComputable) {
                        const pct = Math.round((e.loaded / e.total) * 100);
                        const overallPct = Math.round(pct * 0.2); // Represent first 20%
                        updateProgressBar(overallPct, `Uploading video file... (${pct}% uploaded)`);
                    }
                });
                
                xhr.onload = () => {
                    if (xhr.status >= 200 && xhr.status < 300) {
                        resolve(JSON.parse(xhr.responseText));
                    } else {
                        reject(new Error(`Upload failed with status ${xhr.status}`));
                    }
                };
                xhr.onerror = () => reject(new Error('Network error uploading video.'));
                xhr.send(formData);
            });
            
            appState.videoFilename = uploadRes.video_filename;
            appState.previewFilename = uploadRes.preview_filename || 'preview_video.mp4';
            
            const minClipDurSlider = document.getElementById('min-clip-duration-slider');
            const minClipDurVal = minClipDurSlider ? parseFloat(minClipDurSlider.value) : 3.0;

            // Run local scene splits detection first
            updateProgressBar(30, 'Detecting video scene cuts locally...');
            const splitResponse = await fetch('/api/moments/split', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ session_id: sessionId, min_clip_dur: minClipDurVal })
            });
            
            if (!splitResponse.ok) {
                const errData = await splitResponse.json();
                throw new Error(errData.detail || 'Failed to detect video scene cuts.');
            }
            
            const splitData = await splitResponse.json();
            const clips = splitData.clips || [];
            
            hideLoader();
            
            if (clips.length === 0) {
                alert('No scene cuts could be detected in the video.');
                return;
            }
            
            // Open intermediate splits manager modal
            currentDetectedSplits = clips.map(c => ({ ...c, selected: true }));
            renderSplitsList();
            if (momentsSplitModal) {
                momentsSplitModal.classList.remove('hidden');
                momentsSplitModal.classList.add('active');
            }
            
        } catch (err) {
            hideLoader();
            alert(`AI Moments Slicing Error: ${err.message}`);
        }
    });
}

async function handleMomentsGenerationComplete() {
    try {
        const response = await fetch(`/api/moments/load/${appState.sessionId}`);
        if (!response.ok) {
            throw new Error(`Load failed with status ${response.status}`);
        }
        const momentsData = await response.json();
        
        // Mock a File object so the analyzer process behaves as if the user uploaded it
        const serialized = JSON.stringify(momentsData);
        appState.jsonFile = new File([serialized], 'moments_gemini.json', { type: 'application/json' });
        
        // Update UI info
        jsonText.innerText = 'AI Moments Generated!';
        jsonInfo.innerText = `moments_gemini.json (${formatBytes(serialized.length)})`;
        jsonInfo.style.display = 'block';
        
        // Configure Export Moments JSON button
        const downloadMomentsBtn = document.getElementById('download-moments-btn');
        if (downloadMomentsBtn) {
            downloadMomentsBtn.href = `/uploads/${appState.sessionId}/moments_gemini.json`;
            downloadMomentsBtn.classList.remove('hidden');
        }
        
        hideLoader();
        
        // Checklist/Progress success notice
        if (appState.audioFile) {
            if (confirm('AI Moments extracted successfully! Would you like to run the final timeline analysis now?')) {
                analyzeBtn.click();
            }
        } else {
            alert('AI Moments extracted and imported successfully! Please select a Background Music (MP3) track and click "Analyze Media" to view the timeline.');
        }
    } catch (err) {
        hideLoader();
        alert(`Failed to retrieve generated AI moments: ${err.message}`);
    }
}

// Dismiss clip-context-menu on click anywhere and right click menu delete action
document.addEventListener('click', () => {
    const clipMenu = document.getElementById('clip-context-menu');
    if (clipMenu) clipMenu.classList.add('hidden');
});

const deleteClipMenuItem = document.getElementById('delete-clip-menu-item');
if (deleteClipMenuItem) {
    deleteClipMenuItem.addEventListener('click', () => {
        const clipId = appState.pendingDeleteClipId;
        if (clipId === undefined || clipId === null) return;
        
        appState.manualExclusions.add(clipId);
        appState.manualInclusions.delete(clipId);
        
        // Re-generate highlights reel
        generateHighlightsReel();
        
        const menu = document.getElementById('clip-context-menu');
        if (menu) menu.classList.add('hidden');
    });
}

// Cancel loader button click listener
const cancelLoaderBtn = document.getElementById('cancel-loader-btn');
if (cancelLoaderBtn) {
    cancelLoaderBtn.addEventListener('click', async () => {
        if (appState.sessionId) {
            try {
                const res = await fetch(`/api/cancel/${appState.sessionId}`, { method: 'POST' });
                if (res.ok) {
                    console.log("Cancellation request sent successfully.");
                }
            } catch (err) {
                console.error("Error requesting task cancellation:", err);
            }
        }
        stopProgressPolling();
        hideLoader();
        envStatus.innerText = 'Cancelled';
        showCustomAlert('Task processing cancelled by user.');
    });
}

/* -------------------------------------------------------------
   Custom Glassmorphism App Dialog Modal System
   ------------------------------------------------------------- */
function showCustomAlert(message, title = 'ClipEdit Message') {
    return new Promise((resolve) => {
        const modal = document.getElementById('custom-app-dialog-modal');
        const titleEl = document.getElementById('custom-dialog-title');
        const msgEl = document.getElementById('custom-dialog-message');
        const inputContainer = document.getElementById('custom-dialog-input-container');
        const cancelBtn = document.getElementById('custom-dialog-cancel-btn');
        const confirmBtn = document.getElementById('custom-dialog-confirm-btn');

        if (!modal) {
            alert(message);
            resolve(true);
            return;
        }

        titleEl.innerText = title;
        msgEl.innerText = message;
        inputContainer.classList.add('hidden');
        cancelBtn.classList.add('hidden');
        confirmBtn.innerText = 'OK';

        modal.classList.remove('hidden');

        const handleConfirm = () => {
            modal.classList.add('hidden');
            confirmBtn.removeEventListener('click', handleConfirm);
            resolve(true);
        };
        confirmBtn.addEventListener('click', handleConfirm);
    });
}

function showCustomConfirm(message, title = 'ClipEdit Confirmation') {
    return new Promise((resolve) => {
        const modal = document.getElementById('custom-app-dialog-modal');
        const titleEl = document.getElementById('custom-dialog-title');
        const msgEl = document.getElementById('custom-dialog-message');
        const inputContainer = document.getElementById('custom-dialog-input-container');
        const cancelBtn = document.getElementById('custom-dialog-cancel-btn');
        const confirmBtn = document.getElementById('custom-dialog-confirm-btn');

        if (!modal) {
            const res = confirm(message);
            resolve(res);
            return;
        }

        titleEl.innerText = title;
        msgEl.innerText = message;
        inputContainer.classList.add('hidden');
        cancelBtn.classList.remove('hidden');
        cancelBtn.innerText = 'Cancel';
        confirmBtn.innerText = 'Confirm';

        modal.classList.remove('hidden');

        const handleConfirm = () => {
            modal.classList.add('hidden');
            cleanup();
            resolve(true);
        };
        const handleCancel = () => {
            modal.classList.add('hidden');
            cleanup();
            resolve(false);
        };
        const cleanup = () => {
            confirmBtn.removeEventListener('click', handleConfirm);
            cancelBtn.removeEventListener('click', handleCancel);
        };

        confirmBtn.addEventListener('click', handleConfirm);
        cancelBtn.addEventListener('click', handleCancel);
    });
}

// Global modal triggers
document.getElementById('toggle-uploads-modal-btn')?.addEventListener('click', () => {
    document.getElementById('media-upload-modal')?.classList.remove('hidden');
});
document.getElementById('close-uploads-modal-btn')?.addEventListener('click', () => {
    document.getElementById('media-upload-modal')?.classList.add('hidden');
});
document.getElementById('confirm-uploads-btn')?.addEventListener('click', () => {
    document.getElementById('media-upload-modal')?.classList.add('hidden');
});

document.getElementById('toggle-settings-modal-btn')?.addEventListener('click', () => {
    document.getElementById('settings-modal')?.classList.remove('hidden');
});
document.getElementById('close-settings-modal-btn')?.addEventListener('click', () => {
    document.getElementById('settings-modal')?.classList.add('hidden');
});
document.getElementById('confirm-settings-btn')?.addEventListener('click', () => {
    document.getElementById('settings-modal')?.classList.add('hidden');
});
document.getElementById('close-inspector-btn')?.addEventListener('click', () => {
    document.getElementById('inspector-panel')?.classList.add('hidden');
});

/* -------------------------------------------------------------
   Pre-Reel Music Preview & Waveform Generation
   ------------------------------------------------------------- */
async function handleAudioPreviewUpload(file) {
    appState.audioFile = file;
    appState.audioUrl = null; // Clear stale audioUrl from previous soundtrack
    musicText.innerText = 'Music Selected';
    musicInfo.innerText = `${file.name} (${formatBytes(file.size)}) - Rendering waveform...`;
    musicInfo.style.display = 'block';

    if (appState.audioBlobUrl) {
        URL.revokeObjectURL(appState.audioBlobUrl);
        appState.audioBlobUrl = null;
    }
    appState.audioBlobUrl = URL.createObjectURL(file);

    if (bgMusicAudioElement) {
        bgMusicAudioElement.pause();
        delete bgMusicAudioElement.dataset.currentSource;
    }

    // 1. Instant client-side Web Audio API Waveform Extraction (0ms latency)
    try {
        const reader = new FileReader();
        reader.onload = function(e) {
            const arrayBuffer = e.target.result;
            const AudioCtxClass = window.AudioContext || window.webkitAudioContext;
            if (AudioCtxClass) {
                const audioCtx = new AudioCtxClass();
                audioCtx.decodeAudioData(arrayBuffer, function(buffer) {
                    const rawData = buffer.getChannelData(0);
                    const samples = 800;
                    const blockSize = Math.floor(rawData.length / samples);
                    const peaks = [];
                    for (let i = 0; i < samples; i++) {
                        let max = 0;
                        for (let j = 0; j < blockSize; j++) {
                            const val = Math.abs(rawData[i * blockSize + j] || 0);
                            if (val > max) max = val;
                        }
                        peaks.push(max);
                    }
                    const maxPeak = Math.max(...peaks) || 1.0;
                    appState.waveform = peaks.map(p => parseFloat((p / maxPeak).toFixed(3)));
                    appState.audioDuration = buffer.duration; // Always update to new soundtrack duration
                    
                    musicInfo.innerText = `${file.name} (${formatBytes(file.size)}) - Waveform Ready (${buffer.duration.toFixed(1)}s)`;
                    drawWaveform('source-waveform-track', appState.waveform, null, appState.audioDuration);
                    if (timelinePanel) timelinePanel.classList.remove('hidden');
                    renderTimeline();
                    syncAudioPlayback();
                });
            }
        };
        reader.readAsArrayBuffer(file);
    } catch (err) {
        console.log('Web Audio API extraction fallback:', err);
    }

    // 2. Server-side backend beat tracking
    const sessionId = appState.sessionId || generateUUID();
    appState.sessionId = sessionId;

    const formData = new FormData();
    formData.append('session_id', sessionId);
    formData.append('audio', file);

    try {
        const res = await fetch('/api/upload/audio_preview', {
            method: 'POST',
            body: formData
        });
        if (res.ok) {
            const data = await res.json();
            if (data.success) {
                appState.audioFilename = data.audio_filename;
                appState.audioUrl = data.audio_url ? (data.audio_url + (data.audio_url.includes('?') ? '&' : '?') + 't=' + Date.now()) : null;
                appState.beats = data.beats || [];
                if (data.waveform && data.waveform.length > 0) {
                    appState.waveform = data.waveform;
                }
                appState.audioDuration = data.duration || appState.audioDuration || 0;
                appState.tempo = data.tempo || 120;

                musicInfo.innerText = `${file.name} (${formatBytes(file.size)}) - Beats: ${appState.beats.length}, Tempo: ${Math.round(appState.tempo)} BPM`;
                drawWaveform('source-waveform-track', appState.waveform, null, appState.audioDuration);
                if (timelinePanel) timelinePanel.classList.remove('hidden');
                renderTimeline();
                syncAudioPlayback();
            }
        }
    } catch (err) {
        console.error('Audio preview upload error:', err);
    }
    validateReadyToAnalyze();
}

/* -------------------------------------------------------------
   Audio Source Switcher (Background Music vs Original Clip Sound)
   ------------------------------------------------------------- */
let bgMusicAudioElement = new Audio();
let audioSourceMode = 'video'; // Default to 'video' (Original Clip Sound) until user chooses music

const audioSrcMusicBtn = document.getElementById('audio-src-music');
const audioSrcVideoBtn = document.getElementById('audio-src-video');

function getMusicAudioSource() {
    if (appState.audioBlobUrl) {
        return appState.audioBlobUrl;
    }
    if (appState.audioUrl) {
        return appState.audioUrl;
    }
    if (appState.audioFile) {
        appState.audioBlobUrl = URL.createObjectURL(appState.audioFile);
        return appState.audioBlobUrl;
    }
    return null;
}

if (soundBlendSlider) {
    soundBlendSlider.addEventListener('input', (e) => {
        const val = parseInt(e.target.value, 10);
        appState.soundBlend = val;
        if (soundBlendVal) soundBlendVal.innerText = `${val}%`;
        syncAudioPlayback();
    });
}

function syncAudioPlayback() {
    if (!previewPlayer) return;
    
    // When playing a compiled highlights reel, the audio is already rendered/mixed directly into the video file by FFmpeg.
    // Do not double-play the background music element.
    if (isPlayingHighlightsReel()) {
        previewPlayer.muted = false;
        previewPlayer.volume = 1.0;
        if (bgMusicAudioElement) {
            bgMusicAudioElement.pause();
        }
        return;
    }
    
    const blendPct = (appState.soundBlend !== undefined ? appState.soundBlend : 50) / 100.0;
    // Equal-power volume curves for smooth audio mixing
    const musicVol = Math.min(1.0, blendPct * 2.0);
    const videoVol = Math.min(1.0, (1.0 - blendPct) * 2.0);
    
    const musicSource = getMusicAudioSource();
    
    // Find active clip at current playhead position to apply per-clip volume adjustment
    const currentTime = previewPlayer.currentTime || 0;
    let clipVolFactor = 1.0; // Default 100% (Original Audio)
    
    if (appState.clips && appState.clips.length > 0) {
        const activeClip = appState.clips.find(c => currentTime >= c.start && currentTime <= c.end);
        if (activeClip && activeClip.volume !== undefined) {
            clipVolFactor = activeClip.volume / 100.0;
        }
    }
    
    const effectiveVideoVol = Math.max(0, Math.min(1.0, videoVol * clipVolFactor));

    if (audioSourceMode === 'music') {
        if (!musicSource) {
            previewPlayer.muted = (effectiveVideoVol === 0);
            previewPlayer.volume = effectiveVideoVol;
            if (bgMusicAudioElement) bgMusicAudioElement.pause();
            return;
        }
        
        previewPlayer.muted = (effectiveVideoVol === 0);
        previewPlayer.volume = effectiveVideoVol;
        
        bgMusicAudioElement.volume = musicVol;
        if (bgMusicAudioElement.dataset.currentSource !== musicSource) {
            bgMusicAudioElement.dataset.currentSource = musicSource;
            bgMusicAudioElement.src = musicSource;
            bgMusicAudioElement.load();
        }
        
        if (Math.abs(bgMusicAudioElement.currentTime - previewPlayer.currentTime) > 0.15) {
            bgMusicAudioElement.currentTime = previewPlayer.currentTime;
        }
        if (!previewPlayer.paused) {
            bgMusicAudioElement.play().catch(e => console.log('Music autoplay prevented:', e));
        } else {
            bgMusicAudioElement.pause();
        }
    } else {
        // 'video' mode (Original Clip Sound)
        previewPlayer.muted = (effectiveVideoVol === 0);
        previewPlayer.volume = effectiveVideoVol;
        if (bgMusicAudioElement) {
            bgMusicAudioElement.pause();
        }
    }
}

if (audioSrcMusicBtn && audioSrcVideoBtn) {
    audioSrcMusicBtn.addEventListener('click', () => {
        const musicSource = getMusicAudioSource();
        if (!musicSource) {
            showCustomAlert('Please upload a Background Music (MP3) file in Media Uploads first.', 'No Music Track');
            return;
        }
        audioSourceMode = 'music';
        audioSrcMusicBtn.classList.add('active');
        audioSrcVideoBtn.classList.remove('active');
        syncAudioPlayback();
    });

    audioSrcVideoBtn.addEventListener('click', () => {
        audioSourceMode = 'video';
        audioSrcVideoBtn.classList.add('active');
        audioSrcMusicBtn.classList.remove('active');
        syncAudioPlayback();
    });
}

if (previewPlayer) {
    previewPlayer.addEventListener('play', syncAudioPlayback);
    previewPlayer.addEventListener('pause', syncAudioPlayback);
    previewPlayer.addEventListener('seeking', syncAudioPlayback);
    previewPlayer.addEventListener('seeked', syncAudioPlayback);
    previewPlayer.addEventListener('timeupdate', () => {
        if (audioSourceMode === 'music' && !previewPlayer.paused) {
            if (Math.abs(bgMusicAudioElement.currentTime - previewPlayer.currentTime) > 0.2) {
                bgMusicAudioElement.currentTime = previewPlayer.currentTime;
            }
        }
    });
}

/* -------------------------------------------------------------
   Beat Management & Shortcuts (Spacebar & 'M' Key)
   ------------------------------------------------------------- */
function addBeatAtPlayhead() {
    if (!previewPlayer || isNaN(previewPlayer.currentTime)) return;
    const newBeat = parseFloat(previewPlayer.currentTime.toFixed(3));
    if (!appState.beats.includes(newBeat)) {
        appState.beats.push(newBeat);
        appState.beats.sort((a, b) => a - b);
        renderTimeline();
    }
}

function markPeakAtPlayhead() {
    if (!previewPlayer || isNaN(previewPlayer.currentTime)) return;
    const now = previewPlayer.currentTime;
    
    let targetClip = null;
    let isReelTimeline = false;
    let timelineStart = null;
    let timelineEnd = null;

    // Check if playhead is within current selected clip
    if (appState.selectedClip) {
        const selStart = appState.selectedClip.timeline_start !== undefined ? appState.selectedClip.timeline_start : appState.selectedClip.start;
        const selEnd = appState.selectedClip.timeline_end !== undefined ? appState.selectedClip.timeline_end : appState.selectedClip.end;
        if (now >= selStart && now <= selEnd) {
            targetClip = appState.selectedClip;
            isReelTimeline = appState.selectedClipIsHighlights || false;
            timelineStart = appState.selectedClip.timeline_start;
            timelineEnd = appState.selectedClip.timeline_end;
        }
    }

    // If no selected clip or playhead outside selected clip, search source clips
    if (!targetClip) {
        targetClip = appState.clips.find(c => now >= c.start && now <= c.end);
        if (targetClip) {
            isReelTimeline = false;
        }
    }

    // If still not found, search in generated reel timeline
    if (!targetClip && appState.generatedResults && appState.generatedResults[appState.strategy]) {
        const reel = appState.generatedResults[appState.strategy].timeline || [];
        const reelItem = reel.find(i => now >= i.timeline_start && now <= i.timeline_end);
        if (reelItem) {
            const srcClip = appState.clips.find(c => String(c.id) === String(reelItem.clip_id));
            if (srcClip) {
                const offset = now - reelItem.timeline_start;
                const km = Math.min(srcClip.end, Math.max(srcClip.start, srcClip.start + offset));
                const cid = srcClip.id;
                updateClipAdjustments(cid, { key_moment: km });
                showClipInInspector(srcClip, true, reelItem.timeline_start, reelItem.timeline_end);
                renderTimeline();
                return;
            }
        }
    }

    if (!targetClip) {
        return;
    }

    const cid = targetClip.id || targetClip.clip_id;
    let km = now;
    if (isReelTimeline && timelineStart !== null && targetClip.start !== undefined) {
        const offset = now - timelineStart;
        km = Math.min(targetClip.end, Math.max(targetClip.start, targetClip.start + offset));
    }
    updateClipAdjustments(cid, { key_moment: km });
    showClipInInspector(targetClip, isReelTimeline, timelineStart, timelineEnd);
    renderTimeline();
}

document.getElementById('add-beat-btn')?.addEventListener('click', addBeatAtPlayhead);

document.getElementById('auto-detect-beats-btn')?.addEventListener('click', () => {
    if (appState.audioFile) {
        handleAudioPreviewUpload(appState.audioFile);
    } else {
        showCustomAlert('Please select a Background Music (MP3) file in Media Uploads first.', 'No Music Loaded');
    }
});

document.getElementById('clear-beats-btn')?.addEventListener('click', () => {
    appState.beats = [];
    appState.manualExclusions.clear();
    appState.manualInclusions.clear();
    
    const beatTrack = document.getElementById('beat-track');
    if (beatTrack) beatTrack.innerHTML = '';
    const editBeatTrack = document.getElementById('edit-beat-track');
    if (editBeatTrack) editBeatTrack.innerHTML = '';
    
    renderTimeline();
    showCustomAlert('All beat markers cleared.', 'Beats Cleared');
});

// Keyboard Shortcuts: Spacebar (Play/Pause), 'M' (Add Beat), 'X' (Mark Peak Moment)
window.addEventListener('keydown', (e) => {
    const activeTag = document.activeElement ? document.activeElement.tagName.toLowerCase() : '';
    if (activeTag === 'input' || activeTag === 'textarea' || activeTag === 'select') {
        return;
    }

    if (e.code === 'Space') {
        e.preventDefault();
        if (previewPlayer) {
            if (previewPlayer.paused) {
                previewPlayer.play();
            } else {
                previewPlayer.pause();
            }
        }
    } else if (e.key && e.key.toLowerCase() === 'm') {
        e.preventDefault();
        addBeatAtPlayhead();
    } else if (e.key && e.key.toLowerCase() === 'x') {
        e.preventDefault();
        markPeakAtPlayhead();
    }
});

// Reset Session Button Handler
const resetSessionBtn = document.getElementById('reset-session-btn');
if (resetSessionBtn) {
    resetSessionBtn.addEventListener('click', (e) => {
        if (e) e.preventDefault();
        const confirmed = confirm('Are you sure you want to reset the session? This will clear all uploaded media files, clips, beats, and temporary cached data.');
        if (!confirmed) return;
        
        // 1. Immediately reset DOM & UI panels synchronously
        if (timelinePanel) timelinePanel.classList.add('hidden');
        if (editTrackSection) editTrackSection.classList.add('hidden');
        if (downloadLink) downloadLink.classList.add('hidden');
        const inspectorPanel = document.getElementById('inspector-panel');
        if (inspectorPanel) inspectorPanel.classList.add('hidden');
        
        if (clipTrack) clipTrack.innerHTML = '';
        if (beatTrack) beatTrack.innerHTML = '';
        const videoWaveTrack = document.getElementById('video-waveform-track');
        if (videoWaveTrack) videoWaveTrack.innerHTML = '';
        const musicWaveTrack = document.getElementById('source-waveform-track');
        if (musicWaveTrack) musicWaveTrack.innerHTML = '';
        
        if (videoText) videoText.innerText = 'Drag & drop MP4 or click';
        if (videoInfo) { videoInfo.innerText = ''; videoInfo.style.display = 'none'; }
        if (musicText) musicText.innerText = 'Drag & drop MP3 or click';
        if (musicInfo) { musicInfo.innerText = ''; musicInfo.style.display = 'none'; }
        if (jsonText) jsonText.innerText = 'Drag & drop JSON or click';
        if (jsonInfo) { jsonInfo.innerText = ''; jsonInfo.style.display = 'none'; }
        
        if (musicInput) musicInput.value = '';
        if (videoInput) videoInput.value = '';
        if (jsonInput) jsonInput.value = '';
        if (highresInput) highresInput.value = '';
        
        if (previewPlayer) {
            previewPlayer.pause();
            previewPlayer.removeAttribute('src');
            previewPlayer.load();
            previewPlayer.classList.add('hidden');
        }
        if (playerPlaceholder) playerPlaceholder.classList.remove('hidden');
        if (bgMusicAudioElement) {
            bgMusicAudioElement.pause();
            bgMusicAudioElement.removeAttribute('src');
            bgMusicAudioElement.load();
            delete bgMusicAudioElement.dataset.currentSource;
        }
        
        // 2. Revoke Object URLs & Reset appState
        if (appState.videoObjectUrl) URL.revokeObjectURL(appState.videoObjectUrl);
        if (appState.audioBlobUrl) URL.revokeObjectURL(appState.audioBlobUrl);
        
        const oldSessionId = appState.sessionId;
        appState = {
            videoFile: null,
            audioFile: null,
            jsonFile: null,
            highresFile: null,
            videoFilename: null,
            previewFilename: null,
            audioFilename: null,
            highresFilename: null,
            sessionId: null,
            beats: [],
            clips: [],
            waveform: [],
            videoWaveform: [],
            manualExclusions: new Set(),
            manualInclusions: new Set(),
            strategy: 'full',
            tempo: 120,
            audioDuration: 0,
            soundBlend: 50,
            generatedResults: {},
            savedClipEdits: {},
            selectedClip: null
        };
        
        if (envStatus) envStatus.innerText = 'Idle';
        
        // 3. Background call to clean server session folder
        if (oldSessionId) {
            fetch(`/api/reset/${oldSessionId}`, { method: 'POST' }).catch(() => {});
        }

        alert('Session reset successfully. Application is ready for a new project.');
    });
}
