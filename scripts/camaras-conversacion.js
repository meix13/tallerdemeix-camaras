/**
 * El Taller de Meix - Cámaras, Salas Privadas y Ventana Externa (Foundry VTT v12 / v13 / v14)
 *
 * Permite al Máster:
 *  - Alternar las cámaras (#camera-views) entre su barra normal y el Centro de la pantalla
 *    (con Pantalla Completa por defecto plegando el sidebar derecho, permitiendo desplegarlo encima).
 *  - Elegir entre Modo Cuadrícula y Modo Destacar Orador (controlado manualmente por el Máster
 *    para elegir 1 o 2 protagonistas sin saltos caóticos, o con modo voz con retardo de entrada/salida).
 *  - Crear Salas Privadas instantáneas (Máster + X jugadores) sin desconectar LiveKit,
 *    dejando que los jugadores que quedan fuera sigan viéndose y hablando entre ellos.
 *  - Redimensionar libremente el ancho de la barra izquierda de cámaras en Modo Normal.
 *  - Sacar las cámaras a una Ventana Externa para arrastrarla a un segundo monitor.
 */

import { t, loadLangOverride } from "./i18n.js";

const MODULE_ID = "tallerdemeix-camaras";
const SOCKET_NAME = `module.${MODULE_ID}`;
const LOCAL_WIDTH_STORAGE_KEY = "tallerdemeix-camaras.normalWidth";

function escapeHtml(str) {
    return String(str ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function sanitizeMediaUrl(url, fallback = "icons/svg/mystery-man.svg") {
    const cleaned = String(url ?? "").trim().replace(/[\r\n\0]/g, "");
    if (!cleaned) return fallback;
    if (/^(javascript|vbscript|data):/i.test(cleaned)) return fallback;
    return cleaned;
}

const DEFAULT_CONFIG = {
    active: false,                      // true = Cámaras en el centro (Modo Conversación) | false = Barra normal
    layout: "grid",                     // "grid" (Cuadrícula) | "spotlight" (Destacar Orador)
    spotlightAutoVoice: false,          // false = El Máster elige quién está en grande (por defecto) | true = Automático por voz con retardo
    pinnedUserId: "",                   // (Legacy) userId principal fijado por el GM
    pinnedUserIds: [],                  // Hasta 2 userIds destacados manualmente por el GM en el escenario principal
    backgroundStyle: "blur",            // "blur" | "dark" | "dim"
    aspectRatio: "4/3",                 // "4/3" | "16/9"
    allowPlayerPeek: true,              // Permitir que cada jugador pulse "Ver Escena" localmente
    pauseDialogosCentrales: true,       // Ocultar los bocadillos inferiores de Diálogos Centrales mientras las cámaras están en el centro
    useCharacterPortraitFallback: true, // Si un jugador no tiene vídeo y usa mystery-man, mostrar el retrato de su PJ
    voiceActivateDelayMs: 1200,         // Retardo (ms) hablando seguido antes de subir al escenario en modo voz automático
    holdDelayMs: 2400,                  // Retardo (ms) al callar antes de bajar del escenario en modo voz automático
    forceSyncNonce: 1,                  // Se incrementa al activar desde el GM para traer a todos al centro
    privateActive: false,               // true = Hay una Sala Privada activa (GM + privateUserIds)
    privateUserIds: []                  // IDs de los jugadores convocados al privado con el GM
};

// Estado local de cada cliente
let localPlayerPeek = false;            // true si el jugador ha pulsado "Ver Escena"
let localFullscreen = true;             // true por defecto al entrar en Modo Centro (oculta barra derecha plegándola)
let lastSeenNonce = null;
let wasCenterActive = false;
let wasSidebarCollapsedBeforeCenter = null;

// Estado de voz en tiempo real
// userId -> { rawSpeaking: boolean, speaking: boolean, lastSpokeAt: number, activateTimeout: number|null, hideTimeout: number|null }
const speakerMap = new Map();
let lastActiveSpeakerId = null;
let voiceHooksInstalled = false;
let privateIsolationInterval = null;
let resizeListenersInstalled = false;

/**
 * Helper seguro para cambiar clases sin provocar mutaciones innecesarias del DOM
 */
function setClass(el, className, active) {
    if (!el || !className) return;
    const has = el.classList.contains(className);
    if (active && !has) {
        el.classList.add(className);
    } else if (!active && has) {
        el.classList.remove(className);
    }
}

/**
 * Helper seguro para atributos sin provocar mutaciones innecesarias del DOM
 */
function setAttr(el, attrName, value) {
    if (!el) return;
    const strVal = String(value);
    if (el.getAttribute(attrName) !== strVal) {
        el.setAttribute(attrName, strVal);
    }
}

/**
 * Obtiene la configuración global guardada en el mundo
 */
function getConfig() {
    let raw = {};
    try {
        raw = game.settings.get(MODULE_ID, "config") || {};
    } catch {
        raw = {};
    }

    let pinnedList = [];
    if (Array.isArray(raw.pinnedUserIds) && raw.pinnedUserIds.length > 0) {
        pinnedList = raw.pinnedUserIds.filter(id => typeof id === "string" && id);
    } else if (typeof raw.pinnedUserId === "string" && raw.pinnedUserId) {
        pinnedList = [raw.pinnedUserId];
    }

    return {
        active: raw.active !== undefined ? Boolean(raw.active) : DEFAULT_CONFIG.active,
        layout: raw.layout === "spotlight" ? "spotlight" : "grid",
        spotlightAutoVoice: raw.spotlightAutoVoice !== undefined ? Boolean(raw.spotlightAutoVoice) : DEFAULT_CONFIG.spotlightAutoVoice,
        pinnedUserId: pinnedList[0] || "",
        pinnedUserIds: pinnedList.slice(0, 2),
        backgroundStyle: ["blur", "dark", "dim"].includes(raw.backgroundStyle) ? raw.backgroundStyle : DEFAULT_CONFIG.backgroundStyle,
        aspectRatio: raw.aspectRatio === "16/9" ? "16/9" : "4/3",
        allowPlayerPeek: raw.allowPlayerPeek !== undefined ? Boolean(raw.allowPlayerPeek) : DEFAULT_CONFIG.allowPlayerPeek,
        pauseDialogosCentrales: raw.pauseDialogosCentrales !== undefined ? Boolean(raw.pauseDialogosCentrales) : DEFAULT_CONFIG.pauseDialogosCentrales,
        useCharacterPortraitFallback: raw.useCharacterPortraitFallback !== undefined ? Boolean(raw.useCharacterPortraitFallback) : DEFAULT_CONFIG.useCharacterPortraitFallback,
        voiceActivateDelayMs: Number(raw.voiceActivateDelayMs) >= 200 ? Number(raw.voiceActivateDelayMs) : DEFAULT_CONFIG.voiceActivateDelayMs,
        holdDelayMs: Number(raw.holdDelayMs) >= 400 ? Number(raw.holdDelayMs) : DEFAULT_CONFIG.holdDelayMs,
        forceSyncNonce: Number(raw.forceSyncNonce) || 1,
        privateActive: Boolean(raw.privateActive),
        privateUserIds: Array.isArray(raw.privateUserIds) ? raw.privateUserIds.filter(id => typeof id === "string" && id) : []
    };
}

/**
 * Guarda la configuración en el mundo (solo GM)
 */
async function saveConfig(newConf) {
    if (!game.user?.isGM) return;
    await game.settings.set(MODULE_ID, "config", newConf);
}

/**
 * Actualiza parcialmente la configuración del mundo (solo GM)
 */
async function updateConfig(partial, forceBringAllToCenter = false) {
    if (!game.user?.isGM) return;
    const current = getConfig();
    const next = {
        ...current,
        ...partial
    };
    if (partial.pinnedUserIds !== undefined) {
        next.pinnedUserIds = Array.from(new Set((partial.pinnedUserIds || []).filter(Boolean))).slice(0, 2);
        next.pinnedUserId = next.pinnedUserIds[0] || "";
    } else if (partial.pinnedUserId !== undefined) {
        next.pinnedUserId = partial.pinnedUserId || "";
        next.pinnedUserIds = next.pinnedUserId ? [next.pinnedUserId] : [];
    }
    if (forceBringAllToCenter) {
        next.forceSyncNonce = (current.forceSyncNonce || 1) + 1;
    }
    await saveConfig(next);
}

/**
 * Permite al GM elegir qué usuario(s) destacar en Modo Orador.
 * Si additive === true (Ctrl/Shift o segundo pin), añade/quita hasta un máximo de 2 usuarios en escena.
 */
async function selectSpotlightSpeaker(userId, additive = false) {
    if (!game.user?.isGM || !userId) return;
    const cur = getConfig();
    let list = [...(cur.pinnedUserIds || [])];

    if (additive) {
        if (list.includes(userId)) {
            list = list.filter(id => id !== userId);
        } else {
            if (list.length >= 2) list.shift();
            list.push(userId);
        }
    } else {
        list = [userId];
    }

    await updateConfig({
        layout: "spotlight",
        spotlightAutoVoice: false,
        pinnedUserIds: list
    });
}

/* ==========================================================================
   0. CONTROL DEL SIDEBAR DERECHO DE FOUNDRY Y REDIMENSIONADO BARRA IZQUIERDA
   ========================================================================== */

function isSidebarCollapsed() {
    if (!ui?.sidebar) return false;
    if (typeof ui.sidebar.collapsed === "boolean") return ui.sidebar.collapsed;
    if (typeof ui.sidebar._collapsed === "boolean") return ui.sidebar._collapsed;
    const el = document.getElementById("sidebar");
    return Boolean(el?.classList.contains("collapsed"));
}

function setSidebarCollapsed(shouldCollapse) {
    if (!ui?.sidebar) return;
    try {
        const currentlyCollapsed = isSidebarCollapsed();
        if (shouldCollapse && !currentlyCollapsed) {
            if (typeof ui.sidebar.collapse === "function") {
                ui.sidebar.collapse();
            } else if (typeof ui.sidebar.toggleExpanded === "function") {
                ui.sidebar.toggleExpanded(false);
            }
        } else if (!shouldCollapse && currentlyCollapsed) {
            if (typeof ui.sidebar.expand === "function") {
                ui.sidebar.expand();
            } else if (typeof ui.sidebar.toggleExpanded === "function") {
                ui.sidebar.toggleExpanded(true);
            }
        }
    } catch (e) {
        console.warn(`${MODULE_ID} | No se pudo alternar el sidebar derecho:`, e);
    }
}

function getNormalSidebarWidth() {
    try {
        const fromSetting = Number(game.settings.get(MODULE_ID, "normalSidebarWidth"));
        if (fromSetting >= 150 && fromSetting <= 620) return fromSetting;
    } catch {}
    try {
        const fromLocal = Number(localStorage.getItem(LOCAL_WIDTH_STORAGE_KEY));
        if (fromLocal >= 150 && fromLocal <= 620) return fromLocal;
    } catch {}
    return 250;
}

function applyNormalSidebarWidth(widthPx, persist = false) {
    const clamped = Math.max(160, Math.min(580, Math.round(Number(widthPx) || 250)));
    document.body.style.setProperty("--do-normal-av-width", `${clamped}px`);
    const camViews = getCameraViewsElement();
    if (camViews) {
        camViews.style.setProperty("--do-normal-av-width", `${clamped}px`);
    }
    if (persist) {
        try {
            localStorage.setItem(LOCAL_WIDTH_STORAGE_KEY, String(clamped));
        } catch {}
        try {
            game.settings.set(MODULE_ID, "normalSidebarWidth", clamped);
        } catch {}
    }
    return clamped;
}

function ensureNormalSidebarResizeHandle() {
    const camViews = getCameraViewsElement();
    if (!camViews) return;

    let handle = camViews.querySelector("#do-cam-resize-handle");
    if (!handle) {
        handle = document.createElement("div");
        handle.id = "do-cam-resize-handle";
        handle.title = "Arrastra a izquierda/derecha para cambiar el tamaño de las cámaras (Doble clic para restablecer)";
        handle.innerHTML = `<span class="do-cam-resize-grip"></span>`;
        camViews.appendChild(handle);

        let isDragging = false;
        let startX = 0;
        let startWidth = 250;

        handle.addEventListener("pointerdown", (ev) => {
            if (ev.button !== 0) return;
            ev.preventDefault();
            ev.stopPropagation();
            isDragging = true;
            startX = ev.clientX;
            startWidth = camViews.getBoundingClientRect().width || getNormalSidebarWidth();
            handle.setPointerCapture(ev.pointerId);
            document.body.classList.add("do-cam-is-resizing-bar");
        });

        handle.addEventListener("pointermove", (ev) => {
            if (!isDragging) return;
            ev.preventDefault();
            const delta = ev.clientX - startX;
            applyNormalSidebarWidth(startWidth + delta, false);
        });

        const finishDrag = (ev) => {
            if (!isDragging) return;
            isDragging = false;
            try {
                if (ev?.pointerId !== undefined) handle.releasePointerCapture(ev.pointerId);
            } catch {}
            document.body.classList.remove("do-cam-is-resizing-bar");
            const currentW = camViews.getBoundingClientRect().width || getNormalSidebarWidth();
            applyNormalSidebarWidth(currentW, true);
        };

        handle.addEventListener("pointerup", finishDrag);
        handle.addEventListener("pointercancel", finishDrag);

        handle.addEventListener("dblclick", (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            applyNormalSidebarWidth(250, true);
            ui.notifications?.info(t("TDM_CAM.NotifyWidthReset"));
        });
    }

    if (!resizeListenersInstalled) {
        resizeListenersInstalled = true;
        applyNormalSidebarWidth(getNormalSidebarWidth(), false);
    }
}

/* ==========================================================================
   1. SISTEMA DE SALAS PRIVADAS (AISLAMIENTO DE AUDIO Y VÍDEO EN CLIENTE)
   ========================================================================== */

function isUserInPrivateRoom(userId, conf) {
    if (!conf?.privateActive || !userId) return false;
    const u = game.users?.get(userId);
    if (u?.isGM) return true;
    return conf.privateUserIds.includes(userId);
}

function areUsersInSameRoom(userIdA, userIdB, conf) {
    if (!conf?.privateActive) return true;
    if (!userIdA || !userIdB) return true;
    if (userIdA === userIdB) return true;
    return isUserInPrivateRoom(userIdA, conf) === isUserInPrivateRoom(userIdB, conf);
}

function canLocalUserCommunicateWith(otherUserId, conf) {
    const myId = game.user?.id;
    if (!myId || !otherUserId || myId === otherUserId) return true;
    return areUsersInSameRoom(myId, otherUserId, conf || getConfig());
}

function resolveUserIdFromLiveKitParticipant(participant, lkClient) {
    if (!participant) return null;
    const identity = String(participant.identity || "");
    const name = String(participant.name || "");

    if (lkClient) {
        try {
            if (typeof lkClient.getUserId === "function") {
                const resolved = lkClient.getUserId(identity);
                if (resolved && game.users?.has(resolved)) return resolved;
            }
        } catch {}
    }

    if (identity && game.users?.has(identity)) return identity;

    for (const u of (game.users || [])) {
        if (identity && (identity === u.id || identity.includes(u.id) || identity === u.name)) {
            return u.id;
        }
        if (name && name === u.name) {
            return u.id;
        }
    }
    return null;
}

function getConfiguredUserAudioState(uid) {
    const clientCfg = game.webrtc?.settings?.client || {};
    const uCfg = (uid && clientCfg.users?.[uid]) || {};
    const rawVol = uCfg.volume;
    const hasConfiguredVol = rawVol !== undefined && rawVol !== null && Number.isFinite(Number(rawVol));
    const vol = hasConfiguredVol ? Math.min(1, Math.max(0, Number(rawVol))) : null;
    const isMuted = Boolean(clientCfg.muteAll) || Boolean(uCfg.muted) || (vol !== null && vol <= 0);
    return { vol, isMuted, hasConfiguredVol };
}

function enforcePrivateRoomIsolation(conf) {
    const activeConf = conf || getConfig();
    const camViews = getCameraViewsElement();

    if (camViews) {
        camViews.querySelectorAll(".camera-view[data-user]").forEach(viewEl => {
            const uid = viewEl.dataset.user;
            if (!uid) return;
            const isSelf = uid === game.user?.id;
            const allowed = isSelf || canLocalUserCommunicateWith(uid, activeConf);

            setClass(viewEl, "do-cam-private-isolated", !allowed);

            viewEl.querySelectorAll("video, audio").forEach(mediaEl => {
                applyMediaElementIsolation(mediaEl, allowed, isSelf, uid);
            });
        });
    }

    document.querySelectorAll("audio[data-user], video[data-user]").forEach(mediaEl => {
        const uid = mediaEl.dataset.user;
        if (!uid) return;
        const isSelf = uid === game.user?.id;
        const allowed = isSelf || canLocalUserCommunicateWith(uid, activeConf);
        applyMediaElementIsolation(mediaEl, allowed, isSelf, uid);
    });

    try {
        const client = game.webrtc?.client;
        const lkClient = client?._liveKitClient || client;
        const room = lkClient?._liveKitRoom || lkClient?.room;
        const remoteParticipants = room?.remoteParticipants || room?.participants || lkClient?._remoteParticipants;

        if (remoteParticipants && typeof remoteParticipants.values === "function") {
            for (const participant of remoteParticipants.values()) {
                const uid = resolveUserIdFromLiveKitParticipant(participant, lkClient);
                if (!uid || uid === game.user?.id) continue;

                const allowed = canLocalUserCommunicateWith(uid, activeConf);
                const pubMaps = [
                    participant.trackPublications,
                    participant.audioTrackPublications,
                    participant.videoTrackPublications,
                    participant.tracks
                ].filter(m => m && typeof m.values === "function");

                let restoredAnyTrackForUser = false;

                for (const pubMap of pubMaps) {
                    for (const pub of pubMap.values()) {
                        if (pub?.trackName === "tdm-bgm-audio") continue;
                        const track = pub?.track || pub?.audioTrack || pub?.videoTrack;
                        if (!track) continue;

                        const keepTracksForRecorder = Boolean(window.__TDM_GRABADOR_KEEP_NORMAL_ROOM__);
                        if (track.mediaStreamTrack) {
                            const targetEnabled = keepTracksForRecorder ? true : allowed;
                            if (track.mediaStreamTrack.enabled !== targetEnabled) {
                                track.mediaStreamTrack.enabled = targetEnabled;
                            }
                        }

                        if (typeof track.setVolume === "function") {
                            if (!allowed) {
                                if (!track._doPrivIsolated) {
                                    const currentVol =
                                        typeof track.getVolume === "function"
                                            ? track.getVolume()
                                            : typeof track.volume === "number"
                                                ? track.volume
                                                : 1;
                                    track._doSavedVolume = Number.isFinite(currentVol) ? currentVol : 1;
                                    track._doPrivIsolated = true;
                                }
                                try { track.setVolume(0); } catch {}
                            } else if (track._doPrivIsolated) {
                                const cfg = getConfiguredUserAudioState(uid);
                                let restoreVol;
                                if (cfg.isMuted) {
                                    restoreVol = 0;
                                } else if (cfg.hasConfiguredVol) {
                                    restoreVol = cfg.vol;
                                } else if (Number.isFinite(track._doSavedVolume)) {
                                    restoreVol = track._doSavedVolume;
                                } else {
                                    restoreVol = 1;
                                }
                                try { track.setVolume(restoreVol); } catch {}
                                delete track._doPrivIsolated;
                                delete track._doSavedVolume;
                                restoredAnyTrackForUser = true;
                            }
                        }

                        if (Array.isArray(track.attachedElements)) {
                            track.attachedElements.forEach(el => {
                                applyMediaElementIsolation(el, allowed, false, uid);
                            });
                        }
                    }
                }

                if (restoredAnyTrackForUser) {
                    try {
                        lkClient?.applyUserAudioVolume?.(uid);
                    } catch {}
                }
            }
        }
    } catch (e) {}

    if (activeConf.privateActive) {
        for (const [uid, entry] of speakerMap.entries()) {
            if (!canLocalUserCommunicateWith(uid, activeConf) && (entry.speaking || entry.rawSpeaking)) {
                entry.rawSpeaking = false;
                entry.speaking = false;
                if (entry.activateTimeout) {
                    clearTimeout(entry.activateTimeout);
                    entry.activateTimeout = null;
                }
                if (entry.hideTimeout) {
                    clearTimeout(entry.hideTimeout);
                    entry.hideTimeout = null;
                }
                const camEl = document.querySelector(`#camera-views .camera-view[data-user="${uid}"]`);
                if (camEl) setClass(camEl, "do-is-speaking", false);
            }
        }
    }
}

function applyMediaElementIsolation(mediaEl, allowed, isSelf, uid = null) {
    if (!mediaEl || isSelf) return;

    if (!allowed) {
        if (mediaEl.dataset.doPrivMuted !== "1") {
            mediaEl.dataset.doPrevMuted = mediaEl.muted ? "1" : "0";
            mediaEl.dataset.doPrevVol = String(mediaEl.volume ?? 1);
            mediaEl.dataset.doPrivMuted = "1";
        }
        if (!mediaEl.muted) mediaEl.muted = true;
        try {
            if (mediaEl.volume !== 0) mediaEl.volume = 0;
        } catch {}

        if (mediaEl.srcObject && typeof mediaEl.srcObject.getTracks === "function") {
            mediaEl.srcObject.getTracks().forEach(t => {
                if (t.enabled !== false) t.enabled = false;
            });
        }
    } else {
        if (mediaEl.dataset.doPrivMuted === "1") {
            const targetUid = uid || mediaEl.dataset.tdmLivekitUser || mediaEl.dataset.user || null;
            const prevMuted = mediaEl.dataset.doPrevMuted === "1";
            const prevVol = parseFloat(mediaEl.dataset.doPrevVol);
            const isVideoMutedOriginally = mediaEl.tagName === "VIDEO" && prevMuted;

            if (targetUid && !isVideoMutedOriginally) {
                const cfg = getConfiguredUserAudioState(targetUid);
                mediaEl.muted = cfg.isMuted;
                const targetVol = cfg.isMuted
                    ? 0
                    : cfg.hasConfiguredVol
                        ? cfg.vol
                        : !isNaN(prevVol)
                            ? prevVol
                            : 1;
                try { mediaEl.volume = targetVol; } catch {}
            } else {
                mediaEl.muted = prevMuted;
                if (!isNaN(prevVol)) {
                    try { mediaEl.volume = prevVol; } catch {}
                }
            }
            delete mediaEl.dataset.doPrivMuted;
            delete mediaEl.dataset.doPrevMuted;
            delete mediaEl.dataset.doPrevVol;
        }
        if (mediaEl.srcObject && typeof mediaEl.srcObject.getTracks === "function") {
            mediaEl.srcObject.getTracks().forEach(t => {
                if (t.enabled !== true) t.enabled = true;
            });
        }
    }
}

/* ==========================================================================
   2. SINCRONIZACIÓN VISUAL DEL ESCENARIO Y LAS CÁMARAS (#camera-views)
   ========================================================================== */

function getCameraViewsElement() {
    const el = document.getElementById("camera-views");
    if (!el || el.tagName === "TEMPLATE") return null;
    return el;
}

function getVisibleCameraElements() {
    const camViews = getCameraViewsElement();
    if (!camViews) return [];
    return Array.from(camViews.querySelectorAll(".camera-container .camera-view")).filter(el => {
        if (el.classList.contains("hidden") || el.hidden) return false;
        if (el.classList.contains("do-cam-private-isolated")) return false;
        if (el.classList.contains("tdm-lk-spectator-hidden")) return false;
        const uid = el.dataset.user;
        if (uid && game.users?.get(uid)?.getFlag?.("tallerdemeix-livekit", "spectatorMode")) return false;
        return true;
    });
}

function enhanceCharacterPortraitsIfNeeded(conf) {
    if (!conf.useCharacterPortraitFallback) return;
    const camViews = getCameraViewsElement();
    if (!camViews) return;

    camViews.querySelectorAll(".camera-view[data-user]").forEach(viewEl => {
        const userId = viewEl.dataset.user;
        const user = game.users?.get(userId);
        if (!user) return;

        const imgEl = viewEl.querySelector(".user-avatar");
        if (!imgEl) return;

        const currentSrc = imgEl.getAttribute("src") || "";
        const isDefaultMystery = !currentSrc || currentSrc.includes("mystery-man");

        if (isDefaultMystery) {
            const charImg = user.character?.img ||
                game.actors?.find(a => a.name.toLowerCase() !== "grupo" && a.ownership?.[userId] === 3)?.img;
            if (charImg && !charImg.includes("mystery-man")) {
                setAttr(imgEl, "src", charImg);
            }
        }
    });
}

/**
 * Inserta el salto de línea flexible (.do-cam-flex-break) dentro de .camera-container
 * y los botones de Destacar Orador (Pin) para el GM sobre cada cámara
 */
function ensureCameraContainerHelpers(conf) {
    const camViews = getCameraViewsElement();
    if (!camViews) return;

    const container = camViews.querySelector(".camera-container");
    if (!container) return;

    let flexBreak = container.querySelector(".do-cam-flex-break");
    if (!flexBreak) {
        flexBreak = document.createElement("div");
        flexBreak.className = "do-cam-flex-break";
        container.appendChild(flexBreak);
    }

    // Inclinación aleatoria sutil para el estilo Polaroid en Modo Grande (estable por sesión)
    container.querySelectorAll(".camera-view[data-user]").forEach((viewEl, idx) => {
        if (!viewEl.style.getPropertyValue("--do-polaroid-tilt")) {
            const sign = (idx % 2 === 0 ? 1 : -1) * (Math.random() > 0.2 ? 1 : -1);
            const deg = (sign * (0.75 + Math.random() * 1.15)).toFixed(2);
            viewEl.style.setProperty("--do-polaroid-tilt", `${deg}deg`);
        }
    });

    if (game.user?.isGM) {
        const pinnedSet = new Set(conf.pinnedUserIds || []);
        container.querySelectorAll(".camera-view[data-user]").forEach(viewEl => {
            const userId = viewEl.dataset.user;
            let pinBtn = viewEl.querySelector(".do-cam-pin-btn");
            if (!pinBtn) {
                pinBtn = document.createElement("button");
                pinBtn.type = "button";
                pinBtn.className = "do-cam-pin-btn";
                pinBtn.innerHTML = `<i class="fa-solid fa-star"></i>`;
                pinBtn.addEventListener("click", async (ev) => {
                    ev.preventDefault();
                    ev.stopPropagation();
                    const additive = ev.ctrlKey || ev.shiftKey || ev.metaKey;
                    await selectSpotlightSpeaker(userId, additive);
                    const uName = game.users?.get(userId)?.name || "Jugador";
                    ui.notifications?.info(t("TDM_CAM.NotifySpotlight", { name: uName }));
                });
                viewEl.appendChild(pinBtn);
            }

            const isPinned = conf.layout === "spotlight" && !conf.spotlightAutoVoice && pinnedSet.has(userId);
            setClass(pinBtn, "is-pinned", isPinned);
            const expectedTitle = isPinned
                ? "Destacado en grande (Ctrl+Clic en otra cámara para poner 2 a la vez)"
                : "Poner esta cámara en grande en Modo Orador (Ctrl+Clic para añadir como 2º orador)";
            if (pinBtn.title !== expectedTitle) pinBtn.title = expectedTitle;
        });
    }
}

function syncBalancedGridRowBreaks(conf, visibleCams) {
    const camViews = getCameraViewsElement();
    if (!camViews) return;
    camViews.querySelectorAll(".do-cam-row-break").forEach((el) => el.remove());

    if (!conf?.active || conf.layout !== "grid") return;
    const count = visibleCams.length;
    if (count < 3) return;

    let breakAfterIndices = [];
    if (count === 3 || count === 4) breakAfterIndices = [2];
    else if (count === 5 || count === 6) breakAfterIndices = [3];
    else if (count === 7 || count === 8) breakAfterIndices = [4];
    else if (count >= 9) breakAfterIndices = [4, 8];

    for (const idx of breakAfterIndices) {
        const target = visibleCams[idx - 1];
        if (!target || !target.parentElement) continue;
        const br = document.createElement("div");
        br.className = "do-cam-row-break";
        br.style.cssText = "flex:0 0 100% !important;width:100% !important;height:0 !important;margin:0 !important;padding:0 !important;pointer-events:none !important;";
        target.after(br);
    }
}

/**
 * Calcula qué cámara(s) deben ocupar el escenario principal en el modo Destacar Orador
 */
function updateCameraLayoutAndSpotlight() {
    const conf = getConfig();
    const camViews = getCameraViewsElement();
    if (!camViews) return;

    enforcePrivateRoomIsolation(conf);

    const visibleCams = getVisibleCameraElements();
    const count = Math.max(1, Math.min(12, visibleCams.length));
    setAttr(camViews, "data-cam-count", count);
    syncBalancedGridRowBreaks(conf, visibleCams);

    const is16x9 = conf.aspectRatio === "16/9";
    const desiredAspect = is16x9 ? "16 / 9" : "4 / 3";
    const desiredAspectNum = is16x9 ? "1.7778" : "1.3333";

    if (camViews.style.getPropertyValue("--do-cam-aspect") !== desiredAspect) {
        camViews.style.setProperty("--do-cam-aspect", desiredAspect);
    }
    if (camViews.style.getPropertyValue("--do-cam-ar") !== desiredAspectNum) {
        camViews.style.setProperty("--do-cam-ar", desiredAspectNum);
    }

    ensureCameraContainerHelpers(conf);
    enhanceCharacterPortraitsIfNeeded(conf);
    ensureNormalSidebarResizeHandle();

    camViews.querySelectorAll(".camera-view.do-cam-private-isolated.do-spotlight-main").forEach(el => {
        setClass(el, "do-spotlight-main", false);
    });

    if (!conf.active || conf.layout !== "spotlight" || visibleCams.length <= 1) {
        visibleCams.forEach(el => setClass(el, "do-spotlight-main", false));
        setAttr(camViews, "data-spotlight-count", "1");
        camViews.style.setProperty("--do-sec-count", "1");
        return;
    }

    const visibleIds = new Set(visibleCams.map(el => el.dataset.user).filter(Boolean));
    const spotlightUserIds = [];

    if (!conf.spotlightAutoVoice) {
        // MODO MANUAL DEL MÁSTER (Por defecto, estable y sin cambios automáticos por ruido/voz)
        for (const pid of (conf.pinnedUserIds || [])) {
            if (visibleIds.has(pid)) {
                spotlightUserIds.push(pid);
            }
        }
        // Si el GM aún no ha elegido a nadie (o el elegido no está visible), destacamos al GM o al primero
        if (spotlightUserIds.length === 0) {
            const gmCam = visibleCams.find(el => {
                const u = game.users?.get(el.dataset.user);
                return u?.isGM;
            });
            const fallbackId = gmCam?.dataset.user || visibleCams[0]?.dataset.user;
            if (fallbackId) spotlightUserIds.push(fallbackId);
        }
    } else {
        // MODO AUTOMÁTICO POR VOZ CON RETARDO DE ENTRADA Y SALIDA
        const activeTalking = [];
        for (const [uid, info] of speakerMap.entries()) {
            if (info.speaking && visibleIds.has(uid) && canLocalUserCommunicateWith(uid, conf)) {
                activeTalking.push({ uid, lastSpokeAt: info.lastSpokeAt || 0 });
            }
        }
        activeTalking.sort((a, b) => b.lastSpokeAt - a.lastSpokeAt);

        for (const item of activeTalking.slice(0, 2)) {
            spotlightUserIds.push(item.uid);
        }

        if (spotlightUserIds.length === 0) {
            if (lastActiveSpeakerId && visibleIds.has(lastActiveSpeakerId) && canLocalUserCommunicateWith(lastActiveSpeakerId, conf)) {
                spotlightUserIds.push(lastActiveSpeakerId);
            } else {
                const gmCam = visibleCams.find(el => {
                    const u = game.users?.get(el.dataset.user);
                    return u?.isGM;
                });
                const fallbackId = gmCam?.dataset.user || visibleCams[0]?.dataset.user;
                if (fallbackId) spotlightUserIds.push(fallbackId);
            }
        }
    }

    const spotlightSet = new Set(spotlightUserIds.slice(0, 2));
    visibleCams.forEach(el => {
        const uid = el.dataset.user;
        setClass(el, "do-spotlight-main", Boolean(uid && spotlightSet.has(uid)));
    });

    const spotCount = Math.max(1, Math.min(2, spotlightSet.size));
    const secCount = Math.max(1, visibleCams.length - spotCount);
    setAttr(camViews, "data-spotlight-count", spotCount);
    camViews.style.setProperty("--do-sec-count", String(secCount));
}

function syncConversationModeState() {
    if (!game.ready) return;

    const conf = getConfig();

    if (lastSeenNonce !== conf.forceSyncNonce) {
        if (conf.active) {
            localPlayerPeek = false;
            localFullscreen = true;
        }
        lastSeenNonce = conf.forceSyncNonce;
    }

    if (conf.active && !wasCenterActive) {
        wasCenterActive = true;
        localFullscreen = true;
        wasSidebarCollapsedBeforeCenter = isSidebarCollapsed();
        setSidebarCollapsed(true);
    } else if (!conf.active && wasCenterActive) {
        wasCenterActive = false;
        localPlayerPeek = false;
        localFullscreen = true;
        if (wasSidebarCollapsedBeforeCenter === false) {
            setSidebarCollapsed(false);
        }
        wasSidebarCollapsedBeforeCenter = null;
    }

    const effectivePeek = conf.active && localPlayerPeek && (conf.allowPlayerPeek || game.user?.isGM);

    const body = document.body;
    setClass(body, "do-cam-center-active", conf.active);
    setClass(body, "do-cam-player-peek", effectivePeek);
    setClass(body, "do-cam-fullscreen", conf.active && localFullscreen && !effectivePeek);
    setClass(body, "do-cam-private-active", conf.privateActive);

    setClass(body, "do-cam-layout-grid", conf.active && conf.layout === "grid");
    setClass(body, "do-cam-layout-spotlight", conf.active && conf.layout === "spotlight");

    setClass(body, "do-cam-bg-blur", conf.backgroundStyle === "blur");
    setClass(body, "do-cam-bg-dark", conf.backgroundStyle === "dark");
    setClass(body, "do-cam-bg-dim", conf.backgroundStyle === "dim");

    setClass(body, "do-cam-pause-dc", conf.active && conf.pauseDialogosCentrales);

    updateCameraLayoutAndSpotlight();
    renderOrUpdateTopBar(conf, effectivePeek);
    renderOrUpdatePrivateBanner(conf);
    renderOrUpdateGmBar(conf);
    refreshGmModalIfOpen(conf);
    refreshPrivateModalIfOpen(conf);
}

/* ==========================================================================
   3. DETECCIÓN DE VOZ (CON RETARDO DE ENTRADA Y SALIDA PARA EVITAR SALTOS)
   ========================================================================== */

function handleSpeakingEvent(userId, isSpeaking, fromSocket = false) {
    if (!game.ready || !userId) return;

    const conf = getConfig();
    const allowedInMyRoom = canLocalUserCommunicateWith(userId, conf);
    const speakingBool = allowedInMyRoom ? Boolean(isSpeaking) : false;

    let entry = speakerMap.get(userId);
    if (!entry) {
        entry = { rawSpeaking: false, speaking: false, lastSpokeAt: 0, activateTimeout: null, hideTimeout: null };
        speakerMap.set(userId, entry);
    }

    if (entry.rawSpeaking === speakingBool) {
        return;
    }
    entry.rawSpeaking = speakingBool;

    if (!fromSocket && userId === game.user?.id && game.socket) {
        game.socket.emit(SOCKET_NAME, {
            action: "speaking",
            userId,
            isSpeaking: Boolean(isSpeaking)
        });
    }

    const camEl = document.querySelector(`#camera-views .camera-view[data-user="${userId}"]`);

    if (speakingBool) {
        // El borde luminoso de quien habla es inmediato
        if (camEl) setClass(camEl, "do-is-speaking", true);

        if (entry.hideTimeout) {
            clearTimeout(entry.hideTimeout);
            entry.hideTimeout = null;
        }

        // Si ya estaba promovido como orador activo, actualizamos su marca de tiempo
        if (entry.speaking) {
            entry.lastSpokeAt = Date.now();
            lastActiveSpeakerId = userId;
            return;
        }

        // Retardo de entrada antes de promover a alguien al escenario en modo automático por voz
        if (!entry.activateTimeout) {
            const activateMs = Math.max(200, conf.voiceActivateDelayMs || 1200);
            entry.activateTimeout = setTimeout(() => {
                entry.activateTimeout = null;
                if (!entry.rawSpeaking) return;
                entry.speaking = true;
                entry.lastSpokeAt = Date.now();
                lastActiveSpeakerId = userId;

                const curConf = getConfig();
                if (curConf.active && curConf.layout === "spotlight" && curConf.spotlightAutoVoice) {
                    updateCameraLayoutAndSpotlight();
                }
            }, activateMs);
        }
    } else {
        // Si dejó de hablar antes de cumplir el tiempo mínimo de entrada, cancelamos promoción
        if (entry.activateTimeout) {
            clearTimeout(entry.activateTimeout);
            entry.activateTimeout = null;
        }

        if (entry.hideTimeout) clearTimeout(entry.hideTimeout);
        const holdMs = Math.max(400, conf.holdDelayMs || 2400);
        entry.hideTimeout = setTimeout(() => {
            entry.speaking = false;
            entry.hideTimeout = null;
            const currentCamEl = document.querySelector(`#camera-views .camera-view[data-user="${userId}"]`);
            if (currentCamEl) setClass(currentCamEl, "do-is-speaking", false);
            const curConf = getConfig();
            if (curConf.active && curConf.layout === "spotlight" && curConf.spotlightAutoVoice) {
                updateCameraLayoutAndSpotlight();
            }
        }, holdMs);
    }
}

function installVoiceHooks() {
    if (voiceHooksInstalled) return;
    voiceHooksInstalled = true;

    const wrapWebRtc = () => {
        if (ui.webrtc && typeof ui.webrtc.setUserIsSpeaking === "function" && !ui.webrtc._doCamWrapped) {
            const orig = ui.webrtc.setUserIsSpeaking.bind(ui.webrtc);
            ui.webrtc.setUserIsSpeaking = function (userId, speaking) {
                const allowed = canLocalUserCommunicateWith(userId, getConfig());
                try {
                    handleSpeakingEvent(userId, allowed && Boolean(speaking));
                } catch (e) {}
                return orig(userId, allowed ? speaking : false);
            };
            ui.webrtc._doCamWrapped = true;
        }
    };

    const wrapLiveKit = (lkInstance) => {
        const lkClient = lkInstance || game.webrtc?.client?._liveKitClient;
        if (lkClient && typeof lkClient.onIsSpeakingChanged === "function" && !lkClient._doCamWrapped) {
            const origLk = lkClient.onIsSpeakingChanged.bind(lkClient);
            lkClient.onIsSpeakingChanged = function (userId, speaking) {
                const allowed = canLocalUserCommunicateWith(userId, getConfig());
                try {
                    handleSpeakingEvent(userId, allowed && Boolean(speaking));
                } catch (e) {}
                return origLk(userId, allowed ? speaking : false);
            };
            lkClient._doCamWrapped = true;
        }
    };

    wrapWebRtc();
    wrapLiveKit();
    setTimeout(wrapLiveKit, 2500);

    Hooks.on("liveKitClientAvailable", (lkClient) => {
        wrapLiveKit(lkClient);
        enforcePrivateRoomIsolation();
    });
    Hooks.on("liveKitClientInitialized", (lkClient) => {
        wrapLiveKit(lkClient);
        enforcePrivateRoomIsolation();
    });

    Hooks.on("renderCameraViews", () => {
        wrapWebRtc();
        wrapLiveKit();
        syncConversationModeState();
    });

    if (!privateIsolationInterval) {
        privateIsolationInterval = setInterval(() => {
            if (!game.ready) return;
            const c = getConfig();
            if (c.privateActive) {
                enforcePrivateRoomIsolation(c);
            }
        }, 1200);
    }
}

/* ==========================================================================
   4. BARRA SUPERIOR FLOTANTE Y BANNER DE SALA PRIVADA
   ========================================================================== */

function getPrivateParticipantNames(conf) {
    const names = [];
    for (const uid of (conf.privateUserIds || [])) {
        const u = game.users?.get(uid);
        if (u) {
            const label = u.character?.name ? `${u.name} (${u.character.name})` : u.name;
            names.push(label);
        }
    }
    return names;
}

function renderOrUpdatePrivateBanner(conf) {
    let banner = document.getElementById("do-cam-private-banner");

    if (!conf.privateActive) {
        if (banner) banner.remove();
        return;
    }

    if (!banner) {
        banner = document.createElement("div");
        banner.id = "do-cam-private-banner";
        document.body.appendChild(banner);
    }

    const isGM = Boolean(game.user?.isGM);
    const amIInPrivate = isUserInPrivateRoom(game.user?.id, conf);
    const participantNames = getPrivateParticipantNames(conf);
    const namesText = escapeHtml(participantNames.length > 0 ? participantNames.join(", ") : t("TDM_CAM.GMOnly"));

    banner.className = amIInPrivate ? "is-in-private" : "is-in-main";

    if (amIInPrivate) {
        banner.innerHTML = `
            <div class="do-cam-priv-banner-left">
                <span class="do-cam-priv-dot"></span>
                <span class="do-cam-priv-badge">
                    <i class="fa-solid fa-user-lock"></i>
                    ${t("TDM_CAM.PrivBadge")}
                </span>
                <span class="do-cam-priv-info">${t("TDM_CAM.PrivInfo", { names: namesText })}</span>
            </div>
            ${isGM ? `
            <div class="do-cam-priv-banner-actions">
                <button type="button" class="do-cam-btn do-cam-btn-amber" id="do-cam-priv-edit-btn" title="${t("TDM_CAM.PrivPlayersTitle")}">
                    <i class="fa-solid fa-user-plus"></i>
                    <span>${t("TDM_CAM.PrivPlayersBtn")}</span>
                </button>
                <button type="button" class="do-cam-btn do-cam-btn-danger" id="do-cam-priv-end-btn" title="${t("TDM_CAM.PrivEndTitle")}">
                    <i class="fa-solid fa-unlock"></i>
                    <span>${t("TDM_CAM.PrivEndBtn")}</span>
                </button>
            </div>
            ` : ""}
        `;
    } else {
        banner.innerHTML = `
            <div class="do-cam-priv-banner-left">
                <span class="do-cam-priv-badge is-main-room">
                    <i class="fa-solid fa-users"></i>
                    ${t("TDM_CAM.MainRoomBadge")}
                </span>
                <span class="do-cam-priv-info">${t("TDM_CAM.MainRoomInfo", { names: namesText })}</span>
            </div>
        `;
    }

    if (isGM) {
        banner.querySelector("#do-cam-priv-edit-btn")?.addEventListener("click", () => {
            openPrivateRoomModal();
        });
        banner.querySelector("#do-cam-priv-end-btn")?.addEventListener("click", async () => {
            await endPrivateRoom();
        });
    }
}

function renderOrUpdateTopBar(conf, effectivePeek) {
    let topbar = document.getElementById("do-cam-topbar");

    if (!conf.active) {
        if (topbar) topbar.remove();
        return;
    }

    if (!topbar) {
        topbar = document.createElement("div");
        topbar.id = "do-cam-topbar";
        document.body.appendChild(topbar);
    }

    const isGM = Boolean(game.user?.isGM);
    const canPeek = conf.allowPlayerPeek || isGM;

    // Botones rápidos de selección de Orador para el GM cuando está en Modo Orador
    let gmSpeakerPillsHtml = "";
    if (isGM && conf.layout === "spotlight" && !effectivePeek) {
        const visibleCams = getVisibleCameraElements();
        const pinnedSet = new Set(conf.pinnedUserIds || []);
        // Si no hay ninguno fijado explícitamente y estamos en manual, marcamos el fallback (GM o primera cámara)
        if (!conf.spotlightAutoVoice && pinnedSet.size === 0 && visibleCams.length > 0) {
            const gmCam = visibleCams.find(el => game.users?.get(el.dataset.user)?.isGM);
            const fallbackId = gmCam?.dataset.user || visibleCams[0]?.dataset.user;
            if (fallbackId) pinnedSet.add(fallbackId);
        }

        const userButtons = visibleCams.map(el => {
            const uid = el.dataset.user;
            const u = game.users?.get(uid);
            if (!u) return "";
            const isSelected = !conf.spotlightAutoVoice && pinnedSet.has(uid);
            const shortName = u.character?.name || u.name;
            return `
                <button type="button" class="do-cam-btn do-cam-speaker-pill ${isSelected ? "do-cam-btn-amber is-active" : ""}" data-speaker-uid="${uid}" title="${t("TDM_CAM.SpeakerPillTitle", { name: u.name })}">
                    <i class="fa-solid ${u.isGM ? "fa-crown" : "fa-user"}"></i>
                    <span>${shortName}</span>
                </button>
            `;
        }).join("");

        gmSpeakerPillsHtml = `
            <span class="do-cam-sep"></span>
            <div class="do-cam-speaker-bar" title="${t("TDM_CAM.SpeakerBarTitle")}">
                <span class="do-cam-speaker-label"><i class="fa-solid fa-star"></i> ${t("TDM_CAM.SpeakerLabel")}</span>
                ${userButtons}
                <button type="button" class="do-cam-btn ${conf.spotlightAutoVoice ? "is-active" : ""}" id="do-cam-top-autovoice-btn" title="${conf.spotlightAutoVoice ? t("TDM_CAM.AutoVoiceOnTitle") : t("TDM_CAM.AutoVoiceOffTitle")}">
                    <i class="fa-solid fa-microphone-lines"></i>
                    <span>${t("TDM_CAM.AutoVoice")}</span>
                </button>
            </div>
        `;
    }

    const modeBadgeText = effectivePeek
        ? t("TDM_CAM.BadgePeeking")
        : (conf.layout === "spotlight" ? t("TDM_CAM.BadgeSpotlight") : t("TDM_CAM.BadgeConversation"));

    topbar.innerHTML = `
        <div class="do-cam-topbar-left">
            <span class="do-cam-dot"></span>
            <span class="do-cam-badge">
                <i class="fa-solid ${conf.layout === "spotlight" ? "fa-person-rays" : "fa-users-viewfinder"}"></i>
                ${modeBadgeText}
            </span>
        </div>

        <div class="do-cam-topbar-actions">
            ${canPeek ? `
            <button type="button" class="do-cam-btn" id="do-cam-peek-btn" title="${effectivePeek ? t("TDM_CAM.PeekBackTitle") : t("TDM_CAM.PeekSceneTitle")}">
                <i class="fa-solid ${effectivePeek ? "fa-users-viewfinder" : "fa-map"}"></i>
                <span>${effectivePeek ? t("TDM_CAM.PeekBack") : t("TDM_CAM.PeekScene")}</span>
            </button>
            ` : ""}

            ${!effectivePeek ? `
            <button type="button" class="do-cam-btn ${localFullscreen ? "is-active" : ""}" id="do-cam-fs-btn" title="${localFullscreen ? t("TDM_CAM.FullscreenOnTitle") : t("TDM_CAM.FullscreenOffTitle")}">
                <i class="fa-solid ${localFullscreen ? "fa-compress" : "fa-expand"}"></i>
                <span>${localFullscreen ? t("TDM_CAM.FullscreenOn") : t("TDM_CAM.FullscreenOff")}</span>
            </button>
            ` : ""}

            ${isGM ? `
            <span class="do-cam-sep"></span>

            <button type="button" class="do-cam-btn ${conf.layout === "grid" ? "is-active" : ""}" id="do-cam-top-grid-btn" title="${t("TDM_CAM.GridTitle")}">
                <i class="fa-solid fa-table-cells-large"></i>
                <span>${t("TDM_CAM.Grid")}</span>
            </button>

            <button type="button" class="do-cam-btn ${conf.layout === "spotlight" ? "is-active" : ""}" id="do-cam-top-spot-btn" title="${t("TDM_CAM.SpotlightTitle")}">
                <i class="fa-solid fa-person-rays"></i>
                <span>${t("TDM_CAM.Spotlight")}</span>
            </button>

            ${gmSpeakerPillsHtml}

            <span class="do-cam-sep"></span>

            <button type="button" class="do-cam-btn ${conf.privateActive ? "do-cam-btn-amber is-active" : ""}" id="do-cam-top-priv-btn" title="Gestionar Sala Privada (llevar a X jugadores con el Máster)">
                <i class="fa-solid ${conf.privateActive ? "fa-user-lock" : "fa-lock"}"></i>
                <span>${conf.privateActive ? `Privado (${conf.privateUserIds.length})` : "Privado"}</span>
            </button>

            <button type="button" class="do-cam-btn do-cam-btn-amber" id="do-cam-top-gm-btn" title="Abrir ajustes de Modo Conversación">
                <i class="fa-solid fa-sliders"></i>
            </button>

            <button type="button" class="do-cam-btn do-cam-btn-danger" id="do-cam-top-off-btn" title="Desactivar Modo Conversación y devolver las cámaras de todos a la barra normal">
                <i class="fa-solid fa-xmark"></i>
                <span>Barra Normal</span>
            </button>
            ` : ""}
        </div>
    `;

    topbar.querySelector("#do-cam-peek-btn")?.addEventListener("click", () => {
        localPlayerPeek = !localPlayerPeek;
        syncConversationModeState();
    });

    topbar.querySelector("#do-cam-fs-btn")?.addEventListener("click", () => {
        localFullscreen = !localFullscreen;
        setSidebarCollapsed(localFullscreen);
        syncConversationModeState();
    });

    if (isGM) {
        topbar.querySelector("#do-cam-top-grid-btn")?.addEventListener("click", async () => {
            await updateConfig({ layout: "grid" });
        });

        topbar.querySelector("#do-cam-top-spot-btn")?.addEventListener("click", async () => {
            const patch = { layout: "spotlight" };
            if (!conf.pinnedUserIds || conf.pinnedUserIds.length === 0) {
                patch.pinnedUserIds = [game.user.id];
            }
            await updateConfig(patch);
        });

        topbar.querySelectorAll(".do-cam-speaker-pill").forEach(btn => {
            btn.addEventListener("click", async (ev) => {
                const uid = btn.dataset.speakerUid;
                const additive = ev.ctrlKey || ev.shiftKey || ev.metaKey;
                await selectSpotlightSpeaker(uid, additive);
            });
        });

        topbar.querySelector("#do-cam-top-autovoice-btn")?.addEventListener("click", async () => {
            const nextAuto = !conf.spotlightAutoVoice;
            await updateConfig({ spotlightAutoVoice: nextAuto });
            ui.notifications?.info(
                nextAuto
                    ? "Modo Orador: Cambio automático por voz activado (con retardo anti-saltos)."
                    : "Modo Orador: Control manual del Máster activado."
            );
        });

        topbar.querySelector("#do-cam-top-priv-btn")?.addEventListener("click", () => {
            openPrivateRoomModal();
        });

        topbar.querySelector("#do-cam-top-gm-btn")?.addEventListener("click", () => {
            openGmModal();
        });

        topbar.querySelector("#do-cam-top-off-btn")?.addEventListener("click", async () => {
            await updateConfig({ active: false });
            ui.notifications?.info(t("TDM_CAM.NotifyReturned"));
        });
    }
}

/* ==========================================================================
   5. BARRA DEL MÁSTER (ACOPLADA EN V13/V14 O ARRASTRABLE LIBREMENTE)
   ========================================================================== */

const GM_BAR_POS_STORAGE_KEY = "tallerdemeix-camaras.gmBarPos";
let gmBarResizeListenerBound = false;

function loadGmBarCustomPos() {
    try {
        const raw = localStorage.getItem(GM_BAR_POS_STORAGE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (typeof parsed?.left === "number" && typeof parsed?.top === "number") {
            return parsed;
        }
    } catch (_err) {
        // Ignorar errores de almacenamiento
    }
    return null;
}

function saveGmBarCustomPos(left, top) {
    try {
        localStorage.setItem(GM_BAR_POS_STORAGE_KEY, JSON.stringify({ left: Math.round(left), top: Math.round(top) }));
    } catch (_err) {
        // Ignorar errores de almacenamiento
    }
}

function clearGmBarCustomPos() {
    try {
        localStorage.removeItem(GM_BAR_POS_STORAGE_KEY);
    } catch (_err) {
        // Ignorar errores de almacenamiento
    }
}

function clampGmBarCoords(bar, left, top) {
    const rect = bar.getBoundingClientRect();
    const w = rect.width || 270;
    const h = rect.height || 34;
    const maxLeft = Math.max(8, window.innerWidth - w - 8);
    const maxTop = Math.max(8, window.innerHeight - h - 8);
    return {
        left: Math.max(8, Math.min(maxLeft, left)),
        top: Math.max(8, Math.min(maxTop, top))
    };
}

function computeSafeBottomLeftOffset() {
    let highestFromBottom = 42;
    const camViews = document.getElementById("camera-views");
    const isBottomDock = Boolean(
        camViews &&
        (camViews.classList.contains("bottom") || camViews.classList.contains("camera-position-bottom"))
    );
    const candidates = [
        document.getElementById("players"),
        document.getElementById("hotbar"),
        isBottomDock ? camViews : null,
        document.querySelector("#camera-views > .user-controls"),
        document.querySelector("#camera-views .user-controls")
    ];

    for (const el of candidates) {
        if (!el) continue;
        const style = window.getComputedStyle(el);
        if (style.display === "none" || style.visibility === "hidden") continue;
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) continue;
        // Solo elementos que ocupen la zona inferior izquierda (o el dock inferior completo)
        if ((rect.left < 340 || el === camViews) && rect.bottom > window.innerHeight - 360) {
            const topFromBottom = window.innerHeight - rect.top;
            if (topFromBottom > highestFromBottom && topFromBottom < window.innerHeight - 120) {
                highestFromBottom = topFromBottom;
            }
        }
    }

    return Math.round(highestFromBottom + 8);
}

function positionGmBar(bar, camViews, conf) {
    if (!bar) return;

    const customPos = loadGmBarCustomPos();
    if (customPos) {
        if (bar.parentElement !== document.body) {
            document.body.appendChild(bar);
        }
        bar.classList.remove("is-floating-auto");
        bar.classList.add("is-floating-custom");
        bar.style.bottom = "";
        bar.style.right = "";
        const clamped = clampGmBarCoords(bar, customPos.left, customPos.top);
        bar.style.left = `${clamped.left}px`;
        bar.style.top = `${clamped.top}px`;
        return;
    }

    const userControls = camViews?.querySelector(":scope > .user-controls");
    const isNormalVertical = Boolean(
        camViews &&
        userControls &&
        !conf.active &&
        !camViews.classList.contains("horizontal") &&
        !camViews.classList.contains("minimized") &&
        !camViews.classList.contains("camera-position-bottom") &&
        !camViews.classList.contains("camera-position-top")
    );

    if (isNormalVertical) {
        bar.classList.remove("is-floating-auto", "is-floating-custom");
        bar.style.left = "";
        bar.style.top = "";
        bar.style.right = "";
        bar.style.bottom = "";
        if (bar.nextElementSibling !== userControls) {
            userControls.before(bar);
        }
        return;
    }

    // En Modo Conversación, barra horizontal o V13: flotante sobre el obstáculo más alto abajo-izquierda
    if (bar.parentElement !== document.body) {
        document.body.appendChild(bar);
    }
    bar.classList.remove("is-floating-custom");
    bar.classList.add("is-floating-auto");
    bar.style.top = "";
    bar.style.right = "";
    bar.style.left = "12px";
    bar.style.bottom = `${computeSafeBottomLeftOffset()}px`;
}

function bindGmBarDrag(bar) {
    const handle = bar.querySelector(".do-cam-gm-drag-handle");
    if (!handle) return;

    handle.addEventListener("dblclick", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        clearGmBarCustomPos();
        positionGmBar(bar, getCameraViewsElement(), getConfig());
        ui.notifications?.info(t("TDM_CAM.NotifyBarDocked"));
    });

    handle.addEventListener("pointerdown", (ev) => {
        if (ev.button !== 0) return;
        ev.preventDefault();
        ev.stopPropagation();

        const startRect = bar.getBoundingClientRect();
        const offsetX = ev.clientX - startRect.left;
        const offsetY = ev.clientY - startRect.top;

        if (bar.parentElement !== document.body) {
            document.body.appendChild(bar);
        }
        bar.classList.remove("is-floating-auto");
        bar.classList.add("is-floating-custom", "is-dragging");
        bar.style.bottom = "";
        bar.style.right = "";
        bar.style.left = `${startRect.left}px`;
        bar.style.top = `${startRect.top}px`;

        const onPointerMove = (moveEv) => {
            const clamped = clampGmBarCoords(bar, moveEv.clientX - offsetX, moveEv.clientY - offsetY);
            bar.style.left = `${clamped.left}px`;
            bar.style.top = `${clamped.top}px`;
        };

        const onPointerUp = () => {
            window.removeEventListener("pointermove", onPointerMove);
            window.removeEventListener("pointerup", onPointerUp);
            bar.classList.remove("is-dragging");
            const finalRect = bar.getBoundingClientRect();
            saveGmBarCustomPos(finalRect.left, finalRect.top);
        };

        window.addEventListener("pointermove", onPointerMove);
        window.addEventListener("pointerup", onPointerUp);
    });
}

function renderOrUpdateGmBar(conf) {
    if (!game.user?.isGM) return;

    const camViews = getCameraViewsElement();
    if (!camViews) return;

    let bar = document.getElementById("do-cam-gm-bar");
    if (!bar) {
        bar = document.createElement("div");
        bar.id = "do-cam-gm-bar";
    }

    setClass(bar, "is-center-active", conf.active);

    bar.innerHTML = `
        <span class="do-cam-gm-drag-handle" title="${t("TDM_CAM.BarDragTitle")}">
            <i class="fa-solid fa-grip-vertical"></i>
        </span>
        <button type="button" class="do-cam-btn do-cam-gm-bar-main ${conf.active ? "do-cam-btn-success" : ""}" id="do-cam-bar-toggle" title="${conf.active ? t("TDM_CAM.BarToggleOnTitle") : t("TDM_CAM.BarToggleOffTitle")}">
            <i class="fa-solid ${conf.active ? "fa-users-viewfinder" : "fa-video"}"></i>
            <span>${conf.active ? t("TDM_CAM.BarCenterOn") : t("TDM_CAM.BarCenterOff")}</span>
        </button>
        <button type="button" class="do-cam-btn do-cam-gm-bar-priv ${conf.privateActive ? "do-cam-btn-amber is-active" : ""}" id="do-cam-bar-priv" title="${conf.privateActive ? t("TDM_CAM.BarPrivOnTitle") : t("TDM_CAM.BarPrivOffTitle")}">
            <i class="fa-solid ${conf.privateActive ? "fa-user-lock" : "fa-lock"}"></i>
            <span>${conf.privateActive ? t("TDM_CAM.BarPrivOn", { count: conf.privateUserIds.length }) : t("TDM_CAM.BarPrivOff")}</span>
        </button>
        ${conf.privateActive ? `
        <button type="button" class="do-cam-btn do-cam-btn-danger do-cam-gm-bar-endpriv" id="do-cam-bar-end-priv" title="${t("TDM_CAM.BarEndPrivTitle")}">
            <i class="fa-solid fa-unlock"></i>
        </button>
        ` : ""}
        <button type="button" class="do-cam-btn do-cam-gm-bar-cfg" id="do-cam-bar-settings" title="${t("TDM_CAM.BarSettingsTitle")}">
            <i class="fa-solid fa-sliders"></i>
        </button>
    `;

    positionGmBar(bar, camViews, conf);
    bindGmBarDrag(bar);

    if (!gmBarResizeListenerBound) {
        gmBarResizeListenerBound = true;
        window.addEventListener("resize", () => {
            const currentBar = document.getElementById("do-cam-gm-bar");
            if (currentBar) positionGmBar(currentBar, getCameraViewsElement(), getConfig());
        });
    }

    bar.querySelector("#do-cam-bar-toggle")?.addEventListener("click", async (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        const cur = getConfig();
        const nextActive = !cur.active;
        await updateConfig({ active: nextActive }, nextActive);
        ui.notifications?.info(
            nextActive ? t("TDM_CAM.NotifyCenterOn") : t("TDM_CAM.NotifyCenterOff")
        );
    });

    bar.querySelector("#do-cam-bar-priv")?.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        openPrivateRoomModal();
    });

    bar.querySelector("#do-cam-bar-end-priv")?.addEventListener("click", async (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        await endPrivateRoom();
    });

    bar.querySelector("#do-cam-bar-settings")?.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        openGmModal();
    });
}

/* ==========================================================================
   6. MODAL DE SALA PRIVADA (SELECCIÓN DE JUGADORES PARA EL MÁSTER)
   ========================================================================== */

async function startPrivateRoom(userIds, alsoBringToCenter = false) {
    if (!game.user?.isGM) return;
    const cleanIds = Array.from(new Set((userIds || []).filter(Boolean)));
    const patch = {
        privateActive: true,
        privateUserIds: cleanIds
    };
    if (alsoBringToCenter) {
        patch.active = true;
    }
    await updateConfig(patch, alsoBringToCenter);
    const names = getPrivateParticipantNames({ privateUserIds: cleanIds });
    ui.notifications?.info(
        names.length
            ? t("TDM_CAM.NotifyPrivOn", { names: names.join(", ") })
            : t("TDM_CAM.NotifyPrivGMOnly")
    );
}

async function endPrivateRoom() {
    if (!game.user?.isGM) return;
    await updateConfig({
        privateActive: false,
        privateUserIds: []
    });
    ui.notifications?.info(t("TDM_CAM.NotifyPrivEnd"));
}

function openPrivateRoomModal() {
    if (!game.user?.isGM) return;

    let backdrop = document.getElementById("do-cam-priv-backdrop");
    if (!backdrop) {
        backdrop = document.createElement("div");
        backdrop.id = "do-cam-priv-backdrop";
        backdrop.className = "do-cam-gm-backdrop";
        backdrop.addEventListener("click", (ev) => {
            if (ev.target === backdrop) backdrop.remove();
        });
        document.body.appendChild(backdrop);
    }

    renderPrivateModalContent(backdrop, getConfig());
}

function refreshPrivateModalIfOpen(conf) {
    const backdrop = document.getElementById("do-cam-priv-backdrop");
    if (backdrop) {
        renderPrivateModalContent(backdrop, conf || getConfig());
    }
}

function renderPrivateModalContent(backdrop, conf) {
    const players = Array.from(game.users || [])
        .filter(u => !u.isGM)
        .sort((a, b) => (Number(b.active) - Number(a.active)) || a.name.localeCompare(b.name));

    const selectedSet = new Set(conf.privateUserIds || []);

    const playersHtml = players.length === 0
        ? `<div class="do-cam-empty-msg">${t("TDM_CAM.NoPlayers")}</div>`
        : players.map(u => {
            const isSelected = selectedSet.has(u.id);
            const safeId = escapeHtml(u.id);
            const safeName = escapeHtml(u.name);
            const safeCharName = escapeHtml(u.character?.name || "");
            const safeAvatarSrc = escapeHtml(sanitizeMediaUrl(u.character?.img || u.avatar, "icons/svg/mystery-man.svg"));
            return `
                <div class="do-cam-priv-user-card ${isSelected ? "is-selected" : ""} ${u.active ? "is-online" : "is-offline"}" data-user-id="${safeId}" role="button" tabindex="0">
                    <input type="checkbox" class="do-cam-priv-user-cb" value="${safeId}" ${isSelected ? "checked" : ""} />
                    <img src="${safeAvatarSrc}" alt="${safeName}" class="do-cam-priv-avatar" />
                    <div class="do-cam-priv-user-meta">
                        <div class="do-cam-priv-user-name">
                            <span class="do-cam-status-dot ${u.active ? "online" : "offline"}"></span>
                            <strong>${safeName}</strong>
                        </div>
                        <div class="do-cam-priv-user-sub">
                            ${safeCharName ? safeCharName : (u.active ? t("TDM_CAM.Online") : t("TDM_CAM.Offline"))}
                        </div>
                    </div>
                    <div class="do-cam-priv-check-icon">
                        <i class="fa-solid ${isSelected ? "fa-circle-check" : "fa-circle"}"></i>
                    </div>
                </div>
            `;
        }).join("");

    backdrop.innerHTML = `
        <div class="do-cam-gm-modal">
            <div class="do-cam-gm-header">
                <div class="do-cam-gm-title">
                    <i class="fa-solid fa-user-lock"></i>
                    <span>${t("TDM_CAM.PrivModalTitle")}</span>
                </div>
                <button type="button" class="do-cam-btn" id="do-cam-priv-modal-close">
                    <i class="fa-solid fa-xmark"></i>
                    <span>${t("TDM_CAM.Close")}</span>
                </button>
            </div>

            <div class="do-cam-gm-body">
                <div class="do-cam-gm-card" style="border-color: ${conf.privateActive ? "#f59e0b" : "#334155"};">
                    <div class="do-cam-gm-row">
                        <div class="do-cam-gm-row-text">
                            <strong>${conf.privateActive ? t("TDM_CAM.PrivModalActive") : t("TDM_CAM.PrivModalIdle")}</strong>
                            <span>${t("TDM_CAM.PrivModalDesc")}</span>
                        </div>
                    </div>
                </div>

                <div class="do-cam-gm-card">
                    <div class="do-cam-gm-card-title">
                        <span><i class="fa-solid fa-users"></i> ${t("TDM_CAM.PrivModalPickTitle")}</span>
                        <div style="display:flex; gap:6px;">
                            <button type="button" class="do-cam-btn" id="do-cam-priv-sel-online">${t("TDM_CAM.Online")}</button>
                            <button type="button" class="do-cam-btn" id="do-cam-priv-sel-none">${t("TDM_CAM.None")}</button>
                        </div>
                    </div>

                    <div class="do-cam-priv-user-grid">
                        ${playersHtml}
                    </div>
                </div>

                <div class="do-cam-gm-card">
                    <div class="do-cam-gm-row">
                        <label for="do-cam-priv-center-cb" style="cursor:pointer;">${t("TDM_CAM.PrivModalAlsoCenter")}</label>
                        <input type="checkbox" id="do-cam-priv-center-cb" ${conf.active ? "checked" : ""} />
                    </div>
                </div>

                <div class="do-cam-gm-row" style="justify-content: flex-end; gap: 8px; margin-top: 2px;">
                    ${conf.privateActive ? `
                    <button type="button" class="do-cam-btn do-cam-btn-danger" id="do-cam-priv-modal-end" style="padding: 7px 12px; font-size: 12px;">
                        <i class="fa-solid fa-unlock"></i>
                        <span>${t("TDM_CAM.PrivModalEndAll")}</span>
                    </button>
                    ` : ""}
                    <button type="button" class="do-cam-btn do-cam-btn-success" id="do-cam-priv-modal-apply" style="padding: 7px 14px; font-size: 12px;">
                        <i class="fa-solid fa-user-lock"></i>
                        <span>${conf.privateActive ? t("TDM_CAM.PrivModalUpdate") : t("TDM_CAM.PrivModalStart")}</span>
                    </button>
                </div>
            </div>
        </div>
    `;

    backdrop.querySelector("#do-cam-priv-modal-close")?.addEventListener("click", () => backdrop.remove());

    const syncCardUI = () => {
        backdrop.querySelectorAll(".do-cam-priv-user-card").forEach(card => {
            const cb = card.querySelector(".do-cam-priv-user-cb");
            const icon = card.querySelector(".do-cam-priv-check-icon i");
            const checked = Boolean(cb?.checked);
            setClass(card, "is-selected", checked);
            if (icon) {
                icon.className = `fa-solid ${checked ? "fa-circle-check" : "fa-circle"}`;
            }
        });
    };

    backdrop.querySelectorAll(".do-cam-priv-user-card").forEach(card => {
        card.addEventListener("click", (ev) => {
            ev.preventDefault();
            const cb = card.querySelector(".do-cam-priv-user-cb");
            if (cb) {
                cb.checked = !cb.checked;
                syncCardUI();
            }
        });
    });

    backdrop.querySelector("#do-cam-priv-sel-online")?.addEventListener("click", () => {
        backdrop.querySelectorAll(".do-cam-priv-user-card").forEach(card => {
            const cb = card.querySelector(".do-cam-priv-user-cb");
            if (cb) cb.checked = card.classList.contains("is-online");
        });
        syncCardUI();
    });

    backdrop.querySelector("#do-cam-priv-sel-none")?.addEventListener("click", () => {
        backdrop.querySelectorAll(".do-cam-priv-user-card").forEach(card => {
            const cb = card.querySelector(".do-cam-priv-user-cb");
            if (cb) cb.checked = false;
        });
        syncCardUI();
    });

    backdrop.querySelector("#do-cam-priv-modal-apply")?.addEventListener("click", async () => {
        const chosenIds = Array.from(backdrop.querySelectorAll(".do-cam-priv-user-cb:checked")).map(cb => cb.value);
        const bringToCenter = Boolean(backdrop.querySelector("#do-cam-priv-center-cb")?.checked);
        await startPrivateRoom(chosenIds, bringToCenter);
        backdrop.remove();
    });

    backdrop.querySelector("#do-cam-priv-modal-end")?.addEventListener("click", async () => {
        await endPrivateRoom();
        backdrop.remove();
    });
}

/* ==========================================================================
   7. MODAL DE CONFIGURACIÓN GENERAL DEL MÁSTER
   ========================================================================== */

function openGmModal() {
    if (!game.user?.isGM) return;

    let backdrop = document.getElementById("do-cam-gm-backdrop");
    if (!backdrop) {
        backdrop = document.createElement("div");
        backdrop.id = "do-cam-gm-backdrop";
        backdrop.className = "do-cam-gm-backdrop";
        backdrop.addEventListener("click", (ev) => {
            if (ev.target === backdrop) backdrop.remove();
        });
        document.body.appendChild(backdrop);
    }

    renderGmModalContent(backdrop, getConfig());
}

function refreshGmModalIfOpen(conf) {
    const backdrop = document.getElementById("do-cam-gm-backdrop");
    if (backdrop) {
        renderGmModalContent(backdrop, conf || getConfig());
    }
}

function renderGmModalContent(backdrop, conf) {
    const users = Array.from(game.users || []).sort((a, b) => (Number(b.isGM) - Number(a.isGM)) || (Number(b.active) - Number(a.active)) || a.name.localeCompare(b.name));
    const pinnedSet = new Set(conf.pinnedUserIds || []);

    const speakerCardsHtml = users.map(u => {
        const isSelected = !conf.spotlightAutoVoice && pinnedSet.has(u.id);
        const safeId = escapeHtml(u.id);
        const safeName = escapeHtml(u.name);
        const safeCharLabel = escapeHtml(u.character?.name ? u.character.name : (u.isGM ? "GM" : ""));
        return `
            <button type="button" class="do-cam-btn ${isSelected ? "do-cam-btn-amber is-active" : ""}" data-modal-speaker="${safeId}" title="${safeName}">
                <i class="fa-solid ${u.isGM ? "fa-crown" : "fa-user"}"></i>
                <span>${safeName}${safeCharLabel ? ` (${safeCharLabel})` : ""}</span>
            </button>
        `;
    }).join("");

    const currentNormalWidth = getNormalSidebarWidth();
    const privNames = getPrivateParticipantNames(conf);
    const safePrivNames = escapeHtml(privNames.join(", ") || t("TDM_CAM.GMOnly"));

    backdrop.innerHTML = `
        <div class="do-cam-gm-modal">
            <div class="do-cam-gm-header">
                <div class="do-cam-gm-title">
                    <i class="fa-solid fa-users-viewfinder"></i>
                    <span>${t("TDM_CAM.CfgTitle")}</span>
                </div>
                <button type="button" class="do-cam-btn" id="do-cam-modal-close">
                    <i class="fa-solid fa-xmark"></i>
                    <span>${t("TDM_CAM.Close")}</span>
                </button>
            </div>

            <div class="do-cam-gm-body">
                <!-- 1. Conmutador Principal: Barra Normal vs Centro -->
                <div class="do-cam-gm-card" style="border-color: ${conf.active ? "#10b981" : "#334155"};">
                    <div class="do-cam-gm-row">
                        <div class="do-cam-gm-row-text">
                            <strong>${t("TDM_CAM.CfgPosTitle")}</strong>
                            <span>${conf.active ? t("TDM_CAM.CfgPosCenter") : t("TDM_CAM.CfgPosNormal")}</span>
                        </div>
                        <div class="do-cam-gm-row-actions">
                            ${conf.active ? `
                            <button type="button" class="do-cam-btn" id="do-cam-force-sync-btn" title="${t("TDM_CAM.CfgSyncTitle")}">
                                <i class="fa-solid fa-arrows-to-circle"></i>
                                <span>${t("TDM_CAM.CfgSync")}</span>
                            </button>
                            ` : ""}
                            <button type="button" id="do-cam-modal-toggle-active" class="do-cam-btn ${conf.active ? "do-cam-btn-danger" : "do-cam-btn-success"}">
                                <i class="fa-solid ${conf.active ? "fa-down-left-and-up-right-to-center" : "fa-up-right-and-down-left-from-center"}"></i>
                                <span>${conf.active ? t("TDM_CAM.CfgToNormal") : t("TDM_CAM.CfgToCenter")}</span>
                            </button>
                        </div>
                    </div>
                </div>

                <!-- 2. Sala Privada -->
                <div class="do-cam-gm-card" style="border-color: ${conf.privateActive ? "#f59e0b" : "#1e293b"};">
                    <div class="do-cam-gm-row">
                        <div class="do-cam-gm-row-text">
                            <strong>${conf.privateActive ? t("TDM_CAM.CfgPrivActive", { names: safePrivNames }) : t("TDM_CAM.CfgPrivIdle")}</strong>
                            <span>${t("TDM_CAM.CfgPrivDesc")}</span>
                        </div>
                        <div class="do-cam-gm-row-actions">
                            ${conf.privateActive ? `
                            <button type="button" class="do-cam-btn do-cam-btn-danger" id="do-cam-modal-end-priv">
                                <i class="fa-solid fa-unlock"></i>
                                <span>${t("TDM_CAM.CfgPrivEnd")}</span>
                            </button>
                            ` : ""}
                            <button type="button" class="do-cam-btn do-cam-btn-amber" id="do-cam-modal-open-priv">
                                <i class="fa-solid fa-user-lock"></i>
                                <span>${conf.privateActive ? t("TDM_CAM.CfgPrivEdit") : t("TDM_CAM.CfgPrivSetup")}</span>
                            </button>
                        </div>
                    </div>
                </div>

                <!-- 3. Elección de Diseño en el Centro: Cuadrícula vs Destacar Orador -->
                <div class="do-cam-gm-card">
                    <div class="do-cam-gm-card-title">
                        <span><i class="fa-solid fa-table-columns"></i> ${t("TDM_CAM.CfgLayoutTitle")}</span>
                    </div>
                    <div class="do-cam-mode-grid">
                        <div class="do-cam-mode-option ${conf.layout === "grid" ? "is-selected" : ""}" data-layout="grid" role="button" tabindex="0">
                            <div class="do-cam-mode-title">
                                <i class="fa-solid fa-table-cells-large"></i>
                                <span>${t("TDM_CAM.Grid")}</span>
                            </div>
                            <div class="do-cam-mode-desc">${t("TDM_CAM.CfgGridDesc")}</div>
                        </div>
                        <div class="do-cam-mode-option ${conf.layout === "spotlight" ? "is-selected" : ""}" data-layout="spotlight" role="button" tabindex="0">
                            <div class="do-cam-mode-title">
                                <i class="fa-solid fa-person-rays"></i>
                                <span>${t("TDM_CAM.CfgSpotTitle")}</span>
                            </div>
                            <div class="do-cam-mode-desc">${t("TDM_CAM.CfgSpotDesc")}</div>
                        </div>
                    </div>

                    ${conf.layout === "spotlight" ? `
                    <div style="margin-top: 4px; padding-top: 8px; border-top: 1px solid #1e293b; display:flex; flex-direction:column; gap:8px;">
                        <div class="do-cam-gm-row">
                            <span style="font-size:12px; color:#cbd5e1;">${t("TDM_CAM.CfgWhoTop")}</span>
                        </div>
                        <div style="display:flex; flex-wrap:wrap; gap:6px;">
                            ${speakerCardsHtml}
                        </div>

                        <div class="do-cam-gm-row" style="margin-top: 4px; padding-top: 6px; border-top: 1px dashed #1e293b;">
                            <label for="do-cam-autovoice-cb" style="cursor:pointer;">${t("TDM_CAM.CfgAutoVoice")}</label>
                            <input type="checkbox" id="do-cam-autovoice-cb" ${conf.spotlightAutoVoice ? "checked" : ""} />
                        </div>

                        ${conf.spotlightAutoVoice ? `
                        <div class="do-cam-gm-row">
                            <label>${t("TDM_CAM.CfgActDelay")} <strong id="do-cam-act-val" style="color:#38bdf8;">${conf.voiceActivateDelayMs}ms</strong></label>
                            <input type="range" id="do-cam-act-slider" min="300" max="3000" step="100" value="${conf.voiceActivateDelayMs}" style="width:150px;" />
                        </div>
                        <div class="do-cam-gm-row">
                            <label>${t("TDM_CAM.CfgHoldDelay")} <strong id="do-cam-hold-val" style="color:#38bdf8;">${conf.holdDelayMs}ms</strong></label>
                            <input type="range" id="do-cam-hold-slider" min="500" max="4000" step="100" value="${conf.holdDelayMs}" style="width:150px;" />
                        </div>
                        ` : ""}
                    </div>
                    ` : ""}
                </div>

                <!-- 4. Tamaño de la Barra Izquierda en Modo Normal y Opciones Visuales -->
                <div class="do-cam-gm-card">
                    <div class="do-cam-gm-card-title">
                        <span><i class="fa-solid fa-sliders"></i> ${t("TDM_CAM.CfgVisualTitle")}</span>
                    </div>

                    <div class="do-cam-gm-row">
                        <label>${t("TDM_CAM.CfgNormWidth")} <strong id="do-cam-normw-val" style="color:#38bdf8;">${currentNormalWidth}px</strong></label>
                        <input type="range" id="do-cam-normw-slider" min="160" max="560" step="10" value="${currentNormalWidth}" style="width:160px;" />
                    </div>

                    <div class="do-cam-gm-row" style="flex-wrap:wrap;gap:6px;padding-top:6px;border-top:1px solid rgba(255,255,255,0.08);">
                        <label for="do-cam-floatw-input">${t("TDM_CAM.Float.WidthLabel")}</label>
                        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                            <input type="number" id="do-cam-floatw-input" min="140" max="560" step="10" value="${window.TallerDeMeixCamaras?.getFloatingWidthSummary?.()?.gmWidth || window.TallerDeMeixCamaras?.getFloatingWidthSummary?.()?.sampleWidth || 300}" style="width:78px;padding:3px 6px;border-radius:5px;border:1px solid rgba(217,138,71,0.45);background:#130f1a;color:#efe6d8;font-weight:700;text-align:center;" />
                            <span style="font-size:11px;color:#a69b90;">px</span>
                            <button type="button" class="do-cam-btn" id="do-cam-floatw-apply" title="${t("TDM_CAM.Float.ApplyWidthTitle")}">${t("TDM_CAM.Float.ApplyWidth")}</button>
                            <button type="button" class="do-cam-btn do-cam-btn-amber" id="do-cam-floatw-match-gm" title="${t("TDM_CAM.Float.MatchGMTitle")}">${t("TDM_CAM.Float.MatchGM")}</button>
                            <button type="button" class="do-cam-btn" id="do-cam-floatw-dock-all" title="${t("TDM_CAM.Float.ResetAllTitle")}">${t("TDM_CAM.Float.ResetAll")}</button>
                        </div>
                    </div>

                    <div class="do-cam-gm-row">
                        <label for="do-cam-allow-peek-cb" style="cursor:pointer;">${t("TDM_CAM.CfgAllowPeek")}</label>
                        <input type="checkbox" id="do-cam-allow-peek-cb" ${conf.allowPlayerPeek ? "checked" : ""} />
                    </div>

                    <div class="do-cam-gm-row">
                        <label for="do-cam-bg-select">${t("TDM_CAM.CfgBgLabel")}</label>
                        <select id="do-cam-bg-select" class="do-cam-select">
                            <option value="blur" ${conf.backgroundStyle === "blur" ? "selected" : ""}>${t("TDM_CAM.CfgBgBlur")}</option>
                            <option value="dark" ${conf.backgroundStyle === "dark" ? "selected" : ""}>${t("TDM_CAM.CfgBgDark")}</option>
                            <option value="dim" ${conf.backgroundStyle === "dim" ? "selected" : ""}>${t("TDM_CAM.CfgBgDim")}</option>
                        </select>
                    </div>

                    <div class="do-cam-gm-row">
                        <label for="do-cam-aspect-select">${t("TDM_CAM.CfgAspectLabel")}</label>
                        <select id="do-cam-aspect-select" class="do-cam-select">
                            <option value="4/3" ${conf.aspectRatio === "4/3" ? "selected" : ""}>${t("TDM_CAM.CfgAspect43")}</option>
                            <option value="16/9" ${conf.aspectRatio === "16/9" ? "selected" : ""}>${t("TDM_CAM.CfgAspect169")}</option>
                        </select>
                    </div>

                    <div class="do-cam-gm-row">
                        <label for="do-cam-pause-dc-cb" style="cursor:pointer;">${t("TDM_CAM.CfgPauseDC")}</label>
                        <input type="checkbox" id="do-cam-pause-dc-cb" ${conf.pauseDialogosCentrales ? "checked" : ""} />
                    </div>

                    <div class="do-cam-gm-row">
                        <label for="do-cam-portrait-cb" style="cursor:pointer;">${t("TDM_CAM.CfgPortraitFallback")}</label>
                        <input type="checkbox" id="do-cam-portrait-cb" ${conf.useCharacterPortraitFallback ? "checked" : ""} />
                    </div>
                </div>
                ${buildLiveKitPromoCardHtml()}
            </div>
        </div>
    `;

    backdrop.querySelector("#do-cam-copy-lk-manifest")?.addEventListener("click", async () => {
        const url = "https://github.com/meix13/tallerdemeix-livekit/releases/latest/download/module.json";
        try {
            await navigator.clipboard.writeText(url);
            ui.notifications?.info(t("TDM_CAM.LiveKitPromo.Copied"));
        } catch {
            prompt("Manifest URL:", url);
        }
    });

    backdrop.querySelector("#do-cam-modal-close")?.addEventListener("click", () => backdrop.remove());

    backdrop.querySelector("#do-cam-floatw-apply")?.addEventListener("click", async () => {
        const inp = backdrop.querySelector("#do-cam-floatw-input");
        const val = Number(inp?.value || 300);
        const res = await window.TallerDeMeixCamaras?.setAllFloatingCamerasWidth?.(val);
        if (!res || res.updated === 0) {
            ui.notifications?.warn(t("TDM_CAM.Float.NoneFloating"));
        } else {
            if (inp) inp.value = String(res.width);
            ui.notifications?.info(t("TDM_CAM.Float.AppliedWidth", { count: res.updated, width: res.width }));
        }
    });

    backdrop.querySelector("#do-cam-floatw-match-gm")?.addEventListener("click", async () => {
        const res = await window.TallerDeMeixCamaras?.matchAllFloatingToGM?.();
        if (!res || res.missingGM) {
            ui.notifications?.warn(t("TDM_CAM.Float.NoGMCamera"));
        } else if (res.updated === 0) {
            ui.notifications?.warn(t("TDM_CAM.Float.NoneFloating"));
        } else {
            const inp = backdrop.querySelector("#do-cam-floatw-input");
            if (inp) inp.value = String(res.width);
            ui.notifications?.info(t("TDM_CAM.Float.MatchedGM", { count: res.updated, width: res.width }));
        }
    });

    backdrop.querySelector("#do-cam-floatw-dock-all")?.addEventListener("click", async () => {
        await window.TallerDeMeixCamaras?.resetAllFloatingCameras?.();
    });

    backdrop.querySelector("#do-cam-modal-toggle-active")?.addEventListener("click", async () => {
        const nextActive = !conf.active;
        await updateConfig({ active: nextActive }, nextActive);
    });

    backdrop.querySelector("#do-cam-force-sync-btn")?.addEventListener("click", async () => {
        await updateConfig({ active: true }, true);
        ui.notifications?.info(t("TDM_CAM.NotifySynced"));
    });

    backdrop.querySelector("#do-cam-modal-open-priv")?.addEventListener("click", () => {
        backdrop.remove();
        openPrivateRoomModal();
    });

    backdrop.querySelector("#do-cam-modal-end-priv")?.addEventListener("click", async () => {
        await endPrivateRoom();
    });

    backdrop.querySelectorAll(".do-cam-mode-option").forEach(card => {
        card.addEventListener("click", async () => {
            const chosenLayout = card.dataset.layout;
            const patch = { layout: chosenLayout };
            if (chosenLayout === "spotlight" && (!conf.pinnedUserIds || conf.pinnedUserIds.length === 0)) {
                patch.pinnedUserIds = [game.user.id];
            }
            await updateConfig(patch);
        });
    });

    backdrop.querySelectorAll("[data-modal-speaker]").forEach(btn => {
        btn.addEventListener("click", async (ev) => {
            const uid = btn.dataset.modalSpeaker;
            const additive = ev.ctrlKey || ev.shiftKey || ev.metaKey;
            await selectSpotlightSpeaker(uid, additive);
        });
    });

    backdrop.querySelector("#do-cam-autovoice-cb")?.addEventListener("change", async (ev) => {
        await updateConfig({ spotlightAutoVoice: ev.target.checked });
    });

    const actSlider = backdrop.querySelector("#do-cam-act-slider");
    const actVal = backdrop.querySelector("#do-cam-act-val");
    actSlider?.addEventListener("input", (ev) => {
        if (actVal) actVal.textContent = `${ev.target.value}ms`;
    });
    actSlider?.addEventListener("change", async (ev) => {
        await updateConfig({ voiceActivateDelayMs: Number(ev.target.value) });
    });

    const holdSlider = backdrop.querySelector("#do-cam-hold-slider");
    const holdVal = backdrop.querySelector("#do-cam-hold-val");
    holdSlider?.addEventListener("input", (ev) => {
        if (holdVal) holdVal.textContent = `${ev.target.value}ms`;
    });
    holdSlider?.addEventListener("change", async (ev) => {
        await updateConfig({ holdDelayMs: Number(ev.target.value) });
    });

    const normwSlider = backdrop.querySelector("#do-cam-normw-slider");
    const normwVal = backdrop.querySelector("#do-cam-normw-val");
    normwSlider?.addEventListener("input", (ev) => {
        const val = applyNormalSidebarWidth(ev.target.value, false);
        if (normwVal) normwVal.textContent = `${val}px`;
    });
    normwSlider?.addEventListener("change", (ev) => {
        const val = applyNormalSidebarWidth(ev.target.value, true);
        if (normwVal) normwVal.textContent = `${val}px`;
    });

    backdrop.querySelector("#do-cam-allow-peek-cb")?.addEventListener("change", async (ev) => {
        await updateConfig({ allowPlayerPeek: ev.target.checked });
    });

    backdrop.querySelector("#do-cam-bg-select")?.addEventListener("change", async (ev) => {
        await updateConfig({ backgroundStyle: ev.target.value });
    });

    backdrop.querySelector("#do-cam-aspect-select")?.addEventListener("change", async (ev) => {
        const val = ev.target.value === "16/9" ? "16/9" : "4/3";
        await updateConfig({ aspectRatio: val });
        if (game.user?.isGM) {
            try {
                await game.settings.set(MODULE_ID, "worldAspectRatio", val);
            } catch {
                // ignore
            }
        }
    });

    backdrop.querySelector("#do-cam-pause-dc-cb")?.addEventListener("change", async (ev) => {
        await updateConfig({ pauseDialogosCentrales: ev.target.checked });
    });

    backdrop.querySelector("#do-cam-portrait-cb")?.addEventListener("change", async (ev) => {
        await updateConfig({ useCharacterPortraitFallback: ev.target.checked });
    });
}

/* ==========================================================================
   8. HOOKS DE FOUNDRY VTT (INIT, READY, CONTROLES DE ESCENA, ATAJOS, API)
   ========================================================================== */

Hooks.once("init", () => {
    console.log(`${MODULE_ID} | Inicializando Modo Conversación de Cámaras y Salas Privadas...`);

    game.settings.register(MODULE_ID, "language", {
        name: "TDM_CAM.SettingLanguageName",
        hint: "TDM_CAM.SettingLanguageHint",
        scope: "client",
        config: true,
        type: String,
        choices: {
            auto: "TDM_CAM.SettingLanguageAuto",
            en: "English",
            es: "Español"
        },
        default: "auto",
        onChange: (val) => loadLangOverride(val)
    });

    game.settings.register(MODULE_ID, "config", {
        name: "Configuración de Modo Conversación de Cámaras",
        scope: "world",
        config: false,
        type: Object,
        default: DEFAULT_CONFIG,
        onChange: () => {
            syncConversationModeState();
        }
    });

    game.settings.register(MODULE_ID, "normalSidebarWidth", {
        name: "TDM_CAM.SettingWidthName",
        hint: "TDM_CAM.SettingWidthHint",
        scope: "client",
        config: true,
        type: Number,
        range: {
            min: 160,
            max: 560,
            step: 10
        },
        default: 250,
        onChange: (val) => {
            applyNormalSidebarWidth(val, false);
        }
    });

    loadLangOverride(game.settings.get(MODULE_ID, "language"));

    if (game.keybindings) {
        game.keybindings.register(MODULE_ID, "toggleConversationMode", {
            name: "TDM_CAM.KeybindToggleName",
            hint: "TDM_CAM.KeybindToggleHint",
            editable: [{ key: "KeyC", modifiers: ["Alt"] }],
            restricted: true,
            onDown: () => {
                if (game.user?.isGM) {
                    const cur = getConfig();
                    updateConfig({ active: !cur.active }, !cur.active);
                }
                return true;
            }
        });
    }

    // API pública para macros o integración con otros módulos
    window.TallerDeMeixCamaras = {
        ...(window.TallerDeMeixCamaras || {}),
        openConfig: () => openGmModal(),
        openPrivateModal: () => openPrivateRoomModal(),
        refreshLayout: () => updateCameraLayoutAndSpotlight(),
        activateCenter: (layout = null) => {
            const patch = { active: true };
            if (layout === "grid" || layout === "spotlight") patch.layout = layout;
            return updateConfig(patch, true);
        },
        deactivateCenter: () => updateConfig({ active: false }),
        toggleCenter: () => {
            const cur = getConfig();
            return updateConfig({ active: !cur.active }, !cur.active);
        },
        setLayout: (layout) => updateConfig({ layout: layout === "spotlight" ? "spotlight" : "grid" }),
        pinSpeaker: (userId = "", additive = false) => selectSpotlightSpeaker(userId, additive),
        startPrivate: (userIds = [], bringToCenter = false) => startPrivateRoom(userIds, bringToCenter),
        endPrivate: () => endPrivateRoom()
    };
    window.DorsoCamaras = window.TallerDeMeixCamaras;
});

Hooks.on("getSceneControlButtons", (controls) => {
    if (!game.user?.isGM) return;
    const isV13Plus = Number(game.release?.generation || 12) >= 13;
    const toolData = {
        name: "dorso-camaras-conversacion",
        title: t("TDM_CAM.ToolTitle"),
        icon: "fa-solid fa-users-viewfinder",
        order: 1,
        visible: true,
        button: true,
        ...(isV13Plus ? { onChange: () => openGmModal() } : { onClick: () => openGmModal() })
    };

    if (Array.isArray(controls)) {
        let group = controls.find(c => c.name === "tallerdemeix");
        if (!group) {
            group = { name: "tallerdemeix", title: "El Taller de Meix", icon: "fa-solid fa-hammer", layer: "tokens", visible: true, tools: [] };
            controls.push(group);
        }
        if (!group.tools.some(item => item.name === toolData.name)) group.tools.push(toolData);
    } else if (controls && typeof controls === "object") {
        if (!controls.tallerdemeix) {
            controls.tallerdemeix = { name: "tallerdemeix", title: "El Taller de Meix", icon: "fa-solid fa-hammer", order: 99, visible: true, onChange: () => {}, tools: {} };
        }
        const tools = controls.tallerdemeix.tools;
        if (Array.isArray(tools)) {
            if (!tools.some(item => item.name === toolData.name)) tools.push(toolData);
        } else {
            tools[toolData.name] = toolData;
        }
    }
});

Hooks.once("ready", () => {
    applyNormalSidebarWidth(getNormalSidebarWidth(), false);
    installVoiceHooks();

    if (game.socket) {
        game.socket.on(SOCKET_NAME, (payload) => {
            if (!payload || typeof payload !== "object") return;
            if (payload.action === "speaking" && typeof payload.userId === "string" && game.users?.has(payload.userId)) {
                handleSpeakingEvent(payload.userId, Boolean(payload.isSpeaking), true);
            }
        });
    }

    syncConversationModeState();
});

function hasAnyLiveKitClientActive() {
    return Boolean(
        game.modules?.get("tallerdemeix-livekit")?.active ||
        game.modules?.get("avclient-livekit")?.active ||
        game.webrtc?.client?._liveKitClient
    );
}

function buildLiveKitPromoCardHtml() {
    if (!game.user?.isGM || hasAnyLiveKitClientActive()) return "";
    return `
        <div class="do-cam-gm-card" style="border-color:rgba(240,171,103,0.45);background:linear-gradient(180deg, rgba(158,36,41,0.14) 0%, rgba(18,14,24,0.92) 100%);">
            <div class="do-cam-gm-card-title" style="color:#f0ab67;">
                <span><i class="fa-solid fa-tower-broadcast"></i> ${t("TDM_CAM.LiveKitPromo.Title")}</span>
            </div>
            <div style="font-size:12px;color:#e2d7c7;line-height:1.45;margin-bottom:8px;">
                ${t("TDM_CAM.LiveKitPromo.Body")}
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:6px;">
                <button type="button" class="do-cam-btn do-cam-btn-amber" id="do-cam-copy-lk-manifest">
                    <i class="fa-solid fa-copy"></i>
                    <span>${t("TDM_CAM.LiveKitPromo.CopyManifestBtn")}</span>
                </button>
                <a href="https://www.patreon.com/c/tallerdemeix" target="_blank" rel="noopener" class="do-cam-btn" style="text-decoration:none;">
                    <i class="fa-solid fa-crown"></i>
                    <span>${t("TDM_CAM.LiveKitPromo.PatreonBtn")}</span>
                </a>
                <a href="https://tallerdemeix.com" target="_blank" rel="noopener" class="do-cam-btn" style="text-decoration:none;">
                    <span>tallerdemeix.com ↗</span>
                </a>
            </div>
        </div>
    `;
}

Hooks.on("renderCameraViews", () => {
    if (!game.user?.isGM) return;
    setTimeout(() => {
        renderOrUpdateGmBar(getConfig());
    }, 60);
});

// Tarjeta discreta recomendando LiveKit en Ajustes de Módulo → Cámaras (solo GM si no tiene ningún LiveKit activo)
Hooks.on("renderSettingsConfig", (_app, html) => {
    if (!game.user?.isGM || hasAnyLiveKitClientActive()) return;
    const root = html instanceof HTMLElement ? html : html?.[0];
    if (!root || root.querySelector(".tdm-cam-lk-settings-promo")) return;

    const moduleInputs = root.querySelectorAll(`[name^="${MODULE_ID}."]`);
    if (!moduleInputs.length) return;
    const lastGroup = moduleInputs[moduleInputs.length - 1].closest(".form-group");
    if (!lastGroup?.parentElement) return;

    const wrap = document.createElement("div");
    wrap.className = "tdm-cam-lk-settings-promo";
    wrap.style.cssText = "margin:10px 0 4px;";
    wrap.innerHTML = buildLiveKitPromoCardHtml();
    wrap.querySelector("#do-cam-copy-lk-manifest")?.addEventListener("click", async () => {
        const url = "https://github.com/meix13/tallerdemeix-livekit/releases/latest/download/module.json";
        try {
            await navigator.clipboard.writeText(url);
            ui.notifications?.info(t("TDM_CAM.LiveKitPromo.Copied"));
        } catch {
            prompt("Manifest URL:", url);
        }
    });
    lastGroup.insertAdjacentElement("afterend", wrap);
});
