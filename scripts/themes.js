/**
 * El Taller de Meix - Motor de Temas y Personalización de Cámaras (v2.0)
 *
 * Gestiona:
 *  - 3 temas globales predefinidos con CSS diferenciado: Polaroid, Fantasía y Sci-Fi.
 *  - Personalización individual por jugador (marco PNG propio, fuente, tamaño, color,
 *    desplazamiento X/Y, alineación, sombras y retrato del PJ en esquina inferior).
 *  - Sincronización en tiempo real para toda la mesa (user flags + socket).
 */

import { TALLER_FRAME_EXT } from "./taller-frames-override.js";

export const CAM_MODULE_ID = "tallerdemeix-camaras";
export const CAM_SOCKET_NAME = `module.${CAM_MODULE_ID}`;
export const TEMPLATE_FRAME_PATH = `modules/${CAM_MODULE_ID}/assets/frames/template-frame-800x600.png`;

export const AVAILABLE_FONTS = [
  { id: "Kalam", label: "Kalam (Manuscrita / Polaroid)", stack: "'Kalam', cursive" },
  { id: "Cinzel", label: "Cinzel (Fantasía / Medieval)", stack: "'Cinzel', serif" },
  { id: "Orbitron", label: "Orbitron (Sci-Fi / HUD)", stack: "'Orbitron', sans-serif" },
  { id: "IM Fell English", label: "IM Fell English (Gótico / Terror)", stack: "'IM Fell English', serif" },
  { id: "Montserrat", label: "Montserrat (Moderna / Limpia)", stack: "'Montserrat', sans-serif" },
  { id: "Bebas Neue", label: "Bebas Neue (Titular)", stack: "'Bebas Neue', sans-serif" }
];

export const THEME_PRESETS = {
  polaroid: {
    id: "polaroid",
    frameImg: "",
    fontFamily: "Kalam",
    fontSize: 16,
    textColor: "#252019",
    textAlign: "center",
    offsetX: 0,
    offsetY: 0,
    textShadow: 0,
    frameShadow: 65,
    showPortrait: false,
    portraitCorner: "bottom-left",
    portraitSize: 48
  },
  fantasy: {
    id: "fantasy",
    frameImg: `modules/${CAM_MODULE_ID}/assets/frames/frame-fantasy.${TALLER_FRAME_EXT}`,
    fontFamily: "Cinzel",
    fontSize: 15,
    textColor: "#f5d796",
    textAlign: "center",
    offsetX: 0,
    offsetY: -6,
    textShadow: 85,
    frameShadow: 75,
    showPortrait: false,
    portraitCorner: "bottom-left",
    portraitSize: 48
  },
  scifi: {
    id: "scifi",
    frameImg: `modules/${CAM_MODULE_ID}/assets/frames/frame-scifi.${TALLER_FRAME_EXT}`,
    fontFamily: "Orbitron",
    fontSize: 13,
    textColor: "#0f172a",
    textAlign: "center",
    offsetX: 0,
    offsetY: -4,
    textShadow: 0,
    frameShadow: 60,
    showPortrait: false,
    portraitCorner: "bottom-left",
    portraitShape: "circle",
    portraitPct: 22
  },
  confidencial: {
    id: "confidencial",
    frameImg: `modules/${CAM_MODULE_ID}/assets/frames/frame-confidencial.${TALLER_FRAME_EXT}`,
    fontFamily: "Kalam",
    fontSize: 16,
    textColor: "#241910",
    textAlign: "left",
    offsetX: 0,
    offsetY: 0,
    textShadow: 0,
    frameShadow: 65,
    showPortrait: false,
    portraitCorner: "bottom-left",
    portraitShape: "circle",
    portraitPct: 22
  },
  camara: {
    id: "camara",
    frameImg: `modules/${CAM_MODULE_ID}/assets/frames/frame-camara.${TALLER_FRAME_EXT}`,
    fontFamily: "Orbitron",
    fontSize: 13,
    textColor: "#f5e6b8",
    textAlign: "left",
    offsetX: 0,
    offsetY: 0,
    textShadow: 45,
    frameShadow: 75,
    showPortrait: false,
    portraitCorner: "bottom-left",
    portraitShape: "circle",
    portraitPct: 22
  },
  credencial: {
    id: "credencial",
    frameImg: `modules/${CAM_MODULE_ID}/assets/frames/frame-credencial.${TALLER_FRAME_EXT}`,
    fontFamily: "Montserrat",
    fontSize: 14,
    textColor: "#e0f2fe",
    textAlign: "left",
    offsetX: 0,
    offsetY: 0,
    textShadow: 50,
    frameShadow: 70,
    showPortrait: false,
    portraitCorner: "bottom-left",
    portraitShape: "circle",
    portraitPct: 22
  },
  danger: {
    id: "danger",
    frameImg: `modules/${CAM_MODULE_ID}/assets/frames/frame-danger.${TALLER_FRAME_EXT}`,
    fontFamily: "Bebas Neue",
    fontSize: 18,
    textColor: "#f3d27a",
    textAlign: "left",
    offsetX: 0,
    offsetY: 0,
    textShadow: 75,
    frameShadow: 75,
    showPortrait: false,
    portraitCorner: "bottom-left",
    portraitShape: "circle",
    portraitPct: 22
  },
  limpio: {
    id: "limpio",
    frameImg: `modules/${CAM_MODULE_ID}/assets/frames/frame-limpio.${TALLER_FRAME_EXT}`,
    fontFamily: "Cinzel",
    fontSize: 15,
    textColor: "#f5e6c8",
    textAlign: "center",
    offsetX: 0,
    offsetY: 0,
    textShadow: 65,
    frameShadow: 70,
    showPortrait: false,
    portraitCorner: "bottom-left",
    portraitShape: "circle",
    portraitPct: 22
  },
  claqueta: {
    id: "claqueta",
    frameImg: `modules/${CAM_MODULE_ID}/assets/frames/frame-claqueta.${TALLER_FRAME_EXT}`,
    fontFamily: "Kalam",
    fontSize: 17,
    textColor: "#f3f1ea",
    textAlign: "left",
    offsetX: 0,
    offsetY: 0,
    textShadow: 60,
    frameShadow: 75,
    showPortrait: false,
    portraitCorner: "bottom-left",
    portraitShape: "circle",
    portraitPct: 22
  }
};

export const DEFAULT_CUSTOM_THEME = {
  enabled: false,
  hideName: false,
  frameImg: "",
  fontFamily: "Cinzel",
  fontSize: 18,
  sidebarFontSize: 12,
  textColor: "#f5e9d3",
  textAlign: "center",
  offsetX: 0,
  offsetY: -6,
  sidebarOffsetY: 0,
  textShadow: 75,
  frameShadow: 65,
  showPortrait: false,
  portraitSource: "portrait",    // "portrait" | "token"
  portraitCorner: "bottom-left", // "bottom-left" | "bottom-right"
  portraitShape: "circle",       // "circle" | "square" | "none"
  portraitPct: 22,               // % del ancho de la cámara (12..34)
  portraitOffsetX: 0,            // % desplazamiento horizontal del retrato/token (-60..60)
  portraitOffsetY: 0,            // % desplazamiento vertical del retrato/token (-60..60)
  videoScale: 100,               // % de escala del vídeo dentro del marco personalizado (40..130)
  videoOffsetX: 0,               // % desplazamiento horizontal del vídeo (-40..40)
  videoOffsetY: 0,               // % desplazamiento vertical del vídeo (-40..40)
  cameraAspect: "auto"           // "auto" | "4/3" | "16/9"
};

export const DEFAULT_WORLD_PORTRAIT = {
  showPortrait: false,
  portraitSource: "portrait",
  portraitCorner: "bottom-left",
  portraitShape: "circle",
  portraitPct: 22,
  portraitOffsetX: 0,
  portraitOffsetY: 0
};

export function getFontStack(fontId) {
  const found = AVAILABLE_FONTS.find((f) => f.id === fontId);
  return found ? found.stack : "'Kalam', cursive";
}

export function getWorldTheme() {
  try {
    const val = game.settings.get(CAM_MODULE_ID, "worldTheme");
    return THEME_PRESETS[val] ? val : "polaroid";
  } catch {
    return "polaroid";
  }
}

export function getWorldAspectRatio() {
  try {
    const val = game.settings.get(CAM_MODULE_ID, "worldAspectRatio");
    return val === "16/9" ? "16/9" : "4/3";
  } catch {
    return "4/3";
  }
}

export function getEffectiveAspectForUser(user) {
  const custom = getUserCustomTheme(user);
  if (custom.cameraAspect === "16/9" || custom.cameraAspect === "4/3") {
    return custom.cameraAspect;
  }
  return getWorldAspectRatio();
}

export function isPlayerCustomAllowed() {
  try {
    return Boolean(game.settings.get(CAM_MODULE_ID, "allowPlayerCustomTheme"));
  } catch {
    return true;
  }
}

export function normalizeCustomTheme(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const num = (v, min, max, def) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return def;
    return Math.min(max, Math.max(min, n));
  };
  return {
    enabled: Boolean(src.enabled),
    hideName: Boolean(src.hideName),
    frameImg: typeof src.frameImg === "string" ? src.frameImg.trim() : "",
    fontFamily: AVAILABLE_FONTS.some((f) => f.id === src.fontFamily) ? src.fontFamily : DEFAULT_CUSTOM_THEME.fontFamily,
    fontSize: num(src.fontSize, 10, 38, DEFAULT_CUSTOM_THEME.fontSize),
    sidebarFontSize: num(src.sidebarFontSize, 8, 24, DEFAULT_CUSTOM_THEME.sidebarFontSize),
    textColor: typeof src.textColor === "string" && /^#[0-9a-fA-F]{3,8}$/.test(src.textColor) ? src.textColor : DEFAULT_CUSTOM_THEME.textColor,
    textAlign: ["left", "center", "right"].includes(src.textAlign) ? src.textAlign : "center",
    offsetX: num(src.offsetX, -100, 100, 0),
    offsetY: num(src.offsetY, -100, 100, -6),
    sidebarOffsetY: num(src.sidebarOffsetY, -40, 40, 0),
    textShadow: num(src.textShadow, 0, 100, 75),
    frameShadow: num(src.frameShadow, 0, 100, 65),
    showPortrait: Boolean(src.showPortrait),
    portraitSource: src.portraitSource === "token" ? "token" : "portrait",
    portraitCorner: src.portraitCorner === "bottom-right" ? "bottom-right" : "bottom-left",
    portraitShape: ["circle", "square", "none"].includes(src.portraitShape) ? src.portraitShape : "circle",
    portraitPct: num(src.portraitPct, 12, 34, DEFAULT_CUSTOM_THEME.portraitPct),
    portraitOffsetX: num(src.portraitOffsetX, -60, 60, 0),
    portraitOffsetY: num(src.portraitOffsetY, -60, 60, 0),
    videoScale: num(src.videoScale, 40, 130, DEFAULT_CUSTOM_THEME.videoScale),
    videoOffsetX: num(src.videoOffsetX, -40, 40, DEFAULT_CUSTOM_THEME.videoOffsetX),
    videoOffsetY: num(src.videoOffsetY, -40, 40, DEFAULT_CUSTOM_THEME.videoOffsetY),
    cameraAspect: ["auto", "4/3", "16/9"].includes(src.cameraAspect) ? src.cameraAspect : "auto"
  };
}

export function getWorldPortraitConfig() {
  try {
    const raw = game.settings.get(CAM_MODULE_ID, "worldPortraitConfig");
    const src = raw && typeof raw === "object" ? raw : {};
    const pct = Number(src.portraitPct);
    const ox = Number(src.portraitOffsetX);
    const oy = Number(src.portraitOffsetY);
    return {
      showPortrait: Boolean(src.showPortrait),
      portraitSource: src.portraitSource === "token" ? "token" : "portrait",
      portraitCorner: src.portraitCorner === "bottom-right" ? "bottom-right" : "bottom-left",
      portraitShape: ["circle", "square", "none"].includes(src.portraitShape) ? src.portraitShape : "circle",
      portraitPct: Number.isFinite(pct) ? Math.min(34, Math.max(12, pct)) : 22,
      portraitOffsetX: Number.isFinite(ox) ? Math.min(60, Math.max(-60, ox)) : 0,
      portraitOffsetY: Number.isFinite(oy) ? Math.min(60, Math.max(-60, oy)) : 0
    };
  } catch {
    return { ...DEFAULT_WORLD_PORTRAIT };
  }
}

export function getUserCustomTheme(user) {
  if (!user) return { ...DEFAULT_CUSTOM_THEME };
  try {
    const flag = user.getFlag(CAM_MODULE_ID, "customTheme");
    return normalizeCustomTheme(flag);
  } catch {
    return { ...DEFAULT_CUSTOM_THEME };
  }
}

export function getEffectiveThemeForUser(user) {
  const worldThemeId = getWorldTheme();
  const base = THEME_PRESETS[worldThemeId] || THEME_PRESETS.polaroid;
  const worldPortrait = getWorldPortraitConfig();
  const custom = getUserCustomTheme(user);
  const canCustom = Boolean(user?.isGM || isPlayerCustomAllowed());

  // El retrato de PJ funciona tanto en tema personalizado como en los 3 temas predefinidos
  const portraitBlock =
    canCustom && custom.showPortrait
      ? {
          showPortrait: true,
          portraitSource: custom.portraitSource,
          portraitCorner: custom.portraitCorner,
          portraitShape: custom.portraitShape,
          portraitPct: custom.portraitPct,
          portraitOffsetX: custom.portraitOffsetX,
          portraitOffsetY: custom.portraitOffsetY
        }
      : {
          showPortrait: worldPortrait.showPortrait,
          portraitSource: worldPortrait.portraitSource,
          portraitCorner: worldPortrait.portraitCorner,
          portraitShape: worldPortrait.portraitShape,
          portraitPct: worldPortrait.portraitPct,
          portraitOffsetX: worldPortrait.portraitOffsetX,
          portraitOffsetY: worldPortrait.portraitOffsetY
        };

  const effectiveAspect =
    custom.cameraAspect === "16/9" || custom.cameraAspect === "4/3"
      ? custom.cameraAspect
      : getWorldAspectRatio();

  if (canCustom && custom.enabled) {
    return {
      mode: "custom",
      baseThemeId: worldThemeId,
      ...custom,
      ...portraitBlock,
      cameraAspect: effectiveAspect
    };
  }
  return {
    mode: "preset",
    baseThemeId: worldThemeId,
    ...base,
    ...portraitBlock,
    cameraAspect: effectiveAspect,
    enabled: false
  };
}

export function getCharacterPortraitForUser(user, source = "portrait") {
  if (!user) return "";
  if (source === "token") {
    const tokenImg =
      user.character?.prototypeToken?.texture?.src ||
      user.character?.prototypeToken?.img ||
      "";
    if (tokenImg && !String(tokenImg).includes("mystery-man")) return tokenImg;
  }
  const charImg = user.character?.img;
  if (charImg && !String(charImg).includes("mystery-man")) return charImg;
  const av = user.avatar;
  if (av && !String(av).includes("mystery-man")) return av;
  return "";
}

export async function saveUserCustomTheme(config, targetUser = game.user) {
  if (!targetUser) return null;
  const clean = normalizeCustomTheme(config);
  await targetUser.setFlag(CAM_MODULE_ID, "customTheme", clean);
  game.socket?.emit(CAM_SOCKET_NAME, {
    action: "refreshUserTheme",
    userId: targetUser.id,
    senderId: game.user?.id
  });
  applyThemesToAllCameras();
  window.dispatchEvent(new CustomEvent("tdm-cam-theme-changed", { detail: { userId: targetUser.id } }));
  return clean;
}

export function buildTextShadowCss(strengthPct) {
  const s = Math.max(0, Math.min(100, Number(strengthPct) || 0)) / 100;
  if (s <= 0.01) return "none";
  const a1 = (0.95 * s).toFixed(2);
  const a2 = (0.75 * s).toFixed(2);
  const blur = Math.round(2 + 8 * s);
  return `0 1px 2px rgba(0,0,0,${a1}), 0 0 ${blur}px rgba(0,0,0,${a2})`;
}

export function buildFrameShadowCss(strengthPct) {
  const s = Math.max(0, Math.min(100, Number(strengthPct) || 0)) / 100;
  if (s <= 0.01) return "none";
  const a = (0.72 * s).toFixed(2);
  const blur = Math.round(8 + 24 * s);
  const y = Math.round(3 + 10 * s);
  return `0 ${y}px ${blur}px rgba(0,0,0,${a})`;
}

export function applyWorldThemeClass() {
  const themeId = getWorldTheme();
  document.body.dataset.tdmCamTheme = themeId;
}

export function applyThemeToCameraElement(cameraEl, user) {
  if (!cameraEl) return;
  const eff = getEffectiveThemeForUser(user);
  const isCustom = eff.mode === "custom";

  cameraEl.classList.toggle("tdm-cam-has-custom", isCustom);
  cameraEl.classList.toggle("tdm-cam-has-frame", Boolean(eff.frameImg));
  cameraEl.classList.toggle("tdm-cam-hide-name", Boolean(isCustom && eff.hideName));
  cameraEl.dataset.tdmUserTheme = isCustom ? "custom" : eff.baseThemeId;

  // Proporción individual o global de la cámara (4:3 o 16:9)
  const aspectCss = eff.cameraAspect === "16/9" ? "16 / 9" : "4 / 3";
  cameraEl.style.setProperty("--tdm-cam-aspect", aspectCss);
  cameraEl.style.setProperty("--do-cam-aspect", aspectCss);
  cameraEl.dataset.tdmAspect = eff.cameraAspect || "4/3";

  // Variables CSS por tarjeta (solo sobreescriben en custom o cuando aplica)
  cameraEl.style.setProperty("--tdm-cam-portrait-pct", String(eff.portraitPct ?? 22));
  cameraEl.style.setProperty("--tdm-cam-portrait-ox", `${eff.portraitOffsetX ?? 0}%`);
  cameraEl.style.setProperty("--tdm-cam-portrait-oy", `${eff.portraitOffsetY ?? 0}%`);
  if (isCustom) {
    cameraEl.style.setProperty("--tdm-cam-font", getFontStack(eff.fontFamily));
    cameraEl.style.setProperty("--tdm-cam-font-size", `${eff.fontSize}px`);
    cameraEl.style.setProperty("--tdm-cam-sidebar-font-size", `${eff.sidebarFontSize}px`);
    cameraEl.style.setProperty("--tdm-cam-text-color", eff.textColor);
    cameraEl.style.setProperty("--tdm-cam-text-align", eff.textAlign);
    cameraEl.style.setProperty("--tdm-cam-offset-x", `${eff.offsetX}px`);
    cameraEl.style.setProperty("--tdm-cam-offset-y", `${eff.offsetY}px`);
    cameraEl.style.setProperty("--tdm-cam-sidebar-offset-y", `${eff.sidebarOffsetY}px`);
    cameraEl.style.setProperty("--tdm-cam-text-shadow", buildTextShadowCss(eff.textShadow));
    cameraEl.style.setProperty("--tdm-cam-frame-shadow", buildFrameShadowCss(eff.frameShadow));
    cameraEl.style.setProperty("--tdm-cam-video-scale", String((eff.videoScale ?? 100) / 100));
    cameraEl.style.setProperty("--tdm-cam-video-offset-x", `${eff.videoOffsetX ?? 0}%`);
    cameraEl.style.setProperty("--tdm-cam-video-offset-y", `${eff.videoOffsetY ?? 0}%`);
  } else {
    [
      "--tdm-cam-font",
      "--tdm-cam-font-size",
      "--tdm-cam-sidebar-font-size",
      "--tdm-cam-text-color",
      "--tdm-cam-text-align",
      "--tdm-cam-offset-x",
      "--tdm-cam-offset-y",
      "--tdm-cam-sidebar-offset-y",
      "--tdm-cam-text-shadow",
      "--tdm-cam-frame-shadow",
      "--tdm-cam-video-scale",
      "--tdm-cam-video-offset-x",
      "--tdm-cam-video-offset-y"
    ].forEach((prop) => cameraEl.style.removeProperty(prop));
  }

  // Capa de marco PNG transparente (URL saneada para evitar inyección CSS)
  const rawFrame = String(eff.frameImg || "").trim().replace(/[\r\n\0]/g, "");
  const safeFrameImg = rawFrame && !/^(javascript|vbscript|data):/i.test(rawFrame)
    ? rawFrame.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\)/g, "\\)")
    : "";
  let overlay = cameraEl.querySelector(":scope > .tdm-cam-frame-overlay");
  if (safeFrameImg) {
    if (!overlay) {
      overlay = document.createElement("div");
      overlay.className = "tdm-cam-frame-overlay";
      overlay.setAttribute("aria-hidden", "true");
      cameraEl.appendChild(overlay);
    }
    overlay.style.backgroundImage = `url("${safeFrameImg}")`;
  } else if (overlay) {
    overlay.remove();
  }

  // Retrato o Token del PJ en esquina inferior (con auto-alineación de texto)
  const portraitUrl = eff.showPortrait ? getCharacterPortraitForUser(user, eff.portraitSource) : "";
  const showBadge = Boolean(eff.showPortrait && portraitUrl);
  cameraEl.classList.toggle("tdm-has-portrait-left", showBadge && eff.portraitCorner === "bottom-left");
  cameraEl.classList.toggle("tdm-has-portrait-right", showBadge && eff.portraitCorner === "bottom-right");
  if (showBadge) {
    cameraEl.style.setProperty("overflow", "visible", "important");
  } else {
    cameraEl.style.removeProperty("overflow");
  }

  let badge = cameraEl.querySelector(":scope > .tdm-cam-portrait-badge");
  if (showBadge) {
    if (!badge) {
      badge = document.createElement("div");
      badge.className = "tdm-cam-portrait-badge";
      badge.innerHTML = `<img alt="" />`;
      cameraEl.appendChild(badge);
    }
    badge.classList.toggle("is-left", eff.portraitCorner === "bottom-left");
    badge.classList.toggle("is-right", eff.portraitCorner === "bottom-right");
    badge.classList.toggle("is-shape-circle", eff.portraitShape === "circle");
    badge.classList.toggle("is-shape-square", eff.portraitShape === "square");
    badge.classList.toggle("is-shape-none", eff.portraitShape === "none");
    const img = badge.querySelector("img");
    if (img && img.getAttribute("src") !== portraitUrl) {
      img.setAttribute("src", portraitUrl);
    }
    const charName = user?.character?.name || user?.name || "";
    badge.title = charName;
  } else if (badge) {
    badge.remove();
  }

  applyNameplateToCameraElement(cameraEl, user);
}

let _nameplateAltPhase = false;
let _nameplateTimer = null;

export function getNameplateMode() {
  try {
    const val = game.settings.get(CAM_MODULE_ID, "nameplateMode");
    if (["foundry", "actor", "player", "alternate"].includes(val)) return val;
  } catch {
    // ignore
  }
  return "foundry";
}

export function getNameplateInterval() {
  try {
    const n = Number(game.settings.get(CAM_MODULE_ID, "nameplateInterval"));
    if (Number.isFinite(n)) return Math.max(2, Math.min(30, Math.round(n)));
  } catch {
    // ignore
  }
  return 5;
}

export function getExternalCameraDisplayName(user) {
  const actorName = String(user?.character?.name || "").trim();
  const playerName = String(user?.name || "").trim();
  const mode = getNameplateMode();

  if (mode === "actor") return actorName || playerName;
  if (mode === "player") return playerName || actorName;
  if (mode === "alternate") {
    if (actorName && playerName && actorName !== playerName) {
      return _nameplateAltPhase ? playerName : actorName;
    }
    return actorName || playerName;
  }

  // mode === "foundry": respect Foundry's native A/V Nameplates setting
  try {
    const npMode = game.webrtc?.settings?.client?.nameplates;
    // 0: Off, 1: Player Only, 2: Character Only, 3: Both
    if (npMode === 2) return actorName || playerName;
    if (npMode === 3) return actorName && actorName !== playerName ? `${actorName} (${playerName})` : (actorName || playerName);
    if (npMode === 1) return playerName || actorName;
  } catch {
    // ignore
  }
  return playerName || actorName;
}

export function applyNameplateToCameraElement(cameraEl, user) {
  if (!cameraEl || !user) return;
  const nameEl = cameraEl.querySelector(".player-name");
  if (!nameEl) return;

  const mode = getNameplateMode();
  if (mode === "foundry") {
    if (nameEl.dataset.tdmOrigName !== undefined) {
      nameEl.textContent = nameEl.dataset.tdmOrigName;
      delete nameEl.dataset.tdmOrigName;
    }
    return;
  }

  if (nameEl.dataset.tdmOrigName === undefined) {
    nameEl.dataset.tdmOrigName = nameEl.textContent || "";
  }
  const resolved = getExternalCameraDisplayName(user);
  if (resolved && nameEl.textContent !== resolved) {
    nameEl.textContent = resolved;
  }
}

export function applyNameplatesToAllCameras() {
  const views = document.querySelectorAll("#camera-views .camera-view[data-user]");
  views.forEach((el) => {
    const uid = el.dataset.user;
    const user = uid
      ? (game.users?.get(uid) || window.TallerDeMeixCamaras?.getMockUser?.(uid) || null)
      : null;
    applyNameplateToCameraElement(el, user);
  });
}

export function syncNameplateTimer() {
  if (_nameplateTimer) {
    clearInterval(_nameplateTimer);
    _nameplateTimer = null;
  }
  _nameplateAltPhase = false;
  applyNameplatesToAllCameras();
  window.dispatchEvent(new CustomEvent("tdm-cam-nameplate-tick"));

  if (getNameplateMode() === "alternate") {
    const ms = getNameplateInterval() * 1000;
    _nameplateTimer = setInterval(() => {
      _nameplateAltPhase = !_nameplateAltPhase;
      applyNameplatesToAllCameras();
      window.dispatchEvent(new CustomEvent("tdm-cam-nameplate-tick"));
    }, ms);
  }
}

export function applyThemesToAllCameras() {
  applyWorldThemeClass();
  const views = document.querySelectorAll("#camera-views .camera-view[data-user]");
  views.forEach((el) => {
    const uid = el.dataset.user;
    const user = uid
      ? (game.users?.get(uid) || window.TallerDeMeixCamaras?.getMockUser?.(uid) || null)
      : null;
    applyThemeToCameraElement(el, user);
  });
}

/* ==========================================================================
   HOOKS DE INICIALIZACIÓN Y SINCRONIZACIÓN
   ========================================================================== */

Hooks.once("init", () => {
  game.settings.register(CAM_MODULE_ID, "worldTheme", {
    name: "TDM_CAM.Settings.WorldTheme.Name",
    hint: "TDM_CAM.Settings.WorldTheme.Hint",
    scope: "world",
    config: true,
    type: String,
    choices: {
      polaroid: "TDM_CAM.Themes.Polaroid",
      fantasy: "TDM_CAM.Themes.Fantasy",
      scifi: "TDM_CAM.Themes.SciFi",
      confidencial: "TDM_CAM.Themes.Confidencial",
      camara: "TDM_CAM.Themes.Camara",
      credencial: "TDM_CAM.Themes.Credencial",
      danger: "TDM_CAM.Themes.Danger",
      limpio: "TDM_CAM.Themes.Limpio",
      claqueta: "TDM_CAM.Themes.Claqueta"
    },
    default: "polaroid",
    onChange: () => {
      applyThemesToAllCameras();
      window.dispatchEvent(new CustomEvent("tdm-cam-theme-changed", { detail: { scope: "world" } }));
    }
  });

  game.settings.register(CAM_MODULE_ID, "worldAspectRatio", {
    name: "TDM_CAM.Settings.WorldAspect.Name",
    hint: "TDM_CAM.Settings.WorldAspect.Hint",
    scope: "world",
    config: true,
    type: String,
    choices: {
      "4/3": "TDM_CAM.Aspect.Standard43",
      "16/9": "TDM_CAM.Aspect.Wide169"
    },
    default: "4/3",
    onChange: () => {
      applyThemesToAllCameras();
      window.dispatchEvent(new CustomEvent("tdm-cam-theme-changed", { detail: { scope: "world" } }));
    }
  });

  game.settings.register(CAM_MODULE_ID, "allowPlayerCustomTheme", {
    name: "TDM_CAM.Settings.AllowPlayerCustom.Name",
    hint: "TDM_CAM.Settings.AllowPlayerCustom.Hint",
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    onChange: () => {
      applyThemesToAllCameras();
      window.dispatchEvent(new CustomEvent("tdm-cam-theme-changed", { detail: { scope: "world" } }));
    }
  });

  game.settings.register(CAM_MODULE_ID, "nameplateMode", {
    name: "TDM_CAM.Settings.NameplateMode.Name",
    hint: "TDM_CAM.Settings.NameplateMode.Hint",
    scope: "world",
    config: true,
    type: String,
    choices: {
      foundry: "TDM_CAM.Settings.NameplateMode.Foundry",
      actor: "TDM_CAM.Settings.NameplateMode.Actor",
      player: "TDM_CAM.Settings.NameplateMode.Player",
      alternate: "TDM_CAM.Settings.NameplateMode.Alternate"
    },
    default: "foundry",
    onChange: () => {
      syncNameplateTimer();
    }
  });

  game.settings.register(CAM_MODULE_ID, "nameplateInterval", {
    name: "TDM_CAM.Settings.NameplateInterval.Name",
    hint: "TDM_CAM.Settings.NameplateInterval.Hint",
    scope: "world",
    config: true,
    type: Number,
    range: { min: 2, max: 30, step: 1 },
    default: 5,
    onChange: () => {
      syncNameplateTimer();
    }
  });

  game.settings.register(CAM_MODULE_ID, "worldPortraitConfig", {
    scope: "world",
    config: false,
    type: Object,
    default: { ...DEFAULT_WORLD_PORTRAIT },
    onChange: () => {
      applyThemesToAllCameras();
      window.dispatchEvent(new CustomEvent("tdm-cam-theme-changed", { detail: { scope: "world" } }));
    }
  });
});

Hooks.once("ready", () => {
  applyThemesToAllCameras();
  syncNameplateTimer();

  game.socket?.on(CAM_SOCKET_NAME, (payload) => {
    if (!payload || payload.action !== "refreshUserTheme") return;
    applyThemesToAllCameras();
    window.dispatchEvent(new CustomEvent("tdm-cam-theme-changed", { detail: { userId: payload.userId } }));
  });
});

Hooks.on("renderCameraViews", () => {
  applyThemesToAllCameras();
});

Hooks.on("updateUser", (user, changes) => {
  if (changes?.flags?.[CAM_MODULE_ID] !== undefined || changes?.character !== undefined || changes?.avatar !== undefined) {
    applyThemesToAllCameras();
    window.dispatchEvent(new CustomEvent("tdm-cam-theme-changed", { detail: { userId: user?.id } }));
  }
});

Hooks.on("updateActor", (actor, changes) => {
  if (changes?.img !== undefined || changes?.name !== undefined) {
    applyThemesToAllCameras();
    window.dispatchEvent(new CustomEvent("tdm-cam-theme-changed", { detail: { actorId: actor?.id } }));
  }
});
