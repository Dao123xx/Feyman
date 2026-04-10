/**
 * Feyman V33.33 - 金句采集
 */
let feymanActive = false;
let isConfirmed = false;
let overlay = null, follower = null, selection = null, toolbar = null, resInfo = null;
let markToolbar = null, markActive = false, markSelected = null;
/** 选区内标注：离屏笔画（归一化坐标），导出时与截图合成 */
let markLayerCanvas = null;
let markLayerCtx = null;
let markStrokes = [];
let markTempStroke = null;
let markDragActive = false;
let markBrushSession = null;
/** Emoji：从条上点选后，再在选区内点击放置 */
let markPendingEmoji = null;
let markEmojiStrip = null;
/** 文字：悬浮输入框 */
let markFloatingTextEditor = null;
/** 当前选中的文字笔画下标（用于拖动/缩放） */
let markTextSelectedIndex = -1;
/** 文字拖动/缩放手势 */
let markTextGesture = null;
/** 新开文字输入时记录的归一化坐标 */
let markNewTextAnchorNorm = null;

const MARK_COMMON_EMOJIS = ['😀', '😂', '👍', '❤️', '🔥', '👏', '🤔', '😮', '🎉', '💯', '😭', '🙏', '✅', '⭐', '👀', '💪'];
let aiSidePanel = null, aiPreview = null;
let aiCurrentImage = null;
let aiHasSentImage = false;
let aiSessionId = null;
let aiSessionData = null;
let aiPendingSessionInfo = null;
let aiAutoScroll = true;
let aiResponseBox = null;
/** Point 26 滚动导航气泡：已读状态（逻辑驱动、视觉隐形，不在消息上做已读标记） */
let lastReadScrollHeight = 0;
let lastReadMessageIndex = 0;
let aiScrollBubble = null;
/** 逃生舱：重选截图时暂存当前 Session，再开面板时恢复 */
let aiRestoreSession = null;
/** 重生成入口：由中断后的「重新回答」按钮调用，可传 'simple' | 'detailed' */
let _sendAiRegenerate = null;

/** 在锚点元素旁显示「简单回答 / 更详尽回答」选择，选中后执行 onChoose(mode) 并关闭 */
function showRegenChoice(anchorEl, onChoose) {
    if (!anchorEl || typeof onChoose !== 'function') return;
    let pop = document.getElementById('feyman-ai-regen-choice');
    if (pop) pop.remove();
    pop = document.createElement('div');
    pop.id = 'feyman-ai-regen-choice';
    pop.className = 'feyman-ai-regen-choice';
    pop.innerHTML = '<button type="button" class="feyman-ai-regen-opt" data-mode="simple">简单回答</button><button type="button" class="feyman-ai-regen-opt" data-mode="detailed">更详尽回答</button>';
    const close = (mode) => {
        pop.remove();
        onChoose(mode);
    };
    pop.querySelectorAll('.feyman-ai-regen-opt').forEach(btn => {
        btn.onclick = () => close(btn.getAttribute('data-mode'));
    });
    document.body.appendChild(pop);
    const r = anchorEl.getBoundingClientRect();
    pop.style.left = r.left + 'px';
    pop.style.top = (r.top - 2) + 'px';
    pop.style.transform = 'translateY(-100%)';
    const outside = (e) => {
        if (!pop.isConnected) return document.removeEventListener('mousedown', outside, true);
        if (!pop.contains(e.target) && !anchorEl.contains(e.target)) {
            document.removeEventListener('mousedown', outside, true);
            pop.remove();
        }
    };
    setTimeout(() => document.addEventListener('mousedown', outside, true), 0);
}
let aiStreamState = {
    id: null,
    msgEl: null,
    buffer: '',
    prompt: '',
    ratio: 1,
    displayIndex: 0,
    isTyping: false,
    isStreamEnded: false,
    waiting: false,
    finalized: false,
    sessionId: null,
    loadingIntervalId: null,
    typewriterRafId: null  /* 用于点击中断时取消打字机，实现前端立即冻结 */
};
let isDrawing = false, isResizing = false, isMoving = false;
let startX, startY, activeHandle = null;
let rect = { x: 0, y: 0, w: 0, h: 0, realX: 0, realY: 0, realW: 0, realH: 0 };
let moveOffset = { x: 0, y: 0 };
let isExiting = false;

// 录屏状态变量
let isRecording = false;
let isPaused = false;
let recordingStartTime = 0;
let recordingTotalPausedTime = 0;
let recordingLastPauseTime = 0;
let recordingTimerInterval = null;
let recordingToolbar = null;

// 金句采集（v33.33）
let quoteMode = false;
let quoteTargetVideo = null;
let quoteMonitorTimer = null;
let quoteIsCapturing = false;
let quoteIsProcessingQueue = false;
let quoteOutputCanvas = null;
let quoteOutputCtx = null;
let quoteActionPanel = null;
let quoteHintEl = null;
let quoteEdgeHotzone = null;
let quoteActionHideTimer = null;
let quoteCountdownEl = null;
let quoteLastAcceptedSignature = null;
let quoteLastAcceptedText = '';
let quoteRecentTexts = [];
let quoteLastGeminiAt = 0;
let quoteGeminiInFlight = false;
let quoteNeedsCatchupCapture = false;
let quoteStopRequested = false;
let quoteFrameQueue = [];
let quoteFrameCount = 0;
let quoteLastAppendAt = 0;
let quoteRestoreState = null;
let quoteSetupPhase = false;   // 用户正在框选字幕区域（尚未开始采集）
let quoteSubtitleRect = null;  // 用户确认的字幕区域 {x, y, w, h} 屏幕坐标
let quoteSetupPanel = null;    // 框选确认面板（开始采集/取消）

// 全局光标追踪
let lastMouseX = window.innerWidth / 2;
let lastMouseY = window.innerHeight / 2;
window.addEventListener('mousemove', (e) => {
    lastMouseX = e.clientX;
    lastMouseY = e.clientY;
}, { passive: true, capture: true });

// 键盘事件拦截
function isTypingInAiPanel(target) {
    if (!target || !aiSidePanel) return false;
    // 仅在 AI 面板输入时放行空格/回车，避免误触退出
    return target.closest('#feyman-ai-panel') && (
        target.classList.contains('feyman-ai-input') ||
        target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.isContentEditable
    );
}

window.addEventListener('keyup', (e) => {
    if (isRecording) {
        if (e.key === 'Escape') {
            e.preventDefault();
            e.stopImmediatePropagation();
            stopRecording(false); // ESC 取消录制
        }
        return;
    }
    
    if (isTypingInAiPanel(e.target)) return;
    if ((feymanActive || isExiting) && (e.code === 'Space' || e.key === 'Escape')) {
        e.preventDefault();
        e.stopImmediatePropagation();
        cleanup();
    }
}, { capture: true, passive: false });

const ICONS = {
    translate: `<svg viewBox="0 0 24 24"><path d="M12.87 15.07l-2.54-2.51.03-.03A17.52 17.52 0 0014.07 6H17V4h-7V2H8v2H1v2h11.17C11.5 7.92 10.44 9.75 9 11.35 8.07 10.32 7.3 9.19 6.69 8h-2c.73 1.63 1.73 3.17 2.98 4.56l-5.09 5.02L4 19l5-5 3.11 3.11.76-2.04zM18.5 10h-2L12 22h2l1.12-3h4.75L21 22h2l-4.5-12zm-2.62 7l1.62-4.33L19.12 17h-3.24z"/></svg>`,
    ai: `<svg viewBox="0 0 24 24"><path d="M20 9V7c0-1.1-.9-2-2-2h-3c0-1.66-1.34-3-3-3S9 3.34 9 5H6c-1.1 0-2 .9-2 2v2c-1.66 0-3 1.34-3 3s1.34 3 3 3v4c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2v-4c1.66 0 3-1.34 3-3s-1.34-3-3-3zM7.5 11.5c0-.83.67-1.5 1.5-1.5s1.5.67 1.5 1.5S9.83 13 9 13s-1.5-.67-1.5-1.5zM16 17H8v-2h8v2zm-1.5-4c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5z"/></svg>`,
    shot: `<svg viewBox="0 0 24 24"><path d="M9 2L7.17 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2h-3.17L15 2H9zm3 15c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5z"/></svg>`,
    annotate: `<svg viewBox="0 0 24 24"><path d="M3 17.25V21h3.75l11-11-3.75-3.75-11 11zm14.71-9.04c.39-.39.39-1.02 0-1.41L15.2 4.29a.9959.9959 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.99-1.66z"/></svg>`,
    markRect: `<svg viewBox="0 0 24 24"><rect x="4" y="6" width="16" height="12" rx="2"/></svg>`,
    markOval: `<svg viewBox="0 0 24 24"><ellipse cx="12" cy="12" rx="7" ry="5"/></svg>`,
    markArrow: `<svg viewBox="0 0 24 24"><path d="M4 12h12l-3.5-3.5L14 7l6 6-6 6-1.5-1.5L16 12H4z"/></svg>`,
    markBrush: `<svg viewBox="0 0 24 24"><path d="M7 16c0 2.21 1.79 4 4 4 2.5 0 4-1.5 4-4v-1H7v1zm11.4-9.6l-9.8 9.8-2.6-.6.6-2.6 9.8-9.8 2.6 2.6z"/></svg>`,
    markMosaic: `<svg viewBox="0 0 24 24"><path d="M3 3h8v8H3V3zm10 0h8v8h-8V3zM3 13h8v8H3v-8zm10 4h8v4h-8v-4z"/></svg>`,
    markText: `<svg viewBox="0 0 24 24"><path d="M5 4h14v3h-5v13h-4V7H5V4z"/></svg>`,
    markEmoji: `<svg viewBox="0 0 24 24"><path d="M12 2a10 10 0 1 0 .001 20.001A10 10 0 0 0 12 2zm-3.5 7a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3zm7 0a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3zM12 18c-2.33 0-4.31-1.19-5.2-3h10.4c-.89 1.81-2.87 3-5.2 3z"/></svg>`,
    markUndo: `<svg viewBox="0 0 24 24"><path d="M12.5 8c-2.65 0-5.06.99-6.9 2.6L2 7v9h9l-3.62-3.62c1.39-1.16 3.16-1.88 5.12-1.88 3.54 0 6.55 2.31 7.6 5.5l2.37-.78C21.08 11.03 17.15 8 12.5 8z"/></svg>`,
    markClear: `<svg viewBox="0 0 24 24"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg>`,
    quote: `<svg viewBox="0 0 24 24"><path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4zm5-8c.55 0 1 .45 1 1s-.45 1-1 1-1-.45-1-1 .45-1 1-1zm2 3c.55 0 1 .45 1 1s-.45 1-1 1-1-.45-1-1 .45-1 1-1z"/></svg>`,
    longShot: `<svg viewBox="0 0 24 24"><path d="M7 19h10V5H7v14zm0-16h10c1.1 0 2 .9 2 2v14c0 1.1-.9 2-2 2H7c-1.1 0-2-.9-2-2V5c0-1.1.9-2 2-2z"/></svg>`,
    record: `<svg viewBox="0 0 24 24"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8z"/><circle cx="12" cy="12" r="3"/></svg>`,
    ocr: `<svg viewBox="0 0 24 24"><path d="M2.5 4v3h5v12h3V7h5V4h-13zm19 5h-9v3h3v7h3v-7h3V9z"/></svg>`,
    done: `<svg viewBox="0 0 24 24"><path d="M9 16.2L4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4L9 16.2z"/></svg>`,
    close: `<svg viewBox="0 0 24 24"><path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>`,
    pause: `<svg viewBox="0 0 24 24"><path d="M6 4h4v16H6V4zm8 0h4v16h-4V4z"/></svg>`,
    play: `<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>`,
    stop: `<svg viewBox="0 0 24 24"><path d="M6 6h12v12H6z"/></svg>`,
    cancel: `<svg viewBox="0 0 24 24"><path d="M12 2C6.47 2 2 6.47 2 12s4.47 10 10 10 10-4.47 10-10S17.53 2 12 2zm5 13.59L15.59 17 12 13.41 8.41 17 7 15.59 10.59 12 7 8.41 8.41 7 12 10.59 15.59 7 17 8.41 13.41 12 17 15.59z"/></svg>`,
    crop: `<svg viewBox="0 0 24 24"><path d="M6 2h2v2h8v2H8v8H6V4H4V2h2zm10 8h2v10H8v2h12V10z"/></svg>`,
    send: `<svg viewBox="0 0 24 24"><path d="M3 12l18-9-4 9 4 9-18-9zm6.5 0L6 10.5V13.5L9.5 12z"/></svg>`,
    clock: `<svg viewBox="0 0 24 24"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8zm.5-12H11v6l5.25 3.15.75-1.23-4.5-2.67V7z"/></svg>`,
    expand: `<svg viewBox="0 0 24 24"><path d="M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z"/></svg>`,
    collapse: `<svg viewBox="0 0 24 24"><path d="M5 16h3v3h2v-5H5v2zm3-8H5v2h5V5H8v3zm6 11h2v-3h3v-2h-5v5zm2-11V5h-2v5h5V8h-3z"/></svg>`,
    fullscreenExpand: `<svg viewBox="0 0 24 24"><path d="M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z"/></svg>`,
    fullscreenRestore: `<svg viewBox="0 0 24 24"><path d="M5 16h3v3h2v-5H5v2zm3-8H5v2h5V5H8v3zm6 11h2v-3h3v-2h-5v5zm2-11V5h-2v5h5V8h-3z"/></svg>`,
    recapture: `<svg viewBox="0 0 24 24"><path d="M4 6c-1.1 0-2 .9-2 2v8c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2h-2l-1.5-2H7.5L6 6H4zm10 9c-2.21 0-4-1.79-4-4s1.79-4 4-4 4 1.79 4 4-1.79 4-4 4z"/></svg>`,
    // 参考图二：标准无限符号(∞)莫比乌斯环，Gemini 渐变，线条流动（加载态）；stroke 较细、尺寸在 CSS 控制
    loading: `<svg class="feyman-ai-loading-mobius" viewBox="0 0 40 24" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="feyman-gemini-gradient" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#4285F4"/><stop offset="45%" stop-color="#9B72F2"/><stop offset="75%" stop-color="#D96570"/><stop offset="100%" stop-color="#F2A83B"/></linearGradient></defs><path class="feyman-ai-loading-mobius-bg" fill="none" stroke="url(#feyman-gemini-gradient)" stroke-width="1" stroke-linecap="round" pathLength="1" d="M20 12 C32 4 32 20 20 12 C8 20 8 4 20 12"/><path class="feyman-ai-loading-mobius-flow" fill="none" stroke="url(#feyman-gemini-gradient)" stroke-width="1.2" stroke-linecap="round" pathLength="1" d="M20 12 C32 4 32 20 20 12 C8 20 8 4 20 12"/></svg>`,
    // 静态莫比乌斯（回答完成后放在首段左上角），仅底环无流动
    mobiusStatic: `<svg class="feyman-ai-mobius-static" viewBox="0 0 40 24" width="28" height="28" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="feyman-gemini-gradient-static" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#4285F4"/><stop offset="45%" stop-color="#9B72F2"/><stop offset="75%" stop-color="#D96570"/><stop offset="100%" stop-color="#F2A83B"/></linearGradient></defs><path fill="none" stroke="url(#feyman-gemini-gradient-static)" stroke-width="1.2" stroke-linecap="round" pathLength="1" d="M20 12 C32 4 32 20 20 12 C8 20 8 4 20 12"/></svg>`,
    copy: `<svg viewBox="0 0 24 24"><path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z"/></svg>`,
    regenerate: `<svg viewBox="0 0 24 24"><path d="M12 5V1L7 6l5 5V7c3.31 0 6 2.69 6 6s-2.69 6-6 6-6-2.69-6-6H4c0 4.42 3.58 8 8 8s8-3.58 8-8-3.58-8-8-8z"/></svg>`
};

// 模型列表：当前仅 Gemini 可用，其余为占位（灰色未激活）
const AI_MODEL_LIST = [
    { id: 'gemini-3-flash', label: 'Gemini-3-flash', active: true },
    { id: 'gpt-5.2', label: 'GPT-5.2', active: false },
    { id: 'sonnet-4.5', label: 'Sonnet-4.5', active: false }
];

/** 应用「回答已中断」UI：移除用户气泡、冻结助手内容或移除空气泡、追加「回答已中断」+「重新回答」、填回输入框。供点击中断与 AI_STREAM_ABORTED 共用 */
function applyAbortedUI(msgElRef, buffer, prompt) {
    if (!aiResponseBox || !msgElRef) return;
    // 中断时保留用户问题气泡，便于上下文衔接浏览
    const hasContent = (buffer || '').trim().length > 0;
    if (hasContent) {
        setAssistantMessageContent(msgElRef, buffer || '', { noActions: true });
        msgElRef.classList.remove('feyman-ai-msg-loading');
    } else {
        msgElRef.remove();
    }
    const wrap = document.createElement('div');
    wrap.className = 'feyman-ai-msg-interrupted';
    wrap.innerHTML = '<span class="feyman-ai-interrupted-text">回答已中断</span><button type="button" class="feyman-ai-regenerate-btn">重新回答</button>';
    const regenBtn = wrap.querySelector('.feyman-ai-regenerate-btn');
    const msgElKept = hasContent ? msgElRef : null;
    if (regenBtn) regenBtn.onclick = () => {
        showRegenChoice(regenBtn, (mode) => {
            wrap.remove();
            if (msgElKept) msgElKept.remove();
            if (typeof _sendAiRegenerate === 'function') _sendAiRegenerate(mode);
        });
    };
    aiResponseBox.appendChild(wrap);
    scrollAiResponseToBottom(true);
    setSendButtonIdle(aiSidePanel);
    if (aiSidePanel) {
        const input = aiSidePanel.querySelector('.feyman-ai-input');
        if (input) {
            input.value = prompt || '';
            if (typeof resetTextareaHeight === 'function') resetTextareaHeight(input);
            input.focus();
        }
    }
}

chrome.runtime.onMessage.addListener((msg) => {
    if (msg.action === "TOGGLE") feymanActive ? cleanup() : init();
    if (msg.action === "AI_STREAM_MODEL") {
        if (!aiSidePanel || msg.requestId !== aiStreamState.id) return;
        updateAiModelLabel(msg.model || '');
    }
    if (msg.action === "AI_STREAM_CHUNK") {
        if (!aiSidePanel || msg.requestId !== aiStreamState.id) return;
        if (aiStreamState.waiting) {
            aiStreamState.waiting = false;
            if (aiStreamState.loadingIntervalId) {
                clearInterval(aiStreamState.loadingIntervalId);
                aiStreamState.loadingIntervalId = null;
            }
            aiStreamState.buffer = '';
            aiStreamState.displayIndex = 0;
            if (aiStreamState.msgEl) aiStreamState.msgEl.textContent = '';
        }
        aiStreamState.buffer += msg.text || '';
        startStreamTypewriter();
    }
    if (msg.action === "AI_STREAM_END") {
        if (!aiSidePanel || msg.requestId !== aiStreamState.id) return;
        if (aiStreamState.loadingIntervalId) {
            clearInterval(aiStreamState.loadingIntervalId);
            aiStreamState.loadingIntervalId = null;
        }
        aiStreamState.isStreamEnded = true;
        if (!aiStreamState.buffer) {
            aiStreamState.buffer = 'AI 思考了很久但没说话。';
        }
        startStreamTypewriter();
    }
    if (msg.action === "AI_STREAM_ERROR") {
        if (!aiSidePanel || msg.requestId !== aiStreamState.id) return;
        if (aiStreamState.loadingIntervalId) {
            clearInterval(aiStreamState.loadingIntervalId);
            aiStreamState.loadingIntervalId = null;
        }
        if (aiStreamState.msgEl) {
            aiStreamState.msgEl.textContent = `请求失败：${msg.error || '未知错误'}`;
        }
        setSendButtonIdle(aiSidePanel);
        const input = aiSidePanel.querySelector('.feyman-ai-input');
        if (input) input.focus();
        aiStreamState = {
            id: null,
            msgEl: null,
            buffer: '',
            prompt: '',
            ratio: aiStreamState.ratio,
            displayIndex: 0,
            isTyping: false,
            isStreamEnded: false,
            waiting: false,
            finalized: false,
            sessionId: null,
            loadingIntervalId: null,
            typewriterRafId: null
        };
    }
    if (msg.action === "AI_STREAM_ABORTED") {
        if (!aiSidePanel || msg.requestId !== aiStreamState.id) return;
        aiStreamState.finalized = true;
        if (aiStreamState.typewriterRafId != null) {
            cancelAnimationFrame(aiStreamState.typewriterRafId);
            aiStreamState.typewriterRafId = null;
        }
        if (aiStreamState.loadingIntervalId) {
            clearInterval(aiStreamState.loadingIntervalId);
            aiStreamState.loadingIntervalId = null;
        }
        aiStreamState.isStreamEnded = true;
        aiStreamState.isTyping = false;
        if (aiStreamState.msgEl) applyAbortedUI(aiStreamState.msgEl, aiStreamState.buffer || '', aiStreamState.prompt || '');
        aiStreamState = {
            id: null,
            msgEl: null,
            buffer: '',
            prompt: '',
            ratio: aiStreamState.ratio,
            displayIndex: 0,
            isTyping: false,
            isStreamEnded: false,
            waiting: false,
            finalized: false,
            sessionId: null,
            loadingIntervalId: null,
            typewriterRafId: null
        };
    }
});

function init() {
    feymanActive = true;
    isConfirmed = false;
    isExiting = false;
    document.body.classList.add('feyman-active-mode');
    
    document.querySelectorAll('video').forEach(v => {
        if (v.dataset.origMuted === undefined) {
             v.dataset.origMuted = v.muted;
        }
        v.muted = true; 
        v.pause();
    });

    chrome.runtime.sendMessage({ action: "KEEP_AWAKE" });

    overlay = document.createElement('div');
    overlay.id = 'feyman-overlay';
    (document.fullscreenElement || document.body).appendChild(overlay);
    
    follower = document.createElement('div');
    follower.id = 'feyman-follower';
    overlay.appendChild(follower);

    resInfo = document.createElement('div');
    resInfo.id = 'feyman-res-info';
    overlay.appendChild(resInfo);

    rect = { realX: 0, realY: 0, realW: window.innerWidth, realH: window.innerHeight };
    
    updateFollowerState(lastMouseX, lastMouseY);

    overlay.addEventListener('mousedown', onMouseDown);
    overlay.addEventListener('contextmenu', (e) => {
        // AI 面板内不拦截右键，以便选中文字后可使用复制/剪切/粘贴
        if (e.target.closest('#feyman-ai-panel')) return;
        e.preventDefault();
        // 金句采集模式：锁定网页，不允许右键重选/退出
        if (quoteMode) return;
        if (aiSidePanel) return;
        selection ? clearSelection() : cleanup();
    });
    window.addEventListener('mousemove', onMouseMove, true);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('keydown', onGlobalKeydown, true);
    window.addEventListener('resize', onViewportChange);
    window.addEventListener('scroll', onScroll, true);
    document.addEventListener('fullscreenchange', onViewportChange);
}

function isMarkFloatingTextTarget(target) {
    return !!(markFloatingTextEditor && target && markFloatingTextEditor.contains(target));
}

function onGlobalKeydown(e) {
    if (isRecording && e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        stopRecording(false);
        return;
    }

    // 标注悬浮输入框内：不触发 Feyman 全局退出/撤销笔画
    if (isMarkFloatingTextTarget(e.target)) return;

    if (isTypingInAiPanel(e.target)) return;

    // 系统撤销：Ctrl+Z / Cmd+Z 撤销一步标注（与常见编辑器一致）
    if (
        feymanActive &&
        markActive &&
        markStrokes.length > 0 &&
        (e.ctrlKey || e.metaKey) &&
        !e.shiftKey &&
        (e.key === 'z' || e.key === 'Z')
    ) {
        e.preventDefault();
        e.stopImmediatePropagation();
        undoLastMarkStroke();
        return;
    }

    if (!isRecording && (e.key === 'Escape' || e.code === 'Space')) {
        e.preventDefault(); 
        e.stopImmediatePropagation();
        cleanup();
    }
}

function cleanup() {
    if (isRecording) {
        stopRecording(false);
        return;
    }

    cleanupQuoteParagraphCapture();

    feymanActive = false;
    isExiting = true;
    setTimeout(() => { isExiting = false; }, 300);

    document.body.classList.remove('feyman-active-mode');
    window.removeEventListener('keydown', onGlobalKeydown, true);
    window.removeEventListener('resize', onViewportChange);
    window.removeEventListener('scroll', onScroll, true);
    document.removeEventListener('fullscreenchange', onViewportChange);

    tryPlayVideo(true);
    setTimeout(() => {
        tryPlayVideo(false);
    }, 150);

    chrome.runtime.sendMessage({ action: "RELEASE_AWAKE" });
    if (overlay) overlay.classList.remove('feyman-has-ai-panel');
    if (overlay) overlay.remove();
    if (recordingToolbar) recordingToolbar.remove();
    if (aiSidePanel) {
        removeDraftSessions();
        aiSidePanel.remove();
    }
    if (aiPreview) aiPreview.remove();
    removeDraftSessions();
    overlay = follower = selection = toolbar = resInfo = recordingToolbar = null;
    aiSidePanel = null; aiPreview = null;
    markToolbar = null; markActive = false; markSelected = null;
    resetMarkAnnotations();
    resetMarkLayerPointers();
    isDrawing = isResizing = isMoving = false;
}

function tryPlayVideo(isFirstTry) {
    document.querySelectorAll('video').forEach(v => {
        if (v.dataset.origMuted !== undefined) {
             v.muted = v.dataset.origMuted === 'true';
             if (!isFirstTry) delete v.dataset.origMuted;
        }
        
        const r = v.getBoundingClientRect();
        const visibleHeight = Math.min(r.bottom, window.innerHeight) - Math.max(r.top, 0);
        const visibleRatio = visibleHeight / r.height;
        const shouldPlay = (r.width > 0 && r.height > 0) && (visibleRatio > 0.5 || visibleHeight > window.innerHeight * 0.5);

        if (shouldPlay) {
            if (isFirstTry || v.paused) {
                v.play().catch(e => console.log('Feyman autoplay blocked:', e));
            }
        }
    });
}

function onMouseDown(e) {
    if (e.button !== 0) return;
    const target = e.target;

    if (isRecording) return;
    if (quoteMode) return;
    // AI 模式下冻结选区交互
    if (aiSidePanel || aiPreview) return;

    if (!isConfirmed && target.id === 'feyman-selection') {
        isConfirmed = true;
        selection.classList.add('feyman-confirmed');
        createHandles();
        showToolbar();
        updateFollowerState(e.clientX, e.clientY);
        return;
    }

    if (target.classList.contains('feyman-handle')) {
        isResizing = true; activeHandle = target.dataset.handle;
        return;
    }

    if (target.id === 'feyman-selection' || (selection && target.closest('#feyman-selection'))) {
        isMoving = true;
        moveOffset = { x: e.clientX - rect.realX, y: e.clientY - rect.realY };
        if (toolbar) toolbar.style.setProperty('display', 'none', 'important'); // 覆盖 CSS 的 display:flex !important
        return;
    }

    if (target.id === 'feyman-overlay') {
        if (isConfirmed) return; // 锁死背景，必须右键取消选区才能重画
        isDrawing = true;
        startX = Math.max(0, Math.min(e.clientX, window.innerWidth));
        startY = Math.max(0, Math.min(e.clientY, window.innerHeight));
    }
}

function onMouseMove(e) {
    if (!feymanActive || !follower) return;
    
    if (isRecording) {
        if (follower) follower.style.display = 'none';
        return;
    }
    
    updateFollowerState(e.clientX, e.clientY);
    if (aiSidePanel || aiPreview) {
        // AI 模式下禁止拖拽/缩放
        isDrawing = isResizing = isMoving = false;
        return;
    }
    if (quoteMode) {
        isDrawing = isResizing = isMoving = false;
        return;
    }

    if (isDrawing && e.buttons === 0) {
        onMouseUp(e);
        return;
    }

    if (isDrawing) {
        if (Math.abs(e.clientX - startX) > 5 || Math.abs(e.clientY - startY) > 5) {
            if (!isConfirmed) clearSelection(); 
            
            if (!selection) {
                selection = document.createElement('div');
                selection.id = 'feyman-selection';
                selection.classList.add('feyman-confirmed'); 
                overlay.appendChild(selection);
                isConfirmed = true; 
            }

            rect.w = e.clientX - startX; rect.h = e.clientY - startY;
            updateSelectionDOM();
        }
    } else if (isResizing) {
        handleResize(e.clientX, e.clientY);
        updateHandles();
        showToolbar();
    } else if (isMoving) {
        rect.realX = e.clientX - moveOffset.x;
        rect.realY = e.clientY - moveOffset.y;
        clampRectToViewport();
        updateSelectionDOM(true);
        updateHandles();
        // 拖拽过程中不显示工具栏，松开后在 onMouseUp 里再 showToolbar
    }
}

function onMouseUp(e) {
    if (aiSidePanel || aiPreview) {
        // AI 模式下不处理选区操作
        isDrawing = isResizing = isMoving = false;
        return;
    }
    if (quoteMode) {
        isDrawing = isResizing = isMoving = false;
        return;
    }
    if (isDrawing || isResizing || isMoving) {
        if (isDrawing) {
            const isTooSmall = selection && (Math.abs(rect.w) < 10 || Math.abs(rect.h) < 10);
            
            if (!selection || isTooSmall) {
                clearSelection(); 
                
                selection = document.createElement('div');
                selection.id = 'feyman-selection';
                selection.classList.add('feyman-confirmed');
                overlay.appendChild(selection);
                
                rect = { realX: 0, realY: 0, realW: window.innerWidth, realH: window.innerHeight };
                updateSelectionDOM(true);
                isConfirmed = true;
            }
        }
        
        if (selection) { 
            createHandles(); 
            showToolbar(); 
            updateFollowerState(e.clientX, e.clientY);
        }
        
        isDrawing = isResizing = isMoving = false;
    }
}

function onScroll() {
    // 录屏工具栏固定定位，不需要 scroll 更新
}

function updateFollowerState(mx, my) {
    if (!follower) return;

    const fRect = follower.getBoundingClientRect();
    const offset = 20;
    let left = mx + offset;
    let top = my + offset;

    if (left + fRect.width > window.innerWidth - 10) {
        left = mx - offset - fRect.width;
    }
    if (top + fRect.height > window.innerHeight - 10) {
        top = my - offset - fRect.height;
    }

    follower.style.left = left + 'px';
    follower.style.top = top + 'px';

    let hideFollower = false;
    if (isDrawing || isResizing || isMoving) hideFollower = true;
    else if (selection && isConfirmed) { 
        const inside = mx >= rect.realX && mx <= rect.realX + rect.realW && my >= rect.realY && my <= rect.realY + rect.realH;
        if (inside) hideFollower = true;
    }
    if (toolbar) {
        const tRect = toolbar.getBoundingClientRect();
        if (mx >= tRect.left && mx <= tRect.right && my >= tRect.top && my <= tRect.bottom) hideFollower = true;
    }
    if (markToolbar && markActive) {
        const mRect = markToolbar.getBoundingClientRect();
        if (mx >= mRect.left && mx <= mRect.right && my >= mRect.top && my <= mRect.bottom) hideFollower = true;
    }
    // AI 模式下强制隐藏鼠标跟随标签
    if (aiSidePanel || aiPreview) {
        hideFollower = true;
    }
    if (quoteMode) {
        hideFollower = true;
    }
    // 长文截图模式：去掉选区外的光标跟随提示
    if (longShotMode) {
        hideFollower = true;
    }
    if (recordingToolbar) {
        const rRect = recordingToolbar.getBoundingClientRect();
        if (mx >= rRect.left && mx <= rRect.right && my >= rRect.top && my <= rRect.bottom) hideFollower = true;
    }
    if (aiSidePanel) {
        const aRect = aiSidePanel.getBoundingClientRect();
        if (mx >= aRect.left && mx <= aRect.right && my >= aRect.top && my <= aRect.bottom) hideFollower = true;
    }

    if (hideFollower) {
        follower.style.display = 'none';
        overlay.classList.remove('feyman-not-allowed');
    } else {
        follower.style.display = 'flex';
        if (!selection || !isConfirmed) {
            follower.innerHTML = `<div class="feyman-follower-main">Feyman</div><div class="feyman-follower-sub">帮你专注</div>`;
            overlay.classList.remove('feyman-not-allowed');
        } else {
            follower.innerHTML = `<div class="feyman-follower-main">单击右键重选</div><div class="feyman-follower-sub">双击退出</div>`;
            overlay.classList.add('feyman-not-allowed');
        }
    }
}

function clearSelection() {
    cleanupQuoteParagraphCapture();
    resetMarkAnnotations();
    if (selection) selection.remove();
    resetMarkLayerPointers();
    if (toolbar) toolbar.remove();
    if (markToolbar) markToolbar.remove();
    if (resInfo) resInfo.style.display = 'none';
    if (aiSidePanel) {
        removeDraftSessions();
        aiSidePanel.remove();
    }
    aiSidePanel = null;
    if (aiPreview) aiPreview.remove(); aiPreview = null;
    setToolbarCollapsed(false);
    overlay.querySelectorAll('.feyman-handle').forEach(h => h.remove());
    selection = toolbar = null;
    markToolbar = null; markActive = false; markSelected = null;
    isConfirmed = false;
    updateFollowerState(lastMouseX, lastMouseY);
}

function clampRectToViewport() {
    const W = window.innerWidth;
    const H = window.innerHeight;
    const minSide = 10;
    rect.realW = Math.max(minSide, Math.min(rect.realW, W));
    rect.realH = Math.max(minSide, Math.min(rect.realH, H));
    rect.realX = Math.max(0, Math.min(rect.realX, W - rect.realW));
    rect.realY = Math.max(0, Math.min(rect.realY, H - rect.realH));
}

function updateSelectionDOM(isDirect = false) {
    if (!selection) return;
    if (!isDirect) {
        rect.realX = rect.w < 0 ? startX + rect.w : startX;
        rect.realY = rect.h < 0 ? startY + rect.h : startY;
        rect.realW = Math.abs(rect.w);
        rect.realH = Math.abs(rect.h);
        clampRectToViewport();
    }
    Object.assign(selection.style, { left: rect.realX + 'px', top: rect.realY + 'px', width: rect.realW + 'px', height: rect.realH + 'px' });

    if (quoteSetupPhase && quoteSetupPanel) positionQuoteSetupPanel();

    if (resInfo) {
        if (quoteMode || longShotMode || quoteSetupPhase) {
            resInfo.style.display = 'none';
            return;
        }
        resInfo.innerText = `${Math.round(rect.realW)} × ${Math.round(rect.realH)}`;
        resInfo.style.display = 'block';
        let rx = rect.realX + rect.realW - resInfo.offsetWidth;
        let ry = rect.realY + rect.realH + 5;
        if (rx < 0) rx = rect.realX;
        if (ry + resInfo.offsetHeight > window.innerHeight) {
            ry = rect.realY + rect.realH - resInfo.offsetHeight - 5;
        }
        resInfo.style.left = rx + 'px';
        resInfo.style.top = ry + 'px';
    }
    if (markLayerCanvas) syncMarkLayerSize();
}

function handleResize(mx, my) {
    if (!activeHandle) return;

    let newX = rect.realX;
    let newY = rect.realY;
    let newW = rect.realW;
    let newH = rect.realH;

    // Horizontal
    if (activeHandle.includes('w')) {
        const right = newX + newW;
        newX = Math.min(mx, right - 10);
        newW = right - newX;
    } else if (activeHandle.includes('e')) {
        newW = Math.max(10, mx - newX);
    }

    // Vertical
    if (activeHandle.includes('n')) {
        const bottom = newY + newH;
        newY = Math.min(my, bottom - 10);
        newH = bottom - newY;
    } else if (activeHandle.includes('s')) {
        newH = Math.max(10, my - newY);
    }

    rect.realX = newX;
    rect.realY = newY;
    rect.realW = newW;
    rect.realH = newH;
    clampRectToViewport();

    updateSelectionDOM(true);
}

function createHandles() {
    overlay.querySelectorAll('.feyman-handle').forEach(h => h.remove());
    ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].forEach(pos => {
        const h = document.createElement('div'); h.className = 'feyman-handle'; h.dataset.handle = pos; overlay.appendChild(h);
    });
    updateHandles();
}

function updateHandles() {
    const handles = overlay.querySelectorAll('.feyman-handle');
    const { realX: x, realY: y, realW: w, realH: h } = rect;
    handles.forEach(hdl => {
        const p = hdl.dataset.handle;
        let l = p.includes('w') ? x - 4 : p.includes('e') ? x + w - 4 : x + w / 2 - 4;
        let t = p.includes('n') ? y - 4 : p.includes('s') ? y + h - 4 : y + h / 2 - 4;
        hdl.style.left = l + 'px'; hdl.style.top = t + 'px'; hdl.style.cursor = p + '-resize';
    });
}

function showToolbar() {
    if (isRecording) return; // 录屏时不显示普通工具栏
    // v33.32 长文截图模式：强制不显示主工具栏（避免 onViewportChange 把它又拉回来）
    if (longShotMode) return;
    if (quoteMode) return;
    if (quoteSetupPhase) return;

    if (!toolbar) {
        toolbar = document.createElement('div');
        toolbar.id = 'feyman-toolbar';
        const btns = [
            { id: 'ai', icon: ICONS.ai, text: 'AI解答', isHot: true },
            { id: 'translate', icon: ICONS.translate, text: '翻译' },
            { id: 'ocr', icon: ICONS.ocr, text: '提取' },
            { id: 'longShot', icon: ICONS.longShot, text: '长文截图' },
            { id: 'quote', icon: ICONS.quote, text: '金句采集', isHot: true },
            { id: 'record', icon: ICONS.record, text: '录屏' },
            { id: 'shot', icon: ICONS.shot, text: '保存截图' },
            { id: 'annotate', icon: ICONS.annotate, text: '标注' },
            { type: 'divider' },
            { id: 'done', icon: ICONS.done, class: 'feyman-btn-done feyman-btn-op', title: '复制完成' },
            { id: 'close', icon: ICONS.close, class: 'feyman-btn-close feyman-btn-op', title: '退出' }
        ];
        btns.forEach(btn => {
            if (btn.type === 'divider') {
                const d = document.createElement('div'); d.className = 'feyman-divider'; toolbar.appendChild(d); return;
            }
            const b = document.createElement('div');
            b.className = `feyman-btn ${btn.class || ''}`;
            b.innerHTML = btn.icon + (btn.text ? `<span>${btn.text}</span>` : '');
            
            if (btn.isHot) {
                const hot = document.createElement('div'); hot.className = 'feyman-hot-badge'; hot.innerText = 'HOT'; b.appendChild(hot);
            }
            if (btn.title) b.title = btn.title;

            if (btn.id === 'annotate') {
                b.classList.add('feyman-btn-annotate');
            }

            b.onclick = (e) => {
                e.stopPropagation();
                if (btn.id === 'close') cleanup();
                else if (btn.id === 'done') handleCapture('copy');
                else if (btn.id === 'shot') handleCapture('download');
                else if (btn.id === 'record') startRecording();
                else if (btn.id === 'ai') handleCapture('ai_panel'); // 打开 AI 侧边面板
                else if (btn.id === 'translate') handleCapture('translate'); // 翻译：弹窗并自动翻译选区
                else if (btn.id === 'ocr') handleCapture('extract'); // 提取：OCR 并复制到剪贴板
                else if (btn.id === 'longShot') handleLongScreenshot(); // 长文截图：整页滚动拼接
                else if (btn.id === 'quote') handleQuoteParagraphCapture(); // 金句采集：自动吸附视频并监测字幕变化
                else if (btn.id === 'annotate') toggleMarkToolbar(); // 切换标注子工具栏
            };
            toolbar.appendChild(b);
        });
        overlay.appendChild(toolbar);
    }
    
    const tbWidth = toolbar.offsetWidth || 500;
    const tbHeightExpanded = 64;
    const gap = 10;
    const gapEdge = 12;
    const collapsedH = (overlay && overlay.classList.contains('feyman-has-ai-panel')) ? 20 : 32;
    // 定位高度：未折叠时用 64 避免压入选区；折叠时用 20/32 贴近选区
    const currentTbH = toolbar.classList.contains('feyman-toolbar-collapsed') ? collapsedH : tbHeightExpanded;

    let tx = rect.realX;
    let toolbarScale = 1;
    if (tx < gap) tx = gap;
    if (tx + tbWidth + gap > window.innerWidth) tx = window.innerWidth - tbWidth - gap;

    const vh = window.innerHeight;
    const spaceAbove = rect.realY - gapEdge;
    const spaceBelow = vh - (rect.realY + rect.realH) - gapEdge;
    const tyAbove = rect.realY - gapEdge - currentTbH;
    const tyBelow = rect.realY + rect.realH + gapEdge;
    const minTy = gap;
    const maxTy = vh - gap - currentTbH;

    const canAbove = spaceAbove >= currentTbH && tyAbove >= minTy;
    const canBelow = spaceBelow >= currentTbH && tyBelow + currentTbH <= vh - gap;

    let ty;
    if (canAbove && canBelow) {
        ty = tyAbove;
        toolbar.dataset.aboveMode = '1';
    } else if (canAbove) {
        ty = Math.max(minTy, tyAbove);
        toolbar.dataset.aboveMode = '1';
    } else if (canBelow) {
        ty = Math.min(tyBelow, maxTy);
        toolbar.dataset.aboveMode = '0';
    } else {
        // 上下都放不下时：把原有工具栏完整放进选区内部底部。
        // 同时按选区可用宽度缩放，保证上下左右都不压住选框边框。
        const innerPadding = 10;
        const innerW = Math.max(80, rect.realW - innerPadding * 2);
        toolbarScale = Math.min(1, innerW / Math.max(1, tbWidth));
        const visualW = tbWidth * toolbarScale;
        const visualH = currentTbH * toolbarScale;

        tx = rect.realX + Math.max(innerPadding, (rect.realW - visualW) / 2);
        ty = rect.realY + rect.realH - visualH - innerPadding;

        tx = clampLongShot(tx, rect.realX + innerPadding, rect.realX + rect.realW - visualW - innerPadding);
        ty = clampLongShot(ty, rect.realY + innerPadding, rect.realY + rect.realH - visualH - innerPadding);
        toolbar.dataset.aboveMode = '0';
    }
    ty = Math.max(minTy, Math.min(ty, maxTy));

    toolbar.style.left = tx + 'px';
    toolbar.style.top = ty + 'px';
    toolbar.style.transformOrigin = 'left top';
    toolbar.style.transform = toolbarScale < 1 ? `scale(${toolbarScale})` : 'none';
    toolbar.style.removeProperty('display'); // 恢复显示，让 CSS 的 display:flex 生效

    if (!toolbar._aboveExpandBound) {
        toolbar._aboveExpandBound = true;
        toolbar.addEventListener('mouseenter', function onEnter() {
            if (toolbar.dataset.aboveMode !== '1') return;
            const expandedTy = rect.realY - gapEdge - tbHeightExpanded;
            const maxTyExp = window.innerHeight - gap - tbHeightExpanded;
            toolbar.style.top = (Math.max(gap, Math.min(expandedTy, maxTyExp))) + 'px';
        });
        toolbar.addEventListener('mouseleave', function onLeave() {
            if (toolbar.dataset.aboveMode !== '1') return;
            // 未折叠时工具栏实际高度为 64px，只能用 64 算 top，否则会压入选区
            const ch = (overlay && overlay.classList.contains('feyman-has-ai-panel')) ? 20 : 32;
            const leaveH = toolbar.classList.contains('feyman-toolbar-collapsed') ? ch : tbHeightExpanded;
            const collapsedTy = rect.realY - gapEdge - leaveH;
            const maxTyCol = window.innerHeight - gap - leaveH;
            toolbar.style.top = (Math.max(gap, Math.min(collapsedTy, maxTyCol))) + 'px';
        });
    }

    // 标注子工具栏定位（跟随主工具栏）
    if (markActive) positionMarkToolbar();
    if (aiSidePanel) positionAiSidePanel();
}

function createMarkToolbar() {
    if (markToolbar) return;

    markToolbar = document.createElement('div');
    markToolbar.id = 'feyman-mark-toolbar';
    const tools = [
        { id: 'rect', icon: ICONS.markRect, title: '方框' },
        { id: 'oval', icon: ICONS.markOval, title: '椭圆' },
        { id: 'arrow', icon: ICONS.markArrow, title: '箭头' },
        { id: 'brush', icon: ICONS.markBrush, title: '画笔' },
        { id: 'mosaic', icon: ICONS.markMosaic, title: '马赛克' },
        { id: 'text', icon: ICONS.markText, title: '文字' },
        { id: 'emoji', icon: ICONS.markEmoji, title: 'Emoji' },
        { id: 'undo', icon: ICONS.markUndo, title: '撤销一步' },
        { id: 'clear', icon: ICONS.markClear, title: '清除全部标注' }
    ];
    tools.forEach(t => {
        const btn = document.createElement('div');
        btn.className = 'feyman-mark-btn';
        btn.dataset.tool = t.id;
        btn.title = t.title;
        btn.innerHTML = t.icon;
        btn.onclick = (e) => {
            e.stopPropagation();
            if (t.id === 'undo') {
                undoLastMarkStroke();
                return;
            }
            if (t.id === 'clear') {
                resetMarkAnnotations();
                redrawMarkLayer();
                positionMarkToolbar();
                return;
            }
            if (t.id !== 'emoji') markPendingEmoji = null;
            if (t.id !== 'text') {
                clearMarkTextSelection();
                removeFloatingMarkTextEditor();
            }
            markSelected = t.id;
            ensureMarkLayer();
            updateMarkToolbarState();
            updateMarkInteractionClass();
        };
        markToolbar.appendChild(btn);
    });
    markEmojiStrip = document.createElement('div');
    markEmojiStrip.id = 'feyman-mark-emoji-strip';
    markEmojiStrip.className = 'feyman-mark-emoji-strip';
    markEmojiStrip.setAttribute('aria-label', '常用表情');
    MARK_COMMON_EMOJIS.forEach((ch) => {
        const eb = document.createElement('button');
        eb.type = 'button';
        eb.className = 'feyman-mark-emoji-pick';
        eb.textContent = ch;
        eb.title = '点击后在选择区域内点击放置';
        eb.addEventListener('click', (ev) => {
            ev.stopPropagation();
            markPendingEmoji = ch;
            markSelected = 'emoji';
            ensureMarkLayer();
            updateMarkToolbarState();
            updateMarkInteractionClass();
        });
        markEmojiStrip.appendChild(eb);
    });
    markToolbar.appendChild(markEmojiStrip);
    overlay.appendChild(markToolbar);
    updateMarkEmojiStripVisibility();
    updateMarkToolbarState();
}

function updateMarkEmojiStripVisibility() {
    if (!markEmojiStrip) return;
    markEmojiStrip.style.display = markSelected === 'emoji' ? 'flex' : 'none';
}

function updateMarkToolbarState() {
    if (!markToolbar) return;
    markToolbar.querySelectorAll('.feyman-mark-btn').forEach(btn => {
        const id = btn.dataset.tool;
        const isDrawTool = id && !['undo', 'clear'].includes(id);
        const isActive = isDrawTool && id === markSelected;
        btn.classList.toggle('feyman-mark-active', isActive);
    });
    updateMarkEmojiStripVisibility();
    if (markActive) positionMarkToolbar();
}

function toggleMarkToolbar() {
    createMarkToolbar();
    markActive = !markActive;
    markToolbar.style.display = markActive ? 'flex' : 'none';
    const annotateBtn = toolbar ? toolbar.querySelector('.feyman-btn-annotate') : null;
    if (annotateBtn) annotateBtn.classList.toggle('feyman-annotate-active', markActive);
    if (markActive) {
        if (!markSelected || markSelected === 'undo' || markSelected === 'clear') markSelected = 'rect';
        ensureMarkLayer();
        updateMarkToolbarState();
    } else {
        removeFloatingMarkTextEditor();
        clearMarkTextSelection();
        updateMarkInteractionClass();
    }
}

/** 两矩形是否相交（视口 CSS 像素） */
function feymanRectsIntersect(a, b) {
    return !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom);
}

/** 标注条放在选框外，避免遮挡选区内容 */
function positionMarkToolbar() {
    if (!markToolbar || !markActive) return;

    const margin = 10;
    const gap = 8;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    markToolbar.style.display = 'flex';
    const barW = Math.min(markToolbar.offsetWidth || 400, vw - margin * 2);
    const barH = markToolbar.offsetHeight || 48;

    const sel = {
        left: rect.realX,
        top: rect.realY,
        right: rect.realX + rect.realW,
        bottom: rect.realY + rect.realH
    };

    const clampBar = (left, top) => {
        let l = Math.max(margin, Math.min(left, vw - barW - margin));
        let t = Math.max(margin, Math.min(top, vh - barH - margin));
        return { left: l, top: t, right: l + barW, bottom: t + barH };
    };

    const clearOfSel = (box) => !feymanRectsIntersect(box, sel);

    const candidates = [];
    // 优先：选区上沿外侧
    candidates.push(clampBar(sel.left + (sel.right - sel.left) / 2 - barW / 2, sel.top - gap - barH));
    // 选区下沿外侧
    candidates.push(clampBar(sel.left + (sel.right - sel.left) / 2 - barW / 2, sel.bottom + gap));
    // 选区左侧
    candidates.push(clampBar(sel.left - gap - barW, sel.top + (sel.bottom - sel.top) / 2 - barH / 2));
    // 选区右侧
    candidates.push(clampBar(sel.right + gap, sel.top + (sel.bottom - sel.top) / 2 - barH / 2));
    // 若有主工具栏：贴主工具栏外侧（仍检测是否与选区相交）
    if (toolbar) {
        const tr = toolbar.getBoundingClientRect();
        candidates.push(clampBar(tr.left + (tr.width - barW) / 2, tr.top - gap - barH));
        candidates.push(clampBar(tr.left + (tr.width - barW) / 2, tr.bottom + gap));
    }
    // 视口角落兜底
    candidates.push(clampBar(margin, margin));
    candidates.push(clampBar(vw - barW - margin, margin));

    let picked = candidates[0];
    for (const c of candidates) {
        if (clearOfSel(c)) {
            picked = c;
            break;
        }
    }
    // 若仍压在选区上（极大选区），尽量放到选区下方或上方离选区最远的一侧
    if (!clearOfSel(picked)) {
        const below = clampBar(sel.left + (sel.right - sel.left) / 2 - barW / 2, sel.bottom + gap);
        const above = clampBar(sel.left + (sel.right - sel.left) / 2 - barW / 2, sel.top - gap - barH);
        picked = clearOfSel(below) ? below : clearOfSel(above) ? above : clampBar(margin, margin);
    }

    markToolbar.style.left = picked.left + 'px';
    markToolbar.style.top = picked.top + 'px';
}

// --- 标注工具：选区内 canvas 绘制，笔画归一化存储，导出时与截图合成 ---
const MARK_STROKE_COLOR = '#FF3B30';
const MARK_STROKE_WIDTH_CSS = 3;
const MARK_MOSAIC_BLOCK_PX = 10;
const MARK_TEXT_FONT_PX = 18;
const MARK_EMOJI_FONT_PX = 28;

function resetMarkLayerPointers() {
    markLayerCanvas = null;
    markLayerCtx = null;
}

/** 录屏/长文/金句等模式切换时拆掉标注 canvas，避免挡交互 */
function removeMarkLayerFromDom() {
    resetMarkAnnotations();
    if (markLayerCanvas && markLayerCanvas.parentNode) {
        markLayerCanvas.parentNode.removeChild(markLayerCanvas);
    }
    resetMarkLayerPointers();
}

function removeFloatingMarkTextEditor() {
    if (markFloatingTextEditor) {
        markFloatingTextEditor.remove();
        markFloatingTextEditor = null;
    }
    markNewTextAnchorNorm = null;
}

function clearMarkTextSelection() {
    markTextSelectedIndex = -1;
    markTextGesture = null;
}

function resetMarkAnnotations() {
    markStrokes = [];
    markTempStroke = null;
    markBrushSession = null;
    markPendingEmoji = null;
    clearMarkTextSelection();
    removeFloatingMarkTextEditor();
    if (markLayerCanvas && markLayerCtx) {
        markLayerCtx.clearRect(0, 0, markLayerCanvas.width, markLayerCanvas.height);
    }
}

function updateMarkInteractionClass() {
    if (!selection) return;
    const on = markActive && markSelected && !quoteMode && !longShotMode && !isRecording;
    selection.classList.toggle('feyman-mark-interactive', !!on);
}

function ensureMarkLayer() {
    if (!selection || quoteMode || longShotMode) return;
    if (!markLayerCanvas) {
        markLayerCanvas = document.createElement('canvas');
        markLayerCanvas.id = 'feyman-mark-layer';
        markLayerCanvas.className = 'feyman-mark-layer';
        markLayerCtx = markLayerCanvas.getContext('2d');
        selection.appendChild(markLayerCanvas);
        bindMarkLayerPointerEvents();
    }
    syncMarkLayerSize();
    updateMarkInteractionClass();
}

function syncMarkLayerSize() {
    if (!markLayerCanvas || !selection) return;
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(1, Math.round(rect.realW * dpr));
    const h = Math.max(1, Math.round(rect.realH * dpr));
    if (markLayerCanvas.width !== w || markLayerCanvas.height !== h) {
        markLayerCanvas.width = w;
        markLayerCanvas.height = h;
        redrawMarkLayer();
    }
}

function clientToNormOnMarkLayer(clientX, clientY) {
    const r = markLayerCanvas.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return { nx: 0, ny: 0 };
    const nx = (clientX - r.left) / r.width;
    const ny = (clientY - r.top) / r.height;
    return {
        nx: Math.max(0, Math.min(1, nx)),
        ny: Math.max(0, Math.min(1, ny))
    };
}

function drawMosaicPreviewOnCanvas(ctx, nx0, ny0, nx1, ny1, cw, ch) {
    const x0 = Math.min(nx0, nx1) * cw;
    const y0 = Math.min(ny0, ny1) * ch;
    const x1 = Math.max(nx0, nx1) * cw;
    const y1 = Math.max(ny0, ny1) * ch;
    const bw = Math.max(1, x1 - x0);
    const bh = Math.max(1, y1 - y0);
    ctx.save();
    ctx.fillStyle = 'rgba(100, 100, 110, 0.4)';
    ctx.fillRect(x0, y0, bw, bh);
    const block = 14;
    for (let y = y0; y < y1; y += block) {
        for (let x = x0; x < x1; x += block) {
            if ((Math.floor(x / block) + Math.floor(y / block)) % 2 === 0) {
                ctx.fillStyle = 'rgba(70, 70, 78, 0.55)';
                ctx.fillRect(x, y, Math.min(block, x1 - x), Math.min(block, y1 - y));
            }
        }
    }
    ctx.strokeStyle = 'rgba(255, 119, 0, 0.6)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x0 + 0.5, y0 + 0.5, bw - 1, bh - 1);
    ctx.restore();
}

/** 沿折线按步长采样画布像素坐标（用于马赛克笔刷） */
function interpolateAlongPolyline(points, cw, ch, stepPx) {
    const out = [];
    if (!points || points.length < 2 || stepPx < 1) return out;
    const toP = ([nx, ny]) => [nx * cw, ny * ch];
    for (let i = 0; i < points.length - 1; i++) {
        const [x0, y0] = toP(points[i]);
        const [x1, y1] = toP(points[i + 1]);
        const dx = x1 - x0;
        const dy = y1 - y0;
        const len = Math.sqrt(dx * dx + dy * dy) || 1;
        const n = Math.max(1, Math.ceil(len / stepPx));
        for (let k = 0; k <= n; k++) {
            const t = k / n;
            out.push([x0 + dx * t, y0 + dy * t]);
        }
    }
    return out;
}

function drawMosaicStampPreview(ctx, cx, cy, rad, cw, ch) {
    const nx0 = (cx - rad) / cw;
    const ny0 = (cy - rad) / ch;
    const nx1 = (cx + rad) / cw;
    const ny1 = (cy + rad) / ch;
    drawMosaicPreviewOnCanvas(ctx, nx0, ny0, nx1, ny1, cw, ch);
}

function drawMosaicBrushPreview(ctx, s, cw, ch) {
    if (!s.points || s.points.length < 2) return;
    const rad = Math.max(4, (s.widthPx || 16) / 2);
    const step = Math.max(3, rad * 0.45);
    interpolateAlongPolyline(s.points, cw, ch, step).forEach(([px, py]) => {
        drawMosaicStampPreview(ctx, px, py, rad, cw, ch);
    });
}

function applyMosaicBrushExport(ctx, s, cw, ch) {
    if (!s.points || s.points.length < 2) return;
    const rad = Math.max(4, (s.widthPx || 16) / 2);
    const step = Math.max(3, rad * 0.55);
    const side = rad * 2;
    interpolateAlongPolyline(s.points, cw, ch, step).forEach(([px, py]) => {
        applyMosaicToRegion(ctx, px - rad, py - rad, side, side, s.blockPx || MARK_MOSAIC_BLOCK_PX);
    });
}

function applyMosaicToRegion(ctx, x, y, w, h, block) {
    block = Math.max(4, block || MARK_MOSAIC_BLOCK_PX);
    x = Math.max(0, Math.floor(x));
    y = Math.max(0, Math.floor(y));
    w = Math.min(ctx.canvas.width - x, Math.ceil(w));
    h = Math.min(ctx.canvas.height - y, Math.ceil(h));
    if (w <= 0 || h <= 0) return;
    const img = ctx.getImageData(x, y, w, h);
    const d = img.data;
    for (let by = 0; by < h; by += block) {
        for (let bx = 0; bx < w; bx += block) {
            const bw = Math.min(block, w - bx);
            const bh = Math.min(block, h - by);
            let r = 0, g = 0, b = 0, c = 0;
            for (let py = 0; py < bh; py++) {
                for (let px = 0; px < bw; px++) {
                    const i = 4 * ((by + py) * w + (bx + px));
                    r += d[i];
                    g += d[i + 1];
                    b += d[i + 2];
                    c++;
                }
            }
            r = (r / c) | 0;
            g = (g / c) | 0;
            b = (b / c) | 0;
            for (let py = 0; py < bh; py++) {
                for (let px = 0; px < bw; px++) {
                    const i = 4 * ((by + py) * w + (bx + px));
                    d[i] = r;
                    d[i + 1] = g;
                    d[i + 2] = b;
                }
            }
        }
    }
    ctx.putImageData(img, x, y);
}

function applyMosaicStrokeExport(ctx, s, cw, ch) {
    const x0 = Math.min(s.nx0, s.nx1) * cw;
    const y0 = Math.min(s.ny0, s.ny1) * ch;
    const x1 = Math.max(s.nx0, s.nx1) * cw;
    const y1 = Math.max(s.ny0, s.ny1) * ch;
    applyMosaicToRegion(ctx, x0, y0, x1 - x0, y1 - y0, s.blockPx || MARK_MOSAIC_BLOCK_PX);
}

function drawArrowOnCtx(ctx, x0, y0, x1, y1, color, lineW) {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.sqrt(dx * dx + dy * dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const head = Math.min(18, len * 0.35);
    const baseX = x1 - ux * head;
    const baseY = y1 - uy * head;
    const perpX = -uy * (head * 0.45);
    const perpY = ux * (head * 0.45);
    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = lineW;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(baseX, baseY);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(baseX + perpX, baseY + perpY);
    ctx.lineTo(baseX - perpX, baseY - perpY);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
}

/** forExport：马赛克打像素；否则在标注层画预览块 */
function renderStrokeToCtx(ctx, s, cw, ch, forExport) {
    if (!s || !s.type) return;
    const color = s.color || MARK_STROKE_COLOR;
    const dpr = window.devicePixelRatio || 1;
    const lineW = Math.max(1, (s.lineWidthPx != null ? s.lineWidthPx : MARK_STROKE_WIDTH_CSS * dpr));

    if (s.type === 'mosaic') {
        if (forExport) applyMosaicStrokeExport(ctx, s, cw, ch);
        else drawMosaicPreviewOnCanvas(ctx, s.nx0, s.ny0, s.nx1, s.ny1, cw, ch);
        return;
    }
    if (s.type === 'mosaicBrush') {
        if (forExport) applyMosaicBrushExport(ctx, s, cw, ch);
        else drawMosaicBrushPreview(ctx, s, cw, ch);
        return;
    }
    if (s.type === 'brush' && s.points && s.points.length > 1) {
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = s.widthPx != null ? s.widthPx : lineW;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        s.points.forEach(([nx, ny], i) => {
            const px = nx * cw;
            const py = ny * ch;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
        });
        ctx.stroke();
        ctx.restore();
        return;
    }
    if (s.type === 'rect') {
        const x0 = Math.min(s.nx0, s.nx1) * cw;
        const y0 = Math.min(s.ny0, s.ny1) * ch;
        const rw = Math.abs(s.nx1 - s.nx0) * cw;
        const rh = Math.abs(s.ny1 - s.ny0) * ch;
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = lineW;
        ctx.strokeRect(x0, y0, rw, rh);
        ctx.restore();
        return;
    }
    if (s.type === 'ellipse') {
        const x0 = Math.min(s.nx0, s.nx1) * cw;
        const y0 = Math.min(s.ny0, s.ny1) * ch;
        const x1 = Math.max(s.nx0, s.nx1) * cw;
        const y1 = Math.max(s.ny0, s.ny1) * ch;
        const rx = (x1 - x0) / 2;
        const ry = (y1 - y0) / 2;
        const cx = x0 + rx;
        const cy = y0 + ry;
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = lineW;
        ctx.beginPath();
        ctx.ellipse(cx, cy, Math.max(1, rx), Math.max(1, ry), 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
        return;
    }
    if (s.type === 'arrow') {
        const x0 = s.nx0 * cw;
        const y0 = s.ny0 * ch;
        const x1 = s.nx1 * cw;
        const y1 = s.ny1 * ch;
        drawArrowOnCtx(ctx, x0, y0, x1, y1, color, lineW);
        return;
    }
    if (s.type === 'text' && s.text) {
        const fs = s.fontSizePx || MARK_TEXT_FONT_PX * dpr;
        ctx.save();
        ctx.font = `600 ${fs}px system-ui, -apple-system, "Segoe UI", sans-serif`;
        ctx.fillStyle = color;
        ctx.textBaseline = 'top';
        ctx.fillText(s.text, s.nx * cw, s.ny * ch);
        ctx.restore();
        return;
    }
    if (s.type === 'emoji' && s.char) {
        const fs = s.fontSizePx || MARK_EMOJI_FONT_PX * dpr;
        ctx.save();
        ctx.font = `${fs}px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif`;
        ctx.textBaseline = 'middle';
        ctx.textAlign = 'center';
        ctx.fillText(s.char, s.nx * cw, s.ny * ch);
        ctx.restore();
    }
}

function getMarkTextLayout(s, cw, ch) {
    const dpr = window.devicePixelRatio || 1;
    const fs = s.fontSizePx != null ? s.fontSizePx : MARK_TEXT_FONT_PX * dpr;
    if (!markLayerCtx) return { x: 0, y: 0, tw: 0, th: fs * 1.25, fs };
    markLayerCtx.save();
    markLayerCtx.font = `600 ${fs}px system-ui, -apple-system, "Segoe UI", sans-serif`;
    const tw = markLayerCtx.measureText(s.text || '').width;
    markLayerCtx.restore();
    const th = fs * 1.25;
    return { x: s.nx * cw, y: s.ny * ch, tw, th, fs };
}

function drawMarkTextSelectionBox(ctx, s, cw, ch) {
    const { x, y, tw, th } = getMarkTextLayout(s, cw, ch);
    ctx.save();
    ctx.setLineDash([6, 4]);
    ctx.strokeStyle = 'rgba(255,119,0,0.95)';
    ctx.lineWidth = 2;
    ctx.strokeRect(x - 2, y - 2, tw + 4, th + 4);
    ctx.setLineDash([]);
    const hs = Math.max(8, Math.min(14, th * 0.35));
    ctx.fillStyle = '#FF7700';
    ctx.fillRect(x + tw + 4 - hs, y + th + 4 - hs, hs, hs);
    ctx.restore();
}

/** 命中文字笔画：返回 { index, mode:'move'|'resize' } 或 null */
function hitTestMarkTextAt(clientX, clientY) {
    if (!markLayerCanvas || !markLayerCtx) return null;
    const r = markLayerCanvas.getBoundingClientRect();
    const cw = markLayerCanvas.width;
    const ch = markLayerCanvas.height;
    const scaleX = r.width / cw;
    const scaleY = r.height / ch;
    const pad = 6;
    const handlePx = 14;
    for (let i = markStrokes.length - 1; i >= 0; i--) {
        const s = markStrokes[i];
        if (s.type !== 'text' || !s.text) continue;
        const { x, y, tw, th } = getMarkTextLayout(s, cw, ch);
        const x0 = r.left + x * scaleX;
        const y0 = r.top + y * scaleY;
        // 与画布上虚线框（tw/th 外扩 4px）一致，便于点选拖动与缩放点
        const x1 = x0 + (tw + 4) * scaleX;
        const y1 = y0 + (th + 4) * scaleY;
        if (clientX < x0 - pad || clientX > x1 + pad || clientY < y0 - pad || clientY > y1 + pad) continue;
        const hx0 = x1 - handlePx;
        const hy0 = y1 - handlePx;
        if (clientX >= hx0 && clientY >= hy0) return { index: i, mode: 'resize' };
        return { index: i, mode: 'move' };
    }
    return null;
}

function openFloatingMarkTextEditor(clientX, clientY) {
    removeFloatingMarkTextEditor();
    clearMarkTextSelection();
    const anchor = clientToNormOnMarkLayer(clientX, clientY);
    markNewTextAnchorNorm = anchor;

    const wrap = document.createElement('div');
    wrap.className = 'feyman-mark-text-floating';
    wrap.innerHTML =
        '<textarea class="feyman-mark-text-floating-input" rows="2" placeholder="输入文字…"></textarea>' +
        '<div class="feyman-mark-text-floating-actions">' +
        '<button type="button" class="feyman-mark-text-floating-ok">确定</button>' +
        '<button type="button" class="feyman-mark-text-floating-cancel">取消</button></div>';
    const ta = wrap.querySelector('.feyman-mark-text-floating-input');
    const ok = wrap.querySelector('.feyman-mark-text-floating-ok');
    const cancel = wrap.querySelector('.feyman-mark-text-floating-cancel');

    const placeNear = () => {
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        let left = clientX + 8;
        let top = clientY + 8;
        const w = Math.min(280, vw - 24);
        if (left + w > vw - 12) left = Math.max(12, clientX - w - 8);
        if (top + 120 > vh - 12) top = Math.max(12, clientY - 120);
        wrap.style.left = left + 'px';
        wrap.style.top = top + 'px';
        wrap.style.width = w + 'px';
    };
    placeNear();

    const commit = () => {
        const v = (ta.value || '').trim();
        if (v && markNewTextAnchorNorm) {
            const dpr = window.devicePixelRatio || 1;
            markStrokes.push({
                type: 'text',
                nx: markNewTextAnchorNorm.nx,
                ny: markNewTextAnchorNorm.ny,
                text: v,
                fontSizePx: MARK_TEXT_FONT_PX * dpr,
                color: MARK_STROKE_COLOR
            });
            markTextSelectedIndex = markStrokes.length - 1;
            redrawMarkLayer();
        }
        removeFloatingMarkTextEditor();
    };

    ok.addEventListener('click', (ev) => {
        ev.stopPropagation();
        commit();
    });
    cancel.addEventListener('click', (ev) => {
        ev.stopPropagation();
        removeFloatingMarkTextEditor();
    });
    ta.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) {
            ev.preventDefault();
            commit();
        }
        if (ev.key === 'Escape') {
            ev.preventDefault();
            removeFloatingMarkTextEditor();
        }
    });

    (document.fullscreenElement || document.body).appendChild(wrap);
    markFloatingTextEditor = wrap;
    setTimeout(() => ta.focus(), 0);
}

function redrawMarkLayer() {
    if (!markLayerCanvas || !markLayerCtx) return;
    const cw = markLayerCanvas.width;
    const ch = markLayerCanvas.height;
    markLayerCtx.clearRect(0, 0, cw, ch);
    markStrokes.forEach((s) => renderStrokeToCtx(markLayerCtx, s, cw, ch, false));
    if (markTempStroke) renderStrokeToCtx(markLayerCtx, markTempStroke, cw, ch, false);
    if (markTextSelectedIndex >= 0 && markTextSelectedIndex < markStrokes.length) {
        const ts = markStrokes[markTextSelectedIndex];
        if (ts && ts.type === 'text') drawMarkTextSelectionBox(markLayerCtx, ts, cw, ch);
    }
}

/** 导出到与选区同尺寸的截图 canvas（已是 device pixel 尺寸） */
function drawMarkAnnotationsOnExport(ctx, cw, ch) {
    if (!markStrokes.length) return;
    markStrokes.forEach((s) => renderStrokeToCtx(ctx, s, cw, ch, true));
}

function bindMarkLayerPointerEvents() {
    if (!markLayerCanvas || markLayerCanvas._feymanMarkBound) return;
    markLayerCanvas._feymanMarkBound = true;

    const onDocMove = (e) => {
        if (markDragActive) onMarkPointerMove(e);
    };
    const onDocUp = (e) => {
        if (!markDragActive) return;
        markDragActive = false;
        document.removeEventListener('mousemove', onDocMove, true);
        document.removeEventListener('mouseup', onDocUp, true);
        onMarkPointerUp(e);
    };

    markLayerCanvas.addEventListener(
        'mousedown',
        (e) => {
            if (!markActive || !markSelected || e.button !== 0) return;
            if (quoteMode || longShotMode || isRecording || aiSidePanel || aiPreview) return;
            e.stopPropagation();
            e.preventDefault();
            // 文字点空白出输入框时不需要 document 级拖拽
            const needCapture = onMarkPointerDown(e);
            if (!needCapture) return;
            markDragActive = true;
            document.addEventListener('mousemove', onDocMove, true);
            document.addEventListener('mouseup', onDocUp, true);
        },
        true
    );
}

function onMarkTextGestureMove(e) {
    if (!markTextGesture || !selection) return;
    const s = markStrokes[markTextGesture.index];
    if (!s || s.type !== 'text') return;
    const sr = selection.getBoundingClientRect();
    const dnx = (e.clientX - markTextGesture.startCX) / Math.max(1, sr.width);
    const dny = (e.clientY - markTextGesture.startCY) / Math.max(1, sr.height);
    if (markTextGesture.kind === 'move') {
        s.nx = Math.max(0, Math.min(1, markTextGesture.origNx + dnx));
        s.ny = Math.max(0, Math.min(1, markTextGesture.origNy + dny));
    } else if (markTextGesture.kind === 'resize') {
        const diag = (e.clientX - markTextGesture.startCX) + (e.clientY - markTextGesture.startCY);
        const next = Math.max(10, Math.min(120, markTextGesture.origFont + diag * 0.55));
        s.fontSizePx = next;
    }
    redrawMarkLayer();
}

/** @returns {boolean} 是否需要 document 级 move/up（画笔/形状/文字拖动） */
function onMarkPointerDown(e) {
    const { nx, ny } = clientToNormOnMarkLayer(e.clientX, e.clientY);
    const dpr = window.devicePixelRatio || 1;
    const brushW = Math.max(2, MARK_STROKE_WIDTH_CSS * dpr);
    const mosaicBrushW = Math.max(12, brushW * 2.8);

    if (markSelected === 'text') {
        const hit = hitTestMarkTextAt(e.clientX, e.clientY);
        if (hit) {
            const s = markStrokes[hit.index];
            markTextSelectedIndex = hit.index;
            markTextGesture = {
                kind: hit.mode,
                index: hit.index,
                startCX: e.clientX,
                startCY: e.clientY,
                origNx: s.nx,
                origNy: s.ny,
                origFont: s.fontSizePx != null ? s.fontSizePx : MARK_TEXT_FONT_PX * dpr
            };
            redrawMarkLayer();
            return true;
        }
        openFloatingMarkTextEditor(e.clientX, e.clientY);
        return false;
    }

    if (markSelected === 'emoji') {
        if (markPendingEmoji) {
            markStrokes.push({
                type: 'emoji',
                nx,
                ny,
                char: markPendingEmoji,
                fontSizePx: MARK_EMOJI_FONT_PX * dpr
            });
            redrawMarkLayer();
        } else {
            showToast('请先在工具栏选择表情');
        }
        return false;
    }

    if (markSelected === 'brush') {
        markBrushSession = { type: 'brush', color: MARK_STROKE_COLOR, widthPx: brushW, points: [[nx, ny]] };
        markTempStroke = markBrushSession;
        redrawMarkLayer();
        return true;
    }

    // 马赛克：与画笔相同拖拽，笔迹宽度较大，导出时对路径上采样打码
    if (markSelected === 'mosaic') {
        markBrushSession = {
            type: 'mosaicBrush',
            widthPx: mosaicBrushW,
            blockPx: MARK_MOSAIC_BLOCK_PX,
            points: [[nx, ny]]
        };
        markTempStroke = markBrushSession;
        redrawMarkLayer();
        return true;
    }

    if (markSelected === 'rect' || markSelected === 'oval' || markSelected === 'arrow') {
        markBrushSession = { kind: markSelected, nx0: nx, ny0: ny, nx1: nx, ny1: ny };
        markTempStroke = {
            type: markSelected === 'oval' ? 'ellipse' : markSelected === 'arrow' ? 'arrow' : 'rect',
            nx0: nx,
            ny0: ny,
            nx1: nx,
            ny1: ny,
            color: MARK_STROKE_COLOR,
            lineWidthPx: brushW
        };
        redrawMarkLayer();
        return true;
    }

    return false;
}

function onMarkPointerMove(e) {
    if (markTextGesture) {
        onMarkTextGestureMove(e);
        return;
    }
    if (!markLayerCanvas || !markTempStroke) return;
    const { nx, ny } = clientToNormOnMarkLayer(e.clientX, e.clientY);

    if (
        (markTempStroke.type === 'brush' || markTempStroke.type === 'mosaicBrush') &&
        markBrushSession &&
        markBrushSession.points
    ) {
        const last = markBrushSession.points[markBrushSession.points.length - 1];
        const dx = nx - last[0];
        const dy = ny - last[1];
        if (dx * dx + dy * dy > 0.00002) {
            markBrushSession.points.push([nx, ny]);
            redrawMarkLayer();
        }
        return;
    }
    if (markBrushSession && markBrushSession.kind) {
        markTempStroke.nx1 = nx;
        markTempStroke.ny1 = ny;
        redrawMarkLayer();
    }
}

function onMarkPointerUp() {
    if (markTextGesture) {
        markTextGesture = null;
        redrawMarkLayer();
    }

    if (markTempStroke) {
        if (markTempStroke.type === 'brush') {
            if (markBrushSession && markBrushSession.points && markBrushSession.points.length > 1) {
                markStrokes.push({
                    type: 'brush',
                    color: MARK_STROKE_COLOR,
                    widthPx: markBrushSession.widthPx,
                    points: markBrushSession.points.slice()
                });
            }
        } else if (markTempStroke.type === 'mosaicBrush') {
            if (markBrushSession && markBrushSession.points && markBrushSession.points.length > 1) {
                markStrokes.push({
                    type: 'mosaicBrush',
                    widthPx: markBrushSession.widthPx,
                    blockPx: markBrushSession.blockPx || MARK_MOSAIC_BLOCK_PX,
                    points: markBrushSession.points.slice()
                });
            }
        } else if (['rect', 'ellipse', 'arrow', 'mosaic'].includes(markTempStroke.type)) {
            const w = Math.abs(markTempStroke.nx1 - markTempStroke.nx0);
            const h = Math.abs(markTempStroke.ny1 - markTempStroke.ny0);
            if (w > 0.004 || h > 0.004) {
                markStrokes.push({
                    type: markTempStroke.type,
                    nx0: markTempStroke.nx0,
                    ny0: markTempStroke.ny0,
                    nx1: markTempStroke.nx1,
                    ny1: markTempStroke.ny1,
                    color: MARK_STROKE_COLOR,
                    lineWidthPx: markTempStroke.lineWidthPx,
                    blockPx: markTempStroke.blockPx || MARK_MOSAIC_BLOCK_PX
                });
            }
        }
    }
    markTempStroke = null;
    markBrushSession = null;
    redrawMarkLayer();
}

function undoLastMarkStroke() {
    if (!markStrokes.length) return;
    markStrokes.pop();
    if (markTextSelectedIndex >= markStrokes.length) {
        markTextSelectedIndex = -1;
    }
    redrawMarkLayer();
}

function setToolbarCollapsed(isCollapsed) {
    if (!toolbar) return;
    toolbar.classList.toggle('feyman-toolbar-collapsed', isCollapsed);
}

function loadAiSessions(callback) {
    chrome.storage.local.get({ feyman_ai_sessions: [], feyman_ai_history: [] }, (data) => {
        let sessions = data.feyman_ai_sessions || [];
        const legacyHistory = data.feyman_ai_history || [];
        // 兼容迁移：仅在新结构为空时，把旧记录映射成会话
        if (!sessions.length && legacyHistory.length) {
            sessions = legacyHistory.map(item => ({
                id: item.id || Date.now() + Math.random(),
                image: item.image || '',
                ratio: item.ratio || 1,
                messages: [
                    item.prompt ? { role: 'user', text: item.prompt, time: item.time } : null,
                    item.answer ? { role: 'model', text: item.answer, time: item.time } : null
                ].filter(Boolean),
                hasSentImage: true,
                createdAt: item.time || new Date().toISOString(),
                updatedAt: item.time || new Date().toISOString()
            }));
            // 关键逻辑：迁移后清空旧历史，避免反复回填
            chrome.storage.local.set({
                feyman_ai_sessions: sessions.slice(0, 20),
                feyman_ai_history: []
            });
        }
        callback(sessions);
    });
}

function upsertAiSession(session, callback) {
    loadAiSessions((sessions) => {
        const list = Array.isArray(sessions) ? sessions.slice() : [];
        const idx = list.findIndex(s => s.id === session.id);
        if (idx >= 0) {
            list[idx] = session;
        } else {
            list.unshift(session);
        }
        const next = list.slice(0, 20);
        chrome.storage.local.set({ feyman_ai_sessions: next }, () => {
            if (callback) callback(next);
        });
    });
}

function removeAiSession(sessionId, callback) {
    if (!sessionId) return;
    loadAiSessions((sessions) => {
        const list = Array.isArray(sessions) ? sessions.slice() : [];
        const next = list.filter(s => s.id !== sessionId);
        chrome.storage.local.set({ feyman_ai_sessions: next }, () => {
            if (callback) callback(next);
        });
    });
}

function clearAllAiSessions(callback) {
    chrome.storage.local.set({ feyman_ai_sessions: [], feyman_ai_history: [] }, () => {
        if (callback) callback([]);
    });
}

/** 关闭 AI 对话时移除所有草稿会话（不保存草稿） */
function removeDraftSessions(callback) {
    loadAiSessions((sessions) => {
        const next = (sessions || []).filter(s => !s.isDraft);
        if (next.length === (sessions || []).length) {
            if (callback) callback();
            return;
        }
        chrome.storage.local.set({ feyman_ai_sessions: next.slice(0, 20) }, () => {
            if (callback) callback();
        });
    });
}

function ensureAiSession() {
    if (aiSessionData) return aiSessionData;
    const base = aiPendingSessionInfo || {};
    const createdAt = new Date().toISOString();
    aiSessionData = {
        id: Date.now(),
        image: base.image || aiCurrentImage || '',
        ratio: base.ratio || 1,
        messages: [],
        hasSentImage: false,
        createdAt,
        updatedAt: createdAt
    };
    aiSessionId = aiSessionData.id;
    upsertAiSession(aiSessionData);
    return aiSessionData;
}

function appendSessionMessage(sessionId, role, text) {
    if (!sessionId || !text) return;
    const time = new Date().toISOString();
    if (aiSessionData && aiSessionData.id === sessionId) {
        aiSessionData.messages = [...(aiSessionData.messages || []), { role, text, time }];
        aiSessionData.updatedAt = time;
        if (aiSessionData.isDraft) aiSessionData.isDraft = false;
        upsertAiSession(aiSessionData);
        return;
    }
    loadAiSessions((sessions) => {
        const list = Array.isArray(sessions) ? sessions.slice() : [];
        const idx = list.findIndex(s => s.id === sessionId);
        if (idx < 0) return;
        const target = list[idx];
        target.messages = [...(target.messages || []), { role, text, time }];
        target.updatedAt = time;
        list[idx] = target;
        chrome.storage.local.set({ feyman_ai_sessions: list.slice(0, 20) });
    });
}

function markSessionImageSent(sessionId) {
    if (!sessionId) return;
    if (aiSessionData && aiSessionData.id === sessionId) {
        aiSessionData.hasSentImage = true;
        aiSessionData.updatedAt = new Date().toISOString();
        upsertAiSession(aiSessionData);
        return;
    }
    loadAiSessions((sessions) => {
        const list = Array.isArray(sessions) ? sessions.slice() : [];
        const idx = list.findIndex(s => s.id === sessionId);
        if (idx < 0) return;
        list[idx] = { ...list[idx], hasSentImage: true, updatedAt: new Date().toISOString() };
        chrome.storage.local.set({ feyman_ai_sessions: list.slice(0, 20) });
    });
}

function buildGeminiContents(messages, imageDataUrl) {
    // 关键逻辑：首条用户消息始终附图，保证多轮对话和中断后再发仍能读取到截图上下文
    const cleanBase64 = imageDataUrl
        ? imageDataUrl.replace(/^data:image\/(png|jpeg|jpg);base64,/, "")
        : "";
    const list = Array.isArray(messages) ? messages : [];
    let firstUserDone = false;
    const contents = list.map((msg) => {
        const parts = [];
        if (msg.text) {
            parts.push({ text: msg.text });
        }
        const isFirstUser = msg.role === 'user' && !firstUserDone;
        if (isFirstUser && cleanBase64) {
            firstUserDone = true;
            parts.push({
                inline_data: {
                    mime_type: "image/jpeg",
                    data: cleanBase64
                }
            });
        }
        return { role: msg.role, parts };
    }).filter(item => item.parts && item.parts.length);
    return contents;
}

/** 匹配 [[HOOK]] 或 【HOOK】等后端标记，展示时一律不显示 */
const HOOK_MARKER_REGEX = /\[\[HOOK\]\]|【HOOK】/gi;
function stripHookMarkers(s) {
    return (s || '').replace(HOOK_MARKER_REGEX, '').trim();
}
function splitAssistantHooks(text) {
    if (!text) return { main: '', hooks: '' };
    const marker = /\[\[HOOK\]\]|【HOOK】/i;
    const idx = text.search(marker);
    if (idx >= 0) {
        const main = stripHookMarkers(text.slice(0, idx));
        const hooks = stripHookMarkers(text.slice(idx));
        return { main, hooks };
    }
    return { main: stripHookMarkers(text), hooks: '' };
}

/** 仅最新一条助手消息显示「重新回答」且操作栏常亮；之前所有回答只保留「复制回答」且默认隐藏、悬停浮现 */
function updateAssistantActionsLatestState() {
    if (!aiResponseBox) return;
    const list = Array.from(aiResponseBox.querySelectorAll('.feyman-ai-msg.assistant'));
    const lastIdx = list.length - 1;
    list.forEach((msg, i) => {
        const actions = msg.querySelector('.feyman-ai-msg-actions');
        if (!actions) return;
        const isLatest = i === lastIdx;
        actions.classList.toggle('is-latest', isLatest);
        actions.classList.toggle('is-old', !isLatest);
        const regen = actions.querySelector('.feyman-ai-msg-regen');
        if (regen) regen.style.display = isLatest ? '' : 'none';
    });
}

/** 从当前会话中移除第 assistantIndex 条 model 消息及其之后的所有消息，并持久化，供「重新回答」使用 */
function removeModelMessageAtIndex(assistantIndex) {
    if (!aiSessionData || !Array.isArray(aiSessionData.messages)) return;
    const list = aiSessionData.messages;
    const modelIndices = list.map((m, i) => (m.role === 'model' ? i : -1)).filter(i => i >= 0);
    const idx = modelIndices[assistantIndex];
    if (idx == null) return;
    aiSessionData.messages = list.slice(0, idx);
    aiSessionData.updatedAt = new Date().toISOString();
    upsertAiSession(aiSessionData);
}

function setAssistantMessageContent(el, text, options) {
    if (!el) return;
    const { main } = splitAssistantHooks(text || '');
    const mainText = main || text || '';
    const noActions = options && options.noActions;
    el.classList.remove('feyman-ai-msg-loading');
    el.innerHTML = '';
    const body = document.createElement('div');
    body.className = 'feyman-ai-msg-body';
    body.innerHTML = '<div class="feyman-ai-msg-main-wrap"><div class="feyman-ai-msg-main">' + renderMarkdownBold(mainText) + '</div></div>';
    el.appendChild(body);
    if (!noActions) {
        const actions = document.createElement('div');
        actions.className = 'feyman-ai-msg-actions is-latest';
        const copyBtn = document.createElement('button');
        copyBtn.type = 'button';
        copyBtn.className = 'feyman-ai-msg-action-btn feyman-ai-msg-copy';
        copyBtn.title = '复制回答';
        copyBtn.innerHTML = ICONS.copy;
        copyBtn.onclick = () => {
            navigator.clipboard.writeText(cleanMarkdownForPlain(mainText)).then(() => {
                if (typeof showToast === 'function') showToast('已复制回答');
            }, () => {
                if (typeof showToast === 'function') showToast('复制失败，请重试');
            });
        };
        const regenBtn = document.createElement('button');
        regenBtn.type = 'button';
        regenBtn.className = 'feyman-ai-msg-action-btn feyman-ai-msg-regen';
        regenBtn.title = '重新回答';
        regenBtn.innerHTML = ICONS.regenerate;
        regenBtn.onclick = (e) => {
            e.stopPropagation();
            showRegenChoice(regenBtn, (mode) => {
                const allAssistant = aiResponseBox ? Array.from(aiResponseBox.querySelectorAll('.feyman-ai-msg.assistant')) : [];
                const assistantIndex = allAssistant.indexOf(el);
                for (let j = allAssistant.length - 1; j >= (assistantIndex >= 0 ? assistantIndex : 0); j--) allAssistant[j].remove();
                removeModelMessageAtIndex(assistantIndex >= 0 ? assistantIndex : 0);
                if (typeof _sendAiRegenerate === 'function') _sendAiRegenerate(mode);
            });
        };
        actions.appendChild(copyBtn);
        actions.appendChild(regenBtn);
        el.appendChild(actions);
        if (typeof updateAssistantActionsLatestState === 'function') updateAssistantActionsLatestState();
    }
}
function escapeHtml(s) {
    const div = document.createElement('div');
    div.textContent = s;
    return div.innerHTML;
}

/** 清理 Markdown 符号：去掉行首 #/##/### 等，行首 * 或 - 转为 •，避免出现 *、### 等乱码式符号 */
function cleanMarkdownSymbols(s) {
    if (s == null || s === '') return '';
    let t = String(s);
    t = t.replace(/^#{1,6}\s*/gm, '');
    t = t.replace(/^\s*[\*\-]\s*/gm, '• ');
    return t;
}

/** 去掉 ** 符号并保留加粗：用于最终展示的 HTML（**文字** -> <strong>文字</strong>） */
function renderMarkdownBold(s) {
    if (s == null || s === '') return '';
    s = cleanMarkdownSymbols(s);
    const parts = String(s).split('**');
    let html = '';
    for (let i = 0; i < parts.length; i++) {
        if (i % 2 === 1) html += '<strong>' + escapeHtml(parts[i]) + '</strong>';
        else html += escapeHtml(parts[i]);
    }
    return html;
}

/** 仅去掉 ** 符号，用于流式纯文本显示，不出现 ** */
function stripMarkdownBold(s) {
    return (s || '').replace(/\*\*/g, '');
}

/** 流式与复制用：去掉 ###、* 等并去掉 **，得到干净纯文本 */
function cleanMarkdownForPlain(s) {
    return stripMarkdownBold(cleanMarkdownSymbols(s || ''));
}

// 输入框：单行高度、最大 15 行，超过启用内部滚动
const INPUT_ONE_LINE_PX = 38;
const INPUT_LINE_HEIGHT_PX = 20;
const INPUT_VERTICAL_PADDING_PX = 20;
const INPUT_MAX_LINES = 15;
const INPUT_MAX_HEIGHT_PX = INPUT_MAX_LINES * INPUT_LINE_HEIGHT_PX + INPUT_VERTICAL_PADDING_PX; // 320

function getInputMaxHeightPx() {
    // 固定最大 15 行可见（320px），超过后启用内部滚动，避免 30% 面板过小只显示约 9 行
    return INPUT_MAX_HEIGHT_PX;
}

function resetTextareaHeight(input, options) {
    if (!input) return;
    const maxH = getInputMaxHeightPx();
    const forceHeight = options && options.forceHeight;
    const isEmpty = !(input.value || '').trim();
    if (isEmpty && forceHeight === undefined) {
        input.style.height = INPUT_ONE_LINE_PX + 'px';
        input.classList.remove('has-scroll');
        return;
    }
    // 先收缩再读 scrollHeight，避免从全屏收起时 height:auto 未重排导致仍读到 320 出现“一行文字+一行空格”
    input.style.height = '1px';
    const contentHeight = input.scrollHeight;
    const nextHeight = forceHeight !== undefined
        ? Math.min(maxH, Math.max(forceHeight, contentHeight, INPUT_ONE_LINE_PX))
        : Math.min(Math.max(contentHeight, INPUT_ONE_LINE_PX), maxH);
    input.style.height = `${nextHeight}px`;
    input.classList.toggle('has-scroll', contentHeight > maxH);
}

function setSendButtonIdle(panel) {
    if (!panel) return;
    const btn = panel.querySelector('.feyman-ai-send');
    if (!btn) return;
    btn.disabled = false;
    btn.classList.remove('is-loading');
    btn.innerHTML = ICONS.send;
    btn.title = '发送';
}
function setSendButtonStreaming(panel) {
    if (!panel) return;
    const btn = panel.querySelector('.feyman-ai-send');
    if (!btn) return;
    btn.innerHTML = ICONS.stop;
    btn.title = '中断';
}

function updateAiModelLabel(model) {
    if (!aiSidePanel) return;
    const label = aiSidePanel.querySelector('[data-model-label]');
    if (!label) return;
    // 仅在有真实模型名时更新，不显示「请求中...」；Gemini 系列统一显示为 Gemini-3-flash
    const raw = model ? model.replace('models/', '') : '';
    const pretty = raw.includes('gemini') ? 'Gemini-3-flash' : (raw || 'Gemini-3-flash');
    label.textContent = pretty;
}

function startStreamTypewriter() {
    if (!aiStreamState.msgEl || aiStreamState.isTyping) return;
    aiStreamState.isTyping = true;
    let last = 0;
    const step = (ts) => {
        if (!aiStreamState.msgEl) {
            aiStreamState.isTyping = false;
            aiStreamState.typewriterRafId = null;
            return;
        }
        if (aiStreamState.finalized) {
            aiStreamState.isTyping = false;
            aiStreamState.typewriterRafId = null;
            return;
        }
        if (!last) last = ts;
        const delta = ts - last;
        const backlog = aiStreamState.buffer.length - aiStreamState.displayIndex;
        const count = Math.max(1, Math.min(10, Math.floor(delta / 16), backlog));
        aiStreamState.displayIndex = Math.min(aiStreamState.buffer.length, aiStreamState.displayIndex + count);
        const slice = aiStreamState.buffer.slice(0, aiStreamState.displayIndex);
        const streamTextEl = aiStreamState.msgEl.querySelector('.feyman-ai-msg-streaming-text');
        const cleaned = cleanMarkdownForPlain(stripHookMarkers(slice));
        if (streamTextEl) streamTextEl.textContent = cleaned;
        else aiStreamState.msgEl.textContent = cleaned;
        last = ts;
        scrollAiResponseToBottom();
        if (typeof updateScrollBubble === 'function') updateScrollBubble();
        if (aiStreamState.displayIndex < aiStreamState.buffer.length) {
            aiStreamState.typewriterRafId = requestAnimationFrame(step);
        } else {
            aiStreamState.isTyping = false;
            aiStreamState.typewriterRafId = null;
            if (aiStreamState.isStreamEnded) finalizeAiStream();
        }
    };
    aiStreamState.typewriterRafId = requestAnimationFrame(step);
}

function finalizeAiStream() {
    if (aiStreamState.finalized) return;
    aiStreamState.finalized = true;
    const finalText = aiStreamState.buffer || 'AI 思考了很久但没说话。';
    const cleanedText = stripHookMarkers(finalText);
    setSendButtonIdle(aiSidePanel);
    const input = aiSidePanel ? aiSidePanel.querySelector('.feyman-ai-input') : null;
    if (input) input.focus();
    // 关键逻辑：将模型回复写入当前会话（存已去掉 HOOK 标记的文本）
    const sessionId = aiStreamState.sessionId || aiSessionId;
    appendSessionMessage(sessionId, 'model', cleanedText);
    // 关键逻辑：将钩子渲染为细灰提示，展示时不再含 [[HOOK]] / 【HOOK】
    setAssistantMessageContent(aiStreamState.msgEl, cleanedText);
    if (typeof updateAssistantActionsLatestState === 'function') updateAssistantActionsLatestState();
    aiStreamState = {
        id: null,
        msgEl: null,
        buffer: '',
        prompt: '',
        ratio: aiStreamState.ratio,
        displayIndex: 0,
        isTyping: false,
        isStreamEnded: false,
        waiting: false,
        finalized: false,
        sessionId: null,
        loadingIntervalId: null,
        typewriterRafId: null
    };
}

function scrollAiResponseToBottom(force = false) {
    if (!aiResponseBox) return;
    if (force || aiAutoScroll) {
        aiResponseBox.scrollTop = aiResponseBox.scrollHeight;
    }
}

function isAiNearBottom() {
    if (!aiResponseBox) return true;
    const threshold = 12;
    const distance = aiResponseBox.scrollHeight - (aiResponseBox.scrollTop + aiResponseBox.clientHeight);
    return distance <= threshold;
}

/** Point 26：获取当前消息条数（仅 .feyman-ai-msg，不含中断行等） */
function getAiMessageCount() {
    if (!aiResponseBox) return 0;
    return aiResponseBox.querySelectorAll('.feyman-ai-msg').length;
}

/** Point 26：更新滚动导航气泡显示与已读状态（逻辑驱动，不在消息上做已读标记） */
function updateScrollBubble() {
    if (!aiResponseBox || !aiScrollBubble) return;
    const box = aiResponseBox;
    const distance = box.scrollHeight - (box.scrollTop + box.clientHeight);
    const atBottom = distance <= 12;
    const scrolledUp250 = distance > 250;
    const streaming = !!(aiStreamState.id && !aiStreamState.finalized);
    const msgCount = getAiMessageCount();

    if (atBottom) {
        lastReadScrollHeight = box.scrollHeight;
        lastReadMessageIndex = msgCount;
        aiScrollBubble.classList.add('feyman-ai-scroll-bubble-hidden');
        return;
    }

    if (msgCount === 0) {
        aiScrollBubble.classList.add('feyman-ai-scroll-bubble-hidden');
        return;
    }

    if (streaming && box.scrollHeight > lastReadScrollHeight) {
        const n = Math.max(1, msgCount - lastReadMessageIndex);
        aiScrollBubble.querySelector('.feyman-ai-scroll-bubble-text').textContent = n + '条新消息';
        aiScrollBubble.classList.remove('feyman-ai-scroll-bubble-hidden');
        return;
    }
    if (!streaming && scrolledUp250) {
        aiScrollBubble.querySelector('.feyman-ai-scroll-bubble-text').textContent = '回到最新消息';
        aiScrollBubble.classList.remove('feyman-ai-scroll-bubble-hidden');
        return;
    }
    aiScrollBubble.classList.add('feyman-ai-scroll-bubble-hidden');
}

function bindHistoryOutsideClose(historyOverlay, historyPanel, historyBtn, closeFn) {
    if (!historyOverlay) return null;
    let handler = null;
    const ensure = () => {
        if (handler) return;
        handler = (e) => {
            if (!aiSidePanel || !document.body.contains(aiSidePanel)) {
                document.removeEventListener('mousedown', handler, true);
                handler = null;
                return;
            }
            if (!historyOverlay.classList.contains('is-open')) return;
            if (e.target.closest('.feyman-ai-resize-handle')) return;
            if (historyOverlay.contains(e.target) && !e.target.closest('.feyman-ai-history-mask')) return;
            closeFn();
        };
        document.addEventListener('mousedown', handler, true);
    };
    ensure();
    return () => {
        if (!handler) return;
        document.removeEventListener('mousedown', handler, true);
        handler = null;
    };
}

const AI_PANEL_MIN_W = 400;
const AI_PANEL_MIN_H = 300;
const AI_PANEL_GAP = 12;

function showAiSidePanel(thumbUrl, options) {
    if (aiSidePanel) aiSidePanel.remove();
    options = options || {};
    (function openPanel() {
        const defW = 420, defH = 720;
        aiSidePanel = document.createElement('div');
        aiSidePanel.id = 'feyman-ai-panel';
        aiSidePanel.classList.add('feyman-ai-panel');
        aiSidePanel.style.width = Math.max(AI_PANEL_MIN_W, Math.min(defW, window.innerWidth - AI_PANEL_GAP * 2)) + 'px';
        aiSidePanel.style.height = Math.max(AI_PANEL_MIN_H, Math.min(defH, window.innerHeight - AI_PANEL_GAP * 2)) + 'px';
        aiCurrentImage = thumbUrl;
    aiHasSentImage = false;
    if (selection) selection.classList.add('feyman-ai-locked');
    // AI 面板弹出瞬间隐藏选区控制点
    freezeSelectionHandles();
    let ratio = rect.realW && rect.realH ? rect.realW / rect.realH : 16 / 9;
    aiSidePanel.innerHTML = `
        <div class="feyman-ai-resize-handle feyman-ai-resize-handle-left" title="拖拽调整宽度"></div>
        <div class="feyman-ai-resize-handle feyman-ai-resize-handle-top" title="拖拽调整高度"></div>
        <div class="feyman-ai-resize-handle feyman-ai-resize-handle-right" title="拖拽调整宽度"></div>
        <div class="feyman-ai-resize-handle feyman-ai-resize-handle-bottom" title="拖拽调整高度"></div>
        <div class="feyman-ai-resize-handle feyman-ai-resize-handle-top-left" title="拖拽缩放"></div>
        <div class="feyman-ai-resize-handle feyman-ai-resize-handle-top-right" title="拖拽缩放"></div>
        <div class="feyman-ai-resize-handle feyman-ai-resize-handle-bottom-left" title="拖拽缩放"></div>
        <div class="feyman-ai-resize-handle feyman-ai-resize-handle-bottom-right" title="拖拽缩放"></div>
        <div class="feyman-ai-top-controls">
            <div class="feyman-ai-header-left">
                <button class="feyman-ai-history-btn" title="历史记录">${ICONS.clock}</button>
                <div class="feyman-ai-title">AI 助手</div>
            </div>
            <div class="feyman-ai-drag-bar" title="拖动移动面板"></div>
            <button class="feyman-ai-panel-fullscreen" title="全屏" aria-label="全屏">${ICONS.fullscreenExpand}</button>
            <button class="feyman-ai-panel-close" title="关闭">${ICONS.close}</button>
        </div>
        <div class="feyman-ai-history-overlay">
            <div class="feyman-ai-history-mask"></div>
            <div class="feyman-ai-history-panel">
                <div class="feyman-ai-history-actions">
                    <button class="feyman-ai-history-title-icon" title="历史记录">${ICONS.clock}</button>
                    <button class="feyman-ai-history-clear" title="清空全部">清空全部</button>
                </div>
                <div class="feyman-ai-history-list"></div>
            </div>
        </div>
        <div class="feyman-ai-media-row">
            <div class="feyman-ai-thumb-wrap" title="点击放大">
                <img class="feyman-ai-thumb" src="${thumbUrl}" alt="AI缩略图"/>
                <button class="feyman-ai-recapture" title="重新截图">${ICONS.recapture}</button>
            </div>
            <div class="feyman-ai-thumb-placeholder" title="添加/编辑">+</div>
        </div>
        <div class="feyman-ai-response-wrap">
            <div class="feyman-ai-response" aria-live="polite"></div>
        </div>
        <div class="feyman-ai-input-wrap">
            <div class="feyman-ai-input-box">
                <div class="feyman-ai-input-row">
                    <textarea class="feyman-ai-input" placeholder="Hi，需要我为你做什么？"></textarea>
                    <button class="feyman-ai-input-expand" title="展开" aria-hidden="true"><span class="feyman-ai-expand-icon">${ICONS.expand}</span><span class="feyman-ai-collapse-icon">${ICONS.collapse}</span></button>
                </div>
                <div class="feyman-ai-input-bar">
                    <div class="feyman-ai-model-wrap">
                        <span class="feyman-ai-model-label" data-model-label>Gemini-3-flash</span>
                        <span class="feyman-ai-model-arrow">▾</span>
                        <div class="feyman-ai-model-list">
                            <div class="feyman-ai-model-item is-active" data-model="gemini-3-flash">Gemini-3-flash</div>
                            <div class="feyman-ai-model-item is-inactive" data-model="gpt-5.2">GPT-5.2</div>
                            <div class="feyman-ai-model-item is-inactive" data-model="sonnet-4.5">Sonnet-4.5</div>
                            <div class="feyman-ai-model-item is-add" data-action="add-apikey">添加 APIKEY</div>
                        </div>
                    </div>
                    <button class="feyman-ai-send" title="发送">${ICONS.send}</button>
                </div>
            </div>
        </div>
    `;
        overlay.appendChild(aiSidePanel);
        if (overlay) overlay.classList.add('feyman-has-ai-panel');
        // 避免闪跳：先隐藏，完成定位后再显示
        aiSidePanel.style.pointerEvents = 'none';
        aiSidePanel.classList.remove('feyman-ai-panel-show');

    const input = aiSidePanel.querySelector('.feyman-ai-input');
    if (input && !(input.value || '').trim()) input.style.height = INPUT_ONE_LINE_PX + 'px';
    const sendBtn = aiSidePanel.querySelector('.feyman-ai-send');
    const responseBox = aiSidePanel.querySelector('.feyman-ai-response');
    const thumbImg = aiSidePanel.querySelector('.feyman-ai-thumb');
    const thumbWrap = aiSidePanel.querySelector('.feyman-ai-thumb-wrap');
    const historyBtn = aiSidePanel.querySelector('.feyman-ai-history-btn');
    const historyOverlay = aiSidePanel.querySelector('.feyman-ai-history-overlay');
    const historyMask = aiSidePanel.querySelector('.feyman-ai-history-mask');
    const historyPanel = aiSidePanel.querySelector('.feyman-ai-history-panel');
    const historyList = aiSidePanel.querySelector('.feyman-ai-history-list');
    const historyClear = aiSidePanel.querySelector('.feyman-ai-history-clear');
    const modelWrap = aiSidePanel.querySelector('.feyman-ai-model-wrap');
    const modelLabel = aiSidePanel.querySelector('[data-model-label]');
    const modelList = aiSidePanel.querySelector('.feyman-ai-model-list');
    const recaptureBtn = aiSidePanel.querySelector('.feyman-ai-recapture');
    const inputExpand = aiSidePanel.querySelector('.feyman-ai-input-expand');
    const panelClose = aiSidePanel.querySelector('.feyman-ai-panel-close');
    let unbindHistoryOutside = null;

    if (panelClose) panelClose.onclick = (e) => { e.stopPropagation(); cleanup(); };

    // 四边 + 四角拉伸：最小 400x300，不超出视口（不记住状态）
    const resizeLeft = aiSidePanel.querySelector('.feyman-ai-resize-handle-left');
    const resizeTop = aiSidePanel.querySelector('.feyman-ai-resize-handle-top');
    const resizeRight = aiSidePanel.querySelector('.feyman-ai-resize-handle-right');
    const resizeBottom = aiSidePanel.querySelector('.feyman-ai-resize-handle-bottom');
    const resizeTL = aiSidePanel.querySelector('.feyman-ai-resize-handle-top-left');
    const resizeTR = aiSidePanel.querySelector('.feyman-ai-resize-handle-top-right');
    const resizeBL = aiSidePanel.querySelector('.feyman-ai-resize-handle-bottom-left');
    const resizeBR = aiSidePanel.querySelector('.feyman-ai-resize-handle-bottom-right');
    function startResize(edge, e) {
        e.preventDefault();
        const panel = aiSidePanel;
        if (!panel || panel.classList.contains('feyman-ai-panel-fullscreen')) return;
        const rect = panel.getBoundingClientRect();
        let startX = e.clientX, startY = e.clientY;
        let startLeft = rect.left, startTop = rect.top, startW = rect.width, startH = rect.height;
        const maxW = window.innerWidth - AI_PANEL_GAP * 2;
        const maxH = window.innerHeight - AI_PANEL_GAP * 2;
        const onMove = (ev) => {
            const dx = ev.clientX - startX, dy = ev.clientY - startY;
            if (edge === 'left') {
                let newW = startW - dx;
                newW = Math.max(AI_PANEL_MIN_W, Math.min(newW, maxW));
                let newLeft = startLeft + (startW - newW);
                newLeft = clamp(newLeft, AI_PANEL_GAP, window.innerWidth - AI_PANEL_GAP - newW);
                panel.style.width = newW + 'px';
                panel.style.left = newLeft + 'px';
            } else if (edge === 'top') {
                let newH = startH - dy;
                newH = Math.max(AI_PANEL_MIN_H, Math.min(newH, maxH));
                let newTop = startTop + (startH - newH);
                newTop = clamp(newTop, AI_PANEL_GAP, window.innerHeight - AI_PANEL_GAP - newH);
                panel.style.height = newH + 'px';
                panel.style.top = newTop + 'px';
            } else if (edge === 'right') {
                let newW = startW + dx;
                newW = Math.max(AI_PANEL_MIN_W, Math.min(newW, maxW));
                newW = Math.min(newW, window.innerWidth - AI_PANEL_GAP - startLeft);
                panel.style.width = newW + 'px';
            } else if (edge === 'bottom') {
                let newH = startH + dy;
                newH = Math.max(AI_PANEL_MIN_H, Math.min(newH, maxH));
                newH = Math.min(newH, window.innerHeight - AI_PANEL_GAP - startTop);
                panel.style.height = newH + 'px';
            } else if (edge === 'top-left') {
                let newW = startW - dx, newH = startH - dy;
                newW = Math.max(AI_PANEL_MIN_W, Math.min(newW, maxW));
                newH = Math.max(AI_PANEL_MIN_H, Math.min(newH, maxH));
                let newLeft = startLeft + (startW - newW), newTop = startTop + (startH - newH);
                newLeft = clamp(newLeft, AI_PANEL_GAP, window.innerWidth - AI_PANEL_GAP - newW);
                newTop = clamp(newTop, AI_PANEL_GAP, window.innerHeight - AI_PANEL_GAP - newH);
                panel.style.width = newW + 'px';
                panel.style.height = newH + 'px';
                panel.style.left = newLeft + 'px';
                panel.style.top = newTop + 'px';
            } else if (edge === 'top-right') {
                let newW = startW + dx, newH = startH - dy;
                newW = Math.max(AI_PANEL_MIN_W, Math.min(newW, maxW));
                newH = Math.max(AI_PANEL_MIN_H, Math.min(newH, maxH));
                newW = Math.min(newW, window.innerWidth - AI_PANEL_GAP - startLeft);
                let newTop = startTop + (startH - newH);
                newTop = clamp(newTop, AI_PANEL_GAP, window.innerHeight - AI_PANEL_GAP - newH);
                panel.style.width = newW + 'px';
                panel.style.height = newH + 'px';
                panel.style.top = newTop + 'px';
            } else if (edge === 'bottom-left') {
                let newW = startW - dx, newH = startH + dy;
                newW = Math.max(AI_PANEL_MIN_W, Math.min(newW, maxW));
                newH = Math.max(AI_PANEL_MIN_H, Math.min(newH, maxH));
                let newLeft = startLeft + (startW - newW);
                newLeft = clamp(newLeft, AI_PANEL_GAP, window.innerWidth - AI_PANEL_GAP - newW);
                newH = Math.min(newH, window.innerHeight - AI_PANEL_GAP - startTop);
                panel.style.width = newW + 'px';
                panel.style.height = newH + 'px';
                panel.style.left = newLeft + 'px';
            } else if (edge === 'bottom-right') {
                let newW = startW + dx, newH = startH + dy;
                newW = Math.max(AI_PANEL_MIN_W, Math.min(newW, maxW));
                newH = Math.max(AI_PANEL_MIN_H, Math.min(newH, maxH));
                newW = Math.min(newW, window.innerWidth - AI_PANEL_GAP - startLeft);
                newH = Math.min(newH, window.innerHeight - AI_PANEL_GAP - startTop);
                panel.style.width = newW + 'px';
                panel.style.height = newH + 'px';
            }
        };
        const onUp = () => {
            document.removeEventListener('mousemove', onMove);
            document.removeEventListener('mouseup', onUp);
            document.body.style.userSelect = '';
        };
        document.body.style.userSelect = 'none';
        document.addEventListener('mousemove', onMove);
        document.addEventListener('mouseup', onUp);
    }
    if (resizeLeft) resizeLeft.addEventListener('mousedown', (e) => startResize('left', e));
    if (resizeTop) resizeTop.addEventListener('mousedown', (e) => startResize('top', e));
    if (resizeRight) resizeRight.addEventListener('mousedown', (e) => startResize('right', e));
    if (resizeBottom) resizeBottom.addEventListener('mousedown', (e) => startResize('bottom', e));
    if (resizeTL) resizeTL.addEventListener('mousedown', (e) => startResize('top-left', e));
    if (resizeTR) resizeTR.addEventListener('mousedown', (e) => startResize('top-right', e));
    if (resizeBL) resizeBL.addEventListener('mousedown', (e) => startResize('bottom-left', e));
    if (resizeBR) resizeBR.addEventListener('mousedown', (e) => startResize('bottom-right', e));

    // 顶部空白区域可拖拽移动；展开历史记录栏时禁止移动
    function startPanelDrag(e) {
        e.preventDefault();
        const panel = aiSidePanel;
        if (!panel || panel.classList.contains('feyman-ai-panel-fullscreen')) return;
        if (panel.querySelector('.feyman-ai-history-overlay.is-open')) return;
        const rect = panel.getBoundingClientRect();
        let startX = e.clientX - rect.left, startY = e.clientY - rect.top;
        const onMove = (ev) => {
            let newLeft = ev.clientX - startX;
            let newTop = ev.clientY - startY;
            const maxLeft = window.innerWidth - rect.width - AI_PANEL_GAP;
            const maxTop = window.innerHeight - rect.height - AI_PANEL_GAP;
            newLeft = clamp(newLeft, AI_PANEL_GAP, maxLeft);
            newTop = clamp(newTop, AI_PANEL_GAP, maxTop);
            panel.style.left = newLeft + 'px';
            panel.style.top = newTop + 'px';
        };
        const onUp = () => {
            document.removeEventListener('mousemove', onMove);
            document.removeEventListener('mouseup', onUp);
            document.body.style.userSelect = '';
        };
        document.body.style.userSelect = 'none';
        document.addEventListener('mousemove', onMove);
        document.addEventListener('mouseup', onUp);
    }
    const topControlsEl = aiSidePanel.querySelector('.feyman-ai-top-controls');
    if (topControlsEl) {
        topControlsEl.addEventListener('mousedown', (e) => {
            if (e.target.closest('button') || e.target.closest('.feyman-ai-resize-handle')) return;
            if (aiSidePanel.querySelector('.feyman-ai-history-overlay.is-open')) return;
            startPanelDrag(e);
        });
    }

    // 全屏 / 还原：点一下铺满，再点缩回
    const fullscreenBtn = aiSidePanel.querySelector('.feyman-ai-panel-fullscreen');
    if (fullscreenBtn) {
        fullscreenBtn.onclick = (e) => {
            e.stopPropagation();
            const panel = aiSidePanel;
            if (!panel) return;
            if (panel.classList.contains('feyman-ai-panel-fullscreen')) {
                panel.classList.remove('feyman-ai-panel-fullscreen');
                document.body.style.overflow = panel.dataset.preFullscreenBodyOverflow != null ? panel.dataset.preFullscreenBodyOverflow : '';
                const L = panel.dataset.preFullscreenLeft, T = panel.dataset.preFullscreenTop, W = panel.dataset.preFullscreenWidth, H = panel.dataset.preFullscreenHeight;
                if (L != null && T != null && W != null && H != null) {
                    panel.style.left = L + 'px';
                    panel.style.top = T + 'px';
                    panel.style.width = W + 'px';
                    panel.style.height = H + 'px';
                }
                fullscreenBtn.innerHTML = ICONS.fullscreenExpand;
                fullscreenBtn.title = '全屏';
            } else {
                panel.dataset.preFullscreenBodyOverflow = document.body.style.overflow || '';
                document.body.style.overflow = 'hidden';
                panel.dataset.preFullscreenLeft = (parseInt(panel.style.left, 10) || panel.getBoundingClientRect().left) + '';
                panel.dataset.preFullscreenTop = (parseInt(panel.style.top, 10) || panel.getBoundingClientRect().top) + '';
                panel.dataset.preFullscreenWidth = (parseInt(panel.style.width, 10) || panel.getBoundingClientRect().width) + '';
                panel.dataset.preFullscreenHeight = (parseInt(panel.style.height, 10) || panel.getBoundingClientRect().height) + '';
                panel.classList.add('feyman-ai-panel-fullscreen');
                fullscreenBtn.innerHTML = ICONS.fullscreenRestore;
                fullscreenBtn.title = '退出全屏';
            }
        };
    }

    aiResponseBox = responseBox;
    aiAutoScroll = true;
    lastReadScrollHeight = 0;
    lastReadMessageIndex = 0;
    if (aiScrollBubble) aiScrollBubble = null;
    const responseWrap = responseBox.closest('.feyman-ai-response-wrap') || responseBox.parentElement;
    const scrollBubble = document.createElement('div');
    scrollBubble.className = 'feyman-ai-scroll-bubble feyman-ai-scroll-bubble-hidden';
    scrollBubble.setAttribute('aria-hidden', 'true');
    scrollBubble.innerHTML = '<span class="feyman-ai-scroll-bubble-text"></span><span class="feyman-ai-scroll-bubble-arrow">↓</span>';
    scrollBubble.onclick = () => {
        scrollAiResponseToBottom(true);
        requestAnimationFrame(() => {
            updateScrollBubble();
        });
    };
    if (responseWrap && responseWrap !== responseBox) {
        responseWrap.appendChild(scrollBubble);
    } else {
        responseBox.appendChild(scrollBubble);
    }
    aiScrollBubble = scrollBubble;
    aiPendingSessionInfo = { image: thumbUrl, ratio };
    aiSessionId = null;
    aiSessionData = null;
    aiHasSentImage = false;
    if (aiRestoreSession) {
        aiSessionId = aiRestoreSession.sessionId;
        aiSessionData = aiRestoreSession.sessionData;
        aiRestoreSession = null;
    }

    if (thumbWrap) {
        thumbWrap.onclick = (e) => {
            if (e.target.closest('.feyman-ai-recapture')) return;
            e.stopPropagation();
            showAiPreview(thumbUrl);
        };
    }
    // 重新截图：载入新图片时开启新对话，不恢复原会话
    if (recaptureBtn) {
        recaptureBtn.onclick = (e) => {
            e.stopPropagation();
            if (overlay) overlay.classList.remove('feyman-has-ai-panel');
            aiSidePanel.remove();
            aiSidePanel = null;
            aiResponseBox = null;
            removeDraftSessions();
            clearSelection();
        };
    }

    const appendAiMessage = (role, text) => {
        if (!responseBox) return;
        const item = document.createElement('div');
        item.className = `feyman-ai-msg ${role}`;
        if (role === 'assistant') {
            setAssistantMessageContent(item, text);
        } else {
            item.textContent = text;
        }
        responseBox.appendChild(item);
        scrollAiResponseToBottom();
        if (typeof updateScrollBubble === 'function') updateScrollBubble();
        return item;
    };

    // 加载态：像素动态表情视频（替换原莫比乌斯环）
    const appendAiLoadingMessage = (intervalRef) => {
        if (!responseBox) return null;
        const item = document.createElement('div');
        item.className = 'feyman-ai-msg assistant feyman-ai-msg-loading';
        const streamWrap = document.createElement('div');
        streamWrap.className = 'feyman-ai-msg-loading-wrap';
        const loadingVideo = document.createElement('video');
        loadingVideo.className = 'feyman-ai-loading-video';
        loadingVideo.src = typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getURL ? chrome.runtime.getURL('assets/loading.webm') : '';
        loadingVideo.autoplay = true;
        loadingVideo.loop = true;
        loadingVideo.muted = true;
        loadingVideo.playsInline = true;
        loadingVideo.setAttribute('aria-hidden', 'true');
        streamWrap.appendChild(loadingVideo);
        const streamText = document.createElement('div');
        streamText.className = 'feyman-ai-msg-streaming-text';
        streamWrap.appendChild(streamText);
        item.appendChild(streamWrap);
        responseBox.appendChild(item);
        if (typeof updateAssistantActionsLatestState === 'function') updateAssistantActionsLatestState();
        scrollAiResponseToBottom();
        if (intervalRef && typeof intervalRef === 'object') intervalRef.intervalId = null;
        return item;
    };

    if (responseBox) {
        const STILL_BEFORE_HIDE_MS = 800;
        const scheduleHideScrollbar = () => {
            clearTimeout(responseBox._scrollHideTimer);
            responseBox._scrollHideTimer = setTimeout(() => {
                responseBox.classList.remove('feyman-ai-response-scrolling');
            }, STILL_BEFORE_HIDE_MS);
        };
        responseBox.addEventListener('scroll', () => {
            const threshold = 12;
            const distance = responseBox.scrollHeight - (responseBox.scrollTop + responseBox.clientHeight);
            aiAutoScroll = distance <= threshold;
            updateScrollBubble();
            responseBox.classList.add('feyman-ai-response-scrolling');
            scheduleHideScrollbar();
        });
    }
    // 逃生舱：恢复对话列表
    if (aiSessionData && responseBox && (aiSessionData.messages || []).length) {
        responseBox.innerHTML = '';
        (aiSessionData.messages || []).forEach(msg => {
            if (msg.role === 'user') appendAiMessage('user', msg.text || '');
            if (msg.role === 'model') appendAiMessage('assistant', msg.text || '');
        });
        if (typeof updateAssistantActionsLatestState === 'function') updateAssistantActionsLatestState();
        aiHasSentImage = !!aiSessionData.hasSentImage || (aiSessionData.messages || []).length > 0;
    }
    // 输入区展开图标：>=4 行时渐显，依赖布局后刷新
    const LINE_HEIGHT_PX = 20;
    const INPUT_VERTICAL_PADDING = 20;
    const updateExpandIconVisibility = () => {
        if (!input || !inputExpand) return;
        const contentHeight = input.scrollHeight - INPUT_VERTICAL_PADDING;
        const lines = Math.max(1, Math.ceil(contentHeight / LINE_HEIGHT_PX));
        const shouldShow = lines >= 4;
        inputExpand.classList.toggle('is-visible', shouldShow);
        inputExpand.setAttribute('aria-hidden', shouldShow ? 'false' : 'true');
    };
    const scheduleUpdateIcon = () => {
        requestAnimationFrame(() => {
            requestAnimationFrame(() => updateExpandIconVisibility());
        });
    };
    if (input) {
        const syncInputHeight = () => {
            const maxH = getInputMaxHeightPx();
            input.style.maxHeight = maxH + 'px';
            // 先设为 1px 再读 scrollHeight 并立即设回最终高度，同一帧内完成，避免空白换行时 height=auto 导致闪跳
            input.style.height = '1px';
            const contentH = input.scrollHeight;
            if (input.classList.contains('feyman-ai-input-expanded')) {
                input.style.height = maxH + 'px';
                input.classList.add('has-scroll');
            } else {
                const h = Math.min(Math.max(contentH, INPUT_ONE_LINE_PX), maxH);
                input.style.height = h + 'px';
                input.classList.toggle('has-scroll', contentH > maxH);
            }
            scheduleUpdateIcon();
        };
        // 下一帧重排后同步高度；单 rAF 减少空白换行时的闪跳
        const scheduleSync = () => requestAnimationFrame(syncInputHeight);
        input.addEventListener('input', scheduleSync);
        input.addEventListener('paste', scheduleSync);
        input.addEventListener('change', scheduleSync);
        input.addEventListener('compositionend', scheduleSync);
        input.addEventListener('keyup', (e) => { if (e.key === 'Enter') scheduleSync(); });
        input.addEventListener('focus', scheduleUpdateIcon);
        input.addEventListener('blur', scheduleUpdateIcon);
    }
    scheduleUpdateIcon();
    // 全屏图标：点击展开至 max；再点收起时按当前内容高度恢复，避免全屏内删除空行后仍恢复成多行（幽灵行）
    if (inputExpand && input) {
        inputExpand.addEventListener('click', (e) => {
            e.stopPropagation();
            const maxH = getInputMaxHeightPx();
            const isExpanded = input.classList.toggle('feyman-ai-input-expanded');
            inputExpand.classList.toggle('is-expanded', isExpanded);
            if (isExpanded) {
                input.style.height = 'auto';
                const contentH = input.scrollHeight;
                input.style.height = maxH + 'px';
                input.classList.toggle('has-scroll', contentH > maxH);
            } else {
                input.style.height = 'auto';
                requestAnimationFrame(() => {
                    resetTextareaHeight(input);
                    scheduleUpdateIcon();
                });
            }
            updateExpandIconVisibility();
        });
    }

    const sendAiRequest = () => {
        if (!input || !sendBtn) return;
        const prompt = (input.value || '').trim();
        if (!prompt) {
            input.focus();
            return;
        }
        appendAiMessage('user', prompt);
        // 载入新问题后，旧的中断行只保留提示文字，去掉「重新回答」按钮，避免幽灵按钮
        if (responseBox) {
            responseBox.querySelectorAll('.feyman-ai-msg-interrupted').forEach(wrap => {
                const btn = wrap.querySelector('.feyman-ai-regenerate-btn');
                if (btn) btn.remove();
            });
        }
        const session = ensureAiSession();
        aiSessionId = session.id;
        appendSessionMessage(session.id, 'user', prompt);
        // 关键逻辑：仅在用户未上滑时自动跟随
        aiAutoScroll = isAiNearBottom();
        scrollAiResponseToBottom(true);
        input.value = '';
        resetTextareaHeight(input);
        sendBtn.classList.add('is-loading');
        setSendButtonStreaming(aiSidePanel);
        const loadingRef = {};
        const assistantMsg = appendAiLoadingMessage(loadingRef);
        const requestId = `${Date.now()}_${Math.random().toString(16).slice(2)}`;
        const contents = buildGeminiContents(aiSessionData?.messages || [], aiCurrentImage);
        aiStreamState = {
            id: requestId,
            msgEl: assistantMsg,
            buffer: '',
            prompt,
            ratio,
            displayIndex: 0,
            isTyping: false,
            isStreamEnded: false,
            waiting: true,
            finalized: false,
            sessionId: session.id,
            loadingIntervalId: loadingRef.intervalId || null,
            typewriterRafId: null
        };
        chrome.runtime.sendMessage({
            action: "PROCESS_AI_STREAM",
            contents,
            requestId
        });
        if (aiCurrentImage) {
            aiHasSentImage = true;
            markSessionImageSent(session.id);
        }
    };
    const sendAiRegenerate = (mode) => {
        const session = ensureAiSession();
        aiSessionId = session.id;
        aiAutoScroll = isAiNearBottom();
        scrollAiResponseToBottom(true);
        sendBtn.classList.add('is-loading');
        setSendButtonStreaming(aiSidePanel);
        const loadingRef = {};
        const assistantMsg = appendAiLoadingMessage(loadingRef);
        const requestId = `${Date.now()}_${Math.random().toString(16).slice(2)}`;
        let contents = buildGeminiContents(aiSessionData?.messages || [], aiCurrentImage);
        if (mode === 'simple' && contents.length) {
            const last = contents[contents.length - 1];
            if (last.role === 'user' && last.parts && last.parts.length) {
                const lastPart = last.parts[last.parts.length - 1];
                if (lastPart.text) last.parts = last.parts.slice(0, -1).concat([{ text: lastPart.text + '\n\n（请用简洁的一两段话回答。）' }]);
            }
        } else if (mode === 'detailed' && contents.length) {
            const last = contents[contents.length - 1];
            if (last.role === 'user' && last.parts && last.parts.length) {
                const lastPart = last.parts[last.parts.length - 1];
                if (lastPart.text) last.parts = last.parts.slice(0, -1).concat([{ text: lastPart.text + '\n\n（请给出更详细、完整的回答。）' }]);
            }
        }
        aiStreamState = {
            id: requestId,
            msgEl: assistantMsg,
            buffer: '',
            prompt: (aiSessionData?.messages || []).filter(m => m.role === 'user').pop()?.text || '',
            ratio,
            displayIndex: 0,
            isTyping: false,
            isStreamEnded: false,
            waiting: true,
            finalized: false,
            sessionId: session.id,
            loadingIntervalId: loadingRef.intervalId || null,
            typewriterRafId: null
        };
        chrome.runtime.sendMessage({ action: "PROCESS_AI_STREAM", contents, requestId });
    };
    _sendAiRegenerate = sendAiRegenerate;

    if (sendBtn) {
        sendBtn.onclick = (e) => {
            e.stopPropagation();
            if (aiStreamState.id && !aiStreamState.finalized) {
                const requestId = aiStreamState.id;
                if (aiStreamState.typewriterRafId != null) {
                    cancelAnimationFrame(aiStreamState.typewriterRafId);
                    aiStreamState.typewriterRafId = null;
                }
                if (aiStreamState.loadingIntervalId) {
                    clearInterval(aiStreamState.loadingIntervalId);
                    aiStreamState.loadingIntervalId = null;
                }
                aiStreamState.finalized = true;
                aiStreamState.isStreamEnded = true;
                aiStreamState.isTyping = false;
                aiStreamState.buffer = aiStreamState.buffer.slice(0, aiStreamState.displayIndex);
                if (aiStreamState.msgEl) applyAbortedUI(aiStreamState.msgEl, aiStreamState.buffer, aiStreamState.prompt || '');
                aiStreamState = {
                    id: null,
                    msgEl: null,
                    buffer: '',
                    prompt: '',
                    ratio: aiStreamState.ratio,
                    displayIndex: 0,
                    isTyping: false,
                    isStreamEnded: false,
                    waiting: false,
                    finalized: false,
                    sessionId: null,
                    loadingIntervalId: null,
                    typewriterRafId: null
                };
                chrome.runtime.sendMessage({ action: "ABORT_AI_STREAM", requestId });
                return;
            }
            sendAiRequest();
        };
    }
    if (input) {
        input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                sendAiRequest();
            }
        });
        input.addEventListener('input', () => {
            resetTextareaHeight(input);
        });
        resetTextareaHeight(input);
    }

    const renderSessionHistory = () => {
        if (!historyList) return;
        loadAiSessions((sessions) => {
            historyList.innerHTML = '';
            sessions.forEach(session => {
                const firstUser = (session.messages || []).find(m => m.role === 'user');
                const lastModel = [...(session.messages || [])].reverse().find(m => m.role === 'model');
                const row = document.createElement('div');
                row.className = 'feyman-ai-history-item' + (session.isDraft ? ' is-draft' : '');
                row.innerHTML = `
                    <img src="${session.image || ''}" alt="历史缩略图" />
                    <div class="feyman-ai-history-text">
                        <div class="feyman-ai-history-q">${firstUser?.text || (session.isDraft ? '草稿' : '（无问题）')}</div>
                        <div class="feyman-ai-history-a">${lastModel?.text || ''}</div>
                    </div>
                    <button class="feyman-ai-history-del" title="删除">×</button>
                `;
                const delBtn = row.querySelector('.feyman-ai-history-del');
                if (delBtn) {
                    delBtn.onclick = (ev) => {
                        ev.stopPropagation();
                        if (!confirm('确定要删除这条会话吗？')) return;
                        removeAiSession(session.id, () => {
                            renderSessionHistory();
                        });
                    };
                }
                row.onclick = (ev) => {
                    ev.stopPropagation();
                    const isBlank = !aiSessionData || !(aiSessionData.messages || []).length;
                    if (isBlank && session.id !== aiSessionId) {
                        const createdAt = new Date().toISOString();
                        const draft = {
                            id: aiSessionData?.id || Date.now(),
                            image: aiCurrentImage || '',
                            ratio: ratio || 1,
                            messages: [],
                            hasSentImage: false,
                            isDraft: true,
                            createdAt: aiSessionData?.createdAt || createdAt,
                            updatedAt: createdAt
                        };
                        upsertAiSession(draft);
                    }
                    aiSessionId = session.id;
                    aiSessionData = session;
                    aiHasSentImage = !!session.hasSentImage || (session.messages || []).length > 0;
                    aiCurrentImage = session.image || aiCurrentImage;
                    ratio = session.ratio || ratio;
                    if (thumbImg && aiCurrentImage) thumbImg.src = aiCurrentImage;
                    if (thumbWrap && session.ratio) thumbWrap.style.setProperty('--thumb-ratio', session.ratio);
                    if (responseBox) responseBox.innerHTML = '';
                    aiAutoScroll = true;
                    (session.messages || []).forEach(msg => {
                        if (msg.role === 'user') appendAiMessage('user', msg.text || '');
                        if (msg.role === 'model') appendAiMessage('assistant', msg.text || '');
                    });
                    closeHistoryOverlay();
                    if (input) input.focus();
                };
                historyList.appendChild(row);
            });
        });
    };

    const openHistoryOverlay = () => {
        if (!historyOverlay) return;
        historyOverlay.classList.add('is-open');
        if (aiSidePanel) aiSidePanel.classList.add('feyman-ai-panel-history-open');
        renderSessionHistory();
        if (!unbindHistoryOutside) {
            unbindHistoryOutside = bindHistoryOutsideClose(historyOverlay, historyPanel, historyBtn, closeHistoryOverlay);
        }
    };
    const closeHistoryOverlay = () => {
        if (!historyOverlay) return;
        historyOverlay.classList.remove('is-open');
        if (aiSidePanel) aiSidePanel.classList.remove('feyman-ai-panel-history-open');
    };

    if (historyBtn && historyOverlay) {
        historyBtn.onclick = (e) => {
            e.stopPropagation();
            if (historyOverlay.classList.contains('is-open')) {
                closeHistoryOverlay();
            } else {
                openHistoryOverlay();
            }
        };
    }
    const historyTitleIcon = historyPanel ? historyPanel.querySelector('.feyman-ai-history-title-icon') : null;
    if (historyTitleIcon && historyOverlay) {
        historyTitleIcon.onclick = (e) => {
            e.stopPropagation();
            closeHistoryOverlay();
        };
    }
    if (historyClear) {
        historyClear.onclick = (e) => {
            e.stopPropagation();
            if (!confirm('确定要清空全部会话吗？')) return;
            clearAllAiSessions(() => {
                renderSessionHistory();
            });
        };
    }

    // 模型切换：点击标签展开列表，选活跃项更新标签，点击外部关闭
    if (modelWrap && modelList && modelLabel) {
        modelWrap.onclick = (e) => {
            e.stopPropagation();
            const open = modelWrap.classList.toggle('is-open');
            if (open) {
                const onOutside = (ev) => {
                    if (!modelWrap.contains(ev.target)) {
                        modelWrap.classList.remove('is-open');
                        document.removeEventListener('mousedown', onOutside, true);
                    }
                };
                setTimeout(() => document.addEventListener('mousedown', onOutside, true), 0);
            }
        };
        modelList.querySelectorAll('.feyman-ai-model-item').forEach(item => {
            item.onclick = (e) => {
                e.stopPropagation();
                const model = item.dataset.model;
                const action = item.dataset.action;
                if (action === 'add-apikey') {
                    showToast('添加 APIKEY 功能敬请期待');
                    modelWrap.classList.remove('is-open');
                    return;
                }
                if (model && item.classList.contains('is-active')) {
                    modelLabel.textContent = item.textContent.trim();
                    modelWrap.classList.remove('is-open');
                }
                if (model && item.classList.contains('is-inactive')) {
                    showToast('该模型尚未接入，敬请期待');
                }
            };
        });
    }
    if (historyMask && historyOverlay) {
        historyMask.onclick = (e) => {
            e.stopPropagation();
            closeHistoryOverlay();
        };
    }
    if (historyOverlay) {
        historyOverlay.onclick = (e) => {
            if (!e.target.closest('.feyman-ai-history-mask')) return;
            closeHistoryOverlay();
        };
    }
    if (historyPanel) {
        historyPanel.onclick = (e) => e.stopPropagation();
    }

    // 先测量并定位，再触发显示动效；工具栏小圆点始终靠近选区
    requestAnimationFrame(() => {
        positionAiSidePanel();
        if (toolbar) showToolbar();
        aiSidePanel.style.pointerEvents = 'auto';
        const inp = aiSidePanel.querySelector('.feyman-ai-input');
        if (inp) inp.style.maxHeight = getInputMaxHeightPx() + 'px';
        requestAnimationFrame(() => {
            aiSidePanel.classList.add('feyman-ai-panel-show');
            // 翻译：自动发一条翻译请求，触发 Emoji 加载动画并流式输出译文
            if (options.autoAction === 'translate') {
                setTimeout(() => {
                    const session = ensureAiSession();
                    aiSessionId = session.id;
                    appendAiMessage('user', '翻译');
                    appendSessionMessage(session.id, 'user', '翻译');
                    aiAutoScroll = true;
                    scrollAiResponseToBottom(true);
                    sendBtn.classList.add('is-loading');
                    setSendButtonStreaming(aiSidePanel);
                    const loadingRef = {};
                    const assistantMsg = appendAiLoadingMessage(loadingRef);
                    const requestId = `${Date.now()}_${Math.random().toString(16).slice(2)}`;
                    const translatePrompt = '请将图片中的文字翻译。若原文为中文则翻译成英文，否则翻译成中文。保持排版与呼吸感，仅输出译文。';
                    const contents = buildGeminiContents([{ role: 'user', text: translatePrompt }], aiCurrentImage);
                    aiStreamState = {
                        id: requestId,
                        msgEl: assistantMsg,
                        buffer: '',
                        prompt: '翻译',
                        ratio,
                        displayIndex: 0,
                        isTyping: false,
                        isStreamEnded: false,
                        waiting: true,
                        finalized: false,
                        sessionId: session.id,
                        loadingIntervalId: loadingRef.intervalId || null,
                        typewriterRafId: null
                    };
                    chrome.runtime.sendMessage({ action: "PROCESS_AI_STREAM", contents, requestId });
                    aiHasSentImage = true;
                    markSessionImageSent(session.id);
                }, 50);
            }
            // 提取：OCR 识别图中文字，展示在面板并复制到剪贴板，显示灰底白字提示
            if (options.autoAction === 'extract') {
                const loadingRef = {};
                const loadingMsgEl = appendAiLoadingMessage(loadingRef);
                const extractPrompt = '请识别图片中所有文字，仅输出纯文字，保留换行。不要添加任何解释或标点以外的内容。';
                chrome.runtime.sendMessage({
                    action: "PROCESS_AI_REQUEST",
                    prompt: extractPrompt,
                    image: aiCurrentImage
                }, (response) => {
                    if (!responseBox || !loadingMsgEl || !loadingMsgEl.parentNode) return;
                    if (response && response.success && response.text) {
                        const text = (response.text || '').trim();
                        loadingMsgEl.remove();
                        appendAiMessage('assistant', text);
                        scrollAiResponseToBottom(true);
                        if (typeof updateScrollBubble === 'function') updateScrollBubble();
                        navigator.clipboard.writeText(text).then(() => {
                            showExtractToast('文字已提取并复制');
                        }).catch(() => showToast('复制失败'));
                    } else {
                        loadingMsgEl.remove();
                        appendAiMessage('assistant', '识别失败：' + (response && response.error ? response.error : '请重试'));
                        scrollAiResponseToBottom(true);
                    }
                });
            }
        });
    });
    if (input && options.autoAction !== 'translate' && options.autoAction !== 'extract') setTimeout(() => input.focus(), 0);
    setToolbarCollapsed(true);
    updateFollowerState(lastMouseX, lastMouseY);
    })();
}

function clamp(val, min, max) {
    return Math.min(Math.max(val, min), max);
}

function positionAiSidePanel() {
    if (!aiSidePanel) return;
    const gap = AI_PANEL_GAP;
    const panelRect = aiSidePanel.getBoundingClientRect();
    const panelWidth = panelRect.width || 420;
    const panelHeight = panelRect.height || 720;
    const maxLeft = Math.max(gap, window.innerWidth - panelWidth - gap);
    const maxTop = Math.max(gap, window.innerHeight - panelHeight - gap);

    const rightSpace = window.innerWidth - (rect.realX + rect.realW) - gap;
    const belowSpace = window.innerHeight - (rect.realY + rect.realH) - gap;
    const leftSpace = rect.realX - gap;
    let left, top;
    if (rightSpace >= panelWidth) {
        left = rect.realX + rect.realW + gap;
        top = clamp(rect.realY, gap, maxTop);
    } else if (belowSpace >= panelHeight) {
        left = clamp(rect.realX, gap, maxLeft);
        top = rect.realY + rect.realH + gap;
    } else if (leftSpace >= panelWidth) {
        left = rect.realX - panelWidth - gap;
        top = clamp(rect.realY, gap, maxTop);
    } else {
        left = rect.realX + rect.realW + gap;
        top = rect.realY;
    }
    left = clamp(left, gap, maxLeft);
    top = clamp(top, gap, maxTop);

    aiSidePanel.style.left = left + 'px';
    aiSidePanel.style.top = top + 'px';
}

function freezeSelectionHandles() {
    if (!overlay) return;
    // AI 模式下隐藏选区 8 个控制点
    overlay.querySelectorAll('.feyman-handle').forEach(h => {
        h.style.display = 'none';
    });
}

function showAiPreview(src) {
    if (aiPreview) aiPreview.remove();
    aiPreview = document.createElement('div');
    aiPreview.id = 'feyman-ai-preview';
    aiPreview.innerHTML = `
        <div class="feyman-ai-preview-toolbar">
            <div class="feyman-ai-preview-tools">
                <button class="feyman-ai-tool" data-tool="crop" title="裁剪">${ICONS.crop}</button>
                <button class="feyman-ai-tool" data-tool="text" title="文字 (T)">${ICONS.markText}</button>
                <button class="feyman-ai-tool" data-tool="brush" title="画笔">🎨</button>
            </div>
            <div class="feyman-ai-preview-colors">
                <button class="feyman-ai-color" data-color="#FF7700" title="橙"></button>
                <button class="feyman-ai-color" data-color="#FF3B30" title="红"></button>
                <button class="feyman-ai-color" data-color="#FFFFFF" title="白"></button>
                <button class="feyman-ai-color" data-color="#111111" title="黑"></button>
            </div>
            <div class="feyman-ai-preview-size">
                <input class="feyman-ai-size" type="range" min="1" max="10" value="4" />
            </div>
        </div>
        <img class="feyman-ai-preview-img" src="${src}" alt="AI全屏预览" />
    `;
    const closePreview = () => { if (aiPreview) { aiPreview.remove(); aiPreview = null; } };
    aiPreview.onclick = closePreview;
    const toolbar = aiPreview.querySelector('.feyman-ai-preview-toolbar');
    const img = aiPreview.querySelector('.feyman-ai-preview-img');
    if (toolbar) toolbar.onclick = (e) => e.stopPropagation();
    if (img) img.onclick = () => closePreview();
    aiPreview.querySelectorAll('.feyman-ai-tool').forEach(btn => {
        btn.onclick = (e) => {
            e.stopPropagation();
            // 仅 UI 交互：切换工具选中态
            aiPreview.querySelectorAll('.feyman-ai-tool').forEach(b => b.classList.remove('is-active'));
            btn.classList.add('is-active');
        };
    });
    aiPreview.querySelectorAll('.feyman-ai-color').forEach(btn => {
        btn.onclick = (e) => {
            e.stopPropagation();
            // 仅 UI 交互：切换颜色选中态
            aiPreview.querySelectorAll('.feyman-ai-color').forEach(b => b.classList.remove('is-active'));
            btn.classList.add('is-active');
        };
    });
    // 默认态：选中第一个工具与颜色
    const firstTool = aiPreview.querySelector('.feyman-ai-tool');
    const firstColor = aiPreview.querySelector('.feyman-ai-color');
    if (firstTool) firstTool.classList.add('is-active');
    if (firstColor) firstColor.classList.add('is-active');
    overlay.appendChild(aiPreview);
}

function onViewportChange() {
    if (!feymanActive || !overlay) return;

    const targetParent = document.fullscreenElement || document.body;
    if (overlay.parentNode !== targetParent) {
        targetParent.appendChild(overlay);
    }
    
    if (isRecording && recordingToolbar && recordingToolbar.parentNode !== targetParent) {
        targetParent.appendChild(recordingToolbar);
    }

    if (quoteMode) {
        updateQuoteSelectionFromVideo();
        updateSelectionDOM(true);
        hideQuoteSelectionExtras();
        positionQuoteActionUI();
    } else if (!isConfirmed) {
        rect = { 
            realX: 0, 
            realY: 0, 
            realW: window.innerWidth, 
            realH: window.innerHeight 
        };
    } else {
        if (!isRecording) showToolbar();
        updateSelectionDOM(true);
    }

    if (aiSidePanel) positionAiSidePanel();
    
    updateFollowerState(lastMouseX, lastMouseY);
}

function handleCapture(mode) {
    if (!overlay) return;
    overlay.style.display = 'none';
    let responded = false;
    const restoreOverlay = () => {
        if (overlay) overlay.style.display = 'block';
    };
    const timeoutId = setTimeout(() => {
        if (responded) return;
        responded = true;
        restoreOverlay();
        showToast("截图超时，请重试");
    }, 1500);

    setTimeout(() => {
        chrome.runtime.sendMessage({ action: "CAPTURE_VISIBLE_TAB" }, (dataUrl) => {
            if (responded) return;
            responded = true;
            clearTimeout(timeoutId);
            if (!dataUrl) {
                restoreOverlay();
                alert('截图失败，请重试');
                return;
            }
            cropAndProcess(dataUrl, mode);
        });
    }, 50);
}

// -----------------------------
// v33.33：金句采集（自动吸附视频 -> 字幕变化检测 -> 长图拼接）
// 约束：不修改 Drag/Resize/位置记忆；不修改 v33.30 Emoji loading；不破坏 v33.32 长文截图
// -----------------------------
const QUOTE_MONITOR_RATIO = 0.33;
const QUOTE_APPEND_RATIO = 0.18;
// 与后台截图最小间隔配合，避免触发 MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND
const QUOTE_MONITOR_INTERVAL = 700;
const QUOTE_MIN_APPEND_GAP = 500;
const QUOTE_SIGNATURE_THRESHOLD = 0.02;
const QUOTE_GEMINI_MIN_GAP = 200;

function ensureQuoteSelectionBox() {
    if (!overlay) return;
    if (!selection) {
        selection = document.createElement('div');
        selection.id = 'feyman-selection';
        overlay.appendChild(selection);
    }
    isConfirmed = true;
    selection.classList.add('feyman-confirmed');
    selection.classList.add('feyman-quote-monitoring');
    selection.style.pointerEvents = 'none';
}

function getDisplayedVideoRect(video) {
    if (!video || !video.isConnected) return null;
    const box = video.getBoundingClientRect();
    if (box.width < 8 || box.height < 8) return null;

    const fit = (getComputedStyle(video).objectFit || 'contain').trim();
    const videoW = video.videoWidth || 0;
    const videoH = video.videoHeight || 0;

    let left = box.left;
    let top = box.top;
    let width = box.width;
    let height = box.height;

    // 关键逻辑：默认视频常见为 contain/scale-down，需要按真实显示区域而不是元素外框对齐选区。
    if (videoW > 0 && videoH > 0 && !['fill', 'cover', 'none'].includes(fit)) {
        const scale = fit === 'scale-down'
            ? Math.min(1, Math.min(box.width / videoW, box.height / videoH))
            : Math.min(box.width / videoW, box.height / videoH);
        width = Math.max(1, videoW * scale);
        height = Math.max(1, videoH * scale);
        left = box.left + (box.width - width) / 2;
        top = box.top + (box.height - height) / 2;
    }

    left = clampLongShot(left, 0, window.innerWidth - 1);
    top = clampLongShot(top, 0, window.innerHeight - 1);
    width = Math.max(1, Math.min(width, window.innerWidth - left));
    height = Math.max(1, Math.min(height, window.innerHeight - top));

    return { left, top, width, height };
}

function findBestQuoteVideoTarget() {
    const videos = Array.from(document.querySelectorAll('video'));
    if (!videos.length) return null;

    const scored = videos.map((video) => {
        const rectInfo = getDisplayedVideoRect(video);
        if (!rectInfo) return null;
        const area = rectInfo.width * rectInfo.height;
        const playing = !video.paused && !video.ended && video.readyState >= 2;
        return { video, rectInfo, area, playing };
    }).filter(Boolean).filter(item => item.area > 3200);

    if (!scored.length) return null;

    const playing = scored
        .filter(item => item.playing)
        .sort((a, b) => b.area - a.area);
    if (playing.length) return playing[0].video;

    scored.sort((a, b) => b.area - a.area);
    return scored[0].video;
}

function updateQuoteSelectionFromVideo() {
    if (!quoteMode || !quoteTargetVideo) return false;
    const displayRect = getDisplayedVideoRect(quoteTargetVideo);
    if (!displayRect) return false;

    rect.realX = Math.round(displayRect.left);
    rect.realY = Math.round(displayRect.top);
    rect.realW = Math.round(displayRect.width);
    rect.realH = Math.round(displayRect.height);
    clampRectToViewport();
    return true;
}

function hideQuoteSelectionExtras() {
    if (follower) follower.style.display = 'none';
    if (resInfo) resInfo.style.display = 'none';
    if (overlay) overlay.querySelectorAll('.feyman-handle').forEach(h => h.remove());
}

function createQuoteActionUI() {
    if (quoteActionPanel) quoteActionPanel.remove();

    quoteActionPanel = document.createElement('div');
    quoteActionPanel.id = 'feyman-quote-action-panel';
    quoteActionPanel.innerHTML = `
        <div class="feyman-quote-action-btn" data-action="save" role="button" tabindex="0" title="保存本地">${ICONS.shot}</div>
        <div class="feyman-quote-action-btn" data-action="copy" role="button" tabindex="0" title="复制剪贴板">${ICONS.done}</div>
        <div class="feyman-quote-action-btn" data-action="cancel" role="button" tabindex="0" title="退出">${ICONS.close}</div>
    `;

    quoteActionPanel.querySelectorAll('.feyman-quote-action-btn').forEach(btn => {
        btn.onclick = (e) => {
            e.stopPropagation();
            const action = btn.dataset.action;
            quoteFinish(action);
        };
    });

    (document.fullscreenElement || document.body).appendChild(quoteActionPanel);

    const expand = () => {
        if (!quoteActionPanel) return;
        clearTimeout(quoteActionHideTimer);
        quoteActionPanel.classList.add('is-expanded');
    };
    const collapseLater = () => {
        if (!quoteActionPanel || !quoteActionPanel.classList.contains('is-edge-hidden')) return;
        clearTimeout(quoteActionHideTimer);
        quoteActionHideTimer = setTimeout(() => {
            if (quoteActionPanel) quoteActionPanel.classList.remove('is-expanded');
        }, 180);
    };
    quoteActionPanel.addEventListener('mouseenter', expand);
    quoteActionPanel.addEventListener('mouseleave', collapseLater);

    return quoteActionPanel;
}

function ensureQuoteEdgeHotzone() {
    if (quoteEdgeHotzone) return quoteEdgeHotzone;
    quoteEdgeHotzone = document.createElement('div');
    quoteEdgeHotzone.id = 'feyman-quote-edge-hotzone';
    quoteEdgeHotzone.addEventListener('mouseenter', () => {
        if (quoteActionPanel) {
            clearTimeout(quoteActionHideTimer);
            quoteActionPanel.classList.add('is-expanded');
        }
    });
    quoteEdgeHotzone.addEventListener('mouseleave', () => {
        if (!quoteActionPanel || !quoteActionPanel.classList.contains('is-edge-hidden')) return;
        clearTimeout(quoteActionHideTimer);
        quoteActionHideTimer = setTimeout(() => {
            if (quoteActionPanel) quoteActionPanel.classList.remove('is-expanded');
        }, 180);
    });
    (document.fullscreenElement || document.body).appendChild(quoteEdgeHotzone);
    return quoteEdgeHotzone;
}

function parseQuoteTextFromGeminiResponse(text) {
    return normalizeQuoteText(String(text || '')
        .replace(/^字幕[:：]?\s*/i, '')
        .replace(/^结果[:：]?\s*/i, '')
        .replace(/^无字幕[:：]?\s*/i, '')
        .trim());
}

function ensureQuoteHintUI() {
    if (quoteHintEl) return quoteHintEl;
    quoteHintEl = document.createElement('div');
    quoteHintEl.id = 'feyman-quote-hint';
    quoteHintEl.textContent = '已采集新段落';
    quoteHintEl.style.display = 'none';
    (document.fullscreenElement || document.body).appendChild(quoteHintEl);
    return quoteHintEl;
}

function ensureQuoteCountdownUI() {
    if (quoteCountdownEl) return quoteCountdownEl;
    quoteCountdownEl = document.createElement('div');
    quoteCountdownEl.id = 'feyman-quote-countdown';
    quoteCountdownEl.style.setProperty('position', 'fixed', 'important');
    quoteCountdownEl.style.setProperty('inset', '0', 'important');
    quoteCountdownEl.style.setProperty('display', 'none', 'important');
    quoteCountdownEl.style.setProperty('align-items', 'center', 'important');
    quoteCountdownEl.style.setProperty('justify-content', 'center', 'important');
    quoteCountdownEl.style.setProperty('pointer-events', 'none', 'important');
    quoteCountdownEl.style.setProperty('z-index', '2147483647', 'important');
    quoteCountdownEl.style.setProperty('background', 'transparent', 'important');
    (document.fullscreenElement || document.body || document.documentElement).appendChild(quoteCountdownEl);
    return quoteCountdownEl;
}

function positionQuoteCountdownUI() {
    if (!quoteCountdownEl) return;
    const targetParent = document.fullscreenElement || document.body || document.documentElement;
    if (quoteCountdownEl.parentNode !== targetParent) {
        targetParent.appendChild(quoteCountdownEl);
    }
}

async function runQuoteCountdown(seconds = 3) {
    const countdown = ensureQuoteCountdownUI();
    for (let i = seconds; i >= 1; i--) {
        if (!quoteMode) return false;

        countdown.replaceChildren();

        const bubble = document.createElement('div');
        bubble.style.setProperty('position', 'relative', 'important');
        bubble.style.setProperty('width', '176px', 'important');
        bubble.style.setProperty('height', '176px', 'important');
        bubble.style.setProperty('border-radius', '50%', 'important');
        bubble.style.setProperty('display', 'flex', 'important');
        bubble.style.setProperty('align-items', 'center', 'important');
        bubble.style.setProperty('justify-content', 'center', 'important');
        bubble.style.setProperty('background', 'radial-gradient(circle, rgba(20,20,22,0.82) 0%, rgba(20,20,22,0.62) 68%, rgba(20,20,22,0.32) 100%)', 'important');
        bubble.style.setProperty('backdrop-filter', 'blur(18px)', 'important');
        bubble.style.setProperty('border', '1px solid rgba(255,255,255,0.18)', 'important');
        bubble.style.setProperty('box-shadow', '0 18px 56px rgba(0,0,0,0.42)', 'important');
        bubble.style.setProperty('opacity', '0', 'important');
        bubble.style.setProperty('transform', 'scale(0.82)', 'important');
        bubble.style.setProperty('transition', 'transform 180ms ease, opacity 180ms ease', 'important');
        bubble.style.setProperty('overflow', 'hidden', 'important');

        const ring = document.createElement('div');
        ring.style.setProperty('position', 'absolute', 'important');
        ring.style.setProperty('inset', '10px', 'important');
        ring.style.setProperty('border-radius', '50%', 'important');
        ring.style.setProperty('border', '3px solid rgba(255,255,255,0.24)', 'important');
        ring.style.setProperty('box-shadow', 'inset 0 0 0 1px rgba(255,255,255,0.08), 0 0 24px rgba(255,255,255,0.08)', 'important');

        const num = document.createElement('div');
        num.textContent = String(i);
        num.style.setProperty('position', 'relative', 'important');
        num.style.setProperty('z-index', '1', 'important');
        num.style.setProperty('font-size', '92px', 'important');
        num.style.setProperty('font-weight', '800', 'important');
        num.style.setProperty('line-height', '1', 'important');
        num.style.setProperty('color', '#fff', 'important');
        num.style.setProperty('text-shadow', '0 8px 24px rgba(0,0,0,0.35)', 'important');

        bubble.appendChild(ring);
        bubble.appendChild(num);
        countdown.appendChild(bubble);
        countdown.style.setProperty('display', 'flex', 'important');
        positionQuoteCountdownUI();

        requestAnimationFrame(() => {
            bubble.style.setProperty('opacity', '1', 'important');
            bubble.style.setProperty('transform', 'scale(1)', 'important');
        });

        await sleep(1000);
    }
    if (quoteCountdownEl) quoteCountdownEl.style.setProperty('display', 'none', 'important');
    return !!quoteMode;
}

function positionQuoteActionUI() {
    if (!quoteActionPanel) return;
    const targetParent = document.fullscreenElement || document.body;
    if (quoteActionPanel.parentNode !== targetParent) {
        targetParent.appendChild(quoteActionPanel);
    }
    if (quoteHintEl && quoteHintEl.parentNode !== targetParent) {
        targetParent.appendChild(quoteHintEl);
    }
    const panelRect = quoteActionPanel.getBoundingClientRect();
    const panelW = panelRect.width || 180;
    const panelH = panelRect.height || 56;
    const gap = 12;
    const margin = 8;

    const looksFullscreen = !!document.fullscreenElement || (rect.realW >= window.innerWidth * 0.9 && rect.realH >= window.innerHeight * 0.82);
    let left = looksFullscreen ? 8 : rect.realX + rect.realW / 2 - panelW / 2;
    left = clampLongShot(left, margin, window.innerWidth - panelW - margin);

    let top = looksFullscreen ? 0 : rect.realY + rect.realH + gap;
    if (!looksFullscreen && top + panelH > window.innerHeight - margin) {
        top = rect.realY + 12;
    }
    top = clampLongShot(top, margin, window.innerHeight - panelH - margin);

    quoteActionPanel.style.position = 'fixed';
    quoteActionPanel.style.left = left + 'px';
    quoteActionPanel.style.top = top + 'px';
    quoteActionPanel.style.zIndex = 2147483647;

    quoteActionPanel.classList.toggle('is-edge-hidden', looksFullscreen);
    if (looksFullscreen) {
        quoteActionPanel.classList.remove('is-expanded');
        const hotzone = ensureQuoteEdgeHotzone();
        if (hotzone.parentNode !== targetParent) {
            targetParent.appendChild(hotzone);
        }
        hotzone.style.left = '0px';
        hotzone.style.top = '0px';
        hotzone.style.width = (panelW + 24) + 'px';
        hotzone.style.height = '18px';
        hotzone.style.display = 'block';
    } else if (quoteEdgeHotzone) {
        quoteEdgeHotzone.style.display = 'none';
        quoteActionPanel.classList.remove('is-edge-hidden');
        quoteActionPanel.classList.remove('is-expanded');
    }

    if (quoteHintEl) positionQuoteHintUI();
}

function positionQuoteHintUI() {
    if (!quoteHintEl || !quoteActionPanel) return;
    const hintRect = quoteHintEl.getBoundingClientRect();
    const actionRect = quoteActionPanel.getBoundingClientRect();
    const hintW = hintRect.width || 120;
    const hintH = hintRect.height || 28;

    let left = actionRect.left + (actionRect.width - hintW) / 2;
    let top = actionRect.top - hintH - 8;
    left = clampLongShot(left, 8, window.innerWidth - hintW - 8);
    top = clampLongShot(top, 8, window.innerHeight - hintH - 8);

    quoteHintEl.style.left = left + 'px';
    quoteHintEl.style.top = top + 'px';
}

function flashQuoteHint(text) {
    const hint = ensureQuoteHintUI();
    hint.textContent = text || '已采集新段落';
    hint.classList.remove('is-visible');
    positionQuoteHintUI();
    void hint.offsetWidth;
    hint.classList.add('is-visible');
    hint.style.display = 'block';
    clearTimeout(hint._timer);
    hint._timer = setTimeout(() => {
        if (!quoteHintEl) return;
        quoteHintEl.classList.remove('is-visible');
        quoteHintEl.style.display = 'none';
    }, 900);
}

let quoteProgressOverlay = null;

function showQuoteProgressUI() {
    if (quoteProgressOverlay) quoteProgressOverlay.remove();
    const el = document.createElement('div');
    el.id = 'feyman-quote-progress';
    const s = el.style;
    s.setProperty('position', 'fixed', 'important');
    s.setProperty('inset', '0', 'important');
    s.setProperty('z-index', '2147483647', 'important');
    s.setProperty('display', 'flex', 'important');
    s.setProperty('align-items', 'center', 'important');
    s.setProperty('justify-content', 'center', 'important');
    s.setProperty('background', 'rgba(0,0,0,0.52)', 'important');
    s.setProperty('pointer-events', 'all', 'important');

    const card = document.createElement('div');
    const cs = card.style;
    cs.cssText = 'background:#fff;border-radius:16px;padding:32px 48px;min-width:300px;text-align:center;box-shadow:0 8px 32px rgba(0,0,0,0.18);font-family:system-ui,-apple-system,sans-serif;';

    const status = document.createElement('div');
    status.id = 'feyman-qp-status';
    status.style.cssText = 'font-size:15px;color:#555;margin-bottom:16px;';
    status.textContent = '正在整理采集内容…';

    const track = document.createElement('div');
    track.style.cssText = 'position:relative;height:10px;background:#e8e8e8;border-radius:5px;overflow:hidden;';

    const bar = document.createElement('div');
    bar.id = 'feyman-qp-bar';
    bar.style.cssText = 'height:100%;width:0%;background:linear-gradient(90deg,#4CAF50,#66BB6A);border-radius:5px;transition:width 0.25s ease;';

    track.appendChild(bar);

    const pctEl = document.createElement('div');
    pctEl.id = 'feyman-qp-pct';
    pctEl.style.cssText = 'font-size:24px;font-weight:700;color:#4CAF50;margin-top:14px;';
    pctEl.textContent = '0%';

    card.appendChild(status);
    card.appendChild(track);
    card.appendChild(pctEl);
    el.appendChild(card);
    // 关键修复：全屏模式下只有 fullscreenElement 的子元素可见
    (document.fullscreenElement || document.documentElement).appendChild(el);
    quoteProgressOverlay = el;
}

function updateQuoteProgress(pct, statusText) {
    if (!quoteProgressOverlay) return;
    const bar = document.getElementById('feyman-qp-bar');
    const pctEl = document.getElementById('feyman-qp-pct');
    const statusEl = document.getElementById('feyman-qp-status');
    const clamped = Math.min(100, Math.max(0, Math.round(pct)));
    if (bar) bar.style.width = clamped + '%';
    if (pctEl) pctEl.textContent = clamped + '%';
    if (statusText && statusEl) statusEl.textContent = statusText;
}

function removeQuoteProgressUI() {
    if (quoteProgressOverlay) {
        quoteProgressOverlay.remove();
        quoteProgressOverlay = null;
    }
}

function getQuoteSignatureFromCanvas(canvas) {
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    const cols = 24;
    const rows = 12;
    const data = ctx.getImageData(0, 0, w, h).data;
    const samples = [];

    for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
            const sx = Math.min(w - 1, Math.max(0, Math.round((x + 0.5) * w / cols)));
            const sy = Math.min(h - 1, Math.max(0, Math.round((y + 0.5) * h / rows)));
            const idx = (sy * w + sx) * 4;
            const r = data[idx];
            const g = data[idx + 1];
            const b = data[idx + 2];
            const a = data[idx + 3] / 255;
            const lum = Math.round((0.299 * r + 0.587 * g + 0.114 * b) * a);
            samples.push(lum);
        }
    }
    return samples;
}

function getQuoteSignatureDistance(current, previous) {
    if (!current || !previous || !current.length || !previous.length) return 1;
    const len = Math.min(current.length, previous.length);
    let diff = 0;
    for (let i = 0; i < len; i++) {
        diff += Math.abs(current[i] - previous[i]);
    }
    return diff / (len * 255);
}

function normalizeQuoteText(text) {
    return String(text || '')
        .replace(/\s+/g, '')
        .replace(/[|｜]/g, '')
        .trim();
}

function levenshteinDistance(a, b) {
    const m = a.length;
    const n = b.length;
    const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
    for (let i = 0; i <= m; i++) dp[i][0] = i;
    for (let j = 0; j <= n; j++) dp[0][j] = j;
    for (let i = 1; i <= m; i++) {
        for (let j = 1; j <= n; j++) {
            const cost = a[i - 1] === b[j - 1] ? 0 : 1;
            dp[i][j] = Math.min(
                dp[i - 1][j] + 1,
                dp[i][j - 1] + 1,
                dp[i - 1][j - 1] + cost
            );
        }
    }
    return dp[m][n];
}

function getQuoteTextSimilarity(a, b) {
    const aa = normalizeQuoteText(a);
    const bb = normalizeQuoteText(b);
    if (!aa || !bb) return 0;
    if (aa === bb) return 1;
    const maxLen = Math.max(aa.length, bb.length);
    if (!maxLen) return 0;
    const dist = levenshteinDistance(aa, bb);
    return Math.max(0, 1 - dist / maxLen);
}

function isQuoteTextMeaningfullyNew(text) {
    const normalized = normalizeQuoteText(text);
    if (normalized.length < 2) return false;
    if (quoteLastAcceptedText) {
        const prev = normalizeQuoteText(quoteLastAcceptedText);
        if (normalized === prev) return false;
        // 只拦截“非常接近”的重复文本，避免因为 OCR 截断/漏字把新句误判成旧句。
        if (getQuoteTextSimilarity(normalized, prev) > 0.94) {
            return false;
        }
    }
    for (const recent of quoteRecentTexts) {
        if (getQuoteTextSimilarity(normalized, recent) > 0.97) {
            return false;
        }
    }
    return true;
}

async function extractQuoteTextFromCanvas(canvas) {
    if (!canvas || typeof TextDetector === 'undefined') return '';
    try {
        const detector = new TextDetector();
        const blocks = await detector.detect(canvas);
        if (!blocks || !blocks.length) return '';
        const lines = blocks.map(block => {
            const pts = block.cornerPoints || [];
            const top = pts.length ? Math.min(...pts.map(p => p.y)) : 0;
            const left = pts.length ? Math.min(...pts.map(p => p.x)) : 0;
            return { text: normalizeQuoteText(block.rawValue || ''), top, left };
        }).filter(item => item.text);

        lines.sort((a, b) => {
            if (Math.abs(a.top - b.top) > 6) return a.top - b.top;
            return a.left - b.left;
        });

        return normalizeQuoteText(lines.map(item => item.text).join(''));
    } catch (err) {
        return '';
    }
}

async function extractQuoteTextViaGemini(canvas) {
    if (!canvas || quoteGeminiInFlight) return '';
    const now = Date.now();
    if (now - quoteLastGeminiAt < QUOTE_GEMINI_MIN_GAP) return '';

    quoteGeminiInFlight = true;
    quoteLastGeminiAt = now;
    try {
        const image = canvas.toDataURL('image/jpeg', 0.86);
        const prompt = '请识别这张视频字幕截图中的当前一句字幕。只输出字幕纯文本，不要解释，不要加引号；如果没有清晰可读字幕，只输出“无字幕”。优先识别中文对白本身，忽略阴影、描边、播放器图标。';
        const response = await new Promise((resolve) => {
            chrome.runtime.sendMessage({
                action: "PROCESS_AI_REQUEST",
                prompt,
                image
            }, (res) => resolve(res || null));
        });
        if (!response || !response.success) return '';
        const parsed = parseQuoteTextFromGeminiResponse(response.text || '');
        if (!parsed || parsed === '无字幕') return '';
        return parsed;
    } catch (err) {
        return '';
    } finally {
        quoteGeminiInFlight = false;
    }
}

// ---- 金句采集：用户手动框选字幕区域 ----

function createQuoteSetupPanel() {
    if (quoteSetupPanel) quoteSetupPanel.remove();

    quoteSetupPanel = document.createElement('div');
    quoteSetupPanel.id = 'feyman-quote-setup-panel';
    const ps = quoteSetupPanel.style;
    ps.cssText = 'position:fixed;z-index:2147483647;display:flex;align-items:center;gap:8px;padding:8px 14px;background:rgba(30,30,34,0.92);border-radius:10px;backdrop-filter:blur(16px);border:1px solid rgba(255,255,255,0.12);box-shadow:0 6px 24px rgba(0,0,0,0.45);font-family:system-ui,-apple-system,sans-serif;';

    const hintText = document.createElement('span');
    hintText.textContent = '框选字幕区域';
    hintText.style.cssText = 'color:rgba(255,255,255,0.7);font-size:13px;margin-right:4px;white-space:nowrap;';

    const startBtn = document.createElement('div');
    startBtn.textContent = '▶ 开始采集';
    startBtn.style.cssText = 'cursor:pointer;padding:6px 18px;background:#FF7700;color:#fff;border-radius:6px;font-size:14px;font-weight:600;white-space:nowrap;user-select:none;transition:background 0.15s;';
    startBtn.onmouseenter = () => { startBtn.style.background = '#ff8c26'; };
    startBtn.onmouseleave = () => { startBtn.style.background = '#FF7700'; };
    startBtn.onclick = (e) => { e.stopPropagation(); confirmQuoteSubtitleSelection(); };

    const cancelBtn = document.createElement('div');
    cancelBtn.textContent = '✕ 取消';
    cancelBtn.style.cssText = 'cursor:pointer;padding:6px 14px;background:rgba(255,255,255,0.1);color:rgba(255,255,255,0.8);border-radius:6px;font-size:13px;white-space:nowrap;user-select:none;transition:background 0.15s;';
    cancelBtn.onmouseenter = () => { cancelBtn.style.background = 'rgba(255,255,255,0.18)'; };
    cancelBtn.onmouseleave = () => { cancelBtn.style.background = 'rgba(255,255,255,0.1)'; };
    cancelBtn.onclick = (e) => { e.stopPropagation(); cancelQuoteSetup(); };

    quoteSetupPanel.appendChild(hintText);
    quoteSetupPanel.appendChild(startBtn);
    quoteSetupPanel.appendChild(cancelBtn);
    (document.fullscreenElement || overlay || document.body).appendChild(quoteSetupPanel);
    positionQuoteSetupPanel();
}

function positionQuoteSetupPanel() {
    if (!quoteSetupPanel) return;
    const panelW = quoteSetupPanel.offsetWidth || 260;
    const panelH = quoteSetupPanel.offsetHeight || 44;
    const gap = 10;

    let left = rect.realX + rect.realW / 2 - panelW / 2;
    left = Math.max(gap, Math.min(left, window.innerWidth - panelW - gap));

    let top = rect.realY + rect.realH + gap;
    if (top + panelH > window.innerHeight - gap) {
        top = rect.realY - panelH - gap;
    }
    top = Math.max(gap, Math.min(top, window.innerHeight - panelH - gap));

    quoteSetupPanel.style.left = left + 'px';
    quoteSetupPanel.style.top = top + 'px';
}

async function confirmQuoteSubtitleSelection() {
    if (!quoteTargetVideo || !quoteSetupPhase) return;

    // 保存用户框选的字幕区域（屏幕坐标）
    quoteSubtitleRect = { x: rect.realX, y: rect.realY, w: rect.realW, h: rect.realH };

    // 移除框选确认面板
    if (quoteSetupPanel) { quoteSetupPanel.remove(); quoteSetupPanel = null; }
    quoteSetupPhase = false;

    // 正式进入采集模式
    quoteMode = true;
    quoteStopRequested = false;
    quoteRestoreState = {
        overlayPointerEvents: overlay ? overlay.style.pointerEvents : '',
        targetMuted: quoteTargetVideo.muted
    };

    // 将选区复位到整个视频区域（用于 overlay 镂空/遮罩效果）
    if (updateQuoteSelectionFromVideo()) {
        updateSelectionDOM(true);
    }

    // 进入监测态：隐藏 handles、尺寸信息、光标跟随
    ensureQuoteSelectionBox();
    hideQuoteSelectionExtras();
    if (overlay) overlay.style.pointerEvents = 'auto';

    createQuoteActionUI();
    ensureQuoteHintUI();
    ensureQuoteCountdownUI();
    positionQuoteActionUI();
    positionQuoteCountdownUI();

    const countdownOk = await runQuoteCountdown(3);
    if (!countdownOk) return;

    try {
        quoteTargetVideo.muted = false;
        await quoteTargetVideo.play().catch(() => {});
    } catch (err) {
        console.warn('Quote autoplay blocked:', err);
    }

    showToast('采集已开始');

    try {
        await enqueueQuoteCapture(true);
    } catch (err) {
        console.error('Quote first frame failed:', err);
    }

    scheduleQuoteMonitorLoop();
}

function cancelQuoteSetup() {
    quoteSetupPhase = false;
    quoteTargetVideo = null;
    quoteSubtitleRect = null;
    if (quoteSetupPanel) { quoteSetupPanel.remove(); quoteSetupPanel = null; }
    showToolbar();
}

function appendQuoteFrame(frameCanvas, sliceCanvas, signature, acceptedText, isFirstFrame) {
    if (!frameCanvas || !sliceCanvas) return;

    if (!quoteOutputCanvas || !quoteOutputCtx || isFirstFrame) {
        quoteOutputCanvas = document.createElement('canvas');
        quoteOutputCanvas.width = frameCanvas.width;
        quoteOutputCanvas.height = frameCanvas.height;
        quoteOutputCtx = quoteOutputCanvas.getContext('2d');
        quoteOutputCtx.drawImage(frameCanvas, 0, 0);
        quoteFrameCount = 1;
    } else {
        const targetW = quoteOutputCanvas.width;
        const addH = Math.max(1, Math.round(sliceCanvas.height * targetW / Math.max(1, sliceCanvas.width)));
        const nextCanvas = document.createElement('canvas');
        nextCanvas.width = targetW;
        nextCanvas.height = quoteOutputCanvas.height + addH;
        const nextCtx = nextCanvas.getContext('2d');
        nextCtx.drawImage(quoteOutputCanvas, 0, 0);
        nextCtx.drawImage(sliceCanvas, 0, quoteOutputCanvas.height, targetW, addH);
        quoteOutputCanvas = nextCanvas;
        quoteOutputCtx = nextCtx;
        quoteFrameCount += 1;
    }

    quoteLastAcceptedSignature = signature;
    quoteLastAcceptedText = normalizeQuoteText(acceptedText || '');
    if (quoteLastAcceptedText) {
        quoteRecentTexts.unshift(quoteLastAcceptedText);
        quoteRecentTexts = quoteRecentTexts.slice(0, 8);
    }
    quoteLastAppendAt = Date.now();
}

async function captureQuoteVisibleFramePacket(appendFullFrame) {
    if (!quoteMode || !quoteTargetVideo) return null;
    const displayRect = getDisplayedVideoRect(quoteTargetVideo);
    if (!displayRect) {
        showToast('未找到可采集的视频区域');
        quoteFinish('cancel');
        return null;
    }

    const previousActionDisplay = quoteActionPanel ? quoteActionPanel.style.display : '';
    const previousHintDisplay = quoteHintEl ? quoteHintEl.style.display : '';

    quoteIsCapturing = true;
    try {
        if (quoteActionPanel) quoteActionPanel.style.display = 'none';
        if (quoteHintEl) quoteHintEl.style.display = 'none';

        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));

        const dataUrl = await captureVisibleTabDataUrl();
        if (!dataUrl) throw new Error('CAPTURE_VISIBLE_TAB 返回空数据');
        const bmp = await decodeDataUrlToBitmap(dataUrl);

        const dpr = window.devicePixelRatio || 1;
        const insetPx = Math.max(1, Math.round(4 * dpr));
        const rawX = Math.max(0, Math.round(displayRect.left * dpr));
        const rawY = Math.max(0, Math.round(displayRect.top * dpr));
        const rawW = Math.max(1, Math.round(displayRect.width * dpr));
        const rawH = Math.max(1, Math.round(displayRect.height * dpr));
        const sx = rawX + insetPx;
        const sy = rawY + insetPx;
        const sw = Math.max(1, rawW - insetPx * 2);
        const sh = Math.max(1, rawH - insetPx * 2);

        const frameCanvas = document.createElement('canvas');
        frameCanvas.width = sw;
        frameCanvas.height = sh;
        const frameCtx = frameCanvas.getContext('2d');
        frameCtx.drawImage(bmp, sx, sy, sw, sh, 0, 0, sw, sh);

        // 用户手动框选的字幕区域：同时用于监测变化和拼接输出（与初版手动框选逻辑一致）
        const subRect = quoteSubtitleRect;
        let subtitleCanvas;
        if (subRect) {
            const subX = Math.max(0, Math.round(subRect.x * dpr));
            const subY = Math.max(0, Math.round(subRect.y * dpr));
            const subW = Math.max(1, Math.round(subRect.w * dpr));
            const subH = Math.max(1, Math.round(subRect.h * dpr));
            subtitleCanvas = document.createElement('canvas');
            subtitleCanvas.width = subW;
            subtitleCanvas.height = subH;
            const subCtx = subtitleCanvas.getContext('2d');
            subCtx.drawImage(bmp, subX, subY, subW, subH, 0, 0, subW, subH);
        } else {
            const fallbackH = Math.max(1, Math.round(sh * QUOTE_APPEND_RATIO));
            subtitleCanvas = document.createElement('canvas');
            subtitleCanvas.width = sw;
            subtitleCanvas.height = fallbackH;
            const fbCtx = subtitleCanvas.getContext('2d');
            fbCtx.drawImage(frameCanvas, 0, sh - fallbackH, sw, fallbackH, 0, 0, sw, fallbackH);
        }
        const signature = getQuoteSignatureFromCanvas(subtitleCanvas);
        return {
            appendFullFrame: !!appendFullFrame,
            frameCanvas,
            appendSliceCanvas: subtitleCanvas,
            monitorCanvas: subtitleCanvas,
            signature,
            capturedAt: Date.now()
        };
    } finally {
        if (quoteActionPanel) quoteActionPanel.style.display = previousActionDisplay || 'flex';
        if (quoteHintEl) quoteHintEl.style.display = previousHintDisplay || 'none';
        hideQuoteSelectionExtras();
        quoteIsCapturing = false;
    }
}

async function processQuoteFrameQueue() {
    if (quoteIsProcessingQueue) return;
    quoteIsProcessingQueue = true;
    try {
        while ((quoteMode || quoteStopRequested) && quoteFrameQueue.length) {
            const packet = quoteFrameQueue.shift();
            if (!packet) continue;

            if (!packet.appendFullFrame) {
                const distFromAccepted = getQuoteSignatureDistance(packet.signature, quoteLastAcceptedSignature);
                if (distFromAccepted < QUOTE_SIGNATURE_THRESHOLD) {
                    continue;
                }
            }

            let detectedText = await extractQuoteTextFromCanvas(packet.monitorCanvas);
            if (!detectedText) {
                detectedText = await extractQuoteTextViaGemini(packet.monitorCanvas);
            }

            const hasDetectedText = normalizeQuoteText(detectedText).length >= 2;
            const textAccepted = hasDetectedText && isQuoteTextMeaningfullyNew(detectedText);

            if (packet.appendFullFrame || textAccepted) {
                appendQuoteFrame(packet.frameCanvas, packet.appendSliceCanvas, packet.signature, detectedText, packet.appendFullFrame);
                flashQuoteHint('已采集新段落');
            }
        }
    } finally {
        quoteIsProcessingQueue = false;
    }
}

async function enqueueQuoteCapture(appendFullFrame) {
    if (!quoteMode || quoteStopRequested) return;
    if (quoteIsCapturing) {
        quoteNeedsCatchupCapture = true;
        return;
    }
    const packet = await captureQuoteVisibleFramePacket(appendFullFrame);
    if (packet) {
        quoteFrameQueue.push(packet);
        processQuoteFrameQueue().catch(err => console.error('Quote queue process error:', err));
    }
    if (quoteMode && quoteNeedsCatchupCapture) {
        quoteNeedsCatchupCapture = false;
        scheduleQuoteMonitorLoop(0);
    }
}

async function waitForQuoteQueueDrain(timeoutMs, onProgress) {
    const initialCount = quoteFrameQueue.length + (quoteIsProcessingQueue ? 1 : 0) + (quoteIsCapturing ? 1 : 0);
    const deadline = Date.now() + (timeoutMs || 30000);
    while (Date.now() < deadline) {
        const remaining = quoteFrameQueue.length + (quoteIsProcessingQueue ? 1 : 0);
        const busy = quoteIsCapturing || quoteIsProcessingQueue || quoteFrameQueue.length > 0 || quoteGeminiInFlight;
        if (onProgress && initialCount > 0) {
            const done = Math.max(0, initialCount - remaining);
            onProgress(Math.round(done / initialCount * 85));
        }
        if (!busy) { if (onProgress) onProgress(85); return true; }
        await sleep(80);
    }
    if (quoteFrameQueue.length > 0 && !quoteIsProcessingQueue) {
        await processQuoteFrameQueue();
    }
    if (onProgress) onProgress(85);
    return quoteFrameQueue.length === 0 && !quoteIsProcessingQueue;
}

function scheduleQuoteMonitorLoop(delay = QUOTE_MONITOR_INTERVAL) {
    if (quoteMonitorTimer) clearTimeout(quoteMonitorTimer);
    if (!quoteMode || quoteStopRequested) return;

    quoteMonitorTimer = setTimeout(async () => {
        if (!quoteMode) return;
        if (!quoteTargetVideo || !quoteTargetVideo.isConnected) {
            showToast('视频已不可用，已停止采集');
            quoteFinish('cancel');
            return;
        }
        if (quoteIsCapturing) {
            // 当前识别/拼接仍在进行：标记“完成后立刻补抓一帧”，避免因为后台耗时导致漏句。
            quoteNeedsCatchupCapture = true;
            scheduleQuoteMonitorLoop(QUOTE_MONITOR_INTERVAL);
            return;
        }

        try {
            await enqueueQuoteCapture(false);
        } catch (err) {
            console.error('Quote capture error:', err);
        } finally {
            scheduleQuoteMonitorLoop(QUOTE_MONITOR_INTERVAL);
        }
    }, delay);
}

function cleanupQuoteParagraphCapture() {
    const restoreState = quoteRestoreState;
    const targetVideo = quoteTargetVideo;

    if (quoteMonitorTimer) {
        clearTimeout(quoteMonitorTimer);
        quoteMonitorTimer = null;
    }

    quoteMode = false;
    quoteSetupPhase = false;
    quoteSubtitleRect = null;
    quoteIsCapturing = false;
    quoteTargetVideo = null;
    quoteLastAcceptedSignature = null;
    quoteLastAcceptedText = '';
    quoteRecentTexts = [];
    quoteLastGeminiAt = 0;
    quoteGeminiInFlight = false;
    quoteNeedsCatchupCapture = false;
    quoteStopRequested = false;
    quoteFrameQueue = [];
    quoteIsProcessingQueue = false;
    quoteFrameCount = 0;
    quoteLastAppendAt = 0;
    quoteOutputCanvas = null;
    quoteOutputCtx = null;

    if (quoteSetupPanel) {
        quoteSetupPanel.remove();
        quoteSetupPanel = null;
    }
    if (quoteActionPanel) {
        quoteActionPanel.remove();
        quoteActionPanel = null;
    }
    if (quoteCountdownEl) {
        quoteCountdownEl.remove();
        quoteCountdownEl = null;
    }
    if (quoteHintEl) {
        clearTimeout(quoteHintEl._timer);
        quoteHintEl.remove();
        quoteHintEl = null;
    }
    if (quoteEdgeHotzone) {
        quoteEdgeHotzone.remove();
        quoteEdgeHotzone = null;
    }
    if (quoteActionHideTimer) {
        clearTimeout(quoteActionHideTimer);
        quoteActionHideTimer = null;
    }
    removeQuoteProgressUI();
    if (selection) {
        selection.classList.remove('feyman-quote-monitoring');
        selection.style.pointerEvents = '';
    }

    if (overlay && restoreState) {
        overlay.style.pointerEvents = restoreState.overlayPointerEvents || '';
    }
    if (targetVideo && targetVideo.isConnected && restoreState) {
        targetVideo.muted = !!restoreState.targetMuted;
        targetVideo.pause();
    }

    quoteTargetVideo = null;
    quoteRestoreState = null;
}

async function quoteFinish(action) {
    const act = action === 'save' || action === 'copy' || action === 'cancel' ? action : 'cancel';
    quoteStopRequested = true;
    if (quoteMonitorTimer) {
        clearTimeout(quoteMonitorTimer);
        quoteMonitorTimer = null;
    }
    if (quoteTargetVideo && quoteTargetVideo.isConnected) {
        try { quoteTargetVideo.pause(); } catch (err) {}
    }

    if (quoteActionPanel) {
        quoteActionPanel.style.pointerEvents = 'none';
        quoteActionPanel.style.opacity = '0.5';
    }

    if (act === 'cancel') {
        cleanupQuoteParagraphCapture();
        cleanup();
        return;
    }

    showQuoteProgressUI();
    updateQuoteProgress(0, '正在整理采集内容...');

    if (act !== 'cancel') {
        // 关键逻辑：导出前先等队列里的截图/OCR/拼接尽量处理完，避免“明明采了多句，最后只导出前几句”。
        // 超时从 30s 提升到 60s，配合签名比对优化后队列处理更快，能覆盖绝大多数录制场景
        await waitForQuoteQueueDrain(60000, function(pct) { updateQuoteProgress(pct, '正在处理剩余帧...'); });
        let extraWait = 0;
        while (quoteIsProcessingQueue && extraWait < 20000) {
            await sleep(80);
            extraWait += 80;
        }
    }
    updateQuoteProgress(88, '正在生成图片...');
    const output = quoteOutputCanvas;

    cleanupQuoteParagraphCapture();

    if (!output) {
        removeQuoteProgressUI();
        showToast('暂无可导出的段落内容');
        cleanup();
        return;
    }

    if (act === 'save') {
        updateQuoteProgress(92, '正在导出文件...');
        try {
            const now = new Date();
            const pad2 = n => String(n).padStart(2, '0');
            const timeStr = now.getFullYear() + pad2(now.getMonth()+1) + pad2(now.getDate()) + '_' + pad2(now.getHours()) + pad2(now.getMinutes()) + pad2(now.getSeconds());
            const fileName = 'Feyman_GoldenParagraph_' + timeStr + '.png';

            // 关键修复：用 toBlob + createObjectURL 替代 toDataURL，
            // 避免大 Canvas 导出时 data URL 超长导致下载失败或截断
            await new Promise((resolve) => {
                output.toBlob((blob) => {
                    if (!blob || blob.size === 0) {
                        const url = output.toDataURL('image/png');
                        const a = document.createElement('a');
                        a.download = fileName;
                        a.href = url;
                        a.click();
                        resolve();
                        return;
                    }
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.download = fileName;
                    a.href = url;
                    a.click();
                    setTimeout(() => URL.revokeObjectURL(url), 5000);
                    resolve();
                }, 'image/png');
            });
            updateQuoteProgress(100, '保存完成!');
            await sleep(600);
        } catch (saveErr) {
            console.error('Quote save error:', saveErr);
            showToast('保存失败，请重试');
        } finally {
            removeQuoteProgressUI();
            cleanup();
        }
        return;
    }

    updateQuoteProgress(92, '正在复制到剪贴板...');
    try {
        const blob = await new Promise(resolve => output.toBlob(resolve, 'image/png'));
        if (!blob) throw new Error('导出 Blob 失败');
        updateQuoteProgress(96);
        await writeBlobToClipboard(blob);
        updateQuoteProgress(100, '已复制到剪贴板!');
        await sleep(600);
    } catch (err) {
        console.error('Quote copy failed:', err);
        showToast('复制失败，请重试');
    } finally {
        removeQuoteProgressUI();
        cleanup();
    }
}

async function handleQuoteParagraphCapture() {
    if (!overlay || quoteMode || longShotMode || quoteSetupPhase) return;

    const targetVideo = findBestQuoteVideoTarget();
    if (!targetVideo) {
        showToast('未检测到可用视频');
        return;
    }

    quoteTargetVideo = targetVideo;
    quoteSetupPhase = true;

    const displayRect = getDisplayedVideoRect(targetVideo);
    if (!displayRect) {
        quoteSetupPhase = false;
        quoteTargetVideo = null;
        showToast('视频区域识别失败');
        return;
    }

    const suggestH = Math.round(displayRect.height * 0.20);
    rect.realX = Math.round(displayRect.left);
    rect.realY = Math.round(displayRect.top + displayRect.height - suggestH);
    rect.realW = Math.round(displayRect.width);
    rect.realH = suggestH;
    clampRectToViewport();

    updateSelectionDOM(true);
    createHandles();

    if (follower) follower.style.display = 'none';
    if (toolbar) { toolbar.remove(); toolbar = null; }
    if (markToolbar) { markToolbar.remove(); markToolbar = null; markActive = false; markSelected = null; }
    removeMarkLayerFromDom();

    createQuoteSetupPanel();
}

/*
function _dead() { try {
        // 倒计时结束后才开始播放视频，避免用户误以为点击后只是“延迟响应”。
        targetVideo.muted = false;
        await targetVideo.play().catch(() => {});
    } catch (err) {
        console.warn('Quote autoplay blocked:', err);
    }

    showToast('采集已开始');

    try {
        await enqueueQuoteCapture(true);
    } catch (err) {
        console.error('Quote first frame failed:', err);
        showToast('首帧采集失败，请重试');
        quoteFinish('cancel');
        return;
    }

    scheduleQuoteMonitorLoop();
}
*/

// -----------------------------
// v33.32：长文截图（滚动 -> captureVisibleTab -> Canvas 拼接）
// 约束：不修改 Drag/Resize/位置记忆；不修改 v33.30 Emoji loading 逻辑（仅复用同一 loading.webm 资源）
// -----------------------------
let longShotLoadingLayer = null;

function ensureLongShotLoadingLayer() {
    if (longShotLoadingLayer && longShotLoadingLayer.parentNode) return longShotLoadingLayer;

    const layer = document.createElement('div');
    layer.id = 'feyman-longshot-loading';
    Object.assign(layer.style, {
        position: 'fixed',
        left: '0px',
        top: '0px',
        zIndex: 2147483647,
        display: 'none',
        width: '140px',
        height: '140px',
        alignItems: 'center',
        justifyContent: 'center',
        pointerEvents: 'none'
    });

    const wrap = document.createElement('div');
    Object.assign(wrap.style, {
        width: '140px',
        height: '140px',
        borderRadius: '16px',
        background: 'rgba(20, 20, 22, 0.75)',
        border: '1px solid rgba(255,255,255,0.14)',
        backdropFilter: 'blur(12px)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '10px',
        boxShadow: '0 16px 60px rgba(0,0,0,0.55)'
    });

    const video = document.createElement('video');
    video.className = 'feyman-ai-loading-video'; // 复用现有样式（不改逻辑）
    video.src = (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getURL)
        ? chrome.runtime.getURL('assets/loading.webm')
        : '';
    video.autoplay = true;
    video.loop = true;
    video.muted = true;
    video.playsInline = true;
    video.setAttribute('aria-hidden', 'true');
    Object.assign(video.style, { width: '72px', height: '72px' });

    const text = document.createElement('div');
    text.textContent = '正在长文截图…';
    Object.assign(text.style, {
        color: 'rgba(255,255,255,0.92)',
        fontSize: '12px',
        letterSpacing: '0.5px'
    });

    wrap.appendChild(video);
    wrap.appendChild(text);
    layer.appendChild(wrap);
    (document.fullscreenElement || document.body || document.documentElement).appendChild(layer);
    longShotLoadingLayer = layer;
    return layer;
}

function positionLongShotLoadingUI() {
    if (!longShotLoadingLayer) return;
    // 关键逻辑：loading 指示器必须在选框矩形的“外侧”，避免落入选框区域。
    const selLeft = rect.realX;
    const selRight = rect.realX + rect.realW;
    const size = 140;
    const margin = 12;

    // 优先摆到选框右侧
    let left = selRight + margin;
    if (left + size > window.innerWidth - 8) {
        // 放不下就摆到选框左侧
        left = selLeft - size - margin;
        if (left < 8) {
            // 两侧都放不下：直接隐藏（确保不出现在选框内）
            longShotLoadingLayer.style.display = 'none';
            return;
        }
    }

    let top = rect.realY;
    if (top + size > window.innerHeight - 8) top = window.innerHeight - size - 8;
    if (top < 8) top = 8;

    longShotLoadingLayer.style.left = left + 'px';
    longShotLoadingLayer.style.top = top + 'px';
}

function setLongShotLoadingVisible(visible) {
    if (!visible) {
        // 关键逻辑：不创建/不复活 loading，仅隐藏。
        if (longShotLoadingLayer) longShotLoadingLayer.style.display = 'none';
        return;
    }
    const layer = ensureLongShotLoadingLayer();
    layer.style.display = 'flex';
    positionLongShotLoadingUI();
}

function sleep(ms) {
    return new Promise(r => setTimeout(r, ms));
}

async function captureVisibleTabDataUrl() {
    return await new Promise(resolve => {
        try {
            chrome.runtime.sendMessage({ action: "CAPTURE_VISIBLE_TAB" }, (dataUrl) => {
                if (chrome.runtime.lastError) {
                    console.warn("CAPTURE_VISIBLE_TAB:", chrome.runtime.lastError.message);
                    resolve(null);
                    return;
                }
                resolve(dataUrl || null);
            });
        } catch (e) {
            resolve(null);
        }
    });
}

async function decodeDataUrlToBitmap(dataUrl) {
    // 关键逻辑：用 fetch(dataUrl) 取 Blob，优先 createImageBitmap，提高性能与稳定性
    const resp = await fetch(dataUrl);
    const blob = await resp.blob();
    return await loadBitmapFromBlob(blob); // 复用现有解码/回退逻辑
}

function getPageMetricsForLongShot() {
    const de = document.documentElement;
    const body = document.body;
    const scrollHeight = Math.max(
        de ? de.scrollHeight : 0,
        body ? body.scrollHeight : 0
    );
    const scrollWidth = Math.max(
        de ? de.scrollWidth : 0,
        body ? body.scrollWidth : 0
    );
    return {
        scrollHeight,
        scrollWidth,
        viewportW: window.innerWidth,
        viewportH: window.innerHeight,
        dpr: window.devicePixelRatio || 1
    };
}

let longShotMode = false;
let longShotWheelListener = null;
let longShotPendingWheel = null;
let longShotWheelTimer = null;
let longShotIsCapturing = false;

let longShotRestoreState = null;

let longShotPreviewPanel = null;
let longShotPreviewCanvas = null;
let longShotPreviewCtx = null;
let longShotMagnifierEl = null;

// 长截图：预览放大层（点击预览图片后进入；再次点击退出）
let longShotZoomOverlay = null;
let longShotZoomImg = null;
let longShotZoomObjectUrl = null;
let longShotZoomScale = 1;
let longShotZoomOffsetX = 0;
let longShotZoomOffsetY = 0;
let longShotZoomDragging = false;
let longShotZoomMoved = false;
let longShotZoomPressStart = 0;
let longShotZoomPointerId = null;
let longShotZoomIgnoreClickUntil = 0; // 用时间戳控制：拖拽释放后的“立即 click”忽略一小段时间
let longShotZoomStartX = 0;
let longShotZoomStartY = 0;
let longShotZoomPointerDownOnImage = false;
let longShotZoomLastX = 0;
let longShotZoomLastY = 0;

let longShotActionPanel = null;

let longShotOutputCanvas = null;
let longShotOutputCtx = null;

let longShotSelWpx = 0;
let longShotSelHpx = 0;
let longShotOutOffsetY = 0; // 单位：dpr 后像素
let longShotPreviewScale = 0.25;

function clampLongShot(n, min, max) {
    return Math.max(min, Math.min(max, n));
}

function isPointInSelection(clientX, clientY) {
    return clientX >= rect.realX && clientX <= rect.realX + rect.realW && clientY >= rect.realY && clientY <= rect.realY + rect.realH;
}

function findScrollableAncestor(startEl) {
    // 关键逻辑：我们需要知道“滚轮改变的是哪个滚动容器”，用它的 scrollTop delta 来拼接新增露出部分。
    // 由于 #feyman-overlay 会覆盖页面，我们在长截图模式里会把 overlay 的 pointer-events 设为 none，
    // 所以 wheel 事件的 target 通常会落到真实滚动容器或其子元素上。
    const docScrollEl = document.scrollingElement || document.documentElement;
    let el = startEl;
    while (el && el !== document.body && el !== document.documentElement) {
        try {
            const cs = getComputedStyle(el);
            const overflowY = cs.overflowY;
            const hasVerticalScroll = (el.scrollHeight > el.clientHeight + 1);
            const overflowOk = overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay';
            if (hasVerticalScroll && overflowOk) return el;
        } catch (e) {
            // 安全忽略
        }
        el = el.parentElement;
    }
    // fallback：尝试使用窗口滚动容器
    return docScrollEl;
}

function createLongShotPreviewUI() {
    if (longShotPreviewPanel) longShotPreviewPanel.remove();

    longShotPreviewPanel = document.createElement('div');
    longShotPreviewPanel.id = 'feyman-longshot-preview-panel';
    longShotPreviewPanel.innerHTML = `
        <div class="feyman-longshot-preview-head">
            <span class="feyman-longshot-preview-title">长文截图预览</span>
            <span class="feyman-longshot-preview-hint">在选框内滚动向下继续拼接</span>
        </div>
        <div class="feyman-longshot-preview-body">
            <canvas class="feyman-longshot-preview-canvas"></canvas>
            <div class="feyman-longshot-magnifier" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="18" height="18" xmlns="http://www.w3.org/2000/svg">
                    <path fill="currentColor" d="M10 2a8 8 0 105.293 14.293l4.207 4.207 1.414-1.414-4.207-4.207A8 8 0 0010 2zm0 2a6 6 0 110 12 6 6 0 010-12z"/>
                </svg>
            </div>
        </div>
    `;

    const canvas = longShotPreviewPanel.querySelector('.feyman-longshot-preview-canvas');
    longShotPreviewCanvas = canvas;
    longShotPreviewCtx = canvas.getContext('2d');

    const bodyEl = longShotPreviewPanel.querySelector('.feyman-longshot-preview-body');
    longShotMagnifierEl = longShotPreviewPanel.querySelector('.feyman-longshot-magnifier');
    if (longShotMagnifierEl) longShotMagnifierEl.style.display = 'none';
    // 默认光标：进入预览图再变成放大镜手势
    canvas.style.cursor = 'default';

    // 悬浮放大镜图标（纯视觉）
    canvas.addEventListener('mouseenter', () => {
        // 只使用系统光标：不再显示预览放大镜图标，避免和系统光标重叠
        canvas.style.cursor = 'zoom-in';
    });
    canvas.addEventListener('mouseleave', () => {
        canvas.style.cursor = 'default';
    });
    canvas.addEventListener('mousemove', (e) => {
        if (!longShotMagnifierEl || !bodyEl) return;
        const br = bodyEl.getBoundingClientRect();
        const x = e.clientX - br.left;
        const y = e.clientY - br.top;
        // magnifier 视觉图标始终隐藏（CSS + 逻辑双保险），这里仅保持位置计算不做显示
        longShotMagnifierEl.style.left = (x - 14) + 'px';
        longShotMagnifierEl.style.top = (y - 14) + 'px';
    });

    // 点击预览图片：进入/退出放大预览（放大后可滚轮缩放、拖拽移动）
    canvas.addEventListener('click', (e) => {
        e.stopPropagation();
        e.preventDefault();
        toggleLongShotZoomPreview();
    });

    (document.fullscreenElement || document.body).appendChild(longShotPreviewPanel);

    return longShotPreviewPanel;
}

function createLongShotActionUI() {
    if (longShotActionPanel) longShotActionPanel.remove();

    longShotActionPanel = document.createElement('div');
    longShotActionPanel.id = 'feyman-longshot-action-panel';
    longShotActionPanel.innerHTML = `
        <div class="feyman-longshot-action-btn" data-action="save" role="button" tabindex="0" title="保存本地">${ICONS.shot}</div>
        <div class="feyman-longshot-action-btn" data-action="copy" role="button" tabindex="0" title="复制剪贴板">${ICONS.done}</div>
        <div class="feyman-longshot-action-btn" data-action="cancel" role="button" tabindex="0" title="退出">${ICONS.close}</div>
    `;

    longShotActionPanel.querySelectorAll('.feyman-longshot-action-btn').forEach(btn => {
        btn.onclick = (e) => {
            e.stopPropagation();
            const action = btn.dataset.action;
            longShotFinish(action);
        };
    });

    (document.fullscreenElement || document.body).appendChild(longShotActionPanel);
    return longShotActionPanel;
}

function positionLongShotPreviewUI() {
    if (!longShotPreviewPanel) return;
    const panel = longShotPreviewPanel;

    const panelRect = panel.getBoundingClientRect();
    const panelW = panelRect.width || 260;
    const panelH = panelRect.height || 320;

    let left = rect.realX + rect.realW + 12;
    if (left + panelW > window.innerWidth - 8) {
        left = rect.realX - panelW - 12;
    }
    left = clampLongShot(left, 8, window.innerWidth - panelW - 8);

    panel.style.position = 'fixed';
    panel.style.left = left + 'px';
    // 关键逻辑：预览必须始终完整可见，不能溢出屏幕底部
    let top = rect.realY;
    if (top + panelH > window.innerHeight - 8) top = window.innerHeight - panelH - 8;
    if (top < 8) top = 8;

    // 避免动作栏遮挡预览：优先换到选区左侧，不行再下移
    if (longShotActionPanel && longShotActionPanel.isConnected) {
        const aRect = longShotActionPanel.getBoundingClientRect();

        const isOverlap = (l, t) => {
            const ovX = (l < aRect.right) && (l + panelW > aRect.left);
            const ovY = (t < aRect.bottom) && (t + panelH > aRect.top);
            return ovX && ovY;
        };

        if (isOverlap(left, top)) {
            // 方案 1：放到选区左侧
            const altLeft = clampLongShot(rect.realX - panelW - 12, 8, window.innerWidth - panelW - 8);
            if (!isOverlap(altLeft, top)) {
                left = altLeft;
                panel.style.left = left + 'px';
            } else {
                // 方案 2：下移到动作栏下方
                top = aRect.bottom + 8;
                if (top + panelH > window.innerHeight - 8) {
                    top = Math.max(8, window.innerHeight - panelH - 8);
                }
            }
        }
    }
    panel.style.top = top + 'px';
    panel.style.zIndex = 2147483647;
}

function positionLongShotActionUI() {
    if (!longShotActionPanel) return;
    // action 面板宽度按 3 个圆形按钮 + gap 估算
    const actionW = 42 * 3 + 12 * 2;
    const actionH = 54;

    // 关键逻辑：动作栏放到“选区外围的上方”，避免遮挡预览区和选框内部内容。
    // X 轴：以选框中心对齐
    let left = rect.realX + rect.realW / 2 - actionW / 2;
    left = clampLongShot(left, 8, window.innerWidth - actionW - 8);

    // Y 轴：上方优先；如果上方放不下则自动放到下方；保证始终在网页内（不溢出）
    const gapY = 20; // 减小间距，避免遮挡预览/超出视口
    const margin = 8;
    const topCandidate = rect.realY - actionH - gapY;
    const bottomCandidate = rect.realY + rect.realH + gapY;

    let top;
    if (topCandidate >= margin) {
        top = topCandidate;
    } else if (bottomCandidate + actionH <= window.innerHeight - margin) {
        top = bottomCandidate;
    } else {
        // 上下都放不下时：直接放到选区内部顶部，并留出内边距，
        // 这样不会压到选框边框，能保证选框轮廓完整显示。
        const innerPadding = 10;
        top = rect.realY + innerPadding;
        top = clampLongShot(top, margin, window.innerHeight - actionH - margin);
    }

    longShotActionPanel.style.position = 'fixed';
    longShotActionPanel.style.left = left + 'px';
    longShotActionPanel.style.top = top + 'px';
    longShotActionPanel.style.zIndex = 2147483647;
}

function renderLongShotPreviewFromOutput() {
    if (!longShotPreviewCtx || !longShotOutputCanvas) return;

    const selW = longShotOutputCanvas.width || longShotSelWpx;
    const outH = longShotOutOffsetY;

    // 关键逻辑：永远完整显示，不允许预览溢出屏幕底部，也不出现预览滚动条。
    // 做法：根据预览 body 的可用宽高动态缩放，保持完整显示。
    const bodyEl = longShotPreviewPanel ? longShotPreviewPanel.querySelector('.feyman-longshot-preview-body') : null;
    const bodyRect = bodyEl ? bodyEl.getBoundingClientRect() : { width: 240, height: 280 };
    const maxW = Math.max(120, bodyRect.width);
    const maxH = Math.max(80, bodyRect.height);

    const scaleByW = maxW / Math.max(1, selW);
    const scaleByH = maxH / Math.max(1, outH);
    let scale = Math.min(scaleByW, scaleByH);
    // 避免过度放大导致超出；同时保证不会缩成 0
    scale = Math.min(scale, 1);
    scale = Math.max(scale, 0.02);

    const previewW = Math.max(1, Math.round(selW * scale));
    const previewH = Math.max(1, Math.round(outH * scale));

    longShotPreviewCanvas.width = previewW;
    longShotPreviewCanvas.height = previewH;

    longShotPreviewCtx.clearRect(0, 0, previewW, previewH);
    longShotPreviewCtx.imageSmoothingEnabled = true;
    longShotPreviewCtx.imageSmoothingQuality = 'high';

    longShotPreviewCtx.drawImage(
        longShotOutputCanvas,
        0, 0, selW, outH,
        0, 0, previewW, previewH
    );

    // 预览宽度会随图片变化；每次更新后把预览面板重新定位到选框旁边
    positionLongShotPreviewUI();
}

function cleanupLongShotZoomPreview() {
    if (longShotZoomOverlay) {
        longShotZoomOverlay.classList.remove('feyman-longshot-zoom-dragging');
        // 释放指针捕获，避免移除 DOM 后产生卡顿/状态无法恢复
        if (longShotZoomPointerId != null) {
            try { longShotZoomOverlay.releasePointerCapture(longShotZoomPointerId); } catch (e) {}
            longShotZoomPointerId = null;
        }
        longShotZoomOverlay.remove();
        longShotZoomOverlay = null;
    }
    longShotZoomImg = null;
    if (longShotZoomObjectUrl) {
        try { URL.revokeObjectURL(longShotZoomObjectUrl); } catch (e) {}
        longShotZoomObjectUrl = null;
    }
    longShotZoomScale = 1;
    longShotZoomOffsetX = 0;
    longShotZoomOffsetY = 0;
    longShotZoomDragging = false;
    longShotZoomMoved = false;
    longShotZoomIgnoreClickUntil = 0;
    longShotZoomStartX = 0;
    longShotZoomStartY = 0;
    longShotZoomPointerDownOnImage = false;
}

async function openLongShotZoomPreview() {
    if (longShotZoomOverlay) return;
    if (!longShotOutputCanvas) return;

    longShotZoomScale = 1;
    longShotZoomOffsetX = 0;
    longShotZoomOffsetY = 0;
    longShotZoomMoved = false;
    longShotZoomDragging = false;
    longShotZoomPressStart = 0;
    longShotZoomPointerId = null;
    longShotZoomIgnoreClickUntil = 0;
    longShotZoomStartX = 0;
    longShotZoomStartY = 0;
    longShotZoomPointerDownOnImage = false;

    longShotZoomOverlay = document.createElement('div');
    longShotZoomOverlay.id = 'feyman-longshot-zoom-overlay';
    longShotZoomOverlay.innerHTML = `
        <img class="feyman-longshot-zoom-img" alt="长文截图预览放大" />
    `;

    longShotZoomImg = longShotZoomOverlay.querySelector('.feyman-longshot-zoom-img');

    const applyTransform = () => {
        if (!longShotZoomImg) return;
        // translate(-50%, -50%)：把图像中心锚定到屏幕中心，后续再叠加平移/缩放
        longShotZoomImg.style.transform = `translate(-50%, -50%) translate(${longShotZoomOffsetX}px, ${longShotZoomOffsetY}px) scale(${longShotZoomScale})`;
    };

    // 鼠标滚轮缩放 + 拖拽平移：实现“自由缩放”
    longShotZoomOverlay.addEventListener('wheel', (e) => {
        e.preventDefault();
        const direction = e.deltaY;
        const factor = Math.exp(-direction * 0.001);
        longShotZoomScale = Math.min(8, Math.max(0.2, longShotZoomScale * factor));
        applyTransform();
    }, { passive: false });

    longShotZoomOverlay.addEventListener('pointerdown', (e) => {
        // 只记录按下起点，不立刻判定为拖拽。
        // 后续只有位移超过阈值，才进入“拖拽平移”状态。
        longShotZoomPressStart = Date.now();
        longShotZoomDragging = false;
        longShotZoomMoved = false;
        longShotZoomPointerDownOnImage = (e.target === longShotZoomImg);
        longShotZoomStartX = e.clientX;
        longShotZoomStartY = e.clientY;
        longShotZoomLastX = e.clientX;
        longShotZoomLastY = e.clientY;
        longShotZoomPointerId = e.pointerId;
    });
    longShotZoomOverlay.addEventListener('pointermove', (e) => {
        if (longShotZoomPointerId !== e.pointerId) return;

        const totalDx = e.clientX - longShotZoomStartX;
        const totalDy = e.clientY - longShotZoomStartY;

        // 关键逻辑：只有累计位移超过阈值，才视为拖拽。
        if (!longShotZoomDragging) {
            if (Math.abs(totalDx) + Math.abs(totalDy) <= 6) return;
            longShotZoomDragging = true;
            longShotZoomMoved = true;
            longShotZoomOverlay.classList.add('feyman-longshot-zoom-dragging');
        }

        const dx = e.clientX - longShotZoomLastX;
        const dy = e.clientY - longShotZoomLastY;
        longShotZoomOffsetX += dx;
        longShotZoomOffsetY += dy;
        longShotZoomLastX = e.clientX;
        longShotZoomLastY = e.clientY;
        applyTransform();
    });
    const releaseZoomPointer = (e) => {
        if (e && longShotZoomPointerId != null && e.pointerId !== longShotZoomPointerId) return false;

        const shouldExit =
            !!longShotZoomImg &&
            longShotZoomPointerDownOnImage &&
            e &&
            e.target === longShotZoomImg &&
            !longShotZoomMoved;

        longShotZoomPointerId = null;
        longShotZoomDragging = false;
        if (longShotZoomOverlay) longShotZoomOverlay.classList.remove('feyman-longshot-zoom-dragging');

        return shouldExit;
    };
    longShotZoomOverlay.addEventListener('pointerup', (e) => {
        const shouldExit = releaseZoomPointer(e);
        if (shouldExit) cleanupLongShotZoomPreview();
    });
    longShotZoomOverlay.addEventListener('pointercancel', (e) => {
        releaseZoomPointer(e);
    });

    // 兜底：点击遮罩空白处也退出，避免“点图后不响应”导致卡死
    longShotZoomOverlay.addEventListener('click', (e) => {
        if (!longShotZoomOverlay) return;
        if (e.target !== longShotZoomOverlay) return;
        cleanupLongShotZoomPreview();
    });

    (document.fullscreenElement || document.body).appendChild(longShotZoomOverlay);
    applyTransform();

    // 用 objectURL，避免 base64 太大卡顿
    const blob = await new Promise((resolve) => {
        longShotOutputCanvas.toBlob((b) => resolve(b), 'image/png');
    });
    if (!blob) return;
    longShotZoomObjectUrl = URL.createObjectURL(blob);
    longShotZoomImg.src = longShotZoomObjectUrl;
}

function toggleLongShotZoomPreview() {
    if (longShotZoomOverlay) {
        cleanupLongShotZoomPreview();
        return;
    }
    openLongShotZoomPreview().catch(() => {});
}

async function captureVisibleAndAppendSelection(stripPx) {
    // stripPx：要追加的“新露出内容高度”，单位为 dpr 后像素（只向下滚动）。
    if (!overlay) return;

    try {
        // 关键逻辑：长截图滚动时不能让选框闪跳
        // 由于必须避免把选框边框录进截图，这里选择“不隐藏 overlay”，而是在裁剪时做内缩（inset）
        // 只让 loading 图层彻底消失，避免它被截入到预览/输出。
        setLongShotLoadingVisible(false);

        // 给浏览器一次渲染机会，确保 loading 已消失
        await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));

        const dataUrl = await captureVisibleTabDataUrl();
        if (!dataUrl) throw new Error('CAPTURE_VISIBLE_TAB 返回空数据');

        const fullBmp = await decodeDataUrlToBitmap(dataUrl);

        const dpr = window.devicePixelRatio || 1;
        // 防止选框边框/手柄被截入：在裁剪区域内缩几像素
        const insetPx = Math.max(1, Math.round(4 * dpr));
        const rawXpx = Math.round(rect.realX * dpr);
        const rawYpx = Math.round(rect.realY * dpr);
        const rawWpx = Math.round(rect.realW * dpr);
        const rawHpx = Math.round(rect.realH * dpr);

        const selXpx = rawXpx + insetPx;
        const selYpx = rawYpx + insetPx;
        const selWpx = Math.max(1, rawWpx - insetPx * 2);
        const selHpx = Math.max(1, rawHpx - insetPx * 2);

        // 初始化时没有 output canvas
        if (!longShotOutputCanvas) {
            longShotSelWpx = selWpx;
            longShotSelHpx = selHpx;
            longShotOutOffsetY = 0;

            longShotOutputCanvas = document.createElement('canvas');
            longShotOutputCanvas.width = selWpx;
            longShotOutputCanvas.height = selHpx;
            longShotOutputCtx = longShotOutputCanvas.getContext('2d');

            // 初始：把当前选框整块裁出来
            longShotOutputCtx.drawImage(
                fullBmp,
                selXpx, selYpx, selWpx, selHpx,
                0, 0, selWpx, selHpx
            );

            longShotOutOffsetY = selHpx;
            return;
        }

        const addPx = clampLongShot(stripPx, 0, longShotSelHpx);
        if (addPx <= 0) return;

        const newH = longShotOutOffsetY + addPx;
        const newCanvas = document.createElement('canvas');
        newCanvas.width = longShotSelWpx;
        newCanvas.height = newH;
        const newCtx = newCanvas.getContext('2d');

        // 把旧内容搬到新 canvas（用于动态增长）
        newCtx.drawImage(longShotOutputCanvas, 0, 0);

        // 关键逻辑：只追加底部新增露出那一条带（避免重影/重复）
        const srcY = selYpx + (selHpx - addPx);
        newCtx.drawImage(
            fullBmp,
            selXpx, srcY, longShotSelWpx, addPx,
            0, longShotOutOffsetY, longShotSelWpx, addPx
        );

        longShotOutputCanvas = newCanvas;
        longShotOutputCtx = newCtx;
        longShotOutOffsetY = newH;
    } finally {
        // 需求：长文截图模式期间 loading 必须彻底消失（不能在任何地方出现）
        setLongShotLoadingVisible(false);
    }
}

async function longShotFinish(action) {
    if (!longShotMode) return;
    // 关键逻辑：action 只能是 save/copy/cancel
    const act = action === 'save' || action === 'copy' || action === 'cancel' ? action : 'cancel';

    // 标记退出，避免并发捕获
    longShotMode = false;

    if (longShotWheelTimer) {
        clearTimeout(longShotWheelTimer);
        longShotWheelTimer = null;
    }
    longShotPendingWheel = null;

    if (longShotWheelListener) {
        window.removeEventListener('wheel', longShotWheelListener, true);
        longShotWheelListener = null;
    }

    setLongShotLoadingVisible(false);

    if (longShotPreviewPanel) {
        longShotPreviewPanel.remove();
        longShotPreviewPanel = null;
    }

    if (longShotActionPanel) {
        longShotActionPanel.remove();
        longShotActionPanel = null;
    }

    // 先执行保存/复制，再彻底退出 Feyman
    if (longShotOutputCanvas) {
        try {
            const now = new Date();
            const timeStr = `${now.getFullYear()}${String(now.getMonth()+1).padStart(2,'0')}${String(now.getDate()).padStart(2,'0')}_${String(now.getHours()).padStart(2,'0')}${String(now.getMinutes()).padStart(2,'0')}${String(now.getSeconds()).padStart(2,'0')}`;

            if (act === 'save') {
                showToast('💾 正在保存...');
                const fileName = `Feyman_LongShot_${timeStr}.png`;

                await new Promise((resolve) => {
                    longShotOutputCanvas.toBlob((blob) => {
                        if (!blob || blob.size === 0) {
                            // 回退：某些极端情况下 toBlob 失败
                            const url = longShotOutputCanvas.toDataURL('image/png');
                            const a = document.createElement('a');
                            a.download = fileName;
                            a.href = url;
                            a.click();
                            resolve();
                            return;
                        }
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement('a');
                        a.download = fileName;
                        a.href = url;
                        a.click();
                        setTimeout(() => URL.revokeObjectURL(url), 5000);
                        resolve();
                    }, 'image/png');
                });
                showToast('✅ 已保存到本地');
            } else if (act === 'copy') {
                showToast('📋 正在复制...');
                const blob = await new Promise((resolve) => {
                    longShotOutputCanvas.toBlob((b) => resolve(b), 'image/png');
                });
                let safeBlob = blob;
                if (!safeBlob || safeBlob.size === 0) {
                    const pngUrl = longShotOutputCanvas.toDataURL('image/png');
                    const resp = await fetch(pngUrl);
                    safeBlob = await resp.blob();
                }
                await writeBlobToClipboard(safeBlob);
                showToast('✨ 已复制到剪贴板');
            }
        } catch (e) {
            console.error('LongShot finish error:', e);
            showToast('❌ 长文截图处理失败');
        }
    }

    // 清理内部状态
    longShotOutputCanvas = null;
    longShotOutputCtx = null;
    longShotOutOffsetY = 0;
    longShotSelWpx = 0;
    longShotSelHpx = 0;
    longShotRestoreState = null;
    longShotPreviewCanvas = null;
    longShotPreviewCtx = null;

    // 关闭放大预览（否则 cleanup() 后 overlay 仍可能残留）
    cleanupLongShotZoomPreview();

    // 关键逻辑：彻底退出 Feyman（满足“点击保存/勾/叉彻底清除退出 feyman 状态”）
    if (longShotLoadingLayer) {
        longShotLoadingLayer.remove();
        longShotLoadingLayer = null;
    }
    cleanup();
}

async function handleLongScreenshot() {
    if (!overlay) return;
    if (longShotMode) return;
    longShotMode = true;

    // 避免重复触发：按钮快速点击时只进入一次模式
    if (handleLongScreenshot._running) return;
    handleLongScreenshot._running = true;

    try {
        if (!selection || !isConfirmed) {
            showToast('请先框选区域再使用长文截图');
            longShotMode = false;
            return;
        }

        // 保存恢复状态（只影响长截图模式期间的 UI/交互）
        longShotRestoreState = {
            overlayPointerEvents: overlay.style.pointerEvents || '',
            toolbarDisplay: toolbar ? toolbar.style.display : null,
            resInfoDisplay: resInfo ? resInfo.style.display : null
        };

        // 进入长文截图：立刻隐藏选区外的光标跟随提示
        // （updateFollowerState 会在下一次移动时处理，但这里先强制隐藏避免停留瞬间仍显示）
        if (follower) {
            follower.style.display = 'none';
        }
        // 进入长文截图：选框内保持干净，不显示选框尺寸信息
        if (resInfo) resInfo.style.display = 'none';

        // 锁定 overlay 交互：让滚轮滚到真实滚动容器（选框内容）
        overlay.style.pointerEvents = 'none';
        // 长文截图只保留选框边框，去掉 8 个拖拽点，避免被截入图片边缘
        overlay.querySelectorAll('.feyman-handle').forEach(h => h.remove());
        // v33.32 长文截图模式：主工具栏必须完全消失，避免和长文模式的操作栏重叠
        if (toolbar) {
            toolbar.style.setProperty('display', 'none', 'important');
            toolbar.remove();
            toolbar = null;
        }
        if (markToolbar) {
            markToolbar.style.setProperty('display', 'none', 'important');
            markToolbar.remove();
            markToolbar = null;
            markActive = false;
            markSelected = null;
        }
        removeMarkLayerFromDom();

        // 创建预览 UI（固定在选框旁边）
        createLongShotPreviewUI();
        positionLongShotPreviewUI();

        // 创建仅含保存/勾/叉的操作栏（预览纯展示）
        createLongShotActionUI();
        positionLongShotActionUI();
        // 操作栏出现后再次定位预览，避免遮挡
        positionLongShotPreviewUI();

        // 需求：进入长文截图时 loading 必须彻底消失
        setLongShotLoadingVisible(false);

        // 初始 capture：把当前选框整块裁出来
        longShotIsCapturing = true;
        await captureVisibleAndAppendSelection(0);
        renderLongShotPreviewFromOutput();
        longShotIsCapturing = false;

        // 初始化 wheel 监听：仅向下滚动，且鼠标必须在选框内
        longShotWheelListener = (e) => {
            if (!longShotMode) return;
            if (!isPointInSelection(e.clientX, e.clientY)) return;
            if (e.deltaY <= 0) return; // 仅向下滚动
            if (longShotIsCapturing) return;

            const scrollEl = findScrollableAncestor(e.target);
            if (!scrollEl) return;

            // 记录滚轮发生前的 scrollTop，等滚动生效后再计算 delta 并拼接新增露出部分
            const before = scrollEl.scrollTop;
            longShotPendingWheel = { scrollEl, before };

            if (longShotWheelTimer) clearTimeout(longShotWheelTimer);
            longShotWheelTimer = setTimeout(async () => {
                if (!longShotMode) return;
                if (!longShotPendingWheel) return;

                const { scrollEl: el, before: b } = longShotPendingWheel;
                let after = 0;
                try {
                    after = el.scrollTop;
                } catch (err) {
                    return;
                }

                const deltaCss = after - b;
                if (deltaCss <= 0) return;

                const dpr = window.devicePixelRatio || 1;
                const deltaPx = Math.round(deltaCss * dpr);
                // 追加到预览与最终输出（底部新增露出区域）
                longShotIsCapturing = true;
                try {
                    // 若 delta 大于选框高度，直接截断到选框高度（避免 canvas 溢出）
                    await captureVisibleAndAppendSelection(deltaPx);
                    if (!longShotMode) return;
                    renderLongShotPreviewFromOutput();
                } catch (err) {
                    console.error('LongShot append error:', err);
                    showToast('❌ 长文截图拼接失败');
                } finally {
                    longShotIsCapturing = false;
                }

                // 更新 before，允许“继续滚轮时”下一次增量更准
                longShotPendingWheel = { scrollEl: el, before: after };
            }, 140); // 延时：等待滚动生效 + 渲染稳定
        };

        window.addEventListener('wheel', longShotWheelListener, true);

        showToast('🖼️ 长文截图模式已开启：在选框内向下滚动继续拼接');
    } finally {
        handleLongScreenshot._running = false;
    }
}

function cropAndProcess(dataUrl, mode) {
    if (mode === 'download') {
        showToast("💾 正在保存...");
    }
    if (mode === 'copy') {
        showToast("📋 正在复制...");
    }

    const img = new Image();
    img.onload = () => {
        const canvas = document.createElement('canvas');
        const dpr = window.devicePixelRatio || 1;
        
        const targetW = rect.realW * dpr;
        const targetH = rect.realH * dpr;
        const targetX = rect.realX * dpr;
        const targetY = rect.realY * dpr;

        canvas.width = targetW;
        canvas.height = targetH;
        
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, targetX, targetY, targetW, targetH, 0, 0, targetW, targetH);
        // 将标注（含马赛克像素处理）叠到导出图
        drawMarkAnnotationsOnExport(ctx, targetW, targetH);

        if (mode === 'copy') {
            // 全屏下防止空 Blob，必要时回退为 dataURL 转 Blob
            canvas.toBlob(async (blob) => {
                let safeBlob = blob;
                if (!safeBlob || safeBlob.size === 0) {
                    const pngUrl = canvas.toDataURL('image/png');
                    const resp = await fetch(pngUrl);
                    safeBlob = await resp.blob();
                }
                const item = new ClipboardItem({ "image/png": safeBlob });
                navigator.clipboard.write([item]).then(() => {
                    showToast("✨ 已复制到剪贴板");
                    cleanup();
                }).catch(err => {
                    console.error("Clipboard write failed:", err);
                    showToast("❌ 复制失败，请重试");
                    cleanup();
                });
            }, 'image/png');
        } else if (mode === 'download') {
            const url = canvas.toDataURL('image/png');
            const a = document.createElement('a');
            const now = new Date();
            const timeStr = `${now.getFullYear()}${String(now.getMonth()+1).padStart(2,'0')}${String(now.getDate()).padStart(2,'0')}_${String(now.getHours()).padStart(2,'0')}${String(now.getMinutes()).padStart(2,'0')}${String(now.getSeconds()).padStart(2,'0')}`;
            
            a.download = `Feyman_${timeStr}.png`;
            a.href = url;
            a.click();
            cleanup();
        } else if (mode === 'ai_panel') {
            overlay.style.display = 'block';
            const base64 = exportCompressedJpeg(canvas);
            showAiSidePanel(base64);
        } else if (mode === 'translate') {
            overlay.style.display = 'block';
            const base64 = exportCompressedJpeg(canvas);
            showAiSidePanel(base64, { autoAction: 'translate' });
        } else if (mode === 'extract') {
            overlay.style.display = 'block';
            const base64 = exportCompressedJpeg(canvas);
            showAiSidePanel(base64, { autoAction: 'extract' });
        }
    };
    img.src = dataUrl;
}

async function copyToClipboardReliable(dataUrl, cropRect) {
    const blob = await renderDataUrlToPngBlob(dataUrl, cropRect);
    await writeBlobToClipboard(blob);
}

async function renderDataUrlToPngBlob(dataUrl, cropRect) {
    const resp = await fetch(dataUrl);
    const blob = await resp.blob();
    const image = await loadBitmapFromBlob(blob);
    const dpr = window.devicePixelRatio || 1;
    const fullW = Math.round(image.width);
    const fullH = Math.round(image.height);
    const targetX = cropRect ? Math.round(cropRect.realX * dpr) : 0;
    const targetY = cropRect ? Math.round(cropRect.realY * dpr) : 0;
    const targetW = cropRect ? Math.round(cropRect.realW * dpr) : fullW;
    const targetH = cropRect ? Math.round(cropRect.realH * dpr) : fullH;

    let canvas;
    if (typeof OffscreenCanvas !== 'undefined') {
        canvas = new OffscreenCanvas(targetW, targetH);
    } else {
        canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
    }
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, targetX, targetY, targetW, targetH, 0, 0, targetW, targetH);

    let outBlob;
    if (canvas.convertToBlob) {
        outBlob = await canvas.convertToBlob({ type: 'image/png' });
    } else {
        outBlob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    }
    if (!outBlob || outBlob.size === 0) {
        const pngUrl = canvas.toDataURL('image/png');
        const r = await fetch(pngUrl);
        outBlob = await r.blob();
    }
    return outBlob;
}

async function loadBitmapFromBlob(blob) {
    if (typeof createImageBitmap !== 'undefined') {
        try {
            return await createImageBitmap(blob);
        } catch (err) {
            // 回退为 Image 解码
        }
    }
    return loadImageFromBlob(blob);
}

function loadImageFromBlob(blob) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        const url = URL.createObjectURL(blob);
        img.onload = () => {
            URL.revokeObjectURL(url);
            resolve(img);
        };
        img.onerror = (e) => {
            URL.revokeObjectURL(url);
            reject(e);
        };
        img.src = url;
    });
}

async function writeBlobToClipboard(blob) {
    if (!navigator.clipboard || !window.ClipboardItem) {
        throw new Error('Clipboard API not available');
    }
    const item = new ClipboardItem({ "image/png": blob });
    // 关键逻辑：失败自动重试一次，提升稳定性
    try {
        await navigator.clipboard.write([item]);
    } catch (err) {
        await new Promise(r => setTimeout(r, 120));
        await navigator.clipboard.write([item]);
    }
}

function exportCompressedJpeg(sourceCanvas) {
    const maxSize = 1024;
    const srcW = sourceCanvas.width;
    const srcH = sourceCanvas.height;
    let targetW = srcW;
    let targetH = srcH;
    const maxEdge = Math.max(srcW, srcH);
    if (maxEdge > maxSize) {
        const scale = maxSize / maxEdge;
        targetW = Math.round(srcW * scale);
        targetH = Math.round(srcH * scale);
    }
    const tmpCanvas = document.createElement('canvas');
    tmpCanvas.width = targetW;
    tmpCanvas.height = targetH;
    const ctx = tmpCanvas.getContext('2d');
    // 关键逻辑：暴力压缩 + JPEG 0.7
    ctx.drawImage(sourceCanvas, 0, 0, targetW, targetH);
    return tmpCanvas.toDataURL('image/jpeg', 0.7);
}


function showToast(msg) {
    const toast = document.createElement('div');
    toast.textContent = msg;
    Object.assign(toast.style, {
        position: 'fixed',
        top: '20px',
        left: '50%',
        transform: 'translateX(-50%)',
        backgroundColor: 'rgba(0, 0, 0, 0.8)',
        color: 'white',
        padding: '10px 20px',
        borderRadius: '8px',
        zIndex: 2147483647,
        fontSize: '14px',
        boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
        pointerEvents: 'none',
        transition: 'opacity 0.3s ease'
    });
    (document.fullscreenElement || document.body).appendChild(toast);
    
    setTimeout(() => {
        toast.style.opacity = '0';
        setTimeout(() => toast.remove(), 300);
    }, 2000);
}

/** 提取功能专用：屏幕中间、灰底白字、短暂提示（如「文字已提取并复制」） */
function showExtractToast(msg) {
    const toast = document.createElement('div');
    toast.innerText = msg;
    Object.assign(toast.style, {
        position: 'fixed',
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
        backgroundColor: 'rgba(80, 80, 80, 0.92)',
        color: '#fff',
        padding: '12px 24px',
        borderRadius: '8px',
        zIndex: 2147483647,
        fontSize: '14px',
        boxShadow: '0 4px 16px rgba(0,0,0,0.2)',
        pointerEvents: 'none',
        transition: 'opacity 0.3s ease'
    });
    (document.fullscreenElement || document.body).appendChild(toast);
    setTimeout(() => {
        toast.style.opacity = '0';
        setTimeout(() => toast.remove(), 300);
    }, 1500);
}

// --- 静默录屏逻辑 (UI 控制部分) ---

function startRecording() {
    if (isRecording) return;

    if (toolbar) {
        toolbar.remove();
        toolbar = null;
    }
    if (markToolbar) {
        markToolbar.remove();
        markToolbar = null;
        markActive = false;
        markSelected = null;
    }
    removeMarkLayerFromDom();
    if (aiSidePanel) {
        aiSidePanel.remove();
        aiSidePanel = null;
    }
    if (aiPreview) {
        aiPreview.remove();
        aiPreview = null;
    }
    if (resInfo) resInfo.style.display = 'none';
    overlay.querySelectorAll('.feyman-handle').forEach(h => h.remove());
    
    if (overlay) overlay.style.pointerEvents = 'none';

    rect.realX = 0;
    rect.realY = 0;
    rect.realW = window.innerWidth;
    rect.realH = window.innerHeight;
    updateSelectionDOM(true);
    
    if (selection) {
        selection.classList.add('feyman-recording-active');
        selection.style.pointerEvents = 'none';
    }
    if (follower) follower.style.display = 'none';

    document.querySelectorAll('video').forEach(v => {
        if (v.dataset.origMuted !== undefined) {
            v.muted = v.dataset.origMuted === 'true';
            v.play().catch(e => console.log('Video play failed:', e));
        }
    });

    // 与存档版一致：附带 DPR 分辨率（后台录屏仅用 tabCapture，此处字段可忽略）
    const dpr = window.devicePixelRatio || 1;
    chrome.runtime.sendMessage({ 
        action: "START_RECORDING",
        width: window.screen.width * dpr,
        height: window.screen.height * dpr
    });

    isRecording = true;
    isPaused = false;
    recordingStartTime = Date.now();
    recordingTotalPausedTime = 0;
    
    showRecordingToolbar();
    
    if (recordingToolbar) {
        recordingToolbar.classList.add('feyman-toolbar-active');
    }

    recordingTimerInterval = setInterval(updateRecordingTimer, 50);
    showToast("🎬 录制已开始");
}

function updateRecordingTimer() {
    if (!recordingToolbar || !isRecording) return;

    let elapsed;
    if (isPaused) {
        elapsed = recordingLastPauseTime - recordingStartTime - recordingTotalPausedTime;
    } else {
        elapsed = Date.now() - recordingStartTime - recordingTotalPausedTime;
    }

    const minutes = Math.floor(elapsed / 60000);
    const seconds = Math.floor((elapsed % 60000) / 1000);
    const milliseconds = Math.floor((elapsed % 1000) / 10);

    const timerText = recordingToolbar.querySelector('.feyman-recording-timer');
    if (timerText) {
        timerText.textContent = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}:${String(milliseconds).padStart(2, '0')}`;
    }
}

function showRecordingToolbar() {
    if (recordingToolbar) recordingToolbar.remove();

    recordingToolbar = document.createElement('div');
    recordingToolbar.id = 'feyman-recording-toolbar';
    recordingToolbar.innerHTML = `
        <div class="feyman-recording-timer">00:00:00</div>
        <div class="feyman-rec-btn feyman-rec-pause" title="暂停">${ICONS.pause}</div>
        <div class="feyman-rec-btn feyman-rec-stop" title="完成录制">${ICONS.stop}</div>
        <div class="feyman-rec-btn feyman-rec-cancel" title="取消录制">${ICONS.cancel}</div>
    `;
    
    (document.fullscreenElement || document.body).appendChild(recordingToolbar);

    recordingToolbar.querySelector('.feyman-rec-pause').onclick = togglePause;
    recordingToolbar.querySelector('.feyman-rec-stop').onclick = () => stopRecording(true);
    recordingToolbar.querySelector('.feyman-rec-cancel').onclick = () => stopRecording(false);
}

function togglePause() {
    if (!isRecording) return;
    const btn = recordingToolbar.querySelector('.feyman-rec-pause');

    if (!isPaused) {
        isPaused = true;
        recordingLastPauseTime = Date.now();
        btn.innerHTML = ICONS.play;
        btn.title = '继续';
        
        if (selection) {
            selection.classList.remove('feyman-recording-active');
            selection.classList.add('feyman-recording-paused');
        }
        if (recordingToolbar) {
            recordingToolbar.classList.remove('feyman-toolbar-active');
            recordingToolbar.classList.add('feyman-toolbar-paused');
        }
        
        chrome.runtime.sendMessage({ action: "PAUSE_RECORDING" });
        showToast("⏸️ 录制已暂停");
    } else {
        isPaused = false;
        recordingTotalPausedTime += (Date.now() - recordingLastPauseTime);
        btn.innerHTML = ICONS.pause;
        btn.title = '暂停';
        
        if (selection) {
            selection.classList.remove('feyman-recording-paused');
            selection.classList.add('feyman-recording-active');
        }
        if (recordingToolbar) {
            recordingToolbar.classList.remove('feyman-toolbar-paused');
            recordingToolbar.classList.add('feyman-toolbar-active');
        }
        
        chrome.runtime.sendMessage({ action: "RESUME_RECORDING" });
        showToast("▶️ 继续录制");
    }
}

function stopRecording(save = true) {
    if (!isRecording) return;

    chrome.runtime.sendMessage({ action: save ? "STOP_RECORDING" : "CANCEL_RECORDING" });

    isRecording = false;
    isPaused = false;
    
    if (overlay) overlay.style.pointerEvents = '';

    if (recordingTimerInterval) {
        clearInterval(recordingTimerInterval);
        recordingTimerInterval = null;
    }

    if (recordingToolbar) {
        recordingToolbar.remove();
        recordingToolbar = null;
    }

    if (save) {
        showToast("✅ 录制完成，正在下载...");
    } else {
        showToast("❌ 录制已取消");
    }
    
    setTimeout(() => {
        cleanup();
    }, 100);
}