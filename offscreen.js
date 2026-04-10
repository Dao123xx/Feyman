let mediaRecorder = null;
let recordedChunks = [];

chrome.runtime.onMessage.addListener((msg) => {
    if (msg.action === "START_RECORDING") {
        startRecording(msg.streamId);
    } else if (msg.action === "STOP_RECORDING") {
        stopRecording(true);
    } else if (msg.action === "CANCEL_RECORDING") {
        stopRecording(false);
    } else if (msg.action === "PAUSE_RECORDING") {
        if (mediaRecorder && mediaRecorder.state === 'recording') {
            mediaRecorder.pause();
        }
    } else if (msg.action === "RESUME_RECORDING") {
        if (mediaRecorder && mediaRecorder.state === 'paused') {
            mediaRecorder.resume();
        }
    }
});

async function startRecording(streamId) {
    try {
        const stream = await navigator.mediaDevices.getUserMedia({
            audio: {
                mandatory: {
                    chromeMediaSource: 'tab',
                    chromeMediaSourceId: streamId
                }
            },
            video: {
                mandatory: {
                    chromeMediaSource: 'tab',
                    chromeMediaSourceId: streamId
                }
            }
        });

        const audioCtx = new AudioContext();
        const source = audioCtx.createMediaStreamSource(stream);
        source.connect(audioCtx.destination);

        let mimeType = 'video/webm;codecs=h264';
        if (!MediaRecorder.isTypeSupported(mimeType)) {
            mimeType = 'video/webm;codecs=vp9';
        }
        if (!MediaRecorder.isTypeSupported(mimeType)) {
            mimeType = 'video/webm';
        }

        mediaRecorder = new MediaRecorder(stream, {
            mimeType: mimeType,
            videoBitsPerSecond: 8000000
        });

        recordedChunks = [];
        mediaRecorder.ondataavailable = (e) => {
            if (e.data.size > 0) recordedChunks.push(e.data);
        };

        // 存档版：在 offscreen 文档内用 <a download> 触发下载，再关闭页面
        mediaRecorder.onstop = () => {
            if (mediaRecorder._shouldSave) {
                saveRecording(mimeType);
            }
            stream.getTracks().forEach(t => t.stop());
            audioCtx.close();
            setTimeout(() => window.close(), 1500);
        };

        mediaRecorder._shouldSave = true;
        mediaRecorder.start(100);

    } catch (err) {
        console.error("Offscreen recording failed:", err);
    }
}

function stopRecording(save) {
    if (mediaRecorder && mediaRecorder.state !== 'inactive') {
        mediaRecorder._shouldSave = save;
        mediaRecorder.stop();
    }
}

function saveRecording(mimeType) {
    const blob = new Blob(recordedChunks, { type: mimeType });
    const url = URL.createObjectURL(blob);

    const a = document.createElement('a');
    const now = new Date();
    const timeStr = `${now.getFullYear()}${String(now.getMonth()+1).padStart(2,'0')}${String(now.getDate()).padStart(2,'0')}_${String(now.getHours()).padStart(2,'0')}${String(now.getMinutes()).padStart(2,'0')}${String(now.getSeconds()).padStart(2,'0')}`;

    a.href = url;
    a.download = `Feyman_FullTab_${timeStr}.mp4`;
    document.body.appendChild(a);
    a.click();

    setTimeout(() => {
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    }, 1000);
}
