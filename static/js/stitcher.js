// Custom Dialog System
function showCustomAlert(message, title = 'ClipStitch Message') {
    return new Promise((resolve) => {
        const modal = document.getElementById('custom-app-dialog-modal');
        const titleEl = document.getElementById('custom-dialog-title');
        const msgEl = document.getElementById('custom-dialog-message');
        const cancelBtn = document.getElementById('custom-dialog-cancel-btn');
        const confirmBtn = document.getElementById('custom-dialog-confirm-btn');

        if (!modal) {
            alert(message);
            resolve(true);
            return;
        }

        titleEl.innerText = title;
        msgEl.innerText = message;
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

function showCustomConfirm(message, title = 'ClipStitch Confirmation') {
    return new Promise((resolve) => {
        const modal = document.getElementById('custom-app-dialog-modal');
        const titleEl = document.getElementById('custom-dialog-title');
        const msgEl = document.getElementById('custom-dialog-message');
        const cancelBtn = document.getElementById('custom-dialog-cancel-btn');
        const confirmBtn = document.getElementById('custom-dialog-confirm-btn');

        if (!modal) {
            resolve(confirm(message));
            return;
        }

        titleEl.innerText = title;
        msgEl.innerText = message;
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

// Global App State
let clipSequence = []; // [{ id, file, name, url, duration }]
let sessionId = `session_${Date.now()}`;
let activeClipIdx = 0;
let pollInterval = null;
let draggedClipIdx = null;
let currentZoom = 100; // % (minimum 100%)
let isDraggingPlayhead = false;
let isStitchedMasterMode = false;

// DOM Elements
const clipsZone = document.getElementById('clips-zone');
const clipsInput = document.getElementById('clips-input');
const clipsText = document.getElementById('clips-text');
const clipsInfo = document.getElementById('clips-info');

const stitchBtn = document.getElementById('stitch-btn');
const resetBtn = document.getElementById('reset-btn');

const clipSeriesList = document.getElementById('clip-series-list');
const totalClipsCounts = document.querySelectorAll('#total-clips-count');
const playerPlaceholder = document.getElementById('player-placeholder');
const previewPlayer = document.getElementById('preview-player');
const playerTitle = document.getElementById('player-title');
const videoSpecsBadge = document.getElementById('video-specs-badge');
const maxResBadge = document.getElementById('max-res-badge');

const timelineScrollWrapper = document.getElementById('timeline-scroll-wrapper');
const timelineInnerTrack = document.getElementById('timeline-inner-track');
const timelineRuler = document.getElementById('timeline-ruler');
const timelinePlayhead = document.getElementById('timeline-playhead');
const rulerTotalTime = document.getElementById('ruler-total-time');
const rulerMidTime = document.getElementById('ruler-mid-time');
const timelineZoomSlider = document.getElementById('timeline-zoom-slider');
const zoomVal = document.getElementById('zoom-val');

const exportBar = document.getElementById('export-bar');
const stitchedDurStr = document.getElementById('stitched-dur-str');
const masterSpecsStr = document.getElementById('master-specs-str');
const downloadMasterBtn = document.getElementById('download-master-btn');
const downloadPreviewBtn = document.getElementById('download-preview-btn');

const loadingOverlay = document.getElementById('loading-overlay');
const loaderStatus = document.getElementById('loader-status');
const loaderSubstatus = document.getElementById('loader-substatus');
const progressBarFill = document.getElementById('progress-bar-fill');
const progressPercentage = document.getElementById('progress-percentage');
const envStatus = document.getElementById('env-status');

// Format Helpers
function formatBytes(bytes) {
    if (!bytes || bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return (bytes / Math.pow(k, i)).toFixed(1) + ' ' + sizes[i];
}

function formatTime(seconds) {
    if (!seconds || isNaN(seconds)) return '00:00';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

// Add Video Clips Placed AFTER Currently Selected Clip
async function addVideoClips(files) {
    if (!files || files.length === 0) return;

    const fileList = Array.from(files);
    if (loaderStatus) loaderStatus.innerText = `Preparing H.264 web previews for ${fileList.length} clip(s)...`;
    if (loadingOverlay) loadingOverlay.classList.remove('hidden');

    const newClips = [];

    for (let i = 0; i < fileList.length; i++) {
        const file = fileList[i];
        const clipIdx = clipSequence.length + i;

        let serverUrl = null;
        let serverDur = 0;

        try {
            const formData = new FormData();
            formData.append('session_id', sessionId);
            formData.append('clip_idx', clipIdx);
            formData.append('video', file);

            const res = await fetch('/api/upload_clip', {
                method: 'POST',
                body: formData
            });
            if (res.ok) {
                const data = await res.json();
                serverUrl = data.url;
                serverDur = data.duration || 0;
            }
        } catch (err) {
            console.log('Clip preview generation notice:', err);
        }

        const url = serverUrl || URL.createObjectURL(file);

        newClips.push({
            id: 'clip_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7) + '_' + i,
            file: file,
            name: file.name,
            url: url,
            duration: serverDur
        });
    }

    if (loadingOverlay) loadingOverlay.classList.add('hidden');

    // Determine insertion position: insert AFTER currently selected clip if active
    let insertIdx = clipSequence.length;
    if (activeClipIdx >= 0 && activeClipIdx < clipSequence.length) {
        insertIdx = activeClipIdx + 1;
    }

    // Insert new clips at insertIdx
    clipSequence.splice(insertIdx, 0, ...newClips);

    isStitchedMasterMode = false;
    renderHorizontalTimeline();

    // Select the first newly inserted clip for preview
    if (clipSequence.length > 0) {
        selectClipForPreview(insertIdx, 0, true);
    }
}

function getTotalSequenceDuration() {
    let total = 0;
    clipSequence.forEach(c => total += (c.duration || 1));
    return total;
}

// Render Proportional Clip Boxes Scaled Together with Timeline Track
function renderHorizontalTimeline() {
    if (!clipSeriesList) return;
    clipSeriesList.innerHTML = '';

    totalClipsCounts.forEach(el => el.innerText = `${clipSequence.length}`);

    if (clipSequence.length === 0) {
        clipSeriesList.innerHTML = `
            <div style="font-size: 11px; color: var(--text-secondary); text-align: center; width: 100%; padding: 16px;">
                No clips added yet. Add MP4 clips in the sidebar to populate horizontal timeline.
            </div>
        `;
        if (stitchBtn) stitchBtn.disabled = true;
        if (playerPlaceholder) playerPlaceholder.classList.remove('hidden');
        if (previewPlayer) previewPlayer.classList.add('hidden');
        if (rulerTotalTime) rulerTotalTime.innerText = '00:00';
        if (rulerMidTime) rulerMidTime.innerText = '00:00';
        if (timelineInnerTrack) timelineInnerTrack.style.width = '100%';
        return;
    }

    if (stitchBtn) stitchBtn.disabled = false;

    // Unified Track Width Scaling (Minimum 100%)
    const trackWidthPct = Math.max(100, currentZoom);
    if (timelineInnerTrack) {
        timelineInnerTrack.style.width = `${trackWidthPct}%`;
    }

    const totalDur = getTotalSequenceDuration();
    if (rulerTotalTime) rulerTotalTime.innerText = formatTime(totalDur);
    if (rulerMidTime) rulerMidTime.innerText = formatTime(totalDur / 2);

    clipSequence.forEach((item, idx) => {
        const card = document.createElement('div');
        card.className = `horizontal-clip-card ${idx === activeClipIdx && !isStitchedMasterMode ? 'active' : ''}`;

        // Sized proportionally relative to the unified scalable track width
        const clipDur = item.duration || 1;
        const widthPct = (clipDur / totalDur) * 100;
        
        card.style.width = `${widthPct}%`;
        card.style.minWidth = '45px';
        card.draggable = true;

        card.innerHTML = `
            <div class="clip-header-row">
                <span class="clip-badge-idx">#${idx + 1}</span>
                <span class="clip-title-text" title="${item.name}">${item.name}</span>
            </div>
            <div class="clip-footer-row">
                <span class="clip-dur-text" id="dur-tag-${idx}">${item.duration ? item.duration.toFixed(1) + 's' : '...'}</span>
                <button class="clip-remove-btn" title="Remove Clip">🗑️</button>
            </div>
        `;

        if (!item.duration) {
            const tempVid = document.createElement('video');
            tempVid.src = item.url;
            tempVid.onloadedmetadata = () => {
                item.duration = tempVid.duration;
                const durSpan = document.getElementById(`dur-tag-${idx}`);
                if (durSpan) durSpan.innerText = `${item.duration.toFixed(1)}s`;
                renderHorizontalTimeline();
            };
        }

        card.addEventListener('click', (e) => {
            if (e.target.closest('.clip-remove-btn')) return;
            isStitchedMasterMode = false;
            selectClipForPreview(idx, 0, true);
        });

        card.querySelector('.clip-remove-btn')?.addEventListener('click', (e) => {
            e.stopPropagation();
            clipSequence.splice(idx, 1);
            if (activeClipIdx >= clipSequence.length) activeClipIdx = Math.max(0, clipSequence.length - 1);
            renderHorizontalTimeline();
            if (clipSequence.length > 0) selectClipForPreview(activeClipIdx, 0, false);
        });

        // Horizontal Drag and Drop Reordering Handlers
        card.addEventListener('dragstart', (e) => {
            draggedClipIdx = idx;
            card.classList.add('dragging');
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/plain', idx);
        });

        card.addEventListener('dragover', (e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            card.classList.add('drag-over');
        });

        card.addEventListener('dragleave', () => {
            card.classList.remove('drag-over');
        });

        card.addEventListener('drop', (e) => {
            e.preventDefault();
            card.classList.remove('drag-over');
            if (draggedClipIdx !== null && draggedClipIdx !== idx) {
                const movedItem = clipSequence.splice(draggedClipIdx, 1)[0];
                clipSequence.splice(idx, 0, movedItem);
                activeClipIdx = idx;
                renderHorizontalTimeline();
                selectClipForPreview(idx, 0, true);
            }
        });

        card.addEventListener('dragend', () => {
            card.classList.remove('dragging');
            draggedClipIdx = null;
        });

        clipSeriesList.appendChild(card);
    });

    updateTimelinePlayheadPosition();
}

function selectClipForPreview(idx, startOffset = 0, autoPlay = true) {
    if (idx < 0 || idx >= clipSequence.length) return;
    activeClipIdx = idx;
    const item = clipSequence[idx];

    // Highlight active card
    const cards = clipSeriesList.querySelectorAll('.horizontal-clip-card');
    cards.forEach((c, i) => {
        if (i === idx && !isStitchedMasterMode) c.classList.add('active');
        else c.classList.remove('active');
    });

    if (playerPlaceholder) playerPlaceholder.classList.add('hidden');
    if (previewPlayer) {
        previewPlayer.classList.remove('hidden');
        previewPlayer.style.display = 'block';
        previewPlayer.style.height = '380px';
        previewPlayer.src = item.url;
        previewPlayer.load();
        if (startOffset > 0) {
            previewPlayer.currentTime = startOffset;
        }
        if (autoPlay) {
            previewPlayer.play().catch(e => console.log('Autoplay notice:', e));
        }
    }

    if (playerTitle) playerTitle.innerText = `🎬 Previewing Clip #${idx + 1}: ${item.name}`;
    if (videoSpecsBadge) {
        videoSpecsBadge.innerText = item.duration ? `${item.duration.toFixed(1)}s` : 'Loading...';
        videoSpecsBadge.style.display = 'inline-block';
    }
}

// Continuous Multi-Clip Playback Engine
if (previewPlayer) {
    previewPlayer.addEventListener('ended', () => {
        if (isStitchedMasterMode) return;
        if (activeClipIdx + 1 < clipSequence.length) {
            selectClipForPreview(activeClipIdx + 1, 0, true);
        }
    });

    previewPlayer.addEventListener('timeupdate', () => {
        updateTimelinePlayheadPosition();
    });
}

function updateTimelinePlayheadPosition() {
    if (clipSequence.length === 0 || !timelinePlayhead) return;

    let globalTime = 0;
    const totalDur = getTotalSequenceDuration();

    if (isStitchedMasterMode && previewPlayer.duration) {
        globalTime = previewPlayer.currentTime;
    } else {
        for (let i = 0; i < activeClipIdx; i++) {
            globalTime += (clipSequence[i].duration || 0);
        }
        globalTime += (previewPlayer.currentTime || 0);
    }

    const pct = totalDur > 0 ? (globalTime / totalDur) * 100 : 0;
    timelinePlayhead.style.left = `${Math.min(100, Math.max(0, pct))}%`;
}

// Interactive Playhead Dragging & Seeking across Unified Track
function handleScrubAtEvent(e) {
    if (!timelineInnerTrack || clipSequence.length === 0) return;

    const rect = timelineInnerTrack.getBoundingClientRect();
    const offsetX = Math.max(0, Math.min(e.clientX - rect.left, rect.width));
    const pct = offsetX / rect.width;
    const totalDur = getTotalSequenceDuration();
    const targetGlobalTime = pct * totalDur;

    if (timelinePlayhead) {
        timelinePlayhead.style.left = `${pct * 100}%`;
    }

    if (isStitchedMasterMode && previewPlayer.duration) {
        previewPlayer.currentTime = targetGlobalTime;
        return;
    }

    // Find clip and local clip offset for targetGlobalTime
    let accum = 0;
    for (let i = 0; i < clipSequence.length; i++) {
        const clipDur = clipSequence[i].duration || 1;
        if (targetGlobalTime <= accum + clipDur || i === clipSequence.length - 1) {
            const localOffset = Math.max(0, targetGlobalTime - accum);
            if (activeClipIdx !== i) {
                selectClipForPreview(i, localOffset, false);
            } else if (previewPlayer) {
                previewPlayer.currentTime = localOffset;
            }
            break;
        }
        accum += clipDur;
    }
}

if (timelinePlayhead) {
    timelinePlayhead.addEventListener('mousedown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        isDraggingPlayhead = true;
    });
}

if (timelineInnerTrack) {
    timelineInnerTrack.addEventListener('mousedown', (e) => {
        if (e.target.closest('.clip-remove-btn')) return;
        isDraggingPlayhead = true;
        handleScrubAtEvent(e);
    });
}

window.addEventListener('mousemove', (e) => {
    if (isDraggingPlayhead) {
        handleScrubAtEvent(e);
    }
});

window.addEventListener('mouseup', () => {
    isDraggingPlayhead = false;
});

// Timeline Zoom Slider (Minimum 100%, Max 400%)
if (timelineZoomSlider) {
    timelineZoomSlider.addEventListener('input', (e) => {
        currentZoom = Math.max(100, parseInt(e.target.value, 10));
        if (zoomVal) zoomVal.innerText = `${currentZoom}%`;
        renderHorizontalTimeline();
    });
}

// Spacebar Play/Pause Shortcut
window.addEventListener('keydown', (e) => {
    if (e.code === 'Space' || e.key === ' ') {
        const activeTag = document.activeElement ? document.activeElement.tagName : '';
        if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') return;

        if (previewPlayer && previewPlayer.src) {
            e.preventDefault();
            if (previewPlayer.paused) {
                previewPlayer.play().catch(err => console.log('Play notice:', err));
            } else {
                previewPlayer.pause();
            }
        }
    }
});

// File Pickers & Drag & Drop setup
if (clipsInput) {
    clipsInput.addEventListener('change', (e) => {
        addVideoClips(e.target.files);
        clipsInput.value = '';
    });
}

if (clipsZone) {
    clipsZone.addEventListener('dragover', (e) => {
        e.preventDefault();
        clipsZone.classList.add('dragover');
    });
    clipsZone.addEventListener('dragleave', (e) => {
        e.preventDefault();
        clipsZone.classList.remove('dragover');
    });
    clipsZone.addEventListener('drop', (e) => {
        e.preventDefault();
        clipsZone.classList.remove('dragover');
        if (e.dataTransfer && e.dataTransfer.files) {
            addVideoClips(e.dataTransfer.files);
        }
    });
}

// Progress Polling
function startProgressPolling(sid) {
    if (pollInterval) clearInterval(pollInterval);
    pollInterval = setInterval(async () => {
        try {
            const res = await fetch(`/api/progress/${sid}`);
            if (res.ok) {
                const data = await res.json();
                if (data) {
                    const pct = data.percentage || 0;
                    if (progressBarFill) progressBarFill.style.width = `${pct}%`;
                    if (progressPercentage) progressPercentage.innerText = `${pct}%`;
                    if (loaderStatus) loaderStatus.innerText = data.status || 'Stitching video series...';
                }
            }
        } catch (e) {
            console.log('Progress poll notice:', e);
        }
    }, 1000);
}

function stopProgressPolling() {
    if (pollInterval) {
        clearInterval(pollInterval);
        pollInterval = null;
    }
}

// Stitch Action Button
if (stitchBtn) {
    stitchBtn.addEventListener('click', async () => {
        if (clipSequence.length === 0) {
            showCustomAlert('Please add at least one MP4 video clip to stitch.', 'No Video Clips');
            return;
        }

        if (loadingOverlay) loadingOverlay.classList.remove('hidden');
        if (progressBarFill) progressBarFill.style.width = '0%';
        if (progressPercentage) progressPercentage.innerText = '0%';
        if (loaderStatus) loaderStatus.innerText = 'Analyzing video resolutions & bitrates...';
        if (envStatus) envStatus.innerText = 'Stitching...';

        startProgressPolling(sessionId);

        try {
            const formData = new FormData();
            formData.append('session_id', sessionId);
            clipSequence.forEach(c => formData.append('videos', c.file));

            const res = await fetch('/api/stitch', {
                method: 'POST',
                body: formData
            });

            stopProgressPolling();

            if (!res.ok) {
                const errData = await res.json().catch(() => ({}));
                throw new Error(errData.detail || `Stitching failed with HTTP status ${res.status}`);
            }

            const data = await res.json();
            if (loadingOverlay) loadingOverlay.classList.add('hidden');

            if (data.success) {
                isStitchedMasterMode = true;
                if (previewPlayer) {
                    previewPlayer.classList.remove('hidden');
                    previewPlayer.style.display = 'block';
                    previewPlayer.style.height = '380px';
                    previewPlayer.src = data.master_url;
                    previewPlayer.load();
                    previewPlayer.play().catch(e => console.log('Autoplay notice:', e));
                }
                if (playerPlaceholder) playerPlaceholder.classList.add('hidden');

                if (playerTitle) playerTitle.innerText = `🎬 Stitched Master Video (${data.clip_count} clips)`;
                if (videoSpecsBadge) {
                    videoSpecsBadge.innerText = `${data.duration.toFixed(1)}s`;
                    videoSpecsBadge.style.display = 'inline-block';
                }
                if (maxResBadge) {
                    maxResBadge.innerText = data.resolution_label || 'Source Max Res';
                    maxResBadge.style.display = 'inline-block';
                }

                if (exportBar) exportBar.classList.remove('hidden');
                if (stitchedDurStr) stitchedDurStr.innerText = `${data.duration.toFixed(1)}s`;
                if (masterSpecsStr) {
                    masterSpecsStr.innerText = `Maximum Source Resolution: ${data.resolution_label || data.resolution} @ ${data.bitrate || 'Original Bitrate'}`;
                }
                if (downloadMasterBtn) downloadMasterBtn.href = data.master_url;
                if (downloadPreviewBtn) downloadPreviewBtn.href = data.preview_url;
                if (envStatus) envStatus.innerText = 'Stitched';

                showCustomAlert(`Video series stitched successfully!\n\nRendered at Maximum Source Resolution: ${data.resolution_label || data.resolution} (${data.bitrate || 'Original Bitrate'})\n\nMaster Video and 480p Web Preview are ready for download.`, 'Stitching Complete');
            } else {
                showCustomAlert('Video series stitching failed.', 'Stitch Failure');
            }
        } catch (err) {
            stopProgressPolling();
            if (loadingOverlay) loadingOverlay.classList.add('hidden');
            if (envStatus) envStatus.innerText = 'Error';
            showCustomAlert(`Error stitching video series: ${err.message}`, 'Stitch Error');
        }
    });
}

// Reset Workspace
if (resetBtn) {
    resetBtn.addEventListener('click', async () => {
        const confirmReset = await showCustomConfirm('Are you sure you want to reset the workspace and clear all clips?', 'Reset Workspace');
        if (!confirmReset) return;

        if (sessionId) {
            fetch(`/api/reset/${sessionId}`, { method: 'POST' }).catch(() => {});
        }

        clipSequence = [];
        sessionId = `session_${Date.now()}`;
        activeClipIdx = 0;
        isStitchedMasterMode = false;

        if (clipsInput) clipsInput.value = '';

        if (previewPlayer) {
            previewPlayer.pause();
            previewPlayer.removeAttribute('src');
            previewPlayer.load();
            previewPlayer.classList.add('hidden');
        }
        if (playerPlaceholder) playerPlaceholder.classList.remove('hidden');
        if (exportBar) exportBar.classList.add('hidden');
        if (maxResBadge) maxResBadge.style.display = 'none';
        if (envStatus) envStatus.innerText = 'Idle';

        renderHorizontalTimeline();
        showCustomAlert('Workspace reset successfully.', 'Workspace Reset');
    });
}
