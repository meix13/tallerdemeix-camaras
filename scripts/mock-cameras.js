/**
 * El Taller de Meix - Cámaras de Prueba (Demo local para el GM)
 *
 * Permite al Máster generar 4 cámaras virtuales animadas en su cliente local
 * y asociarles Actores/PJs del mundo para probar temas, marcos PNG, retratos,
 * cámaras flotantes y Ventana Externa sin necesidad de jugadores conectados.
 */

import { t } from "./i18n.js";
import { applyThemesToAllCameras } from "./themes.js";
import { refreshFloatingCameras } from "./floating-cameras.js";

const MOCK_COLORS = ["#e11d48", "#38bdf8", "#f59e0b", "#10b981", "#a855f7", "#ec4899", "#14b8a6"];
const MOCK_COUNT_KEY = "tallerdemeix-camaras.mockCount";
const mockUsersMap = new Map(); // mockId -> virtual user-like object
const mockTimers = new Map();   // mockId -> interval id
const mockStreams = new Map();  // mockId -> MediaStream
let _mockActive = false;
let _mockCount = (() => {
  try {
    const v = Number(localStorage.getItem(MOCK_COUNT_KEY));
    if (Number.isInteger(v) && v >= 1 && v <= 7) return v;
  } catch {}
  return 4;
})();

export function getMockCount() {
  return _mockCount;
}

export function setMockCount(nextCount) {
  const clamped = Math.max(1, Math.min(7, Math.round(Number(nextCount) || 4)));
  _mockCount = clamped;
  try { localStorage.setItem(MOCK_COUNT_KEY, String(clamped)); } catch {}
  if (_mockActive) {
    stopMockCameras({ silent: true });
    startMockCameras({ silent: true });
  } else {
    updateMockButtonState();
  }
}

export function isMockActive() {
  return _mockActive;
}

export function getMockUser(id) {
  return mockUsersMap.get(id) || null;
}

export function getActiveMockUsers() {
  return Array.from(mockUsersMap.values());
}

function getAvailableActors() {
  if (!game.actors) return [];
  return [...game.actors.values()].filter((a) => a && a.name);
}

function pickInitialActors(count = 4) {
  const all = getAvailableActors();
  const withImg = all.filter((a) => a.img && !String(a.img).includes("mystery-man"));
  const rest = all.filter((a) => !withImg.includes(a));
  return [...withImg, ...rest].slice(0, count);
}

function createAnimatedStream(label, colorHex, seed) {
  const cv = document.createElement("canvas");
  cv.width = 640;
  cv.height = 480;
  const ctx = cv.getContext("2d");
  let tick = seed * 37;

  const draw = () => {
    tick += 0.045;
    const g = ctx.createLinearGradient(0, 0, 640, 480);
    g.addColorStop(0, "#1c1625");
    g.addColorStop(1, colorHex);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 640, 480);

    ctx.fillStyle = "rgba(255,255,255,0.14)";
    ctx.beginPath();
    ctx.arc(320 + Math.sin(tick) * 95, 210 + Math.cos(tick * 0.7) * 45, 72, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "rgba(255,255,255,0.88)";
    ctx.font = "bold 28px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(label, 320, 235);
    ctx.font = "600 16px sans-serif";
    ctx.fillStyle = "rgba(255,255,255,0.65)";
    ctx.fillText("DEMO CAM · 4:3", 320, 268);
  };

  draw();
  const timer = setInterval(draw, 110);
  const stream = cv.captureStream(15);
  return { stream, timer };
}

function makeMockUser(index, actor) {
  const id = `tdm-mock-${index + 1}`;
  const color = MOCK_COLORS[index % MOCK_COLORS.length];
  const baseName = actor?.name || `${t("TDM_CAM.Mock.PlayerPrefix")} ${index + 1}`;

  return {
    id,
    isGM: false,
    isMock: true,
    name: baseName,
    color: { css: color, toString: () => color },
    avatar: actor?.img || "icons/svg/mystery-man.svg",
    character: actor
      ? { id: actor.id, name: actor.name, img: actor.img, prototypeToken: actor.prototypeToken }
      : null,
    getFlag: () => undefined
  };
}

function updateMockUserActor(mockId, actorId) {
  const mock = mockUsersMap.get(mockId);
  if (!mock) return;
  const actor = actorId ? game.actors?.get(actorId) : null;
  const idx = Number(mockId.replace("tdm-mock-", "")) - 1;

  mock.character = actor
    ? { id: actor.id, name: actor.name, img: actor.img, prototypeToken: actor.prototypeToken }
    : null;
  mock.avatar = actor?.img || "icons/svg/mystery-man.svg";
  mock.name = actor?.name || `${t("TDM_CAM.Mock.PlayerPrefix")} ${idx + 1}`;

  const view = document.querySelector(`#camera-views .camera-view[data-user="${mockId}"]`);
  const nameEl = view?.querySelector(".player-name");
  if (nameEl) nameEl.textContent = mock.name;

  applyThemesToAllCameras();
  window.dispatchEvent(new CustomEvent("tdm-cam-theme-changed", { detail: { userId: mockId } }));
}

function renderMockCamerasIntoDOM() {
  if (!_mockActive) return;
  const container =
    document.querySelector("#camera-views .camera-container") ||
    document.querySelector("#camera-views .camera-grid") ||
    document.querySelector("#camera-views .scrollable") ||
    document.querySelector("#camera-views");
  if (!container) return;

  const isV12 = Number(game.release?.generation || 12) < 13;
  const actors = getAvailableActors();

  for (const mock of mockUsersMap.values()) {
    if (document.querySelector(`#camera-views .camera-view[data-user="${mock.id}"]`)) continue;

    const view = document.createElement("div");
    view.className = isV12 ? "camera-view camera-box-dock tdm-mock-cam" : "camera-view tdm-mock-cam";
    view.dataset.user = mock.id;
    view.innerHTML = `
      <div class="video-container">
        <video class="user-camera" autoplay muted playsinline></video>
      </div>
      <div class="bottom">
        <span class="player-name"></span>
      </div>
    `;
    const nameSpan = view.querySelector(".player-name");
    if (nameSpan) nameSpan.textContent = mock.name;

    // Selector discreto de PJ en la esquina superior izquierda de cada cámara demo
    if (actors.length > 0) {
      const sel = document.createElement("select");
      sel.className = "tdm-mock-actor-select";
      sel.title = t("TDM_CAM.Mock.SelectActorTitle");
      sel.style.cssText =
        "position:absolute;top:6px;left:6px;z-index:16;max-width:120px;height:22px;padding:0 4px;border-radius:5px;border:1px solid rgba(217,138,71,0.55);background:rgba(18,14,24,0.88);color:#efe6d8;font-size:10px;cursor:pointer;";
      const emptyOpt = document.createElement("option");
      emptyOpt.value = "";
      emptyOpt.textContent = `— ${t("TDM_CAM.Mock.NoActor")} —`;
      sel.appendChild(emptyOpt);
      for (const a of actors) {
        const opt = document.createElement("option");
        opt.value = a.id;
        opt.textContent = a.name;
        if (mock.character?.id === a.id) opt.selected = true;
        sel.appendChild(opt);
      }
      sel.addEventListener("pointerdown", (e) => e.stopPropagation());
      sel.addEventListener("click", (e) => e.stopPropagation());
      sel.addEventListener("change", (e) => updateMockUserActor(mock.id, e.currentTarget.value));
      view.appendChild(sel);
    }

    const vid = view.querySelector("video");
    const stream = mockStreams.get(mock.id);
    if (vid && stream) {
      vid.srcObject = stream;
      vid.play().catch(() => {});
    }

    container.appendChild(view);
  }

  applyThemesToAllCameras();
  refreshFloatingCameras();
}

export function startMockCameras({ silent = false } = {}) {
  if (!game.user?.isGM) return;
  if (_mockActive) return;

  const camViews = document.getElementById("camera-views");
  if (!camViews) {
    ui.notifications?.warn(t("TDM_CAM.Mock.NoCameraViews"));
    return;
  }

  _mockActive = true;
  const count = _mockCount;
  const initialActors = pickInitialActors(count);

  for (let i = 0; i < count; i++) {
    const actor = initialActors[i] || null;
    const mock = makeMockUser(i, actor);
    const { stream, timer } = createAnimatedStream(mock.name, MOCK_COLORS[i % MOCK_COLORS.length], i + 1);
    mockUsersMap.set(mock.id, mock);
    mockTimers.set(mock.id, timer);
    mockStreams.set(mock.id, stream);
  }

  renderMockCamerasIntoDOM();
  updateMockButtonState();
  window.dispatchEvent(new CustomEvent("tdm-cam-theme-changed", { detail: { mock: true, count } }));
  window.TallerDeMeixCamaras?.refreshLayout?.();
  if (!silent) ui.notifications?.info(t("TDM_CAM.Mock.Started"));
}

export function stopMockCameras({ silent = false } = {}) {
  _mockActive = false;
  for (const timer of mockTimers.values()) clearInterval(timer);
  for (const stream of mockStreams.values()) {
    stream.getTracks().forEach((tr) => tr.stop());
  }
  mockTimers.clear();
  mockStreams.clear();
  mockUsersMap.clear();

  document.querySelectorAll("#camera-views .camera-view.tdm-mock-cam").forEach((el) => el.remove());
  updateMockButtonState();
  window.dispatchEvent(new CustomEvent("tdm-cam-theme-changed", { detail: { mock: false } }));
  window.TallerDeMeixCamaras?.refreshLayout?.();
  void silent;
}

export function toggleMockCameras() {
  if (_mockActive) {
    stopMockCameras();
  } else {
    startMockCameras();
  }
}

function updateMockButtonState() {
  const btn = document.querySelector('#camera-views .tdm-cam-quick-bar [data-action="toggle-mock-cams"]');
  if (btn) {
    btn.classList.toggle("is-active", _mockActive);
    const label = btn.querySelector("span");
    if (label) label.textContent = _mockActive ? t("TDM_CAM.Mock.BtnStop") : t("TDM_CAM.Mock.BtnStart");
  }
  document.querySelectorAll(".tdm-mock-count-select").forEach((sel) => {
    sel.style.display = _mockActive ? "" : "none";
    if (Number(sel.value) !== _mockCount) sel.value = String(_mockCount);
  });
}

function buildMockCountSelect() {
  const sel = document.createElement("select");
  sel.className = "tdm-mock-count-select";
  sel.title = "Número de cámaras demo adicionales (1–7)";
  sel.style.cssText =
    `display:${_mockActive ? "" : "none"};height:22px;padding:0 4px;border-radius:5px;border:1px solid rgba(217,138,71,0.55);background:rgba(18,14,24,0.92);color:#f5d7a3;font-size:11px;font-weight:700;cursor:pointer;`;
  for (let n = 1; n <= 7; n++) {
    const opt = document.createElement("option");
    opt.value = String(n);
    opt.textContent = `+${n} Demo`;
    if (n === _mockCount) opt.selected = true;
    sel.appendChild(opt);
  }
  sel.addEventListener("pointerdown", (e) => e.stopPropagation());
  sel.addEventListener("click", (e) => e.stopPropagation());
  sel.addEventListener("change", (e) => setMockCount(Number(e.currentTarget.value)));
  return sel;
}

function injectMockButton() {
  if (!game.user?.isGM) return;
  const camViews = document.getElementById("camera-views");
  if (!camViews) return;

  let bar = camViews.querySelector(":scope > .tdm-cam-quick-bar");
  if (!bar) {
    bar = document.createElement("div");
    bar.className = "tdm-cam-quick-bar";
    camViews.prepend(bar);
  }

  if (!bar.querySelector('[data-action="toggle-mock-cams"]')) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `tdm-cam-quick-btn${_mockActive ? " is-active" : ""}`;
    btn.dataset.action = "toggle-mock-cams";
    btn.title = t("TDM_CAM.Mock.BtnTitle");
    btn.innerHTML = `<i class="fas fa-flask"></i><span>${_mockActive ? t("TDM_CAM.Mock.BtnStop") : t("TDM_CAM.Mock.BtnStart")}</span>`;
    btn.addEventListener("click", (ev) => {
      ev.preventDefault();
      toggleMockCameras();
    });
    bar.appendChild(btn);
  }
  if (!bar.querySelector(".tdm-mock-count-select")) {
    bar.appendChild(buildMockCountSelect());
  }

  // También añadir el selector compacto en la barra superior de Modo Conversación si existe
  const gmBar = document.getElementById("do-cam-gm-bar");
  if (gmBar && !gmBar.querySelector(".tdm-mock-count-select")) {
    gmBar.appendChild(buildMockCountSelect());
  }
}

Hooks.on("renderCameraViews", () => {
  injectMockButton();
  if (_mockActive) {
    renderMockCamerasIntoDOM();
    window.TallerDeMeixCamaras?.refreshLayout?.();
  }
});

Hooks.once("ready", () => {
  injectMockButton();
  window.TallerDeMeixCamaras = window.TallerDeMeixCamaras || {};
  window.TallerDeMeixCamaras.toggleMockCameras = toggleMockCameras;
  window.TallerDeMeixCamaras.startMockCameras = startMockCameras;
  window.TallerDeMeixCamaras.stopMockCameras = stopMockCameras;
  window.TallerDeMeixCamaras.setMockCount = setMockCount;
  window.TallerDeMeixCamaras.getMockCount = getMockCount;
  window.TallerDeMeixCamaras.getMockUser = getMockUser;
});
