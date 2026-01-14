// 全局变量
let peerConnections = new Map();
let localStream;
let screenStream;
let isSharingScreen = false;
let isMicOn = true;
let isSpeakerOn = true;
let isCaptionsEnabled = false;
let participantCount = 0;
let speechRecognition = null;
let isRecognizing = false;

// 检查SpeechRecognition支持并提供兼容性处理
const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;

// DOM元素
const joinBtn = document.getElementById('join-btn');
const shareScreenBtn = document.getElementById('share-screen-btn');
const toggleMicBtn = document.getElementById('toggle-mic-btn');
const toggleSpeakerBtn = document.getElementById('toggle-speaker-btn');
const toggleCaptionsBtn = document.getElementById('toggle-captions-btn');
const toggleFullscreenBtn = document.getElementById('toggle-fullscreen-btn');
const leaveBtn = document.getElementById('leave-btn');
const mainVideo = document.getElementById('main-video');
const participantsGrid = document.getElementById('participants-grid');
const participantCountEl = document.getElementById('participant-count');
const captionsContainer = document.getElementById('captions-container');
const captionsText = document.getElementById('captions-text');
const container = document.querySelector('.container');

// 用户名模态框元素
const usernameModal = document.getElementById('username-modal');
const usernameInput = document.getElementById('username-input');
const cancelBtn = document.getElementById('cancel-btn');
const confirmJoinBtn = document.getElementById('confirm-join-btn');

// 屏幕共享权限验证模态框元素
const screenShareModal = document.getElementById('screen-share-modal');
const shareUsernameInput = document.getElementById('share-username-input');
const sharePasswordInput = document.getElementById('share-password-input');
const shareCancelBtn = document.getElementById('share-cancel-btn');
const shareConfirmBtn = document.getElementById('share-confirm-btn');

// 参会成员列表元素
const participantsSection = document.querySelector('.participants-section');
const toggleParticipantsBtn = document.getElementById('toggle-participants-btn');
const participantsList = document.getElementById('participants-list');

// 全屏状态
let isFullscreen = false;

// 用户名和参会成员管理
let username = '';
let participants = new Map(); // 存储所有参会成员，key: participantId, value: { name, isSpeaking, isOnline }

// 配置
const CONFIG = {
    ICE_SERVERS: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' }
    ],
    MAX_PARTICIPANTS: 5000
};

// 初始化
function init() {
    // 会议功能按钮事件监听
    joinBtn.addEventListener('click', showUsernameModal);
    shareScreenBtn.addEventListener('click', toggleScreenShare);
    toggleMicBtn.addEventListener('click', toggleMic);
    toggleSpeakerBtn.addEventListener('click', toggleSpeaker);
    toggleCaptionsBtn.addEventListener('click', toggleCaptions);
    toggleFullscreenBtn.addEventListener('click', toggleFullscreen);
    leaveBtn.addEventListener('click', leaveMeeting);
    
    // 用户名模态框事件监听
    cancelBtn.addEventListener('click', hideUsernameModal);
    confirmJoinBtn.addEventListener('click', confirmJoinMeeting);
    usernameInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
            confirmJoinMeeting();
        }
    });
    
    // 屏幕共享权限验证模态框事件监听
    shareCancelBtn.addEventListener('click', hideScreenShareModal);
    shareConfirmBtn.addEventListener('click', confirmScreenShare);
    sharePasswordInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
            confirmScreenShare();
        }
    });
    
    // 参会成员列表折叠/展开事件监听
    toggleParticipantsBtn.addEventListener('click', toggleParticipantsList);
    
    // 监听全屏状态变化
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    document.addEventListener('mozfullscreenchange', handleFullscreenChange);
    document.addEventListener('MSFullscreenChange', handleFullscreenChange);
    
    // 初始化语音识别
    initSpeechRecognition();
    
    // 初始化参会成员列表
    updateParticipantsList();
}

// 语音识别相关变量
let recognitionController = null;

// 初始化语音识别
function initSpeechRecognition() {
    // 检查浏览器是否支持Web Speech API
    if (SpeechRecognition) {
        console.log('✅ 浏览器支持Web Speech API');
    } else {
        console.error('❌ 您的浏览器不支持Web Speech API');
        toggleCaptionsBtn.disabled = true;
        toggleCaptionsBtn.textContent = '浏览器不支持字幕';
    }
}

// 显示用户名输入模态框
function showUsernameModal() {
    usernameModal.classList.add('active');
    usernameInput.focus();
}

// 隐藏用户名输入模态框
function hideUsernameModal() {
    usernameModal.classList.remove('active');
    usernameInput.value = '';
}

// 显示屏幕共享权限验证模态框
function showScreenShareModal() {
    screenShareModal.classList.add('active');
    shareUsernameInput.value = username; // 默认填充当前用户名
    sharePasswordInput.focus();
}

// 隐藏屏幕共享权限验证模态框
function hideScreenShareModal() {
    screenShareModal.classList.remove('active');
    shareUsernameInput.value = '';
    sharePasswordInput.value = '';
}

// 确认加入会议
function confirmJoinMeeting() {
    const inputUsername = usernameInput.value.trim();
    if (!inputUsername) {
        alert('请输入用户名');
        usernameInput.focus();
        return;
    }
    
    // 保存用户名
    username = inputUsername;
    
    // 隐藏模态框
    hideUsernameModal();
    
    // 调用原始的joinMeeting函数
    joinMeeting();
}

// 切换参会成员列表折叠状态
function toggleParticipantsList() {
    participantsSection.classList.toggle('collapsed');
}

// 添加参会成员
function addParticipant(participantId, participantName) {
    if (!participants.has(participantId)) {
        participants.set(participantId, {
            name: participantName,
            isSpeaking: false,
            isOnline: true
        });
        updateParticipantsList();
        participantCount = participants.size;
        updateParticipantCount();
    }
}

// 移除参会成员
function removeParticipant(participantId) {
    if (participants.has(participantId)) {
        participants.delete(participantId);
        updateParticipantsList();
        participantCount = participants.size;
        updateParticipantCount();
    }
}

// 更新参会成员列表 - 按名称自动排序
function updateParticipantsList() {
    participantsList.innerHTML = '';
    
    // 将Map转换为数组，以便排序
    const participantsArray = Array.from(participants.entries());
    
    // 按照名称进行排序：a-z, 0-9顺序
    participantsArray.sort((a, b) => {
        const nameA = a[1].name.toLowerCase();
        const nameB = b[1].name.toLowerCase();
        
        // 比较函数：a-z, 0-9顺序
        return nameA.localeCompare(nameB, 'zh-CN', {
            numeric: true, // 数字按数值比较
            sensitivity: 'base' // 忽略大小写
        });
    });
    
    // 遍历排序后的数组，创建列表项
    participantsArray.forEach(([participantId, participant]) => {
        const li = document.createElement('li');
        li.className = `participant-item ${participantId === localParticipantId ? 'active' : ''}`;
        
        // 创建头像
        const avatar = document.createElement('div');
        avatar.className = 'participant-avatar';
        avatar.textContent = participant.name.charAt(0).toUpperCase();
        
        // 创建详情容器
        const details = document.createElement('div');
        details.className = 'participant-details';
        
        // 创建用户名
        const name = document.createElement('div');
        name.className = 'participant-name';
        name.textContent = participant.name;
        
        // 创建状态
        const status = document.createElement('div');
        status.className = `participant-status ${participant.isSpeaking ? 'speaking' : 'online'}`;
        status.textContent = participant.isSpeaking ? '正在说话' : '在线';
        
        // 组装元素
        details.appendChild(name);
        details.appendChild(status);
        li.appendChild(avatar);
        li.appendChild(details);
        
        // 添加到列表
        participantsList.appendChild(li);
    });
}

// 切换全屏模式
function toggleFullscreen() {
    if (!isFullscreen) {
        // 进入全屏
        if (document.documentElement.requestFullscreen) {
            document.documentElement.requestFullscreen();
        } else if (document.documentElement.webkitRequestFullscreen) {
            document.documentElement.webkitRequestFullscreen();
        } else if (document.documentElement.mozRequestFullScreen) {
            document.documentElement.mozRequestFullScreen();
        } else if (document.documentElement.msRequestFullscreen) {
            document.documentElement.msRequestFullscreen();
        }
    } else {
        // 退出全屏
        if (document.exitFullscreen) {
            document.exitFullscreen();
        } else if (document.webkitExitFullscreen) {
            document.webkitExitFullscreen();
        } else if (document.mozCancelFullScreen) {
            document.mozCancelFullScreen();
        } else if (document.msExitFullscreen) {
            document.msExitFullscreen();
        }
    }
}

// 处理全屏状态变化
function handleFullscreenChange() {
    // 检查当前是否处于全屏状态
    isFullscreen = !!(document.fullscreenElement || 
                     document.webkitFullscreenElement || 
                     document.mozFullScreenElement || 
                     document.msFullscreenElement);
    
    // 更新按钮文本
    toggleFullscreenBtn.textContent = isFullscreen ? '退出全屏' : '全屏模式';
    
    // 添加/移除全屏类
    if (isFullscreen) {
        document.body.classList.add('fullscreen');
        console.log('✅ 进入全屏模式');
    } else {
        document.body.classList.remove('fullscreen');
        console.log('✅ 退出全屏模式');
    }
}

// 切换字幕
function toggleCaptions() {
    isCaptionsEnabled = !isCaptionsEnabled;
    
    if (isCaptionsEnabled) {
        console.log('📢 开启字幕');
        toggleCaptionsBtn.textContent = '关闭字幕';
        toggleCaptionsBtn.classList.add('active');
        captionsContainer.style.display = 'flex';
        startSpeechRecognition();
    } else {
        console.log('🔇 关闭字幕');
        toggleCaptionsBtn.textContent = '开启字幕';
        toggleCaptionsBtn.classList.remove('active');
        captionsContainer.style.display = 'none';
        stopSpeechRecognition();
    }
}

// 开始语音识别
async function startSpeechRecognition() {
    if (isRecognizing) {
        console.log('⚠️  语音识别已在运行');
        return;
    }
    
    try {
        // 检查Web Speech API支持
        if (!SpeechRecognition) {
            throw new Error('浏览器不支持Web Speech API');
        }
        
        console.log('🎙️  正在初始化语音识别...');
        
        // 创建语音识别实例
        speechRecognition = new SpeechRecognition();
        
        // 基本配置
        speechRecognition.continuous = true;
        speechRecognition.interimResults = true;
        speechRecognition.maxAlternatives = 1;
        speechRecognition.lang = 'zh-CN'; // 支持中文识别
        
        // 监听识别结果
        speechRecognition.onresult = (event) => {
            console.log('🎤 收到语音识别结果');
            const lastResultIndex = event.results.length - 1;
            const result = event.results[lastResultIndex];
            const transcript = result[0].transcript;
            
            console.log(`📝 识别文本: "${transcript}" (${result.isFinal ? '最终' : '临时'})`);
            
            // 更新字幕显示
            captionsText.textContent = transcript;
        };
        
        // 监听开始事件
        speechRecognition.onstart = () => {
            console.log('✅ 语音识别已成功启动');
            captionsText.textContent = '正在监听...请开始说话';
            isRecognizing = true;
        };
        
        // 监听结束事件
        speechRecognition.onend = () => {
            console.log('🔚 语音识别已结束');
            isRecognizing = false;
            
            // 如果应该继续识别，自动重启，但避免频繁重启
            if (isCaptionsEnabled) {
                console.log('🔄 自动重启语音识别...');
                setTimeout(() => {
                    if (isCaptionsEnabled && !isRecognizing) {
                        startSpeechRecognition();
                    }
                }, 1000); // 增加延迟到1秒，避免频繁重启
            }
        };
        
        // 监听错误事件
        speechRecognition.onerror = (event) => {
            console.error('❌ 语音识别错误:', event.error);
            
            // 根据错误类型处理
            switch(event.error) {
                case 'no-speech':
                    console.log('💡 提示: 未检测到语音输入');
                    captionsText.textContent = '请开始说话...';
                    break;
                case 'audio-capture':
                    console.error('❌ 无法访问麦克风');
                    captionsText.textContent = '无法访问麦克风';
                    alert('无法访问麦克风，请检查权限设置');
                    stopSpeechRecognition();
                    break;
                case 'not-allowed':
                    console.error('❌ 语音识别权限被拒绝');
                    captionsText.textContent = '权限被拒绝';
                    alert('语音识别权限被拒绝，请在浏览器设置中允许');
                    stopSpeechRecognition();
                    break;
                case 'aborted':
                    console.log('🔄 语音识别被中止');
                    break;
                case 'network':
                    console.error('🌐 语音识别网络错误，请检查网络连接');
                    captionsText.textContent = '网络错误，请检查网络连接';
                    break;
                case 'service-not-allowed':
                    console.error('🚫 语音识别服务被禁止');
                    captionsText.textContent = '语音识别服务不可用';
                    alert('语音识别服务不可用，请稍后重试或检查浏览器设置');
                    stopSpeechRecognition();
                    break;
                default:
                    console.error('❓ 未知错误:', event.error);
                    captionsText.textContent = `识别错误: ${event.error}`;
            }
        };
        
        // 启动识别
        console.log('🚀 正在启动语音识别服务...');
        speechRecognition.start();
        
    } catch (error) {
        console.error('❌ 启动语音识别失败:', error);
        captionsText.textContent = `启动失败: ${error.message}`;
        alert(`启动语音识别失败: ${error.message}`);
        
        // 恢复按钮状态
        isCaptionsEnabled = false;
        toggleCaptionsBtn.textContent = '开启字幕';
        toggleCaptionsBtn.classList.remove('active');
        captionsContainer.style.display = 'none';
    }
}

// 停止语音识别
function stopSpeechRecognition() {
    if (!isRecognizing) {
        console.log('⚠️  语音识别未在运行');
        return;
    }
    
    try {
        console.log('🛑 正在停止语音识别...');
        
        if (speechRecognition) {
            speechRecognition.stop();
            speechRecognition = null;
        }
        
        isRecognizing = false;
        captionsText.textContent = '实时字幕将显示在这里...';
        console.log('✅ 语音识别已成功停止');
    } catch (error) {
        console.error('❌ 停止语音识别失败:', error);
    }
}

// 加入会议
async function joinMeeting() {
    try {
        console.log('👋 正在加入会议...');
        
        // 生成本地参与者ID
        localParticipantId = `user-${Math.floor(Math.random() * 10000)}`;
        
        // 获取本地媒体流（麦克风）
        localStream = await navigator.mediaDevices.getUserMedia({
            audio: {
                echoCancellation: true,
                noiseSuppression: true,
                autoGainControl: true
            },
            video: false
        });
        console.log('✅ 成功获取麦克风权限');
        
        // 默认关闭麦克风
        if (localStream) {
            const audioTracks = localStream.getAudioTracks();
            if (audioTracks.length > 0) {
                audioTracks[0].enabled = false;
                isMicOn = false;
                toggleMicBtn.textContent = '开启麦克风';
            }
        }

        // 初始化信令服务器
        initSignaling();

        // 添加当前用户到参会成员列表
        addParticipant(localParticipantId, username);

        // 加入信令服务器
        signalingServer.join(localParticipantId);

        // 更新UI
        joinBtn.disabled = true;
        shareScreenBtn.disabled = false;
        toggleMicBtn.disabled = false;
        toggleSpeakerBtn.disabled = false;
        toggleCaptionsBtn.disabled = false;
        leaveBtn.disabled = false;

        // 初始在线人数为1（只有当前用户）
        participantCount = 1;
        updateParticipantCount();
        console.log('👥 在线人数更新为:', participantCount);

        console.log('🎉 成功加入会议');
    } catch (error) {
        console.error('❌ 加入会议失败:', error);
        alert('无法访问麦克风，请检查权限设置');
    }
}



// 切换屏幕共享
async function toggleScreenShare() {
    if (isSharingScreen) {
        // 停止屏幕共享
        if (screenStream) {
            screenStream.getTracks().forEach(track => track.stop());
        }
        shareScreenBtn.textContent = '共享屏幕';
        isSharingScreen = false;
        console.log('已停止屏幕共享');
        
        // 恢复麦克风音频
        if (localStream) {
            const audioTracks = localStream.getAudioTracks();
            if (audioTracks.length > 0) {
                audioTracks[0].enabled = true;
                isMicOn = true;
                toggleMicBtn.textContent = '关闭麦克风';
            }
        }
    } else {
        // 检查麦克风是否开启
        if (isMicOn) {
            alert('请先关闭麦克风，然后再开启屏幕共享');
            console.log('⚠️  麦克风开启时无法共享屏幕');
            return;
        }
        
        // 显示屏幕共享权限验证模态框
        showScreenShareModal();
    }
}

// 确认屏幕共享权限
async function confirmScreenShare() {
    const inputUsername = shareUsernameInput.value.trim();
    const inputPassword = sharePasswordInput.value.trim();
    
    // 验证用户名和密码
    if (!inputUsername || !inputPassword) {
        alert('请输入用户名和密码');
        if (!inputUsername) shareUsernameInput.focus();
        else sharePasswordInput.focus();
        return;
    }
    
    // 权限验证：用户名必须与当前登录用户名一致，密码必须是Li19861202
    if (inputUsername !== username || inputPassword !== 'Li19861202') {
        alert('用户名或密码错误，无法进行屏幕共享');
        sharePasswordInput.value = '';
        sharePasswordInput.focus();
        return;
    }
    
    // 隐藏模态框
    hideScreenShareModal();
    
    try {
        console.log('📺 正在开始屏幕共享...');
        
        // 确保麦克风完全关闭
        if (localStream) {
            const audioTracks = localStream.getAudioTracks();
            if (audioTracks.length > 0) {
                audioTracks[0].enabled = false;
                isMicOn = false;
                toggleMicBtn.textContent = '开启麦克风';
            }
        }
        
        // 获取屏幕共享流（仅视频，禁用所有音频捕获）
        screenStream = await navigator.mediaDevices.getDisplayMedia({
            video: {
                cursor: 'always'
            },
            audio: false // 完全禁用屏幕共享的音频捕获，避免任何音频冲突
        });

        // 将屏幕共享流显示在主视频中
        mainVideo.srcObject = screenStream;
        console.log('✅ 成功开始屏幕共享');

        // 监听屏幕共享停止事件
        screenStream.getVideoTracks()[0].onended = () => {
            shareScreenBtn.textContent = '共享屏幕';
            isSharingScreen = false;
            console.log('📺 屏幕共享已停止');
            
            // 恢复麦克风音频（保持关闭状态，让用户手动开启）
            if (localStream) {
                const audioTracks = localStream.getAudioTracks();
                if (audioTracks.length > 0) {
                    audioTracks[0].enabled = false; // 保持关闭状态
                    isMicOn = false;
                    toggleMicBtn.textContent = '开启麦克风';
                }
            }
        };

        shareScreenBtn.textContent = '停止共享';
        isSharingScreen = true;
        console.log('🎬 屏幕共享已启动');
    } catch (error) {
        console.error('❌ 屏幕共享失败:', error);
        alert('无法开始屏幕共享，请检查权限设置');
    }
}

// 切换麦克风
function toggleMic() {
    if (localStream) {
        const audioTracks = localStream.getAudioTracks();
        if (audioTracks.length > 0) {
            const isEnabled = audioTracks[0].enabled;
            audioTracks[0].enabled = !isEnabled;
            isMicOn = !isEnabled;
            toggleMicBtn.textContent = isMicOn ? '关闭麦克风' : '开启麦克风';
            console.log(isMicOn ? '麦克风已开启' : '麦克风已关闭');
        }
    }
}

// 切换扬声器
function toggleSpeaker() {
    // 这里简化处理，实际应用中需要控制所有远程流的音频输出
    isSpeakerOn = !isSpeakerOn;
    toggleSpeakerBtn.textContent = isSpeakerOn ? '关闭扬声器' : '开启扬声器';
    console.log(isSpeakerOn ? '扬声器已开启' : '扬声器已关闭');
}

// 更新参会人数
function updateParticipantCount() {
    participantCountEl.textContent = `在线人数: ${participantCount}`;
}



// 添加远程视频
function addRemoteVideo(participantId, stream) {
    // 创建视频元素
    const videoContainer = document.createElement('div');
    videoContainer.className = 'participant-video';
    videoContainer.id = `participant-${participantId}`;

    const video = document.createElement('video');
    video.autoplay = true;
    video.playsinline = true;
    video.srcObject = stream;

    const videoInfo = document.createElement('div');
    videoInfo.className = 'video-info';

    const username = document.createElement('span');
    username.className = 'username';
    username.textContent = `参会者 ${participantId}`;

    const audioIndicator = document.createElement('span');
    audioIndicator.className = 'audio-indicator';
    audioIndicator.innerHTML = '<i class="mic-icon"></i>';

    videoInfo.appendChild(username);
    videoInfo.appendChild(audioIndicator);
    videoContainer.appendChild(video);
    videoContainer.appendChild(videoInfo);

    participantsGrid.appendChild(videoContainer);
}

// 移除远程视频
function removeRemoteVideo(participantId) {
    const videoContainer = document.getElementById(`participant-${participantId}`);
    if (videoContainer) {
        videoContainer.remove();
    }
}

// 模拟信令服务器
class MockSignalingServer {
    constructor() {
        this.participants = new Map();
        this.onMessage = null;
    }

    join(participantId) {
        this.participants.set(participantId, true);
        console.log(`参与者 ${participantId} 加入会议`);
        this.broadcast('user-joined', { participantId });
    }

    leave(participantId) {
        this.participants.delete(participantId);
        console.log(`参与者 ${participantId} 离开会议`);
        this.broadcast('user-left', { participantId });
    }

    send(message) {
        console.log('模拟发送信令:', message);
        // 模拟延迟
        setTimeout(() => {
            this.handleMessage(message);
        }, 100);
    }

    broadcast(type, data) {
        const message = { type, data };
        console.log('模拟广播信令:', message);
        // 模拟延迟
        setTimeout(() => {
            this.handleMessage(message);
        }, 100);
    }

    handleMessage(message) {
        if (this.onMessage) {
            this.onMessage(message);
        }
    }
}

// 信令服务器实例
const signalingServer = new MockSignalingServer();

// 本地参与者ID
let localParticipantId;

// 初始化信令服务器
function initSignaling() {
    signalingServer.onMessage = handleSignalingMessage;
}

// 处理信令消息
function handleSignalingMessage(message) {
    const { type, data } = message;
    
    switch (type) {
        case 'user-joined':
            handleUserJoined(data.participantId);
            break;
        case 'user-left':
            handleUserLeft(data.participantId);
            break;
        case 'offer':
            handleOffer(data.participantId, data.offer);
            break;
        case 'answer':
            handleAnswer(data.participantId, data.answer);
            break;
        case 'ice-candidate':
            handleIceCandidate(data.participantId, data.candidate);
            break;
        default:
            console.log('未知信令类型:', type);
    }
}

// 处理新用户加入
function handleUserJoined(participantId) {
    if (participantId !== localParticipantId) {
        console.log(`新用户加入: ${participantId}`);
        // 生成随机用户名（实际应用中应该从信令服务器获取）
        const randomName = `参会者${Math.floor(Math.random() * 1000)}`;
        // 添加到参会成员列表
        addParticipant(participantId, randomName);
        // 发送offer给新用户
        createOffer(participantId);
    }
}

// 处理用户离开
function handleUserLeft(participantId) {
    console.log(`用户离开: ${participantId}`);
    // 移除远程视频
    removeRemoteVideo(participantId);
    // 关闭对等连接
    const pc = peerConnections.get(participantId);
    if (pc) {
        pc.close();
        peerConnections.delete(participantId);
    }
    // 从参会成员列表中移除
    removeParticipant(participantId);
}

// 创建offer
async function createOffer(participantId) {
    try {
        const pc = createPeerConnection(participantId);
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        
        // 发送offer给远程参与者（实际应用中通过信令服务器）
        signalingServer.send({
            type: 'offer',
            data: {
                participantId: localParticipantId,
                targetId: participantId,
                offer
            }
        });
    } catch (error) {
        console.error('创建offer失败:', error);
    }
}

// 处理offer
async function handleOffer(participantId, offer) {
    try {
        const pc = createPeerConnection(participantId);
        await pc.setRemoteDescription(new RTCSessionDescription(offer));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        
        // 发送answer给远程参与者（实际应用中通过信令服务器）
        signalingServer.send({
            type: 'answer',
            data: {
                participantId: localParticipantId,
                targetId: participantId,
                answer
            }
        });
    } catch (error) {
        console.error('处理offer失败:', error);
    }
}

// 处理answer
async function handleAnswer(participantId, answer) {
    try {
        const pc = peerConnections.get(participantId);
        if (pc) {
            await pc.setRemoteDescription(new RTCSessionDescription(answer));
        }
    } catch (error) {
        console.error('处理answer失败:', error);
    }
}

// 处理ICE候选
async function handleIceCandidate(participantId, candidate) {
    try {
        const pc = peerConnections.get(participantId);
        if (pc) {
            await pc.addIceCandidate(new RTCIceCandidate(candidate));
        }
    } catch (error) {
        console.error('处理ICE候选失败:', error);
    }
}

// 更新离开会议函数
function leaveMeeting() {
    // 停止所有流
    if (localStream) {
        localStream.getTracks().forEach(track => track.stop());
    }
    if (screenStream) {
        screenStream.getTracks().forEach(track => track.stop());
    }

    // 停止语音识别
    stopSpeechRecognition();

    // 离开信令服务器
    if (localParticipantId) {
        signalingServer.leave(localParticipantId);
        // 从参会成员列表中移除当前用户
        removeParticipant(localParticipantId);
    }

    // 关闭所有对等连接
    peerConnections.forEach(pc => pc.close());
    peerConnections.clear();

    // 清空视频元素
    mainVideo.srcObject = null;
    participantsGrid.innerHTML = '';

    // 更新UI
    joinBtn.disabled = false;
    shareScreenBtn.disabled = true;
    toggleMicBtn.disabled = true;
    toggleSpeakerBtn.disabled = true;
    toggleCaptionsBtn.disabled = true;
    toggleFullscreenBtn.disabled = true;
    leaveBtn.disabled = true;
    shareScreenBtn.textContent = '共享屏幕';
    toggleCaptionsBtn.textContent = '开启字幕';
    toggleCaptionsBtn.classList.remove('active');
    captionsContainer.style.display = 'none';
    isSharingScreen = false;
    isCaptionsEnabled = false;
    isFullscreen = false;

    // 清除用户名
    username = '';

    console.log('已离开会议');
}

// 更新创建对等连接函数
function createPeerConnection(participantId) {
    const pc = new RTCPeerConnection({
        iceServers: CONFIG.ICE_SERVERS
    });

    // 添加本地流到对等连接
    if (localStream) {
        localStream.getTracks().forEach(track => {
            pc.addTrack(track, localStream);
        });
    }

    // 监听远程流
    pc.ontrack = (event) => {
        const stream = event.streams[0];
        addRemoteVideo(participantId, stream);
    };

    // 监听ICE候选
    pc.onicecandidate = (event) => {
        if (event.candidate) {
            // 发送ICE候选给远程参与者（实际应用中通过信令服务器）
            signalingServer.send({
                type: 'ice-candidate',
                data: {
                    participantId: localParticipantId,
                    targetId: participantId,
                    candidate: event.candidate
                }
            });
        }
    };

    // 监听连接状态变化
    pc.onconnectionstatechange = () => {
        console.log('连接状态:', pc.connectionState);
    };

    peerConnections.set(participantId, pc);
    return pc;
}

// 模拟获取远程参与者流
function simulateRemoteParticipant() {
    // 这里仅用于演示，实际应用中需要通过信令服务器获取远程流
    const participantId = `user-${Math.floor(Math.random() * 10000)}`;
    signalingServer.join(participantId);
}

// 初始化应用
init();

// 取消自动模拟远程参与者，避免参会人数随机增加
// setTimeout(simulateRemoteParticipant, 2000);

// 说明：
// 1. 本代码实现了基本的屏幕共享和音频共享功能
// 2. 集成了WebRTC实时通信，包括：
//    - 对等连接管理
//    - Offer/Answer交换
//    - ICE候选交换
//    - 模拟信令服务器
// 3. 要支持5000人同时在线，需要使用SFU（Selective Forwarding Unit）架构，而不是点对点的Mesh架构
// 4. SFU架构的核心优势：
//    - 每个客户端只需要与SFU服务器建立一个连接
//    - SFU服务器负责转发音视频流给其他参与者
//    - 支持大规模并发，适合5000人以上的会议
// 5. 推荐的SFU解决方案：
//    - 开源方案：Mediasoup、Janus、Jitsi Videobridge、Pion WebRTC
//    - 云服务：Twilio Video、Zoom API、Agora、Daily.co
// 6. 对于5000人规模的部署，需要考虑：
//    - 高可用的SFU集群部署
//    - 基于地域的负载均衡
//    - 自适应比特率（ABR）算法
//    - 选择性订阅（只订阅当前说话者的视频）
//    - 分层编码（SVC）支持
//    - 硬件加速（GPU编码/解码）
//    - 足够的服务器带宽和CPU资源
// 7. 浏览器兼容性：
//    - 支持Chrome、Firefox、Safari、Edge等现代浏览器
//    - 需要HTTPS环境才能使用媒体设备API
//    - 屏幕共享功能在不同浏览器中可能有差异
// 8. 扩展建议：
//    - 添加聊天功能
//    - 添加举手功能
//    - 添加录制功能
//    - 添加虚拟背景
//    - 添加美颜滤镜
//    - 添加实时字幕
//    - 添加 breakout rooms 功能