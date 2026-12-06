/**
 * El Taller de Meix - Cámaras Flotantes / Arrastrables en Foundry (v2.0)
 *
 * Permite sacar cualquier cámara de la barra lateral y arrastrarla/redimensionarla
 * libremente sobre la pantalla (desactivado automáticamente en Modo Conversación
 * al centro o cuando las cámaras están ocultas en Ventana Externa).
 */

import { t } from "./i18n.js";
import { CAM_MODULE_ID } from "./themes.js";

const MIN_FLOAT_W = 140;
const MAX_FLOAT_W = 560;
let _topZIndex = 78;

function isFloatingAllowedNow() {
  return (
    !document.body.classList.contains("do-cam-center-active") &&
    !document.body.classList.contains("tdm-ext-cams-hidden")
  );
}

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
    x: Math.round(Math.min(maxX, Math.max(8, Number(x) || 24))),
    y: Math.round(Math.min(maxY, Math.max(8, Number(y) || 24))),
    w: Math.round(w)
  };
}

function applyFloatStyleToCard(cardEl, layout) {
  if (!cardEl) return;
  if (layout && isFloatingAllowedNow()) {
    const clamped = clampPosition(layout.x, layout.y, layout.w);
    cardEl.classList.add("tdm-cam-is-floating");
    cardEl.style.left = `${clamped.x}px`;
    cardEl.style.top = `${clamped.y}px`;
    cardEl.style.setProperty("--tdm-float-w", `${clamped.w}px`);
    cardEl.style.setProperty("width", `${clamped.w}px`, "important");
    if (layout.z) cardEl.style.zIndex = String(layout.z);
  } else {
    cardEl.classList.remove("tdm-cam-is-floating");
    cardEl.style.removeProperty("left");
    cardEl.style.removeProperty("top");
    cardEl.style.removeProperty("--tdm-float-w");
    cardEl.style.removeProperty("width");
    cardEl.style.removeProperty("z-index");
  }
  const dockBtn = cardEl.querySelector('[data-action="dock-camera"]');
  if (dockBtn) {
    dockBtn.style.display = layout ? "inline-flex" : "none";
  }
}

function updateResetButtonVisibility(layouts = getLayouts()) {
  const camViews = document.getElementById("camera-views");
  if (!camViews) return;

  let bar = camViews.querySelector(":scope > .tdm-cam-quick-bar");
  const hasAny = Object.keys(layouts).length > 0;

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

export async function dockCamera(userId) {
  if (!userId) return;
  const layouts = getLayouts();
  delete layouts[userId];
  await saveLayouts(layouts);
  const el = document.querySelector(`#camera-views .camera-view[data-user="${userId}"]`);
  applyFloatStyleToCard(el, null);
}

export async function resetAllFloatingCameras() {
  await saveLayouts({});
  document.querySelectorAll("#camera-views .camera-view[data-user]").forEach((el) => {
    applyFloatStyleToCard(el, null);
  });
}

function startDragFloating(ev, cardEl, userId) {
  if (!isFloatingAllowedNow() || ev.button !== 0) return;
  ev.preventDefault();
  ev.stopPropagation();

  const rect = cardEl.getBoundingClientRect();
  const startMouseX = ev.clientX;
  const startMouseY = ev.clientY;
  const startX = rect.left;
  const startY = rect.top;
  const currentW = Math.min(MAX_FLOAT_W, Math.max(MIN_FLOAT_W, Math.round(rect.width)));
  _topZIndex += 1;

  let latest = clampPosition(startX, startY, currentW);
  latest.z = _topZIndex;
  applyFloatStyleToCard(cardEl, latest);
  document.body.classList.add("tdm-cam-is-dragging-float");

  const onMove = (moveEv) => {
    const dx = moveEv.clientX - startMouseX;
    const dy = moveEv.clientY - startMouseY;
    latest = clampPosition(startX + dx, startY + dy, currentW);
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
  if (!isFloatingAllowedNow() || ev.button !== 0) return;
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

  const onMove = (moveEv) => {
    const dx = moveEv.clientX - startMouseX;
    latest = clampPosition(startX, startY, startW + dx);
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

function decorateCameraCard(cardEl, layouts) {
  const userId = cardEl?.dataset?.user;
  if (!userId) return;

  if (!cardEl.querySelector(":scope > .tdm-cam-float-controls")) {
    const controls = document.createElement("div");
    controls.className = "tdm-cam-float-controls";
    controls.innerHTML = `
      <button type="button" class="tdm-cam-float-btn" data-action="drag-camera" title="${t("TDM_CAM.Float.DragTitle")}">
        <i class="fas fa-up-down-left-right"></i>
      </button>
      <button type="button" class="tdm-cam-float-btn" data-action="dock-camera" title="${t("TDM_CAM.Float.DockTitle")}" style="display:none;">
        <i class="fas fa-compress-arrows-alt"></i>
      </button>
    `;

    controls.querySelector('[data-action="drag-camera"]')?.addEventListener("pointerdown", (ev) => {
      startDragFloating(ev, cardEl, userId);
    });
    controls.querySelector('[data-action="dock-camera"]')?.addEventListener("click", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      dockCamera(userId);
    });
    cardEl.appendChild(controls);
  }

  if (!cardEl.querySelector(":scope > .tdm-cam-float-resize")) {
    const handle = document.createElement("div");
    handle.className = "tdm-cam-float-resize";
    handle.title = t("TDM_CAM.Float.ResizeTitle");
    handle.addEventListener("pointerdown", (ev) => {
      startResizeFloating(ev, cardEl, userId);
    });
    cardEl.appendChild(handle);
  }

  applyFloatStyleToCard(cardEl, layouts[userId] || null);
}

export function refreshFloatingCameras() {
  const layouts = getLayouts();
  document.querySelectorAll("#camera-views .camera-view[data-user]").forEach((el) => {
    decorateCameraCard(el, layouts);
  });
  updateResetButtonVisibility(layouts);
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

  // Reaplicar al activar/desactivar Modo Centro o Ventana Externa
  const observer = new MutationObserver(() => refreshFloatingCameras());
  observer.observe(document.body, { attributes: true, attributeFilter: ["class"] });

  window.TallerDeMeixCamaras = window.TallerDeMeixCamaras || {};
  window.TallerDeMeixCamaras.dockCamera = dockCamera;
  window.TallerDeMeixCamaras.resetAllFloatingCameras = resetAllFloatingCameras;
});

Hooks.on("renderCameraViews", () => {
  refreshFloatingCameras();
});
