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

import { t } from "./i18n.js";
import {
  CAM_MODULE_ID,
  buildFrameShadowCss,
  buildTextShadowCss,
  getCharacterPortraitForUser,
  getEffectiveThemeForUser,
  getExternalCameraDisplayName,
  getFontStack,
  getUserCustomTheme,
  getWorldTheme
} from "./themes.js";

const POPOUT_NAME = "tallerdemeix-camaras-popout";
const STORAGE_ORDER_KEY = "tdm-cam-ext-user-order";
const STORAGE_FREE_KEY = "tdm-cam-ext-free-layouts";
const TILTS = [-1.4, 1.15, -0.85, 1.45, -1.1, 0.9, -1.3, 1.25];

let popoutWin = null;
let syncTimer = null;
let hideMainCameras = false;
let pinnedUserIds = []; // Destacado 100% local (hasta 2 personas)
let aspectRatio = "4 / 3";
let freeCanvasMode = false;
let freeTopZ = 20;
let dragSourceUserId = null;

function loadStoredOrder() {
  try {
    const arr = JSON.parse(localStorage.getItem(STORAGE_ORDER_KEY) || "[]");
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function saveStoredOrder(ids) {
  try {
    localStorage.setItem(STORAGE_ORDER_KEY, JSON.stringify(ids));
  } catch {
    // ignore
  }
}

function loadFreeLayouts() {
  try {
    const obj = JSON.parse(localStorage.getItem(STORAGE_FREE_KEY) || "{}");
    return obj && typeof obj === "object" ? obj : {};
  } catch {
    return {};
  }
}

function saveFreeLayouts(obj) {
  try {
    localStorage.setItem(STORAGE_FREE_KEY, JSON.stringify(obj));
  } catch {
    // ignore
  }
}

function sortUsersByStoredOrder(users) {
  const order = loadStoredOrder();
  if (!order.length) return users;
  const idxMap = new Map(order.map((id, i) => [id, i]));
  return [...users].sort((a, b) => {
    const ia = idxMap.has(a.id) ? idxMap.get(a.id) : 9999;
    const ib = idxMap.has(b.id) ? idxMap.get(b.id) : 9999;
    return ia - ib;
  });
}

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
      btnHide.textContent = hideMainCameras ? t("TDM_CAM.ExtShowFoundry") : t("TDM_CAM.ExtHideFoundry");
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

function isSpectatorUser(uid) {
  if (!uid) return false;
  const u = game.users?.get(uid);
  if (u?.getFlag?.("tallerdemeix-livekit", "spectatorMode")) return true;
  if (uid === game.user?.id) {
    try {
      if (game.settings.get("tallerdemeix-livekit", "spectatorMode")) return true;
    } catch {
      // ignore
    }
  }
  return false;
}

function collectVisibleUsers() {
  const users = [];
  const seen = new Set();

  document.querySelectorAll("#camera-views .camera-view[data-user]").forEach((el) => {
    const uid = el.dataset.user;
    if (!uid || seen.has(uid)) return;
    if (el.classList.contains("tdm-lk-spectator-hidden") || isSpectatorUser(uid)) return;
    if (isUserIsolatedInPrivateRoom(uid)) return;
    const u = game.users?.get(uid) || window.TallerDeMeixCamaras?.getMockUser?.(uid);
    if (u) {
      seen.add(uid);
      users.push(u);
    }
  });

  const lkClient = getLiveKitClient();
  if (lkClient?.liveKitParticipants) {
    for (const uid of lkClient.liveKitParticipants.keys()) {
      if (seen.has(uid) || isSpectatorUser(uid) || isUserIsolatedInPrivateRoom(uid)) continue;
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
  <link rel="stylesheet" href="${window.location.origin}/modules/${CAM_MODULE_ID}/styles/themes-base.css" />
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

    /* Píldora flotante de volumen al pasar el ratón (solo otros jugadores) */
    .ext-vol-pill {
      position: absolute; top: 8px; left: 8px; z-index: 26;
      display: flex; align-items: center; gap: 6px;
      padding: 4px 9px;
      background: rgba(11, 13, 22, 0.88);
      border: 1px solid rgba(240, 171, 103, 0.55);
      border-radius: 999px;
      box-shadow: 0 4px 14px rgba(0, 0, 0, 0.65);
      opacity: 0; pointer-events: none;
      transition: opacity 0.16s ease;
    }
    .polaroid:hover .ext-vol-pill,
    .ext-vol-pill:focus-within,
    .ext-vol-pill.is-muted {
      opacity: 1; pointer-events: auto;
    }
    .ext-vol-btn {
      background: none; border: none; color: #f5d7a3;
      cursor: pointer; padding: 0; font-size: 13px; line-height: 1;
      display: inline-flex; align-items: center; justify-content: center;
      width: 18px; height: 18px; flex-shrink: 0;
    }
    .ext-vol-btn:hover { color: #fff; }
    .ext-vol-pill.is-muted .ext-vol-btn { color: #f87171; }
    .ext-vol-range {
      width: 88px; height: 6px; cursor: pointer;
      accent-color: #f0ab67; margin: 0;
    }
    .ext-vol-pct {
      font-size: 10.5px; font-weight: 700; color: #e2e8f0;
      min-width: 28px; text-align: right; font-variant-numeric: tabular-nums;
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

    /* ---------- Temas Fantasía, Sci-Fi, Confidencial, VHS, Credencial y Personalizado en Ventana Externa ---------- */
    .polaroid[data-theme="fantasy"],
    .polaroid[data-theme="scifi"],
    .polaroid[data-theme="confidencial"],
    .polaroid[data-theme="camara"],
    .polaroid[data-theme="credencial"],
    .polaroid[data-theme="danger"],
    .polaroid[data-theme="limpio"],
    .polaroid[data-theme="claqueta"],
    .polaroid[data-theme="custom"] {
      padding: 0 !important;
      background: #120e18 !important;
      border-radius: 8px !important;
      transform: none !important;
      overflow: hidden !important;
    }
    .polaroid[data-theme="confidencial"],
    .polaroid[data-theme="credencial"],
    .polaroid[data-theme="danger"],
    .polaroid[data-theme="claqueta"] {
      background: transparent !important;
      box-shadow: none !important;
      overflow: visible !important;
      filter: drop-shadow(0 10px 22px rgba(0, 0, 0, 0.72));
    }
    .polaroid[data-theme="fantasy"]::before,
    .polaroid[data-theme="scifi"]::before,
    .polaroid[data-theme="confidencial"]::before,
    .polaroid[data-theme="camara"]::before,
    .polaroid[data-theme="credencial"]::before,
    .polaroid[data-theme="danger"]::before,
    .polaroid[data-theme="limpio"]::before,
    .polaroid[data-theme="claqueta"]::before,
    .polaroid[data-theme="custom"]::before,
    .polaroid[data-theme="fantasy"]::after,
    .polaroid[data-theme="scifi"]::after,
    .polaroid[data-theme="confidencial"]::after,
    .polaroid[data-theme="camara"]::after,
    .polaroid[data-theme="credencial"]::after,
    .polaroid[data-theme="danger"]::after,
    .polaroid[data-theme="limpio"]::after,
    .polaroid[data-theme="claqueta"]::after,
    .polaroid[data-theme="custom"]::after {
      display: none !important;
    }
    .polaroid[data-theme="fantasy"] .video-frame,
    .polaroid[data-theme="scifi"] .video-frame,
    .polaroid[data-theme="confidencial"] .video-frame,
    .polaroid[data-theme="camara"] .video-frame,
    .polaroid[data-theme="credencial"] .video-frame,
    .polaroid[data-theme="danger"] .video-frame,
    .polaroid[data-theme="limpio"] .video-frame,
    .polaroid[data-theme="claqueta"] .video-frame,
    .polaroid[data-theme="custom"] .video-frame {
      border-radius: 8px;
      box-shadow: none;
    }
    .polaroid[data-theme="confidencial"] .video-frame {
      position: absolute !important;
      top: 15% !important; left: 7.5% !important;
      width: 85% !important; height: 67% !important;
      border-radius: 3px;
    }
    .polaroid[data-theme="camara"] .video-frame {
      position: absolute !important;
      top: 4.5% !important; left: 3.5% !important;
      width: 93% !important; height: 80% !important;
      border-radius: 6px;
    }
    .polaroid[data-theme="credencial"] .video-frame {
      position: absolute !important;
      top: 13% !important; left: 8.5% !important;
      width: 83% !important; height: 70% !important;
      border-radius: 4px;
    }
    .polaroid[data-theme="danger"] .video-frame {
      position: absolute !important;
      top: 13.5% !important; left: 8.5% !important;
      width: 83% !important; height: 70% !important;
      border-radius: 3px;
    }
    .polaroid[data-theme="limpio"] .video-frame {
      position: absolute !important;
      top: 4.8% !important; left: 3.5% !important;
      width: 93% !important; height: 79.5% !important;
      border-radius: 2px;
    }
    .polaroid[data-theme="claqueta"] .video-frame {
      position: absolute !important;
      top: 17.2% !important; left: 7.5% !important;
      width: 85% !important; height: 65.8% !important;
      border-radius: 2px;
    }
    .polaroid[data-theme="fantasy"] .bottom-name,
    .polaroid[data-theme="scifi"] .bottom-name,
    .polaroid[data-theme="confidencial"] .bottom-name,
    .polaroid[data-theme="camara"] .bottom-name,
    .polaroid[data-theme="credencial"] .bottom-name,
    .polaroid[data-theme="danger"] .bottom-name,
    .polaroid[data-theme="limpio"] .bottom-name,
    .polaroid[data-theme="claqueta"] .bottom-name,
    .polaroid[data-theme="custom"] .bottom-name {
      left: 12px; right: 12px; bottom: 10px;
      height: auto;
      z-index: 12;
      pointer-events: none;
    }
    .polaroid[data-theme="confidencial"] .bottom-name {
      left: 34%; right: 19%; bottom: 4.5%; height: 14%;
      justify-content: flex-start !important;
    }
    .polaroid[data-theme="camara"] .bottom-name {
      left: 32%; right: 12%; bottom: 3.6%; height: 9.8%;
      justify-content: flex-start !important;
      text-transform: uppercase;
    }
    .polaroid[data-theme="credencial"] .bottom-name {
      left: 30%; right: 6%; bottom: 4.5%; height: 10%;
      justify-content: flex-start !important;
      text-transform: uppercase;
    }
    .polaroid[data-theme="danger"] .bottom-name {
      left: 41%; right: 11%; bottom: 4.2%; height: 11.5%;
      justify-content: flex-start !important;
      text-transform: uppercase;
    }
    .polaroid[data-theme="limpio"] .bottom-name {
      left: 7%; right: 7%; bottom: 4.2%; height: 10.5%;
      justify-content: center !important;
    }
    .polaroid[data-theme="claqueta"] .bottom-name {
      left: 26%; right: 5%; bottom: 4.5%; height: 10.5%;
      justify-content: flex-start !important;
    }
    .polaroid[data-theme="fantasy"] .bottom-name .color-dot,
    .polaroid[data-theme="scifi"] .bottom-name .color-dot,
    .polaroid[data-theme="confidencial"] .bottom-name .color-dot,
    .polaroid[data-theme="camara"] .bottom-name .color-dot,
    .polaroid[data-theme="credencial"] .bottom-name .color-dot,
    .polaroid[data-theme="danger"] .bottom-name .color-dot,
    .polaroid[data-theme="limpio"] .bottom-name .color-dot,
    .polaroid[data-theme="claqueta"] .bottom-name .color-dot,
    .polaroid[data-theme="custom"] .bottom-name .color-dot {
      display: none;
    }
    .polaroid.has-portrait-left .bottom-name {
      justify-content: flex-start !important;
      padding-left: calc(var(--ext-portrait-pct, 22) * 1% + 12px) !important;
    }
    .polaroid.has-portrait-right .bottom-name {
      justify-content: flex-end !important;
      padding-right: calc(var(--ext-portrait-pct, 22) * 1% + 12px) !important;
    }

    .ext-frame-overlay {
      position: absolute; inset: 0; z-index: 9;
      pointer-events: none;
      background-repeat: no-repeat; background-position: center; background-size: 100% 100%;
    }
    .ext-portrait-badge {
      position: absolute; bottom: 4%; z-index: 13;
      width: calc(var(--ext-portrait-pct, 22) * 1%); aspect-ratio: 1 / 1; height: auto;
      overflow: hidden;
      pointer-events: none;
      display: none;
    }
    .ext-portrait-badge.is-left { left: 3.5%; }
    .ext-portrait-badge.is-right { right: 3.5%; }
    .ext-portrait-badge.is-shape-circle {
      border-radius: 50%;
      border: 2px solid rgba(240, 171, 103, 0.92);
      background: #130f1a;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.65);
    }
    .ext-portrait-badge.is-shape-square {
      border-radius: 6px;
      border: 2px solid rgba(240, 171, 103, 0.92);
      background: #130f1a;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.65);
    }
    .ext-portrait-badge.is-shape-none {
      border-radius: 0; border: none; background: transparent; box-shadow: none;
      overflow: visible;
      filter: drop-shadow(0 3px 8px rgba(0, 0, 0, 0.75));
    }
    .ext-portrait-badge img {
      width: 100%; height: 100%; object-fit: cover; object-position: top center; display: block;
    }
    .ext-portrait-badge.is-shape-none img {
      object-fit: contain;
    }

    /* Reordenado en Cuadrícula */
    .polaroid.drag-over {
      outline: 3px dashed #f0ab67;
      outline-offset: 4px;
    }

    /* Modo Lienzo Libre en Ventana Externa */
    #stage-wrap.is-free-canvas {
      padding: 0;
      overflow: hidden;
      position: relative;
    }
    #stage-wrap.is-free-canvas #grid-area {
      position: relative;
      display: block;
      width: 100%;
      height: 100%;
    }
    #stage-wrap.is-free-canvas .polaroid {
      position: absolute !important;
      height: auto !important;
      max-width: none !important;
      cursor: grab;
      transition: box-shadow 0.15s ease;
    }
    #stage-wrap.is-free-canvas .polaroid:active {
      cursor: grabbing;
    }
    .ext-resize-handle {
      position: absolute; right: 3px; bottom: 3px;
      width: 18px; height: 18px; z-index: 25;
      cursor: nwse-resize; display: none;
      background: linear-gradient(135deg, transparent 45%, rgba(240, 171, 103, 0.9) 45%, rgba(240, 171, 103, 0.9) 60%, transparent 60%, transparent 72%, rgba(240, 171, 103, 0.9) 72%);
      border-radius: 0 0 6px 0;
    }
    #stage-wrap.is-free-canvas .ext-resize-handle {
      display: block;
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <div class="title">
      <span class="dot"></span>
      <span>${t("TDM_CAM.ExtTitle")}</span>
      <span class="hint">${t("TDM_CAM.ExtHint")}</span>
    </div>
    <div class="btns">
      <button id="btn-grid" title="${t("TDM_CAM.GridTitle")}">${t("TDM_CAM.Grid")}</button>
      <button id="btn-free-mode" title="${t("TDM_CAM.ExtFreeModeTitle")}">${t("TDM_CAM.ExtFreeMode")}</button>
      <button id="btn-reset-free" style="display:none;" title="${t("TDM_CAM.ExtResetFreeTitle")}">${t("TDM_CAM.ExtResetFree")}</button>
      <button id="btn-aspect" title="4:3 / 16:9">4:3</button>
      <button id="btn-hide-main" title="${t("TDM_CAM.ExtHideTitle")}">${t("TDM_CAM.ExtHideFoundry")}</button>
      <button id="btn-fullscreen" title="${t("TDM_CAM.ExtFullscreen")}">${t("TDM_CAM.ExtFullscreen")}</button>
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
    freeCanvasMode = false;
    pinnedUserIds = [];
    syncPopoutWindow();
  };

  doc.getElementById("btn-free-mode").onclick = () => {
    freeCanvasMode = !freeCanvasMode;
    if (freeCanvasMode) pinnedUserIds = [];
    syncPopoutWindow();
  };

  doc.getElementById("btn-reset-free").onclick = () => {
    saveFreeLayouts({});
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
  btnHide.textContent = hideMainCameras ? t("TDM_CAM.ExtShowFoundry") : t("TDM_CAM.ExtHideFoundry");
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

function applyThemeToPopoutTile(tile, user) {
  const eff = getEffectiveThemeForUser(user);
  const themeKey = eff.mode === "custom" ? "custom" : eff.baseThemeId;
  tile.dataset.theme = themeKey;

  const frameEl = tile.querySelector(".ext-frame-overlay");
  if (frameEl) {
    const rawFrame = String(eff.frameImg || "").trim().replace(/[\r\n\0]/g, "");
    const safeFrame = rawFrame && !/^(javascript|vbscript|data):/i.test(rawFrame)
      ? (/^https?:\/\//i.test(rawFrame) ? rawFrame : `${window.location.origin}/${rawFrame.replace(/^\/+/, "")}`)
          .replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\)/g, "\\)")
      : "";
    frameEl.style.backgroundImage = safeFrame ? `url("${safeFrame}")` : "none";
  }

  const nameRow = tile.querySelector(".bottom-name");
  if (nameRow) {
    nameRow.style.display = eff.mode === "custom" && eff.hideName ? "none" : "flex";
    if (themeKey === "polaroid") {
      nameRow.style.fontFamily = '"Kalam", cursive, sans-serif';
      nameRow.style.fontSize = "";
      nameRow.style.color = "";
      nameRow.style.textShadow = "";
      nameRow.style.transform = "";
      nameRow.style.justifyContent = "center";
    } else {
      nameRow.style.fontFamily = getFontStack(eff.fontFamily);
      nameRow.style.fontSize = `${eff.fontSize}px`;
      nameRow.style.color = eff.textColor;
      nameRow.style.textShadow = buildTextShadowCss(eff.textShadow);
      nameRow.style.transform = `translate(${eff.offsetX || 0}px, ${eff.offsetY || 0}px)`;
      nameRow.style.justifyContent =
        eff.textAlign === "left" ? "flex-start" : eff.textAlign === "right" ? "flex-end" : "center";
    }
  }

  if (themeKey !== "polaroid") {
    tile.style.boxShadow = buildFrameShadowCss(eff.frameShadow);
  } else {
    tile.style.removeProperty("box-shadow");
  }

  const videoFrame = tile.querySelector(".video-frame");
  if (videoFrame) {
    if (eff.mode === "custom") {
      const vScale = (eff.videoScale ?? 100) / 100;
      const vOx = eff.videoOffsetX ?? 0;
      const vOy = eff.videoOffsetY ?? 0;
      videoFrame.style.transform = `translate(${vOx}%, ${vOy}%) scale(${vScale})`;
      videoFrame.style.transformOrigin = "center center";
    } else {
      videoFrame.style.removeProperty("transform");
      videoFrame.style.removeProperty("transform-origin");
    }
  }

  const portraitUrl = eff.showPortrait ? getCharacterPortraitForUser(user, eff.portraitSource) : "";
  const showPortrait = Boolean(eff.showPortrait && portraitUrl);
  const badge = tile.querySelector(".ext-portrait-badge");
  if (badge) {
    badge.style.transform = `translate(${eff.portraitOffsetX ?? 0}%, ${eff.portraitOffsetY ?? 0}%)`;
    badge.style.zIndex = "18";
  }
  if (showPortrait) {
    tile.style.setProperty("overflow", "visible", "important");
  } else {
    tile.style.removeProperty("overflow");
  }
  tile.classList.toggle("has-portrait-left", showPortrait && eff.portraitCorner === "bottom-left");
  tile.classList.toggle("has-portrait-right", showPortrait && eff.portraitCorner === "bottom-right");
  tile.style.setProperty("--ext-portrait-pct", String(eff.portraitPct ?? 22));

  if (badge) {
    badge.style.display = showPortrait ? "block" : "none";
    badge.classList.toggle("is-left", eff.portraitCorner === "bottom-left");
    badge.classList.toggle("is-right", eff.portraitCorner === "bottom-right");
    badge.classList.toggle("is-shape-circle", eff.portraitShape === "circle");
    badge.classList.toggle("is-shape-square", eff.portraitShape === "square");
    badge.classList.toggle("is-shape-none", eff.portraitShape === "none");
    const img = badge.querySelector("img");
    if (img && showPortrait) {
      const fullSrc = portraitUrl.startsWith("http")
        ? portraitUrl
        : `${window.location.origin}/${portraitUrl.replace(/^\/+/, "")}`;
      if (img.getAttribute("src") !== fullSrc) img.src = fullSrc;
    }
  }
}

function bindFreeCanvasInteractions(win, tile, userId) {
  if (tile._extFreeBound) return;
  tile._extFreeBound = true;

  tile.addEventListener("pointerdown", (ev) => {
    if (!freeCanvasMode || ev.button !== 0) return;
    if (ev.target.closest(".ext-resize-handle") || ev.target.closest(".ext-vol-pill")) return;
    ev.preventDefault();

    const gridArea = win.document.getElementById("grid-area");
    if (!gridArea) return;
    const areaRect = gridArea.getBoundingClientRect();
    const tileRect = tile.getBoundingClientRect();
    const startX = tileRect.left - areaRect.left;
    const startY = tileRect.top - areaRect.top;
    const startW = tileRect.width;
    const startMouseX = ev.clientX;
    const startMouseY = ev.clientY;
    freeTopZ += 1;
    tile.style.zIndex = String(freeTopZ);

    let nextX = startX;
    let nextY = startY;

    const onMove = (mEv) => {
      nextX = Math.max(4, Math.min(areaRect.width - startW - 4, startX + (mEv.clientX - startMouseX)));
      nextY = Math.max(4, Math.min(areaRect.height - tileRect.height - 4, startY + (mEv.clientY - startMouseY)));
      tile.style.left = `${Math.round(nextX)}px`;
      tile.style.top = `${Math.round(nextY)}px`;
    };
    const onUp = () => {
      win.removeEventListener("pointermove", onMove);
      win.removeEventListener("pointerup", onUp);
      const all = loadFreeLayouts();
      all[userId] = { x: Math.round(nextX), y: Math.round(nextY), w: Math.round(startW), z: freeTopZ };
      saveFreeLayouts(all);
    };
    win.addEventListener("pointermove", onMove);
    win.addEventListener("pointerup", onUp, { once: true });
  });

  const resizeHandle = tile.querySelector(".ext-resize-handle");
  resizeHandle?.addEventListener("pointerdown", (ev) => {
    if (!freeCanvasMode || ev.button !== 0) return;
    ev.preventDefault();
    ev.stopPropagation();

    const gridArea = win.document.getElementById("grid-area");
    if (!gridArea) return;
    const areaRect = gridArea.getBoundingClientRect();
    const tileRect = tile.getBoundingClientRect();
    const startX = tileRect.left - areaRect.left;
    const startY = tileRect.top - areaRect.top;
    const startW = tileRect.width;
    const startMouseX = ev.clientX;
    freeTopZ += 1;
    tile.style.zIndex = String(freeTopZ);

    let nextW = startW;
    const onMove = (mEv) => {
      nextW = Math.max(150, Math.min(areaRect.width - startX - 8, startW + (mEv.clientX - startMouseX)));
      tile.style.width = `${Math.round(nextW)}px`;
    };
    const onUp = () => {
      win.removeEventListener("pointermove", onMove);
      win.removeEventListener("pointerup", onUp);
      const all = loadFreeLayouts();
      all[userId] = { x: Math.round(startX), y: Math.round(startY), w: Math.round(nextW), z: freeTopZ };
      saveFreeLayouts(all);
    };
    win.addEventListener("pointermove", onMove);
    win.addEventListener("pointerup", onUp, { once: true });
  });
}

function getUserAudioVolume(userId) {
  try {
    const uCfg = game.webrtc?.settings?.getUser?.(userId);
    if (typeof uCfg?.volume === "number" && Number.isFinite(uCfg.volume)) {
      return Math.max(0, Math.min(1, uCfg.volume));
    }
  } catch {}
  const viewEl = document.querySelector(`#camera-views .camera-view[data-user="${userId}"]`);
  const rangeEl = viewEl?.querySelector('input[type="range"].volume, input.volume-slider, input[name="volume"], input[type="range"]');
  if (rangeEl) {
    const v = parseFloat(rangeEl.value);
    if (Number.isFinite(v)) return Math.max(0, Math.min(1, v));
  }
  return 1;
}

function setUserAudioVolume(userId, volume) {
  const vol = Math.max(0, Math.min(1, Number(volume)));
  if (!Number.isFinite(vol)) return;

  // 1. Actualizar audio/video en la ventana principal de Foundry (efecto inmediato)
  const viewEl = document.querySelector(`#camera-views .camera-view[data-user="${userId}"]`);
  if (viewEl) {
    viewEl.querySelectorAll("audio, video").forEach((m) => {
      try {
        m.volume = vol;
        m.muted = vol <= 0.001;
      } catch {}
    });
    const rangeEl = viewEl.querySelector('input[type="range"].volume, input.volume-slider, input[name="volume"], input[type="range"]');
    if (rangeEl && Math.abs(parseFloat(rangeEl.value) - vol) > 0.005) {
      rangeEl.value = String(vol);
      rangeEl.dispatchEvent(new Event("input", { bubbles: true }));
      rangeEl.dispatchEvent(new Event("change", { bubbles: true }));
    }
  }

  // 2. Actualizar pista de audio en LiveKit si existe
  try {
    const lkClient = game.webrtc?.client?._liveKitClient;
    const lkPart = lkClient?.liveKitParticipants?.get?.(userId);
    lkPart?.audioTrackPublications?.forEach?.((pub) => {
      pub.track?.attachedElements?.forEach?.((el) => {
        try {
          el.volume = vol;
          el.muted = vol <= 0.001;
        } catch {}
      });
    });
  } catch {}

  // 3. Persistir en settings WebRTC de Foundry (v12/v13/v14)
  try {
    game.webrtc?.settings?.setUser?.(userId, { volume: vol });
  } catch {}
  try {
    game.webrtc?.client?.setUserVolume?.(userId, vol);
  } catch {}
}

function createOrUpdatePolaroid(doc, existingMap, user, isPinned) {
  let tile = existingMap.get(user.id);
  const isRemoteRealUser = Boolean(user?.id && user.id !== game.user?.id && !String(user.id).startsWith("mock-"));
  if (!tile) {
    tile = doc.createElement("div");
    tile.className = "polaroid";
    tile.dataset.userId = user.id;
    tile.style.setProperty("--tilt", `${getUserTilt(user.id)}deg`);
    tile.innerHTML = `
      <div class="video-frame">
        <video autoplay playsinline muted style="display:none;"></video>
        <img class="avatar" src="" alt="" style="display:none;" />
        <span class="pin-badge">${t("TDM_CAM.ExtPin")}</span>
      </div>
      <div class="ext-frame-overlay"></div>
      <div class="ext-portrait-badge"><img src="" alt="" /></div>
      ${isRemoteRealUser ? `
      <div class="ext-vol-pill" title="Volumen">
        <button type="button" class="ext-vol-btn" aria-label="Silenciar">🔊</button>
        <input type="range" class="ext-vol-range" min="0" max="1" step="0.02" value="1" />
        <span class="ext-vol-pct">100%</span>
      </div>` : ""}
      <div class="bottom-name">
        <span class="color-dot"></span>
        <span class="name-text"></span>
      </div>
      <div class="ext-resize-handle"></div>
    `;
    tile.onclick = (ev) => {
      if (freeCanvasMode) return;
      if (ev.target.closest(".ext-vol-pill")) return;
      ev.preventDefault();
      togglePinUser(user.id, Boolean(ev.ctrlKey || ev.shiftKey));
    };

    const volPill = tile.querySelector(".ext-vol-pill");
    if (volPill) {
      const volBtn = volPill.querySelector(".ext-vol-btn");
      const volRange = volPill.querySelector(".ext-vol-range");
      const volPct = volPill.querySelector(".ext-vol-pct");
      let lastNonZeroVol = 1;

      const updateVolVisual = (v) => {
        const clamped = Math.max(0, Math.min(1, v));
        if (clamped > 0.01) lastNonZeroVol = clamped;
        const muted = clamped <= 0.005;
        volPill.classList.toggle("is-muted", muted);
        if (volBtn) volBtn.textContent = muted ? "🔇" : clamped < 0.5 ? "🔉" : "🔊";
        if (volPct) volPct.textContent = `${Math.round(clamped * 100)}%`;
        if (volRange && Math.abs(parseFloat(volRange.value) - clamped) > 0.005) {
          volRange.value = String(clamped);
        }
      };

      const stopDrag = (ev) => {
        ev.stopPropagation();
      };
      ["pointerdown", "mousedown", "click", "dragstart"].forEach((evt) => {
        volPill.addEventListener(evt, stopDrag);
      });

      volRange.addEventListener("input", (ev) => {
        ev.stopPropagation();
        const v = parseFloat(volRange.value);
        updateVolVisual(v);
        setUserAudioVolume(user.id, v);
      });

      volBtn.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        const cur = parseFloat(volRange.value);
        const next = cur <= 0.005 ? (lastNonZeroVol > 0.05 ? lastNonZeroVol : 1) : 0;
        updateVolVisual(next);
        setUserAudioVolume(user.id, next);
      });

      updateVolVisual(getUserAudioVolume(user.id));
    }

    // Drag & Drop para reordenar en modo Cuadrícula
    tile.addEventListener("dragstart", (ev) => {
      if (freeCanvasMode) return;
      dragSourceUserId = user.id;
      try {
        ev.dataTransfer.effectAllowed = "move";
        ev.dataTransfer.setData("text/plain", user.id);
      } catch {
        // ignore
      }
    });
    tile.addEventListener("dragover", (ev) => {
      if (freeCanvasMode || !dragSourceUserId || dragSourceUserId === user.id) return;
      ev.preventDefault();
      tile.classList.add("drag-over");
    });
    tile.addEventListener("dragleave", () => {
      tile.classList.remove("drag-over");
    });
    tile.addEventListener("drop", (ev) => {
      tile.classList.remove("drag-over");
      if (freeCanvasMode || !dragSourceUserId || dragSourceUserId === user.id) return;
      ev.preventDefault();
      const users = sortUsersByStoredOrder(collectVisibleUsers());
      const ids = users.map((u) => u.id);
      const fromIdx = ids.indexOf(dragSourceUserId);
      const toIdx = ids.indexOf(user.id);
      if (fromIdx !== -1 && toIdx !== -1) {
        ids.splice(fromIdx, 1);
        ids.splice(toIdx, 0, dragSourceUserId);
        saveStoredOrder(ids);
        syncPopoutWindow();
      }
      dragSourceUserId = null;
    });
    tile.addEventListener("dragend", () => {
      dragSourceUserId = null;
      doc.querySelectorAll(".polaroid.drag-over").forEach((el) => el.classList.remove("drag-over"));
    });

    bindFreeCanvasInteractions(popoutWin, tile, user.id);
  }

  tile.draggable = !freeCanvasMode;
  applyThemeToPopoutTile(tile, user);

  const playerColor = user.color?.css || user.color || "#38bdf8";
  const userCustomAspect = getUserCustomTheme?.(user)?.cameraAspect;
  const tileAspect =
    userCustomAspect === "16/9"
      ? "16 / 9"
      : userCustomAspect === "4/3"
        ? "4 / 3"
        : aspectRatio;
  tile.style.setProperty("--player-color", playerColor);
  tile.style.setProperty("--cam-aspect", tileAspect);
  tile.classList.toggle("is-pinned", isPinned);
  tile.classList.toggle("speaking", isUserSpeakingNow(user.id));

  const badge = tile.querySelector(".pin-badge");
  if (badge) badge.textContent = isPinned ? t("TDM_CAM.ExtPinned") : t("TDM_CAM.ExtPin");

  const nameText = tile.querySelector(".name-text");
  if (nameText) nameText.textContent = getExternalCameraDisplayName(user);
  const dot = tile.querySelector(".color-dot");
  if (dot) dot.style.background = playerColor;

  const videoEl = tile.querySelector("video");
  const imgEl = tile.querySelector("img.avatar");
  const stream = getVideoStreamForUser(user.id);

  if (stream) {
    const nextTrackId = stream.getVideoTracks()[0]?.id || "";
    if (videoEl.dataset.trackId !== nextTrackId || !videoEl.srcObject) {
      videoEl.srcObject = stream;
      videoEl.dataset.trackId = nextTrackId;
      videoEl.play?.().catch(() => {});
    } else if (videoEl.paused) {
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

  const users = sortUsersByStoredOrder(collectVisibleUsers());
  const validIds = new Set(users.map((u) => u.id));
  pinnedUserIds = pinnedUserIds.filter((id) => validIds.has(id));

  const isSpotlight = !freeCanvasMode && pinnedUserIds.length > 0 && users.length > 1;
  wrap.classList.toggle("is-spotlight", isSpotlight);
  wrap.classList.toggle("is-free-canvas", freeCanvasMode);

  const btnGrid = doc.getElementById("btn-grid");
  if (btnGrid) btnGrid.classList.toggle("active", !isSpotlight && !freeCanvasMode);
  const btnFree = doc.getElementById("btn-free-mode");
  if (btnFree) btnFree.classList.toggle("active", freeCanvasMode);
  const btnResetFree = doc.getElementById("btn-reset-free");
  if (btnResetFree) btnResetFree.style.display = freeCanvasMode ? "inline-block" : "none";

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
    gridArea.innerHTML = `<div class="empty">${t("TDM_CAM.ExtEmpty")}</div>`;
    return;
  }

  // Calcular altura óptima para cuadrícula según nº de cámaras y tamaño de ventana
  const availW = Math.max(320, wrap.clientWidth - 48);
  const availH = Math.max(240, wrap.clientHeight - 48);
  const ratio = aspectRatio === "16 / 9" ? 16 / 9 : 4 / 3;

  if (freeCanvasMode) {
    const saved = loadFreeLayouts();
    const defaultW = Math.max(220, Math.min(380, Math.floor((availW - 40) / Math.min(3, Math.max(1, users.length)))));
    const cols = Math.max(1, Math.floor((availW - 24) / (defaultW + 20)));
    users.forEach((user, idx) => {
      const tile = createOrUpdatePolaroid(doc, existingMap, user, false);
      if (tile.parentElement !== gridArea) gridArea.appendChild(tile);
      const pos = saved[user.id] || {
        x: 20 + (idx % cols) * (defaultW + 20),
        y: 20 + Math.floor(idx / cols) * (Math.round(defaultW / ratio) + 24),
        w: defaultW,
        z: 10 + idx
      };
      tile.style.left = `${pos.x}px`;
      tile.style.top = `${pos.y}px`;
      tile.style.width = `${pos.w}px`;
      tile.style.zIndex = String(pos.z || 10);
    });
  } else if (!isSpotlight) {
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

    users.forEach((user, idx) => {
      const tile = createOrUpdatePolaroid(doc, existingMap, user, false);
      tile.style.removeProperty("left");
      tile.style.removeProperty("top");
      tile.style.removeProperty("width");
      tile.style.removeProperty("z-index");
      if (tile.parentElement !== gridArea || gridArea.children[idx] !== tile) {
        gridArea.appendChild(tile);
      }
    });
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
      tile.style.removeProperty("left");
      tile.style.removeProperty("top");
      tile.style.removeProperty("width");
      tile.style.removeProperty("z-index");
      if (tile.parentElement !== spotMain) spotMain.appendChild(tile);
    }
    for (const user of otherUsers) {
      const tile = createOrUpdatePolaroid(doc, existingMap, user, false);
      tile.style.removeProperty("left");
      tile.style.removeProperty("top");
      tile.style.removeProperty("width");
      tile.style.removeProperty("z-index");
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
    ui.notifications?.warn(t("TDM_CAM.ExtPopupBlocked"));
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

  let bar = camViews.querySelector(":scope > .tdm-cam-quick-bar");
  if (!bar) {
    bar = document.createElement("div");
    bar.className = "tdm-cam-quick-bar";
    camViews.prepend(bar);
  }
  if (bar.querySelector('[data-action="open-external-window"]')) return;

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "tdm-cam-quick-btn";
  btn.dataset.action = "open-external-window";
  btn.title = t("TDM_CAM.ExtBtnTitle");
  btn.innerHTML = `<i class="fa-solid fa-up-right-from-square"></i>`;
  btn.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    openExternalCamerasWindow();
  });

  const themeBtn = bar.querySelector('[data-action="open-theme-editor"]');
  if (themeBtn) {
    themeBtn.after(btn);
  } else {
    bar.appendChild(btn);
  }
}

Hooks.on("renderCameraViews", () => {
  injectPopoutButton();
  if (popoutWin && !popoutWin.closed) syncPopoutWindow();
});

window.addEventListener("tdm-livekit-user-media-changed", () => {
  if (popoutWin && !popoutWin.closed) syncPopoutWindow();
});

Hooks.on("getSceneControlButtons", (controls) => {
  const isV13Plus = Number(game.release?.generation || 12) >= 13;
  const toolData = {
    name: "tallerdemeix-camaras-popout",
    title: t("TDM_CAM.ExtToolTitle"),
    icon: "fa-solid fa-up-right-from-square",
    order: 2,
    visible: true,
    button: true,
    ...(isV13Plus ? { onChange: () => openExternalCamerasWindow() } : { onClick: () => openExternalCamerasWindow() })
  };

  if (Array.isArray(controls)) {
    let group = controls.find((c) => c.name === "tallerdemeix");
    if (!group) {
      group = { name: "tallerdemeix", title: "El Taller de Meix", icon: "fa-solid fa-hammer", layer: "tokens", visible: true, tools: [] };
      controls.push(group);
    }
    if (!group.tools.some((item) => item.name === toolData.name)) group.tools.push(toolData);
  } else if (controls && typeof controls === "object") {
    if (!controls.tallerdemeix) {
      controls.tallerdemeix = { name: "tallerdemeix", title: "El Taller de Meix", icon: "fa-solid fa-hammer", order: 99, visible: true, onChange: () => {}, tools: {} };
    }
    const tools = controls.tallerdemeix.tools;
    if (Array.isArray(tools)) {
      if (!tools.some((item) => item.name === toolData.name)) tools.push(toolData);
    } else {
      tools[toolData.name] = toolData;
    }
  }
});

Hooks.once("ready", () => {
  injectPopoutButton();
  if (window.TallerDeMeixCamaras) {
    window.TallerDeMeixCamaras.openExternalWindow = openExternalCamerasWindow;
    window.TallerDeMeixCamaras.closeExternalWindow = closeExternalCamerasWindow;
  }
  window.addEventListener("tdm-cam-theme-changed", () => {
    if (popoutWin && !popoutWin.closed) syncPopoutWindow();
  });
  window.addEventListener("tdm-cam-nameplate-tick", () => {
    if (popoutWin && !popoutWin.closed) syncPopoutWindow();
  });
  window.addEventListener("beforeunload", () => closeExternalCamerasWindow(true));
});
