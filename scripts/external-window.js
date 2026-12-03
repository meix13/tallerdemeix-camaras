/**
 * El Taller de Meix - Ventana Externa de Cámaras (2º Monitor)
 *
 * Permite a cualquier usuario (Máster o jugador) abrir las cámaras de la partida
 * en una ventana emergente limpia para arrastrarla a un segundo monitor,
 * reutilizando los streams de LiveKit/WebRTC sin reconectar ni duplicar ancho de banda.
 */

const POPOUT_NAME = "tallerdemeix-camaras-popout";
let popoutWin = null;
let syncTimer = null;
let hideMainCameras = false;
let spotlightUserId = null;

function getLiveKitClient() {
  return game.webrtc?.client?._liveKitClient ?? null;
}

function setMainCamerasHidden(hidden) {
  hideMainCameras = Boolean(hidden);
  const el = document.getElementById("camera-views");
  if (!el) return;
  if (hideMainCameras) {
    el.dataset.tdmPrevDisplay = el.style.display || "";
    el.style.display = "none";
  } else {
    el.style.display = el.dataset.tdmPrevDisplay || "";
    delete el.dataset.tdmPrevDisplay;
  }
}

function getFallbackAvatar(user) {
  const charImg = user?.character?.img;
  if (charImg && !charImg.includes("mystery-man")) return charImg;
  return user?.avatar || "icons/svg/mystery-man.svg";
}

function getVideoStreamForUser(userId) {
  // 1. Intentar obtener directamente el track de cámara de LiveKit (excluyendo screen_share)
  const lkClient = getLiveKitClient();
  if (lkClient && typeof lkClient.getUserVideoTrack === "function") {
    const vTrack = lkClient.getUserVideoTrack(userId);
    if (vTrack?.mediaStreamTrack && vTrack.mediaStreamTrack.readyState === "live" && !vTrack.isMuted) {
      return new MediaStream([vTrack.mediaStreamTrack]);
    }
  }
  // 2. Fallback: leer el srcObject del <video> ya renderizado en #camera-views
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
  if (viewEl && (viewEl.classList.contains("speaking") || viewEl.classList.contains("do-cam-speaking"))) {
    return true;
  }
  const lkClient = getLiveKitClient();
  const participant = lkClient?.liveKitParticipants?.get(userId);
  return Boolean(participant?.isSpeaking);
}

function collectVisibleUsers() {
  const users = [];
  const seen = new Set();

  // Primero los usuarios que están en #camera-views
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

  // Si #camera-views aún no los listó, añadir los participantes conectados en LiveKit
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

function buildPopoutDocument(win) {
  const doc = win.document;
  doc.open();
  doc.write(`<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>El Taller de Meix — Cámaras</title>
  <style>
    * { box-sizing: border-box; }
    html, body {
      margin: 0; padding: 0; width: 100%; height: 100%;
      background: #0b0d12; color: #eef1f7;
      font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
      overflow: hidden;
      display: flex; flex-direction: column;
    }
    .toolbar {
      display: flex; align-items: center; justify-content: space-between;
      padding: 8px 14px; background: #131722; border-bottom: 1px solid #252d42;
      gap: 10px; flex-shrink: 0;
    }
    .toolbar .title {
      font-weight: 700; font-size: 0.92rem; display: flex; align-items: center; gap: 8px;
    }
    .toolbar .dot {
      width: 9px; height: 9px; border-radius: 50%; background: #f59e0b; box-shadow: 0 0 8px #f59e0b;
    }
    .toolbar .btns { display: flex; gap: 8px; flex-wrap: wrap; }
    .toolbar button {
      background: #1d2436; color: #eef1f7; border: 1px solid #323d59;
      border-radius: 7px; padding: 5px 11px; font-size: 0.82rem; font-weight: 600;
      cursor: pointer;
    }
    .toolbar button:hover { background: #29334d; }
    .toolbar button.active { background: #f59e0b; color: #111; border-color: #f59e0b; }
    #stage {
      flex: 1; padding: 12px; display: grid; gap: 12px;
      grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
      align-content: center; justify-items: stretch;
      overflow: hidden;
    }
    #stage.has-spotlight {
      grid-template-columns: 3fr 1fr;
      grid-auto-rows: minmax(0, 1fr);
    }
    .tile {
      position: relative; background: #151926; border: 2px solid #262f45;
      border-radius: 12px; overflow: hidden; aspect-ratio: 16 / 9;
      width: 100%; height: 100%; max-height: 100%;
      display: flex; align-items: center; justify-content: center;
      cursor: pointer; transition: border-color 0.15s, box-shadow 0.15s;
    }
    .tile.speaking {
      border-color: #f59e0b;
      box-shadow: 0 0 18px rgba(245, 158, 11, 0.45);
    }
    .tile.spotlight {
      grid-column: 1; grid-row: 1 / span 6;
      aspect-ratio: auto;
    }
    .tile video {
      width: 100%; height: 100%; object-fit: cover; display: block;
    }
    .tile img.avatar {
      width: 110px; height: 110px; border-radius: 50%; object-fit: cover;
      border: 2px solid #384463;
    }
    .tile .label {
      position: absolute; left: 10px; bottom: 10px;
      background: rgba(10, 12, 18, 0.78); backdrop-filter: blur(4px);
      padding: 4px 10px; border-radius: 999px; font-size: 0.85rem; font-weight: 600;
      display: flex; align-items: center; gap: 6px;
    }
    .tile .color-dot {
      width: 8px; height: 8px; border-radius: 50%;
    }
    .empty {
      grid-column: 1 / -1; text-align: center; color: #8c98b3; font-size: 1rem;
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <div class="title"><span class="dot"></span> El Taller de Meix — Cámaras</div>
    <div class="btns">
      <button id="btn-reset-layout" title="Volver a vista en cuadrícula">Cuadrícula</button>
      <button id="btn-hide-main" title="Oculta las cámaras en la ventana principal de Foundry">Ocultar en Foundry</button>
      <button id="btn-fullscreen" title="Pantalla completa">Pantalla completa</button>
    </div>
  </div>
  <div id="stage"></div>
</body>
</html>`);
  doc.close();

  doc.getElementById("btn-reset-layout").onclick = () => {
    spotlightUserId = null;
    syncPopoutWindow();
  };

  const btnHide = doc.getElementById("btn-hide-main");
  btnHide.classList.toggle("active", hideMainCameras);
  btnHide.onclick = () => {
    setMainCamerasHidden(!hideMainCameras);
    btnHide.classList.toggle("active", hideMainCameras);
  };

  doc.getElementById("btn-fullscreen").onclick = () => {
    if (!doc.fullscreenElement) {
      doc.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      doc.exitFullscreen?.().catch(() => {});
    }
  };
}

function syncPopoutWindow() {
  if (!popoutWin || popoutWin.closed) {
    closeExternalCamerasWindow();
    return;
  }

  const doc = popoutWin.document;
  const stage = doc.getElementById("stage");
  if (!stage) return;

  const users = collectVisibleUsers();
  if (spotlightUserId && !users.some((u) => u.id === spotlightUserId)) {
    spotlightUserId = null;
  }

  stage.classList.toggle("has-spotlight", Boolean(spotlightUserId && users.length > 1));

  if (users.length === 0) {
    stage.innerHTML = `<div class="empty">No hay cámaras conectadas todavía.</div>`;
    return;
  }

  // Ordenar: spotlight primero
  const ordered = [...users].sort((a, b) => {
    if (a.id === spotlightUserId) return -1;
    if (b.id === spotlightUserId) return 1;
    return 0;
  });

  const existingIds = new Set(ordered.map((u) => u.id));
  stage.querySelectorAll(".tile").forEach((el) => {
    if (!existingIds.has(el.dataset.userId)) el.remove();
  });
  stage.querySelector(".empty")?.remove();

  for (const user of ordered) {
    let tile = stage.querySelector(`.tile[data-user-id="${user.id}"]`);
    if (!tile) {
      tile = doc.createElement("div");
      tile.className = "tile";
      tile.dataset.userId = user.id;
      tile.title = "Haz clic para destacar / quitar destacado";
      tile.onclick = () => {
        spotlightUserId = spotlightUserId === user.id ? null : user.id;
        syncPopoutWindow();
      };
      tile.innerHTML = `
        <video autoplay playsinline muted style="display:none;"></video>
        <img class="avatar" src="" alt="" style="display:none;" />
        <div class="label"><span class="color-dot"></span><span class="name"></span></div>
      `;
      stage.appendChild(tile);
    }

    tile.classList.toggle("spotlight", user.id === spotlightUserId && ordered.length > 1);
    tile.classList.toggle("speaking", isUserSpeakingNow(user.id));

    const labelName = tile.querySelector(".name");
    if (labelName) labelName.textContent = user.name;
    const dot = tile.querySelector(".color-dot");
    if (dot) dot.style.background = user.color?.css || user.color || "#f59e0b";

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
    "width=1280,height=720,menubar=no,toolbar=no,location=no,status=no,resizable=yes"
  );

  if (!popoutWin) {
    ui.notifications?.warn("El navegador bloqueó la ventana emergente de cámaras. Permite popups para este sitio.");
    return null;
  }

  buildPopoutDocument(popoutWin);
  syncPopoutWindow();

  popoutWin.addEventListener("beforeunload", () => {
    closeExternalCamerasWindow(false);
  });

  if (syncTimer) clearInterval(syncTimer);
  syncTimer = setInterval(syncPopoutWindow, 600);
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
  spotlightUserId = null;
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
