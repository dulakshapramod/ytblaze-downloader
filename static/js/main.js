document.addEventListener('DOMContentLoaded', () => {
    const urlInput = document.getElementById('url-input');
    const fetchBtn = document.getElementById('fetch-btn');
    const pasteBtn = document.getElementById('paste-btn');
    const resultSection = document.getElementById('result-section');
    const errorMsg = document.getElementById('error-msg');
    const errorText = document.getElementById('error-text');
    const qualityGrid = document.getElementById('quality-grid');
    const downloadBtn = document.getElementById('download-btn');
    const downloadBtnText = document.getElementById('download-btn-text');
    const progressWrapper = document.getElementById('progress-wrapper');
    const progressFill = document.getElementById('progress-fill');
    const progressPercent = document.getElementById('progress-percent');
    const progressStatus = document.getElementById('progress-status');
    const completeWrapper = document.getElementById('complete-wrapper');
    const saveLink = document.getElementById('save-link');

    let currentVideoInfo = null;
    let selectedQuality = null;
    let activeDownloadId = null;

    // Helper: Format views
    function formatViews(num) {
        if (num >= 1000000) return (num / 1000000).toFixed(1) + 'M';
        if (num >= 1000) return (num / 1000).toFixed(1) + 'K';
        return num;
    }

    // Helper: Format duration
    function formatDuration(sec) {
        const hrs = Math.floor(sec / 3600);
        const mins = Math.floor((sec % 3600) / 60);
        const secs = sec % 60;
        return (hrs > 0 ? hrs + ':' : '') + 
               (mins < 10 && hrs > 0 ? '0' : '') + mins + ':' + 
               (secs < 10 ? '0' : '') + secs;
    }

    // Paste handler
    pasteBtn.addEventListener('click', async () => {
        try {
            const text = await navigator.clipboard.readText();
            urlInput.value = text;
        } catch (err) {
            console.error('Failed to paste:', err);
        }
    });

    // Fetch Video Info
    fetchBtn.addEventListener('click', async () => {
        const url = urlInput.value.trim();
        if (!url) return;

        // UI Reset
        errorMsg.classList.add('hidden');
        resultSection.classList.add('hidden');
        fetchBtn.disabled = true;
        fetchBtn.querySelector('.btn-text').classList.add('hidden');
        fetchBtn.querySelector('.btn-loading').classList.remove('hidden');

        try {
            const response = await fetch('/api/info', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ url })
            });

            const data = await response.json();

            if (data.error) {
                throw new Error(data.error);
            }

            currentVideoInfo = data;
            displayVideoDetail(data);

        } catch (err) {
            errorText.textContent = err.message || 'Failed to connect to server';
            errorMsg.classList.remove('hidden');
        } finally {
            fetchBtn.disabled = false;
            fetchBtn.querySelector('.btn-text').classList.remove('hidden');
            fetchBtn.querySelector('.btn-loading').classList.add('hidden');
        }
    });

    function displayVideoDetail(info) {
        document.getElementById('video-thumbnail').src = info.thumbnail;
        document.getElementById('video-title').textContent = info.title;
        document.getElementById('video-channel').textContent = info.channel;
        document.getElementById('video-views').textContent = formatViews(info.view_count);
        document.getElementById('duration-badge').textContent = formatDuration(info.duration);

        // Populate Qualities
        qualityGrid.innerHTML = '';
        info.formats.forEach((f, index) => {
            const btn = document.createElement('button');
            btn.className = 'quality-btn';
            if (index === 0) {
                btn.classList.add('active');
                selectedQuality = f;
            }

            const label = document.createElement('span');
            label.textContent = f.quality;
            btn.appendChild(label);

            if (!f.has_audio && f.quality !== 'Audio Only (MP3)') {
                const badge = document.createElement('span');
                badge.className = 'q-badge';
                badge.textContent = 'no audio';
                btn.appendChild(badge);
            }

            btn.onclick = () => {
                document.querySelectorAll('.quality-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                selectedQuality = f;
            };

            qualityGrid.appendChild(btn);
        });

        // Show section
        resultSection.classList.remove('hidden');
        progressWrapper.classList.add('hidden');
        completeWrapper.classList.add('hidden');
        downloadBtn.classList.remove('hidden');
        
        // Scroll to results
        resultSection.scrollIntoView({ behavior: 'smooth' });
    }

    // Start Download
    downloadBtn.addEventListener('click', async () => {
        if (!currentVideoInfo || !selectedQuality) return;

        downloadBtn.disabled = true;
        progressWrapper.classList.remove('hidden');
        completeWrapper.classList.add('hidden');
        progressFill.style.width = '0%';
        progressPercent.textContent = '0%';
        progressStatus.textContent = 'Starting download...';

        try {
            const response = await fetch('/api/download', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    url: urlInput.value.trim(),
                    quality: selectedQuality.quality,
                    format_id: selectedQuality.format_id
                })
            });

            const data = await response.json();
            if (data.error) throw new Error(data.error);

            activeDownloadId = data.download_id;
            trackProgress(activeDownloadId);

        } catch (err) {
            progressStatus.textContent = 'Error: ' + err.message;
            downloadBtn.disabled = false;
        }
    });

    function trackProgress(id) {
        const interval = setInterval(async () => {
            try {
                const response = await fetch(`/api/progress/${id}`);
                const data = await response.json();

                if (data.status === 'downloading') {
                    progressStatus.textContent = 'Downloading from YouTube...';
                    progressFill.style.width = data.percent + '%';
                    progressPercent.textContent = Math.round(data.percent) + '%';
                } else if (data.status === 'processing') {
                    progressStatus.textContent = 'Processing / Merging files...';
                    progressFill.style.width = '100%';
                    progressPercent.textContent = '99%';
                } else if (data.status === 'done') {
                    clearInterval(interval);
                    showComplete(data);
                } else if (data.status === 'error') {
                    clearInterval(interval);
                    progressStatus.textContent = 'Error: ' + data.error;
                    downloadBtn.disabled = false;
                }
            } catch (err) {
                console.error('Progress error:', err);
            }
        }, 1000);
    }

    function showComplete(data) {
        progressWrapper.classList.add('hidden');
        downloadBtn.classList.add('hidden');
        completeWrapper.classList.remove('hidden');
        
        const fileUrl = `/api/file/${data.filename}?title=${encodeURIComponent(data.title)}`;
        saveLink.href = fileUrl;
        
        // Auto download trigger
        saveLink.click();
    }
});
