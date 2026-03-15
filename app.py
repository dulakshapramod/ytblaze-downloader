from flask import Flask, render_template, request, jsonify, send_file, Response
from flask_cors import CORS
import yt_dlp
import os
import re
import uuid
import threading
import time

app = Flask(__name__, static_folder='static', template_folder='templates')
CORS(app)

DOWNLOAD_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'downloads')
os.makedirs(DOWNLOAD_DIR, exist_ok=True)

# Store download progress
download_progress = {}


def clean_old_files():
    """Remove downloaded files older than 10 minutes"""
    while True:
        time.sleep(300)  # Check every 5 minutes
        try:
            now = time.time()
            for filename in os.listdir(DOWNLOAD_DIR):
                filepath = os.path.join(DOWNLOAD_DIR, filename)
                if os.path.isfile(filepath) and now - os.path.getmtime(filepath) > 600:
                    os.remove(filepath)
        except Exception:
            pass


cleanup_thread = threading.Thread(target=clean_old_files, daemon=True)
cleanup_thread.start()


@app.route('/')
def index():
    return render_template('index.html')


@app.route('/api/info', methods=['POST'])
def get_video_info():
    """Fetch video information and available formats"""
    data = request.get_json()
    url = data.get('url', '').strip()

    if not url:
        return jsonify({'error': 'URL is required'}), 400

    # Validate YouTube URL
    youtube_regex = r'(https?://)?(www\.)?(youtube\.com|youtu\.be)/.+'
    if not re.match(youtube_regex, url):
        return jsonify({'error': 'Invalid YouTube URL'}), 400

    try:
        ydl_opts = {
            'quiet': True,
            'no_warnings': True,
            'extract_flat': False,
        }

        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info = ydl.extract_info(url, download=False)

        # Get available formats
        formats = []
        seen_qualities = set()

        # Collect video+audio formats
        for f in info.get('formats', []):
            height = f.get('height')
            ext = f.get('ext', 'mp4')
            vcodec = f.get('vcodec', 'none')
            acodec = f.get('acodec', 'none')
            filesize = f.get('filesize') or f.get('filesize_approx', 0)

            if height and vcodec != 'none':
                quality_key = f"{height}p"
                if quality_key not in seen_qualities:
                    seen_qualities.add(quality_key)
                    formats.append({
                        'format_id': f.get('format_id'),
                        'quality': quality_key,
                        'height': height,
                        'ext': ext,
                        'filesize': filesize,
                        'has_audio': acodec != 'none',
                    })

        # Sort by height descending
        formats.sort(key=lambda x: x['height'], reverse=True)

        # Add audio-only option
        formats.append({
            'format_id': 'audio_only',
            'quality': 'Audio Only (MP3)',
            'height': 0,
            'ext': 'mp3',
            'filesize': 0,
            'has_audio': True,
        })

        result = {
            'title': info.get('title', 'Unknown'),
            'thumbnail': info.get('thumbnail', ''),
            'duration': info.get('duration', 0),
            'channel': info.get('channel', info.get('uploader', 'Unknown')),
            'view_count': info.get('view_count', 0),
            'formats': formats,
        }

        return jsonify(result)

    except Exception as e:
        return jsonify({'error': f'Failed to fetch video info: {str(e)}'}), 500


@app.route('/api/download', methods=['POST'])
def download_video():
    """Download video in selected quality"""
    data = request.get_json()
    url = data.get('url', '').strip()
    quality = data.get('quality', '720p')
    format_id = data.get('format_id', '')

    if not url:
        return jsonify({'error': 'URL is required'}), 400

    download_id = str(uuid.uuid4())
    download_progress[download_id] = {'status': 'starting', 'percent': 0}

    try:
        def progress_hook(d):
            if d['status'] == 'downloading':
                percent_str = d.get('_percent_str', '0%').strip().replace('%', '')
                try:
                    download_progress[download_id] = {
                        'status': 'downloading',
                        'percent': float(percent_str)
                    }
                except ValueError:
                    pass
            elif d['status'] == 'finished':
                download_progress[download_id] = {
                    'status': 'processing',
                    'percent': 100
                }

        output_template = os.path.join(DOWNLOAD_DIR, f'{download_id}.%(ext)s')

        if quality == 'Audio Only (MP3)':
            ydl_opts = {
                'format': 'bestaudio/best',
                'outtmpl': output_template,
                'quiet': True,
                'no_warnings': True,
                'progress_hooks': [progress_hook],
                'postprocessors': [{
                    'key': 'FFmpegExtractAudio',
                    'preferredcodec': 'mp3',
                    'preferredquality': '192',
                }],
            }
        else:
            # Extract height from quality string (e.g., "720p" -> 720)
            height = int(quality.replace('p', ''))
            ydl_opts = {
                'format': f'bestvideo[height<={height}]+bestaudio/best[height<={height}]/best',
                'outtmpl': output_template,
                'quiet': True,
                'no_warnings': True,
                'progress_hooks': [progress_hook],
                'merge_output_format': 'mp4',
            }

        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info = ydl.extract_info(url, download=True)
            title = info.get('title', 'video')

        # Find the downloaded file
        downloaded_file = None
        for f in os.listdir(DOWNLOAD_DIR):
            if f.startswith(download_id):
                downloaded_file = os.path.join(DOWNLOAD_DIR, f)
                break

        if not downloaded_file:
            return jsonify({'error': 'Download failed - file not found'}), 500

        download_progress[download_id] = {
            'status': 'done',
            'percent': 100,
            'file_id': download_id,
            'filename': os.path.basename(downloaded_file),
            'title': title,
        }

        return jsonify({
            'success': True,
            'download_id': download_id,
            'filename': os.path.basename(downloaded_file),
            'title': title,
        })

    except Exception as e:
        download_progress[download_id] = {'status': 'error', 'error': str(e)}
        return jsonify({'error': f'Download failed: {str(e)}'}), 500


@app.route('/api/progress/<download_id>')
def get_progress(download_id):
    """Get download progress"""
    progress = download_progress.get(download_id, {'status': 'unknown'})
    return jsonify(progress)


@app.route('/api/file/<filename>')
def serve_file(filename):
    """Serve downloaded file"""
    filepath = os.path.join(DOWNLOAD_DIR, filename)
    if not os.path.exists(filepath):
        return jsonify({'error': 'File not found'}), 404

    # Get the title from query params for the download filename
    title = request.args.get('title', 'video')
    # Clean filename
    safe_title = re.sub(r'[^\w\s\-.]', '', title).strip()
    ext = os.path.splitext(filename)[1]
    download_name = f"{safe_title}{ext}"

    return send_file(
        filepath,
        as_attachment=True,
        download_name=download_name,
    )


if __name__ == '__main__':
    app.run(debug=True, port=5000, host='0.0.0.0')
