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

// Setup Drag & Drop & File Picker for Video
setupUploadZone(videoZone, videoInput, (file) => {
    appState.videoFile = file;
    videoText.innerText = 'Video Selected';
    videoInfo.innerText = `${file.name} (${formatBytes(file.size)})`;
    videoInfo.style.display = 'block';
    
    // Load original video in preview player so user can see their movie immediately
    playerPlaceholder.classList.add('hidden');
    previewPlayer.classList.remove('hidden');
    previewPlayer.src = URL.createObjectURL(file);
    previewPlayer.load();
    
    // Enable AI moments extraction button
    const aiExtractBtn = document.getElementById('ai-extract-moments-btn');
    if (aiExtractBtn) aiExtractBtn.removeAttribute('disabled');
    
    validateReadyToAnalyze();
});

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
    appState.audioFile = file;
    musicText.innerText = 'Music Selected';
    musicInfo.innerText = `${file.name} (${formatBytes(file.size)})`;
    musicInfo.style.display = 'block';
    validateReadyToAnalyze();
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
                    opt.innerText = 'Auto-Detect Best Model (Recommended)';
                } else {
                    opt.innerText = model;
                }
                modelSelect.appendChild(opt);
            });
            
            if (models.includes(prevSel)) {
                modelSelect.value = prevSel;
            } else {
                modelSelect.value = 'auto';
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

        // Store result in appState
        appState.videoFilename = data.video_filename;
        appState.previewFilename = data.preview_filename;
        appState.audioFilename = data.audio_filename;
        appState.beats = data.beats;
        appState.clips = data.clips;
        appState.waveform = data.waveform || [];
        
        if (appState.pendingProjectToRestore && appState.pendingProjectToRestore.session_id === appState.sessionId) {
            const proj = appState.pendingProjectToRestore;
            appState.beats = proj.beats || data.beats;
            appState.clips = proj.clips || data.clips;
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
                clipEditsMap[clip.id] = {
                    volume: clip.volume !== undefined ? clip.volume : 0,
                    custom_speed: clip.custom_speed !== undefined ? clip.custom_speed : null,
                    resize: clip.resize !== undefined ? clip.resize : 100,
                    rotation: clip.rotation !== undefined ? clip.rotation : 0
                };
            }
        });

        const videoFileToUse = useHighRes ? appState.highresFilename : appState.videoFilename;

        const payload = {
            session_id: appState.sessionId,
            video_filename: videoFileToUse,
            audio_filename: appState.audioFilename,
            beats: appState.beats,
            strategy: appState.strategy,
            fade_duration: parseFloat(fadeDurationInput.value),
            fade_in_duration: fadeInDurationInput ? parseFloat(fadeInDurationInput.value) : 0.0,
            manual_exclusions: Array.from(appState.manualExclusions),
            manual_inclusions: Array.from(appState.manualInclusions),
            key_moments: keyMomentsMap,
            clip_edits: clipEditsMap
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
            appState.highresReelUrl = null; // Invalidate highres since timeline updated
            appState.generatedResults[appState.strategy] = {
                video_url: data.video_url,
                duration: data.duration,
                timeline: data.timeline,
                timestamp: Date.now()
            };
        } else {
            appState.highresReelUrl = data.video_url;
        }

        // Initialize clipOrder if empty
        if (!appState.clipOrder || appState.clipOrder.length === 0) {
            appState.clipOrder = data.timeline.map(item => item.clip_id);
        }

        stopProgressPolling();
        updateProgressBar(100, 'Highlights Reel generated successfully!');
        
        setTimeout(() => {
            hideLoader();
            
            // Append cache-busting timestamp
            const bustUrl = `${data.video_url}?t=${Date.now()}`;
            
            // Configure Download button
            downloadLink.href = bustUrl;
            downloadLink.classList.remove('hidden');
            
            if (!useHighRes) {
                // Load generated video into player
                playerPlaceholder.classList.add('hidden');
                previewPlayer.classList.remove('hidden');
                previewPlayer.src = bustUrl;
                previewPlayer.load();
                previewPlayer.play();
                
                // Render the selected edit track highlights and update timeline visibility
                renderEditTimeline(data.timeline, data.video_url);
                alert(`Highlights Reel generated successfully! duration: ${data.duration.toFixed(2)}s`);
            } else {
                // If it is high-res, download immediately!
                const a = document.createElement('a');
                a.href = bustUrl;
                a.download = `highlights_${appState.strategy}_highres.mp4`;
                a.click();
                alert(`High-resolution Highlights Reel compiled successfully! Your download should start automatically.`);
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

// Download button resolver to intercept and show resolution selector modal if high-res video is loaded
if (downloadLink) {
    downloadLink.addEventListener('click', (e) => {
        if (appState.highresFilename) {
            e.preventDefault(); // Stop instant download
            const resModal = document.getElementById('resolution-prompt-modal');
            if (resModal) {
                resModal.classList.remove('hidden');
                resModal.classList.add('active');
            }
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
        if (appState.highresReelUrl) {
            // Already compiled, trigger instant download
            const a = document.createElement('a');
            a.href = `${appState.highresReelUrl}?t=${Date.now()}`;
            a.download = `highlights_${appState.strategy}_highres.mp4`;
            a.click();
        } else {
            // Compile now
            compileReel(true);
        }
    });
}

if (btnDownloadLowres) {
    btnDownloadLowres.addEventListener('click', () => {
        if (resModal) {
            resModal.classList.add('hidden');
            resModal.classList.remove('active');
        }
        const url = appState.previewReelUrl || downloadLink.href;
        const a = document.createElement('a');
        a.href = url;
        a.download = `highlights_${appState.strategy}_preview.mp4`;
        a.click();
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
    zone.addEventListener('click', () => input.click());
    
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
    loadingOverlay.classList.add('active');
}

function hideLoader() {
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

// Timeline Rendering
function renderTimeline(includedClipIds = null) {
    clipTrack.innerHTML = '';
    beatTrack.innerHTML = '';
    const sourceWaveformTrack = document.getElementById('source-waveform-track');
    if (sourceWaveformTrack) sourceWaveformTrack.innerHTML = '';
    
    if (appState.clips.length === 0) return;
    
    // Sort clips chronologically (by original start time) for displaying the source video timeline
    const chronologicalClips = [...appState.clips].sort((a, b) => a.start - b.start);
    
    const totalVideoDur = chronologicalClips.length > 0 ? chronologicalClips[chronologicalClips.length - 1].end : 0;
    const timelineMaxDur = Math.max(totalVideoDur, appState.audioDuration || 0) || 1;
    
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
            const originalUrl = `/uploads/${appState.sessionId}/${appState.previewFilename}`;
            
            // If the player is currently displaying a generated highlights video, reload original
            if (!previewPlayer.src.endsWith(originalUrl)) {
                previewPlayer.src = originalUrl;
                previewPlayer.load();
            }
            
            // Clamp seek and end times to the actual video duration to prevent player freezes/crashes
            let seekTime = clip.start;
            let stopTime = clip.end;
            if (previewPlayer.duration && !isNaN(previewPlayer.duration)) {
                seekTime = Math.min(seekTime, previewPlayer.duration - 0.5);
                stopTime = Math.min(stopTime, previewPlayer.duration);
            }
            
            previewPlayer.currentTime = Math.max(0, seekTime);
            previewPlayer.play();
            
            // Auto pause the video when it reaches the end of the clip segment
            const checkTime = () => {
                if (previewPlayer.currentTime >= stopTime) {
                    previewPlayer.pause();
                    previewPlayer.removeEventListener('timeupdate', checkTime);
                }
            };
            
            // Remove previous listener if any
            if (previewPlayer._checkTimeListener) {
                previewPlayer.removeEventListener('timeupdate', previewPlayer._checkTimeListener);
            }
            previewPlayer._checkTimeListener = checkTime;
            previewPlayer.addEventListener('timeupdate', checkTime);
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
    
    // Render waveform envelope
    if (appState.waveform && appState.waveform.length > 0) {
        const compiledReel = appState.generatedResults[appState.strategy];
        const activeDur = compiledReel ? compiledReel.duration : null;
        drawWaveform('source-waveform-track', appState.waveform, activeDur, appState.audioDuration);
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
            previewPlayer.play();
            
            const stopTime = item.timeline_end;
            const checkTime = () => {
                if (previewPlayer.currentTime >= stopTime) {
                    previewPlayer.pause();
                    previewPlayer.removeEventListener('timeupdate', checkTime);
                }
            };
            
            if (previewPlayer._checkTimeListener) {
                previewPlayer.removeEventListener('timeupdate', previewPlayer._checkTimeListener);
            }
            previewPlayer._checkTimeListener = checkTime;
            previewPlayer.addEventListener('timeupdate', checkTime);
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

// Playhead tracker logic
const sourceClipPlayhead = document.getElementById('source-clip-playhead');
const editPlayhead = document.getElementById('edit-playhead');

function updatePlayheads() {
    if (!previewPlayer || previewPlayer.paused || previewPlayer.ended) {
        if (sourceClipPlayhead) sourceClipPlayhead.style.display = 'none';
        if (editPlayhead) editPlayhead.style.display = 'none';
        return;
    }
    
    const isHighlights = previewPlayer.src.includes('highlights_premium.mp4') || previewPlayer.src.includes('highlights_full.mp4');
    const isOriginal = !isHighlights;
    const currentTime = previewPlayer.currentTime;
    
    if (isOriginal) {
        if (editPlayhead) editPlayhead.style.display = 'none';
        if (sourceClipPlayhead) {
            const chronologicalClips = [...appState.clips].sort((a, b) => a.start - b.start);
            
            const totalVideoDur = chronologicalClips.length > 0 ? chronologicalClips[chronologicalClips.length - 1].end : 0;
            const timelineMaxDur = Math.max(totalVideoDur, appState.audioDuration || 0) || 1;
            
            const posPct = (currentTime / timelineMaxDur) * 100;
            sourceClipPlayhead.style.left = `${posPct}%`;
            sourceClipPlayhead.style.display = 'block';
        }
    } else {
        if (sourceClipPlayhead) sourceClipPlayhead.style.display = 'none';
        if (editPlayhead) {
            const compiledReel = appState.generatedResults[appState.strategy];
            const reelDur = compiledReel ? compiledReel.duration : previewPlayer.duration;
            
            if (reelDur > 0) {
                const posPct = (currentTime / reelDur) * 100;
                editPlayhead.style.left = `${posPct}%`;
                editPlayhead.style.display = 'block';
            } else {
                editPlayhead.style.display = 'none';
            }
        }
    }
}

if (previewPlayer) {
    previewPlayer.addEventListener('timeupdate', updatePlayheads);
    previewPlayer.addEventListener('play', () => {
        updatePlayheads();
    });
    previewPlayer.addEventListener('pause', () => {
        if (sourceClipPlayhead) sourceClipPlayhead.style.display = 'none';
        if (editPlayhead) editPlayhead.style.display = 'none';
    });
    previewPlayer.addEventListener('ended', () => {
        if (sourceClipPlayhead) sourceClipPlayhead.style.display = 'none';
        if (editPlayhead) editPlayhead.style.display = 'none';
    });
}

// Setup Interactive Beat Ticks editing
function setupInteractiveBeats() {
    const beatTrack = document.getElementById('beat-track');
    if (!beatTrack) return;
    
    // 1. Click on empty space to ADD a beat tick
    beatTrack.addEventListener('click', (e) => {
        if (e.target.closest('.beat-tick')) return;
        
        const rect = beatTrack.getBoundingClientRect();
        const clickX = e.clientX - rect.left;
        
        const chronologicalClips = [...appState.clips].sort((a, b) => a.start - b.start);
        const totalVideoDur = chronologicalClips.length > 0 ? chronologicalClips[chronologicalClips.length - 1].end : 0;
        const timelineMaxDur = Math.max(totalVideoDur, appState.audioDuration || 0);
        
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
                
                const chronologicalClips = [...appState.clips].sort((a, b) => a.start - b.start);
                const totalVideoDur = chronologicalClips.length > 0 ? chronologicalClips[chronologicalClips.length - 1].end : 0;
                const timelineMaxDur = Math.max(totalVideoDur, appState.audioDuration || 0);
                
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
    const projectFileInput = document.getElementById('project-file-input');
    
    if (saveProjectBtn) {
        saveProjectBtn.addEventListener('click', () => {
            if (!appState.sessionId) return;
            
            const projectData = {
                project_version: "2.0",
                session_id: appState.sessionId,
                video_filename: appState.videoFilename,
                preview_filename: appState.previewFilename,
                audio_filename: appState.audioFilename,
                beats: appState.beats,
                clips: appState.clips,
                waveform: appState.waveform,
                tempo: appState.tempo,
                audio_duration: appState.audioDuration,
                manual_exclusions: Array.from(appState.manualExclusions),
                manual_inclusions: Array.from(appState.manualInclusions),
                strategy: appState.strategy,
                fade_duration: parseFloat(fadeDurationInput.value),
                fade_in_duration: fadeInDurationInput ? parseFloat(fadeInDurationInput.value) : 0.0,
                highres_filename: appState.highresFilename || null,
                clip_order: appState.clipOrder || null,
                generated_results: appState.generatedResults || {}
            };
            
            const blob = new Blob([JSON.stringify(projectData, null, 4)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `clipedit_project_${appState.sessionId}.json`;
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
}

async function loadProjectFile(file) {
    const reader = new FileReader();
    reader.onload = async (e) => {
        try {
            const projectData = JSON.parse(e.target.result);
            if (projectData.project_version !== '2.0') {
                alert("Unsupported project file version.");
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
                appState.manualExclusions = new Set(projectData.manual_exclusions || []);
                appState.manualInclusions = new Set(projectData.manual_inclusions || []);
                appState.strategy = projectData.strategy || 'full';
                appState.tempo = projectData.tempo || 120;
                appState.audioDuration = projectData.audio_duration || 0;
                appState.generatedResults = {};
                appState.highresFilename = projectData.highres_filename || null;
                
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
                
                alert("Project loaded successfully!");
            } else {
                // Files are missing from the server
                const confirmRestore = confirm(
                    `This project session has expired or is missing from the server.\n\n` +
                    `To restore it, please select the original files:\n` +
                    `- Video: ${projectData.video_filename}\n` +
                    `- Audio: ${projectData.audio_filename}\n\n` +
                    `Click OK, then select these files in the media upload panel. Your custom timeline configuration will be restored automatically.`
                );
                
                if (confirmRestore) {
                    // Set as pending restore project
                    appState.sessionId = projectData.session_id; // reuse session ID!
                    appState.pendingProjectToRestore = projectData;
                    
                    alert("Please select the Video and Audio files in the upload zones now, then click 'Analyze Media'.");
                }
            }
        } catch (err) {
            console.error(err);
            alert("Failed to parse project file: " + err.message);
        }
    };
    reader.readAsText(file);
}

// Draw waveform SVG path representing the audio peaks
function drawWaveform(containerId, peaks, limitDur = null, totalDur = null) {
    const container = document.getElementById(containerId);
    if (!container) return;
    
    container.innerHTML = '';
    if (!peaks || peaks.length === 0) return;
    
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'waveform-svg');
    svg.setAttribute('viewBox', `0 0 ${peaks.length} 24`);
    svg.setAttribute('preserveAspectRatio', 'none');
    
    const bgPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    bgPath.setAttribute('class', 'waveform-path');
    
    let d = '';
    peaks.forEach((peak, i) => {
        const h = peak * 10; // Max height offset is 10px up/down from center line (12px)
        const yTop = 12 - h;
        const yBottom = 12 + h;
        d += `M ${i} ${yTop.toFixed(1)} L ${i} ${yBottom.toFixed(1)} `;
    });
    bgPath.setAttribute('d', d);
    svg.appendChild(bgPath);
    
    // Highlight overlay for the active duration
    if (limitDur && totalDur) {
        const activePath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        activePath.setAttribute('class', 'waveform-path-active');
        
        const limitIndex = Math.min(peaks.length, Math.floor((limitDur / totalDur) * peaks.length));
        let dActive = '';
        for (let i = 0; i < limitIndex; i++) {
            const peak = peaks[i];
            const h = peak * 10;
            const yTop = 12 - h;
            const yBottom = 12 + h;
            dActive += `M ${i} ${yTop.toFixed(1)} L ${i} ${yBottom.toFixed(1)} `;
        }
        activePath.setAttribute('d', dActive);
        svg.appendChild(activePath);
    }
    
    container.appendChild(svg);
}

function showClipInInspector(clip, isHighlights = false, timelineStart = null, timelineEnd = null) {
    const inspectorPanel = document.getElementById('inspector-panel');
    const inspectorContent = document.getElementById('inspector-content');
    if (!inspectorPanel || !inspectorContent) return;
    
    inspectorPanel.classList.remove('hidden');
    
    const id = clip.id || clip.clip_id || 'N/A';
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
    
    html += `
        <div class="inspector-row">
            <span class="inspector-label">Aesthetic score:</span>
            <span class="inspector-value" style="font-weight:700; color:var(--accent-indigo);">${score.toFixed(2)}</span>
        </div>
        <div class="inspector-row" style="display:flex; justify-content:space-between; font-size:11px; color:var(--text-secondary); border-bottom:none; padding-top:4px;">
            <span>Sharpness: ${(sharpness * 100).toFixed(0)}%</span>
            <span>Stability: ${(stability * 100).toFixed(0)}%</span>
            <span>Colorfulness: ${(colorfulness * 100).toFixed(0)}%</span>
        </div>
        <div class="inspector-row" style="border-bottom:none; margin-top:4px; padding-bottom:0;">
            <span class="inspector-label">Analysis Reason & Description:</span>
        </div>
        <div class="inspector-desc">${desc}</div>
    `;

    if (!isHighlights) {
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
                    <button id="inspector-mark-km-btn" class="btn-primary" style="flex:1; font-size:11px; padding: 6px 10px; background: var(--accent-pink); border-color: var(--accent-pink);">
                        ⭐ Mark Peak at Playhead
                    </button>
                    ${hasKm ? `
                        <button id="inspector-clear-km-btn" style="background: rgba(239, 68, 68, 0.2); border: 1px solid #ef4444; color: #ef4444; border-radius: 4px; padding: 6px 10px; font-size: 11px; cursor: pointer;">
                            Clear
                        </button>
                    ` : ''}
                </div>
                <div style="font-size: 10px; color: var(--text-secondary); font-style: italic;">
                    Center this clip around the playhead when trimming to the beat.
                </div>
            </div>
        `;
    }
    
    // Add dynamic basic edit functions (volume, speed setting override, resize zoom, rotation transpose)
    html += `
        <div class="inspector-row" style="border-top: 1px solid rgba(255,255,255,0.05); margin-top: 12px; padding-top: 12px; display: flex; flex-direction: column; gap: 10px;">
            <div style="font-weight: 700; color: #fff; font-size: 11px; margin-bottom: 4px; text-transform: uppercase; letter-spacing: 0.5px;">🎬 Clip Adjustments</div>
            
            <!-- Sound Volume -->
            <div style="display: flex; flex-direction: column; gap: 4px;">
                <div style="display: flex; justify-content: space-between; font-size: 11px; color: var(--text-secondary);">
                    <span>Sound Volume:</span>
                    <span id="inspector-vol-val" style="color: #fff; font-weight: 700;">0% (Soundtrack Only)</span>
                </div>
                <input type="range" id="inspector-vol-slider" min="0" max="100" value="0" style="width: 100%; height: 4px; background: rgba(255,255,255,0.1); border-radius: 2px; outline: none; -webkit-appearance: none;">
            </div>
            
            <!-- Speed Override -->
            <div style="display: flex; flex-direction: column; gap: 4px; margin-top: 4px;">
                <div style="display: flex; align-items: center; gap: 6px;">
                    <input type="checkbox" id="inspector-speed-enable" style="cursor: pointer;">
                    <label for="inspector-speed-enable" style="font-size: 11px; color: var(--text-secondary); cursor: pointer;">Override Speed</label>
                </div>
                <div style="display: flex; align-items: center; gap: 8px; margin-left: 20px;">
                    <input type="number" id="inspector-speed-input" min="0.5" max="50.0" step="0.1" value="1.0" style="width: 60px; background: rgba(0,0,0,0.2); border: 1px solid rgba(255,255,255,0.1); color: #fff; padding: 2px 6px; border-radius: 4px; font-size: 11px;" disabled>
                    <span style="font-size: 11px; color: var(--text-secondary);">x (0.5 - 50.0)</span>
                </div>
            </div>
            
            <!-- Resize / Scale -->
            <div style="display: flex; flex-direction: column; gap: 4px; margin-top: 4px;">
                <div style="display: flex; justify-content: space-between; font-size: 11px; color: var(--text-secondary);">
                    <span>Resize (Scale):</span>
                    <span id="inspector-resize-val" style="color: #fff; font-weight: 700;">100%</span>
                </div>
                <input type="range" id="inspector-resize-slider" min="0" max="500" value="100" style="width: 100%; height: 4px; background: rgba(255,255,255,0.1); border-radius: 2px; outline: none; -webkit-appearance: none;">
            </div>
            
            <!-- Rotation -->
            <div style="display: flex; justify-content: space-between; align-items: center; margin-top: 4px;">
                <span style="font-size: 11px; color: var(--text-secondary);">Rotation:</span>
                <select id="inspector-rotation-select" style="background: rgba(0,0,0,0.2); border: 1px solid rgba(255,255,255,0.1); color: #fff; padding: 2px 6px; border-radius: 4px; font-size: 11px; outline: none; cursor: pointer;">
                    <option value="0">0° (Normal)</option>
                    <option value="90">90° CW</option>
                    <option value="180">180°</option>
                    <option value="270">270° CW</option>
                </select>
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
                if (now >= clip.start && now <= clip.end) {
                    clip.key_moment = now;
                    showClipInInspector(clip, isHighlights, timelineStart, timelineEnd);
                    renderTimeline();
                } else {
                    alert(`Playhead (${now.toFixed(1)}s) is outside the bounds of Clip #${id} (${clip.start.toFixed(1)}s - ${clip.end.toFixed(1)}s). Please scrub inside the clip bounds first.`);
                }
            }
        });
    }
    
    if (clearKmBtn) {
        clearKmBtn.addEventListener('click', () => {
            clip.key_moment = undefined;
            showClipInInspector(clip, isHighlights, timelineStart, timelineEnd);
            renderTimeline();
        });
    }

    // Set initial values and wire up listeners for Basic Edit Controls
    const volSlider = document.getElementById('inspector-vol-slider');
    const volVal = document.getElementById('inspector-vol-val');
    const speedEnable = document.getElementById('inspector-speed-enable');
    const speedInput = document.getElementById('inspector-speed-input');
    const resizeSlider = document.getElementById('inspector-resize-slider');
    const resizeVal = document.getElementById('inspector-resize-val');
    const rotationSelect = document.getElementById('inspector-rotation-select');

    if (volSlider && volVal) {
        const curVol = clip.volume !== undefined ? clip.volume : 0;
        volSlider.value = curVol;
        volVal.innerText = curVol === 0 ? '0% (Soundtrack Only)' : `${curVol}%`;
        volSlider.addEventListener('input', (e) => {
            const val = parseInt(e.target.value);
            volVal.innerText = val === 0 ? '0% (Soundtrack Only)' : `${val}%`;
            clip.volume = val;
        });
    }

    if (speedEnable && speedInput) {
        const hasSpeed = clip.custom_speed !== undefined && clip.custom_speed !== null;
        speedEnable.checked = hasSpeed;
        speedInput.disabled = !hasSpeed;
        speedInput.value = hasSpeed ? clip.custom_speed : 1.0;
        
        speedEnable.addEventListener('change', (e) => {
            const active = e.target.checked;
            speedInput.disabled = !active;
            if (active) {
                clip.custom_speed = parseFloat(speedInput.value);
            } else {
                clip.custom_speed = undefined;
            }
        });
        
        speedInput.addEventListener('input', (e) => {
            let val = parseFloat(e.target.value);
            if (isNaN(val)) val = 1.0;
            if (val < 0.5) val = 0.5;
            if (val > 50.0) val = 50.0;
            clip.custom_speed = val;
        });
    }

    if (resizeSlider && resizeVal) {
        const curResize = clip.resize !== undefined ? clip.resize : 100;
        resizeSlider.value = curResize;
        resizeVal.innerText = `${curResize}%`;
        resizeSlider.addEventListener('input', (e) => {
            const val = parseInt(e.target.value);
            resizeVal.innerText = `${val}%`;
            clip.resize = val;
        });
    }

    if (rotationSelect) {
        const curRot = clip.rotation !== undefined ? clip.rotation : 0;
        rotationSelect.value = curRot;
        rotationSelect.addEventListener('change', (e) => {
            clip.rotation = parseInt(e.target.value);
        });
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
        if (!appState.videoFile) return;
        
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
        alert('Task processing cancelled by user.');
    });
}
