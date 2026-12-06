const levelRegistry = [
  { id: 'paper-flight-01', title: '风信试炼', module: 'paper-flight', fragmentReward: 1, status: 'playable', nextHook: '果香从第二道门的缝隙里飘了出来。' },
  { id: 'fruit-rain-02', title: '果雨庭院', module: 'fruit-slice', fragmentReward: 1, status: 'playable' },
  { id: 'starlight-workshop-03', title: '星灯工坊', module: 'merge', fragmentReward: 1, status: 'playable' },
  { id: 'bubble-light-04', title: '泡光迷城', module: 'bubble-battle', fragmentReward: 1, status: 'playable' },
  { id: 'light-run-05', title: '逐光长街', module: 'side-runner', fragmentReward: 1, status: 'playable' },
  { id: 'ocean-run-06', title: '潮线航路', module: 'three-lane-runner', fragmentReward: 1, status: 'playable' }
];

const $ = (id) => document.getElementById(id);
// Safari 15.4 之前及部分鸿蒙 WebView 没有 CanvasRenderingContext2D.roundRect。
// 背景会先被画出，但角色/障碍绘制到 roundRect 时会抛错，玩家因此只看到空场景。
function canvasRoundRectPath(context, x, y, width, height, radius = 0) {
  if (typeof context.roundRect === 'function') {
    context.roundRect(x, y, width, height, radius);
    return;
  }
  const rawRadius = Array.isArray(radius) ? radius[0] : radius;
  const safeRadius = Math.max(0, Math.min(Number(rawRadius) || 0, Math.abs(width) / 2, Math.abs(height) / 2));
  const right = x + width;
  const bottom = y + height;
  context.moveTo(x + safeRadius, y);
  context.lineTo(right - safeRadius, y);
  context.quadraticCurveTo(right, y, right, y + safeRadius);
  context.lineTo(right, bottom - safeRadius);
  context.quadraticCurveTo(right, bottom, right - safeRadius, bottom);
  context.lineTo(x + safeRadius, bottom);
  context.quadraticCurveTo(x, bottom, x, bottom - safeRadius);
  context.lineTo(x, y + safeRadius);
  context.quadraticCurveTo(x, y, x + safeRadius, y);
  context.closePath();
}
const storyCard = $('storyCard');
const gamePanel = $('gamePanel');
const resultCard = $('resultCard');
const finaleStage = $('finaleStage');
const appShell = $('appShell');
const storyStage = $('storyStage');
const portraitSlot = $('portraitSlot');
const systemPortrait = $('systemPortrait');
const guardianPortrait = $('guardianPortrait');
const fragmentCounter = $('fragmentCounter');
const canvas = $('gameCanvas');
const ctx = canvas.getContext('2d');
const playPanelIds = ['gamePanel', 'fruitPanel', 'mergePanel', 'bubblePanel', 'runnerPanel', 'oceanPanel'];
const playViewTargetIds = Object.freeze({ gamePanel: 'gameCanvas', fruitPanel: 'fruitCanvas', mergePanel: 'mergeBoard', bubblePanel: 'bubbleCanvas', runnerPanel: 'runnerCanvas', oceanPanel: 'oceanCanvas' });
const MOBILE_VIEW_STORAGE_KEY = 'echoes-mobile-view-v1';
function isCompactTouchViewport() {
  return window.matchMedia('(max-width: 700px)').matches || (window.matchMedia('(max-width: 980px)').matches && (navigator.maxTouchPoints > 0 || window.matchMedia('(pointer: coarse)').matches));
}
function isShortTouchLandscapeViewport() {
  const touchInput = navigator.maxTouchPoints > 0 || window.matchMedia('(pointer: coarse)').matches;
  return touchInput && window.matchMedia('(orientation: landscape)').matches && Math.min(window.innerWidth, window.innerHeight) <= 600;
}
const mobileViewState = (() => {
  try {
    const saved = JSON.parse(sessionStorage.getItem(MOBILE_VIEW_STORAGE_KEY) || '{}');
    return { zoom: Math.max(70, Math.min(160, Number(saved.zoom) || 100)), locked: Boolean(saved.locked), mode: saved.mode === 'manual' ? 'manual' : 'fit', widths: saved.widths && typeof saved.widths === 'object' ? saved.widths : {}, fitWidths: {} };
  } catch (_) { return { zoom: 100, locked: false, mode: 'fit', widths: {}, fitWidths: {} }; }
})();
function persistMobileViewState() {
  try { sessionStorage.setItem(MOBILE_VIEW_STORAGE_KEY, JSON.stringify({ zoom: mobileViewState.zoom, locked: mobileViewState.locked, mode: mobileViewState.mode, widths: mobileViewState.widths })); } catch (_) {}
}
function updateMobileViewControls() {
  const controls = $('mobileViewControls'); if (!controls) return;
  controls.dataset.zoom = String(mobileViewState.zoom); controls.dataset.locked = String(mobileViewState.locked); controls.dataset.mode = mobileViewState.mode;
  $('viewZoomLabel').textContent = `${mobileViewState.mode === 'fit' ? '适配屏幕' : '自定视野'} · ${mobileViewState.zoom}%${mobileViewState.locked ? ' · 已锁定' : ''}`;
  $('viewLockButton').setAttribute('aria-pressed', String(mobileViewState.locked)); $('viewLockButton').textContent = mobileViewState.locked ? '解锁' : '锁定';
}
function activePlayViewTarget() {
  const panelId = appShell.dataset.playMode; return panelId ? $(playViewTargetIds[panelId]) : null;
}
function clearManagedViewStyle(target) {
  if (!target) return; target.style.removeProperty('width'); target.style.removeProperty('height'); target.style.removeProperty('max-width'); target.style.removeProperty('flex'); target.removeAttribute('data-view-managed');
}
function measureFitWidth(target) {
  const saved = { width: target.style.width, height: target.style.height, maxWidth: target.style.maxWidth, flex: target.style.flex };
  clearManagedViewStyle(target); const width = target.getBoundingClientRect().width;
  target.style.width = saved.width; target.style.height = saved.height; target.style.maxWidth = saved.maxWidth; target.style.flex = saved.flex;
  return width;
}
function applyMobileViewToActive(remeasure = false) {
  updateMobileViewControls();
  const target = activePlayViewTarget(); if (!target) return;
  if (!isCompactTouchViewport()) { clearManagedViewStyle(target); return; }
  const targetId = target.id;
  // 锁定期间切关或重绘时不得拿当前锁定宽度覆盖适配基准；只有解锁状态的
  // 真实 viewport 变化，或第一次遇到该玩法时，才重新测量自然宽度。
  if ((!mobileViewState.locked && remeasure) || !mobileViewState.fitWidths[targetId]) mobileViewState.fitWidths[targetId] = Math.max(1, measureFitWidth(target));
  if (mobileViewState.mode === 'fit' && !mobileViewState.locked) { clearManagedViewStyle(target); return; }
  let width = mobileViewState.fitWidths[targetId] * mobileViewState.zoom / 100;
  if (mobileViewState.locked) {
    if (!mobileViewState.widths[targetId]) mobileViewState.widths[targetId] = width;
    width = mobileViewState.widths[targetId];
  }
  width = Math.min(width, Math.max(1, window.innerWidth - 20));
  target.style.width = `${Math.max(1, Math.round(width))}px`; target.style.height = 'auto'; target.style.maxWidth = 'none'; target.style.flex = '0 0 auto'; target.dataset.viewManaged = 'true';
  requestAnimationFrame(() => { const panel = target.closest('.game-panel'); if (panel) panel.scrollLeft = 0; });
}
function hidePlayPanels() { playPanelIds.forEach(id => $(id)?.classList.add('hidden')); delete appShell.dataset.playMode; }
function showPlayPanel(id) {
  playPanelIds.forEach(panelId => $(panelId)?.classList.add('hidden')); appShell.dataset.playMode = id;
  const panel = $(id); panel?.classList.remove('hidden'); if (!panel) return;
  panel.scrollTop = 0; panel.scrollLeft = 0; requestAnimationFrame(() => { panel.scrollTop = 0; applyMobileViewToActive(true); });
}
function deferRuntimeImage(image, source) {
  image.dataset.src = source;
  return image;
}
function ensureRuntimeImage(image, priority = 'auto') {
  image.fetchPriority = priority;
  if (!image.getAttribute('src')) image.src = image.dataset.src;
}
function ensureWorldRuntimeAssets(key, priority = 'low') {
  if (key === 'wind') ensureRuntimeImage(gameplayBackground, priority);
  else if (key === 'fruit') ensureRuntimeImage(fruitBackground, priority);
  else if (key === 'bubble') {
    ensureRuntimeImage(bubbleBackground, priority);
    if (priority === 'high') ensureRuntimeImage(bubbleOutfitImage, priority);
  } else if (key === 'runner') ensureRuntimeImage(runnerBackground, priority);
  else if (key === 'ocean') ensureRuntimeImage(oceanBackground, priority);
}
const W = canvas.width, H = canvas.height;
const gameplayBackground = deferRuntimeImage(new Image(), './assets/paper-flight-background-runtime.webp');
let gameplayBackgroundReady = false;
gameplayBackground.addEventListener('load', () => { gameplayBackgroundReady = true; });

let fragments = 0;
const completedWorlds = new Set();
let scene = 'story';
let storyStep = 0;
let raf = 0;
let dragging = false;
let lastTime = 0;
let lastPullSoundAt = 0;
let typeTimer = null;
let typeComplete = null;
let robotReactionIndex = 0;
let guardianReactionIndex = 0;
let assistedStage = false;
let assistMode = 'paper';
let assistReturnScene = '';

function awardFragment(worldId) {
  completedWorlds.add(worldId);
  fragments = completedWorlds.size;
  fragmentCounter.innerHTML = `回归碎片 <b>${fragments}</b>`;
  updateJourneyHubEntry();
}

function updateJourneyHubEntry() {
  const button = $('journeyHubButton');
  if (!button) return;
  button.classList.toggle('hidden', completedWorlds.size !== levelRegistry.length);
  updateWorldHubProgress();
}

const worldHubEntries = Object.freeze([
  Object.freeze({ id: 'wind', button: 'selectWindWorld', order: '01', name: '风信世界' }),
  Object.freeze({ id: 'fruit', button: 'selectFruitWorld', order: '02', name: '果雨庭院' }),
  Object.freeze({ id: 'merge', button: 'selectMergeWorld', order: '03', name: '星灯工坊' }),
  Object.freeze({ id: 'bubble', button: 'selectWorld04', order: '04', name: '泡光迷城' }),
  Object.freeze({ id: 'runner', button: 'selectRunnerWorld', order: '05', name: '逐光长街' }),
  Object.freeze({ id: 'ocean', button: 'selectOceanWorld', order: '06', name: '潮线航路' })
]);
function updateWorldHubProgress() {
  const firstIncomplete = worldHubEntries.find(entry => !completedWorlds.has(entry.id));
  worldHubEntries.forEach(entry => {
    const card = $(entry.button);
    if (!card) return;
    const completed = completedWorlds.has(entry.id);
    const recommended = !completed && firstIncomplete?.id === entry.id;
    card.classList.toggle('completed', completed);
    card.classList.toggle('recommended', recommended);
    card.dataset.progressState = completed ? 'completed' : recommended ? 'recommended' : 'open';
    const status = card.querySelector('small');
    const action = card.querySelector('.world-action');
    if (status) status.textContent = completed ? `已回应 · 世界 ${entry.order}` : recommended ? `推荐下一站 · 世界 ${entry.order}` : `自由选择 · 世界 ${entry.order}`;
    if (action) action.textContent = completed ? '再次进入 ↻' : recommended ? '按顺序进入 →' : '进入世界 →';
    card.setAttribute('aria-label', `${entry.name}，${completed ? '已获得回归碎片，可以重新进入' : recommended ? '推荐的下一站' : '可以自由进入'}`);
  });
  const count = completedWorlds.size;
  const progress = $('hubProgress');
  progress?.setAttribute('aria-valuenow', String(count));
  if ($('hubProgressText')) $('hubProgressText').textContent = `${count} / ${worldHubEntries.length} 世界已回应`;
  if ($('hubProgressHint')) $('hubProgressHint').textContent = firstIncomplete ? `推荐下一站：${firstIncomplete.name}` : '六枚碎片已齐，归途之门正在等待';
  if ($('hubProgressFill')) $('hubProgressFill').style.width = `${count / worldHubEntries.length * 100}%`;
}

const audio = {
  context: null,
  master: null,
  musicEnabled: true,
  sfxEnabled: true,
  currentTheme: 'space',
  volume: .68,
  unlocked: false,
  userGestureSeen: false,
  playPromise: null,
  bgmState: 'waiting',
  bubbleTrackIndex: 0,
  bubbleNaturalAdvances: 0
};
const bgmPlayer = $('bgmPlayer');
const bubbleMusicPlaylist = [];
function activeMusicEntry() {
  return bubbleMusicPlaylist[audio.bubbleTrackIndex];
}
function activeMusicLabel() {
  return activeMusicEntry()?.name || '';
}
function updateMusicPresentation() {
  const position = bubbleMusicPlaylist.length
    ? '第 ' + (audio.bubbleTrackIndex + 1) + ' / ' + bubbleMusicPlaylist.length + ' 首'
    : '未选歌';
  bgmPlayer.title = activeMusicLabel() || '背景音乐';
  $('bubbleTrackStatus').textContent = '♫ 本地歌单 · ' + position;
  $('bubbleTrackControlLabel').textContent = position;
}
$('localMusicFiles').addEventListener('change', (event) => {
  const files = Array.from(event.target.files);
  if (!files.length) return;
  const previous = bubbleMusicPlaylist.splice(0);
  bubbleMusicPlaylist.push(...files.map(file => ({ name: file.name, src: URL.createObjectURL(file) })));
  audio.bubbleTrackIndex = 0;
  audio.userGestureSeen = true;
  audio.musicEnabled = true;
  setMusicTheme(audio.currentTheme);
  previous.forEach(track => URL.revokeObjectURL(track.src));
  event.target.value = '';
});
function ensureAudio() {
  if (!audio.context) {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return false;
    audio.context = new AudioContext();
    audio.master = audio.context.createGain();
    audio.master.gain.value = .7;
    audio.master.connect(audio.context.destination);
  }
  if (audio.context.state === 'suspended') audio.context.resume().catch(() => {});
  return true;
}

function playTone(frequency, duration = .16, volume = .045, type = 'sine', destination = audio.master) {
  if (!ensureAudio() || !destination) return;
  const now = audio.context.currentTime;
  const oscillator = audio.context.createOscillator();
  const gain = audio.context.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, now);
  gain.gain.setValueAtTime(.0001, now);
  gain.gain.exponentialRampToValueAtTime(volume, now + .018);
  gain.gain.exponentialRampToValueAtTime(.0001, now + duration);
  oscillator.connect(gain).connect(destination);
  oscillator.start(now);
  oscillator.stop(now + duration + .03);
}

function playNoise(duration = .12, volume = .035, highpass = 700) {
  if (!ensureAudio()) return;
  const sampleRate = audio.context.sampleRate;
  const buffer = audio.context.createBuffer(1, Math.ceil(sampleRate * duration), sampleRate);
  const data = buffer.getChannelData(0);
  for (let index = 0; index < data.length; index += 1) data[index] = (Math.random() * 2 - 1) * (1 - index / data.length);
  const source = audio.context.createBufferSource(); const filter = audio.context.createBiquadFilter(); const gain = audio.context.createGain();
  filter.type = 'highpass'; filter.frequency.value = highpass; gain.gain.value = volume;
  source.buffer = buffer; source.connect(filter).connect(gain).connect(audio.master); source.start();
}

function playSfx(kind, strength = .5) {
  if (!audio.sfxEnabled) return;
  const sounds = {
    pull: () => playTone(90 + strength * 85, .07, .018, 'triangle'),
    launch: () => { playTone(210, .2, .05, 'sawtooth'); setTimeout(() => playTone(390, .12, .025, 'sine'), 55); },
    hit: () => { playTone(660, .14, .045); setTimeout(() => playTone(880, .2, .035), 70); },
    success: () => [523.25, 659.25, 783.99].forEach((note, index) => setTimeout(() => playTone(note, .28, .04), index * 110)),
    fail: () => { playTone(220, .25, .035, 'triangle'); setTimeout(() => playTone(164.81, .32, .035, 'triangle'), 120); },
    dialogue: () => { playTone(246.94, .42, .013, 'sine'); setTimeout(() => playTone(369.99, .3, .008, 'sine'), 90); },
    slice: () => { playNoise(.11, .045, 850); playTone(128, .09, .022, 'triangle'); setTimeout(() => playTone(210, .07, .014, 'sine'), 24); }
  };
  sounds[kind]?.();
}

function startBgm() {
  if (!audio.musicEnabled) return Promise.resolve(false);
  if (!bgmPlayer.getAttribute('src')) return Promise.resolve(false);
  if (!bgmPlayer.paused && !bgmPlayer.ended) { audio.unlocked = true; audio.bgmState = 'playing'; updateAudioControls(); return Promise.resolve(true); }
  if (audio.playPromise) return audio.playPromise;
  bgmPlayer.muted = false; bgmPlayer.defaultMuted = false; bgmPlayer.volume = audio.volume;
  audio.bgmState = 'loading'; updateAudioControls();
  let attempt;
  try { attempt = bgmPlayer.play(); } catch (_) { audio.bgmState = 'waiting'; updateAudioControls(); return Promise.resolve(false); }
  audio.playPromise = Promise.resolve(attempt).then(() => {
    const playing = !bgmPlayer.paused && !bgmPlayer.ended;
    audio.unlocked = playing; audio.bgmState = playing ? 'playing' : 'waiting'; updateAudioControls(); return playing;
  }).catch(() => { audio.unlocked = false; audio.bgmState = bgmPlayer.error ? 'failed' : 'waiting'; updateAudioControls(); return false; })
    .finally(() => { audio.playPromise = null; });
  return audio.playPromise;
}
function unlockBgm(event) {
  // 音乐开关必须只由自身 click 处理；否则捕获阶段 pointerdown 先播放，随后 click 会把刚播放的音乐再次关闭。
  if (event?.target?.closest?.('#musicToggle, #mobileMusicButton')) return;
  audio.userGestureSeen = true; ensureAudio();
  if (!audio.musicEnabled || isBgmPlaying() || audio.bgmState === 'loading') return;
  startBgm();
}
function stopBgm() { bgmPlayer.pause(); audio.bgmState = 'off'; audio.unlocked = false; updateAudioControls(); }
function isBgmPlaying() { return audio.bgmState === 'playing' && !bgmPlayer.paused && !bgmPlayer.ended; }
function setMusicTheme(theme, { restart = false } = {}) {
  const continuousWorldTheme = {
    result: 'trial',
    'fruit-result': 'fruit',
    'merge-result': 'merge',
    'bubble-result': 'bubble',
    'runner-result': 'runner',
    'ocean-result': 'ocean'
  }[scene];
  if (continuousWorldTheme && theme === 'space') theme = continuousWorldTheme;
  audio.currentTheme = theme; const next = activeMusicEntry(); if (!next) { updateMusicPresentation(); return; }
  const changed = bgmPlayer.getAttribute('src') !== next.src;
  audio.currentTheme = theme;
  if (changed) {
    audio.playPromise = null;
    bgmPlayer.src = next.src;
    bgmPlayer.load();
    audio.bgmState = 'waiting';
  }
  if (restart) {
    try { bgmPlayer.currentTime = 0; } catch (_) {}
  }
  bgmPlayer.loop = false; bgmPlayer.muted = false; bgmPlayer.volume = audio.volume; updateMusicPresentation();
  if (audio.musicEnabled && audio.userGestureSeen && (changed || (!isBgmPlaying() && audio.bgmState !== 'loading'))) startBgm();
  requestAnimationFrame(updateOrientationPrompt);
}

function advanceBubblePlaylistFromNaturalEnd() {
  if (!bubbleMusicPlaylist.length || !audio.musicEnabled || !bgmPlayer.ended) return false;
  audio.bubbleTrackIndex = (audio.bubbleTrackIndex + 1) % bubbleMusicPlaylist.length;
  audio.bubbleNaturalAdvances += 1;
  const next = activeMusicEntry('bubble');
  audio.playPromise = null;
  bgmPlayer.src = next.src;
  bgmPlayer.load();
  bgmPlayer.loop = false;
  bgmPlayer.muted = false;
  bgmPlayer.volume = audio.volume;
  audio.bgmState = 'waiting';
  updateMusicPresentation();
  updateAudioControls();
  if (audio.userGestureSeen) startBgm();
  return true;
}

function changeBubbleTrack(offset) {
  if (audio.currentTheme !== 'bubble' || !bubbleMusicPlaylist.length) return false;
  audio.userGestureSeen = true;
  audio.bubbleTrackIndex = (audio.bubbleTrackIndex + offset + bubbleMusicPlaylist.length) % bubbleMusicPlaylist.length;
  const next = activeMusicEntry('bubble');
  audio.playPromise = null;
  bgmPlayer.src = next.src;
  bgmPlayer.load();
  bgmPlayer.loop = false;
  bgmPlayer.muted = false;
  bgmPlayer.volume = audio.volume;
  audio.bgmState = audio.musicEnabled ? 'waiting' : 'off';
  updateMusicPresentation();
  updateAudioControls();
  playSfx('hit');
  if (audio.musicEnabled) startBgm();
  return true;
}

let appOrientationLocked = false;
const appleTouchDevice = /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function unlockScreenOrientation() {
  try { if (screen.orientation && typeof screen.orientation.unlock === 'function') screen.orientation.unlock(); } catch (_) {}
}
function updateOrientationPrompt() {
  // 横屏改为右侧常驻按钮自愿触发，不再用遮罩阻塞手机游戏操作。
  $('rotateOverlay').classList.add('hidden');
  const landscape = window.matchMedia('(orientation: landscape)').matches;
  document.body.classList.remove('forced-landscape');
  const button = $('mobileLandscapeButton'); button.dataset.locked = String(appOrientationLocked);
  button.querySelector('span').textContent = appOrientationLocked ? '解锁旋转' : landscape ? '当前横屏' : '横置手机';
  button.setAttribute('aria-label', appOrientationLocked ? '解除网页全屏与横屏方向锁定' : landscape ? '当前已横屏；可继续自由旋转手机' : '横置手机游玩；iPhone 请先关闭竖排方向锁定');
}
async function requestLandscapePlay() {
  unlockBgm();
  const buttonLabel = $('mobileLandscapeButton').querySelector('span');
  if (appOrientationLocked) {
    unlockScreenOrientation();
    try { if (document.fullscreenElement && document.exitFullscreen) await document.exitFullscreen(); } catch (_) {}
    appOrientationLocked = false; updateOrientationPrompt(); buttonLabel.textContent = window.matchMedia('(orientation: landscape)').matches ? '当前横屏' : '旋转已解锁'; return;
  }
  let locked = false;
  try { if (!document.fullscreenElement && document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen(); } catch (_) {}
  // Apple 手机通常不允许网页强制全屏/方向锁；支持的设备只锁定“横屏族”，不锁死左/右方向。
  try { if (!appleTouchDevice && screen.orientation?.lock) { await screen.orientation.lock('landscape'); locked = true; } } catch (_) {}
  appOrientationLocked = locked;
  $('rotateOverlay').dataset.dismissed = 'true';
  await new Promise(resolve => setTimeout(resolve, 180));
  updateOrientationPrompt();
  if (!window.matchMedia('(orientation: landscape)').matches) {
    buttonLabel.textContent = locked ? '请横置手机' : '关闭竖屏锁后横置';
    $('mobileLandscapeButton').setAttribute('aria-label', '浏览器不能替你强制旋转；请关闭竖排方向锁定，再把手机横过来');
  }
}

function updateAudioControls() {
  const waitingForGesture = audio.musicEnabled && !isBgmPlaying();
  const musicLabel = !audio.musicEnabled ? '音乐：关' : audio.bgmState === 'loading' ? '音乐加载中' : audio.bgmState === 'failed' ? '播放失败' : waitingForGesture ? '点击开启音乐' : '正在播放';
  $('musicToggle').querySelector('span').textContent = musicLabel;
  $('musicToggle').setAttribute('aria-label', musicLabel);
  $('musicToggle').title = '背景音乐';
  $('musicToggle').setAttribute('aria-pressed', String(audio.musicEnabled));
  $('musicToggle').classList.toggle('needs-audio-unlock', waitingForGesture);
  $('sfxToggle').querySelector('span').textContent = `音效：${audio.sfxEnabled ? '开' : '关'}`;
  $('sfxToggle').setAttribute('aria-label', `音效：${audio.sfxEnabled ? '开' : '关'}`);
  $('sfxToggle').setAttribute('aria-pressed', String(audio.sfxEnabled));
  $('musicVolume').value = String(Math.round(audio.volume * 100));
  const mobileMusicLabel = !audio.musicEnabled ? '音乐关闭' : audio.bgmState === 'loading' ? '音乐加载中' : audio.bgmState === 'failed' ? '播放失败' : waitingForGesture ? '开启音乐' : '正在播放';
  $('mobileMusicButton').querySelector('span').textContent = mobileMusicLabel;
  $('mobileMusicButton').setAttribute('aria-label', mobileMusicLabel);
  $('mobileMusicButton').title = '背景音乐';
  $('mobileMusicButton').dataset.state = audio.bgmState;
  updateMusicPresentation();
}

const launch = { x: 165, y: 410 };
const stageConfigs = [
  { title: '初识风向', attempts: 3, gravity: .18, wind: .008, targets: [[420, 390], [650, 360]], memory: '你想起第一次把一张废纸折出尖角。' },
  { title: '穿过云隙', attempts: 3, gravity: .20, wind: .012, targets: [[390, 430], [590, 330], [760, 420]], memory: '你想起曾在课桌下悄悄比较谁飞得更远。' },
  { title: '逆风来信', attempts: 3, gravity: .22, wind: .018, targets: [[410, 350], [610, 450], [790, 300]], memory: '你想起纸翼撞上窗户后，大家压低声音笑成一团。' },
  { title: '暮云回旋', attempts: 4, gravity: .24, wind: .024, targets: [[370, 440], [535, 300], [690, 395], [835, 285]], memory: '你想起放学前，把没说出口的话折进了机翼。' },
  { title: '越过钟楼', attempts: 4, gravity: .255, wind: .03, targets: [[350, 370], [500, 455], [650, 320], [790, 410], [875, 270]], memory: '那架纸飞机最后落在哪里，你终于又记起来了。' }
];
const game = {
  stage: 1,
  attempts: 3,
  collected: 0,
  targets: [],
  plane: null,
  message: '',
  messageUntil: 0,
  finished: false,
  failed: false
};

const story = [
  { backdrop: 'space', portrait: null, chapter: '序章｜无人回应的地方', title: '你在一片没有边界的空间里醒来。', copy: '远处漂着许多熄灭的门。门后偶尔传来熟悉的按键声，却怎么也想不起它们属于哪段时光。', choices: [{ text: '有人吗？', next: 1 }] },
  { backdrop: 'space', portrait: 'system', chapter: '未知来客｜首次接触', title: '「终于听见你了。」', copy: '一台圆滚滚的小机器人从光里探出头，先确认你安然无恙，却没有急着解释四周。', choices: [{ text: '你是谁？', next: 2 }] },
  { backdrop: 'space', portrait: 'system', chapter: '小时｜身份确认', title: '「我叫小时。」', copy: '「不是催促你计时的小时，是替你保存那些曾被好好活过的小时。我负责记录世界的回响，也会在你需要时提供没有代价的系统援助。」', choices: [{ text: '这里是什么地方？', next: 3 }] },
  { backdrop: 'space', portrait: 'system', chapter: '小时｜正在熄灭的世界', title: '「这些门，曾经都因你们的游玩而亮着。」', copy: '很久没有人回应后，游戏世界失去了维持运转的回响。它们并不要求所有人留下，只希望有人再次认真完成一局。', choices: [{ text: '闯关能救它们吗？', next: 4 }] },
  { backdrop: 'space', portrait: 'system', chapter: '小时｜归途有回声', title: '「你给世界能量，世界把记忆还给你。」', copy: '每次通关都会凝成一枚回归碎片，也会唤醒一段你曾遗忘的时光。我建议从风信世界开始，但选择权属于你。', choices: [{ text: '按推荐顺序出发', next: 5 }, { text: '选择一个世界', action: 'worldHub', secondary: true }] },
  { backdrop: 'trial', portrait: null, chapter: '第一章｜风信试炼', title: '风声先一步穿过门缝。', copy: '空间像一张纸被翻到背面。云层、钟楼和四散的信件在暮色中显现。', choices: [{ text: '循着风声前进', next: 6 }] },
  { backdrop: 'trial', portrait: 'guardian', chapter: '风信世界｜初次相遇', title: '守望者按住一封险些飞走的信。', copy: '它抬头确认你并非迷失的风影，安静地等你先开口。', choices: [{ text: '你是谁？', next: 7 }] },
  { backdrop: 'trial', portrait: 'guardian', chapter: '守望者｜身份确认', title: '「我是替这里保管方向的人。」', copy: '「大家叫我风信守望者。有人折起纸翼时，我替它记住去处；有人把游戏忘在身后时，我就守着最后一封没有送出的信。」', choices: [{ text: '这里发生了什么？', next: 8 }] },
  { backdrop: 'trial', portrait: 'guardian', chapter: '守望者｜失向的来信', title: '「今天的信，一封都没能越过钟楼。」', copy: '守望者身后的风印正逐个暗下去。失去回应后，纸翼再也找不到穿过云层的方向。', choices: [{ text: '我能做什么？', next: 9 }] },
  { backdrop: 'trial', portrait: 'guardian', chapter: '守望者｜试炼契约', title: '「让纸飞机重新找到方向。」', copy: '依次点亮五段风路，完成五关风信试炼，世界出口才会完全开启。届时你将得到这一世界的回归碎片。', choices: [{ text: '开始试炼', action: 'startGame' }] }
];

const robotReactions = ['我在听。', '别担心，小时会替你保存这一程。', '先从一架纸飞机开始吧。'];
const guardianProfiles = {
  wind: {
    asset: './assets/paper-flight-guardian-runtime.webp',
    alt: '由折纸、信封与风带组成的风信守望者',
    caption: '风信守望者',
    reactions: ['风向正在改变。', '纸会记得你给它的方向。', '钟楼那边，就是出口。']
  },
  fruit: {
    asset: './assets/fruit-guardian-runtime.webp',
    alt: '抱着果篮的果雨看守者',
    caption: '果雨看守者',
    reactions: ['真正的果实会带着暖色的光。', '落下一枚也没关系，下一阵果雨还会来。', '影果没有香气，挥刀前再看一眼。']
  },
  merge: {
    asset: './assets/merge-guardian-runtime.webp',
    alt: '抱着星灯的工坊守护者星灯匠',
    caption: '星灯匠',
    reactions: ['同样的微光相遇，才会成为更亮的一盏灯。', '工作台不催你，先替下一次合成留出位置。', '每一次重排，都在把记忆拼回来。']
  },
  bubble: {
    asset: './assets/bubble-guardian-runtime.webp',
    alt: '圆滚滚的泡光引路灵',
    caption: '泡光引路灵',
    reactions: ['水巷的回声会提前告诉你泡光要往哪里散。', '被围住也不代表结束，下一条生命会在起点亮起。', '换一套喜欢的装束吧，它不改变胜负，只改变心情。']
  },
  runner: {
    asset: './assets/runner-guardian-runtime.webp',
    alt: '守在归家路灯旁的路灯守望者',
    caption: '路灯守望者',
    reactions: ['看见矮障就跳，看见高障就俯身。', '灯熄了还能再点亮，长街不会因为一次跌倒消失。', '别只盯着脚下，下一盏灯已经在前面等你。']
  },
  ocean: {
    asset: './assets/ocean-guardian-runtime.webp',
    alt: '站在三条航道之间的潮汐领航员',
    caption: '潮汐领航员',
    reactions: ['浪障要跃过，低帆要俯身穿过。', '三条航道都通向灯塔，只是风浪不同。', '船灯暗了就重新点亮，潮线会记得你的方向。']
  }
};
let activeGuardianKey = 'wind';
let guardianAssetRequest = 0;

function setGuardianProfile(key) {
  const profile = guardianProfiles[key];
  if (!profile) return;
  activeGuardianKey = key;
  const image = guardianPortrait.querySelector('img');
  image.loading = 'eager';
  image.fetchPriority = 'high';
  image.alt = profile.alt;
  guardianPortrait.setAttribute('aria-label', `和${profile.caption}互动`);
  guardianPortrait.querySelector('figcaption').innerHTML = `${profile.caption} <small>点击它</small>`;
  // 同一位守护者的每句对白都复用已发出的图片请求，避免慢网下反复重排、出现破图。
  if (image.dataset.guardianKey === key && guardianPortrait.dataset.assetState !== 'failed') return;
  image.dataset.guardianKey = key;
  image.hidden = true;
  guardianPortrait.dataset.assetState = 'loading';
  const requestId = ++guardianAssetRequest;
  const fallback = profile.asset.replace('-runtime.webp', '-card.webp');
  let runtimeFailed = false;
  const commit = (src, state = 'ready') => {
    if (requestId !== guardianAssetRequest) return;
    const reveal = () => {
      if (requestId !== guardianAssetRequest || image.getAttribute('src') !== src) return;
      image.hidden = false;
      guardianPortrait.dataset.assetState = runtimeFailed && state === 'preview' ? 'fallback' : state;
      if (key === 'bubble') ensureRuntimeImage(bubbleOutfitImage, 'high');
    };
    image.addEventListener('load', reveal, { once: true });
    image.addEventListener('error', () => {
      if (requestId !== guardianAssetRequest || image.getAttribute('src') !== src) return;
      image.hidden = true;
      guardianPortrait.dataset.assetState = 'failed';
    }, { once: true });
    image.src = src;
    if (image.complete && image.naturalWidth) reveal();
  };
  const loader = new Image();
  loader.decoding = 'async';
  loader.fetchPriority = 'high';
  // 慢网先展示约几十 KB 的卡片预览，高清立绘在后台完成后无缝替换，避免对白已出现而角色仍空白。
  commit(fallback, 'preview');
  loader.addEventListener('load', () => commit(profile.asset), { once: true });
  loader.addEventListener('error', () => {
    if (requestId !== guardianAssetRequest) return;
    runtimeFailed = true;
    if (!image.hidden && image.getAttribute('src') === fallback) guardianPortrait.dataset.assetState = 'fallback';
  }, { once: true });
  loader.src = profile.asset;
}

function showGuardianDialogue(key, chapter, title, copy, choiceText, next) {
  setGuardianProfile(key);
  ensureWorldRuntimeAssets(key, 'low');
  setMusicTheme('space');
  hidePlayPanels();
  $('worldHub').classList.add('hidden');
  resultCard.classList.add('hidden');
  storyStage.classList.remove('hidden', 'no-portrait');
  portraitSlot.classList.remove('hidden');
  systemPortrait.classList.add('hidden');
  guardianPortrait.classList.remove('hidden');
  $('storyChapter').textContent = chapter;
  $('storySpeaker').textContent = guardianProfiles[key]?.caption || '守护者';
  storyCard.dataset.voice = 'guardian';
  $('storyTitle').textContent = title;
  setStoryObjective(chapter.includes('初次相遇') ? '相遇 1 / 4' : chapter.includes('身份确认') ? '身份 2 / 4' : chapter.includes('约定') || chapter.includes('规则') ? '约定 4 / 4' : '危机 3 / 4', '对话进度');
  const choices = $('choices');
  choices.innerHTML = '';
  addChoice(choices, choiceText, next);
  revealStoryCopy(copy, choices);
  playSfx('dialogue');
}

function revealStoryCopy(text, choices) {
  clearInterval(typeTimer);
  const copy = $('storyCopy');
  copy.setAttribute('aria-label', text);
  choices.classList.add('waiting');
  choices.setAttribute('aria-busy', 'true');
  [...choices.querySelectorAll('button')].forEach(button => { button.disabled = true; });
  $('storyControlHint').textContent = '文字呈现中 · 点击对话卡可立即显示全文';
  let index = 0;
  const finish = () => {
    clearInterval(typeTimer); typeTimer = null; copy.textContent = text;
    choices.classList.remove('waiting'); choices.setAttribute('aria-busy', 'false');
    [...choices.querySelectorAll('button')].forEach(button => { button.disabled = false; });
    $('storyControlHint').textContent = '请选择下一步'; typeComplete = null;
  };
  typeComplete = finish;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { finish(); return; }
  copy.textContent = '';
  typeTimer = setInterval(() => {
    index += 1; copy.textContent = text.slice(0, index);
    if (index % 4 === 0 && audio.sfxEnabled) playTone(520 + (index % 5) * 28, .035, .009, 'sine');
    if (index >= text.length) finish();
  }, 24);
}

function setStoryObjective(text, label = '当前任务') {
  const objective = $('storyObjective');
  if (!objective) return;
  objective.querySelector('span').textContent = label;
  objective.querySelector('strong').textContent = text;
}

function showStory(index) {
  hideFinaleStage();
  storyStep = index;
  const item = story[index];
  appShell.dataset.backdrop = item.backdrop;
  if (item.backdrop === 'trial') ensureWorldRuntimeAssets('wind', 'low');
  setMusicTheme('space');
  const hasPortrait = Boolean(item.portrait);
  portraitSlot.classList.toggle('hidden', !hasPortrait);
  storyStage.classList.toggle('no-portrait', !hasPortrait);
  systemPortrait.classList.toggle('hidden', item.portrait !== 'system');
  guardianPortrait.classList.toggle('hidden', item.portrait !== 'guardian');
  if (item.portrait === 'guardian') setGuardianProfile('wind');
  $('storyChapter').textContent = item.chapter;
  $('storySpeaker').textContent = item.portrait === 'system' ? '小时' : item.portrait === 'guardian' ? guardianProfiles.wind.caption : '旁白';
  storyCard.dataset.voice = item.portrait || 'narrator';
  $('storyTitle').textContent = item.title;
  const objectives = [
    '呼唤这个空间，找到回去的方法',
    '先确认眼前的小机器人是谁',
    '了解游戏世界与返回现实的条件',
    '弄清闯关为何能帮助这些世界',
    '选择进入第一个游戏世界',
    '穿过入口，前往风信世界',
    '先确认守护者是谁',
    '了解风信世界发生了什么',
    '确认你能如何帮助风信世界',
    '开始五段风信试炼'
  ];
  const windDialogueProgress = ['相遇 1 / 4', '身份 2 / 4', '危机 3 / 4', '约定 4 / 4'];
  setStoryObjective(index >= 6 ? windDialogueProgress[index - 6] : objectives[index] || '继续回应这个世界', index >= 6 ? '对话进度' : '当前任务');
  const choices = $('choices');
  choices.innerHTML = '';
  item.choices.forEach((choice) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `choice-button${choice.secondary ? ' secondary' : ''}`;
    button.textContent = choice.text;
    button.addEventListener('click', () => choice.action === 'startGame' ? startGame() : choice.action === 'worldHub' ? showWorldHub() : showStory(choice.next));
    choices.append(button);
  });
  revealStoryCopy(item.copy, choices);
  playSfx('dialogue');
}

function resetGame() {
  const config = stageConfigs[game.stage - 1];
  game.attempts = config.attempts; game.collected = 0; game.finished = false; game.failed = false; assistedStage = false;
  game.targets = config.targets.map(([x, y]) => ({ x, y, r: 28, active: true }));
  resetPlane();
  updateHud();
}

function resetPlane() { game.plane = { x: launch.x, y: launch.y, vx: 0, vy: 0, flying: false, angle: -.18, dragX: launch.x, dragY: launch.y }; }
function startGame(resetWorld = true) { ensureWorldRuntimeAssets('wind', 'high'); if (resetWorld) game.stage = 1; scene = 'game'; appShell.dataset.backdrop = 'trial'; setMusicTheme('trial'); storyStage.classList.add('hidden'); $('worldHub').classList.add('hidden'); resultCard.classList.add('hidden'); showPlayPanel('gamePanel'); resetGame(); cancelAnimationFrame(raf); lastTime = performance.now(); raf = requestAnimationFrame(loop); }
function updateHud() { const config = stageConfigs[game.stage - 1]; $('stageLabel').textContent = `风信世界 · ${game.stage} / 5`; $('stageTitle').textContent = config.title; $('goalText').textContent = `收集风印 ${game.collected} / ${game.targets.length}`; $('attemptText').textContent = `纸飞机 × ${game.attempts}`; }
function canvasPoint(event) { const rect = canvas.getBoundingClientRect(); const p = event.touches?.[0] ?? event; return { x: (p.clientX - rect.left) * W / rect.width, y: (p.clientY - rect.top) * H / rect.height }; }
function distance(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }

canvas.addEventListener('pointerdown', (event) => {
  if (scene !== 'game' || game.plane.flying || game.finished || game.failed) return;
  const p = canvasPoint(event);
  if (distance(p, game.plane) < 54) { dragging = true; canvas.setPointerCapture?.(event.pointerId); }
});
canvas.addEventListener('pointermove', (event) => {
  if (!dragging) return;
  const p = canvasPoint(event); const dx = p.x - launch.x, dy = p.y - launch.y; const scale = Math.min(1, 150 / Math.max(1, Math.hypot(dx, dy)));
  game.plane.dragX = launch.x + dx * scale; game.plane.dragY = launch.y + dy * scale; game.plane.x = game.plane.dragX; game.plane.y = game.plane.dragY;
  game.plane.angle = Math.atan2(launch.y - game.plane.y, launch.x - game.plane.x);
  const now = performance.now();
  if (now - lastPullSoundAt > 90) { playSfx('pull', Math.min(1, Math.hypot(dx, dy) / 150)); lastPullSoundAt = now; }
});
function releasePlane() {
  if (!dragging) return;
  dragging = false;
  const dx = launch.x - game.plane.x, dy = launch.y - game.plane.y;
  if (Math.hypot(dx, dy) < 18) { resetPlane(); return; }
  game.plane.vx = dx * .105; game.plane.vy = dy * .105; game.plane.flying = true;
  playSfx('launch');
  $('gameTip').textContent = '顺着风走……';
}
canvas.addEventListener('pointerup', releasePlane); canvas.addEventListener('pointercancel', releasePlane);
$('restartButton').addEventListener('click', resetGame);
function closeAssist() {
  $('assistOverlay').classList.add('hidden');
  if (assistReturnScene) {
    scene = assistReturnScene;
    assistReturnScene = '';
    return;
  }
  if (assistMode === 'ocean') {
    scene = 'ocean'; oceanGame.lastFrame = performance.now(); cancelAnimationFrame(oceanGame.raf); oceanGame.raf = requestAnimationFrame(oceanLoop);
  } else if (assistMode === 'runner') {
    scene = 'runner'; runnerGame.lastFrame = performance.now(); cancelAnimationFrame(runnerGame.raf); runnerGame.raf = requestAnimationFrame(runnerLoop);
  } else if (assistMode === 'merge') {
    scene = 'merge';
  } else if (assistMode === 'bubble') {
    scene = 'bubble'; bubbleGame.lastFrame = performance.now(); cancelAnimationFrame(bubbleGame.raf); bubbleGame.raf = requestAnimationFrame(bubbleLoop);
  } else if (assistMode === 'fruit') {
    scene = 'fruit'; fruitGame.lastFrame = performance.now(); cancelAnimationFrame(fruitGame.raf); fruitGame.raf = requestAnimationFrame(fruitLoop);
  } else {
    scene = 'game'; lastTime = performance.now(); cancelAnimationFrame(raf); raf = requestAnimationFrame(loop);
  }
}
function openAssist(mode = 'paper', fromFailureResult = false) {
  const resultSceneByMode = { paper: 'result', fruit: 'fruit-result', merge: 'merge-result', bubble: 'bubble-result', runner: 'runner-result', ocean: 'ocean-result' };
  const inFailureResult = fromFailureResult && scene === resultSceneByMode[mode];
  if (!inFailureResult && ((mode === 'paper' && (scene !== 'game' || game.finished || game.failed)) || (mode === 'fruit' && scene !== 'fruit') || (mode === 'merge' && scene !== 'merge') || (mode === 'bubble' && scene !== 'bubble') || (mode === 'runner' && scene !== 'runner') || (mode === 'ocean' && scene !== 'ocean'))) return;
  assistMode = mode;
  assistReturnScene = inFailureResult ? resultSceneByMode[mode] : '';
  scene = 'assist';
  if (!inFailureResult) {
    if (mode === 'fruit') cancelAnimationFrame(fruitGame.raf); else if (mode === 'bubble') cancelAnimationFrame(bubbleGame.raf); else if (mode === 'runner') cancelAnimationFrame(runnerGame.raf); else if (mode === 'ocean') cancelAnimationFrame(oceanGame.raf); else if (mode !== 'merge') cancelAnimationFrame(raf);
  }
  const config = mode === 'fruit' ? fruitStages[fruitGame.stage - 1] : mode === 'merge' ? mergeStages[mergeGame.stage - 1] : mode === 'bubble' ? bubbleStages[bubbleGame.stage - 1] : mode === 'runner' ? runnerStages[runnerGame.stage - 1] : mode === 'ocean' ? oceanStages[oceanGame.stage - 1] : stageConfigs[game.stage - 1];
  $('assistCopy').textContent = `${config.memory} 如果这一小关让你感到疲惫，我可以替你完成校准。没有代价，也不会失去剧情或回归碎片。`;
  $('assistOverlay').classList.remove('hidden');
  $('acceptAssist').focus();
  playTone(440, .18, .025, 'sine');
}
function requestAssistFromFailure(mode) { openAssist(mode, true); }
$('assistButton').addEventListener('click', () => openAssist('paper'));
$('fruitAssistButton').addEventListener('click', () => openAssist('fruit'));
$('declineAssist').addEventListener('click', closeAssist);
$('acceptAssist').addEventListener('click', () => {
  $('assistOverlay').classList.add('hidden');
  assistReturnScene = '';
  if (assistMode === 'ocean') {
    oceanGame.assisted = true;
    if (oceanGame.stage < 5) { oceanGame.stage += 1; startOceanWorld(false); }
    else { scene = 'ocean'; finishOceanStage(true); }
  } else if (assistMode === 'runner') {
    runnerGame.assisted = true;
    if (runnerGame.stage < 5) { runnerGame.stage += 1; startRunnerWorld(false); }
    else { scene = 'runner'; runnerGame.worldX = runnerGame.finishX; runnerGame.cameraX = Math.max(0, runnerGame.worldX - RUNNER_GEOMETRY.player.screenAnchorX); finishRunnerStage(true, 'system-assist'); }
  } else if (assistMode === 'merge') {
    mergeGame.assisted = true;
    if (mergeGame.stage < 5) { mergeGame.stage += 1; startMergeWorld(false); }
    else finishMergeStage(true);
  } else if (assistMode === 'bubble') {
    bubbleGame.assisted = true;
    if (bubbleGame.stage < 5) { bubbleGame.stage += 1; startBubbleWorld(false); }
    else { bubbleGame.finished = false; scene = 'bubble'; finishBubbleStage(true); }
  } else if (assistMode === 'fruit') {
    fruitGame.assisted = true;
    if (fruitGame.stage < 5) { fruitGame.stage += 1; startFruitWorld(false); }
    else { scene = 'fruit'; finishFruitStage(true); }
  } else {
    assistedStage = true;
    if (game.stage < 5) { game.stage += 1; startGame(false); }
    else { game.finished = true; game.failed = false; showResult(true); }
  }
});

function loop(now) { const dt = Math.min(2, (now - lastTime) / 16.67); lastTime = now; update(dt, now); draw(now); if (scene === 'game') raf = requestAnimationFrame(loop); }
function update(dt, now) {
  const p = game.plane;
  if (p.flying) {
    const config = stageConfigs[game.stage - 1];
    p.vx += config.wind * dt; p.vy += config.gravity * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.angle = Math.atan2(p.vy, p.vx);
    game.targets.forEach((target) => { if (target.active && Math.hypot(p.x - target.x, p.y - target.y) < target.r + 18) { target.active = false; game.collected += 1; game.message = '风印 +1'; game.messageUntil = now + 950; playSfx('hit'); updateHud(); if (game.collected === game.targets.length) finishGame(true); } });
    if (p.x > W + 60 || p.y > H + 70 || p.y < -60 || p.x < -70) { p.flying = false; game.attempts -= 1; updateHud(); if (game.attempts <= 0 && game.collected < game.targets.length) finishGame(false); else { resetPlane(); $('gameTip').textContent = '纸飞机归位。再试一次。'; } }
  }
}
function finishGame(success) { game.finished = success; game.failed = !success; playSfx(success ? 'success' : 'fail'); setTimeout(() => showResult(success), 800); }
function showResult(success) {
  scene = 'result'; setMusicTheme('trial'); gamePanel.classList.add('hidden'); resultCard.classList.remove('hidden');
  $('resultPortrait').classList.add('hidden');
  const finalStage = game.stage === stageConfigs.length;
  const config = stageConfigs[game.stage - 1];
  if (success && finalStage) awardFragment('wind');
  $('resultChapter').textContent = success ? (finalStage ? '系统｜风信世界恢复' : `风信世界｜能量 ${game.stage} / 5`) : `风信世界 ${game.stage} / 5｜暂未通过`;
  $('resultTitle').textContent = success ? (finalStage ? '钟楼重新开始计时。' : '一段风路被点亮。') : '风向散了。';
  const assistNote = assistedStage ? '系统替你校准了这段风路。你没有因此失去任何东西。' : '';
  $('resultCopy').textContent = success ? (finalStage ? `${assistNote}${config.memory} 风信守望者把最后一封信送进出口，世界回响恢复。回归碎片 +1｜当前 ${fragments}。第二道门里，传来了果实落下的轻响。` : `${assistNote}${config.memory} 世界能量恢复 ${game.stage} / 5；更强的风正在前方等待。`) : '纸飞机都被风带走了。你依稀记得，小时候也曾把它一次次捡回来——这一小关会等你重新折好方向。';
  const choices = $('resultChoices'); choices.innerHTML = '';
  if (success && finalStage) { addChoice(choices, completedWorlds.size >= levelRegistry.length ? '看看门后还有什么' : '进入果雨庭院', completedWorlds.size >= levelRegistry.length ? showFinalTeaser : showFruitIntro); addChoice(choices, '自由选择世界', showWorldHub, true); addChoice(choices, '重走风信世界', () => startGame(true), true); }
  else if (success) addChoice(choices, '进入下一小关', () => { game.stage += 1; startGame(false); });
  else { addChoice(choices, '重试本小关', () => startGame(false)); addChoice(choices, '请求支援', () => requestAssistFromFailure('paper')); }
  addChoice(choices, '回到开场', () => { scene = 'story'; resultCard.classList.add('hidden'); storyStage.classList.remove('hidden'); showStory(0); }, true);
}
function addChoice(parent, text, fn, secondary = false) { const button = document.createElement('button'); button.type = 'button'; button.className = `choice-button${secondary ? ' secondary' : ''}`; button.textContent = text; button.addEventListener('click', fn); parent.append(button); }

function draw(now) {
  if (gameplayBackgroundReady) {
    ctx.drawImage(gameplayBackground, 0, 0, W, H);
    ctx.fillStyle = '#11172e24'; ctx.fillRect(0, 0, W, H);
  } else {
    const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#324a88'); g.addColorStop(.6, '#7a8fc4'); g.addColorStop(1, '#e5b98a'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    drawCloud(170, 125, 1.35, .24); drawCloud(715, 92, .9, .2); drawCloud(790, 400, 1.35, .18); drawCloud(300, 455, 1.7, .23);
    ctx.save(); ctx.globalAlpha = .18; ctx.strokeStyle = '#f8e8c6'; ctx.lineWidth = 2; for (let y = 105; y < 440; y += 80) { ctx.beginPath(); ctx.moveTo(250, y); ctx.bezierCurveTo(400, y - 55, 550, y + 45, 740, y - 22); ctx.stroke(); } ctx.restore();
  }
  game.targets.forEach((target) => drawWindSeal(target, now)); drawLaunchPad(); if (dragging) drawTrajectory(); drawPlane(game.plane); if (dragging) drawAim();
  if (game.messageUntil > now) { ctx.save(); ctx.globalAlpha = Math.min(1, (game.messageUntil - now) / 250); ctx.fillStyle = '#fff6d5'; ctx.font = '700 28px Noto Sans SC'; ctx.textAlign = 'center'; ctx.fillText(game.message, W / 2, 95); ctx.restore(); }
}
function drawCloud(x, y, scale, alpha) { ctx.save(); ctx.globalAlpha = alpha; ctx.fillStyle = '#f9f3dc'; ctx.beginPath(); [[0,0,42],[38,-12,53],[82,0,43],[112,12,35],[-30,14,36]].forEach(([dx,dy,r], i) => i ? ctx.arc(x+dx*scale,y+dy*scale,r*scale,0,Math.PI*2) : ctx.arc(x,y,r*scale,0,Math.PI*2)); ctx.fill(); ctx.restore(); }
function drawWindSeal(t, now) { if (!t.active) return; const pulse = 1 + Math.sin(now / 260 + t.x) * .08; ctx.save(); ctx.translate(t.x, t.y); ctx.scale(pulse, pulse); ctx.fillStyle = '#fff0ae'; ctx.shadowColor = '#fff7c5'; ctx.shadowBlur = 22; ctx.beginPath(); ctx.arc(0,0,t.r,0,Math.PI*2); ctx.fill(); ctx.shadowBlur = 0; ctx.strokeStyle = '#d6954e'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(0,0,t.r-7,.2,Math.PI*1.85); ctx.stroke(); ctx.beginPath(); ctx.arc(0,0,t.r-13,3.35,Math.PI*5.05); ctx.stroke(); ctx.restore(); }
function drawLaunchPad() { ctx.save(); ctx.translate(launch.x,launch.y+40); ctx.strokeStyle='#493457'; ctx.lineWidth=8; ctx.lineCap='round'; ctx.beginPath();ctx.moveTo(-20,32);ctx.lineTo(0,-7);ctx.lineTo(22,32);ctx.stroke(); ctx.strokeStyle='#d5a76f';ctx.lineWidth=5;ctx.beginPath();ctx.moveTo(-14,-6);ctx.lineTo(14,-6);ctx.stroke(); ctx.restore(); }
function drawPlane(p) { ctx.save(); ctx.translate(p.x,p.y); ctx.rotate(p.angle); ctx.fillStyle='#fff3d7';ctx.strokeStyle='#926b72';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(26,0);ctx.lineTo(-22,-14);ctx.lineTo(-9,0);ctx.lineTo(-22,14);ctx.closePath();ctx.fill();ctx.stroke();ctx.fillStyle='#dca7a0';ctx.beginPath();ctx.moveTo(-9,0);ctx.lineTo(-22,-14);ctx.lineTo(-15,2);ctx.closePath();ctx.fill();ctx.restore(); }
function drawAim() { const p=game.plane;ctx.save();ctx.setLineDash([7,7]);ctx.strokeStyle='#fff4c8';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(launch.x,launch.y);ctx.lineTo(p.x,p.y);ctx.stroke();ctx.setLineDash([]);ctx.restore(); }

function drawTrajectory() {
  const p = game.plane;
  let x = p.x, y = p.y;
  let vx = (launch.x - p.x) * .105;
  let vy = (launch.y - p.y) * .105;
  const config = stageConfigs[game.stage - 1];
  ctx.save();
  for (let step = 1; step <= 24; step += 1) {
    vx += config.wind; vy += config.gravity; x += vx; y += vy;
    if (step % 3 !== 0 || x > W || y > H || y < 0) continue;
    const progress = step / 24;
    ctx.globalAlpha = .9 - progress * .62;
    ctx.fillStyle = '#fff0b8';
    ctx.beginPath();
    ctx.arc(x, y, 4.5 - progress * 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

const fruitCanvas = $('fruitCanvas');
const fruitCtx = fruitCanvas.getContext('2d');
const fruitBackground = deferRuntimeImage(new Image(), './assets/fruit-courtyard-background-runtime.webp');
let fruitBackgroundReady = false;
fruitBackground.addEventListener('load', () => { fruitBackgroundReady = true; });
const fruitStages = [
  { title: '第一场果雨', goal: 8, misses: 3, spawn: 1500, shadowChance: .06, memory: '你想起第一次用手指划过屏幕，果汁像烟花一样散开。' },
  { title: '双果同落', goal: 12, misses: 3, spawn: 1280, shadowChance: .09, memory: '你想起有人凑到旁边，替你数着连续切中的次数。' },
  { title: '影果混入', goal: 15, misses: 3, spawn: 1080, shadowChance: .14, memory: '你想起越慌越容易碰错，于是学会等果实升到最高处。' },
  { title: '疾风连切', goal: 18, misses: 3, spawn: 900, shadowChance: .18, memory: '你想起一口气划过三枚果实，屏幕上亮起连击。' },
  { title: '庭院丰收', goal: 22, misses: 2, spawn: 760, shadowChance: .22, memory: '你想起那局结束后，手指仍在桌面上比划着弧线。' }
];
const fruitGame = { stage: 1, score: 0, misses: 0, items: [], trail: [], slicing: false, lastSpawn: 0, lastFrame: 0, assisted: false, raf: 0 };
const fruitColors = ['#ffb13b', '#ef657a', '#9bd45f', '#f6d96a', '#bd7be8'];

function showFruitIntro() {
  scene = 'fruit-intro'; appShell.dataset.backdrop = 'fruit'; setMusicTheme('space');
  showGuardianDialogue('fruit', '第二世界｜初次相遇', '一位抱着果篮的陌生人，正望着空荡荡的庭院。', '它替你挡开一枚从树梢坠下的影果，随后安静地等你先开口。', '你是谁？', showFruitIdentity);
}
function showFruitIdentity() {
  showGuardianDialogue('fruit', '守护者｜身份确认', '「我是果雨看守者。」', '「大家叫我果雨看守者。庭院每一次丰收的笑声都由我保管；最后一位玩家离开后，我一直守着没有送出去的这篮果实。」', '这里发生了什么？', showFruitSituation);
}
function showFruitSituation() {
  showGuardianDialogue('fruit', '守护者｜失声的庭院', '果实仍在成熟，却再也等不到伸向屏幕的手。', '上升气流把成熟果实卷向天空，失去回响的影果也混了进来。若没人回应，整座庭院会被影果遮住。', '我能做什么？', showFruitRules);
}
function showFruitRules() {
  showGuardianDialogue('fruit', '守护者｜丰收约定', '「划开真正的果实，让庭院重新记起丰收。」', '完成五场逐渐加快的果雨，避开影果并守住漏果上限，庭院就会交出这一世界的回归碎片。', '进入第一场果雨', () => startFruitWorld(true));
}

function showNextWorldHook() {
  scene = 'world-hook'; appShell.dataset.backdrop = 'fruit'; setMusicTheme('space'); gamePanel.classList.add('hidden'); $('fruitPanel').classList.add('hidden'); resultCard.classList.remove('hidden');
  $('resultPortrait').classList.add('hidden'); $('resultChapter').textContent = '系统｜第二枚回归碎片';
  $('resultTitle').textContent = '果雨庭院重新听见了笑声。';
  $('resultCopy').textContent = '系统替你接住最后一场果雨。回归碎片 +1｜当前 2。远处的第三道门后，一盏熄灭的星灯轻轻碰响了工作台。';
  const choices = $('resultChoices'); choices.innerHTML = '';
  addChoice(choices, '重走果雨庭院', () => startFruitWorld(true));
  addChoice(choices, '回到开场', () => { scene = 'story'; resultCard.classList.add('hidden'); storyStage.classList.remove('hidden'); showStory(0); }, true);
}

function showWorldHub() {
  hideFinaleStage();
  scene = 'hub'; appShell.dataset.backdrop = 'space'; setMusicTheme('space');
  updateJourneyHubEntry();
  storyStage.classList.add('hidden'); hidePlayPanels(); resultCard.classList.add('hidden'); $('worldHub').classList.remove('hidden');
}
function confirmSkipWorld(mode) {
  scene = 'skip-world'; setMusicTheme('space'); cancelAnimationFrame(raf); cancelAnimationFrame(fruitGame.raf); cancelAnimationFrame(bubbleGame.raf); cancelAnimationFrame(runnerGame.raf); cancelAnimationFrame(oceanGame.raf);
  hidePlayPanels(); resultCard.classList.remove('hidden');
  $('resultPortrait').classList.add('hidden'); $('resultChapter').textContent = '系统｜暂时离开';
  $('resultTitle').textContent = '「这道门会替你保留进度入口。」';
  $('resultCopy').textContent = '跳过当前世界不会获得它的回归碎片，但不会阻挡你访问其他世界。之后可以随时从世界选择界面回来完成。';
  const choices = $('resultChoices'); choices.innerHTML = '';
  addChoice(choices, '确认跳过，返回世界选择', showWorldHub);
  addChoice(choices, '继续当前世界', () => mode === 'fruit' ? startFruitWorld(false) : mode === 'merge' ? startMergeWorld(false) : mode === 'bubble' ? startBubbleWorld(false) : mode === 'runner' ? startRunnerWorld(false) : mode === 'ocean' ? startOceanWorld(false) : startGame(false), true);
}
function showPendingWorld(title, description, theme) {
  scene = 'pending-world'; setMusicTheme('space'); $('worldHub').classList.add('hidden'); resultCard.classList.remove('hidden');
  $('resultPortrait').classList.add('hidden');
  $('resultChapter').textContent = '系统｜入口正在形成'; $('resultTitle').textContent = title; $('resultCopy').textContent = description;
  const choices = $('resultChoices'); choices.innerHTML = ''; addChoice(choices, '返回世界选择', showWorldHub); addChoice(choices, '回到系统对话', () => { resultCard.classList.add('hidden'); storyStage.classList.remove('hidden'); showStory(4); }, true);
}
function enterWindFromHub() { $('worldHub').classList.add('hidden'); resultCard.classList.add('hidden'); storyStage.classList.remove('hidden'); showStory(5); }
$('selectWindWorld').addEventListener('click', enterWindFromHub);
$('selectFruitWorld').addEventListener('click', showFruitIntro);
$('selectMergeWorld').addEventListener('click', showMergeIntro);
$('selectWorld04').addEventListener('click', showBubbleIntro);
$('selectRunnerWorld').addEventListener('click', showRunnerIntro);
$('selectOceanWorld').addEventListener('click', showOceanIntro);
$('closeWorldHub').addEventListener('click', () => { $('worldHub').classList.add('hidden'); storyStage.classList.remove('hidden'); showStory(4); });

function updateFruitHud() {
  const config = fruitStages[fruitGame.stage - 1];
  $('fruitStageLabel').textContent = `果雨庭院 · ${fruitGame.stage} / 5`;
  $('fruitStageTitle').textContent = config.title;
  $('fruitGoalText').textContent = `切中 ${fruitGame.score} / ${config.goal}`;
  $('fruitLifeText').textContent = `漏果 ${fruitGame.misses} / ${config.misses}`;
}
function resetFruitStage() {
  fruitGame.score = 0; fruitGame.misses = 0; fruitGame.items = []; fruitGame.trail = []; fruitGame.lastSpawn = 0; fruitGame.assisted = false;
  updateFruitHud();
}
function startFruitWorld(resetWorld = true) {
  ensureWorldRuntimeAssets('fruit', 'high');
  if (resetWorld) fruitGame.stage = 1;
  scene = 'fruit'; appShell.dataset.backdrop = 'fruit'; setMusicTheme('fruit'); resultCard.classList.add('hidden'); storyStage.classList.add('hidden'); showPlayPanel('fruitPanel');
  resetFruitStage(); cancelAnimationFrame(fruitGame.raf); fruitGame.lastFrame = performance.now(); fruitGame.raf = requestAnimationFrame(fruitLoop);
}
function spawnFruit(now) {
  const config = fruitStages[fruitGame.stage - 1];
  if (now - fruitGame.lastSpawn < config.spawn) return;
  fruitGame.lastSpawn = now;
  const shadow = Math.random() < config.shadowChance;
  fruitGame.items.push({ x: 150 + Math.random() * 660, y: 575, vx: -1.8 + Math.random() * 3.6, vy: -10.8 - Math.random() * 3, r: 30 + Math.random() * 10, color: shadow ? '#20243e' : fruitColors[Math.floor(Math.random() * fruitColors.length)], shadow, sliced: false, rotation: 0 });
}
function fruitPoint(event) { const rect = fruitCanvas.getBoundingClientRect(); return { x: (event.clientX - rect.left) * fruitCanvas.width / rect.width, y: (event.clientY - rect.top) * fruitCanvas.height / rect.height }; }
function segmentDistance(point, a, b) { const dx = b.x - a.x, dy = b.y - a.y; const length = dx * dx + dy * dy || 1; const t = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / length)); return Math.hypot(point.x - (a.x + t * dx), point.y - (a.y + t * dy)); }
fruitCanvas.addEventListener('pointerdown', (event) => { if (scene !== 'fruit') return; fruitGame.slicing = true; fruitCanvas.setPointerCapture?.(event.pointerId); fruitGame.trail = [fruitPoint(event)]; });
fruitCanvas.addEventListener('pointermove', (event) => {
  if (!fruitGame.slicing || scene !== 'fruit') return;
  const point = fruitPoint(event), previous = fruitGame.trail.at(-1) || point; fruitGame.trail.push(point); if (fruitGame.trail.length > 12) fruitGame.trail.shift();
  fruitGame.items.forEach((item) => {
    if (item.sliced || segmentDistance(item, previous, point) > item.r) return;
    item.sliced = true;
    if (item.shadow) { playSfx('fail'); finishFruitStage(false, '你划中了影果。庭院的光暂时熄灭了。'); return; }
    fruitGame.score += 1; playSfx('slice'); updateFruitHud();
    if (fruitGame.score >= fruitStages[fruitGame.stage - 1].goal) finishFruitStage(true);
  });
});
const stopFruitSlice = () => { fruitGame.slicing = false; setTimeout(() => { fruitGame.trail = []; }, 90); };
fruitCanvas.addEventListener('pointerup', stopFruitSlice); fruitCanvas.addEventListener('pointercancel', stopFruitSlice);

function fruitLoop(now) {
  const dt = Math.min(2, (now - fruitGame.lastFrame) / 16.67); fruitGame.lastFrame = now; spawnFruit(now);
  fruitGame.items.forEach((item) => { item.vy += .22 * dt; item.x += item.vx * dt; item.y += item.vy * dt; item.rotation += .025 * dt; });
  fruitGame.items = fruitGame.items.filter((item) => {
    if (item.y <= 610) return true;
    if (!item.sliced && !item.shadow) { fruitGame.misses += 1; updateFruitHud(); if (fruitGame.misses >= fruitStages[fruitGame.stage - 1].misses) finishFruitStage(false, '太多果实落回了黑暗里。'); }
    return false;
  });
  drawFruitWorld(); if (scene === 'fruit') fruitGame.raf = requestAnimationFrame(fruitLoop);
}
function drawFruitWorld() {
  if (fruitBackgroundReady) { fruitCtx.drawImage(fruitBackground, 0, 0, 960, 540); fruitCtx.fillStyle = '#10183722'; fruitCtx.fillRect(0, 0, 960, 540); }
  else { const gradient = fruitCtx.createLinearGradient(0, 0, 0, 540); gradient.addColorStop(0, '#18264b'); gradient.addColorStop(.62, '#50747a'); gradient.addColorStop(1, '#c2815c'); fruitCtx.fillStyle = gradient; fruitCtx.fillRect(0, 0, 960, 540); }
  fruitCtx.fillStyle = '#f7d78520'; for (let i = 0; i < 18; i += 1) fruitCtx.fillRect((i * 157) % 960, (i * 83) % 430, 3, 3);
  fruitGame.items.forEach((item) => { fruitCtx.save(); fruitCtx.translate(item.x, item.y); fruitCtx.rotate(item.rotation); fruitCtx.globalAlpha = item.sliced ? .42 : 1; fruitCtx.fillStyle = item.color; fruitCtx.beginPath(); fruitCtx.arc(item.sliced ? -item.r * .3 : 0, 0, item.r, 0, Math.PI * 2); fruitCtx.fill(); fruitCtx.strokeStyle = item.shadow ? '#b37ab9' : '#fff1bf'; fruitCtx.lineWidth = 3; fruitCtx.stroke(); fruitCtx.fillStyle = '#507548'; fruitCtx.fillRect(-3, -item.r - 12, 6, 16); fruitCtx.restore(); });
  if (fruitGame.trail.length > 1) { fruitCtx.save(); fruitCtx.strokeStyle = '#fff3c9'; fruitCtx.shadowColor = '#ffe38d'; fruitCtx.shadowBlur = 18; fruitCtx.lineWidth = 8; fruitCtx.lineCap = 'round'; fruitCtx.beginPath(); fruitGame.trail.forEach((point, index) => index ? fruitCtx.lineTo(point.x, point.y) : fruitCtx.moveTo(point.x, point.y)); fruitCtx.stroke(); fruitCtx.restore(); }
}
function finishFruitStage(success, failureCopy = '') {
  if (scene !== 'fruit') return; scene = 'fruit-result'; setMusicTheme('fruit'); cancelAnimationFrame(fruitGame.raf); $('fruitPanel').classList.add('hidden'); resultCard.classList.remove('hidden');
  $('resultPortrait').classList.add('hidden');
  const finalStage = fruitGame.stage === 5, config = fruitStages[fruitGame.stage - 1];
  if (success && finalStage) awardFragment('fruit');
  $('resultChapter').textContent = success ? (finalStage ? '系统｜果雨庭院恢复' : `果雨庭院｜能量 ${fruitGame.stage} / 5`) : `果雨庭院 ${fruitGame.stage} / 5｜暂未通过`;
  $('resultTitle').textContent = success ? (finalStage ? '果树重新结出了有重量的果实。' : '一阵果香回到了庭院。') : '这一场果雨落空了。';
  $('resultCopy').textContent = success ? `${fruitGame.assisted ? '系统替你稳定了这一阵果雨。' : ''}${config.memory}${finalStage ? ` 果园重新运转。回归碎片 +1｜当前 ${fragments}。` : ` 世界能量恢复 ${fruitGame.stage} / 5。`}` : failureCopy;
  const choices = $('resultChoices'); choices.innerHTML = '';
  if (success && finalStage) { addChoice(choices, completedWorlds.size >= levelRegistry.length ? '看看门后还有什么' : '前往星灯工坊', completedWorlds.size >= levelRegistry.length ? showFinalTeaser : showMergeIntro); addChoice(choices, '自由选择世界', showWorldHub, true); addChoice(choices, '重走果雨庭院', () => startFruitWorld(true), true); }
  else if (success) addChoice(choices, '进入下一场果雨', () => { fruitGame.stage += 1; startFruitWorld(false); });
  else { addChoice(choices, '重试本小关', () => startFruitWorld(false)); addChoice(choices, '请求支援', () => requestAssistFromFailure('fruit')); }
  addChoice(choices, '回到开场', () => { scene = 'story'; resultCard.classList.add('hidden'); storyStage.classList.remove('hidden'); showStory(0); }, true);
}
$('restartFruitButton').addEventListener('click', resetFruitStage);
$('skipWindWorld').addEventListener('click', () => confirmSkipWorld('paper'));
$('skipFruitWorld').addEventListener('click', () => confirmSkipWorld('fruit'));

const mergeStages = [
  { title: '拾起微光', target: 2, quota: 3, moves: 8, seed: [1,1,1,1,1,1,1,1], memory: '你想起曾把两个相同图标拖到一起，只为了看看它会变成什么。' },
  { title: '点亮灯芯', target: 3, quota: 2, moves: 14, seed: [1,1,1,1,1,1,1,1,2,2], memory: '一次小小升级，也曾足够让你盯着屏幕高兴很久。' },
  { title: '修补星罩', target: 3, quota: 3, moves: 22, seed: [1,1,1,1,1,1,1,1,1,1,2,2], memory: '你开始学会保留位置，等待真正需要的那一枚。' },
  { title: '重启星轨', target: 4, quota: 2, moves: 36, seed: [1,1,1,1,1,1,1,1,2,2,2,2], memory: '那些看似重复的点击，原来也在练习耐心。' },
  { title: '万灯归航', target: 4, quota: 3, moves: 54, seed: [1,1,1,1,1,1,1,1,1,1,2,2,2,2], memory: '最后一盏灯亮起时，你记起自己从未真的弄丢那份好奇。' }
];
const mergeGame = { stage: 1, moves: 0, completed: 0, cells: [], selected: -1, dragFrom: -1, burstIndex: -1, suppressClick: false, assisted: false };
const mergeSymbols = ['·', '✦', '✧', '✺', '✹', '✷', '✸', '✶'];

function showMergeIntro() {
  scene = 'merge-intro'; appShell.dataset.backdrop = 'merge';
  showGuardianDialogue('merge', '第三世界｜初次相遇', '一个陌生匠人抱着碎裂的灯，从工作台后探出头。', '它小心接住一枚快要落地的星片，没有立刻把工坊的麻烦全推给你。', '你是谁？', showMergeIdentity);
}
function showMergeIdentity() {
  showGuardianDialogue('merge', '守护者｜身份确认', '「我是星灯匠。」', '「大家叫我星灯匠。我负责把散开的微光重新装回灯里，也替每一位来过这里的人保留第一盏亲手点亮的星灯。」', '这里发生了什么？', showMergeSituation);
}
function showMergeSituation() {
  showGuardianDialogue('merge', '守护者｜散开的微光', '「灯不是熄灭了，只是忘了怎样聚在一起。」', '没有新的合成回应后，星片彼此失去了吸引，工坊的星轨也一段段暗了下来。', '我能做什么？', showMergeRules);
}
function showMergeRules() {
  showGuardianDialogue('merge', '守护者｜修复约定', '「让相同的星片再次相遇。」', '把相同星片合成更高阶的星灯，在限定步数内完成五段修复，工坊就会交出这一世界的回归碎片。', '开始修复星灯', () => startMergeWorld(true));
}
function startMergeWorld(resetWorld = true) {
  if (resetWorld) mergeGame.stage = 1; scene = 'merge'; appShell.dataset.backdrop = 'merge'; setMusicTheme('merge'); resultCard.classList.add('hidden'); storyStage.classList.add('hidden'); $('worldHub').classList.add('hidden'); showPlayPanel('mergePanel'); resetMergeStage();
}
function resetMergeStage() {
  const config = mergeStages[mergeGame.stage - 1]; mergeGame.moves = config.moves; mergeGame.completed = 0; mergeGame.selected = -1; mergeGame.dragFrom = -1; mergeGame.burstIndex = -1; mergeGame.suppressClick = false; mergeGame.assisted = false;
  mergeGame.cells = [...config.seed]; while (mergeGame.cells.length < 16) mergeGame.cells.push(0); $('mergeTip').textContent = '先点一个星片，再点亮起的同阶伙伴，即可合成。'; renderMergeBoard();
}
function renderMergeBoard() {
  const config = mergeStages[mergeGame.stage - 1]; $('mergeStageLabel').textContent = `星灯工坊 · ${mergeGame.stage} / 5`; $('mergeStageTitle').textContent = config.title; $('mergeGoalText').textContent = `交付 ${config.target}阶星灯：${mergeGame.completed} / ${config.quota}`; $('mergeMoveText').textContent = `剩余步数 × ${mergeGame.moves}`;
  const board = $('mergeBoard'); board.innerHTML = ''; mergeGame.cells.forEach((value, index) => { const tile = document.createElement('button'); tile.type = 'button'; const compatible = mergeGame.selected >= 0 && mergeGame.selected !== index && value && value === mergeGame.cells[mergeGame.selected]; tile.className = `merge-tile tier-${value}${value ? '' : ' empty'}${mergeGame.selected === index ? ' selected' : ''}${compatible ? ' compatible' : ''}${mergeGame.burstIndex === index ? ' merged' : ''}`; tile.disabled = !value; tile.draggable = Boolean(value) && window.matchMedia('(pointer: fine)').matches; tile.dataset.index = String(index); tile.setAttribute('role', 'gridcell'); tile.setAttribute('aria-label', value ? `${value}阶星片` : '空位'); tile.innerHTML = value ? `${mergeSymbols[value] || '✹'}<small>${value}阶</small>` : ''; tile.addEventListener('click', () => { if (mergeGame.suppressClick) { mergeGame.suppressClick = false; return; } selectMergeTile(index); }); tile.addEventListener('dragstart', (event) => { mergeGame.dragFrom = index; event.dataTransfer?.setData('text/plain', String(index)); }); tile.addEventListener('dragover', event => event.preventDefault()); tile.addEventListener('drop', event => { event.preventDefault(); mergeGame.suppressClick = true; attemptMerge(Number(event.dataTransfer?.getData('text/plain') ?? mergeGame.dragFrom), index); }); board.append(tile); });
}
function selectMergeTile(index) {
  if (scene !== 'merge' || !mergeGame.cells[index]) return; if (mergeGame.selected < 0) { mergeGame.selected = index; $('mergeTip').textContent = `已选中 ${mergeGame.cells[index]} 阶星片，再点一个发光的同阶伙伴。`; renderMergeBoard(); return; }
  if (mergeGame.selected === index) { mergeGame.selected = -1; renderMergeBoard(); return; }
  const first = mergeGame.selected; if (mergeGame.cells[first] !== mergeGame.cells[index]) { mergeGame.selected = index; $('mergeTip').textContent = '只有相同阶级的星片才能合成。已为你选中新的星片。'; playSfx('dialogue'); renderMergeBoard(); return; }
  attemptMerge(first, index);
}
function addBasicStar(count = 1) {
  // 补牌只能填空位；刚合成的高阶星灯以及任何已有星片都不得被覆盖。
  for (let i = 0; i < count; i += 1) { const empty = mergeGame.cells.findIndex(value => value === 0); if (empty >= 0) mergeGame.cells[empty] = 1; }
}
function ensureMergePair() {
  const counts = new Map(); mergeGame.cells.filter(Boolean).forEach(value => counts.set(value, (counts.get(value) || 0) + 1));
  if ([...counts.values()].some(count => count >= 2)) return;
  const empty = mergeGame.cells.map((value, index) => value ? -1 : index).filter(index => index >= 0);
  if (empty.length >= 2) { mergeGame.cells[empty[0]] = 1; mergeGame.cells[empty[1]] = 1; $('mergeTip').textContent = '暂无可合成伙伴：星灯匠只在空位补入了两枚一阶星片，已有星片不会改变。'; }
}
function attemptMerge(first, index) {
  if (scene !== 'merge' || first < 0 || first === index || !mergeGame.cells[first] || mergeGame.cells[first] !== mergeGame.cells[index]) return;
  const config = mergeStages[mergeGame.stage - 1], sourceLevel = mergeGame.cells[index], nextLevel = sourceLevel + 1; mergeGame.cells[first] = 0; mergeGame.cells[index] = nextLevel; mergeGame.selected = -1; mergeGame.moves -= 1; mergeGame.burstIndex = index; playSfx('success');
  // 唯一合成规则：n 阶 + n 阶 = n+1 阶。达到交付阶时只登记一次成果，成品继续留在目标格，
  // 避免旧实现把刚生成的高阶星灯清空后立刻补成一阶，造成视觉和数据上的“降级”错觉。
  if (nextLevel === config.target) { mergeGame.completed += 1; addBasicStar(2); $('mergeTip').textContent = `${nextLevel} 阶星灯已点亮并登记：${mergeGame.completed} / ${config.quota}。成品保留在原格，不会退阶。`; }
  else { addBasicStar(1); $('mergeTip').textContent = `${nextLevel} 阶星片诞生了，继续寻找相同伙伴。`; }
  if (mergeGame.completed >= config.quota) { setTimeout(() => finishMergeStage(true), 260); renderMergeBoard(); return; }
  if (mergeGame.moves <= 0) { setTimeout(() => finishMergeStage(false), 260); renderMergeBoard(); return; }
  ensureMergePair(); renderMergeBoard(); setTimeout(() => { mergeGame.burstIndex = -1; if (scene === 'merge') renderMergeBoard(); }, 320);
}
function finishMergeStage(success) {
  scene = 'merge-result'; setMusicTheme('merge'); $('mergePanel').classList.add('hidden'); resultCard.classList.remove('hidden'); $('resultPortrait').src = './assets/merge-guardian-runtime.webp'; $('resultPortrait').classList.remove('hidden');
  const finalStage = mergeGame.stage === 5, config = mergeStages[mergeGame.stage - 1]; if (success && finalStage) awardFragment('merge');
  $('resultChapter').textContent = success ? (finalStage ? '系统｜星灯工坊恢复' : `星灯工坊｜能量 ${mergeGame.stage} / 5`) : `星灯工坊 ${mergeGame.stage} / 5｜暂未通过`;
  $('resultTitle').textContent = success ? (finalStage ? '整座工坊重新映出了星轨。' : '一盏星灯亮了起来。') : '星片暂时散开了。';
  $('resultCopy').textContent = success ? `${mergeGame.assisted ? '系统替你完成了这一段合成。' : ''}${config.memory}${finalStage ? ` 回归碎片 +1｜当前 ${fragments}。` : ''}` : '星灯匠把碎片重新摆回工作台。这一关会等你，也可以呼叫系统援助。';
  const choices = $('resultChoices'); choices.innerHTML = ''; if (success && finalStage) { addChoice(choices, completedWorlds.size >= levelRegistry.length ? '看看门后还有什么' : '前往泡光迷城', completedWorlds.size >= levelRegistry.length ? showFinalTeaser : showBubbleIntro); addChoice(choices, '自由选择世界', showWorldHub, true); addChoice(choices, '重走星灯工坊', () => startMergeWorld(true), true); } else { if (success) addChoice(choices, '修复下一盏灯', () => { mergeGame.stage += 1; startMergeWorld(false); }); else { addChoice(choices, '重试本小关', () => startMergeWorld(false)); addChoice(choices, '请求支援', () => requestAssistFromFailure('merge')); } addChoice(choices, '返回世界选择', showWorldHub, true); }
}
$('restartMergeButton').addEventListener('click', resetMergeStage);
$('skipMergeWorld').addEventListener('click', () => confirmSkipWorld('merge'));
$('mergeAssistButton').addEventListener('click', () => openAssist('merge'));

// 仅本机规则验收使用：布置确定棋面后仍通过真实按钮点击走正式合成逻辑。
if (['127.0.0.1', 'localhost'].includes(location.hostname)) {
  window.__mergeRuleTest = {
    seed({ cells, stage = 5, moves = 120, completed = 0 }) {
      if (scene !== 'merge') throw new Error(`只能在星灯工坊玩法中布置验收棋面：${scene}`);
      if (!Array.isArray(cells) || cells.length > 16 || cells.some(value => !Number.isInteger(value) || value < 0)) throw new Error('验收棋面必须是最多 16 个非负整数阶级');
      if (!mergeStages[stage - 1]) throw new Error(`不存在第 ${stage} 关`);
      mergeGame.stage = stage;
      mergeGame.moves = moves;
      mergeGame.completed = completed;
      mergeGame.cells = [...cells];
      while (mergeGame.cells.length < 16) mergeGame.cells.push(0);
      mergeGame.selected = -1;
      mergeGame.dragFrom = -1;
      mergeGame.burstIndex = -1;
      mergeGame.suppressClick = false;
      mergeGame.assisted = false;
      $('mergeTip').textContent = '本机规则验收棋面已就绪。';
      renderMergeBoard();
    },
    state() {
      const config = mergeStages[mergeGame.stage - 1];
      return { stage: mergeGame.stage, moves: mergeGame.moves, completed: mergeGame.completed, target: config.target, quota: config.quota, cells: [...mergeGame.cells], selected: mergeGame.selected, burstIndex: mergeGame.burstIndex, tip: $('mergeTip').textContent };
    }
  };
}

// 世界 04：研究格状延时爆破与道具反馈后完成的原创单人泡泡对战。
// 只借鉴“放置—延时—十字扩散—破障—拾取—对抗”的通用结构，不使用第三方角色、地图、名称或美术。
const bubbleCanvas = $('bubbleCanvas'), bubbleCtx = bubbleCanvas.getContext('2d');
const bubbleBackground = deferRuntimeImage(new Image(), './assets/bubble-maze-background-runtime.webp');
const bubbleOutfitImage = deferRuntimeImage(new Image(), './assets/bubble-outfit-master-runtime.webp');
const BUBBLE_OUTFIT_FRAME_WIDTH = 543, BUBBLE_OUTFIT_FRAME_HEIGHT = 724;
bubbleOutfitImage.addEventListener('load', () => { if (scene === 'bubble') drawBubbleWorld(performance.now()); });
const BUBBLE_ROWS = 9, BUBBLE_COLS = 13, BUBBLE_CELL = 56, BUBBLE_X = 76, BUBBLE_Y = 48;
const bubbleStages = [
  { title: '初入水巷', goal: 1, lives: 4, activeEnemies: 1, crateDensity: .28, aiStep: 700, aiBubbleChance: .12, memory: '你想起第一次在格子间试探着放下泡泡，爆开时总会下意识后退一步。' },
  { title: '拐角追逐', goal: 2, lives: 4, activeEnemies: 2, crateDensity: .33, aiStep: 650, aiBubbleChance: .14, memory: '你想起和伙伴隔着一堵箱子绕圈，谁都假装没有看见对方的陷阱。' },
  { title: '道具小径', goal: 3, lives: 4, activeEnemies: 2, crateDensity: .36, aiStep: 610, aiBubbleChance: .16, memory: '一枚不起眼的道具，曾经足以让整局游戏忽然反转。' },
  { title: '双潮夹击', goal: 4, lives: 4, activeEnemies: 2, crateDensity: .39, aiStep: 570, aiBubbleChance: .18, memory: '你记起自己也曾被前后水光夹住，却还是笑着等下一条生命亮起。' },
  { title: '回声决胜', goal: 5, lives: 4, activeEnemies: 2, crateDensity: .42, aiStep: 530, aiBubbleChance: .20, memory: '最后一片泡光里，映出的是那段不计输赢、只想再来一局的下午。' }
];
const bubbleOutfits = {
  paper: { body: '#f3f0d7', trim: '#dba38f', accent: '#ffe19a', name: '纸翼旅装', copy: '把纸页与暖风穿在身上，轻轻走进水巷。', frame: 0 },
  starlight: { body: '#61558e', trim: '#f0ce68', accent: '#fff1a5', name: '星灯斗篷', copy: '披一小片星夜，让迷路的泡光认出你。', frame: 1 },
  tide: { body: '#54bfc7', trim: '#e8f7ed', accent: '#8df4df', name: '潮线水手', copy: '把海风系成雾青色的结，沿潮线继续前行。', frame: 2 },
  coral: { body: '#f47f7a', trim: '#ffe0a5', accent: '#ffb7d5', name: '珊瑚围巾', copy: '带上一点珊瑚暖意，连水巷也会亮起来。', frame: 3 }
};
const bubblePickupCatalog = Object.freeze({
  range: Object.freeze({ name: '水纹棱镜', icon: '↔', color: '#a7fff0', weight: 24 }),
  capacity: Object.freeze({ name: '回响线轴', icon: '◎', color: '#ffe18f', weight: 22 }),
  life: Object.freeze({ name: '回声心灯', icon: '♥', color: '#ff9fa7', weight: 16 }),
  shield: Object.freeze({ name: '月港薄盾', icon: '◇', color: '#a9c7ff', weight: 16 }),
  glove: Object.freeze({ name: '推泡手套', icon: '⇢', color: '#ffbd79', weight: 12 }),
  teleport: Object.freeze({ name: '折光毯', icon: '✦', color: '#d8b4ff', weight: 10 })
});
const BUBBLE_VECTORS = Object.freeze([[1,0],[-1,0],[0,1],[0,-1]].map(vector => Object.freeze(vector)));
const bubbleGame = {
  stage: 1, lives: 4, kills: 0, totalSpawned: 0, player: { row: 1, col: 1 }, enemies: [], bombs: [], explosions: [], crates: new Set(), pickups: [],
  maxBubbles: 1, blastRange: 1, moveDelay: 112, lastPlayerMove: 0, shieldUntil: 0, invulnerableUntil: 0, assisted: false, finished: false,
  hasPushGlove: false, effects: [], lastTeleport: null, pickupHistory: [], lastAction: null,
  outfit: 'paper', raf: 0, lastFrame: 0, random: Math.random
};
function bubbleKey(row, col) { return `${row},${col}`; }
function bubbleInside(row, col) { return row >= 0 && row < BUBBLE_ROWS && col >= 0 && col < BUBBLE_COLS; }
function bubbleSolid(row, col) { return row === 0 || col === 0 || row === BUBBLE_ROWS - 1 || col === BUBBLE_COLS - 1 || (row % 2 === 0 && col % 2 === 0); }
function bubbleAt(row, col) { return bubbleGame.bombs.find(item => item.row === row && item.col === col); }
function bubbleEnemyAt(row, col) { return bubbleGame.enemies.find(item => item.row === row && item.col === col); }
function bubbleTerrainWalkable(row, col) { return bubbleInside(row, col) && !bubbleSolid(row, col) && !bubbleGame.crates.has(bubbleKey(row, col)); }
function bubbleWalkable(row, col) { return bubbleTerrainWalkable(row, col) && !bubbleAt(row, col); }
function makeBubbleRandom(seed) { let value = seed >>> 0; return () => ((value = (value * 1664525 + 1013904223) >>> 0) / 4294967296); }
function bubbleSpawnCells() { return [[7, 11], [1, 11], [7, 1], [5, 11], [7, 7], [1, 7], [5, 5]]; }
function buildBubbleMap() {
  const config = bubbleStages[bubbleGame.stage - 1], random = makeBubbleRandom(7341 + bubbleGame.stage * 997);
  bubbleGame.random = random; bubbleGame.crates = new Set(); bubbleGame.pickups = [];
  const protectedCells = new Set([[1,1],[1,2],[2,1], ...bubbleSpawnCells()].map(([r,c]) => bubbleKey(r,c)));
  for (let row = 1; row < BUBBLE_ROWS - 1; row += 1) for (let col = 1; col < BUBBLE_COLS - 1; col += 1) {
    if (bubbleSolid(row, col) || protectedCells.has(bubbleKey(row, col))) continue;
    if ((row === 1 || col === 1) && (row + col) % 3 !== 0) continue;
    if (random() < config.crateDensity) bubbleGame.crates.add(bubbleKey(row, col));
  }
}
function showBubbleIntro() {
  scene = 'bubble-intro'; appShell.dataset.backdrop = 'bubble';
  showGuardianDialogue('bubble', '第四世界｜初次相遇', '一只圆滚滚的陌生引路灵，正把失控的泡光赶回水巷。', '它把一枚滚到你脚边的影泡轻轻推远，抬头等你先问清它的来意。', '你是谁？', showBubbleIdentity);
}
function showBubbleIdentity() {
  scene = 'bubble-intro'; showGuardianDialogue('bubble', '泡光引路灵｜身份确认', '「我是泡光引路灵。你也可以叫我小泡。」', '「我守着每一条重新开始的路。以前，孩子们放下泡泡、绕过木箱，笑声就会在水巷里亮一整晚。」', '这里发生了什么？', showBubbleSituation);
}
function showBubbleSituation() {
  scene = 'bubble-intro'; showGuardianDialogue('bubble', '守护者｜失控的水巷', '「这里的笑声曾经会变成发亮的泡泡。」', '「人们离开以后，泡光失去方向，水巷被影泡和木箱一点点堵住。再没有新的回响，出口也会沉进水底。」', '我能做什么？', showBubbleRules);
}
function showBubbleRules() {
  scene = 'bubble-intro'; showGuardianDialogue('bubble', '泡光引路灵｜迷城约定', '「清出一条路，也要记得给自己留一条路。」', '穿过五轮水巷，击碎木箱、拾取泡光道具，净化每轮出现的影泡；每轮都有四条回声生命。最后一道水门重新亮起时，回归碎片会随潮声浮上来。具体操作和六类道具会留在玩法边栏；如果卡住，小时仍会无条件支援。', '挑选装束，进入第一轮', () => startBubbleWorld(true));
}
let bubbleStartRequest = 0;
function startBubbleWorld(resetWorld = true) {
  ensureWorldRuntimeAssets('bubble', 'high');
  if (!bubbleOutfitImage.complete || !bubbleOutfitImage.naturalWidth) {
    const request = ++bubbleStartRequest;
    const loadingCopy = storyStage.classList.contains('hidden') ? $('resultCopy') : $('storyCopy');
    if (loadingCopy) loadingCopy.textContent = '小时正在展开你的装束与水巷地图……准备好后，第一轮净化会自动开始。';
    let settled = false;
    const proceed = () => {
      if (settled || request !== bubbleStartRequest) return;
      settled = true;
      bubbleStartRequest += 1;
      beginBubbleWorld(resetWorld);
    };
    bubbleOutfitImage.addEventListener('load', proceed, { once: true });
    bubbleOutfitImage.addEventListener('error', proceed, { once: true });
    setTimeout(proceed, 35000);
    return;
  }
  bubbleStartRequest += 1;
  beginBubbleWorld(resetWorld);
}
function beginBubbleWorld(resetWorld = true) {
  if (resetWorld) bubbleGame.stage = 1; scene = 'bubble'; appShell.dataset.backdrop = 'bubble'; setMusicTheme('bubble'); resultCard.classList.add('hidden'); $('worldHub').classList.add('hidden'); storyStage.classList.add('hidden'); $('bubbleLoadout').removeAttribute('open'); showPlayPanel('bubblePanel'); resetBubbleStage();
  requestAnimationFrame(() => window.scrollTo({ top: 0, left: 0, behavior: 'auto' }));
}
function resetBubbleStage() {
  const config = bubbleStages[bubbleGame.stage - 1]; bubbleGame.lives = config.lives; bubbleGame.kills = 0; bubbleGame.totalSpawned = 0; bubbleGame.player = { row: 1, col: 1 }; bubbleGame.enemies = []; bubbleGame.bombs = []; bubbleGame.explosions = []; bubbleGame.maxBubbles = 1; bubbleGame.blastRange = 1; bubbleGame.moveDelay = 112; bubbleGame.lastPlayerMove = 0; bubbleGame.shieldUntil = 0; bubbleGame.invulnerableUntil = 0; bubbleGame.assisted = false; bubbleGame.finished = false; bubbleGame.hasPushGlove = false; bubbleGame.effects = []; bubbleGame.lastTeleport = null; bubbleGame.pickupHistory = []; bubbleGame.lastAction = null;
  buildBubbleMap(); for (let index = 0; index < Math.min(config.goal, config.activeEnemies); index += 1) spawnBubbleEnemy();
  $('bubbleTip').textContent = '用方向键／WASD 移动，按空格或 Enter 放泡；延时水光也会伤到自己，放下后记得绕出十字路径。'; updateBubbleHud(); drawBubbleWorld(performance.now()); cancelAnimationFrame(bubbleGame.raf); bubbleGame.lastFrame = performance.now(); bubbleGame.raf = requestAnimationFrame(bubbleLoop);
}
function spawnBubbleEnemy() {
  const occupied = new Set(bubbleGame.enemies.map(enemy => bubbleKey(enemy.row, enemy.col))); const cells = bubbleSpawnCells().filter(([row,col]) => bubbleWalkable(row,col) && !occupied.has(bubbleKey(row,col)));
  if (!cells.length) return; const [row,col] = cells[bubbleGame.totalSpawned % cells.length]; const id = `echo-${bubbleGame.stage}-${bubbleGame.totalSpawned}`;
  bubbleGame.enemies.push({ id, row, col, nextMoveAt: performance.now() + 700 + bubbleGame.random() * 450, bubbleAt: 0, hue: 285 + (bubbleGame.totalSpawned * 47) % 85 }); bubbleGame.totalSpawned += 1;
}
function updateBubbleHud() {
  const config = bubbleStages[bubbleGame.stage - 1];
  const activeBubbles = bubbleGame.bombs.filter(item => item.owner === 'player').length;
  const shieldActive = bubbleGame.shieldUntil > performance.now();
  $('bubbleStageLabel').textContent = `泡光迷城 · ${bubbleGame.stage} / 5`;
  $('bubbleStageTitle').textContent = config.title;
  $('bubbleGoalText').textContent = `净化 ${bubbleGame.kills} / ${config.goal}`;
  $('bubbleLifeText').textContent = `回声生命 × ${bubbleGame.lives}`;
  $('bubbleRangeStatus').querySelector('b').textContent = `${bubbleGame.blastRange} 格`;
  $('bubbleCapacityStatus').querySelector('b').textContent = `${activeBubbles} / ${bubbleGame.maxBubbles}`;
  $('bubbleGloveStatus').dataset.active = String(bubbleGame.hasPushGlove);
  $('bubbleGloveStatus').querySelector('b').textContent = bubbleGame.hasPushGlove ? '已获得' : '未获得';
  $('bubbleShieldStatus').dataset.active = String(shieldActive);
  $('bubbleShieldStatus').querySelector('b').textContent = shieldActive ? '已点亮' : '未点亮';
  $('bubbleLoadoutSummary').textContent = `${bubbleOutfits[bubbleGame.outfit].name} · 扩散 ${bubbleGame.blastRange} 格 · 容量 ${bubbleGame.maxBubbles}`;
  updateBubbleWardrobe();
}
function updateBubbleWardrobe() {
  const outfit = bubbleOutfits[bubbleGame.outfit];
  const preview = $('bubbleOutfitPreview');
  preview.className = `bubble-outfit-preview outfit-${bubbleGame.outfit}`;
  $('bubbleOutfitName').textContent = outfit.name;
  $('bubbleOutfitCopy').textContent = outfit.copy;
  document.querySelectorAll('[data-outfit]').forEach((item) => item.setAttribute('aria-pressed', String(item.dataset.outfit === bubbleGame.outfit)));
}
function bubblePushBlockReason(row, col) {
  if (!bubbleInside(row, col) || bubbleSolid(row, col)) return '石墙';
  if (bubbleGame.crates.has(bubbleKey(row, col))) return '木箱';
  if (bubbleAt(row, col)) return '另一枚回响泡';
  if (bubbleEnemyAt(row, col)) return '影泡';
  return '';
}
function moveBubblePlayer(dr, dc) {
  if (scene !== 'bubble' || bubbleGame.finished) return false;
  const now = performance.now();
  if (now - bubbleGame.lastPlayerMove < bubbleGame.moveDelay) return false;
  const row = bubbleGame.player.row + dr, col = bubbleGame.player.col + dc;
  const adjacentBubble = bubbleAt(row, col);
  if (adjacentBubble) {
    if (!bubbleGame.hasPushGlove) {
      $('bubbleTip').textContent = '回响泡挡住了路；找到“推泡手套”后才能推动它。';
      playSfx('pull');
      return false;
    }
    const pushedRow = row + dr, pushedCol = col + dc;
    const blocker = bubblePushBlockReason(pushedRow, pushedCol);
    if (blocker) {
      $('bubbleTip').textContent = `推泡受阻：前方是${blocker}，回响泡不会穿过去。`;
      bubbleGame.lastAction = { type: 'push-blocked', blocker, at: now, bubble: { row, col }, target: { row: pushedRow, col: pushedCol } };
      playSfx('pull');
      return false;
    }
    const fuse = adjacentBubble.explodeAt;
    adjacentBubble.creditedToPlayer = true;
    adjacentBubble.row = pushedRow; adjacentBubble.col = pushedCol; adjacentBubble.pushedAt = now;
    bubbleGame.player = { row, col };
    bubbleGame.lastPlayerMove = now;
    bubbleGame.effects.push({ type: 'push', row: pushedRow, col: pushedCol, fromRow: row, fromCol: col, until: now + 430 });
    bubbleGame.lastAction = { type: 'push', at: now, from: { row, col }, to: { row: pushedRow, col: pushedCol }, fuseUnchanged: adjacentBubble.explodeAt === fuse };
    collectBubblePickup(row, col);
    $('bubbleTip').textContent = '推泡手套发出橙光：回响泡被推开一格，原有倒计时继续。';
    playTone(410, .09, .026, 'square'); playSfx('launch'); updateBubbleHud();
    return true;
  }
  if (!bubbleWalkable(row,col)) { playSfx('pull'); return false; }
  bubbleGame.player = { row, col }; bubbleGame.lastPlayerMove = now; bubbleGame.lastAction = { type: 'move', at: now, to: { row, col } }; collectBubblePickup(row,col); playTone(300 + (row + col) * 7, .045, .012, 'triangle');
  return true;
}
function placeBattleBubble(entity = bubbleGame.player, owner = 'player') {
  if (scene !== 'bubble' || bubbleGame.finished) return false;
  if (bubbleAt(entity.row, entity.col)) {
    if (owner === 'player') { $('bubbleTip').textContent = '脚下已经有一枚回响泡，先离开它的扩散路线。'; playSfx('pull'); }
    return false;
  }
  const limit = owner === 'player' ? bubbleGame.maxBubbles : 1;
  if (bubbleGame.bombs.filter(item => item.owner === owner).length >= limit) {
    if (owner === 'player') { $('bubbleTip').textContent = '可用回响泡都还在水巷里；等它们散开，或寻找回响线轴提升容量。'; playSfx('pull'); }
    return false;
  }
  const now = performance.now();
  bubbleGame.bombs.push({ row: entity.row, col: entity.col, owner, creditedToPlayer: owner === 'player', placedAt: now, explodeAt: now + 1700, range: owner === 'player' ? bubbleGame.blastRange : Math.min(3, 1 + Math.floor(bubbleGame.stage / 2)) });
  if (owner === 'player') bubbleGame.lastAction = { type: 'place', at: now, cell: { row: entity.row, col: entity.col } };
  playSfx('launch'); updateBubbleHud(); return true;
}
function bubbleBlastCells(bomb) {
  const cells = [[bomb.row,bomb.col]]; for (const [dr,dc] of [[1,0],[-1,0],[0,1],[0,-1]]) for (let distance = 1; distance <= bomb.range; distance += 1) {
    const row = bomb.row + dr * distance, col = bomb.col + dc * distance; if (bubbleSolid(row,col)) break; cells.push([row,col]); if (bubbleGame.crates.has(bubbleKey(row,col))) break;
  } return cells;
}
function explodeBattleBubble(bomb, now) {
  const cells = bubbleBlastCells(bomb); cells.forEach(([row,col]) => {
    const key = bubbleKey(row,col); bubbleGame.explosions.push({ row, col, until: now + 410, creditedToPlayer: Boolean(bomb.creditedToPlayer), sourceOwner: bomb.owner });
    if (bubbleGame.crates.delete(key)) {
      const roll = bubbleGame.random(); if (roll < .46) {
        const weightedRoll = bubbleGame.random() * 100;
        let cursor = 0, type = 'range';
        for (const [candidate, item] of Object.entries(bubblePickupCatalog)) { cursor += item.weight; if (weightedRoll < cursor) { type = candidate; break; } }
        bubbleGame.pickups.push({ row, col, type });
      }
    }
    const chained = bubbleAt(row,col); if (chained && chained !== bomb) {
      if (bomb.creditedToPlayer) chained.creditedToPlayer = true;
      chained.explodeAt = Math.min(chained.explodeAt, now + 25);
    }
  }); playSfx('slice'); updateBubbleHud();
}
function bubbleCellDanger(row,col,now,horizon=720) {
  return bubbleGame.bombs.some(bomb => bomb.explodeAt >= now && bomb.explodeAt - now < horizon && bubbleBlastCells(bomb).some(([r,c]) => r === row && c === col));
}
function bubbleTeleportBaseSafe(row, col, now, horizon = 1900) {
  return bubbleWalkable(row, col)
    && !bubbleEnemyAt(row, col)
    && !bubbleGame.explosions.some(item => item.row === row && item.col === col && item.until > now)
    && !bubbleCellDanger(row, col, now, horizon);
}
function bubbleTeleportEscapeCells(row, col, now) {
  return BUBBLE_VECTORS
    .map(([dr,dc]) => ({ row: row + dr, col: col + dc }))
    .filter(cell => bubbleTeleportBaseSafe(cell.row, cell.col, now, 1250));
}
function bubbleTeleportRegionSize(startRow, startCol, now) {
  const queue = [{ row: startRow, col: startCol }], visited = new Set([bubbleKey(startRow, startCol)]);
  while (queue.length && visited.size < 18) {
    const current = queue.shift();
    for (const [dr,dc] of BUBBLE_VECTORS) {
      const row = current.row + dr, col = current.col + dc, key = bubbleKey(row, col);
      if (visited.has(key) || !bubbleTeleportBaseSafe(row, col, now, 1250)) continue;
      visited.add(key); queue.push({ row, col });
    }
  }
  return visited.size;
}
function findBubbleTeleportDestination(now, origin) {
  const candidates = [];
  for (let row = 1; row < BUBBLE_ROWS - 1; row += 1) for (let col = 1; col < BUBBLE_COLS - 1; col += 1) {
    if (row === origin.row && col === origin.col || !bubbleTeleportBaseSafe(row, col, now)) continue;
    const exits = bubbleTeleportEscapeCells(row, col, now).length;
    if (exits < 2) continue;
    const regionSize = bubbleTeleportRegionSize(row, col, now);
    if (regionSize < 7) continue;
    const enemyDistance = bubbleGame.enemies.length ? Math.min(...bubbleGame.enemies.map(enemy => Math.abs(enemy.row - row) + Math.abs(enemy.col - col))) : 20;
    if (enemyDistance < 3) continue;
    const bubbleDistance = bubbleGame.bombs.length ? Math.min(...bubbleGame.bombs.map(bomb => Math.abs(bomb.row - row) + Math.abs(bomb.col - col))) : 20;
    const travelDistance = Math.abs(origin.row - row) + Math.abs(origin.col - col);
    candidates.push({ row, col, exits, regionSize, enemyDistance, bubbleDistance, score: exits * 40 + regionSize * 3 + Math.min(12, enemyDistance) * 7 + Math.min(10, bubbleDistance) * 3 + travelDistance });
  }
  candidates.sort((a,b) => b.score - a.score || b.exits - a.exits || b.regionSize - a.regionSize || a.row - b.row || a.col - b.col);
  return candidates[0] || null;
}
function teleportBubblePlayer(now = performance.now()) {
  const origin = { ...bubbleGame.player };
  const destination = findBubbleTeleportDestination(now, origin);
  if (!destination) {
    $('bubbleTip').textContent = '折光毯没有找到安全开阔处，先替你收起，等水光散去再寻找。';
    bubbleGame.lastTeleport = { from: origin, to: null, at: now, safe: false, reason: 'no-safe-open-cell' };
    return false;
  }
  bubbleGame.player = { row: destination.row, col: destination.col };
  bubbleGame.invulnerableUntil = Math.max(bubbleGame.invulnerableUntil, now + 720);
  bubbleGame.effects.push({ type: 'warp-origin', row: origin.row, col: origin.col, until: now + 620 });
  bubbleGame.effects.push({ type: 'warp-destination', row: destination.row, col: destination.col, until: now + 760 });
  bubbleGame.lastTeleport = { from: origin, to: { row: destination.row, col: destination.col }, at: now, safe: true, exits: destination.exits, regionSize: destination.regionSize, enemyDistance: destination.enemyDistance, inBlastPath: false };
  bubbleGame.lastAction = { type: 'teleport', at: now, from: origin, to: { row: destination.row, col: destination.col } };
  $('bubbleTip').textContent = `折光毯展开：已折跃到安全开阔格（${destination.row}，${destination.col}），短暂获得折光保护。`;
  playTone(520, .16, .032, 'sine'); setTimeout(() => playTone(760, .12, .022, 'triangle'), 70); playSfx('success');
  return true;
}
function collectBubblePickup(row,col) {
  const index = bubbleGame.pickups.findIndex(item => item.row === row && item.col === col); if (index < 0) return; const item = bubbleGame.pickups.splice(index,1)[0];
  const now = performance.now(); bubbleGame.pickupHistory.push({ type: item.type, name: bubblePickupCatalog[item.type].name, at: now });
  if (item.type === 'range') { bubbleGame.blastRange = Math.min(4, bubbleGame.blastRange + 1); $('bubbleTip').textContent = `水纹棱镜亮起：扩散距离提升为 ${bubbleGame.blastRange} 格。`; }
  else if (item.type === 'capacity') { bubbleGame.maxBubbles = Math.min(3, bubbleGame.maxBubbles + 1); $('bubbleTip').textContent = `回响线轴展开：现在可同时放置 ${bubbleGame.maxBubbles} 个回响泡。`; }
  else if (item.type === 'life') { bubbleGame.lives = Math.min(6, bubbleGame.lives + 1); $('bubbleTip').textContent = '回声心灯亮起：找回一条回声生命。'; }
  else if (item.type === 'shield') { bubbleGame.shieldUntil = now + 12000; $('bubbleTip').textContent = '月港薄盾已点亮，可抵挡下一次水光。'; }
  else if (item.type === 'glove') { bubbleGame.hasPushGlove = true; $('bubbleTip').textContent = '推泡手套已戴好：朝相邻回响泡移动，可把它推入后一格空位。'; }
  else if (item.type === 'teleport') { teleportBubblePlayer(now); }
  if (item.type !== 'teleport') playSfx('hit');
  updateBubbleHud();
}
function runBubbleEnemy(enemy, now) {
  const config = bubbleStages[bubbleGame.stage - 1]; if (now < enemy.nextMoveAt) return; enemy.nextMoveAt = now + config.aiStep * (.82 + bubbleGame.random() * .42);
  const options = [[1,0],[-1,0],[0,1],[0,-1]].map(([dr,dc]) => ({ row: enemy.row + dr, col: enemy.col + dc })).filter(cell => bubbleWalkable(cell.row,cell.col) && !bubbleGame.enemies.some(other => other !== enemy && other.row === cell.row && other.col === cell.col));
  const safe = options.filter(cell => !bubbleCellDanger(cell.row,cell.col,now)); const pool = safe.length ? safe : options;
  if (pool.length) { pool.sort((a,b) => (Math.abs(a.row-bubbleGame.player.row)+Math.abs(a.col-bubbleGame.player.col))-(Math.abs(b.row-bubbleGame.player.row)+Math.abs(b.col-bubbleGame.player.col))); const next = bubbleGame.random() < .58 ? pool[0] : pool[Math.floor(bubbleGame.random()*pool.length)]; enemy.row = next.row; enemy.col = next.col; }
  const nearPlayer = Math.abs(enemy.row-bubbleGame.player.row)+Math.abs(enemy.col-bubbleGame.player.col) <= 4; const nearCrate = [[1,0],[-1,0],[0,1],[0,-1]].some(([dr,dc]) => bubbleGame.crates.has(bubbleKey(enemy.row+dr,enemy.col+dc)));
  if (now > enemy.bubbleAt && (nearPlayer || nearCrate) && bubbleGame.random() < config.aiBubbleChance) { if (placeBattleBubble(enemy, enemy.id)) enemy.bubbleAt = now + 2300; }
}
function hitBubblePlayer(now) {
  if (now < bubbleGame.invulnerableUntil) return; if (now < bubbleGame.shieldUntil) { bubbleGame.shieldUntil = 0; bubbleGame.invulnerableUntil = now + 800; $('bubbleTip').textContent = '月港薄盾替你挡住了这次水光。'; playSfx('hit'); updateBubbleHud(); return; }
  bubbleGame.lives -= 1; bubbleGame.invulnerableUntil = now + 1550; bubbleGame.player = { row: 1, col: 1 }; playSfx('fail'); updateBubbleHud();
  if (bubbleGame.lives <= 0) finishBubbleStage(false); else $('bubbleTip').textContent = '一条回声生命熄灭了；你已在起点复活，并获得短暂无敌。';
}
function updateBubbleWorld(now) {
  for (let index = bubbleGame.bombs.length - 1; index >= 0; index -= 1) if (bubbleGame.bombs[index].explodeAt <= now) { const [bomb] = bubbleGame.bombs.splice(index,1); explodeBattleBubble(bomb,now); }
  bubbleGame.explosions = bubbleGame.explosions.filter(item => item.until > now); bubbleGame.effects = bubbleGame.effects.filter(item => item.until > now); const blastKeys = new Set(bubbleGame.explosions.map(item => bubbleKey(item.row,item.col))); const playerBlastKeys = new Set(bubbleGame.explosions.filter(item => item.creditedToPlayer).map(item => bubbleKey(item.row,item.col)));
  if (bubbleGame.shieldUntil && bubbleGame.shieldUntil <= now) { bubbleGame.shieldUntil = 0; updateBubbleHud(); }
  if (blastKeys.has(bubbleKey(bubbleGame.player.row,bubbleGame.player.col))) hitBubblePlayer(now);
  for (let index = bubbleGame.enemies.length - 1; index >= 0; index -= 1) {
    const enemy = bubbleGame.enemies[index]; if (playerBlastKeys.has(bubbleKey(enemy.row,enemy.col))) { bubbleGame.enemies.splice(index,1); bubbleGame.kills += 1; playSfx('success'); updateBubbleHud(); continue; }
    if (enemy.row === bubbleGame.player.row && enemy.col === bubbleGame.player.col) hitBubblePlayer(now); runBubbleEnemy(enemy,now);
  }
  const config = bubbleStages[bubbleGame.stage - 1]; while (!bubbleGame.finished && bubbleGame.enemies.length < config.activeEnemies && bubbleGame.totalSpawned < config.goal) spawnBubbleEnemy();
  if (bubbleGame.kills >= config.goal && !bubbleGame.finished) finishBubbleStage(true);
}
function bubbleLoop(now) { if (scene !== 'bubble') return; bubbleGame.lastFrame = now; updateBubbleWorld(now); drawBubbleWorld(now); if (scene === 'bubble') bubbleGame.raf = requestAnimationFrame(bubbleLoop); }
function bubbleCellRect(row,col,padding=3) { return { x:BUBBLE_X+col*BUBBLE_CELL+padding,y:BUBBLE_Y+row*BUBBLE_CELL+padding,w:BUBBLE_CELL-padding*2,h:BUBBLE_CELL-padding*2 }; }
function drawBubbleCharacter(row,col,colors,enemy=false,now=0) {
  const cx=BUBBLE_X+col*BUBBLE_CELL+BUBBLE_CELL/2,cy=BUBBLE_Y+row*BUBBLE_CELL+BUBBLE_CELL/2+Math.sin(now/210+row+col)*2; bubbleCtx.save(); bubbleCtx.translate(cx,cy); bubbleCtx.scale(enemy?1.35:1.18,enemy?1.35:1.18); bubbleCtx.shadowColor=enemy?'#ff90c9':'#9dfff0';bubbleCtx.shadowBlur=13;
  bubbleCtx.fillStyle=colors.body;bubbleCtx.beginPath();bubbleCtx.arc(0,2,19,0,Math.PI*2);bubbleCtx.fill();bubbleCtx.fillStyle=colors.trim;bubbleCtx.beginPath();bubbleCtx.arc(0,-12,14,Math.PI,0);bubbleCtx.fill();bubbleCtx.fillStyle='#182e55';bubbleCtx.fillRect(-8,-1,4,6);bubbleCtx.fillRect(4,-1,4,6);bubbleCtx.fillStyle=colors.accent;bubbleCtx.fillRect(-17,17,12,5);bubbleCtx.fillRect(5,17,12,5); if(enemy){bubbleCtx.strokeStyle='#582253';bubbleCtx.lineWidth=3;bubbleCtx.beginPath();bubbleCtx.moveTo(-9,9);bubbleCtx.lineTo(0,5);bubbleCtx.lineTo(9,9);bubbleCtx.stroke();} bubbleCtx.restore();
}
function bubbleOutfitAssetReady() {
  return bubbleOutfitImage.complete && bubbleOutfitImage.naturalWidth === BUBBLE_OUTFIT_FRAME_WIDTH * 4 && bubbleOutfitImage.naturalHeight === BUBBLE_OUTFIT_FRAME_HEIGHT;
}
function drawBubblePlayer(row, col, outfit, now = 0) {
  if (!bubbleOutfitAssetReady()) { drawBubbleCharacter(row, col, outfit, false, now); return 'fallback'; }
  const bob = Math.sin(now / 210 + row + col) * 2;
  const centerX = BUBBLE_X + col * BUBBLE_CELL + BUBBLE_CELL / 2;
  const spriteHeight = 112, spriteWidth = spriteHeight * BUBBLE_OUTFIT_FRAME_WIDTH / BUBBLE_OUTFIT_FRAME_HEIGHT;
  const feetY = BUBBLE_Y + (row + 1) * BUBBLE_CELL + 5 + bob;
  bubbleCtx.save();
  bubbleCtx.fillStyle = '#071b35a3';
  bubbleCtx.beginPath(); bubbleCtx.ellipse(centerX, feetY - 3, 20, 7, 0, 0, Math.PI * 2); bubbleCtx.fill();
  bubbleCtx.shadowColor = '#9dfff0'; bubbleCtx.shadowBlur = 15;
  bubbleCtx.drawImage(bubbleOutfitImage, outfit.frame * BUBBLE_OUTFIT_FRAME_WIDTH, 0, BUBBLE_OUTFIT_FRAME_WIDTH, BUBBLE_OUTFIT_FRAME_HEIGHT, centerX - spriteWidth / 2, feetY - spriteHeight, spriteWidth, spriteHeight);
  bubbleCtx.restore();
  return 'sprite';
}
function drawBubbleWorld(now) {
  if (bubbleBackground.complete && bubbleBackground.naturalWidth) bubbleCtx.drawImage(bubbleBackground,0,0,880,600); else { const gradient=bubbleCtx.createLinearGradient(0,0,880,600);gradient.addColorStop(0,'#173f5b');gradient.addColorStop(.55,'#17264e');gradient.addColorStop(1,'#50305d');bubbleCtx.fillStyle=gradient;bubbleCtx.fillRect(0,0,880,600); }
  bubbleCtx.fillStyle='#07142a36';bubbleCtx.fillRect(0,0,880,600);
  bubbleCtx.fillStyle='#09142c8c';bubbleCtx.fillRect(BUBBLE_X-10,BUBBLE_Y-10,BUBBLE_COLS*BUBBLE_CELL+20,BUBBLE_ROWS*BUBBLE_CELL+20);
  for(let row=0;row<BUBBLE_ROWS;row+=1)for(let col=0;col<BUBBLE_COLS;col+=1){const r=bubbleCellRect(row,col);bubbleCtx.fillStyle=(row+col)%2?'#24496f70':'#2c557868';bubbleCtx.fillRect(r.x,r.y,r.w,r.h);if(bubbleSolid(row,col)){bubbleCtx.fillStyle='#50618ae8';bubbleCtx.beginPath();canvasRoundRectPath(bubbleCtx,r.x+2,r.y+2,r.w-4,r.h-4,11);bubbleCtx.fill();bubbleCtx.strokeStyle='#b5dcea99';bubbleCtx.stroke();}}
  bubbleGame.crates.forEach(key=>{const[row,col]=key.split(',').map(Number),r=bubbleCellRect(row,col,7);bubbleCtx.fillStyle='#a66c57';bubbleCtx.beginPath();canvasRoundRectPath(bubbleCtx,r.x,r.y,r.w,r.h,8);bubbleCtx.fill();bubbleCtx.strokeStyle='#f0ba7f';bubbleCtx.lineWidth=3;bubbleCtx.beginPath();bubbleCtx.moveTo(r.x+7,r.y+7);bubbleCtx.lineTo(r.x+r.w-7,r.y+r.h-7);bubbleCtx.moveTo(r.x+r.w-7,r.y+7);bubbleCtx.lineTo(r.x+7,r.y+r.h-7);bubbleCtx.stroke();});
  bubbleGame.pickups.forEach(item=>{const catalog=bubblePickupCatalog[item.type],cx=BUBBLE_X+item.col*BUBBLE_CELL+28,cy=BUBBLE_Y+item.row*BUBBLE_CELL+28;bubbleCtx.fillStyle=catalog.color;bubbleCtx.shadowColor=catalog.color;bubbleCtx.shadowBlur=15;bubbleCtx.beginPath();bubbleCtx.arc(cx,cy,15,0,Math.PI*2);bubbleCtx.fill();bubbleCtx.shadowBlur=0;bubbleCtx.strokeStyle='#fff8db';bubbleCtx.lineWidth=2;bubbleCtx.stroke();bubbleCtx.fillStyle='#26365b';bubbleCtx.font='900 16px "Microsoft YaHei", sans-serif';bubbleCtx.textAlign='center';bubbleCtx.textBaseline='middle';bubbleCtx.fillText(catalog.icon,cx,cy+1);});
  bubbleGame.bombs.forEach(item=>{const cx=BUBBLE_X+item.col*BUBBLE_CELL+28,cy=BUBBLE_Y+item.row*BUBBLE_CELL+28,remain=Math.max(0,item.explodeAt-now),fuseProgress=Math.max(0,Math.min(1,remain/1700));if(remain<820){bubbleCtx.save();bubbleCtx.globalAlpha=.12+.12*(1-fuseProgress);bubbleCtx.fillStyle=item.owner==='player'?'#a7fff0':'#ff9ccc';bubbleBlastCells(item).forEach(([row,col])=>{const warning=bubbleCellRect(row,col,4);bubbleCtx.beginPath();canvasRoundRectPath(bubbleCtx,warning.x,warning.y,warning.w,warning.h,13);bubbleCtx.fill();});bubbleCtx.restore();}bubbleCtx.fillStyle=item.owner==='player'?'#a7fff0':'#ff9ccc';bubbleCtx.globalAlpha=.82+.18*Math.sin(remain/65);bubbleCtx.beginPath();bubbleCtx.arc(cx,cy,20,0,Math.PI*2);bubbleCtx.fill();bubbleCtx.strokeStyle='#fff7dc';bubbleCtx.lineWidth=3;bubbleCtx.stroke();bubbleCtx.globalAlpha=1;bubbleCtx.strokeStyle=item.owner==='player'?'#173f5b':'#6c254f';bubbleCtx.lineWidth=4;bubbleCtx.beginPath();bubbleCtx.arc(cx,cy,25,-Math.PI/2,-Math.PI/2+Math.PI*2*fuseProgress);bubbleCtx.stroke();bubbleCtx.fillStyle='#26345f';bubbleCtx.fillRect(cx-2,cy-26,4,9);});
  bubbleGame.explosions.forEach(item=>{const r=bubbleCellRect(item.row,item.col,1);bubbleCtx.fillStyle=`rgba(167,255,240,${Math.max(.18,(item.until-now)/410)})`;bubbleCtx.shadowColor='#bfffee';bubbleCtx.shadowBlur=20;bubbleCtx.beginPath();canvasRoundRectPath(bubbleCtx,r.x,r.y,r.w,r.h,18);bubbleCtx.fill();bubbleCtx.shadowBlur=0;});
  bubbleGame.effects.forEach(effect=>{const cx=BUBBLE_X+effect.col*BUBBLE_CELL+28,cy=BUBBLE_Y+effect.row*BUBBLE_CELL+28,remaining=Math.max(0,effect.until-now),strength=Math.min(1,remaining/430);bubbleCtx.save();if(effect.type==='push'){const fromX=BUBBLE_X+effect.fromCol*BUBBLE_CELL+28,fromY=BUBBLE_Y+effect.fromRow*BUBBLE_CELL+28;bubbleCtx.strokeStyle=`rgba(255,189,121,${strength})`;bubbleCtx.lineWidth=7;bubbleCtx.lineCap='round';bubbleCtx.beginPath();bubbleCtx.moveTo(fromX,fromY);bubbleCtx.lineTo(cx,cy);bubbleCtx.stroke();bubbleCtx.fillStyle='#ffbd79';bubbleCtx.font='900 23px sans-serif';bubbleCtx.textAlign='center';bubbleCtx.fillText('⇢',cx,cy-24);}else{const radius=18+(1-strength)*24;bubbleCtx.strokeStyle=effect.type==='warp-destination'?`rgba(216,180,255,${strength})`:`rgba(167,255,240,${strength})`;bubbleCtx.lineWidth=5;bubbleCtx.shadowColor=bubbleCtx.strokeStyle;bubbleCtx.shadowBlur=18;bubbleCtx.beginPath();bubbleCtx.arc(cx,cy,radius,0,Math.PI*2);bubbleCtx.stroke();bubbleCtx.font='900 24px sans-serif';bubbleCtx.textAlign='center';bubbleCtx.fillStyle=bubbleCtx.strokeStyle;bubbleCtx.fillText('✦',cx,cy+8);}bubbleCtx.restore();});
  bubbleGame.enemies.forEach(enemy=>drawBubbleCharacter(enemy.row,enemy.col,{body:`hsl(${enemy.hue} 70% 72%)`,trim:'#472b64',accent:'#ff9fc8'},true,now));
  const outfit=bubbleOutfits[bubbleGame.outfit];bubbleCtx.globalAlpha=now<bubbleGame.invulnerableUntil&&Math.floor(now/100)%2?.35:1;drawBubblePlayer(bubbleGame.player.row,bubbleGame.player.col,outfit,now);bubbleCtx.globalAlpha=1;
  bubbleCtx.fillStyle='#eef8ff';bubbleCtx.font='600 13px "Microsoft YaHei"';bubbleCtx.textAlign='left';bubbleCtx.fillText(`装束：${outfit.name}　扩散 ${bubbleGame.blastRange} 格　容量 ${bubbleGame.bombs.filter(item=>item.owner==='player').length}/${bubbleGame.maxBubbles}　手套 ${bubbleGame.hasPushGlove?'已获得':'未获得'}${bubbleGame.shieldUntil>now?'　薄盾已亮起':''}`,82,29);
}
function finishBubbleStage(success) {
  if (scene !== 'bubble' || bubbleGame.finished) return;
  const config=bubbleStages[bubbleGame.stage-1];
  if (success && !bubbleGame.assisted && bubbleGame.kills < config.goal) { $('bubbleTip').textContent = `还需由你净化 ${config.goal - bubbleGame.kills} 个影泡，水门才会开启。`; updateBubbleHud(); return; }
  bubbleGame.finished = true; scene='bubble-result';cancelAnimationFrame(bubbleGame.raf);setMusicTheme('bubble');$('bubblePanel').classList.add('hidden');resultCard.classList.remove('hidden');$('resultPortrait').src='./assets/bubble-guardian-runtime.webp';$('resultPortrait').classList.remove('hidden');
  const final=bubbleGame.stage===5;if(success&&final)awardFragment('bubble');$('resultChapter').textContent=success?(final?'系统｜泡光迷城恢复':`泡光迷城｜净化 ${bubbleGame.stage} / 5`):`泡光迷城 ${bubbleGame.stage} / 5｜暂未通过`;$('resultTitle').textContent=success?(final?'整座水巷同时浮起了清亮的泡光。':'引路灵推开了下一道水门。'):'最后一条回声生命熄灭了。';$('resultCopy').textContent=success?`${bubbleGame.assisted?'系统替你完成了这一轮净化。':''}${config.memory}${final?` 泡光引路灵交出第四枚回归碎片。回归碎片 +1｜当前 ${fragments}。`:''}`:'泡光引路灵没有催促你。你可以重试、无限呼叫系统援助，或先去别的世界。';
  const choices=$('resultChoices');choices.innerHTML='';if(success&&final){addChoice(choices,completedWorlds.size>=levelRegistry.length?'看看门后还有什么':'前往逐光长街',completedWorlds.size>=levelRegistry.length?showFinalTeaser:showRunnerIntro);addChoice(choices,'自由选择世界',showWorldHub,true);addChoice(choices,'重走泡光迷城',()=>startBubbleWorld(true),true);}else{if(success)addChoice(choices,'进入下一轮净化',()=>{bubbleGame.stage+=1;startBubbleWorld(false);});else{addChoice(choices,'重试本小关',()=>startBubbleWorld(false));addChoice(choices,'请求支援',()=>requestAssistFromFailure('bubble'));}addChoice(choices,'返回世界选择',showWorldHub,true);}
}
[['bubbleUpButton',-1,0],['bubbleDownButton',1,0],['bubbleLeftButton',0,-1],['bubbleRightButton',0,1]].forEach(([id,dr,dc])=>$(id).addEventListener('click',()=>moveBubblePlayer(dr,dc)));
$('bubblePlaceButton').addEventListener('click',()=>placeBattleBubble());$('restartBubbleButton').addEventListener('click',resetBubbleStage);$('skipBubbleWorld').addEventListener('click',()=>confirmSkipWorld('bubble'));$('bubbleAssistButton').addEventListener('click',()=>openAssist('bubble'));
$('bubbleNextTrack').addEventListener('click',()=>changeBubbleTrack(1));
document.querySelectorAll('[data-outfit]').forEach(button=>button.addEventListener('click',()=>{bubbleGame.outfit=button.dataset.outfit;playSfx('hit');updateBubbleHud();if(scene==='bubble')drawBubbleWorld(performance.now());}));
window.addEventListener('keydown',event=>{
  if(scene!=='bubble') return;
  const moves={ArrowUp:[-1,0],KeyW:[-1,0],ArrowDown:[1,0],KeyS:[1,0],ArrowLeft:[0,-1],KeyA:[0,-1],ArrowRight:[0,1],KeyD:[0,1]};
  if(moves[event.code]) { event.preventDefault(); moveBubblePlayer(...moves[event.code]); }
  else if(['Space','Enter','NumpadEnter'].includes(event.code)) { event.preventDefault(); if(!event.repeat) placeBattleBubble(); }
});
function bubbleTestSnapshot() {
  const now = performance.now();
  return {
    scene, stage: bubbleGame.stage, lives: bubbleGame.lives, kills: bubbleGame.kills, goal: bubbleStages[bubbleGame.stage-1]?.goal,
    outfit: bubbleGame.outfit, outfitFrame: bubbleOutfits[bubbleGame.outfit].frame, outfitAssetReady: bubbleOutfitAssetReady(), outfitRenderer: bubbleOutfitAssetReady()?'sprite':'fallback',
    player: { ...bubbleGame.player }, enemies: bubbleGame.enemies.map(({row,col,id})=>({row,col,id})), crates: [...bubbleGame.crates],
    bombs: bubbleGame.bombs.map(({row,col,owner,creditedToPlayer,range,explodeAt,pushedAt})=>({row,col,owner,creditedToPlayer:Boolean(creditedToPlayer),range,explodeAt,pushedAt:pushedAt||null,fuseRemaining:Math.max(0,explodeAt-now)})),
    explosions: bubbleGame.explosions.map(({row,col,until,creditedToPlayer,sourceOwner})=>({row,col,until,creditedToPlayer:Boolean(creditedToPlayer),sourceOwner})), pickups: bubbleGame.pickups.map(({row,col,type})=>({row,col,type,name:bubblePickupCatalog[type].name})), effects: bubbleGame.effects.map(({type,row,col,until})=>({type,row,col,until})),
    blastRange: bubbleGame.blastRange, maxBubbles: bubbleGame.maxBubbles, activePlayerBubbles: bubbleGame.bombs.filter(item=>item.owner==='player').length,
    hasPushGlove: bubbleGame.hasPushGlove, shieldActive: bubbleGame.shieldUntil>now, shieldUntil: bubbleGame.shieldUntil, invulnerableUntil: bubbleGame.invulnerableUntil,
    lastTeleport: bubbleGame.lastTeleport ? JSON.parse(JSON.stringify(bubbleGame.lastTeleport)) : null,
    lastAction: bubbleGame.lastAction ? JSON.parse(JSON.stringify(bubbleGame.lastAction)) : null,
    pickupHistory: bubbleGame.pickupHistory.map(item=>({...item})), tip: $('bubbleTip').textContent,
    hud: { range: $('bubbleRangeStatus').textContent.trim(), capacity: $('bubbleCapacityStatus').textContent.trim(), glove: $('bubbleGloveStatus').textContent.trim(), shield: $('bubbleShieldStatus').textContent.trim() },
    stages: bubbleStages.map(({title,goal,lives,activeEnemies,crateDensity,aiStep,aiBubbleChance})=>({title,goal,lives,activeEnemies,crateDensity,aiStep,aiBubbleChance})),
    pickupCatalog: Object.entries(bubblePickupCatalog).map(([type,{name,icon,color,weight}])=>({type,name,icon,color,weight})),
    placementKeys: ['Space','Enter','NumpadEnter'], fragment: completedWorlds.has('bubble')
  };
}
const bubbleReadOnlyTestApi = Object.freeze({ state: bubbleTestSnapshot, renderAt: (now=1000)=>drawBubbleWorld(now) });
Object.defineProperty(window,'__bubbleTest',{value:bubbleReadOnlyTestApi,writable:false,configurable:false});
const bubbleQaLocalHost = ['localhost','127.0.0.1','::1','[::1]'].includes(location.hostname);
const bubbleQaScenarioNames = Object.freeze(['input-empty','push-open','push-wall','push-crate','push-bubble','push-enemy','pickup-range','pickup-capacity','pickup-life','pickup-shield','pickup-glove','pickup-teleport','enemy-self-blast','player-hit']);
function loadBubbleQaScenario(name) {
  if (!bubbleQaLocalHost || scene !== 'bubble' || !bubbleQaScenarioNames.includes(name)) throw new Error('泡光本机验收场景不可用');
  const now = performance.now(), config = bubbleStages[bubbleGame.stage - 1];
  bubbleGame.player = { row: 1, col: 1 }; bubbleGame.enemies = [{ id:'qa-echo', row:7, col:11, nextMoveAt:Number.MAX_SAFE_INTEGER, bubbleAt:Number.MAX_SAFE_INTEGER, hue:315 }];
  bubbleGame.crates = new Set(); bubbleGame.bombs = []; bubbleGame.explosions = []; bubbleGame.pickups = []; bubbleGame.effects = [];
  bubbleGame.lives = config.lives; bubbleGame.kills = 0; bubbleGame.totalSpawned = config.goal; bubbleGame.finished = false; bubbleGame.maxBubbles = 1; bubbleGame.blastRange = 1; bubbleGame.hasPushGlove = false; bubbleGame.shieldUntil = 0; bubbleGame.invulnerableUntil = 0; bubbleGame.lastPlayerMove = now - 1000; bubbleGame.lastTeleport = null; bubbleGame.pickupHistory = []; bubbleGame.lastAction = null;
  const qaBomb = (row,col,owner='player',range=1,delay=8000)=>({row,col,owner,creditedToPlayer:owner==='player',range,explodeAt:now+delay});
  if (name === 'push-open') { bubbleGame.hasPushGlove = true; bubbleGame.bombs = [qaBomb(1,2)]; }
  else if (name === 'push-wall') { bubbleGame.player = { row:1,col:2 }; bubbleGame.hasPushGlove = true; bubbleGame.bombs = [qaBomb(1,1)]; }
  else if (name === 'push-crate') { bubbleGame.hasPushGlove = true; bubbleGame.bombs = [qaBomb(1,2)]; bubbleGame.crates.add(bubbleKey(1,3)); }
  else if (name === 'push-bubble') { bubbleGame.hasPushGlove = true; bubbleGame.bombs = [qaBomb(1,2),qaBomb(1,3,'qa-blocker')]; }
  else if (name === 'push-enemy') { bubbleGame.hasPushGlove = true; bubbleGame.bombs = [qaBomb(1,2)]; bubbleGame.enemies = [{ id:'qa-blocker', row:1, col:3, nextMoveAt:Number.MAX_SAFE_INTEGER, bubbleAt:Number.MAX_SAFE_INTEGER, hue:315 }]; }
  else if (name.startsWith('pickup-')) {
    const type = name.slice('pickup-'.length); bubbleGame.pickups = [{ row:1,col:2,type }];
    if (type === 'life') bubbleGame.lives = Math.max(1,config.lives-1);
    if (type === 'teleport') bubbleGame.bombs = [qaBomb(1,4,'qa-hazard',3,1500)];
  }
  else if (name === 'enemy-self-blast') { bubbleGame.enemies = [{ id:'qa-echo', row:3, col:3, nextMoveAt:Number.MAX_SAFE_INTEGER, bubbleAt:Number.MAX_SAFE_INTEGER, hue:315 }]; bubbleGame.bombs = [qaBomb(3,3,'qa-echo',1,120)]; }
  else if (name === 'player-hit') { bubbleGame.enemies = [{ id:'qa-echo', row:3, col:3, nextMoveAt:Number.MAX_SAFE_INTEGER, bubbleAt:Number.MAX_SAFE_INTEGER, hue:315 }]; bubbleGame.bombs = [qaBomb(3,3,'player',1,120)]; }
  $('bubbleTip').textContent = `本机受控验收：${name}`; updateBubbleHud(); drawBubbleWorld(now); return bubbleTestSnapshot();
}
if (bubbleQaLocalHost) Object.defineProperty(window,'__bubbleQa',{value:Object.freeze({scenarios:[...bubbleQaScenarioNames],load:loadBubbleQaScenario}),writable:false,configurable:false});

const runnerCanvas = $('runnerCanvas'), runnerCtx = runnerCanvas.getContext('2d');
const runnerBackground = deferRuntimeImage(new Image(), './assets/runner-street-background-runtime.webp');
const RUNNER_START_X = 80;
const RUNNER_VIEW_WIDTH = 960;
const runnerStages = [
  { title: '第一盏路灯', distance: 1870, speed: 220, obstacleCount: 5, obstacleSpacing: 300, safeStart: 350, safeFinish: 320, pattern: ['ground','spike','overhead','ground','overhead'], memory: '你想起第一次按下跳跃键时，角色刚好越过那块矮砖。' },
  { title: '屋檐之间', distance: 2328, speed: 245, obstacleCount: 7, obstacleSpacing: 285, safeStart: 320, safeFinish: 298, pattern: ['overhead','ground','gap','clear','spike','overhead','ground'], memory: '你曾在放学后反复重来，只为把动作接得更顺。' },
  { title: '风穿过天桥', distance: 2835, speed: 270, obstacleCount: 9, obstacleSpacing: 270, safeStart: 340, safeFinish: 335, pattern: ['ground','platform','clear','overhead','gap','clear','spike','overhead','ground'], memory: '失败画面并不可怕，因为下一次总会跑得更远一点。' },
  { title: '暮色加速', distance: 3450, speed: 300, obstacleCount: 11, obstacleSpacing: 260, safeStart: 400, safeFinish: 450, pattern: ['overhead','spike','gap','clear','platform','clear','ground','spike','overhead','ground','overhead'], memory: '你记得自己会在困难路段前，下意识坐直一些。' },
  { title: '回家以前', distance: 4125, speed: 330, obstacleCount: 13, obstacleSpacing: 250, safeStart: 480, safeFinish: 645, pattern: ['ground','spike','platform','clear','overhead','gap','clear','ground','platform','clear','spike','overhead','ground'], memory: '那条曾像没有尽头的路，终于在归家光门前回应了你的脚步。' }
];
const RUNNER_GEOMETRY = Object.freeze({
  player: Object.freeze({ screenAnchorX: 320, width: 48, standingHeight: 78, slidingHeight: 42, insetX: 6, insetY: 5 }),
  ground: Object.freeze({ y: 438, width: 48, height: 55, insetX: 4, insetY: 10 }),
  overhead: Object.freeze({ y: 382, width: 64, height: 62, insetX: 4, insetY: 4 }),
  spike: Object.freeze({ y: 465, width: 40, height: 28, insetX: 7, insetY: 10 }),
  gap: Object.freeze({ y: 493, width: 72, height: 47, insetX: 0, insetY: 0 }),
  platform: Object.freeze({ y: 441, width: 184, height: 52, insetX: 0, insetY: 0 }),
  clear: Object.freeze({ y: 493, width: 0, height: 0, insetX: 0, insetY: 0 })
});
const runnerGame = { stage: 1, elapsed: 0, worldX: RUNNER_START_X, cameraX: 0, finishX: RUNNER_START_X, lives: 3, y: 410, vy: 0, grounded: true, supportId: '', fallingGapId: '', lastGroundedAt: 0, sliding: false, slideUntil: 0, obstacles: [], hitObstacleIds: new Set(), lastFrame: 0, lastCollision: null, completionReason: null, assisted: false, raf: 0, pressTimer: 0, longPress: false, activePointer: null };

function runnerUsesCompactLandscapeGeometry() {
  return isShortTouchLandscapeViewport();
}

function insetRunnerBox(box, insetX, insetY) {
  return { x: box.x + insetX, y: box.y + insetY, width: Math.max(0, box.width - insetX * 2), height: Math.max(0, box.height - insetY * 2) };
}
function runnerBoxesOverlap(a, b) {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}
function runnerPlayerVisualBox(worldX = runnerGame.worldX, y = runnerGame.y, sliding = runnerGame.sliding) {
  const height = sliding ? RUNNER_GEOMETRY.player.slidingHeight : RUNNER_GEOMETRY.player.standingHeight;
  return { x: worldX, y: y + RUNNER_GEOMETRY.player.standingHeight - height, width: RUNNER_GEOMETRY.player.width, height };
}
function runnerPlayerDrawVisualBox(screenX = runnerGame.worldX - runnerGame.cameraX, y = runnerGame.y, sliding = runnerGame.sliding) {
  const base = runnerPlayerVisualBox(screenX, y, sliding);
  if (!isCompactTouchViewport()) return base;
  const cssScale = Math.max(.05, (runnerCanvas.clientWidth || RUNNER_VIEW_WIDTH) / RUNNER_VIEW_WIDTH);
  const targetCssHeight = sliding ? 36 : 40;
  const visualScale = Math.max(1, Math.min(sliding ? 3 : 2.4, targetCssHeight / Math.max(1, base.height * cssScale)));
  const width = base.width * visualScale, height = base.height * visualScale;
  return { x: base.x + (base.width - width) / 2, y: base.y + base.height - height, width, height, visualScale };
}
function runnerObstacleKind(obstacle) { return obstacle.kind || (obstacle.low ? 'overhead' : 'ground'); }
function runnerObstacleVisualBox(obstacle, worldX = obstacle.worldX) {
  const kind = runnerObstacleKind(obstacle), geometry = RUNNER_GEOMETRY[kind];
  const base = { x: worldX, y: obstacle.topY ?? geometry.y, width: obstacle.width ?? geometry.width, height: obstacle.height ?? geometry.height };
  if (!runnerUsesCompactLandscapeGeometry() || kind === 'gap' || kind === 'platform') return base;
  // 手机横屏的有效画布更小：危险障碍视觉与碰撞框同步缩至 82%，竖屏和桌面保持原合同。
  const scale = .82, width = base.width * scale, height = base.height * scale;
  const y = kind === 'ground' || kind === 'spike' ? base.y + base.height - height : base.y;
  return { x: worldX + (base.width - width) / 2, y, width, height };
}
function runnerCollisionSample(playerWorldX, playerY, sliding, obstacle, obstacleWorldX = obstacle.worldX) {
  const kind = runnerObstacleKind(obstacle);
  const playerVisual = runnerPlayerVisualBox(playerWorldX, playerY, sliding);
  const obstacleVisual = runnerObstacleVisualBox(obstacle, obstacleWorldX);
  const obstacleGeometry = RUNNER_GEOMETRY[kind];
  const playerHitbox = insetRunnerBox(playerVisual, RUNNER_GEOMETRY.player.insetX, RUNNER_GEOMETRY.player.insetY);
  const mobileInset = runnerUsesCompactLandscapeGeometry() && !['gap','platform','clear'].includes(kind) ? 7 : null;
  const obstacleHitbox = insetRunnerBox(obstacleVisual, mobileInset ?? obstacleGeometry.insetX, mobileInset ?? obstacleGeometry.insetY);
  return { collides: !['gap','platform','clear'].includes(kind) && runnerBoxesOverlap(playerHitbox, obstacleHitbox), playerVisual, playerHitbox, obstacleVisual, obstacleHitbox };
}
function runnerSweptCollision(previousWorldX, nextWorldX, previousY, nextY, sliding, obstacle) {
  // 角色沿世界坐标扫掠；固定障碍不挪动。约每 3 个世界像素采样一次，避免高速掉帧穿透。
  const distance = Math.max(Math.abs(nextWorldX - previousWorldX), Math.abs(nextY - previousY));
  const steps = Math.max(1, Math.min(256, Math.ceil(distance / 3)));
  for (let step = 0; step <= steps; step += 1) {
    const ratio = step / steps;
    const y = previousY + (nextY - previousY) * ratio;
    const worldX = previousWorldX + (nextWorldX - previousWorldX) * ratio;
    const sample = runnerCollisionSample(worldX, y, sliding, obstacle);
    if (sample.collides) return { ...sample, playerWorldX: worldX, playerY: y, obstacleWorldX: obstacle.worldX, ratio };
  }
  return null;
}

function buildRunnerTrack(config) {
  return Array.from({ length: config.obstacleCount }, (_, index) => {
    const kind = config.pattern[index % config.pattern.length];
    const feature = { id: `runner-${runnerGame.stage}-${index + 1}`, worldX: RUNNER_START_X + config.safeStart + index * config.obstacleSpacing, kind };
    if (kind === 'gap') feature.width = 64 + runnerGame.stage * 4;
    if (kind === 'platform') { feature.rise = 40 + runnerGame.stage * 4; feature.width = 184; feature.topY = 493 - feature.rise; feature.height = feature.rise; }
    if (kind === 'clear') { feature.width = 0; feature.height = 0; }
    return Object.freeze(feature);
  });
}

function runnerFeatureOverlapsPlayer(feature, playerWorldX = runnerGame.worldX) {
  const width = feature.width ?? RUNNER_GEOMETRY[runnerObstacleKind(feature)].width;
  const left = playerWorldX + RUNNER_GEOMETRY.player.insetX, right = playerWorldX + RUNNER_GEOMETRY.player.width - RUNNER_GEOMETRY.player.insetX;
  return right > feature.worldX + 6 && left < feature.worldX + width - 6;
}
function runnerGapAt(playerWorldX = runnerGame.worldX) {
  return runnerGame.obstacles.find(feature => runnerObstacleKind(feature) === 'gap' && !runnerGame.hitObstacleIds.has(feature.id) && runnerFeatureOverlapsPlayer(feature, playerWorldX));
}
function runnerPlatformAt(playerWorldX = runnerGame.worldX) {
  return runnerGame.obstacles.find(feature => runnerObstacleKind(feature) === 'platform' && runnerFeatureOverlapsPlayer(feature, playerWorldX));
}

function showRunnerIntro() {
  scene = 'runner-intro'; appShell.dataset.backdrop = 'runner';
  showGuardianDialogue('runner', '第五世界｜初次相遇', '一位陌生人站在孤零零的路灯下，替你照亮脚边。', '它没有催你奔跑，只是扶正快被风吹倒的路牌，等你先开口。', '你是谁？', showRunnerIdentity);
}
function showRunnerIdentity() {
  showGuardianDialogue('runner', '守护者｜身份确认', '「我是路灯守望者。」', '「大家叫我路灯守望者。我负责替每个奔跑的人留下回家的方向；哪怕长街没有脚步，我也会守着最后一盏灯。」', '这里发生了什么？', showRunnerSituation);
}
function showRunnerSituation() {
  showGuardianDialogue('runner', '守护者｜停下的长街', '「长街只有在有人向前奔跑时才会延伸。」', '很久没有新的脚步后，屋檐、天桥和归家灯火都停在了暮色里，尽头正在一点点消失。', '我能做什么？', showRunnerRules);
}
function showRunnerRules() {
  showGuardianDialogue('runner', '守护者｜逐光约定', '「越过障碍，把五段长街重新跑亮。」', '短按空格或画布跳跃，长按下滑；前方会逐步出现地刺、短断崖与可登上的高台。跑到每段尽头的归家光门，最后一扇门会交出回归碎片。', '踏上逐光长街', () => startRunnerWorld(true));
}
function startRunnerWorld(resetWorld = true) {
  ensureWorldRuntimeAssets('runner', 'high');
  if (resetWorld) runnerGame.stage = 1; scene = 'runner'; appShell.dataset.backdrop = 'runner'; setMusicTheme('runner'); resultCard.classList.add('hidden'); storyStage.classList.add('hidden'); $('worldHub').classList.add('hidden'); showPlayPanel('runnerPanel'); resetRunnerStage();
}
function resetRunnerStage() {
  const config = runnerStages[runnerGame.stage - 1];
  runnerGame.elapsed = 0; runnerGame.worldX = RUNNER_START_X; runnerGame.cameraX = 0; runnerGame.finishX = RUNNER_START_X + config.distance; runnerGame.lives = 3; runnerGame.y = 410; runnerGame.vy = 0; runnerGame.grounded = true; runnerGame.supportId = ''; runnerGame.fallingGapId = ''; runnerGame.lastGroundedAt = performance.now(); runnerGame.sliding = false; runnerGame.obstacles = buildRunnerTrack(config); runnerGame.hitObstacleIds = new Set(); runnerGame.lastFrame = performance.now(); runnerGame.lastCollision = null; runnerGame.completionReason = null; runnerGame.assisted = false; clearTimeout(runnerGame.pressTimer); runnerGame.pressTimer = 0; runnerGame.longPress = false; runnerGame.activePointer = null; updateRunnerHud(); cancelAnimationFrame(runnerGame.raf); drawRunner(runnerGame.lastFrame); runnerGame.raf = requestAnimationFrame(runnerLoop);
}
function updateRunnerHud() { const c = runnerStages[runnerGame.stage - 1], travelled = Math.max(0, runnerGame.worldX - RUNNER_START_X), remaining = Math.max(0, runnerGame.finishX - runnerGame.worldX), progress = Math.min(100, Math.floor(travelled / c.distance * 100)); $('runnerStageLabel').textContent = `逐光长街 · ${runnerGame.stage} / 5`; $('runnerStageTitle').textContent = c.title; $('runnerGoalText').textContent = `距终点 ${Math.ceil(remaining / 10)}m · 路程 ${progress}%`; $('runnerLifeText').textContent = `护光 × ${runnerGame.lives}`; }
function runnerJump() { const now = performance.now(); if (scene === 'runner' && (runnerGame.grounded || now - runnerGame.lastGroundedAt <= 100)) { runnerGame.vy = -860; runnerGame.grounded = false; runnerGame.supportId = ''; runnerGame.fallingGapId = ''; runnerGame.lastGroundedAt = 0; runnerGame.sliding = false; playSfx('launch'); } }
function runnerSlide() { if (scene === 'runner' && runnerGame.grounded) { runnerGame.sliding = true; runnerGame.slideUntil = performance.now() + 900; playSfx('pull'); } }
function runnerLoop(now) {
  if (scene !== 'runner') return;
  const c = runnerStages[runnerGame.stage - 1], dt = Math.min(.034, Math.max(0, (now - runnerGame.lastFrame) / 1000));
  runnerGame.lastFrame = now; runnerGame.elapsed += dt;
  const previousWorldX = runnerGame.worldX, previousY = runnerGame.y, previousBottom = previousY + RUNNER_GEOMETRY.player.standingHeight;
  runnerGame.worldX = Math.min(runnerGame.finishX, runnerGame.worldX + c.speed * dt);
  const cameraTargetX = Math.max(0, runnerGame.worldX - RUNNER_GEOMETRY.player.screenAnchorX);
  runnerGame.cameraX += (cameraTargetX - runnerGame.cameraX) * Math.min(1, dt * 5.5);
  const support = runnerGame.supportId ? runnerGame.obstacles.find(feature => feature.id === runnerGame.supportId && runnerFeatureOverlapsPlayer(feature)) : null;
  if (support && runnerGame.grounded && runnerGame.vy === 0) {
    runnerGame.y = support.topY - RUNNER_GEOMETRY.player.standingHeight; runnerGame.lastGroundedAt = now;
  } else {
    if (runnerGame.supportId && !support) { runnerGame.supportId = ''; runnerGame.grounded = false; runnerGame.vy = Math.max(70, runnerGame.vy); }
    if (!runnerGame.grounded || runnerGame.vy !== 0) { runnerGame.vy += 2600 * dt; runnerGame.y += runnerGame.vy * dt; }
    let landed = null;
    if (runnerGame.vy >= 0) {
      landed = runnerGame.obstacles.find(feature => runnerObstacleKind(feature) === 'platform' && runnerFeatureOverlapsPlayer(feature)
        && previousBottom <= feature.topY + 7 && runnerGame.y + RUNNER_GEOMETRY.player.standingHeight >= feature.topY);
    }
    if (landed) {
      runnerGame.y = landed.topY - RUNNER_GEOMETRY.player.standingHeight; runnerGame.vy = 0; runnerGame.grounded = true; runnerGame.supportId = landed.id; runnerGame.fallingGapId = ''; runnerGame.lastGroundedAt = now;
    } else {
      const gap = runnerGapAt();
      if (runnerGame.y >= 410 && !gap) { runnerGame.y = 410; runnerGame.vy = 0; runnerGame.grounded = true; runnerGame.supportId = ''; runnerGame.fallingGapId = ''; runnerGame.lastGroundedAt = now; }
      else if (gap && runnerGame.y >= 409) { runnerGame.grounded = false; runnerGame.fallingGapId = gap.id; }
    }
  }
  if (now > runnerGame.slideUntil) runnerGame.sliding = false;

  // 高台是可跃上的实体地形。若角色撞到侧面，只扣一次护光并温和扶上台面，避免手机端连续卡死。
  const previousPlayerRight = previousWorldX + RUNNER_GEOMETRY.player.width - RUNNER_GEOMETRY.player.insetX;
  const playerRight = runnerGame.worldX + RUNNER_GEOMETRY.player.width - RUNNER_GEOMETRY.player.insetX;
  for (const platform of runnerGame.obstacles) {
    if (runnerObstacleKind(platform) !== 'platform' || runnerGame.supportId === platform.id || runnerGame.hitObstacleIds.has(platform.id)) continue;
    const crossedFront = previousPlayerRight <= platform.worldX + 8 && playerRight >= platform.worldX + 8;
    const feet = runnerGame.y + RUNNER_GEOMETRY.player.standingHeight;
    if (!crossedFront || feet <= platform.topY + 10) continue;
    runnerGame.hitObstacleIds.add(platform.id); runnerGame.lives -= 1; runnerGame.lastCollision = { kind: 'platform-side', obstacleWorldX: platform.worldX, playerWorldX: runnerGame.worldX };
    playSfx('fail'); updateRunnerHud();
    if (runnerGame.lives <= 0) { finishRunnerStage(false, 'platform-side'); break; }
    runnerGame.y = platform.topY - RUNNER_GEOMETRY.player.standingHeight; runnerGame.vy = 0; runnerGame.grounded = true; runnerGame.supportId = platform.id; runnerGame.fallingGapId = ''; runnerGame.lastGroundedAt = now;
  }
  if (scene !== 'runner') return;
  for (const obstacle of runnerGame.obstacles) {
    if (['gap','platform','clear'].includes(runnerObstacleKind(obstacle))) continue;
    const collision = !runnerGame.hitObstacleIds.has(obstacle.id) && runnerSweptCollision(previousWorldX, runnerGame.worldX, previousY, runnerGame.y, runnerGame.sliding, obstacle);
    if (collision) {
      runnerGame.lastCollision = { kind: runnerObstacleKind(obstacle), previousPlayerWorldX: previousWorldX, nextPlayerWorldX: runnerGame.worldX, ...collision };
      runnerGame.hitObstacleIds.add(obstacle.id); runnerGame.lives -= 1; playSfx('fail'); updateRunnerHud();
      if (runnerGame.lives <= 0) { finishRunnerStage(false); break; }
    }
  }
  if (scene === 'runner' && runnerGame.y > 535 && runnerGame.fallingGapId) {
    const gap = runnerGame.obstacles.find(feature => feature.id === runnerGame.fallingGapId);
    if (gap) {
      runnerGame.hitObstacleIds.add(gap.id); runnerGame.lives -= 1; runnerGame.lastCollision = { kind: 'gap', obstacleWorldX: gap.worldX, playerWorldX: runnerGame.worldX };
      runnerGame.worldX = Math.max(RUNNER_START_X, gap.worldX - 126); runnerGame.cameraX = Math.max(0, runnerGame.worldX - RUNNER_GEOMETRY.player.screenAnchorX); runnerGame.y = 410; runnerGame.vy = 0; runnerGame.grounded = true; runnerGame.supportId = ''; runnerGame.fallingGapId = ''; runnerGame.lastGroundedAt = now; playSfx('fail'); updateRunnerHud();
      if (runnerGame.lives <= 0) finishRunnerStage(false);
    }
  }
  if (scene !== 'runner') return;
  drawRunner(now); updateRunnerHud(); if (runnerGame.worldX >= runnerGame.finishX) finishRunnerStage(true, 'finish-gate'); else if (scene === 'runner') runnerGame.raf = requestAnimationFrame(runnerLoop);
}
function drawRunnerFinishGate(now) {
  const x = runnerGame.finishX - runnerGame.cameraX;
  if (x < -150 || x > RUNNER_VIEW_WIDTH + 170) return;
  const pulse = .72 + Math.sin(now / 240) * .12;
  runnerCtx.save(); runnerCtx.globalAlpha = Math.max(.3, Math.min(1, 1.16 - Math.abs(x - 520) / 1150)); runnerCtx.shadowColor = '#fff3a3'; runnerCtx.shadowBlur = 34;
  const glow = runnerCtx.createLinearGradient(x, 284, x, 493); glow.addColorStop(0, `rgba(255,249,188,${pulse})`); glow.addColorStop(1, 'rgba(126,231,255,.88)');
  runnerCtx.strokeStyle = '#fff1a6'; runnerCtx.lineWidth = 13; runnerCtx.beginPath(); runnerCtx.moveTo(x - 52, 493); runnerCtx.lineTo(x - 52, 344); runnerCtx.arc(x, 344, 52, Math.PI, 0); runnerCtx.lineTo(x + 52, 493); runnerCtx.stroke();
  runnerCtx.shadowBlur = 20; runnerCtx.fillStyle = glow; runnerCtx.beginPath(); runnerCtx.moveTo(x - 40, 493); runnerCtx.lineTo(x - 40, 346); runnerCtx.arc(x, 346, 40, Math.PI, 0); runnerCtx.lineTo(x + 40, 493); runnerCtx.closePath(); runnerCtx.fill();
  runnerCtx.shadowBlur = 0; runnerCtx.fillStyle = '#fff8cf'; runnerCtx.strokeStyle = '#18213f'; runnerCtx.lineWidth = 4; runnerCtx.font = `700 ${isCompactTouchViewport() ? 24 : 17}px "Microsoft YaHei"`; runnerCtx.textAlign = 'center'; runnerCtx.textBaseline = 'bottom'; runnerCtx.strokeText('归家光门', x, 274); runnerCtx.fillText('归家光门', x, 274); runnerCtx.fillStyle = '#fff7b8'; runnerCtx.beginPath(); runnerCtx.moveTo(x - 16, 458); runnerCtx.lineTo(x + 17, 458); runnerCtx.lineTo(x, 476); runnerCtx.closePath(); runnerCtx.fill(); runnerCtx.restore();
}
function drawRunner(now = performance.now()) {
  const parallax = runnerGame.cameraX * .16;
  runnerCtx.fillStyle = '#111a35'; runnerCtx.fillRect(0, 0, RUNNER_VIEW_WIDTH, 540);
  if (runnerBackground.complete && runnerBackground.naturalWidth) {
    const firstTile = Math.floor(parallax / RUNNER_VIEW_WIDTH) - 1;
    for (let tile = firstTile; tile <= firstTile + 3; tile += 1) {
      const x = tile * RUNNER_VIEW_WIDTH - parallax;
      if (Math.abs(tile) % 2) { runnerCtx.save(); runnerCtx.translate(x + RUNNER_VIEW_WIDTH, 0); runnerCtx.scale(-1, 1); runnerCtx.drawImage(runnerBackground, 0, 0, RUNNER_VIEW_WIDTH, 540); runnerCtx.restore(); }
      else runnerCtx.drawImage(runnerBackground, x, 0, RUNNER_VIEW_WIDTH, 540);
    }
  }
  runnerCtx.fillStyle = '#10162b55'; runnerCtx.fillRect(0, 0, RUNNER_VIEW_WIDTH, 540); runnerCtx.fillStyle = '#1b2340aa'; runnerCtx.fillRect(0, 493, RUNNER_VIEW_WIDTH, 47);
  const stripeStart = Math.floor(runnerGame.cameraX / 180) * 180;
  for (let worldX = stripeStart; worldX < runnerGame.cameraX + RUNNER_VIEW_WIDTH + 180; worldX += 180) { const screenX = worldX - runnerGame.cameraX; runnerCtx.fillStyle = '#f9d98366'; runnerCtx.fillRect(screenX, 504, 92, 5); }
  runnerGame.obstacles.filter(feature => runnerObstacleKind(feature) === 'gap').forEach(gap => {
    const x = gap.worldX - runnerGame.cameraX, box = runnerObstacleVisualBox(gap, x), repaired = runnerGame.hitObstacleIds.has(gap.id);
    if (box.x + box.width < -20 || box.x > RUNNER_VIEW_WIDTH + 20) return;
    if (repaired) {
      const bridge = runnerCtx.createLinearGradient(box.x, 493, box.x + box.width, 493); bridge.addColorStop(0, '#6fdcf0'); bridge.addColorStop(.5, '#ffe39a'); bridge.addColorStop(1, '#6fdcf0');
      runnerCtx.fillStyle = bridge; runnerCtx.fillRect(box.x, 491, box.width, 12); runnerCtx.fillStyle = '#fff7c8'; runnerCtx.fillRect(box.x + 8, 495, Math.max(4, box.width - 16), 3);
    } else {
      runnerCtx.fillStyle = '#050a18'; runnerCtx.fillRect(box.x, 490, box.width, 50); runnerCtx.fillStyle = '#8ee9ff'; runnerCtx.fillRect(box.x - 3, 489, 5, 14); runnerCtx.fillRect(box.x + box.width - 2, 489, 5, 14);
      runnerCtx.fillStyle = '#233156'; runnerCtx.beginPath(); runnerCtx.moveTo(box.x, 503); runnerCtx.lineTo(box.x + box.width / 2, 540); runnerCtx.lineTo(box.x + box.width, 503); runnerCtx.closePath(); runnerCtx.fill();
    }
  });
  runnerGame.obstacles.filter(feature => runnerObstacleKind(feature) === 'platform').forEach(platform => {
    const x = platform.worldX - runnerGame.cameraX, box = runnerObstacleVisualBox(platform, x);
    if (box.x + box.width < -20 || box.x > RUNNER_VIEW_WIDTH + 20) return;
    runnerCtx.save(); runnerCtx.shadowColor = '#8ee9ff'; runnerCtx.shadowBlur = 15; runnerCtx.fillStyle = '#26395f'; runnerCtx.beginPath(); canvasRoundRectPath(runnerCtx, box.x, box.y, box.width, box.height, 8); runnerCtx.fill(); runnerCtx.shadowBlur = 0; runnerCtx.fillStyle = '#ffe49a'; runnerCtx.fillRect(box.x + 9, box.y + 4, Math.max(8, box.width - 18), 4); runnerCtx.restore();
  });
  drawRunnerFinishGate(now);
  runnerGame.obstacles.forEach(obstacle => {
    const kind = runnerObstacleKind(obstacle); if (kind === 'gap' || kind === 'platform' || kind === 'clear') return;
    const screenX = obstacle.worldX - runnerGame.cameraX, box = runnerObstacleVisualBox(obstacle, screenX); if (box.x + box.width < -20 || box.x > RUNNER_VIEW_WIDTH + 20) return; const hit = runnerGame.hitObstacleIds.has(obstacle.id);
    if (kind === 'spike') {
      runnerCtx.fillStyle = hit ? '#756876' : '#ff8aa1'; runnerCtx.strokeStyle = hit ? '#9a8995' : '#ffe4a5'; runnerCtx.lineWidth = 3; const teeth = 3, toothWidth = box.width / teeth;
      for (let tooth = 0; tooth < teeth; tooth += 1) { runnerCtx.beginPath(); runnerCtx.moveTo(box.x + tooth * toothWidth, box.y + box.height); runnerCtx.lineTo(box.x + (tooth + .5) * toothWidth, box.y); runnerCtx.lineTo(box.x + (tooth + 1) * toothWidth, box.y + box.height); runnerCtx.closePath(); runnerCtx.fill(); runnerCtx.stroke(); }
    } else {
      runnerCtx.fillStyle = hit ? '#7d6270' : '#6b3f68'; runnerCtx.beginPath(); canvasRoundRectPath(runnerCtx,box.x,box.y,box.width,box.height,8); runnerCtx.fill(); runnerCtx.fillStyle = hit ? '#a48792' : '#c78dbb'; runnerCtx.fillRect(box.x + 7, box.y + 8, Math.max(4, box.width - 14), 5);
    }
  });
  const activePlatform = runnerGame.supportId ? runnerGame.obstacles.find(feature => feature.id === runnerGame.supportId) : null;
  const playerFloorY = activePlatform?.topY ?? 493, playerScreenX = runnerGame.worldX - runnerGame.cameraX, runningOnGround = runnerGame.grounded && !runnerGame.sliding, bob = runningOnGround ? Math.sin(runnerGame.worldX * .12) * 2 : 0, player = runnerPlayerDrawVisualBox(playerScreenX, runnerGame.y + bob, runnerGame.sliding);
  runnerCtx.save(); for (let i = 0; i < 5; i += 1) { const drift = (runnerGame.worldX * .7 + i * 31) % 115; runnerCtx.globalAlpha = Math.max(0, .42 - drift / 310); runnerCtx.fillStyle = '#ffe7a2'; runnerCtx.beginPath(); runnerCtx.arc(player.x - 4 - drift, playerFloorY - 6 - (i % 3) * 6, 2 + (i % 2), 0, Math.PI * 2); runnerCtx.fill(); }
  runnerCtx.globalAlpha = 1; runnerCtx.shadowColor='#ffd97b'; runnerCtx.shadowBlur=18; runnerCtx.fillStyle='#ffe09a'; runnerCtx.beginPath(); canvasRoundRectPath(runnerCtx,player.x,player.y,player.width,player.height,Math.min(22,player.width*.34)); runnerCtx.fill(); runnerCtx.strokeStyle='#fff3bd'; runnerCtx.lineWidth=Math.max(2,player.width*.035); runnerCtx.stroke(); const runnerEye=Math.max(6,player.width*.12),runnerEyeY=player.y+player.height*.22; runnerCtx.fillStyle='#28345e'; runnerCtx.fillRect(player.x+player.width*.31-runnerEye/2,runnerEyeY,runnerEye,runnerEye); runnerCtx.fillRect(player.x+player.width*.66-runnerEye/2,runnerEyeY,runnerEye,runnerEye); if (runningOnGround) { const stride = Math.sin(runnerGame.worldX * .15) * Math.min(9,player.width*.14); runnerCtx.strokeStyle='#ffe09a'; runnerCtx.lineWidth=Math.max(7,player.width*.11); runnerCtx.lineCap='round'; runnerCtx.beginPath(); runnerCtx.moveTo(player.x+player.width*.34,player.y+player.height-3); runnerCtx.lineTo(player.x+player.width*.29-stride,playerFloorY); runnerCtx.moveTo(player.x+player.width*.67,player.y+player.height-3); runnerCtx.lineTo(player.x+player.width*.72+stride,playerFloorY); runnerCtx.stroke(); } runnerCtx.restore();
}
function finishRunnerStage(success, reason = runnerGame.assisted ? 'system-assist' : 'failure') {
  if (scene !== 'runner' || (success && runnerGame.worldX < runnerGame.finishX)) return; runnerGame.completionReason = reason; scene='runner-result'; cancelAnimationFrame(runnerGame.raf); setMusicTheme('runner'); $('runnerPanel').classList.add('hidden'); resultCard.classList.remove('hidden'); $('resultPortrait').classList.add('hidden'); const final = runnerGame.stage === 5, c = runnerStages[runnerGame.stage-1]; if (success && final) awardFragment('runner');
  $('resultChapter').textContent = success ? (final ? '系统｜逐光长街恢复' : `逐光长街｜路程 ${runnerGame.stage} / 5`) : `逐光长街 ${runnerGame.stage} / 5｜暂未通过`; $('resultTitle').textContent = success ? (final ? '你穿过最后一扇归家光门，远处所有窗灯同时亮了起来。' : '你穿过归家光门，长街向前延伸了一段。') : '护光暂时熄灭了。'; $('resultCopy').textContent = success ? `${runnerGame.assisted ? '系统替你抵达了这一段的归家光门。' : ''}${c.memory}${final ? ` 回归碎片 +1｜当前 ${fragments}。` : ''}` : '路灯守望者留在原地等你。你可以重试、呼叫援助，或先去别的世界。';
  const choices=$('resultChoices'); choices.innerHTML=''; if(success&&final){addChoice(choices,completedWorlds.size>=levelRegistry.length?'看看门后还有什么':'前往潮线航路',completedWorlds.size>=levelRegistry.length?showFinalTeaser:showOceanIntro);addChoice(choices,'自由选择世界',showWorldHub,true);}else{if(success)addChoice(choices,'跑向下一段',()=>{runnerGame.stage+=1;startRunnerWorld(false);});else{addChoice(choices,'重试本小关',()=>startRunnerWorld(false));addChoice(choices,'请求支援',()=>requestAssistFromFailure('runner'));}addChoice(choices,'返回世界选择',showWorldHub,true);}
}
function beginRunnerPress(event) {
  if (scene !== 'runner' || runnerGame.activePointer !== null) return;
  event.preventDefault(); runnerGame.activePointer = event.pointerId; runnerGame.longPress = false;
  event.currentTarget.setPointerCapture?.(event.pointerId);
  const holdDelay = runnerUsesCompactLandscapeGeometry() ? 240 : 320;
  runnerGame.pressTimer = window.setTimeout(() => { runnerGame.pressTimer = 0; runnerGame.longPress = true; runnerSlide(); }, holdDelay);
}
function endRunnerPress(event) {
  if (runnerGame.activePointer !== event.pointerId) return;
  event.preventDefault(); if (runnerGame.pressTimer) { clearTimeout(runnerGame.pressTimer); runnerGame.pressTimer = 0; if (!runnerGame.longPress) runnerJump(); }
  runnerGame.activePointer = null; runnerGame.longPress = false;
}
function cancelRunnerPress(event) { if (runnerGame.activePointer !== event.pointerId) return; clearTimeout(runnerGame.pressTimer); runnerGame.pressTimer = 0; runnerGame.activePointer = null; runnerGame.longPress = false; }
[runnerCanvas, $('runnerJumpButton')].forEach(control => { control.addEventListener('pointerdown', beginRunnerPress); control.addEventListener('pointerup', endRunnerPress); control.addEventListener('pointercancel', cancelRunnerPress); control.addEventListener('contextmenu', event => event.preventDefault()); });
$('runnerSlideButton').addEventListener('click',runnerSlide); $('restartRunnerButton').addEventListener('click',resetRunnerStage); $('skipRunnerWorld').addEventListener('click',()=>confirmSkipWorld('runner')); $('runnerAssistButton').addEventListener('click',()=>openAssist('runner'));
let runnerSpaceTimer = 0, runnerSpaceLongPress = false, oceanSpaceTimer = 0, oceanSpaceLongPress = false;
window.addEventListener('keydown', event => {
  if (scene === 'runner' && event.code === 'Space') {
    event.preventDefault(); if (event.repeat || runnerSpaceTimer) return; runnerSpaceLongPress = false;
    runnerSpaceTimer = window.setTimeout(() => { runnerSpaceLongPress = true; runnerSpaceTimer = 0; runnerSlide(); }, 320);
  }
  if (scene === 'ocean' && event.code === 'Space') {
    event.preventDefault(); if (event.repeat || oceanSpaceTimer) return; oceanSpaceLongPress = false;
    oceanSpaceTimer = window.setTimeout(() => { oceanSpaceLongPress = true; oceanSpaceTimer = 0; oceanSlide(); }, 300);
    return;
  }
  if (scene === 'ocean' && ['ArrowLeft', 'ArrowRight', 'ArrowDown'].includes(event.code)) {
    event.preventDefault(); if (event.repeat) return;
    if (event.code === 'ArrowLeft') oceanMove(-1); else if (event.code === 'ArrowRight') oceanMove(1); else oceanSlide();
  }
});
window.addEventListener('keyup', event => {
  if (event.code !== 'Space') return;
  const releasedInRunner = scene === 'runner', releasedInOcean = scene === 'ocean';
  if (releasedInRunner || releasedInOcean) event.preventDefault();
  if (runnerSpaceTimer) { clearTimeout(runnerSpaceTimer); runnerSpaceTimer = 0; if (releasedInRunner && !runnerSpaceLongPress) runnerJump(); }
  if (oceanSpaceTimer) { clearTimeout(oceanSpaceTimer); oceanSpaceTimer = 0; if (releasedInOcean && !oceanSpaceLongPress) oceanJump(); }
  runnerSpaceLongPress = false;
  oceanSpaceLongPress = false;
});
window.addEventListener('blur', () => { clearTimeout(runnerSpaceTimer); clearTimeout(oceanSpaceTimer); runnerSpaceTimer = 0; oceanSpaceTimer = 0; runnerSpaceLongPress = false; oceanSpaceLongPress = false; });
function runnerTestSnapshot() {
  const config = runnerStages[runnerGame.stage - 1], finishGateScreenX = runnerGame.finishX - runnerGame.cameraX, playerSample = runnerCollisionSample(runnerGame.worldX, runnerGame.y, runnerGame.sliding, { kind: 'ground', worldX: 100000 });
  const playerScreenX = runnerGame.worldX - runnerGame.cameraX;
  return {
    scene, stage: runnerGame.stage, elapsed: runnerGame.elapsed, lives: runnerGame.lives, y: runnerGame.y, vy: runnerGame.vy, sliding: runnerGame.sliding, grounded: runnerGame.grounded, supportId: runnerGame.supportId, fallingGapId: runnerGame.fallingGapId, lastGroundedAt: runnerGame.lastGroundedAt,
    worldX: runnerGame.worldX, cameraX: runnerGame.cameraX, finishX: runnerGame.finishX, distance: config.distance, speed: config.speed, obstacleWorldXs: runnerGame.obstacles.map(obstacle => obstacle.worldX), completionReason: runnerGame.completionReason,
    player: { ...playerSample.playerHitbox, worldX: runnerGame.worldX, screenX: playerScreenX },
    playerVisual: runnerPlayerDrawVisualBox(playerScreenX, runnerGame.y, runnerGame.sliding),
    playerHitbox: { ...playerSample.playerHitbox, x: playerScreenX + RUNNER_GEOMETRY.player.insetX },
    lastCollision: runnerGame.lastCollision,
    finishGate: { worldX: runnerGame.finishX, screenX: finishGateScreenX, visible: finishGateScreenX > -150 && finishGateScreenX < RUNNER_VIEW_WIDTH + 170, archTop: 292, labelBottom: 274, labelGap: 18 },
    obstacles: runnerGame.obstacles.map(obstacle => { const sample = runnerCollisionSample(runnerGame.worldX, runnerGame.y, runnerGame.sliding, obstacle), screenX = obstacle.worldX - runnerGame.cameraX; return { id: obstacle.id, worldX: obstacle.worldX, endX: obstacle.worldX + (obstacle.width ?? RUNNER_GEOMETRY[runnerObstacleKind(obstacle)].width), screenX, kind: runnerObstacleKind(obstacle), width: obstacle.width ?? RUNNER_GEOMETRY[runnerObstacleKind(obstacle)].width, height: obstacle.height ?? RUNNER_GEOMETRY[runnerObstacleKind(obstacle)].height, topY: obstacle.topY ?? RUNNER_GEOMETRY[runnerObstacleKind(obstacle)].y, rise: obstacle.rise ?? 0, hit: runnerGame.hitObstacleIds.has(obstacle.id), ...sample, screenVisual: runnerObstacleVisualBox(obstacle, screenX) }; })
  };
}
const runnerQaLocalHost = ['localhost','127.0.0.1','::1','[::1]'].includes(location.hostname);
if (runnerQaLocalHost) Object.defineProperty(window, '__runnerTest', { value: Object.freeze({
  state: runnerTestSnapshot,
  stages: () => runnerStages.map((config, index) => ({ stage: index + 1, title: config.title, distance: config.distance, finishX: RUNNER_START_X + config.distance, speed: config.speed, obstacleCount: config.obstacleCount, obstacleSpacing: config.obstacleSpacing, safeStart: config.safeStart, safeFinish: config.safeFinish, pattern: [...config.pattern], obstacleWorldXs: Array.from({ length: config.obstacleCount }, (_, obstacleIndex) => RUNNER_START_X + config.safeStart + obstacleIndex * config.obstacleSpacing) })),
  geometry: ({ playerWorldX = RUNNER_GEOMETRY.player.screenAnchorX, playerY = 410, sliding = false, kind = 'ground', obstacleWorldX, obstacleX = 1000 } = {}) => runnerCollisionSample(playerWorldX, playerY, sliding, { kind, worldX: obstacleWorldX ?? obstacleX }),
  swept: ({ previousWorldX = 100, nextWorldX = previousWorldX, previousY = 410, nextY = previousY, sliding = false, kind = 'ground', obstacleWorldX = 198 } = {}) => Boolean(runnerSweptCollision(previousWorldX, nextWorldX, previousY, nextY, sliding, { kind, worldX: obstacleWorldX })),
  setElapsedForTest: value => { runnerGame.elapsed = Math.max(0, Number(value) || 0); return runnerTestSnapshot(); }
}), writable: false, configurable: false });

const oceanCanvas=$('oceanCanvas'),oceanCtx=oceanCanvas.getContext('2d'),oceanBackground=deferRuntimeImage(new Image(),'./assets/ocean-runner-background-runtime.webp');
const oceanStages=[
  {title:'离港',duration:14,interval:1900,speed:.007,memory:'你想起小时候总把三条道路看成三种可能。'},
  {title:'穿过白浪',duration:16,interval:1650,speed:.008,memory:'左右躲闪时，你的手总比思考先找到方向。'},
  {title:'低帆与礁石',duration:18,interval:1550,speed:.0088,memory:'跳起和俯身的节奏，曾被你练成一种直觉。'},
  {title:'风暴航段',duration:20,interval:1500,speed:.0098,memory:'海浪越急，你越能听见自己不肯放弃的心跳。'},
  {title:'灯塔归航',duration:22,interval:1500,speed:.0105,memory:'灯塔照亮终点，也照亮那段一直陪你向前的童年。'}
];
const oceanFormationPlans = Object.freeze([
  Object.freeze(['lane','jump','slide']),
  Object.freeze(['jump','lane','slide']),
  Object.freeze(['slide','lane','jump']),
  Object.freeze(['lane','slide','jump']),
  Object.freeze(['jump','slide','lane'])
]);
const oceanGame={stage:1,lane:1,elapsed:0,lives:3,jumpY:0,jumpV:0,sliding:false,slideUntil:0,obstacles:[],hitGroupIds:new Set(),spawnIndex:0,cue:'',cueAction:'',cueGroupId:'',lastSpawn:0,lastFrame:0,assisted:false,raf:0,startX:0,startY:0};
function showOceanIntro(){scene='ocean-intro';appShell.dataset.backdrop='ocean';showGuardianDialogue('ocean','第六世界｜初次相遇','一位陌生领航员站在三条明灭的航道之间。','它替你系住险些被浪卷走的小船，只留下远方最后一束灯塔光，等你先开口。','你是谁？',showOceanIdentity);}
function showOceanIdentity(){showGuardianDialogue('ocean','守护者｜身份确认','「我是潮汐领航员。」','「大家叫我潮汐领航员。我负责让迷路的航线重新看见灯塔，也替每一艘愿意再次启程的小船保存航标。」','这里发生了什么？',showOceanSituation);}
function showOceanSituation(){showGuardianDialogue('ocean','守护者｜失向的潮线','三条航道在浪里明灭，远方灯塔只剩最后一束光。','没有新的航行回应后，浪障和低帆占据了航路；再继续沉寂，三条潮线都会忘记灯塔的方向。','我能做什么？',showOceanRules);}
function showOceanRules(){showGuardianDialogue('ocean','守护者｜归航约定','「完成五段航程，让潮线重新指向灯塔。」','两道暗流封路时左右换道；整排浪障要跳跃，整排低帆要下滑。完成五段逐渐加速但动作分明的航程，就能得到这一世界的回归碎片。','启航',()=>startOceanWorld(true));}
function startOceanWorld(reset=true){ensureWorldRuntimeAssets('ocean','high');if(reset)oceanGame.stage=1;scene='ocean';appShell.dataset.backdrop='ocean';setMusicTheme('ocean');resultCard.classList.add('hidden');storyStage.classList.add('hidden');$('worldHub').classList.add('hidden');showPlayPanel('oceanPanel');resetOceanStage();}
function resetOceanStage(){clearTimeout(oceanSpaceTimer);oceanSpaceTimer=0;oceanSpaceLongPress=false;oceanGame.lane=1;oceanGame.elapsed=0;oceanGame.lives=3;oceanGame.jumpY=0;oceanGame.jumpV=0;oceanGame.sliding=false;oceanGame.obstacles=[];oceanGame.hitGroupIds=new Set();oceanGame.spawnIndex=0;oceanGame.cue='';oceanGame.cueAction='';oceanGame.cueGroupId='';oceanGame.assisted=false;oceanGame.lastFrame=performance.now();oceanGame.lastSpawn=oceanGame.lastFrame;updateOceanHud();cancelAnimationFrame(oceanGame.raf);oceanGame.raf=requestAnimationFrame(oceanLoop);}
function updateOceanHud(){const c=oceanStages[oceanGame.stage-1];$('oceanStageLabel').textContent=`潮线航路 · ${oceanGame.stage} / 5`;$('oceanStageTitle').textContent=c.title;$('oceanGoalText').textContent=`航程 ${Math.min(100,Math.floor(oceanGame.elapsed/c.duration*100))}%`;$('oceanLifeText').textContent=`船灯 × ${oceanGame.lives}`;}
function oceanMove(d){if(scene==='ocean'){oceanGame.lane=Math.max(0,Math.min(2,oceanGame.lane+d));playSfx('dialogue');}}
function oceanJump(){if(scene==='ocean'&&oceanGame.jumpY===0){oceanGame.jumpV=15;playSfx('launch');}}
function oceanSlide(){if(scene==='ocean'){oceanGame.sliding=true;oceanGame.slideUntil=performance.now()+750;playSfx('pull');}}
function spawnOceanFormation(now) {
  const plan = oceanFormationPlans[oceanGame.stage - 1], action = plan[oceanGame.spawnIndex % plan.length], groupId = `ocean-${oceanGame.stage}-${oceanGame.spawnIndex + 1}`;
  let cue = '';
  if (action === 'lane') {
    const safeLane = (oceanGame.spawnIndex + oceanGame.stage + 1) % 3;
    cue = `暗流封路 · 换到${['左','中','右'][safeLane]}航道`;
    [0,1,2].filter(lane => lane !== safeLane).forEach(lane => oceanGame.obstacles.push({ lane, p: 0, type: 'current', action, safeLane, cue, groupId, hit: false }));
  } else {
    const type = action === 'jump' ? 'wave' : 'sail';
    cue = action === 'jump' ? '整排浪障 · 跳跃' : '整排低帆 · 下滑';
    [0,1,2].forEach(lane => oceanGame.obstacles.push({ lane, p: 0, type, action, cue, groupId, hit: false }));
  }
  oceanGame.spawnIndex += 1; oceanGame.lastSpawn = now;
}
function updateOceanCue() {
  const nearest = oceanGame.obstacles
    .filter(obstacle => !obstacle.hit && obstacle.p >= .28 && obstacle.p <= 1.06)
    .sort((a,b) => b.p - a.p)[0];
  oceanGame.cue = nearest?.cue || '';
  oceanGame.cueAction = nearest?.action || '';
  oceanGame.cueGroupId = nearest?.groupId || '';
}
function oceanLaneAnchors() { return oceanUsesCompactLandscapeGeometry() ? [220, 360, 500] : [250, 360, 470]; }
function oceanBasePlayerVisualBox(sliding = false) {
  const px = oceanLaneAnchors()[oceanGame.lane], py = 820 - oceanGame.jumpY, height = sliding ? 52 : 92;
  return { x: px - 30, y: py + 92 - height, width: 60, height };
}
function oceanBoxesOverlap(a,b,tolerance=0){return a.x+tolerance<b.x+b.width-tolerance&&a.x+a.width-tolerance>b.x+tolerance&&a.y+tolerance<b.y+b.height-tolerance&&a.y+a.height-tolerance>b.y+tolerance;}
function oceanObstacleReachesPlayer(obstacle) {
  // 只用未缩放的逻辑视觉框决定“到达角色”的时刻；这样浪墙约在 p=.92、低帆约在 p=1.0 才判定，所见即所得。
  return oceanBoxesOverlap(oceanBasePlayerVisualBox(false), oceanObstacleVisualBox(obstacle), 4);
}
function oceanActionIsSafe(obstacle) {
  if (obstacle.type === 'wave') return oceanGame.jumpY >= 38 || (oceanGame.jumpV > 3 && oceanGame.jumpY >= 22);
  if (obstacle.type === 'sail') return oceanGame.sliding;
  return false;
}
function oceanLoop(now){
  if(scene!=='ocean')return;
  const c=oceanStages[oceanGame.stage-1],dt=Math.min(2,(now-oceanGame.lastFrame)/16.67);oceanGame.lastFrame=now;oceanGame.elapsed+=dt/60;oceanGame.jumpY+=oceanGame.jumpV*dt;oceanGame.jumpV-=.8*dt;
  if(oceanGame.jumpY<0){oceanGame.jumpY=0;oceanGame.jumpV=0;}if(now>oceanGame.slideUntil)oceanGame.sliding=false;if(now-oceanGame.lastSpawn>c.interval)spawnOceanFormation(now);
  oceanGame.obstacles.forEach(o=>{
    o.p+=c.speed*dt;
    if(!o.hit&&!oceanGame.hitGroupIds.has(o.groupId)&&o.lane===oceanGame.lane&&oceanObstacleReachesPlayer(o)){
      const safe=oceanActionIsSafe(o);
      if(!safe){oceanGame.hitGroupIds.add(o.groupId);oceanGame.obstacles.filter(item=>item.groupId===o.groupId).forEach(item=>{item.hit=true;});oceanGame.lives-=1;playSfx('fail');if(oceanGame.lives<=0)finishOceanStage(false);}
    }
  });
  oceanGame.obstacles=oceanGame.obstacles.filter(o=>o.p<1.15);updateOceanCue();drawOcean(now);updateOceanHud();if(oceanGame.elapsed>=c.duration)finishOceanStage(true);else if(scene==='ocean')oceanGame.raf=requestAnimationFrame(oceanLoop);
}
function oceanUsesCompactLandscapeGeometry(){return isShortTouchLandscapeViewport();}
function oceanPlayerDrawVisualBox() {
  const base = oceanBasePlayerVisualBox(oceanGame.sliding);
  if (!isCompactTouchViewport()) return base;
  const cssScale = Math.max(.04, (oceanCanvas.clientHeight || 960) / 960);
  const landscape = oceanUsesCompactLandscapeGeometry(), targetCssHeight = landscape ? (oceanGame.sliding ? 18 : 28) : (oceanGame.sliding ? 36 : 42);
  let height = base.height * Math.max(1, Math.min(oceanGame.sliding ? 3.2 : 3.5, targetCssHeight / Math.max(1, base.height * cssScale)));
  let width = base.width * (height / base.height);
  if (landscape) {
    const laneAnchors = oceanLaneAnchors(), laneSpacing = laneAnchors[1] - laneAnchors[0];
    width = Math.min(width, laneSpacing * .73);
  }
  const visualScale = height / base.height;
  return { x: base.x + (base.width - width) / 2, y: base.y + base.height - height, width, height, visualScale };
}
function oceanLaneXsAt(progress){return oceanLaneAnchors().map(x=>360+(x-360)*(0.28+.72*progress));}
function oceanObstacleVisualBox(obstacle){
  const x=oceanLaneXsAt(obstacle.p)[obstacle.lane],y=260+610*obstacle.p,size=20+72*obstacle.p;
  if(obstacle.type==='wave')return{x:x-size*.45,y:y-size*.42,width:size*.9,height:size*.42};
  if(obstacle.type==='sail')return{x:x-size*.53,y:y-size*.85,width:size*1.06,height:size*.44};
  return{x:x-size*.42,y:y-size*.32,width:size*.84,height:size*.42};
}
function drawOcean(now=performance.now()){
  if(oceanBackground.complete&&oceanBackground.naturalWidth){
    const iw=oceanBackground.naturalWidth,ih=oceanBackground.naturalHeight,scale=Math.max(720/iw,960/ih),sw=720/scale,sh=960/scale;
    oceanCtx.drawImage(oceanBackground,(iw-sw)/2,(ih-sh)/2,sw,sh,0,0,720,960);
  }else{
    const gradient=oceanCtx.createLinearGradient(0,0,0,960);
    gradient.addColorStop(0,'#173c65');gradient.addColorStop(.55,'#176f88');gradient.addColorStop(1,'#082f52');
    oceanCtx.fillStyle=gradient;oceanCtx.fillRect(0,0,720,960);
  }
  oceanCtx.fillStyle='#082f5230';oceanCtx.fillRect(0,0,720,960);
  oceanGame.obstacles.forEach(o=>{
    const box=oceanObstacleVisualBox(o),hit=o.hit;
    if(o.type==='wave'){
      oceanCtx.fillStyle=hit?'#7b8294':'#e9f8ff';oceanCtx.beginPath();oceanCtx.moveTo(box.x,box.y+box.height);oceanCtx.quadraticCurveTo(box.x+box.width*.23,box.y-box.height*.35,box.x+box.width*.5,box.y+box.height*.42);oceanCtx.quadraticCurveTo(box.x+box.width*.76,box.y-box.height*.22,box.x+box.width,box.y+box.height);oceanCtx.closePath();oceanCtx.fill();
    }else if(o.type==='sail'){
      oceanCtx.fillStyle=hit?'#716b79':'#5b4568';oceanCtx.beginPath();canvasRoundRectPath(oceanCtx,box.x,box.y,box.width,box.height,Math.max(5,box.height*.25));oceanCtx.fill();oceanCtx.fillStyle='#f5d48a';oceanCtx.fillRect(box.x+box.width*.12,box.y+box.height*.72,box.width*.76,Math.max(3,box.height*.1));
    }else{
      oceanCtx.strokeStyle=hit?'#756f7f':'#84e4ee';oceanCtx.lineWidth=Math.max(4,box.height*.12);oceanCtx.beginPath();oceanCtx.ellipse(box.x+box.width/2,box.y+box.height/2,box.width*.45,box.height*.34,0,0,Math.PI*2);oceanCtx.stroke();oceanCtx.beginPath();oceanCtx.ellipse(box.x+box.width/2,box.y+box.height/2,box.width*.23,box.height*.17,0,0,Math.PI*2);oceanCtx.stroke();
    }
  });
  if(oceanGame.cue){const compact=oceanUsesCompactLandscapeGeometry(),w=compact?510:360,h=compact?78:54,x=(720-w)/2,y=compact?96:120;oceanCtx.save();oceanCtx.fillStyle='#07172fd8';oceanCtx.strokeStyle=oceanGame.cueAction==='slide'?'#7ee9ff':'#ffe29a';oceanCtx.lineWidth=3;oceanCtx.beginPath();canvasRoundRectPath(oceanCtx,x,y,w,h,18);oceanCtx.fill();oceanCtx.stroke();oceanCtx.fillStyle='#fff3c5';oceanCtx.font=`700 ${compact?48:28}px "Microsoft YaHei"`;oceanCtx.textAlign='center';oceanCtx.textBaseline='middle';oceanCtx.fillText(oceanGame.cue,360,y+h/2);oceanCtx.restore();}
  const player=oceanPlayerDrawVisualBox();
  oceanCtx.save();oceanCtx.shadowColor='#ffe08a';oceanCtx.shadowBlur=22;oceanCtx.fillStyle='#ffe2a0';oceanCtx.beginPath();canvasRoundRectPath(oceanCtx,player.x,player.y,player.width,player.height,Math.min(22,player.width*.36));oceanCtx.fill();oceanCtx.fillStyle='#21567c';const eyeSize=Math.max(9,player.width*.15),eyeY=player.y+player.height*.26;oceanCtx.fillRect(player.x+player.width*.25-eyeSize/2,eyeY,eyeSize,eyeSize);oceanCtx.fillRect(player.x+player.width*.63-eyeSize/2,eyeY,eyeSize,eyeSize);oceanCtx.restore();
}
function finishOceanStage(success){if(scene!=='ocean')return;scene='ocean-result';cancelAnimationFrame(oceanGame.raf);setMusicTheme('ocean');$('oceanPanel').classList.add('hidden');resultCard.classList.remove('hidden');$('resultPortrait').src='./assets/ocean-guardian-runtime.webp';$('resultPortrait').classList.toggle('hidden',!success);const final=oceanGame.stage===5,c=oceanStages[oceanGame.stage-1];if(success&&final)awardFragment('ocean');$('resultChapter').textContent=success?(final?'系统｜潮线航路恢复':`潮线航路｜航程 ${oceanGame.stage} / 5`):`潮线航路 ${oceanGame.stage} / 5｜暂未通过`;$('resultTitle').textContent=success?(final?'灯塔重新照亮了全部航线。':'前方浮起了下一段航标。'):'船灯被浪打暗了。';$('resultCopy').textContent=success?`${oceanGame.assisted?'系统替你护住了这一段航程。':''}${c.memory}${final?` 回归碎片 +1｜当前 ${fragments}。`:''}`:'潮汐领航员会把船留在这里。你可以重试、呼叫援助，或先回世界选择。';const ch=$('resultChoices');ch.innerHTML='';if(success&&final){addChoice(ch,completedWorlds.size>=6?'看看门后还有什么':'查看归途进度',showJourneyStatus);addChoice(ch,'返回世界选择',showWorldHub,true);addChoice(ch,'重走潮线航路',()=>startOceanWorld(true),true);}else{if(success)addChoice(ch,'驶入下一航段',()=>{oceanGame.stage+=1;startOceanWorld(false);});else{addChoice(ch,'重试本小关',()=>startOceanWorld(false));addChoice(ch,'请求支援',()=>requestAssistFromFailure('ocean'));}addChoice(ch,'返回世界选择',showWorldHub,true);}}
const finaleBeats = Object.freeze([
  Object.freeze({ kind: 'narrator', theme: 'fragments', chapter: '终章｜六光归一', title: '六枚碎片相触。', speaker: '旁白', text: '“六枚碎片相触的那一刻，你才明白——它们从来不只是门的钥匙。它们是六个世界记住你的方式，也是你终于想起自己的方式。”' }),
  Object.freeze({ kind: 'character', role: 'hour', theme: 'hour', chapter: '小时｜最后一段记录', title: '小时把六枚碎片捧到你面前。', speaker: '小时', text: '“我记录的从来不是倒数，而是你认真活过的时光。现在，它们都回到你手里了。接下来，我只负责看着你带着这些光继续向前。”' }),
  Object.freeze({ kind: 'character', role: 'wind', theme: 'wind', chapter: '风信世界｜勇气仍在路上', title: '纸页与风线轻轻翻动。', speaker: '风信守望者', text: '“路会改变方向，纸也会被雨淋湿。可你给过它的那一次勇气，风一直记得。”' }),
  Object.freeze({ kind: 'character', role: 'fruit', theme: 'fruit', chapter: '果雨庭院｜新的春天', title: '果叶托着暖色光点上浮。', speaker: '果雨看守者', text: '“成熟的果实会落下，季节也会离开。别怕，曾经的甜，会在很久以后教你辨认新的春天。”' }),
  Object.freeze({ kind: 'character', role: 'merge', theme: 'merge', chapter: '星灯工坊｜微光相遇', title: '两点微光合成一盏星灯。', speaker: '星灯匠', text: '“微小的光并不会消失。它只是等另一点光靠近，然后一起照亮更远的地方。”' }),
  Object.freeze({ kind: 'character', role: 'bubble', theme: 'bubble', chapter: '泡光迷城｜波纹仍会抵达', title: '一圈泡光越过寂静的水巷。', speaker: '泡光引路灵', text: '“有些快乐一碰就散，可散开的每一圈波纹，都曾真真切切地到达过谁。”' }),
  Object.freeze({ kind: 'character', role: 'runner', theme: 'runner', chapter: '逐光长街｜下一盏灯', title: '归家路灯由近及远亮起。', speaker: '路灯守望者', text: '“你不必永远停在某一盏灯下。路灯存在的意义，是看着你越跑越远。”' }),
  Object.freeze({ kind: 'character', role: 'ocean', theme: 'ocean', chapter: '潮线航路｜决定启航', title: '海面航标与星点一同亮起。', speaker: '潮汐领航员', text: '“海不会替你选择方向。可当你决定启航，那些风、浪与星辰，都会成为你的航标。”' }),
  Object.freeze({ kind: 'ensemble', theme: 'ensemble', chapter: '七道回声｜共同欢送', title: '小时与六位守护者分列门的两侧。', speaker: '小时与六位守护者', text: '“去吧。不是离开我们，是带着我们继续生活。”' }),
  Object.freeze({ kind: 'player', theme: 'ensemble', chapter: '你｜离开以前', title: '你在门槛前停了下来。', speaker: '你', text: '“我还能……再回到这里吗？”' }),
  Object.freeze({ kind: 'ensemble', theme: 'ensemble', chapter: '七道回声｜门不会关上', title: '小时回过头，六位守护者也一同望向你。', speaker: '小时与六位守护者', text: '“当然。只是你不会再以那个无忧无虑的孩子，也不会带着完全相同的心境回来。没关系，过去从不要求你回到原样。它只想在你走向未来时提醒你：你曾经这样真心地快乐过，也依然有能力再一次快乐。”' }),
  Object.freeze({ kind: 'narrator', theme: 'future', chapter: '旁白｜未来之门', title: '角色退到两侧，门开始开启。', speaker: '旁白', text: '“后来，许多名字也许会被时间擦淡，许多画面会沉进记忆深处。但它们并没有消失。它们会变成你面对陌生世界时的一点勇气、一次相信、一个仍愿意向前的理由。”' }),
  Object.freeze({ kind: 'narrator', theme: 'future', chapter: '旁白｜永远盛大', title: '金色道路延伸到门外的晨光。', speaker: '旁白', text: '“过去在身后为你点灯，而未来——永远灿烂，永远盛大。”' }),
  Object.freeze({ kind: 'choice', theme: 'future', chapter: '终章｜你的选择', title: '未来之门已经完全打开。', speaker: '所有灯火都在等你的回答', text: '' }),
  Object.freeze({ kind: 'threshold', theme: 'threshold', chapter: '门槛｜光的另一侧', title: '你走到门前，光为你让出一条路。', speaker: '旁白', text: '“伙伴们退到光外，没有催促，也没有再一次告别。门已经完全打开；接下来这一步，只属于你。”' }),
  Object.freeze({ kind: 'epilogue', theme: 'reality-campus', scene: 'campus', art: './assets/finale-reality-campus-v1.png', chapter: '现实｜清晨', title: '有些清晨，答案还没有写完。', speaker: '我', text: '也许此刻的我仍坐在教室或图书馆，为一次考试、一份作业，或一个尚未想明白的选择努力。那些看似普通的清晨，也正在一点一点写成我的人生。' }),
  Object.freeze({ kind: 'epilogue', theme: 'reality-study-night', scene: 'study-night', art: './assets/finale-reality-study-night-v1.png', chapter: '现实｜深夜', title: '有些夜晚，只能再陪自己一会儿。', speaker: '我', text: '也许灯已经亮到很晚，书页仍没有翻到最后。可疲惫并不证明我不够努力；允许自己停一停、喘口气，再继续，也是一种认真生活的勇气。' }),
  Object.freeze({ kind: 'epilogue', theme: 'reality-city', scene: 'city', art: './assets/finale-reality-city-v1.png', chapter: '现实｜启程', title: '后来，我走出象牙塔。', speaker: '我', text: '走出象牙塔，第一次面对没有标准答案的世界，路很多，方向却要自己辨认。我未必已经准备好，但成长常常就是在准备好以前，先学会迈出一步。' }),
  Object.freeze({ kind: 'epilogue', theme: 'reality-arrival', scene: 'arrival', art: './assets/finale-reality-arrival-v1.png', chapter: '现实｜远行', title: '陌生城市的灯，也会为我亮起。', speaker: '我', text: '也许我拖着行李，第一次独自抵达陌生的城市。迷路并不等于走错，暂时没有答案也不可怕——有些路，正因为亲自走过，才会慢慢成为自己的方向。' }),
  Object.freeze({ kind: 'epilogue', theme: 'reality-office', scene: 'office', art: './assets/finale-reality-office-v1.png', chapter: '现实｜日常', title: '平凡的日子，也需要勇气。', speaker: '我', text: '也许我已经身在工作岗位，在繁琐的事务、生活的账单和复杂的人际关系里，学着照顾别人，也学着不弄丢自己。勇气不一定是永远坚强，也可以是失败后再试一次。' }),
  Object.freeze({ kind: 'epilogue', theme: 'reality-companions', scene: 'companions', art: './assets/finale-reality-companions-v1.png', chapter: '现实｜相伴', title: '长大，并不等于永远独自闯关。', speaker: '我', text: '那些愿意听我说话、陪我吃一顿普通晚饭、在我卡住时说“没关系，再来一次”的人，也会成为现实里的回响。相伴不是替谁走路，而是我们可以互相照亮，不必独自扛下所有难题。' }),
  Object.freeze({ kind: 'epilogue', theme: 'reality-memory', scene: 'memory', art: './assets/finale-reality-memory-v1.png', chapter: '现实｜回声', title: '童年没有留在门后。', speaker: '我', text: '那些曾让我欢笑、闯关、等待同伴、为了小目标反复尝试的童年时光，早已变成今天的我：在迷路时替我辨认方向，在胆怯时从身后为我加油。' }),
  Object.freeze({ kind: 'epilogue', theme: 'reality-final', scene: 'final', finalBlack: true, chapter: '归途｜写给未来', title: '愿我们仍敢做梦，也敢面对平凡。', speaker: '我', text: '愿此后的我们，仍敢做梦，也能被回忆温柔托住，有勇气拥抱变化。\n\n过去会在身后为我们点灯；而未来，正带着所有尚未抵达的灿烂，向我们展开。' })
]);
const finaleCopyOverrides = Object.freeze({
  choice: Object.freeze({ chapter: "\u7ec8\u7ae0\uff5c\u95e8\u524d", title: "\u672a\u6765\u4e4b\u95e8\u5df2\u7ecf\u5b8c\u5168\u6253\u5f00\u3002", speaker: "\u4f60", text: "\u6211\u53ef\u4ee5\u76f4\u63a5\u7a7f\u8fc7\u95e8\uff0c\u4e5f\u53ef\u4ee5\u5728\u79bb\u5f00\u4ee5\u524d\uff0c\u8f7b\u8f7b\u70b9\u4e00\u4e0b\u4efb\u4f55\u4e00\u4f4d\u4f19\u4f34\u3002\u90a3\u4e0d\u662f\u91cd\u8d70\u5df2\u7ecf\u8d70\u8fc7\u7684\u5267\u60c5\uff0c\u800c\u662f\u4e00\u53e5\u53ea\u5c5e\u4e8e\u6b64\u523b\u7684\u544a\u522b\u3002" }),
  epilogue: Object.freeze({ chapter: "\u73b0\u5b9e\uff5c\u95e8\u5916", title: "\u73b0\u5b9e\u7684\u58f0\u97f3\u91cd\u65b0\u56de\u6765\u3002", speaker: "\u6211", text: "\u56de\u5230\u73b0\u5b9e\uff0c\u7a97\u5916\u7684\u5149\u548c\u79bb\u5f00\u65f6\u5e76\u6ca1\u6709\u4ec0\u4e48\u4e0d\u540c\u3002\u53ef\u6211\u77e5\u9053\uff0c\u6709\u4e9b\u4ec0\u4e48\u5df2\u7ecf\u88ab\u6211\u91cd\u65b0\u5e26\u4e86\u56de\u6765\u3002\n\n\u6211\u4e0d\u77e5\u9053\u95e8\u5916\u7684\u81ea\u5df1\u6b63\u5904\u5728\u54ea\u4e00\u79cd\u4eba\u751f\u91cc\u3002\u4e5f\u8bb8\u4ecd\u5750\u5728\u6559\u5ba4\u6216\u56fe\u4e66\u9986\uff0c\u4e3a\u4e00\u6b21\u8003\u8bd5\u3001\u4e00\u4efd\u4f5c\u4e1a\u548c\u4e00\u4e2a\u5c1a\u672a\u60f3\u660e\u767d\u7684\u9009\u62e9\u52aa\u529b\uff1b\u4e5f\u8bb8\u521a\u521a\u8d70\u51fa\u8c61\u7259\u5854\uff0c\u7b2c\u4e00\u6b21\u9762\u5bf9\u6ca1\u6709\u6807\u51c6\u7b54\u6848\u7684\u793e\u4f1a\uff1b\u4e5f\u8bb8\u5df2\u7ecf\u8eab\u5728\u5de5\u4f5c\u5c97\u4f4d\uff0c\u5728\u7e41\u7410\u7684\u4e8b\u52a1\u3001\u751f\u6d3b\u7684\u8d26\u5355\u3001\u590d\u6742\u7684\u4eba\u9645\u5173\u7cfb\u548c\u4e00\u6b21\u6b21\u4e0d\u5f97\u4e0d\u957f\u5927\u7684\u65f6\u523b\u91cc\uff0c\u5b66\u7740\u7167\u987e\u522b\u4eba\uff0c\u4e5f\u5b66\u7740\u4e0d\u5f04\u4e22\u81ea\u5df1\u3002\n\n\u5c0f\u65f6\u5019\uff0c\u6211\u4ee5\u4e3a\u52c7\u6c14\u5c31\u662f\u4e00\u5b9a\u8981\u8d62\uff0c\u68a6\u60f3\u5c31\u662f\u603b\u6709\u4e00\u5929\u62b5\u8fbe\u5f88\u8fdc\u7684\u5730\u65b9\u3002\u73b0\u5728\u6211\u660e\u767d\uff0c\u52c7\u6c14\u4e5f\u53ef\u4ee5\u662f\u7d2f\u4e86\u4ee5\u540e\u5141\u8bb8\u81ea\u5df1\u4f11\u606f\uff0c\u662f\u5931\u8d25\u540e\u518d\u8bd5\u4e00\u6b21\uff0c\u662f\u8eab\u5904\u5e73\u51e1\u4ecd\u613f\u610f\u8ba4\u771f\u751f\u6d3b\uff1b\u68a6\u60f3\u4e5f\u4e0d\u5fc5\u6c38\u8fdc\u5b8f\u5927\uff0c\u5b83\u53ef\u4ee5\u53ea\u662f\u4fdd\u7559\u4e00\u70b9\u597d\u5947\u3001\u4e00\u70b9\u5584\u610f\uff0c\u548c\u4e00\u70b9\u76f8\u4fe1\u660e\u5929\u4f1a\u66f4\u597d\u7684\u5014\u5f3a\u3002\n\n\u90a3\u4e9b\u66fe\u8ba9\u6211\u6b22\u7b11\u3001\u95ef\u5173\u3001\u7b49\u5f85\u540c\u4f34\u3001\u4e3a\u4e86\u4e00\u4e2a\u5c0f\u76ee\u6807\u53cd\u590d\u5c1d\u8bd5\u7684\u7ae5\u5e74\uff0c\u5e76\u6ca1\u6709\u88ab\u65f6\u95f4\u5e26\u8d70\u3002\u5b83\u4eec\u65e9\u5df2\u53d8\u6210\u4eca\u5929\u7684\u6211\uff1a\u5728\u8ff7\u8def\u65f6\u66ff\u6211\u8fa8\u8ba4\u65b9\u5411\uff0c\u5728\u80c6\u602f\u65f6\u4ece\u8eab\u540e\u4e3a\u6211\u52a0\u6cb9\uff0c\u5728\u6211\u51e0\u4e4e\u5fd8\u8bb0\u4e3a\u4ec0\u4e48\u51fa\u53d1\u65f6\uff0c\u8f7b\u8f7b\u63d0\u9192\u6211\u66fe\u7ecf\u600e\u6837\u771f\u5fc3\u5730\u5feb\u4e50\u8fc7\u3002\n\n\u613f\u6b64\u540e\u7684\u6211\uff0c\u65e0\u8bba\u7ee7\u7eed\u5b66\u4e60\u3001\u5954\u8d74\u5de5\u4f5c\uff0c\u8fd8\u662f\u8d70\u8fdb\u5c1a\u672a\u547d\u540d\u7684\u4eba\u751f\uff0c\u90fd\u80fd\u88ab\u56de\u5fc6\u6e29\u67d4\u6258\u4f4f\uff0c\u4e5f\u6709\u52c7\u6c14\u62e5\u62b1\u53d8\u5316\uff1b\u613f\u6211\u4ecd\u6562\u505a\u68a6\uff0c\u4e5f\u6562\u9762\u5bf9\u5e73\u51e1\u3002\u8fc7\u53bb\u4f1a\u5728\u8eab\u540e\u4e3a\u6211\u70b9\u706f\uff0c\u800c\u672a\u6765\uff0c\u6b63\u5e26\u7740\u6240\u6709\u5c1a\u672a\u62b5\u8fbe\u7684\u707f\u70c2\uff0c\u5411\u6211\u5c55\u5f00\u3002" })
});
const finaleUiCopy = Object.freeze({
  choiceHint: "\u53ef\u76f4\u63a5\u7a7f\u95e8\uff0c\u4e5f\u53ef\u70b9\u51fb\u4efb\u610f\u4f19\u4f34\u5355\u72ec\u544a\u522b", realityHint: "\u70b9\u51fb\u6587\u5b57\u53ef\u7acb\u5373\u8865\u5168\u8fd9\u6bb5\u72ec\u767d", soloButton: "\u548c\u4e00\u4f4d\u4f19\u4f34\u5355\u72ec\u9053\u522b",
  soloChapter: "\u95e8\u524d\uff5c\u5355\u72ec\u544a\u522b", soloTitle: "\u95e8\u524d\u8fd8\u6709\u51e0\u53e5\u8bdd\uff0c\u6ca1\u6709\u5fc5\u8981\u8bf4\u7ed9\u6240\u6709\u4eba\u542c\u3002", soloSpeaker: "\u5c0f\u65f6", soloHint: "\u70b9\u51fb\u4efb\u610f\u89d2\u8272\uff0c\u542c\u4e00\u6bb5\u53ea\u5c5e\u4e8e\u4f60\u4eec\u7684\u65b0\u544a\u522b", soloText: "\u201c\u4e0d\u7528\u56de\u5230\u521a\u624d\uff0c\u4e5f\u4e0d\u7528\u91cd\u65b0\u7ecf\u5386\u79bb\u522b\u3002\u60f3\u548c\u8c01\u5355\u72ec\u8bf4\u4e00\u53e5\uff0c\u5c31\u8f7b\u8f7b\u70b9\u70b9\u4ed6\u5427\u3002\u201d"
});
const finaleAdvanceCopy = Object.freeze({ initial: "\u542c\u5c0f\u65f6\u8bf4", ask: "\u6211\u6709\u4e00\u53e5\u8bdd\u60f3\u95ee", answer: "\u542c\u4ed6\u4eec\u56de\u7b54", door: "\u5e26\u7740\u7b54\u6848\u671b\u5411\u95e8", light: "\u6cbf\u7740\u5149\u7ee7\u7eed", choice: "\u8d70\u5230\u95e8\u524d", continue: "\u7ee7\u7eed\u8046\u542c" });
const finaleRoleReplies = Object.freeze({
  hour: Object.freeze({ speaker: '小时', title: '小时的天线轻轻亮了一下。', text: '“会的。你不必找到同一扇门；当你愿意停下来，听一听心里那点熟悉的回声，我就知道你回来了。”' }),
  wind: Object.freeze({ speaker: '风信守望者', title: '守望者递来一张还没有折起的纸。', text: '“下一次想说的话，别都留在心里。哪怕只写下一句，风也会替你把勇气送得更远。”' }),
  fruit: Object.freeze({ speaker: '果雨看守者', title: '看守者把一枚暖暖的果实放进你掌心。', text: '“忙得忘记季节时，就记得尝一口生活。快乐不必盛大，一点点甜也足够让今天发芽。”' }),
  merge: Object.freeze({ speaker: '星灯匠', title: '星灯匠将两点微光并在一起。', text: '“没有哪一步太小。把今天能做的事和明天的一点期待放在一起，它们总会合成属于你的灯。”' }),
  bubble: Object.freeze({ speaker: '泡光引路灵', title: '小泡在你身边吹出一枚透明的回响泡。', text: '“累了就休息，卡住就求助，再来一次也不丢脸。真正厉害的人，也会给自己留一条路。”' }),
  runner: Object.freeze({ speaker: '路灯守望者', title: '守望者点亮了门外看不见的下一盏灯。', text: '“你不用一次看清整条路。先走到下一盏灯下，剩下的方向，会在你靠近时慢慢出现。”' }),
  ocean: Object.freeze({ speaker: '潮汐领航员', title: '领航员把一枚小小航标别在你衣角。', text: '“允许风改变航线，但别把船舵交给恐惧。你的未来不必和任何人的海图一模一样。”' })
});
const finaleRoleBeat = Object.freeze({ hour: 1, wind: 2, fruit: 3, merge: 4, bubble: 5, runner: 6, ocean: 7 });
const finaleEnsembleBeat = finaleBeats.findIndex(beat => beat.kind === 'ensemble');
const finaleFutureBeat = finaleBeats.findIndex(beat => beat.theme === 'future');
const finaleChoiceBeat = finaleBeats.findIndex(beat => beat.kind === 'choice');
const finaleThresholdBeat = finaleBeats.findIndex(beat => beat.kind === 'threshold');
const finaleRealityStartBeat = finaleBeats.findIndex(beat => beat.kind === 'epilogue');
const finaleEpilogueBeat = finaleBeats.reduce((last, beat, index) => beat.kind === 'epilogue' ? index : last, -1);
const finaleDoorOpenBeat = finaleChoiceBeat - 1;
let finaleBeatIndex = 0;
let finaleTypeTimer = null;
let finaleTypeFinish = null;
let finaleTextComplete = true;
let finaleInteractiveRole = '';

function hideFinaleStage() {
  clearInterval(finaleTypeTimer);
  finaleTypeTimer = null;
  finaleTypeFinish = null;
  finaleTextComplete = true;
  finaleInteractiveRole = '';
  finaleStage?.classList.remove('has-interacted');
  if (finaleStage) finaleStage.dataset.interactiveRole = '';
  finaleStage?.classList.add('hidden');
}

function activateFinaleArtwork() {
  document.querySelectorAll('[data-finale-role] img[data-src]').forEach((image) => {
    image.loading = 'eager';
    image.fetchPriority = 'high';
    image.src = image.dataset.src;
    image.removeAttribute('data-src');
  });
}

function revealFinaleCopy(text) {
  clearInterval(finaleTypeTimer);
  finaleTypeTimer = null;
  const copy = $('finaleCopy');
  copy.setAttribute('aria-label', text);
  let index = 0;
  finaleTextComplete = !text;
  const finish = () => {
    clearInterval(finaleTypeTimer);
    finaleTypeTimer = null;
    copy.textContent = text;
    finaleTextComplete = true;
    finaleTypeFinish = null;
    if (finaleBeatIndex === finaleThresholdBeat) $('finaleThresholdButton').classList.remove('hidden');
    if (finaleBeatIndex === finaleEpilogueBeat) $('finaleEpilogueActions').classList.remove('hidden');
    if (finaleBeatIndex < finaleChoiceBeat || (finaleBeatIndex >= finaleRealityStartBeat && finaleBeatIndex < finaleEpilogueBeat)) $('finaleClickHint').textContent = '再次点击进入下一幕';
  };
  finaleTypeFinish = finish;
  if (!text || matchMedia('(prefers-reduced-motion: reduce)').matches) { finish(); return; }
  copy.textContent = '';
  finaleTypeTimer = setInterval(() => {
    index += 1;
    copy.textContent = text.slice(0, index);
    if (index % 4 === 0 && audio.sfxEnabled) playTone(520 + (index % 5) * 28, .035, .009, 'sine');
    if (index >= text.length) finish();
  }, finaleBeatIndex >= finaleRealityStartBeat ? (finaleBeatIndex === finaleEpilogueBeat ? 58 : 44) : 27);
}

function renderFinaleBeat(index) {
  finaleBeatIndex = Math.max(0, Math.min(finaleBeats.length - 1, index));
  const storedBeat = finaleBeats[finaleBeatIndex];
  const beatOverride = storedBeat.kind === 'choice' ? finaleCopyOverrides.choice : null;
  const beat = beatOverride ? { ...storedBeat, ...beatOverride } : storedBeat;
  const reality = storedBeat.kind === 'epilogue';
  const finalBlack = reality && Boolean(storedBeat.finalBlack);
  const threshold = finaleBeatIndex === finaleThresholdBeat;
  const ensemble = finaleBeatIndex >= finaleEnsembleBeat && !reality;
  const canInteract = finaleBeatIndex === finaleChoiceBeat;
  finaleInteractiveRole = '';
  finaleStage.classList.remove('has-interacted');
  finaleStage.dataset.interactiveRole = '';
  finaleStage.dataset.beat = String(finaleBeatIndex);
  finaleStage.dataset.theme = beat.theme;
  finaleStage.dataset.role = beat.role || '';
  finaleStage.dataset.kind = beat.kind;
  finaleStage.dataset.realityScene = beat.scene || '';
  finaleStage.style.setProperty('--finale-reality-art', beat.art ? `url("${beat.art}")` : 'none');
  finaleStage.classList.toggle('is-ensemble', ensemble);
  finaleStage.classList.toggle('can-interact', canInteract);
  finaleStage.classList.toggle('is-reality', reality);
  finaleStage.classList.toggle('is-final-black', finalBlack);
  finaleStage.classList.toggle('is-threshold', threshold);
  finaleStage.classList.toggle('is-door-opening', finaleBeatIndex >= finaleFutureBeat);
  finaleStage.classList.toggle('is-door-open', finaleBeatIndex >= finaleDoorOpenBeat);

  document.querySelectorAll('[data-finale-role]').forEach((portrait) => {
    const role = portrait.dataset.finaleRole;
    const current = beat.role === role;
    const present = !reality && (ensemble || finaleRoleBeat[role] <= finaleBeatIndex);
    portrait.classList.toggle('is-current', current);
    portrait.classList.toggle('is-present', present);
    portrait.classList.toggle('is-waiting', !present);
    portrait.classList.remove('is-interacted');
    portrait.setAttribute('aria-hidden', String(!(current || present)));
    if (canInteract) {
      portrait.tabIndex = 0;
      portrait.setAttribute('role', 'button');
      portrait.setAttribute('aria-label', `点击与${finaleRoleReplies[role].speaker}说一句话`);
    } else {
      portrait.removeAttribute('tabindex');
      portrait.removeAttribute('role');
      portrait.removeAttribute('aria-label');
    }
  });

  $('finaleChapter').textContent = beat.chapter;
  $('finaleTitle').textContent = beat.title;
  $('finaleSpeaker').textContent = beat.speaker;
  $('finaleBeatLabel').textContent = `${finaleBeatIndex + 1} / ${finaleBeats.length}`;
  $('finaleClickHint').textContent = finaleBeatIndex === finaleChoiceBeat ? '选择下一步' : finaleBeatIndex === finaleEpilogueBeat ? '这段归途会替你保留' : reality ? '点击文字区域：先补全文，再进入下一幕' : '点击文字区域：先补全文，再进入下一拍';
  const showRealityFlow = reality && finaleBeatIndex < finaleEpilogueBeat;
  $('finaleFlowActions').classList.toggle('hidden', !(finaleBeatIndex < finaleChoiceBeat || showRealityFlow));
  $('finaleChoiceActions').classList.toggle('hidden', finaleBeatIndex !== finaleChoiceBeat);
  // 现实独白必须先读完或由玩家点击补全，三个出口才会淡入出现。
  $('finaleEpilogueActions').classList.add('hidden');
  $('finaleThresholdButton').classList.add('hidden');
  $('finaleSkipButton').classList.toggle('hidden', finaleBeatIndex >= finaleDoorOpenBeat);

  if (finaleBeatIndex === finaleChoiceBeat) $('finaleClickHint').textContent = finaleUiCopy.choiceHint;
  else if (finaleBeatIndex === finaleThresholdBeat) $('finaleClickHint').textContent = '点击文字可补全，然后走进门中央的光';
  else if (finaleBeatIndex === finaleEpilogueBeat) $('finaleClickHint').textContent = finaleUiCopy.realityHint;
  $('finaleReplayButton').textContent = finaleUiCopy.soloButton;
  const tailoredAdvanceLabel = finaleBeatIndex === 0 ? finaleAdvanceCopy.initial
    : finaleBeatIndex === finaleEnsembleBeat ? finaleAdvanceCopy.ask
      : finaleBeatIndex === finaleEnsembleBeat + 1 ? finaleAdvanceCopy.answer
        : finaleBeatIndex === finaleEnsembleBeat + 2 ? finaleAdvanceCopy.door
          : finaleBeatIndex === finaleFutureBeat ? finaleAdvanceCopy.light
            : finaleBeatIndex === finaleDoorOpenBeat ? finaleAdvanceCopy.choice
              : reality ? '继续往前' : finaleAdvanceCopy.continue;
  $('finaleAdvanceButton').textContent = tailoredAdvanceLabel;
  const nextRealityBeat = finaleBeats[finaleBeatIndex + 1];
  if (nextRealityBeat?.kind === 'epilogue' && nextRealityBeat.art) {
    const preload = new Image();
    preload.src = nextRealityBeat.art;
  }
  const copyLayer = $('finaleCopyLayer');
  copyLayer.classList.remove('beat-enter');
  void copyLayer.offsetWidth;
  copyLayer.classList.add('beat-enter');
  revealFinaleCopy(beat.text);
  playTone(392 + finaleBeatIndex * 12, .11, .012, 'sine');
}

function showFinaleRoleReply(role) {
  if (finaleBeatIndex !== finaleChoiceBeat || !finaleRoleReplies[role]) return false;
  finaleInteractiveRole = role;
  finaleStage.classList.add('has-interacted');
  finaleStage.dataset.interactiveRole = role;
  document.querySelectorAll('[data-finale-role]').forEach((portrait) => portrait.classList.toggle('is-interacted', portrait.dataset.finaleRole === role));
  const reply = finaleRoleReplies[role];
  $('finaleChapter').textContent = '门前｜最后一句话';
  $('finaleTitle').textContent = reply.title;
  $('finaleSpeaker').textContent = reply.speaker;
  $('finaleClickHint').textContent = '还可以点击其他伙伴，或穿过门回到现实';
  const copyLayer = $('finaleCopyLayer');
  copyLayer.classList.remove('beat-enter');
  void copyLayer.offsetWidth;
  copyLayer.classList.add('beat-enter');
  revealFinaleCopy(reply.text);
  playSfx('hit');
  return true;
}
function startFinaleSoloConversation() {
  if (finaleBeatIndex !== finaleChoiceBeat) return;
  finaleInteractiveRole = '';
  finaleStage.classList.remove('has-interacted');
  finaleStage.dataset.interactiveRole = '';
  document.querySelectorAll('[data-finale-role]').forEach((portrait) => portrait.classList.remove('is-interacted'));
  $('finaleChapter').textContent = finaleUiCopy.soloChapter;
  $('finaleTitle').textContent = finaleUiCopy.soloTitle;
  $('finaleSpeaker').textContent = finaleUiCopy.soloSpeaker;
  $('finaleClickHint').textContent = finaleUiCopy.soloHint;
  const copyLayer = $('finaleCopyLayer');
  copyLayer.classList.remove('beat-enter');
  void copyLayer.offsetWidth;
  copyLayer.classList.add('beat-enter');
  revealFinaleCopy(finaleUiCopy.soloText);
}


function startFinaleRoleConversation() {
  if (finaleBeatIndex !== finaleChoiceBeat) return;
  finaleInteractiveRole = '';
  document.querySelectorAll('[data-finale-role]').forEach((portrait) => portrait.classList.remove('is-interacted'));
  $('finaleChapter').textContent = '门前｜还没说完的话';
  $('finaleTitle').textContent = '你回头看向一路送你到这里的伙伴。';
  $('finaleSpeaker').textContent = '小时';
  $('finaleClickHint').textContent = '点击任意角色，听一段只属于你们的新告别';
  revealFinaleCopy('“不用重走已经走过的剧情。想和谁再说一句，就轻轻点点他吧。”');
}

function advanceFinaleBeat() {
  if (!finaleTextComplete) { finaleTypeFinish?.(); return; }
  if (finaleBeatIndex < finaleChoiceBeat || (finaleBeatIndex >= finaleRealityStartBeat && finaleBeatIndex < finaleEpilogueBeat)) renderFinaleBeat(finaleBeatIndex + 1);
}

function showJourneyStatus() {
  if (completedWorlds.size === levelRegistry.length) { showFinalTeaser(); return; }
  hideFinaleStage();
  scene = 'journey-status'; appShell.dataset.backdrop = 'space'; setMusicTheme('space'); hidePlayPanels();
  storyStage.classList.add('hidden'); $('worldHub').classList.add('hidden'); resultCard.classList.remove('hidden'); $('resultPortrait').classList.add('hidden');
  const remaining = levelRegistry.length - completedWorlds.size;
  $('resultChapter').textContent = '系统｜归途进度';
  $('resultTitle').textContent = `还有 ${remaining} 个世界在等待回应。`;
  $('resultCopy').textContent = `你已经带回 ${completedWorlds.size} 枚回归碎片。自由选择不会锁住任何道路：现在可以回到世界选择，完成尚未恢复的世界；只有六枚碎片都亮起时，真正的归途才会出现。`;
  const choices = $('resultChoices'); choices.innerHTML = ''; addChoice(choices, '返回世界选择', showWorldHub);
}

function showFinalTeaser() {
  if (completedWorlds.size !== levelRegistry.length) { showJourneyStatus(); return false; }
  scene = 'finale'; appShell.dataset.backdrop = 'final'; hidePlayPanels();
  cancelAnimationFrame(raf); cancelAnimationFrame(fruitGame.raf); cancelAnimationFrame(bubbleGame.raf); cancelAnimationFrame(runnerGame.raf); cancelAnimationFrame(oceanGame.raf);
  storyStage.classList.add('hidden'); $('worldHub').classList.add('hidden'); resultCard.classList.add('hidden'); $('assistOverlay').classList.add('hidden');
  activateFinaleArtwork();
  finaleStage.classList.remove('hidden');
  setMusicTheme('final', { restart: true });
  renderFinaleBeat(0);
  return true;
}
function replayCompletedFinale() {
  // 回顾只重置终章舞台与终章音乐；碎片和六世界完成状态原样保留。
  return showFinalTeaser();
}
oceanCanvas.addEventListener('pointerdown',e=>{oceanGame.startX=e.clientX;oceanGame.startY=e.clientY;});oceanCanvas.addEventListener('pointerup',e=>{const dx=e.clientX-oceanGame.startX,dy=e.clientY-oceanGame.startY;if(Math.abs(dx)>Math.abs(dy)&&Math.abs(dx)>28)oceanMove(dx>0?1:-1);else if(dy>28)oceanSlide();else oceanJump();});$('oceanLeftButton').addEventListener('click',()=>oceanMove(-1));$('oceanRightButton').addEventListener('click',()=>oceanMove(1));$('oceanJumpButton').addEventListener('click',oceanJump);$('oceanSlideButton').addEventListener('click',oceanSlide);$('restartOceanButton').addEventListener('click',resetOceanStage);$('skipOceanWorld').addEventListener('click',()=>confirmSkipWorld('ocean'));$('oceanAssistButton').addEventListener('click',()=>openAssist('ocean'));
window.__oceanTest = { state: () => ({
  stage:oceanGame.stage,lane:oceanGame.lane,jumpY:oceanGame.jumpY,jumpV:oceanGame.jumpV,sliding:oceanGame.sliding,lives:oceanGame.lives,spawnIndex:oceanGame.spawnIndex,cue:oceanGame.cue,cueAction:oceanGame.cueAction,cueGroupId:oceanGame.cueGroupId,
  spacePress:{pending:Boolean(oceanSpaceTimer),longPress:oceanSpaceLongPress},
  stages:oceanStages.map(({distance,speed,spawnInterval})=>({distance,speed,spawnInterval})),
  formationPlan:[...oceanFormationPlans[oceanGame.stage-1]],playerVisual:oceanPlayerDrawVisualBox(),playerBaseVisual:oceanBasePlayerVisualBox(oceanGame.sliding),obstacles:oceanGame.obstacles.map(obstacle=>({...obstacle,visual:oceanObstacleVisualBox(obstacle),reachesPlayer:oceanObstacleReachesPlayer(obstacle)}))
}) };

$('musicToggle').addEventListener('click', () => {
  audio.userGestureSeen = true;
  if (!audio.musicEnabled) { audio.musicEnabled = true; startBgm(); }
  else if (audio.bgmState === 'loading') { /* pointerdown 已经启动，避免同一次触摸把它关掉 */ }
  else if (!isBgmPlaying()) startBgm();
  else { audio.musicEnabled = false; stopBgm(); }
  updateAudioControls();
});
$('rotateFullscreenButton').addEventListener('click', requestLandscapePlay);
$('journeyHubButton').addEventListener('click', showFinalTeaser);
$('finaleAdvanceButton').addEventListener('click', advanceFinaleBeat);
$('finaleSkipButton').addEventListener('click', () => renderFinaleBeat(finaleDoorOpenBeat));
$('finaleFutureButton').addEventListener('click', () => renderFinaleBeat(finaleThresholdBeat));
$('finaleThresholdButton').addEventListener('click', () => renderFinaleBeat(finaleRealityStartBeat));
$('finaleReplayButton').addEventListener('click', startFinaleSoloConversation);
$('finaleReturnButton').addEventListener('click', showWorldHub);
$('finaleReviewButton').addEventListener('click', replayCompletedFinale);
$('finaleRestartButton').addEventListener('click', () => {
  scene = 'story'; resultCard.classList.add('hidden'); $('worldHub').classList.add('hidden'); storyStage.classList.remove('hidden'); showStory(0);
});
document.querySelectorAll('[data-finale-role]').forEach((portrait) => {
  portrait.addEventListener('click', (event) => { event.stopPropagation(); showFinaleRoleReply(portrait.dataset.finaleRole); });
  portrait.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.stopPropagation(); showFinaleRoleReply(portrait.dataset.finaleRole); }
  });
});
finaleStage.addEventListener('click', (event) => { if (!event.target.closest('button, [data-finale-role]')) advanceFinaleBeat(); });
$('finaleCopyLayer').addEventListener('keydown', (event) => {
  if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); advanceFinaleBeat(); }
});
$('mobileLandscapeButton').addEventListener('click', requestLandscapePlay);
$('mobileViewButton').addEventListener('click', () => {
  const controls = $('mobileViewControls'), opening = controls.classList.contains('hidden'); controls.classList.toggle('hidden', !opening); $('mobileViewButton').setAttribute('aria-expanded', String(opening));
  if (opening) { updateMobileViewControls(); applyMobileViewToActive(); }
});
function changeMobileViewZoom(delta) {
  const previous = mobileViewState.zoom; mobileViewState.zoom = Math.max(70, Math.min(160, previous + delta)); mobileViewState.mode = 'manual';
  const target = activePlayViewTarget(); if (mobileViewState.locked && target && mobileViewState.widths[target.id]) mobileViewState.widths[target.id] *= mobileViewState.zoom / previous;
  // 缩放按钮只改变“首次适配”得到的稳定基准，不能把已经放大的实际宽度
  // 再次当成新基准；否则 100% 标签与画面大小会逐次漂移。
  persistMobileViewState(); applyMobileViewToActive(false);
}
$('viewZoomOutButton').addEventListener('click', () => changeMobileViewZoom(-10));
$('viewZoomInButton').addEventListener('click', () => changeMobileViewZoom(10));
$('viewFitButton').addEventListener('click', () => {
  mobileViewState.zoom = 100; mobileViewState.locked = false; mobileViewState.mode = 'fit'; mobileViewState.widths = {}; mobileViewState.fitWidths = {};
  Object.values(playViewTargetIds).forEach(id => clearManagedViewStyle($(id))); persistMobileViewState(); applyMobileViewToActive(true);
});
$('viewLockButton').addEventListener('click', () => {
  const target = activePlayViewTarget(); mobileViewState.locked = !mobileViewState.locked;
  if (mobileViewState.locked && target) { mobileViewState.mode = 'manual'; mobileViewState.widths[target.id] = target.getBoundingClientRect().width; }
  else if (!mobileViewState.locked) mobileViewState.widths = {};
  // 解锁后仍沿用进入该玩法时测得的适配宽度；真正的屏幕 resize 会单独重测。
  persistMobileViewState(); applyMobileViewToActive(false);
});
$('mobileMusicButton').addEventListener('click', () => {
  audio.userGestureSeen = true;
  if (!audio.musicEnabled) { audio.musicEnabled = true; startBgm(); }
  else if (audio.bgmState === 'loading') { /* 等待当前原生流式播放请求 */ }
  else if (!isBgmPlaying()) startBgm();
  else { audio.musicEnabled = false; stopBgm(); }
  updateAudioControls();
});
$('continuePortraitButton').addEventListener('click', () => { $('rotateOverlay').dataset.dismissed = 'true'; updateOrientationPrompt(); });
function updateMobileViewportMetrics() {
  const viewport = window.visualViewport; document.documentElement.style.setProperty('--app-visible-height', `${Math.round(viewport?.height || window.innerHeight)}px`);
  applyMobileViewToActive(!mobileViewState.locked);
}
window.addEventListener('resize', () => { updateOrientationPrompt(); updateMobileViewportMetrics(); });
window.visualViewport?.addEventListener('resize', updateMobileViewportMetrics);
window.addEventListener('orientationchange', () => [120, 450, 900].forEach(delay => setTimeout(() => { updateOrientationPrompt(); updateMobileViewportMetrics(); }, delay)));
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && appOrientationLocked) { unlockScreenOrientation(); appOrientationLocked = false; updateOrientationPrompt(); } });
$('sfxToggle').addEventListener('click', () => { audio.sfxEnabled = !audio.sfxEnabled; updateAudioControls(); });
$('musicVolume').addEventListener('input', (event) => {
  audio.volume = Number(event.target.value) / 100;
  bgmPlayer.volume = audio.volume;
});
$('storyCard').addEventListener('click', (event) => { if (!event.target.closest('button')) typeComplete?.(); });
function reactToRobot() {
  if (systemPortrait.classList.contains('hidden')) return;
  $('robotReaction').textContent = robotReactions[robotReactionIndex % robotReactions.length];
  robotReactionIndex += 1;
  systemPortrait.classList.remove('reacting');
  void systemPortrait.offsetWidth;
  systemPortrait.classList.add('reacting');
  playSfx('hit');
  setTimeout(() => systemPortrait.classList.remove('reacting'), 1800);
}
systemPortrait.addEventListener('click', reactToRobot);
systemPortrait.addEventListener('keydown', (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); reactToRobot(); } });
function reactToGuardian() {
  if (guardianPortrait.classList.contains('hidden')) return;
  const reactions = guardianProfiles[activeGuardianKey]?.reactions || guardianProfiles.wind.reactions;
  $('guardianReaction').textContent = reactions[guardianReactionIndex % reactions.length];
  guardianReactionIndex += 1;
  guardianPortrait.classList.remove('reacting');
  void guardianPortrait.offsetWidth;
  guardianPortrait.classList.add('reacting');
  playSfx('hit');
  setTimeout(() => guardianPortrait.classList.remove('reacting'), 1800);
}
guardianPortrait.addEventListener('click', reactToGuardian);
guardianPortrait.addEventListener('keydown', (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); reactToGuardian(); } });
const resultGuardianReactions = {
  fruit: ['别急，真正的果实会带着暖色的光。', '落下一枚也没关系，下一阵果雨还会来。', '影果没有香气，挥刀前再看一眼。'],
  merge: ['同样的微光相遇，才会成为更亮的一盏灯。', '工作台不催你，先替下一次合成留出位置。', '每一次重排，都在把记忆拼回来。'],
  bubble: ['水巷的回声会提前告诉你泡光要往哪里散。', '被围住也不代表结束，下一条生命会在起点亮起。', '换一套喜欢的装束吧，它不改变胜负，只改变心情。'],
  runner: ['看见矮障就跳，看见高障就俯身。', '灯熄了还能再点亮，长街不会因为一次跌倒消失。', '别只盯着脚下，下一盏灯已经在前面等你。'],
  ocean: ['浪障要跃过，低帆要俯身穿过。', '三条航道都通向灯塔，只是风浪不同。', '船灯暗了就重新点亮，潮线会记得你的方向。']
};
const resultGuardianReactionIndex = {};
function currentResultGuardianKey() {
  return ['fruit', 'merge', 'bubble', 'runner', 'ocean'].find(key => scene.startsWith(key));
}
function reactToResultGuardian() {
  const portrait = $('resultPortrait');
  if (portrait.classList.contains('hidden')) return;
  const key = currentResultGuardianKey();
  const reactions = resultGuardianReactions[key];
  if (!reactions) return;
  const index = resultGuardianReactionIndex[key] || 0;
  const bubble = $('resultGuardianReaction');
  bubble.textContent = reactions[index % reactions.length];
  resultGuardianReactionIndex[key] = index + 1;
  portrait.classList.remove('reacting');
  bubble.classList.remove('show');
  void portrait.offsetWidth;
  portrait.classList.add('reacting');
  bubble.classList.add('show');
  playSfx('hit');
  setTimeout(() => { portrait.classList.remove('reacting'); bubble.classList.remove('show'); }, 1900);
}
$('resultPortrait').addEventListener('click', reactToResultGuardian);
$('resultPortrait').addEventListener('keydown', (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); reactToResultGuardian(); } });
// iOS Safari 的媒体解锁在不同版本可能落在 pointerdown、touchend 或 click；
// loading/playPromise 守卫会把同一次触摸的后续事件合并，不会重复启动曲目。
['pointerdown', 'touchend', 'click', 'keydown'].forEach(eventName => document.addEventListener(eventName, unlockBgm, { capture: true }));
bgmPlayer.addEventListener('playing', () => { audio.unlocked = true; audio.bgmState = 'playing'; updateAudioControls(); });
bgmPlayer.addEventListener('pause', () => { if (audio.musicEnabled && audio.bgmState !== 'off' && !bgmPlayer.ended) audio.bgmState = 'waiting'; updateAudioControls(); });
bgmPlayer.addEventListener('waiting', () => { if (audio.musicEnabled) audio.bgmState = 'loading'; updateAudioControls(); });
bgmPlayer.addEventListener('error', () => { audio.unlocked = false; audio.bgmState = 'failed'; updateAudioControls(); });
bgmPlayer.addEventListener('ended', advanceBubblePlaylistFromNaturalEnd);
document.addEventListener('visibilitychange', () => { if (!document.hidden && audio.musicEnabled && audio.userGestureSeen && !isBgmPlaying()) startBgm(); });
window.addEventListener('pageshow', () => { if (audio.musicEnabled && audio.userGestureSeen && !isBgmPlaying()) startBgm(); });
window.__audioTest = { state: () => ({ theme: audio.currentTheme, state: audio.bgmState, musicEnabled: audio.musicEnabled, userGestureSeen: audio.userGestureSeen, mediaPaused: bgmPlayer.paused, mediaReadyState: bgmPlayer.readyState, mediaError: bgmPlayer.error?.code || 0, contextState: audio.context?.state || 'none', src: bgmPlayer.getAttribute('src'), currentTime: bgmPlayer.currentTime, duration: Number.isFinite(bgmPlayer.duration) ? bgmPlayer.duration : 0, loop: bgmPlayer.loop, trackName: activeMusicEntry()?.name || '', trackLabel: activeMusicLabel(), bubbleTrackIndex: audio.bubbleTrackIndex, bubbleTrackNumber: audio.bubbleTrackIndex + 1, bubbleTrackCount: bubbleMusicPlaylist.length, bubbleNaturalAdvances: audio.bubbleNaturalAdvances }) };
const finaleTestSnapshot = () => ({
  scene,
  fragments,
  gateOpen: completedWorlds.size === levelRegistry.length,
  completedCount: completedWorlds.size,
  visible: !finaleStage.classList.contains('hidden'),
  resultCardHidden: resultCard.classList.contains('hidden'),
  beat: finaleBeatIndex,
  beatCount: finaleBeats.length,
  kind: finaleBeats[finaleBeatIndex]?.kind || '',
  role: finaleBeats[finaleBeatIndex]?.role || '',
  theme: finaleStage.dataset.theme || '',
  realityScene: finaleStage.dataset.realityScene || '',
  finalBlack: finaleStage.classList.contains('is-final-black'),
  realityArt: finaleStage.style.getPropertyValue('--finale-reality-art'),
  textComplete: finaleTextComplete,
  chapter: $('finaleChapter').textContent,
  title: $('finaleTitle').textContent,
  speaker: $('finaleSpeaker').textContent,
  copy: $('finaleCopy').textContent,
  fullCopy: finaleBeats[finaleBeatIndex]?.text || '',
  currentRoles: [...document.querySelectorAll('[data-finale-role].is-current')].map(item => item.dataset.finaleRole),
  interactiveRole: finaleInteractiveRole,
  canInteract: finaleStage.classList.contains('can-interact'),
  reality: finaleStage.classList.contains('is-reality'),
  threshold: finaleStage.classList.contains('is-threshold'),
  thresholdActionVisible: !$('finaleThresholdButton').classList.contains('hidden'),
  epilogueActionsVisible: !$('finaleEpilogueActions').classList.contains('hidden'),
  interactedRoles: [...document.querySelectorAll('[data-finale-role].is-interacted')].map(item => item.dataset.finaleRole),
  visibleRoles: [...document.querySelectorAll('[data-finale-role].is-present')].map(item => item.dataset.finaleRole),
  portraits: [...document.querySelectorAll('[data-finale-role]')].map(item => ({ role: item.dataset.finaleRole, src: item.querySelector('img')?.getAttribute('src') || '', alt: item.querySelector('img')?.alt || '' })),
  ensemble: finaleStage.classList.contains('is-ensemble'),
  doorOpening: finaleStage.classList.contains('is-door-opening'),
  doorOpen: finaleStage.classList.contains('is-door-open'),
  background: './assets/final-reunion-background-runtime.webp',
  music: { theme: audio.currentTheme, src: bgmPlayer.getAttribute('src'), currentTime: bgmPlayer.currentTime, trackName: activeMusicEntry()?.name || '' }
});
const finaleTestApi = { state: finaleTestSnapshot };
if (['127.0.0.1', 'localhost'].includes(location.hostname)) {
  finaleTestApi.preview = (index = 0) => {
    levelRegistry.forEach(level => completedWorlds.add(level.id));
    fragments = completedWorlds.size;
    fragmentCounter.innerHTML = `回归碎片 <b>${fragments}</b>`;
    showFinalTeaser();
    renderFinaleBeat(index);
    return finaleTestSnapshot();
  };
}
Object.defineProperty(window, '__finaleTest', { value: Object.freeze(finaleTestApi), writable: false, configurable: false });
// 仅本机验收可用：把当前正在运行的小关送入真实失败结算；按钮、援助和碎片仍走正式玩家路径。
if (['127.0.0.1', 'localhost'].includes(location.hostname)) {
  window.__localFailureAssistTest = {
    fail(mode) {
      if (mode === 'paper' && scene === 'game') showResult(false);
      else if (mode === 'fruit' && scene === 'fruit') finishFruitStage(false, '本机验收触发的受控失败。');
      else if (mode === 'merge' && scene === 'merge') finishMergeStage(false);
      else if (mode === 'bubble' && scene === 'bubble') finishBubbleStage(false);
      else if (mode === 'runner' && scene === 'runner') finishRunnerStage(false);
      else if (mode === 'ocean' && scene === 'ocean') finishOceanStage(false);
      else throw new Error(`无法从当前场景触发 ${mode} 失败结算：${scene}`);
    },
    restart(mode) {
      if (mode === 'paper') startGame(true);
      else if (mode === 'fruit') startFruitWorld(true);
      else if (mode === 'merge') startMergeWorld(true);
      else if (mode === 'bubble') startBubbleWorld(true);
      else if (mode === 'runner') startRunnerWorld(true);
      else if (mode === 'ocean') startOceanWorld(true);
    }
  };
}
updateAudioControls();
setMusicTheme('space');
updateMobileViewControls();
updateMobileViewportMetrics();

showStory(0);

// 本地只读测试接口：自动化通过真实指针事件操作，再用此接口核验状态；不提供改写游戏状态的方法。
if (['127.0.0.1', 'localhost'].includes(location.hostname)) {
  window.__paperFlightTest = { state: () => ({ scene, attempts: game.attempts, collected: game.collected, finished: game.finished, failed: game.failed, activeTargets: game.targets.filter((target) => target.active).length, plane: { x: Math.round(game.plane?.x ?? 0), y: Math.round(game.plane?.y ?? 0), vx: Number((game.plane?.vx ?? 0).toFixed(2)), vy: Number((game.plane?.vy ?? 0).toFixed(2)), flying: Boolean(game.plane?.flying) } }) };
}
