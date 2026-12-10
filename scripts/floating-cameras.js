/**
 * El Taller de Meix - Reordenado Drag & Drop + Sacar Cámaras Flotantes (v2.2.2)
 *
 * En Modo Normal:
 *  - Arrastrar una cámara sobre otra en la barra cambia su orden (guardado y sincronizado con Ventana Externa).
 *  - Botón propio «Sacar cámara» en la esquina superior derecha para sacarla a flotar por la pantalla,
 *    arrastrarla libremente, redimensionarla y devolverla a la barra sin afectar al resto de cámaras.
 */

import { t } from "./i18n.js";
import { CAM_MODULE_ID } from "./themes.js";

const ORDER_STORAGE_KEY = "tdm-cam-ext-user-order";
const MIN_FLOAT_W = 140;
const MAX_FLOAT_W = 560;

let _draggedUserId = null;
let _topZIndex = 78;

function isFloatingAllowedNow() {
  return (
    !document.body.classList.contains("do-cam-center-active") &&
    !document.body.classList.contains("tdm-ext-cams-hidden")
  );
}

/* ---------- Persistencia de orden ---------- */

function loadOrder() {
  try {
    const arr = JSON.parse(localStorage.getItem(ORDER_STORAGE_KEY) || "[]");
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function saveOrder(ids) {
  try {
    localStorage.setItem(ORDER_STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // ignore
  }
  window.dispatchEvent(new CustomEvent("tdm-cam-theme-changed", { detail: { orderChanged: true } }));
}

/* ---------- Persistencia de cámaras flotantes ---------- */

function getLayouts() {
  try {
    const raw = game.settings.get(CAM_MODULE_ID, "floatingLayouts");
    return raw && typeof raw === "object" ? { ...raw } : {};
  } catch {
    return {};
  }
}

async function saveLayouts(layouts) {
  try {
    await game.settings.set(CAM_MODULE_ID, "floatingLayouts", layouts);
  } catch (err) {
    console.warn(`${CAM_MODULE_ID} | Could not save floatingLayouts:`, err);
  }
  updateResetButtonVisibility(layouts);
}

function clampPosition(x, y, width) {
  const w = Math.min(MAX_FLOAT_W, Math.max(MIN_FLOAT_W, Number(width) || 240));
  const h = Math.round((w * 3) / 4);
  const maxX = Math.max(0, window.innerWidth - w - 8);
  const maxY = Math.max(0, window.innerHeight - h - 8);
  return {
    x: Math.round(Math.min(maxX, Math.max(8, Number(x) || 280))),
    y: Math.round(Math.min(maxY, Math.max(8, Number(y) || 80))),
    w: Math.round(w)
  };
}

function ensureFloatingVideoVisible(cardEl, userId) {
  const vid = cardEl?.querySelector("video.user-camera");
  if (!vid) return;
  // Si el usuario tiene su cámara oculta (o está bloqueado), no forzar la visibilidad del <video>
  // mientras LiveKit termina de cerrar la pista (evita parpadeo avatar <-> cámara).
  const uSettings = userId ? game.webrtc?.settings?.getUser?.(userId) : null;
  if (uSettings && (uSettings.hidden || uSettings.blocked)) {
    vid.hidden = true;
    return;
  }
  const lkClient = game.webrtc?.client?._liveKitClient;
  const vTrack = lkClient?.getUserVideoTrack?.(userId);
  const hasLiveTrack = Boolean(vTrack?.mediaStreamTrack && vTrack.mediaStreamTrack.readyState === "live" && !vTrack.isMuted);

  if (hasLiveTrack) {
    const curTracks = vid.srcObject instanceof MediaStream ? vid.srcObject.getVideoTracks() : [];
    if (!curTracks.some((tr) => tr.id === vTrack.mediaStreamTrack.id && tr.readyState === "live")) {
      vid.srcObject = new MediaStream([vTrack.mediaStreamTrack]);
    }
    if (vid.hidden) {
      vid.hidden = false;
      vid.removeAttribute("hidden");
    }
    if (vid.paused) vid.play?.().catch(() => {});
  } else if (vid.srcObject instanceof MediaStream && vid.srcObject.getVideoTracks().some((tr) => tr.readyState === "live")) {
    if (vid.hidden) {
      vid.hidden = false;
      vid.removeAttribute("hidden");
    }
    if (vid.paused) vid.play?.().catch(() => {});
  }
}

function applyFloatStyleToCard(cardEl, layout) {
  if (!cardEl) return;
  const shouldFloat = Boolean(layout && isFloatingAllowedNow());
  if (shouldFloat) {
    const clamped = clampPosition(layout.x, layout.y, layout.w);
    cardEl.classList.add("tdm-cam-is-floating");
    cardEl.draggable = false;
    cardEl.style.left = `${clamped.x}px`;
    cardEl.style.top = `${clamped.y}px`;
    cardEl.style.setProperty("--tdm-float-w", `${clamped.w}px`);
    cardEl.style.setProperty("width", `${clamped.w}px`, "important");
    if (layout.z) cardEl.style.zIndex = String(layout.z);
    ensureFloatingVideoVisible(cardEl, cardEl.dataset.user);
  } else {
    cardEl.classList.remove("tdm-cam-is-floating");
    cardEl.draggable = true;
    cardEl.style.removeProperty("left");
    cardEl.style.removeProperty("top");
    cardEl.style.removeProperty("--tdm-float-w");
    cardEl.style.removeProperty("width");
    cardEl.style.removeProperty("z-index");
  }

  const popBtn = cardEl.querySelector('[data-action="popout-float-cam"]');
  if (popBtn) {
    popBtn.title = shouldFloat ? t("TDM_CAM.Float.DockTitle") : t("TDM_CAM.Float.DragTitle");
    const icon = popBtn.querySelector("i");
    if (icon) {
      icon.className = shouldFloat ? "fas fa-compress-arrows-alt" : "fas fa-up-right-from-square";
    }
  }
}

function updateResetButtonVisibility(layouts = getLayouts()) {
  const camViews = document.getElementById("camera-views");
  if (!camViews) return;

  let bar = camViews.querySelector(":scope > .tdm-cam-quick-bar");
  const hasAny = Object.keys(layouts).length > 0 && isFloatingAllowedNow();

  if (!hasAny) {
    bar?.querySelector('[data-action="reset-floating-cams"]')?.remove();
    return;
  }

  if (!bar) {
    bar = document.createElement("div");
    bar.className = "tdm-cam-quick-bar";
    camViews.prepend(bar);
  }

  if (!bar.querySelector('[data-action="reset-floating-cams"]')) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "tdm-cam-quick-btn is-active";
    btn.dataset.action = "reset-floating-cams";
    btn.title = t("TDM_CAM.Float.ResetAllTitle");
    btn.innerHTML = `<i class="fas fa-compress-arrows-alt"></i><span>${t("TDM_CAM.Float.ResetAll")}</span>`;
    btn.addEventListener("click", async (ev) => {
      ev.preventDefault();
      await resetAllFloatingCameras();
    });
    bar.appendChild(btn);
  }
}

function updateAllFloatingState() {
  const camViews = document.getElementById("camera-views");
  if (!camViews) return;
  const allViews = Array.from(camViews.querySelectorAll(".camera-view[data-user]"));
  const allFloating =
    allViews.length > 0 &&
    isFloatingAllowedNow() &&
    allViews.every((v) => v.classList.contains("tdm-cam-is-floating"));
  camViews.classList.toggle("tdm-cam-all-floating", allFloating);
  document.body.classList.toggle("tdm-cam-all-floating", allFloating);

  if (allFloating) {
    requestAnimationFrame(() => {
      allViews.forEach((v) => {
        ensureFloatingVideoVisible(v, v.dataset.user);
      });
    });
  }
}

function getSelfAvState() {
  const uid = game.user?.id;
  const userSettings = uid ? game.webrtc?.settings?.getUser?.(uid) : null;
  const muted = Boolean(userSettings?.muted);
  const hidden = Boolean(userSettings?.hidden);
  return { muted, hidden, userSettings };
}

function syncSelfAvControlsState() {
  const uid = game.user?.id;
  if (!uid) return;
  const bar = document.querySelector(`#camera-views .camera-view[data-user="${uid}"] .tdm-cam-self-av-bar`);
  if (!bar) return;

  const { muted, hidden } = getSelfAvState();
  bar.classList.toggle("has-off-state", muted || hidden);

  const muteBtn = bar.querySelector('[data-action="self-toggle-mute"]');
  if (muteBtn) {
    muteBtn.classList.toggle("is-off", muted);
    muteBtn.title = muted ? t("TDM_CAM.Float.UnmuteMic") : t("TDM_CAM.Float.MuteMic");
    const icon = muteBtn.querySelector("i");
    if (icon) icon.className = muted ? "fas fa-microphone-slash" : "fas fa-microphone";
  }

  const camBtn = bar.querySelector('[data-action="self-toggle-video"]');
  if (camBtn) {
    camBtn.classList.toggle("is-off", hidden);
    camBtn.title = hidden ? t("TDM_CAM.Float.ShowCam") : t("TDM_CAM.Float.HideCam");
    const icon = camBtn.querySelector("i");
    if (icon) icon.className = hidden ? "fas fa-video-slash" : "fas fa-video";
  }
}

function ensureSelfAvControls(cardEl, userId) {
  if (!cardEl || !userId || userId !== game.user?.id) return;
  if (cardEl.querySelector(":scope > .tdm-cam-self-av-bar")) {
    syncSelfAvControlsState();
    return;
  }

  const bar = document.createElement("div");
  bar.className = "tdm-cam-self-av-bar";

  const muteBtn = document.createElement("button");
  muteBtn.type = "button";
  muteBtn.className = "tdm-cam-self-av-btn";
  muteBtn.dataset.action = "self-toggle-mute";
  muteBtn.innerHTML = `<i class="fas fa-microphone"></i>`;
  muteBtn.addEventListener("click", async (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    const { muted, userSettings } = getSelfAvState();
    if (muted && userSettings && userSettings.canBroadcastAudio === false) {
      ui.notifications?.warn("WEBRTC.WarningCannotEnableAudio", { localize: true });
      return;
    }
    const next = !muted;
    try {
      if (typeof game.webrtc?.settings?.set === "function") {
        await game.webrtc.settings.set("client", `users.${userId}.muted`, next);
      } else if (typeof game.webrtc?.client?.toggleAudio === "function") {
        await game.webrtc.client.toggleAudio(!next);
      }
      // Re-renderizar solo "controls" (no la tarjeta de vídeo) evita saltos de posición al silenciar micro
      ui.webrtc?.render?.({ parts: ["controls"] });
    } catch (err) {
      console.warn(`${CAM_MODULE_ID} | Could not toggle mic:`, err);
    }
    syncSelfAvControlsState();
    setTimeout(syncSelfAvControlsState, 160);
  });

  const camBtn = document.createElement("button");
  camBtn.type = "button";
  camBtn.className = "tdm-cam-self-av-btn";
  camBtn.dataset.action = "self-toggle-video";
  camBtn.innerHTML = `<i class="fas fa-video"></i>`;
  camBtn.addEventListener("click", async (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    const { hidden, userSettings } = getSelfAvState();
    if (!hidden && userSettings && userSettings.canBroadcastVideo === false) {
      ui.notifications?.warn("WEBRTC.WarningCannotEnableVideo", { localize: true });
      return;
    }
    const next = !hidden;
    try {
      // Ocultar el <video> inmediatamente si se está apagando la cámara para evitar parpadeo avatar <-> vídeo
      const vid = cardEl.querySelector("video.user-camera");
      if (vid && next) vid.hidden = true;
      if (typeof game.webrtc?.settings?.set === "function") {
        await game.webrtc.settings.set("client", `users.${userId}.hidden`, next);
      } else if (typeof game.webrtc?.client?.toggleVideo === "function") {
        await game.webrtc.client.toggleVideo(!next);
      }
      // Dejar que AVMaster/LiveKit dispare un único render limpio al completar el cambio de pista
      ui.webrtc?.render?.({ parts: ["controls"] });
    } catch (err) {
      console.warn(`${CAM_MODULE_ID} | Could not toggle camera:`, err);
    }
    syncSelfAvControlsState();
    setTimeout(syncSelfAvControlsState, 160);
  });

  const cfgBtn = document.createElement("button");
  cfgBtn.type = "button";
  cfgBtn.className = "tdm-cam-self-av-btn";
  cfgBtn.dataset.action = "self-open-av-config";
  cfgBtn.title = t("TDM_CAM.Float.OpenAVConfig");
  cfgBtn.innerHTML = `<i class="fas fa-sliders-h"></i>`;
  cfgBtn.addEventListener("click", (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    if (typeof game.webrtc?.config?.render === "function") {
      game.webrtc.config.render({ force: true });
    } else {
      const AVConfigCls = foundry?.applications?.settings?.menus?.AVConfig ?? globalThis.AVConfig;
      if (AVConfigCls) new AVConfigCls().render(true);
    }
  });

  bar.append(muteBtn, camBtn, cfgBtn);
  cardEl.appendChild(bar);
  syncSelfAvControlsState();
}

export async function toggleFloatCamera(userId) {
  if (!userId || !isFloatingAllowedNow()) return;
  const layouts = getLayouts();
  const cardEl = document.querySelector(`#camera-views .camera-view[data-user="${userId}"]`);

  if (layouts[userId]) {
    delete layouts[userId];
    await saveLayouts(layouts);
    applyFloatStyleToCard(cardEl, null);
    updateAllFloatingState();
    return;
  }

  const rect = cardEl?.getBoundingClientRect();
  const existingCount = Object.keys(layouts).length;
  const startW = Math.min(320, Math.max(200, Math.round(rect?.width || 240)));
  _topZIndex += 1;
  const pos = clampPosition(
    Math.min(window.innerWidth - startW - 24, (rect?.right || 260) + 24 + existingCount * 22),
    Math.max(56, (rect?.top || 80) + existingCount * 18),
    startW
  );
  pos.z = _topZIndex;
  layouts[userId] = pos;
  await saveLayouts(layouts);
  applyFloatStyleToCard(cardEl, pos);
  updateAllFloatingState();
}

export async function resetAllFloatingCameras() {
  await saveLayouts({});
  document.querySelectorAll("#camera-views .camera-view[data-user]").forEach((el) => {
    applyFloatStyleToCard(el, null);
  });
  updateAllFloatingState();
}

export function getFloatingWidthSummary() {
  const layouts = getLayouts();
  const entries = Object.entries(layouts).filter(([, pos]) => pos && typeof pos.w === "number");
  const gmId =
    (game.user?.isGM && layouts[game.user.id] ? game.user.id : null) ||
    entries.find(([uid]) => game.users?.get(uid)?.isGM)?.[0] ||
    null;
  const gmWidth = gmId ? Math.round(layouts[gmId].w) : null;
  const sampleWidth = entries.length ? Math.round(entries[0][1].w) : 300;
  return { count: entries.length, gmId, gmWidth, sampleWidth };
}

export async function setAllFloatingCamerasWidth(widthPx) {
  const targetW = Math.max(140, Math.min(560, Math.round(Number(widthPx) || 300)));
  const layouts = getLayouts();
  const keys = Object.keys(layouts);
  if (!keys.length) return { updated: 0, width: targetW };

  for (const uid of keys) {
    const cur = layouts[uid];
    if (!cur) continue;
    const clamped = clampPosition(cur.x ?? 80, cur.y ?? 80, targetW);
    clamped.z = cur.z || _topZIndex;
    layouts[uid] = clamped;
    const cardEl = document.querySelector(`#camera-views .camera-view[data-user="${uid}"]`);
    if (cardEl) applyFloatStyleToCard(cardEl, clamped);
  }
  await saveLayouts(layouts);
  updateAllFloatingState();
  return { updated: keys.length, width: targetW };
}

export async function matchAllFloatingToGM() {
  const summary = getFloatingWidthSummary();
  let gmW = summary.gmWidth;
  if (!gmW && game.user?.isGM) {
    const gmCard = document.querySelector(`#camera-views .camera-view[data-user="${game.user.id}"]`);
    if (gmCard) gmW = Math.round(gmCard.getBoundingClientRect().width);
  }
  if (!gmW) return { updated: 0, width: 0, missingGM: true };
  const res = await setAllFloatingCamerasWidth(gmW);
  return { ...res, missingGM: false };
}

function startDragFloating(ev, cardEl, userId) {
  if (!isFloatingAllowedNow() || !cardEl.classList.contains("tdm-cam-is-floating") || ev.button !== 0) return;
  if (ev.target.closest("button, select, input, a, .tdm-cam-float-resize")) return;
  ev.preventDefault();

  const rect = cardEl.getBoundingClientRect();
  const startMouseX = ev.clientX;
  const startMouseY = ev.clientY;
  const startX = rect.left;
  const startY = rect.top;
  const currentW = Math.round(rect.width);
  _topZIndex += 1;

  let latest = clampPosition(startX, startY, currentW);
  latest.z = _topZIndex;
  applyFloatStyleToCard(cardEl, latest);
  document.body.classList.add("tdm-cam-is-dragging-float");

  const onMove = (mEv) => {
    latest = clampPosition(startX + (mEv.clientX - startMouseX), startY + (mEv.clientY - startMouseY), currentW);
    latest.z = _topZIndex;
    applyFloatStyleToCard(cardEl, latest);
  };

  const onUp = async () => {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    document.body.classList.remove("tdm-cam-is-dragging-float");
    const layouts = getLayouts();
    layouts[userId] = latest;
    await saveLayouts(layouts);
  };

  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp, { once: true });
}

function startResizeFloating(ev, cardEl, userId) {
  if (!isFloatingAllowedNow() || !cardEl.classList.contains("tdm-cam-is-floating") || ev.button !== 0) return;
  ev.preventDefault();
  ev.stopPropagation();

  const rect = cardEl.getBoundingClientRect();
  const startMouseX = ev.clientX;
  const startW = rect.width;
  const startX = rect.left;
  const startY = rect.top;
  _topZIndex += 1;

  let latest = clampPosition(startX, startY, startW);
  latest.z = _topZIndex;
  document.body.classList.add("tdm-cam-is-dragging-float");

  const onMove = (mEv) => {
    latest = clampPosition(startX, startY, startW + (mEv.clientX - startMouseX));
    latest.z = _topZIndex;
    applyFloatStyleToCard(cardEl, latest);
  };

  const onUp = async () => {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    document.body.classList.remove("tdm-cam-is-dragging-float");
    const layouts = getLayouts();
    layouts[userId] = latest;
    await saveLayouts(layouts);
  };

  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp, { once: true });
}

/* ---------- Reordenado Drag & Drop dentro de la barra ---------- */

function applyStoredOrderToSidebar() {
  const container =
    document.querySelector("#camera-views .camera-container") ||
    document.querySelector("#camera-views");
  if (!container) return;

  const order = loadOrder();
  if (!order.length) return;

  const views = Array.from(container.querySelectorAll(":scope > .camera-view[data-user]"));
  if (views.length < 2) return;

  const idxMap = new Map(order.map((id, i) => [id, i]));
  const sorted = [...views].sort((a, b) => {
    const ia = idxMap.has(a.dataset.user) ? idxMap.get(a.dataset.user) : 9999;
    const ib = idxMap.has(b.dataset.user) ? idxMap.get(b.dataset.user) : 9999;
    return ia - ib;
  });

  let needsReorder = false;
  for (let i = 0; i < sorted.length; i++) {
    if (views[i] !== sorted[i]) {
      needsReorder = true;
      break;
    }
  }
  if (!needsReorder) return;

  for (const el of sorted) {
    container.appendChild(el);
    // Mover un nodo con <video> en Chrome lo pausa automáticamente; reanudarlo al instante
    el.querySelectorAll("video").forEach((v) => {
      if (v.srcObject && v.paused) v.play?.().catch(() => {});
    });
  }
}

function bindCardInteractions(cardEl, layouts) {
  const userId = cardEl?.dataset?.user;
  if (!userId) return;

  if (!cardEl._tdmCardInteractionsBound) {
    cardEl._tdmCardInteractionsBound = true;

    // Botón propio de Sacar / Devolver cámara
    const popBtn = document.createElement("button");
    popBtn.type = "button";
    popBtn.className = "tdm-cam-popout-btn";
    popBtn.dataset.action = "popout-float-cam";
    popBtn.innerHTML = `<i class="fas fa-up-right-from-square"></i>`;
    popBtn.addEventListener("click", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      toggleFloatCamera(userId);
    });
    cardEl.appendChild(popBtn);

    // Tirador de redimensionado (visible solo cuando flota)
    const resizeHandle = document.createElement("div");
    resizeHandle.className = "tdm-cam-float-resize";
    resizeHandle.title = t("TDM_CAM.Float.ResizeTitle");
    resizeHandle.addEventListener("pointerdown", (ev) => startResizeFloating(ev, cardEl, userId));
    cardEl.appendChild(resizeHandle);

    // Evitar que tocar el slider de volumen o botones dispare Drag & Drop de la cámara
    let pointerOnInteractive = false;
    const isInteractiveTarget = (target) =>
      Boolean(
        target?.closest?.(
          "input, select, button, a, range-picker, .webrtc-volume-slider, .user-controls, .control-bar, .notification-bar, .volume-bar, .tdm-cam-popout-btn, .tdm-cam-float-resize, .tdm-cam-self-av-bar"
        )
      );

    cardEl.addEventListener(
      "pointerdown",
      (ev) => {
        pointerOnInteractive = isInteractiveTarget(ev.target);
        if (pointerOnInteractive) {
          cardEl.draggable = false;
          const restoreDraggable = () => {
            pointerOnInteractive = false;
            cardEl.draggable = !cardEl.classList.contains("tdm-cam-is-floating");
          };
          window.addEventListener("pointerup", restoreDraggable, { once: true });
          window.addEventListener("pointercancel", restoreDraggable, { once: true });
          return;
        }
        startDragFloating(ev, cardEl, userId);
      },
      true
    );

    // Reordenado Drag & Drop cuando está acoplada en la barra
    cardEl.addEventListener("dragstart", (ev) => {
      if (
        pointerOnInteractive ||
        isInteractiveTarget(ev.target) ||
        document.body.classList.contains("do-cam-center-active") ||
        cardEl.classList.contains("tdm-cam-is-floating")
      ) {
        ev.preventDefault();
        return;
      }
      _draggedUserId = userId;
      cardEl.classList.add("tdm-cam-dragging");
      try {
        ev.dataTransfer.effectAllowed = "move";
        ev.dataTransfer.setData("text/plain", userId);
      } catch {
        // ignore
      }
    });

    cardEl.addEventListener("dragover", (ev) => {
      if (!_draggedUserId || _draggedUserId === userId || cardEl.classList.contains("tdm-cam-is-floating")) return;
      ev.preventDefault();
      try {
        ev.dataTransfer.dropEffect = "move";
      } catch {
        // ignore
      }
      cardEl.classList.add("tdm-cam-drag-over");
    });

    cardEl.addEventListener("dragleave", () => {
      cardEl.classList.remove("tdm-cam-drag-over");
    });

    cardEl.addEventListener("drop", (ev) => {
      cardEl.classList.remove("tdm-cam-drag-over");
      if (!_draggedUserId || _draggedUserId === userId || cardEl.classList.contains("tdm-cam-is-floating")) return;
      ev.preventDefault();
      ev.stopPropagation();

      const container = cardEl.parentElement;
      if (!container) return;

      const views = Array.from(container.querySelectorAll(":scope > .camera-view[data-user]"));
      const ids = views.map((v) => v.dataset.user);
      const fromIdx = ids.indexOf(_draggedUserId);
      const toIdx = ids.indexOf(userId);
      if (fromIdx === -1 || toIdx === -1) return;

      ids.splice(fromIdx, 1);
      ids.splice(toIdx, 0, _draggedUserId);
      saveOrder(ids);
      applyStoredOrderToSidebar();
      _draggedUserId = null;
    });

    cardEl.addEventListener("dragend", () => {
      _draggedUserId = null;
      document.querySelectorAll("#camera-views .camera-view").forEach((el) => {
        el.classList.remove("tdm-cam-dragging", "tdm-cam-drag-over");
      });
    });
  }

  ensureSelfAvControls(cardEl, userId);
  applyFloatStyleToCard(cardEl, layouts[userId] || null);
}

export function refreshFloatingCameras() {
  applyStoredOrderToSidebar();
  const layouts = getLayouts();
  document.querySelectorAll("#camera-views .camera-view[data-user]").forEach((el) => {
    bindCardInteractions(el, layouts);
    el.querySelectorAll("video").forEach((v) => {
      if (v.srcObject && v.paused) v.play?.().catch(() => {});
    });
  });
  syncSelfAvControlsState();
  updateResetButtonVisibility(layouts);
  updateAllFloatingState();
}

Hooks.once("init", () => {
  game.settings.register(CAM_MODULE_ID, "floatingLayouts", {
    scope: "client",
    config: false,
    type: Object,
    default: {}
  });
});

Hooks.once("ready", () => {
  refreshFloatingCameras();
  window.addEventListener("resize", () => refreshFloatingCameras());

  const syncFromLiveKit = () => {
    refreshFloatingCameras();
    syncSelfAvControlsState();
  };
  window.addEventListener("tdm-livekit-user-media-changed", syncFromLiveKit);

  const observer = new MutationObserver(() => refreshFloatingCameras());
  observer.observe(document.body, { attributes: true, attributeFilter: ["class"] });

  window.TallerDeMeixCamaras = window.TallerDeMeixCamaras || {};
  window.TallerDeMeixCamaras.toggleFloatCamera = toggleFloatCamera;
  window.TallerDeMeixCamaras.resetAllFloatingCameras = resetAllFloatingCameras;
  window.TallerDeMeixCamaras.setAllFloatingCamerasWidth = setAllFloatingCamerasWidth;
  window.TallerDeMeixCamaras.matchAllFloatingToGM = matchAllFloatingToGM;
  window.TallerDeMeixCamaras.getFloatingWidthSummary = getFloatingWidthSummary;
});

Hooks.on("renderCameraViews", () => {
  refreshFloatingCameras();
});
