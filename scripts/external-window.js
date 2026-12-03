/**
 * El Taller de Meix - Ventana Externa de Cámaras (2º Monitor)
 *
 * Estética idéntica al Modo Conversación (Polaroid envejecida con celo, fuente Kalam
 * y halo de voz en el color del jugador).
 *
 * Permite a cualquier usuario (Máster o jugador):
 *  - Sacar las cámaras a una ventana independiente para llevarla a un segundo monitor
 *    reutilizando los streams de LiveKit/WebRTC sin reconectar ni duplicar tráfico.
 *  - Destacar localmente a 1 o 2 personas (clic o Ctrl+clic) SOLO para sí mismo,
 *    sin afectar al resto de la mesa.
 *  - Alternar proporción 4:3 / 16:9, Pantalla Completa y Ocultar cámaras en Foundry.
 */

const POPOUT_NAME = "tallerdemeix-camaras-popout";
const TILTS = [-1.4, 1.15, -0.85, 1.45, -1.1, 0.9, -1.3, 1.25];

let popoutWin = null;
let syncTimer = null;
let hideMainCameras = false;
let pinnedUserIds = []; // Destacado 100% local (hasta 2 personas)
let aspectRatio = "4 / 3";

function getLiveKitClient() {
  return game.webrtc?.client?._liveKitClient ?? null;
}

function getUserTilt(userId) {
  let hash = 0;
  for (let i = 0; i < userId.length; i++) {
    hash = (hash * 31 + userId.charCodeAt(i)) | 0;
  }
  return TILTS[Math.abs(hash) % TILTS.length];
}

function setMainCamerasHidden(hidden) {
  hideMainCameras = Boolean(hidden);
  document.body.classList.toggle("tdm-ext-cams-hidden", hideMainCameras);
  if (popoutWin && !popoutWin.closed) {
    const btnHide = popoutWin.document.getElementById("btn-hide-main");
    if (btnHide) {
      btnHide.classList.toggle("active", hideMainCameras);
      btnHide.textContent = hideMainCameras ? "Mostrar en Foundry" : "Ocultar en Foundry";
    }
  }
}

function getFallbackAvatar(user) {
  const charImg = user?.character?.img;
  if (charImg && !charImg.includes("mystery-man")) return charImg;
  return user?.avatar || "icons/svg/mystery-man.svg";
}

function getVideoStreamForUser(userId) {
  const lkClient = getLiveKitClient();
  if (lkClient && typeof lkClient.getUserVideoTrack === "function") {
    const vTrack = lkClient.getUserVideoTrack(userId);
    if (vTrack?.mediaStreamTrack && vTrack.mediaStreamTrack.readyState === "live" && !vTrack.isMuted) {
      return new MediaStream([vTrack.mediaStreamTrack]);
    }
  }
  const mainVideo = document.querySelector(`#camera-views .camera-view[data-user="${userId}"] video`);
  if (mainVideo?.srcObject instanceof MediaStream) {
    const liveVideoTracks = mainVideo.srcObject.getVideoTracks().filter((t) => t.readyState === "live" && t.enabled);
    if (liveVideoTracks.length > 0) {
      return new MediaStream(liveVideoTracks);
    }
  }
  return null;
}

function isUserIsolatedInPrivateRoom(userId) {
  const viewEl = document.querySelector(`#camera-views .camera-view[data-user="${userId}"]`);
  return Boolean(viewEl?.classList.contains("do-cam-private-isolated"));
}

function isUserSpeakingNow(userId) {
  const viewEl = document.querySelector(`#camera-views .camera-view[data-user="${userId}"]`);
  if (
    viewEl &&
    (viewEl.classList.contains("speaking") ||
      viewEl.classList.contains("do-is-speaking") ||
      viewEl.classList.contains("do-cam-speaking"))
  ) {
    return true;
  }
  const lkClient = getLiveKitClient();
  const participant = lkClient?.liveKitParticipants?.get(userId);
  return Boolean(participant?.isSpeaking);
}

function collectVisibleUsers() {
  const users = [];
  const seen = new Set();

  document.querySelectorAll("#camera-views .camera-view[data-user]").forEach((el) => {
    const uid = el.dataset.user;
    if (!uid || seen.has(uid)) return;
    if (isUserIsolatedInPrivateRoom(uid)) return;
    const u = game.users?.get(uid);
    if (u) {
      seen.add(uid);
      users.push(u);
    }
  });

  const lkClient = getLiveKitClient();
  if (lkClient?.liveKitParticipants) {
    for (const uid of lkClient.liveKitParticipants.keys()) {
      if (seen.has(uid) || isUserIsolatedInPrivateRoom(uid)) continue;
      const u = game.users?.get(uid);
      if (u) {
        seen.add(uid);
        users.push(u);
      }
    }
  }

  return users;
}

function togglePinUser(userId, additive = false) {
  if (!userId) return;
  if (additive) {
    if (pinnedUserIds.includes(userId)) {
      pinnedUserIds = pinnedUserIds.filter((id) => id !== userId);
    } else {
      if (pinnedUserIds.length >= 2) pinnedUserIds.shift();
      pinnedUserIds.push(userId);
    }
  } else {
    if (pinnedUserIds.length === 1 && pinnedUserIds[0] === userId) {
      pinnedUserIds = [];
    } else {
      pinnedUserIds = [userId];
    }
  }
  syncPopoutWindow();
}

function buildPopoutDocument(win) {
  const doc = win.document;
  doc.open();
  doc.write(`<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>El Taller de Meix — Cámaras</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Kalam:wght@400;700&display=swap" rel="stylesheet" />
  <style>
    * { box-sizing: border-box; }
    html, body {
      margin: 0; padding: 0; width: 100%; height: 100%;
      background:
        radial-gradient(circle at 50% 35%, rgba(28, 36, 56, 0.72) 0%, rgba(7, 10, 18, 0.96) 72%),
        #070a12;
      color: #eef1f7;
      font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
      overflow: hidden;
      display: flex; flex-direction: column;
    }

    .toolbar {
      display: flex; align-items: center; justify-content: space-between;
      padding: 8px 16px;
      background: rgba(9, 13, 24, 0.92);
      border-bottom: 1px solid #1e293b;
      gap: 10px; flex-shrink: 0; z-index: 30;
    }
    .toolbar .title {
      font-weight: 700; font-size: 0.92rem; display: flex; align-items: center; gap: 8px;
      color: #e2e8f0;
    }
    .toolbar .dot {
      width: 9px; height: 9px; border-radius: 50%; background: #f59e0b; box-shadow: 0 0 8px #f59e0b;
    }
    .toolbar .hint {
      font-size: 0.78rem; color: #94a3b8; font-weight: 400; margin-left: 6px;
    }
    .toolbar .btns { display: flex; gap: 8px; flex-wrap: wrap; }
    .toolbar button {
      background: #172033; color: #e2e8f0; border: 1px solid #2c3a57;
      border-radius: 7px; padding: 5px 11px; font-size: 0.8rem; font-weight: 600;
      cursor: pointer; transition: background 0.15s, border-color 0.15s;
    }
    .toolbar button:hover { background: #23304c; border-color: #38bdf8; }
    .toolbar button.active { background: #f59e0b; color: #111; border-color: #f59e0b; }

    /* Escenario principal */
    #stage-wrap {
      flex: 1; min-height: 0; padding: 20px 22px 18px;
      display: flex; flex-direction: column; gap: 18px;
      overflow-y: auto; overflow-x: hidden;
      scrollbar-width: thin;
      scrollbar-color: #38bdf8 rgba(15, 23, 42, 0.4);
    }

    /* Modo Cuadrícula */
    #grid-area {
      flex: 1; min-height: 0;
      display: flex; flex-wrap: wrap;
      justify-content: center; align-items: center; align-content: center;
      gap: 22px;
    }

    /* Modo Destacar (1 o 2 protagonistas arriba + tira de miniaturas abajo) */
    #stage-wrap.is-spotlight #grid-area {
      display: none;
    }
    #spotlight-main {
      display: none;
      flex: 1; min-height: 0;
      justify-content: center; align-items: center;
      gap: 24px;
    }
    #spotlight-strip {
      display: none;
      flex: 0 0 auto;
      justify-content: center; align-items: center; flex-wrap: wrap;
      gap: 16px;
      padding-top: 4px;
    }
    #stage-wrap.is-spotlight #spotlight-main,
    #stage-wrap.is-spotlight #spotlight-strip {
      display: flex;
    }

    /* Tarjeta Polaroid envejecida (misma estética que camaras-conversacion.css) */
    .polaroid {
      position: relative;
      padding: 11px 11px 50px 11px;
      border-radius: 3px;
      background-color: #dcd0b4;
      background-image:
        url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.8' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='180' height='180' filter='url(%23n)' opacity='0.11'/%3E%3C/svg%3E"),
        radial-gradient(circle at 12% 14%, rgba(92, 68, 42, 0.22) 0%, transparent 34%),
        radial-gradient(circle at 88% 86%, rgba(74, 53, 32, 0.28) 0%, transparent 38%),
        radial-gradient(circle at 76% 18%, rgba(110, 84, 52, 0.14) 0%, transparent 25%),
        radial-gradient(circle at 22% 92%, rgba(65, 45, 25, 0.22) 0%, transparent 30%),
        linear-gradient(155deg, #ebe2cb 0%, #ded2b5 48%, #c9b997 100%);
      box-shadow:
        0 16px 34px rgba(0, 0, 0, 0.85),
        0 3px 8px rgba(0, 0, 0, 0.55),
        inset 0 0 18px rgba(68, 48, 24, 0.34),
        inset 0 0 0 1px rgba(90, 70, 46, 0.45);
      aspect-ratio: var(--cam-aspect, 4 / 3);
      transform: rotate(var(--tilt, 0deg));
      transition: transform 0.22s ease, box-shadow 0.22s ease, width 0.25s ease, height 0.25s ease;
      cursor: pointer;
      user-select: none;
    }

    /* Celo envejecido arriba en el centro */
    .polaroid::before {
      content: "";
      position: absolute;
      top: -10px; left: 50%;
      width: 68px; height: 19px;
      transform: translateX(-50%) rotate(-1.8deg);
      background: linear-gradient(90deg, rgba(226, 214, 182, 0.42), rgba(242, 232, 204, 0.68) 50%, rgba(218, 204, 170, 0.44));
      border-left: 1px dashed rgba(95, 78, 52, 0.35);
      border-right: 1px dashed rgba(95, 78, 52, 0.35);
      box-shadow: 0 2px 5px rgba(0, 0, 0, 0.35);
      pointer-events: none;
      z-index: 20;
    }

    .polaroid::after {
      content: "";
      position: absolute; inset: 0;
      border-radius: 3px;
      border: 1px solid rgba(58, 42, 24, 0.35);
      pointer-events: none;
      transition: border-color 0.2s ease, box-shadow 0.2s ease;
    }

    .polaroid:hover {
      transform: rotate(calc(var(--tilt, 0deg) * 0.4)) translateY(-3px);
      z-index: 6;
    }

    .polaroid.speaking {
      box-shadow:
        0 18px 42px rgba(0, 0, 0, 0.92),
        0 0 26px var(--player-color, rgba(56, 189, 248, 0.72)),
        inset 0 0 18px rgba(68, 48, 24, 0.28);
      transform: rotate(calc(var(--tilt, 0deg) * 0.3)) translateY(-3px);
    }
    .polaroid.speaking::after {
      border: 3px solid var(--player-color, #38bdf8);
      box-shadow: 0 0 12px var(--player-color, rgba(56, 189, 248, 0.5));
    }

    /* Tamaños adaptativos */
    #grid-area .polaroid {
      height: var(--grid-card-h, 300px);
      max-width: 92vw;
    }
    #spotlight-main .polaroid {
      height: var(--spot-main-h, 58vh);
      max-width: var(--spot-main-maxw, 82vw);
    }
    #spotlight-strip .polaroid {
      height: 165px;
      padding: 7px 7px 34px 7px;
    }
    #spotlight-strip .polaroid::before {
      width: 44px; height: 13px; top: -7px;
    }
    #spotlight-strip .polaroid .bottom-name {
      height: 30px; font-size: 0.95rem;
    }

    /* Hueco de vídeo/retrato */
    .video-frame {
      width: 100%; height: 100%;
      position: relative; overflow: hidden;
      border-radius: 2px; background: #080b12;
      box-shadow: inset 0 2px 8px rgba(0, 0, 0, 0.85), 0 0 0 1px rgba(45, 34, 22, 0.5);
    }
    .video-frame video,
    .video-frame img.avatar {
      position: absolute; inset: 0;
      width: 100%; height: 100%;
      object-fit: cover; display: block;
    }

    /* Botón rápido de destacar (+2º protagonista) al pasar el ratón */
    .pin-badge {
      position: absolute; top: 8px; right: 8px; z-index: 15;
      background: rgba(9, 13, 24, 0.82); color: #f8fafc;
      border: 1px solid rgba(255, 255, 255, 0.22);
      border-radius: 999px; padding: 3px 9px;
      font-size: 0.72rem; font-weight: 700;
      opacity: 0; transition: opacity 0.15s;
    }
    .polaroid:hover .pin-badge,
    .polaroid.is-pinned .pin-badge {
      opacity: 1;
    }
    .polaroid.is-pinned .pin-badge {
      background: #f59e0b; color: #111; border-color: #f59e0b;
    }

    /* Banda inferior Polaroid con nombre en fuente Kalam */
    .bottom-name {
      position: absolute; left: 11px; right: 11px; bottom: 3px;
      height: 44px;
      display: flex; align-items: center; justify-content: center; gap: 7px;
      font-family: "Kalam", cursive, sans-serif;
      font-weight: 700; font-size: 1.25rem;
      color: #241b12;
      text-shadow: 0 1px 0 rgba(255, 255, 255, 0.35);
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    .bottom-name .color-dot {
      width: 9px; height: 9px; border-radius: 50%; flex-shrink: 0;
      border: 1px solid rgba(0, 0, 0, 0.35);
    }

    .empty {
      text-align: center; color: #94a3b8; font-size: 1rem; margin: auto;
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <div class="title">
      <span class="dot"></span>
      <span>El Taller de Meix — Cámaras</span>
      <span class="hint">Clic en una foto para destacar (solo para ti) · Ctrl+Clic para 2 personas</span>
    </div>
    <div class="btns">
      <button id="btn-grid" title="Volver a vista en cuadrícula">Cuadrícula</button>
      <button id="btn-aspect" title="Alternar proporción 4:3 / 16:9">4:3</button>
      <button id="btn-hide-main" title="Oculta las cámaras en la ventana principal de Foundry">Ocultar en Foundry</button>
      <button id="btn-fullscreen" title="Pantalla completa">Pantalla completa</button>
    </div>
  </div>
  <div id="stage-wrap">
    <div id="grid-area"></div>
    <div id="spotlight-main"></div>
    <div id="spotlight-strip"></div>
  </div>
</body>
</html>`);
  doc.close();

  doc.getElementById("btn-grid").onclick = () => {
    pinnedUserIds = [];
    syncPopoutWindow();
  };

  const btnAspect = doc.getElementById("btn-aspect");
  btnAspect.onclick = () => {
    aspectRatio = aspectRatio === "4 / 3" ? "16 / 9" : "4 / 3";
    btnAspect.textContent = aspectRatio === "4 / 3" ? "4:3" : "16:9";
    syncPopoutWindow();
  };

  const btnHide = doc.getElementById("btn-hide-main");
  btnHide.classList.toggle("active", hideMainCameras);
  btnHide.textContent = hideMainCameras ? "Mostrar en Foundry" : "Ocultar en Foundry";
  btnHide.onclick = () => {
    setMainCamerasHidden(!hideMainCameras);
  };

  doc.getElementById("btn-fullscreen").onclick = () => {
    if (!doc.fullscreenElement) {
      doc.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      doc.exitFullscreen?.().catch(() => {});
    }
  };

  win.addEventListener("resize", () => syncPopoutWindow());
}

function createOrUpdatePolaroid(doc, existingMap, user, isPinned) {
  let tile = existingMap.get(user.id);
  if (!tile) {
    tile = doc.createElement("div");
    tile.className = "polaroid";
    tile.dataset.userId = user.id;
    tile.style.setProperty("--tilt", `${getUserTilt(user.id)}deg`);
    tile.innerHTML = `
      <div class="video-frame">
        <video autoplay playsinline muted style="display:none;"></video>
        <img class="avatar" src="" alt="" style="display:none;" />
        <span class="pin-badge">Destacar</span>
      </div>
      <div class="bottom-name">
        <span class="color-dot"></span>
        <span class="name-text"></span>
      </div>
    `;
    tile.onclick = (ev) => {
      ev.preventDefault();
      togglePinUser(user.id, Boolean(ev.ctrlKey || ev.shiftKey));
    };
  }

  const playerColor = user.color?.css || user.color || "#38bdf8";
  tile.style.setProperty("--player-color", playerColor);
  tile.style.setProperty("--cam-aspect", aspectRatio);
  tile.classList.toggle("is-pinned", isPinned);
  tile.classList.toggle("speaking", isUserSpeakingNow(user.id));

  const badge = tile.querySelector(".pin-badge");
  if (badge) badge.textContent = isPinned ? "★ Destacado" : "Destacar";

  const nameText = tile.querySelector(".name-text");
  if (nameText) nameText.textContent = user.name;
  const dot = tile.querySelector(".color-dot");
  if (dot) dot.style.background = playerColor;

  const videoEl = tile.querySelector("video");
  const imgEl = tile.querySelector("img.avatar");
  const stream = getVideoStreamForUser(user.id);

  if (stream) {
    const nextTrackId = stream.getVideoTracks()[0]?.id || "";
    if (videoEl.dataset.trackId !== nextTrackId) {
      videoEl.srcObject = stream;
      videoEl.dataset.trackId = nextTrackId;
      videoEl.play?.().catch(() => {});
    }
    videoEl.style.display = "block";
    imgEl.style.display = "none";
  } else {
    if (videoEl.srcObject) {
      videoEl.srcObject = null;
      videoEl.dataset.trackId = "";
    }
    videoEl.style.display = "none";
    const avatarSrc = getFallbackAvatar(user);
    if (imgEl.getAttribute("src") !== avatarSrc) {
      imgEl.src = avatarSrc;
    }
    imgEl.style.display = "block";
  }

  return tile;
}

function syncPopoutWindow() {
  if (!popoutWin || popoutWin.closed) {
    closeExternalCamerasWindow(false);
    return;
  }

  const doc = popoutWin.document;
  const wrap = doc.getElementById("stage-wrap");
  const gridArea = doc.getElementById("grid-area");
  const spotMain = doc.getElementById("spotlight-main");
  const spotStrip = doc.getElementById("spotlight-strip");
  if (!wrap || !gridArea || !spotMain || !spotStrip) return;

  const users = collectVisibleUsers();
  const validIds = new Set(users.map((u) => u.id));
  pinnedUserIds = pinnedUserIds.filter((id) => validIds.has(id));

  const isSpotlight = pinnedUserIds.length > 0 && users.length > 1;
  wrap.classList.toggle("is-spotlight", isSpotlight);

  const btnGrid = doc.getElementById("btn-grid");
  if (btnGrid) btnGrid.classList.toggle("active", !isSpotlight);

  // Recoger tiles existentes para moverlos sin recrear los <video>
  const existingMap = new Map();
  wrap.querySelectorAll(".polaroid[data-user-id]").forEach((el) => {
    const uid = el.dataset.userId;
    if (validIds.has(uid)) {
      existingMap.set(uid, el);
    } else {
      el.remove();
    }
  });
  gridArea.querySelector(".empty")?.remove();

  if (users.length === 0) {
    gridArea.innerHTML = `<div class="empty">No hay cámaras conectadas todavía.</div>`;
    return;
  }

  // Calcular altura óptima para cuadrícula según nº de cámaras y tamaño de ventana
  const availW = Math.max(320, wrap.clientWidth - 48);
  const availH = Math.max(240, wrap.clientHeight - 48);
  const ratio = aspectRatio === "16 / 9" ? 16 / 9 : 4 / 3;

  if (!isSpotlight) {
    let bestH = 180;
    const count = users.length;
    for (let cols = 1; cols <= count; cols++) {
      const rows = Math.ceil(count / cols);
      const maxHByW = ((availW - (cols - 1) * 22) / cols) / ratio;
      const maxHByH = (availH - (rows - 1) * 22) / rows;
      const h = Math.floor(Math.min(maxHByW, maxHByH));
      if (h > bestH) bestH = h;
    }
    gridArea.style.setProperty("--grid-card-h", `${Math.max(150, Math.min(bestH, availH))}px`);

    for (const user of users) {
      const tile = createOrUpdatePolaroid(doc, existingMap, user, false);
      if (tile.parentElement !== gridArea) gridArea.appendChild(tile);
    }
  } else {
    const pinnedCount = pinnedUserIds.length;
    const mainAvailH = Math.max(220, availH - 195);
    const maxHByW = ((availW - (pinnedCount - 1) * 24) / pinnedCount) / ratio;
    const mainH = Math.floor(Math.min(mainAvailH, maxHByW));
    spotMain.style.setProperty("--spot-main-h", `${Math.max(200, mainH)}px`);
    spotMain.style.setProperty("--spot-main-maxw", pinnedCount === 2 ? "46vw" : "86vw");

    const pinnedUsers = pinnedUserIds.map((id) => users.find((u) => u.id === id)).filter(Boolean);
    const otherUsers = users.filter((u) => !pinnedUserIds.includes(u.id));

    for (const user of pinnedUsers) {
      const tile = createOrUpdatePolaroid(doc, existingMap, user, true);
      if (tile.parentElement !== spotMain) spotMain.appendChild(tile);
    }
    for (const user of otherUsers) {
      const tile = createOrUpdatePolaroid(doc, existingMap, user, false);
      if (tile.parentElement !== spotStrip) spotStrip.appendChild(tile);
    }
  }
}

export function openExternalCamerasWindow() {
  if (popoutWin && !popoutWin.closed) {
    popoutWin.focus();
    syncPopoutWindow();
    return popoutWin;
  }

  popoutWin = window.open(
    "",
    POPOUT_NAME,
    "width=1280,height=760,menubar=no,toolbar=no,location=no,status=no,resizable=yes"
  );

  if (!popoutWin) {
    ui.notifications?.warn("El navegador bloqueó la ventana emergente de cámaras. Permite popups para este sitio.");
    return null;
  }

  buildPopoutDocument(popoutWin);
  // Al sacar las cámaras a ventana externa, ocultamos automáticamente la barra de Foundry para dar más espacio al tablero
  setMainCamerasHidden(true);
  syncPopoutWindow();

  popoutWin.addEventListener("beforeunload", () => {
    closeExternalCamerasWindow(false);
  });

  if (syncTimer) clearInterval(syncTimer);
  syncTimer = setInterval(syncPopoutWindow, 500);
  return popoutWin;
}

export function closeExternalCamerasWindow(closeWindow = true) {
  if (syncTimer) {
    clearInterval(syncTimer);
    syncTimer = null;
  }
  if (hideMainCameras) {
    setMainCamerasHidden(false);
  }
  if (closeWindow && popoutWin && !popoutWin.closed) {
    try {
      popoutWin.close();
    } catch {
      // ignore
    }
  }
  popoutWin = null;
  pinnedUserIds = [];
}

function injectPopoutButton() {
  const camViews = document.getElementById("camera-views");
  if (!camViews) return;
  if (camViews.querySelector(".tdm-popout-cam-btn")) return;

  const controls =
    camViews.querySelector(".camera-controls") ||
    camViews.querySelector(".control-bar") ||
    camViews;

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "tdm-popout-cam-btn";
  btn.title = "Sacar cámaras a ventana externa (2º monitor)";
  btn.innerHTML = `<i class="fa-solid fa-up-right-from-square"></i>`;
  btn.style.cssText =
    "position:relative;z-index:20;margin:4px;padding:5px 8px;border-radius:6px;border:1px solid rgba(245,158,11,0.55);background:rgba(15,18,28,0.88);color:#fcd34d;cursor:pointer;";
  btn.onclick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    openExternalCamerasWindow();
  };
  controls.prepend(btn);
}

Hooks.on("renderCameraViews", () => {
  injectPopoutButton();
  if (popoutWin && !popoutWin.closed) syncPopoutWindow();
});

Hooks.on("getSceneControlButtons", (controls) => {
  const toolData = {
    name: "tallerdemeix-camaras-popout",
    title: "Abrir Cámaras en Ventana Externa (2º Monitor)",
    icon: "fa-solid fa-up-right-from-square",
    visible: true,
    button: true,
    onClick: () => openExternalCamerasWindow(),
    onChange: () => openExternalCamerasWindow()
  };

  if (Array.isArray(controls)) {
    const tokenControl = controls.find((c) => c.name === "token" || c.name === "tokens");
    if (tokenControl && Array.isArray(tokenControl.tools)) {
      tokenControl.tools.push(toolData);
    }
  } else if (controls && typeof controls === "object") {
    const tokenControl = controls.tokens || controls.token;
    if (tokenControl && tokenControl.tools) {
      if (Array.isArray(tokenControl.tools)) {
        tokenControl.tools.push(toolData);
      } else {
        tokenControl.tools["tallerdemeix-camaras-popout"] = toolData;
      }
    }
  }
});

Hooks.once("ready", () => {
  injectPopoutButton();
  if (window.TallerDeMeixCamaras) {
    window.TallerDeMeixCamaras.openExternalWindow = openExternalCamerasWindow;
    window.TallerDeMeixCamaras.closeExternalWindow = closeExternalCamerasWindow;
  }
  window.addEventListener("beforeunload", () => closeExternalCamerasWindow(true));
});
