/**
 * El Taller de Meix - Editor Visual de Tema Personalizado para Cámaras (v2.0)
 *
 * Permite a cada jugador (y al GM) personalizar su marco PNG transparente,
 * tipografía local, tamaño, color, posición X/Y, alineación, sombras y retrato
 * del PJ en esquina inferior (con auto-alineación de texto).
 */

import { t } from "./i18n.js";
import { TALLER_FRAME_EXT } from "./taller-frames-override.js";
import {
  AVAILABLE_FONTS,
  CAM_MODULE_ID,
  DEFAULT_CUSTOM_THEME,
  TEMPLATE_FRAME_PATH,
  buildFrameShadowCss,
  buildTextShadowCss,
  getCharacterPortraitForUser,
  getFontStack,
  getUserCustomTheme,
  getWorldAspectRatio,
  getWorldPortraitConfig,
  getWorldTheme,
  isPlayerCustomAllowed,
  normalizeCustomTheme,
  saveUserCustomTheme
} from "./themes.js";

function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function getFilePickerClass() {
  if (foundry?.applications?.apps?.FilePicker?.implementation) {
    return foundry.applications.apps.FilePicker.implementation;
  }
  if (typeof FilePicker !== "undefined") return FilePicker;
  return globalThis.FilePicker || null;
}

const PROFILES_DIR = "tdm-camaras-perfiles";
const PROFILES_FILE = "profiles.json";
const PROFILES_LS_KEY = "tdm-camaras-saved-profiles-v1";

function readProfilesFromLocalStorage() {
  try {
    const raw = localStorage.getItem(PROFILES_LS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    const list = Array.isArray(parsed) ? parsed : parsed?.profiles;
    return Array.isArray(list) ? list.filter((p) => p && p.name && p.config) : [];
  } catch {
    return [];
  }
}

async function loadSavedProfiles() {
  const FP = getFilePickerClass();
  if (FP?.browse) {
    try {
      const res = await FP.browse("data", PROFILES_DIR);
      const hasFile = (res?.files || []).some((f) => String(f).endsWith(`/${PROFILES_FILE}`) || f === PROFILES_FILE);
      if (hasFile) {
        const resp = await fetch(`${PROFILES_DIR}/${PROFILES_FILE}?t=${Date.now()}`, { cache: "no-store" });
        if (resp.ok) {
          const parsed = await resp.json();
          const list = Array.isArray(parsed) ? parsed : parsed?.profiles;
          if (Array.isArray(list)) {
            const clean = list.filter((p) => p && p.name && p.config);
            try {
              localStorage.setItem(PROFILES_LS_KEY, JSON.stringify({ profiles: clean }));
            } catch {
              // ignore quota
            }
            return clean;
          }
        }
      }
    } catch {
      // Folder may not exist yet; fall back to localStorage
    }
  }
  return readProfilesFromLocalStorage();
}

async function persistSavedProfiles(profiles) {
  const clean = Array.isArray(profiles) ? profiles : [];
  const payload = { version: 1, updatedAt: new Date().toISOString(), profiles: clean };
  try {
    localStorage.setItem(PROFILES_LS_KEY, JSON.stringify(payload));
  } catch {
    // ignore quota
  }

  const FP = getFilePickerClass();
  const canUpload = Boolean(game.user?.isGM || game.user?.can?.("FILES_UPLOAD"));
  if (FP?.upload && canUpload) {
    try {
      if (FP.createDirectory) {
        await FP.createDirectory("data", PROFILES_DIR).catch(() => {});
      }
      const file = new File([JSON.stringify(payload, null, 2)], PROFILES_FILE, { type: "application/json" });
      await FP.upload("data", PROFILES_DIR, file, {}, { notify: false });
      return "server";
    } catch (err) {
      console.warn("tallerdemeix-camaras | Could not upload profiles.json, kept in localStorage:", err);
    }
  }
  return "local";
}

function closeFoundrySettingsSheet() {
  try {
    game.settings?.sheet?.close?.();
  } catch {
    // ignore
  }
  try {
    if (foundry?.applications?.instances) {
      for (const app of foundry.applications.instances.values()) {
        if (app?.id === "client-settings" || app?.constructor?.name === "SettingsConfig") {
          app.close?.();
        }
      }
    }
  } catch {
    // ignore
  }
  try {
    for (const app of Object.values(ui.windows || {})) {
      if (app?.id === "client-settings" || app?.constructor?.name === "SettingsConfig") {
        app.close?.();
      }
    }
  } catch {
    // ignore
  }
}

function getLiveVideoStreamForUser(userId) {
  if (!userId) return null;
  try {
    const lkClient = game.webrtc?.client?._liveKitClient;
    const vTrack = lkClient?.getUserVideoTrack?.(userId);
    if (vTrack?.mediaStreamTrack && vTrack.mediaStreamTrack.readyState === "live" && !vTrack.isMuted) {
      return new MediaStream([vTrack.mediaStreamTrack]);
    }
  } catch {
    // ignore
  }
  try {
    const domVideo = document.querySelector(`#camera-views .camera-view[data-user="${userId}"] video.user-camera`);
    if (domVideo?.srcObject instanceof MediaStream) {
      const liveTracks = domVideo.srcObject.getVideoTracks().filter((tr) => tr.readyState === "live");
      if (liveTracks.length) return new MediaStream(liveTracks);
    }
  } catch {
    // ignore
  }
  return null;
}

const BUILTIN_FRAME_URLS = {
  fantasy: `modules/${CAM_MODULE_ID}/assets/frames/frame-fantasy.${TALLER_FRAME_EXT}`,
  scifi: `modules/${CAM_MODULE_ID}/assets/frames/frame-scifi.${TALLER_FRAME_EXT}`,
  confidencial: `modules/${CAM_MODULE_ID}/assets/frames/frame-confidencial.${TALLER_FRAME_EXT}`,
  camara: `modules/${CAM_MODULE_ID}/assets/frames/frame-camara.${TALLER_FRAME_EXT}`,
  credencial: `modules/${CAM_MODULE_ID}/assets/frames/frame-credencial.${TALLER_FRAME_EXT}`,
  danger: `modules/${CAM_MODULE_ID}/assets/frames/frame-danger.${TALLER_FRAME_EXT}`,
  limpio: `modules/${CAM_MODULE_ID}/assets/frames/frame-limpio.${TALLER_FRAME_EXT}`,
  claqueta: `modules/${CAM_MODULE_ID}/assets/frames/frame-claqueta.${TALLER_FRAME_EXT}`
};

export function openThemeEditorModal() {
  if (!game.user?.isGM && !isPlayerCustomAllowed()) {
    ui.notifications?.warn(t("TDM_CAM.Editor.NotAllowed"));
    return;
  }

  closeFoundrySettingsSheet();
  document.getElementById("tdm-cam-theme-editor")?.remove();

  let targetUser = game.user;
  const worldPortrait = getWorldPortraitConfig();
  const worldTheme = getWorldTheme();
  const worldAspect = getWorldAspectRatio();

  const getDraftFor = (u) => ({ ...getUserCustomTheme(u) });
  const draft = getDraftFor(targetUser);
  // Si el GM tiene activado el retrato global y no tiene override propio, precargar los valores globales en el editor
  const initShowPortrait = draft.showPortrait || (targetUser?.isGM && worldPortrait.showPortrait);
  const initPortraitSource = draft.showPortrait ? draft.portraitSource : worldPortrait.portraitSource;
  const initPortraitCorner = draft.showPortrait ? draft.portraitCorner : worldPortrait.portraitCorner;
  const initPortraitShape = draft.showPortrait ? draft.portraitShape : worldPortrait.portraitShape;
  const initPortraitPct = draft.showPortrait ? draft.portraitPct : worldPortrait.portraitPct;
  const initPortraitOffsetX = draft.showPortrait ? draft.portraitOffsetX : worldPortrait.portraitOffsetX;
  const initPortraitOffsetY = draft.showPortrait ? draft.portraitOffsetY : worldPortrait.portraitOffsetY;

  let portraitUrl = getCharacterPortraitForUser(targetUser, initPortraitSource);
  let displayName = targetUser?.character?.name || targetUser?.name || "Jugador";

  const overlay = document.createElement("div");
  overlay.id = "tdm-cam-theme-editor";
  overlay.className = "tdm-te-overlay";

  const fontOptionsHtml = AVAILABLE_FONTS.map(
    (f) => `<option value="${escapeHtml(f.id)}" ${draft.fontFamily === f.id ? "selected" : ""}>${escapeHtml(f.label)}</option>`
  ).join("");

  const userOptionsHtml = game.user?.isGM
    ? [...(game.users?.values() || [])]
        .sort((a, b) => (a.isGM === b.isGM ? a.name.localeCompare(b.name) : a.isGM ? -1 : 1))
        .map((u) => {
          const roleTag = u.isGM ? "GM" : u.character?.name || t("TDM_CAM.Mock.NoActor");
          return `<option value="${escapeHtml(u.id)}" ${u.id === targetUser.id ? "selected" : ""}>${escapeHtml(u.name)} (${escapeHtml(roleTag)})</option>`;
        })
        .join("")
    : "";

  const gmWorldThemeHtml = game.user?.isGM
    ? `
      <div class="tdm-te-section tdm-te-gm-world">
        <div class="tdm-te-grid-2">
          <div>
            <label class="tdm-te-label" for="tdm-te-world-theme">
              <i class="fas fa-crown"></i> ${escapeHtml(t("TDM_CAM.Editor.WorldThemeLabel"))}
            </label>
            <select id="tdm-te-world-theme" class="tdm-te-input">
              <option value="polaroid" ${worldTheme === "polaroid" ? "selected" : ""}>${escapeHtml(t("TDM_CAM.Themes.Polaroid"))}</option>
              <option value="fantasy" ${worldTheme === "fantasy" ? "selected" : ""}>${escapeHtml(t("TDM_CAM.Themes.Fantasy"))}</option>
              <option value="scifi" ${worldTheme === "scifi" ? "selected" : ""}>${escapeHtml(t("TDM_CAM.Themes.SciFi"))}</option>
              <option value="confidencial" ${worldTheme === "confidencial" ? "selected" : ""}>${escapeHtml(t("TDM_CAM.Themes.Confidencial"))}</option>
              <option value="camara" ${worldTheme === "camara" ? "selected" : ""}>${escapeHtml(t("TDM_CAM.Themes.Camara"))}</option>
              <option value="credencial" ${worldTheme === "credencial" ? "selected" : ""}>${escapeHtml(t("TDM_CAM.Themes.Credencial"))}</option>
              <option value="danger" ${worldTheme === "danger" ? "selected" : ""}>${escapeHtml(t("TDM_CAM.Themes.Danger"))}</option>
              <option value="limpio" ${worldTheme === "limpio" ? "selected" : ""}>${escapeHtml(t("TDM_CAM.Themes.Limpio"))}</option>
              <option value="claqueta" ${worldTheme === "claqueta" ? "selected" : ""}>${escapeHtml(t("TDM_CAM.Themes.Claqueta"))}</option>
            </select>
          </div>
          <div>
            <label class="tdm-te-label" for="tdm-te-target-user">
              <i class="fas fa-user-edit"></i> ${escapeHtml(t("TDM_CAM.Editor.TargetUserLabel"))}
            </label>
            <select id="tdm-te-target-user" class="tdm-te-input">
              ${userOptionsHtml}
            </select>
          </div>
        </div>
        <div class="tdm-te-section" style="margin-top:8px;">
          <label class="tdm-te-label" for="tdm-te-world-aspect">
            <i class="fas fa-expand"></i> ${escapeHtml(t("TDM_CAM.Editor.WorldAspectLabel"))}
          </label>
          <select id="tdm-te-world-aspect" class="tdm-te-input">
            <option value="4/3" ${worldAspect === "4/3" ? "selected" : ""}>${escapeHtml(t("TDM_CAM.Aspect.Standard43"))}</option>
            <option value="16/9" ${worldAspect === "16/9" ? "selected" : ""}>${escapeHtml(t("TDM_CAM.Aspect.Wide169"))}</option>
          </select>
        </div>
        <div class="tdm-te-section tdm-te-copy-box" style="margin-top:10px;">
          <label class="tdm-te-label" for="tdm-te-copy-from">
            <i class="fas fa-download"></i>
            <span id="tdm-te-copy-from-label">${escapeHtml(t("TDM_CAM.Editor.CopyFromLabel", { name: targetUser.name }))}</span>
          </label>
          <div class="tdm-te-file-row">
            <select id="tdm-te-copy-from" class="tdm-te-input">
              <option value="">— ${escapeHtml(t("TDM_CAM.Editor.CopyFromPlaceholder"))} —</option>
              ${userOptionsHtml}
            </select>
            <button type="button" class="tdm-te-btn-sec" id="tdm-te-copy-from-btn" title="${escapeHtml(t("TDM_CAM.Editor.CopyFromTitle"))}">
              <i class="fas fa-clone"></i> ${escapeHtml(t("TDM_CAM.Editor.CopyFromBtn"))}
            </button>
          </div>
          <div class="tdm-te-copy-all-row">
            <span class="tdm-te-copy-all-hint" id="tdm-te-copy-all-hint">
              <i class="fas fa-share-from-square"></i> ${escapeHtml(t("TDM_CAM.Editor.CopyAllHint", { name: targetUser.name }))}
            </span>
            <button type="button" class="tdm-te-btn-sec" id="tdm-te-copy-all-btn" title="${escapeHtml(t("TDM_CAM.Editor.CopyAllTitle"))}">
              <i class="fas fa-users"></i> ${escapeHtml(t("TDM_CAM.Editor.CopyAllBtn"))}
            </button>
          </div>
        </div>
      </div>
    `
    : "";

  overlay.innerHTML = `
    <div class="tdm-te-modal" role="dialog" aria-modal="true" aria-label="${escapeHtml(t("TDM_CAM.Editor.Title"))}">
      <header class="tdm-te-header">
        <div class="tdm-te-brand">
          <img src="modules/${CAM_MODULE_ID}/assets/tdm-logo.svg" alt="El Taller de Meix" />
          <div>
            <h2>${escapeHtml(t("TDM_CAM.Editor.Title"))}</h2>
            <p>${escapeHtml(t("TDM_CAM.Editor.Subtitle"))}</p>
          </div>
        </div>
        <button type="button" class="tdm-te-close" data-close aria-label="Close">✕</button>
      </header>

      <div class="tdm-te-body">
        <div class="tdm-te-preview-col">
          <a class="tdm-te-template-btn" href="${TEMPLATE_FRAME_PATH}" download="tdm-frame-template-800x600.png">
            <i class="fas fa-download"></i>
            <span>${escapeHtml(t("TDM_CAM.Editor.DownloadTemplate"))}</span>
          </a>
          <p class="tdm-te-template-hint">${escapeHtml(t("TDM_CAM.Editor.TemplateHint"))}</p>

          <div class="tdm-te-preview-box">
            <div class="tdm-te-preview-title">
              <span>${escapeHtml(t("TDM_CAM.Editor.Preview"))}</span>
              <span class="tdm-te-preview-badge" id="tdm-te-preview-badge"></span>
            </div>
            <div class="tdm-te-preview-stage">
              <div class="tdm-te-preview-card" id="tdm-te-preview-card">
                <div class="tdm-te-preview-video" id="tdm-te-preview-video">
                  <video class="tdm-te-live-video" id="tdm-te-live-video" autoplay playsinline muted></video>
                  <img class="tdm-te-fallback-avatar" id="tdm-te-fallback-avatar" alt="" />
                  <i class="fas fa-video"></i>
                  <span>4 : 3</span>
                </div>
                <div class="tdm-cam-frame-overlay" id="tdm-te-preview-frame"></div>
                <div class="tdm-cam-portrait-badge" id="tdm-te-preview-portrait" style="display:none;">
                  <img src="${escapeHtml(portraitUrl)}" alt="" />
                </div>
                <div class="tdm-te-preview-name" id="tdm-te-preview-name">${escapeHtml(displayName)}</div>
              </div>
            </div>
          </div>
        </div>

        <div class="tdm-te-form-col">
          ${gmWorldThemeHtml}

          <!-- Perfiles guardados (reutilizables en cualquier mundo) -->
          <div class="tdm-te-profiles-bar">
            <label class="tdm-te-label" for="tdm-te-profile-select">
              <i class="fas fa-bookmark"></i> ${escapeHtml(t("TDM_CAM.Editor.ProfilesLabel"))}
            </label>
            <div class="tdm-te-file-row">
              <select id="tdm-te-profile-select" class="tdm-te-input">
                <option value="">— ${escapeHtml(t("TDM_CAM.Editor.ProfilesEmpty"))} —</option>
              </select>
              <button type="button" class="tdm-te-btn-sec" id="tdm-te-profile-load" title="${escapeHtml(t("TDM_CAM.Editor.ProfileLoadTitle"))}">
                <i class="fas fa-folder-open"></i> ${escapeHtml(t("TDM_CAM.Editor.ProfileLoadBtn"))}
              </button>
              <button type="button" class="tdm-te-btn-sec" id="tdm-te-profile-save-open" title="${escapeHtml(t("TDM_CAM.Editor.ProfileSaveTitle"))}">
                <i class="fas fa-bookmark"></i> ${escapeHtml(t("TDM_CAM.Editor.ProfileSaveBtn"))}
              </button>
              <button type="button" class="tdm-te-btn-sec tdm-te-btn-icon" id="tdm-te-profile-del" title="${escapeHtml(t("TDM_CAM.Editor.ProfileDeleteTitle"))}">
                <i class="fas fa-trash"></i>
              </button>
            </div>
            <div class="tdm-te-file-row tdm-te-profile-save-row" id="tdm-te-profile-save-row" style="display:none;">
              <input type="text" id="tdm-te-profile-name" class="tdm-te-input" placeholder="${escapeHtml(t("TDM_CAM.Editor.ProfileNamePlaceholder"))}" />
              <button type="button" class="tdm-te-btn-primary" id="tdm-te-profile-save-confirm">
                <i class="fas fa-check"></i> ${escapeHtml(t("TDM_CAM.Editor.ProfileConfirmSave"))}
              </button>
              <button type="button" class="tdm-te-btn-sec tdm-te-btn-icon" id="tdm-te-profile-save-cancel" title="${escapeHtml(t("TDM_CAM.Editor.Cancel"))}">
                <i class="fas fa-times"></i>
              </button>
            </div>
          </div>

          <!-- Pestañas clásicas conectadas al contenedor inferior -->
          <div class="tdm-te-tabs-shell">
            <div class="tdm-te-tabs" role="tablist">
              <button type="button" class="tdm-te-tab ${!draft.enabled ? "is-active" : ""}" data-te-tab="portrait" role="tab">
                <i class="fas fa-id-badge"></i> ${escapeHtml(t("TDM_CAM.Editor.TabPortrait"))}
              </button>
              <button type="button" class="tdm-te-tab ${draft.enabled ? "is-active" : ""}" data-te-tab="custom" role="tab">
                <i class="fas fa-paintbrush"></i> ${escapeHtml(t("TDM_CAM.Editor.TabCustom"))}
              </button>
            </div>

            <div class="tdm-te-tab-panel-wrap">
          <!-- PESTAÑA: TEMA PERSONALIZADO (orden: Activar -> Marco -> Cámara -> Texto) -->
          <div class="tdm-te-custom-panel" id="tdm-te-custom-panel" style="${draft.enabled ? "" : "display:none;"}">
            <!-- 1. Activar tema personalizado -->
            <label class="tdm-te-check-row tdm-te-enable-row">
              <input type="checkbox" id="tdm-te-enabled" ${draft.enabled ? "checked" : ""} />
              <span><strong>${escapeHtml(t("TDM_CAM.Editor.EnableCustom"))}</strong></span>
            </label>

            <!-- 2. Ajustes del marco -->
            <div class="tdm-te-group tdm-te-custom-only" id="tdm-te-group-frame">
              <div class="tdm-te-group-title">
                <i class="fas fa-border-all"></i> ${escapeHtml(t("TDM_CAM.Editor.SectionFrame"))}
              </div>
              <div class="tdm-te-section">
                <label class="tdm-te-label" for="tdm-te-frame-img">${escapeHtml(t("TDM_CAM.Editor.FrameImg"))}</label>
                <div class="tdm-te-file-row">
                  <input type="text" id="tdm-te-frame-img" class="tdm-te-input" value="${escapeHtml(draft.frameImg)}" placeholder="modules/.../mi-marco.png" />
                  <button type="button" class="tdm-te-btn-sec" id="tdm-te-pick-frame" title="FilePicker">
                    <i class="fas fa-folder-open"></i>
                  </button>
                  <button type="button" class="tdm-te-btn-sec" id="tdm-te-clear-frame" title="${escapeHtml(t("TDM_CAM.Editor.ClearFrame"))}">
                    <i class="fas fa-times"></i>
                  </button>
                </div>
              </div>
              <div class="tdm-te-section" style="margin-top:8px;">
                <label class="tdm-te-label">${escapeHtml(t("TDM_CAM.Editor.FrameShadow"))}: <strong id="tdm-te-fshadow-val">${draft.frameShadow}%</strong></label>
                <input type="range" id="tdm-te-fshadow" min="0" max="100" step="5" value="${draft.frameShadow}" class="tdm-te-range" />
              </div>
            </div>

            <!-- 3. Ajustes de la cámara (formato 4:3 o 16:9 + tamaño y posición) -->
            <div class="tdm-te-group" id="tdm-te-group-camera">
              <div class="tdm-te-group-title">
                <i class="fas fa-video"></i> ${escapeHtml(t("TDM_CAM.Editor.SectionCamera"))}
              </div>
              <div class="tdm-te-section">
                <label class="tdm-te-label" for="tdm-te-cam-aspect">
                  <i class="fas fa-arrows-left-right"></i> ${escapeHtml(t("TDM_CAM.Editor.UserAspectLabel"))}
                </label>
                <select id="tdm-te-cam-aspect" class="tdm-te-input">
                  <option value="auto" ${draft.cameraAspect === "auto" ? "selected" : ""}>${escapeHtml(t("TDM_CAM.Aspect.Auto"))}</option>
                  <option value="4/3" ${draft.cameraAspect === "4/3" ? "selected" : ""}>${escapeHtml(t("TDM_CAM.Aspect.Standard43"))}</option>
                  <option value="16/9" ${draft.cameraAspect === "16/9" ? "selected" : ""}>${escapeHtml(t("TDM_CAM.Aspect.Wide169"))}</option>
                </select>
              </div>
              <div class="tdm-te-custom-only" id="tdm-te-video-fit-controls" style="margin-top:8px;">
                <div class="tdm-te-section">
                  <label class="tdm-te-label">${escapeHtml(t("TDM_CAM.Editor.VideoScale"))}: <strong id="tdm-te-vscale-val">${draft.videoScale}%</strong></label>
                  <input type="range" id="tdm-te-vscale" min="40" max="130" step="1" value="${draft.videoScale}" class="tdm-te-range" />
                </div>
                <div class="tdm-te-grid-2" style="margin-top:6px;">
                  <div class="tdm-te-section">
                    <label class="tdm-te-label">${escapeHtml(t("TDM_CAM.Editor.VideoOffsetX"))}: <strong id="tdm-te-voffsetx-val">${draft.videoOffsetX}%</strong></label>
                    <input type="range" id="tdm-te-voffsetx" min="-40" max="40" step="0.5" value="${draft.videoOffsetX}" class="tdm-te-range" />
                  </div>
                  <div class="tdm-te-section">
                    <label class="tdm-te-label">${escapeHtml(t("TDM_CAM.Editor.VideoOffsetY"))}: <strong id="tdm-te-voffsety-val">${draft.videoOffsetY}%</strong></label>
                    <input type="range" id="tdm-te-voffsety" min="-40" max="40" step="0.5" value="${draft.videoOffsetY}" class="tdm-te-range" />
                  </div>
                </div>
              </div>
            </div>

            <!-- 4. Ajustes del texto (activar/desactivar + tamaños y posiciones) -->
            <div class="tdm-te-group tdm-te-custom-only" id="tdm-te-group-text">
              <div class="tdm-te-group-title">
                <i class="fas fa-font"></i> ${escapeHtml(t("TDM_CAM.Editor.SectionText"))}
              </div>
              <label class="tdm-te-check-row" style="margin-bottom:8px;">
                <input type="checkbox" id="tdm-te-hide-name" ${draft.hideName ? "checked" : ""} />
                <span>${escapeHtml(t("TDM_CAM.Editor.HideName"))}</span>
              </label>
              <div id="tdm-te-text-controls">
                <div class="tdm-te-grid-2">
                  <div class="tdm-te-section">
                    <label class="tdm-te-label" for="tdm-te-font">${escapeHtml(t("TDM_CAM.Editor.Font"))}</label>
                    <select id="tdm-te-font" class="tdm-te-input">${fontOptionsHtml}</select>
                  </div>
                  <div class="tdm-te-section">
                    <label class="tdm-te-label" for="tdm-te-color">${escapeHtml(t("TDM_CAM.Editor.TextColor"))}</label>
                    <input type="color" id="tdm-te-color" class="tdm-te-color" value="${escapeHtml(draft.textColor)}" />
                  </div>
                </div>
                <div class="tdm-te-grid-2" style="margin-top:6px;">
                  <div class="tdm-te-section">
                    <label class="tdm-te-label">${escapeHtml(t("TDM_CAM.Editor.FontSize"))}: <strong id="tdm-te-fontsize-val">${draft.fontSize}px</strong></label>
                    <input type="range" id="tdm-te-fontsize" min="10" max="36" step="1" value="${draft.fontSize}" class="tdm-te-range" />
                  </div>
                  <div class="tdm-te-section">
                    <label class="tdm-te-label">${escapeHtml(t("TDM_CAM.Editor.SidebarFontSize"))}: <strong id="tdm-te-sfontsize-val">${draft.sidebarFontSize}px</strong></label>
                    <input type="range" id="tdm-te-sfontsize" min="8" max="24" step="1" value="${draft.sidebarFontSize}" class="tdm-te-range" />
                  </div>
                </div>
                <div class="tdm-te-grid-2" style="margin-top:6px;">
                  <div class="tdm-te-section">
                    <label class="tdm-te-label" for="tdm-te-align">${escapeHtml(t("TDM_CAM.Editor.TextAlign"))}</label>
                    <select id="tdm-te-align" class="tdm-te-input">
                      <option value="left" ${draft.textAlign === "left" ? "selected" : ""}>${escapeHtml(t("TDM_CAM.Editor.AlignLeft"))}</option>
                      <option value="center" ${draft.textAlign === "center" ? "selected" : ""}>${escapeHtml(t("TDM_CAM.Editor.AlignCenter"))}</option>
                      <option value="right" ${draft.textAlign === "right" ? "selected" : ""}>${escapeHtml(t("TDM_CAM.Editor.AlignRight"))}</option>
                    </select>
                  </div>
                  <div class="tdm-te-section">
                    <label class="tdm-te-label">${escapeHtml(t("TDM_CAM.Editor.TextShadow"))}: <strong id="tdm-te-tshadow-val">${draft.textShadow}%</strong></label>
                    <input type="range" id="tdm-te-tshadow" min="0" max="100" step="5" value="${draft.textShadow}" class="tdm-te-range" />
                  </div>
                </div>
                <div class="tdm-te-grid-2" style="margin-top:6px;">
                  <div class="tdm-te-section">
                    <label class="tdm-te-label">${escapeHtml(t("TDM_CAM.Editor.OffsetY"))}: <strong id="tdm-te-offsety-val">${draft.offsetY}px</strong></label>
                    <input type="range" id="tdm-te-offsety" min="-80" max="80" step="1" value="${draft.offsetY}" class="tdm-te-range" />
                  </div>
                  <div class="tdm-te-section">
                    <label class="tdm-te-label">${escapeHtml(t("TDM_CAM.Editor.SidebarOffsetY"))}: <strong id="tdm-te-soffsety-val">${draft.sidebarOffsetY}px</strong></label>
                    <input type="range" id="tdm-te-soffsety" min="-40" max="40" step="1" value="${draft.sidebarOffsetY}" class="tdm-te-range" />
                  </div>
                </div>
                <div class="tdm-te-section" style="margin-top:6px;">
                  <label class="tdm-te-label">${escapeHtml(t("TDM_CAM.Editor.OffsetX"))}: <strong id="tdm-te-offsetx-val">${draft.offsetX}px</strong></label>
                  <input type="range" id="tdm-te-offsetx" min="-80" max="80" step="1" value="${draft.offsetX}" class="tdm-te-range" />
                </div>
              </div>
            </div>
          </div>

          <!-- 5. Ajustes del retrato (visible en pestaña Retrato/Token) -->
          <div class="tdm-te-group tdm-te-portrait-box" id="tdm-te-group-portrait" style="${draft.enabled ? "display:none;" : ""}">
            <div class="tdm-te-group-title">
              <i class="fas fa-user-circle"></i> ${escapeHtml(t("TDM_CAM.Editor.SectionPortrait"))}
            </div>
            <label class="tdm-te-check-row">
              <input type="checkbox" id="tdm-te-show-portrait" ${initShowPortrait ? "checked" : ""} />
              <span><strong>${escapeHtml(t("TDM_CAM.Editor.ShowPortrait"))}</strong></span>
            </label>
            ${
              game.user?.isGM
                ? `<label class="tdm-te-check-row" style="margin-top:4px;font-size:11.5px;color:#f0ab67;">
                    <input type="checkbox" id="tdm-te-world-portrait" ${worldPortrait.showPortrait ? "checked" : ""} />
                    <span>${escapeHtml(t("TDM_CAM.Editor.ApplyPortraitWorld"))}</span>
                  </label>`
                : ""
            }
            <div id="tdm-te-portrait-controls">
              <div class="tdm-te-section" style="margin-top:8px;">
                <label class="tdm-te-label" for="tdm-te-portrait-source">${escapeHtml(t("TDM_CAM.Editor.PortraitSource"))}</label>
                <select id="tdm-te-portrait-source" class="tdm-te-input">
                  <option value="portrait" ${initPortraitSource === "portrait" ? "selected" : ""}>${escapeHtml(t("TDM_CAM.Editor.SourcePortrait"))}</option>
                  <option value="token" ${initPortraitSource === "token" ? "selected" : ""}>${escapeHtml(t("TDM_CAM.Editor.SourceToken"))}</option>
                </select>
              </div>
              <div class="tdm-te-grid-2" style="margin-top:8px;">
                <div>
                  <label class="tdm-te-label" for="tdm-te-portrait-corner">${escapeHtml(t("TDM_CAM.Editor.PortraitCorner"))}</label>
                  <select id="tdm-te-portrait-corner" class="tdm-te-input">
                    <option value="bottom-left" ${initPortraitCorner === "bottom-left" ? "selected" : ""}>${escapeHtml(t("TDM_CAM.Editor.CornerLeft"))}</option>
                    <option value="bottom-right" ${initPortraitCorner === "bottom-right" ? "selected" : ""}>${escapeHtml(t("TDM_CAM.Editor.CornerRight"))}</option>
                  </select>
                </div>
                <div>
                  <label class="tdm-te-label" for="tdm-te-portrait-shape">${escapeHtml(t("TDM_CAM.Editor.PortraitShape"))}</label>
                  <select id="tdm-te-portrait-shape" class="tdm-te-input">
                    <option value="circle" ${initPortraitShape === "circle" ? "selected" : ""}>${escapeHtml(t("TDM_CAM.Editor.ShapeCircle"))}</option>
                    <option value="square" ${initPortraitShape === "square" ? "selected" : ""}>${escapeHtml(t("TDM_CAM.Editor.ShapeSquare"))}</option>
                    <option value="none" ${initPortraitShape === "none" ? "selected" : ""}>${escapeHtml(t("TDM_CAM.Editor.ShapeNone"))}</option>
                  </select>
                </div>
              </div>
              <div class="tdm-te-section" style="margin-top:8px;">
                <label class="tdm-te-label">${escapeHtml(t("TDM_CAM.Editor.PortraitSize"))}: <strong id="tdm-te-ppct-val">${initPortraitPct}%</strong></label>
                <input type="range" id="tdm-te-ppct" min="12" max="34" step="1" value="${initPortraitPct}" class="tdm-te-range" />
              </div>
              <div class="tdm-te-grid-2" style="margin-top:6px;">
                <div class="tdm-te-section">
                  <label class="tdm-te-label">${escapeHtml(t("TDM_CAM.Editor.PortraitOffsetX"))}: <strong id="tdm-te-pox-val">${initPortraitOffsetX}%</strong></label>
                  <input type="range" id="tdm-te-pox" min="-60" max="60" step="2" value="${initPortraitOffsetX}" class="tdm-te-range" />
                </div>
                <div class="tdm-te-section">
                  <label class="tdm-te-label">${escapeHtml(t("TDM_CAM.Editor.PortraitOffsetY"))}: <strong id="tdm-te-poy-val">${initPortraitOffsetY}%</strong></label>
                  <input type="range" id="tdm-te-poy" min="-60" max="60" step="2" value="${initPortraitOffsetY}" class="tdm-te-range" />
                </div>
              </div>
            </div>
          </div>
            </div>
          </div>
        </div>
      </div>

      <footer class="tdm-te-footer">
        <div class="tdm-te-footer-right">
          <button type="button" class="tdm-te-btn-sec" id="tdm-te-reset">
            <i class="fas fa-undo"></i> ${escapeHtml(t("TDM_CAM.Editor.Reset"))}
          </button>
          <button type="button" class="tdm-te-btn-sec tdm-te-btn-icon tdm-te-btn-subtle" id="tdm-te-export" title="${escapeHtml(t("TDM_CAM.Editor.ExportTitle"))}">
            <i class="fas fa-file-export"></i>
          </button>
          <button type="button" class="tdm-te-btn-sec tdm-te-btn-icon tdm-te-btn-subtle" id="tdm-te-import" title="${escapeHtml(t("TDM_CAM.Editor.ImportTitle"))}">
            <i class="fas fa-file-import"></i>
          </button>
          <input type="file" id="tdm-te-import-file" accept=".json,application/json" style="display:none;" />
        </div>
        <div class="tdm-te-footer-right">
          <button type="button" class="tdm-te-btn-sec" data-close>${escapeHtml(t("TDM_CAM.Editor.Cancel"))}</button>
          <button type="button" class="tdm-te-btn-primary" id="tdm-te-save">
            <i class="fas fa-save"></i> ${escapeHtml(t("TDM_CAM.Editor.Save"))}
          </button>
        </div>
      </footer>
    </div>
  `;

  const $ = (sel) => overlay.querySelector(sel);

  const readForm = () =>
    normalizeCustomTheme({
      enabled: $("#tdm-te-enabled")?.checked,
      hideName: $("#tdm-te-hide-name")?.checked,
      frameImg: $("#tdm-te-frame-img")?.value,
      fontFamily: $("#tdm-te-font")?.value,
      fontSize: $("#tdm-te-fontsize")?.value,
      sidebarFontSize: $("#tdm-te-sfontsize")?.value,
      textColor: $("#tdm-te-color")?.value,
      textAlign: $("#tdm-te-align")?.value,
      offsetX: $("#tdm-te-offsetx")?.value,
      offsetY: $("#tdm-te-offsety")?.value,
      sidebarOffsetY: $("#tdm-te-soffsety")?.value,
      textShadow: $("#tdm-te-tshadow")?.value,
      frameShadow: $("#tdm-te-fshadow")?.value,
      showPortrait: $("#tdm-te-show-portrait")?.checked,
      portraitSource: $("#tdm-te-portrait-source")?.value || "portrait",
      portraitCorner: $("#tdm-te-portrait-corner")?.value,
      portraitShape: $("#tdm-te-portrait-shape")?.value,
      portraitPct: $("#tdm-te-ppct")?.value,
      portraitOffsetX: $("#tdm-te-pox")?.value ?? 0,
      portraitOffsetY: $("#tdm-te-poy")?.value ?? 0,
      videoScale: $("#tdm-te-vscale")?.value ?? 100,
      videoOffsetX: $("#tdm-te-voffsetx")?.value ?? 0,
      videoOffsetY: $("#tdm-te-voffsety")?.value ?? 0,
      cameraAspect: $("#tdm-te-cam-aspect")?.value || "auto"
    });

  const attachLivePreviewMedia = (u) => {
    const videoWrap = $("#tdm-te-preview-video");
    const videoEl = $("#tdm-te-live-video");
    const avatarEl = $("#tdm-te-fallback-avatar");
    if (!videoWrap || !videoEl) return;

    const uid = u?.id || game.user?.id;
    const stream = getLiveVideoStreamForUser(uid);
    if (stream) {
      videoEl.srcObject = stream;
      videoEl.play?.().catch(() => {});
      videoWrap.classList.add("has-live");
      videoWrap.classList.remove("has-avatar");
    } else {
      videoEl.srcObject = null;
      videoWrap.classList.remove("has-live");
      const fallbackImg = u?.avatar || getCharacterPortraitForUser(u) || "";
      if (fallbackImg && avatarEl) {
        avatarEl.setAttribute("src", fallbackImg);
        videoWrap.classList.add("has-avatar");
      } else {
        videoWrap.classList.remove("has-avatar");
      }
    }
  };

  const applyDraftToFormFields = (d) => {
    $("#tdm-te-enabled").checked = d.enabled;
    $("#tdm-te-hide-name").checked = d.hideName;
    $("#tdm-te-frame-img").value = d.frameImg;
    $("#tdm-te-font").value = d.fontFamily;
    $("#tdm-te-fontsize").value = String(d.fontSize);
    $("#tdm-te-sfontsize").value = String(d.sidebarFontSize);
    $("#tdm-te-color").value = d.textColor;
    $("#tdm-te-align").value = d.textAlign;
    $("#tdm-te-offsetx").value = String(d.offsetX);
    $("#tdm-te-offsety").value = String(d.offsetY);
    $("#tdm-te-soffsety").value = String(d.sidebarOffsetY);
    $("#tdm-te-tshadow").value = String(d.textShadow);
    $("#tdm-te-fshadow").value = String(d.frameShadow);
    $("#tdm-te-show-portrait").checked = d.showPortrait;
    if ($("#tdm-te-portrait-source")) $("#tdm-te-portrait-source").value = d.portraitSource || "portrait";
    $("#tdm-te-portrait-corner").value = d.portraitCorner;
    $("#tdm-te-portrait-shape").value = d.portraitShape;
    $("#tdm-te-ppct").value = String(d.portraitPct);
    if ($("#tdm-te-pox")) $("#tdm-te-pox").value = String(d.portraitOffsetX ?? 0);
    if ($("#tdm-te-poy")) $("#tdm-te-poy").value = String(d.portraitOffsetY ?? 0);
    if ($("#tdm-te-vscale")) $("#tdm-te-vscale").value = String(d.videoScale ?? 100);
    if ($("#tdm-te-voffsetx")) $("#tdm-te-voffsetx").value = String(d.videoOffsetX ?? 0);
    if ($("#tdm-te-voffsety")) $("#tdm-te-voffsety").value = String(d.videoOffsetY ?? 0);
    if ($("#tdm-te-cam-aspect")) $("#tdm-te-cam-aspect").value = d.cameraAspect || "auto";
  };

  const setActiveEditorTab = (tabId) => {
    const customPanel = $("#tdm-te-custom-panel");
    const portraitPanel = $("#tdm-te-group-portrait");
    if (customPanel) customPanel.style.display = tabId === "custom" ? "" : "none";
    if (portraitPanel) portraitPanel.style.display = tabId === "portrait" ? "" : "none";
    overlay.querySelectorAll(".tdm-te-tab").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.teTab === tabId);
    });
  };

  overlay.querySelectorAll(".tdm-te-tab").forEach((btn) => {
    btn.addEventListener("click", () => setActiveEditorTab(btn.dataset.teTab));
  });

  const updateCopyLabelsForUser = (u) => {
    const uName = u?.name || "usuario";
    const fromLbl = $("#tdm-te-copy-from-label");
    if (fromLbl) fromLbl.textContent = t("TDM_CAM.Editor.CopyFromLabel", { name: uName });
    const allHint = $("#tdm-te-copy-all-hint");
    if (allHint) {
      allHint.innerHTML = `<i class="fas fa-share-from-square"></i> ${escapeHtml(t("TDM_CAM.Editor.CopyAllHint", { name: uName }))}`;
    }
  };

  const loadUserIntoForm = (u) => {
    targetUser = u || game.user;
    const d = getDraftFor(targetUser);
    portraitUrl = getCharacterPortraitForUser(targetUser, d.portraitSource || "portrait");
    displayName = targetUser?.character?.name || targetUser?.name || "Jugador";
    const nameEl = $("#tdm-te-preview-name");
    if (nameEl) nameEl.textContent = displayName;
    const pImg = $("#tdm-te-preview-portrait img");
    if (pImg) pImg.setAttribute("src", portraitUrl || "");

    applyDraftToFormFields(d);
    updateCopyLabelsForUser(targetUser);
    setActiveEditorTab(d.enabled ? "custom" : "portrait");
    attachLivePreviewMedia(targetUser);
    updatePreview();
  };

  const updatePreview = () => {
    const cfg = readForm();
    const activeWorldTheme = $("#tdm-te-world-theme")?.value || getWorldTheme() || "polaroid";
    const activeWorldAspect = $("#tdm-te-world-aspect")?.value || getWorldAspectRatio() || "4/3";
    const effAspect = cfg.cameraAspect === "16/9" || cfg.cameraAspect === "4/3" ? cfg.cameraAspect : activeWorldAspect;

    $("#tdm-te-fontsize-val").textContent = `${cfg.fontSize}px`;
    $("#tdm-te-sfontsize-val").textContent = `${cfg.sidebarFontSize}px`;
    $("#tdm-te-offsetx-val").textContent = `${cfg.offsetX}px`;
    $("#tdm-te-offsety-val").textContent = `${cfg.offsetY}px`;
    $("#tdm-te-soffsety-val").textContent = `${cfg.sidebarOffsetY}px`;
    $("#tdm-te-tshadow-val").textContent = `${cfg.textShadow}%`;
    $("#tdm-te-fshadow-val").textContent = `${cfg.frameShadow}%`;
    $("#tdm-te-ppct-val").textContent = `${cfg.portraitPct}%`;
    if ($("#tdm-te-pox-val")) $("#tdm-te-pox-val").textContent = `${cfg.portraitOffsetX}%`;
    if ($("#tdm-te-poy-val")) $("#tdm-te-poy-val").textContent = `${cfg.portraitOffsetY}%`;
    if ($("#tdm-te-vscale-val")) $("#tdm-te-vscale-val").textContent = `${cfg.videoScale}%`;
    if ($("#tdm-te-voffsetx-val")) $("#tdm-te-voffsetx-val").textContent = `${cfg.videoOffsetX}%`;
    if ($("#tdm-te-voffsety-val")) $("#tdm-te-voffsety-val").textContent = `${cfg.videoOffsetY}%`;

    // Actualizar retrato/token en vivo según la fuente seleccionada
    portraitUrl = getCharacterPortraitForUser(targetUser, cfg.portraitSource || "portrait");
    const pImg = $("#tdm-te-preview-portrait img");
    if (pImg && pImg.getAttribute("src") !== (portraitUrl || "")) {
      pImg.setAttribute("src", portraitUrl || "");
    }

    overlay.querySelectorAll(".tdm-te-custom-only").forEach((el) => {
      el.classList.toggle("is-disabled", !cfg.enabled);
    });
    const textCtrl = $("#tdm-te-text-controls");
    if (textCtrl) textCtrl.classList.toggle("is-disabled", Boolean(cfg.hideName));
    const portraitCtrl = $("#tdm-te-portrait-controls");
    if (portraitCtrl) portraitCtrl.classList.toggle("is-disabled", !cfg.showPortrait);

    const card = $("#tdm-te-preview-card");
    const videoWrap = $("#tdm-te-preview-video");
    const frameEl = $("#tdm-te-preview-frame");
    const nameEl = $("#tdm-te-preview-name");
    const badgeEl = $("#tdm-te-preview-portrait");
    const modeBadge = $("#tdm-te-preview-badge");

    card.style.aspectRatio = effAspect === "16/9" ? "16 / 9" : "4 / 3";

    if (videoWrap) {
      if (cfg.enabled) {
        videoWrap.style.transform = `translate(${cfg.videoOffsetX}%, ${cfg.videoOffsetY}%) scale(${cfg.videoScale / 100})`;
        videoWrap.style.transformOrigin = "center center";
      } else {
        videoWrap.style.removeProperty("transform");
        videoWrap.style.removeProperty("transform-origin");
      }
    }

    if (cfg.enabled) {
      delete card.dataset.previewTheme;
      if (modeBadge) modeBadge.textContent = "Custom";
      card.style.boxShadow = buildFrameShadowCss(cfg.frameShadow);
      const rawFrame = String(cfg.frameImg || "").trim().replace(/[\r\n\0]/g, "");
      const safeFrame = rawFrame && !/^(javascript|vbscript|data):/i.test(rawFrame)
        ? rawFrame.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\)/g, "\\)")
        : "";
      frameEl.style.backgroundImage = safeFrame ? `url("${safeFrame}")` : "none";

      nameEl.style.display = cfg.hideName ? "none" : "block";
      nameEl.style.fontFamily = getFontStack(cfg.fontFamily);
      nameEl.style.fontSize = `${cfg.fontSize}px`;
      nameEl.style.color = cfg.textColor;
      nameEl.style.textAlign = cfg.textAlign;
      nameEl.style.textShadow = buildTextShadowCss(cfg.textShadow);
      nameEl.style.transform = `translate(${cfg.offsetX}px, ${cfg.offsetY}px)`;
    } else {
      card.dataset.previewTheme = activeWorldTheme;
      if (modeBadge) {
        const badgeLabels = {
          polaroid: "Polaroid",
          fantasy: "Fantasía",
          scifi: "Sci-Fi",
          confidencial: "Confidencial",
          camara: "VHS / CCTV",
          credencial: "Credencial",
          danger: "Danger",
          limpio: "Limpio",
          claqueta: "Claqueta"
        };
        modeBadge.textContent = badgeLabels[activeWorldTheme] || activeWorldTheme;
      }
      card.style.removeProperty("box-shadow");
      const builtinFrame = BUILTIN_FRAME_URLS[activeWorldTheme];
      frameEl.style.backgroundImage = builtinFrame ? `url("${builtinFrame}")` : "none";

      nameEl.style.display = "block";
      nameEl.style.removeProperty("font-family");
      nameEl.style.removeProperty("font-size");
      nameEl.style.removeProperty("color");
      nameEl.style.removeProperty("text-align");
      nameEl.style.removeProperty("text-shadow");
      nameEl.style.removeProperty("transform");
    }

    nameEl.style.paddingLeft = "0px";
    nameEl.style.paddingRight = "0px";

    const showBadge = Boolean(cfg.showPortrait && portraitUrl);
    badgeEl.style.display = showBadge ? "block" : "none";
    if (showBadge) {
      badgeEl.style.width = `${cfg.portraitPct}%`;
      badgeEl.style.height = "auto";
      badgeEl.style.transform = `translate(${cfg.portraitOffsetX}%, ${cfg.portraitOffsetY}%)`;
      badgeEl.classList.toggle("is-left", cfg.portraitCorner === "bottom-left");
      badgeEl.classList.toggle("is-right", cfg.portraitCorner === "bottom-right");
      badgeEl.classList.toggle("is-shape-circle", cfg.portraitShape === "circle");
      badgeEl.classList.toggle("is-shape-square", cfg.portraitShape === "square");
      badgeEl.classList.toggle("is-shape-none", cfg.portraitShape === "none");
      if (cfg.portraitCorner === "bottom-left") {
        nameEl.style.paddingLeft = `calc(${cfg.portraitPct}% + 12px)`;
        nameEl.style.textAlign = "left";
      } else {
        nameEl.style.paddingRight = `calc(${cfg.portraitPct}% + 12px)`;
        nameEl.style.textAlign = "right";
      }
    }
  };

  overlay.querySelectorAll("input, select").forEach((el) => {
    if (
      el.id === "tdm-te-world-theme" ||
      el.id === "tdm-te-world-aspect" ||
      el.id === "tdm-te-target-user" ||
      el.id === "tdm-te-copy-from" ||
      el.id === "tdm-te-import-file" ||
      el.id === "tdm-te-profile-select" ||
      el.id === "tdm-te-profile-name"
    ) return;
    el.addEventListener("input", updatePreview);
    el.addEventListener("change", updatePreview);
  });

  $("#tdm-te-world-theme")?.addEventListener("change", async (ev) => {
    updatePreview();
    if (game.user?.isGM) {
      await game.settings.set(CAM_MODULE_ID, "worldTheme", ev.currentTarget.value);
    }
  });

  $("#tdm-te-world-aspect")?.addEventListener("change", async (ev) => {
    updatePreview();
    if (game.user?.isGM) {
      await game.settings.set(CAM_MODULE_ID, "worldAspectRatio", ev.currentTarget.value);
    }
  });

  $("#tdm-te-target-user")?.addEventListener("change", (ev) => {
    const picked = game.users?.get(ev.currentTarget.value);
    if (picked) loadUserIntoForm(picked);
  });

  // Copiar configuración desde otro PJ/usuario al formulario actual
  $("#tdm-te-copy-from-btn")?.addEventListener("click", () => {
    const srcId = $("#tdm-te-copy-from")?.value;
    if (!srcId) {
      ui.notifications?.warn(t("TDM_CAM.Editor.CopySelectFirst"));
      return;
    }
    const srcUser = game.users?.get(srcId);
    if (!srcUser) return;
    const copied = getUserCustomTheme(srcUser);
    applyDraftToFormFields(copied);
    updatePreview();
    ui.notifications?.info(t("TDM_CAM.Editor.CopiedFrom", { name: srcUser.name }));
  });

  // Aplicar la configuración actual del formulario a todos los demás jugadores
  $("#tdm-te-copy-all-btn")?.addEventListener("click", async () => {
    if (!game.user?.isGM) return;
    const cfg = readForm();
    const others = [...(game.users?.values() || [])].filter((u) => u.id !== targetUser?.id);
    if (!others.length) {
      ui.notifications?.warn(t("TDM_CAM.NoPlayers"));
      return;
    }
    for (const u of others) {
      await saveUserCustomTheme(cfg, u);
    }
    await saveUserCustomTheme(cfg, targetUser);
    ui.notifications?.info(t("TDM_CAM.Editor.CopiedAll", { count: others.length + 1 }));
  });

  // Perfiles guardados (Data/tdm-camaras-perfiles/profiles.json + localStorage)
  let savedProfiles = [];

  const renderProfilesDropdown = (selectedId = "") => {
    const sel = $("#tdm-te-profile-select");
    if (!sel) return;
    if (!savedProfiles.length) {
      sel.innerHTML = `<option value="">— ${escapeHtml(t("TDM_CAM.Editor.ProfilesEmpty"))} —</option>`;
      return;
    }
    const opts = [
      `<option value="">— ${escapeHtml(t("TDM_CAM.Editor.ProfilesPick", { count: savedProfiles.length }))} —</option>`,
      ...savedProfiles.map(
        (p) => `<option value="${escapeHtml(p.id)}" ${p.id === selectedId ? "selected" : ""}>${escapeHtml(p.name)}</option>`
      )
    ];
    sel.innerHTML = opts.join("");
  };

  loadSavedProfiles().then((list) => {
    savedProfiles = list;
    renderProfilesDropdown();
  });

  $("#tdm-te-profile-save-open")?.addEventListener("click", () => {
    const row = $("#tdm-te-profile-save-row");
    const inp = $("#tdm-te-profile-name");
    if (!row) return;
    const isHidden = row.style.display === "none";
    row.style.display = isHidden ? "flex" : "none";
    if (isHidden && inp) {
      const selId = $("#tdm-te-profile-select")?.value;
      const existing = savedProfiles.find((p) => p.id === selId);
      inp.value = existing?.name || "";
      inp.focus();
    }
  });

  $("#tdm-te-profile-save-cancel")?.addEventListener("click", () => {
    const row = $("#tdm-te-profile-save-row");
    if (row) row.style.display = "none";
  });

  const confirmSaveProfile = async () => {
    const inp = $("#tdm-te-profile-name");
    const name = String(inp?.value || "").trim();
    if (!name) {
      ui.notifications?.warn(t("TDM_CAM.Editor.ProfileNameRequired"));
      inp?.focus();
      return;
    }
    const cfg = readForm();
    const existingIdx = savedProfiles.findIndex((p) => p.name.toLowerCase() === name.toLowerCase());
    const id = existingIdx >= 0 ? savedProfiles[existingIdx].id : `prof-${Date.now()}`;
    const entry = { id, name, savedAt: new Date().toISOString(), config: cfg };
    if (existingIdx >= 0) savedProfiles[existingIdx] = entry;
    else savedProfiles.push(entry);

    const where = await persistSavedProfiles(savedProfiles);
    renderProfilesDropdown(id);
    const row = $("#tdm-te-profile-save-row");
    if (row) row.style.display = "none";
    ui.notifications?.info(
      t(where === "server" ? "TDM_CAM.Editor.ProfileSavedServer" : "TDM_CAM.Editor.ProfileSavedLocal", { name })
    );
  };

  $("#tdm-te-profile-save-confirm")?.addEventListener("click", confirmSaveProfile);
  $("#tdm-te-profile-name")?.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter") {
      ev.preventDefault();
      confirmSaveProfile();
    }
  });

  $("#tdm-te-profile-load")?.addEventListener("click", () => {
    const id = $("#tdm-te-profile-select")?.value;
    if (!id) {
      ui.notifications?.warn(t("TDM_CAM.Editor.ProfileSelectFirst"));
      return;
    }
    const found = savedProfiles.find((p) => p.id === id);
    if (!found?.config) return;
    const normalized = normalizeCustomTheme(found.config);
    applyDraftToFormFields(normalized);
    setActiveEditorTab(normalized.enabled ? "custom" : "portrait");
    updatePreview();
    ui.notifications?.info(t("TDM_CAM.Editor.ProfileLoaded", { name: found.name }));
  });

  $("#tdm-te-profile-del")?.addEventListener("click", async () => {
    const id = $("#tdm-te-profile-select")?.value;
    if (!id) {
      ui.notifications?.warn(t("TDM_CAM.Editor.ProfileSelectFirst"));
      return;
    }
    const found = savedProfiles.find((p) => p.id === id);
    if (!found) return;
    savedProfiles = savedProfiles.filter((p) => p.id !== id);
    await persistSavedProfiles(savedProfiles);
    renderProfilesDropdown();
    ui.notifications?.info(t("TDM_CAM.Editor.ProfileDeleted", { name: found.name }));
  });

  // Exportar configuración de temas a JSON (para llevar entre mundos)
  $("#tdm-te-export")?.addEventListener("click", () => {
    const payload = {
      module: CAM_MODULE_ID,
      version: game.modules.get(CAM_MODULE_ID)?.version || "2.6.0",
      exportedAt: new Date().toISOString(),
      currentTheme: readForm()
    };
    if (game.user?.isGM) {
      payload.worldTheme = $("#tdm-te-world-theme")?.value || getWorldTheme();
      payload.worldAspectRatio = $("#tdm-te-world-aspect")?.value || getWorldAspectRatio();
      payload.worldPortraitConfig = getWorldPortraitConfig();
      payload.users = {};
      for (const u of game.users?.values() || []) {
        const cfg = getUserCustomTheme(u);
        payload.users[u.name] = {
          characterName: u.character?.name || "",
          isGM: Boolean(u.isGM),
          customTheme: cfg
        };
      }
    }
    const json = JSON.stringify(payload, null, 2);
    const filename = `${CAM_MODULE_ID}-config.json`;
    if (foundry.utils?.saveDataToFile) {
      foundry.utils.saveDataToFile(json, "application/json", filename);
    } else if (globalThis.saveDataToFile) {
      globalThis.saveDataToFile(json, "application/json", filename);
    } else {
      const blob = new Blob([json], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = filename;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    }
    ui.notifications?.info(t("TDM_CAM.Editor.Exported"));
  });

  // Importar configuración de temas desde JSON
  $("#tdm-te-import")?.addEventListener("click", () => {
    $("#tdm-te-import-file")?.click();
  });

  $("#tdm-te-import-file")?.addEventListener("change", async (ev) => {
    const file = ev.currentTarget.files?.[0];
    ev.currentTarget.value = "";
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (!parsed || typeof parsed !== "object") throw new Error("Invalid JSON");

      let appliedUsers = 0;
      if (game.user?.isGM) {
        if (parsed.worldTheme) {
          await game.settings.set(CAM_MODULE_ID, "worldTheme", parsed.worldTheme);
          if ($("#tdm-te-world-theme")) $("#tdm-te-world-theme").value = parsed.worldTheme;
        }
        if (parsed.worldAspectRatio === "4/3" || parsed.worldAspectRatio === "16/9") {
          await game.settings.set(CAM_MODULE_ID, "worldAspectRatio", parsed.worldAspectRatio);
          if ($("#tdm-te-world-aspect")) $("#tdm-te-world-aspect").value = parsed.worldAspectRatio;
        }
        if (parsed.worldPortraitConfig && typeof parsed.worldPortraitConfig === "object") {
          const wp = parsed.worldPortraitConfig;
          await game.settings.set(CAM_MODULE_ID, "worldPortraitConfig", {
            showPortrait: Boolean(wp.showPortrait),
            portraitSource: wp.portraitSource === "token" ? "token" : "portrait",
            portraitCorner: wp.portraitCorner === "bottom-right" ? "bottom-right" : "bottom-left",
            portraitShape: ["circle", "square", "none"].includes(wp.portraitShape) ? wp.portraitShape : "circle",
            portraitPct: Number.isFinite(Number(wp.portraitPct)) ? Math.min(34, Math.max(12, Number(wp.portraitPct))) : 22,
            portraitOffsetX: Number.isFinite(Number(wp.portraitOffsetX)) ? Math.min(60, Math.max(-60, Number(wp.portraitOffsetX))) : 0,
            portraitOffsetY: Number.isFinite(Number(wp.portraitOffsetY)) ? Math.min(60, Math.max(-60, Number(wp.portraitOffsetY))) : 0
          });
          if ($("#tdm-te-world-portrait")) $("#tdm-te-world-portrait").checked = Boolean(wp.showPortrait);
        }
        if (parsed.users && typeof parsed.users === "object") {
          const entries = Object.entries(parsed.users);
          for (const u of game.users?.values() || []) {
            const byUser = parsed.users[u.name];
            const byChar = !byUser && u.character?.name
              ? entries.find(([, val]) => val?.characterName && val.characterName === u.character.name)?.[1]
              : null;
            const match = byUser || byChar;
            if (match?.customTheme) {
              await saveUserCustomTheme(match.customTheme, u);
              appliedUsers++;
            }
          }
        }
        if (appliedUsers === 0 && parsed.currentTheme) {
          await saveUserCustomTheme(parsed.currentTheme, targetUser);
          appliedUsers = 1;
        }
        loadUserIntoForm(targetUser);
      } else if (parsed.currentTheme) {
        applyDraftToFormFields(normalizeCustomTheme(parsed.currentTheme));
        updatePreview();
        appliedUsers = 1;
      }
      ui.notifications?.info(t("TDM_CAM.Editor.Imported", { count: appliedUsers }));
    } catch (err) {
      console.error(`${CAM_MODULE_ID} | Error importando configuración:`, err);
      ui.notifications?.error(t("TDM_CAM.Editor.ImportError"));
    }
  });

  $("#tdm-te-pick-frame")?.addEventListener("click", () => {
    const FP = getFilePickerClass();
    if (!FP) return;
    const fp = new FP({
      type: "image",
      current: $("#tdm-te-frame-img").value || "",
      callback: (path) => {
        $("#tdm-te-frame-img").value = path;
        if (!$("#tdm-te-enabled").checked) $("#tdm-te-enabled").checked = true;
        updatePreview();
      }
    });
    fp.browse();
  });

  $("#tdm-te-clear-frame")?.addEventListener("click", () => {
    $("#tdm-te-frame-img").value = "";
    updatePreview();
  });

  $("#tdm-te-reset")?.addEventListener("click", () => {
    applyDraftToFormFields(DEFAULT_CUSTOM_THEME);
    if ($("#tdm-te-world-portrait")) $("#tdm-te-world-portrait").checked = false;
    updatePreview();
  });

  const close = () => {
    const vid = $("#tdm-te-live-video");
    if (vid) vid.srcObject = null;
    overlay.remove();
    window.removeEventListener("keydown", onKey);
  };
  const onKey = (ev) => {
    if (ev.key === "Escape") close();
  };
  window.addEventListener("keydown", onKey);
  overlay.addEventListener("click", (ev) => {
    if (ev.target === overlay || ev.target.closest("[data-close]")) close();
  });

  $("#tdm-te-save")?.addEventListener("click", async () => {
    const cfg = readForm();
    if (game.user?.isGM && $("#tdm-te-world-portrait")) {
      await game.settings.set(CAM_MODULE_ID, "worldPortraitConfig", {
        showPortrait: Boolean($("#tdm-te-world-portrait").checked),
        portraitSource: cfg.portraitSource,
        portraitCorner: cfg.portraitCorner,
        portraitShape: cfg.portraitShape,
        portraitPct: cfg.portraitPct,
        portraitOffsetX: cfg.portraitOffsetX,
        portraitOffsetY: cfg.portraitOffsetY
      });
    }
    await saveUserCustomTheme(cfg, targetUser);
    ui.notifications?.info(t("TDM_CAM.Editor.Saved"));
    close();
  });

  document.body.appendChild(overlay);
  attachLivePreviewMedia(targetUser);
  updatePreview();
}

/* ==========================================================================
   REGISTRO DE MENÚ EN AJUSTES Y BOTÓN RÁPIDO EN BARRA DE CÁMARAS
   ========================================================================== */

Hooks.once("init", () => {
  const BaseMenuApp = foundry?.applications?.api?.ApplicationV2 ?? globalThis.FormApplication;
  if (BaseMenuApp) {
    class TdmCamThemeEditorMenu extends BaseMenuApp {
      render() {
        openThemeEditorModal();
        return this;
      }
    }
    game.settings.registerMenu(CAM_MODULE_ID, "themeEditorMenu", {
      name: "TDM_CAM.Settings.ThemeEditor.Name",
      label: "TDM_CAM.Settings.ThemeEditor.Label",
      hint: "TDM_CAM.Settings.ThemeEditor.Hint",
      icon: "fas fa-palette",
      type: TdmCamThemeEditorMenu,
      restricted: false
    });
  }
});

function injectThemeQuickButton() {
  const camViews = document.getElementById("camera-views");
  if (!camViews) return;
  if (!game.user?.isGM && !isPlayerCustomAllowed()) return;

  let bar = camViews.querySelector(":scope > .tdm-cam-quick-bar");
  if (!bar) {
    bar = document.createElement("div");
    bar.className = "tdm-cam-quick-bar";
    camViews.prepend(bar);
  }
  if (!bar.querySelector('[data-action="open-theme-editor"]')) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "tdm-cam-quick-btn";
    btn.dataset.action = "open-theme-editor";
    btn.title = t("TDM_CAM.Editor.OpenBtnTitle");
    btn.innerHTML = `<i class="fas fa-palette"></i><span>${escapeHtml(t("TDM_CAM.Editor.OpenBtn"))}</span>`;
    btn.addEventListener("click", (ev) => {
      ev.preventDefault();
      openThemeEditorModal();
    });
    const extBtn = bar.querySelector('[data-action="open-external-window"]');
    if (extBtn) {
      extBtn.before(btn);
    } else {
      bar.appendChild(btn);
    }
  }
}

Hooks.on("renderCameraViews", () => {
  injectThemeQuickButton();
});

Hooks.once("ready", () => {
  injectThemeQuickButton();
  window.TallerDeMeixCamaras = window.TallerDeMeixCamaras || {};
  window.TallerDeMeixCamaras.openThemeEditor = openThemeEditorModal;
});
