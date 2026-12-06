/**
 * El Taller de Meix - Editor Visual de Tema Personalizado para Cámaras (v2.0)
 *
 * Permite a cada jugador (y al GM) personalizar su marco PNG transparente,
 * tipografía local, tamaño, color, posición X/Y, alineación, sombras y retrato
 * del PJ en esquina inferior (con auto-alineación de texto).
 */

import { t } from "./i18n.js";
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
  return foundry?.applications?.apps?.FilePicker?.implementation ?? globalThis.FilePicker;
}

export function openThemeEditorModal() {
  if (!game.user?.isGM && !isPlayerCustomAllowed()) {
    ui.notifications?.warn(t("TDM_CAM.Editor.NotAllowed"));
    return;
  }

  document.getElementById("tdm-cam-theme-editor")?.remove();

  const user = game.user;
  const draft = { ...getUserCustomTheme(user) };
  const portraitUrl = getCharacterPortraitForUser(user);
  const displayName = user?.character?.name || user?.name || "Jugador";
  const worldTheme = getWorldTheme();

  const overlay = document.createElement("div");
  overlay.id = "tdm-cam-theme-editor";
  overlay.className = "tdm-te-overlay";

  const fontOptionsHtml = AVAILABLE_FONTS.map(
    (f) => `<option value="${escapeHtml(f.id)}" ${draft.fontFamily === f.id ? "selected" : ""}>${escapeHtml(f.label)}</option>`
  ).join("");

  const gmWorldThemeHtml = user?.isGM
    ? `
      <div class="tdm-te-section tdm-te-gm-world">
        <label class="tdm-te-label" for="tdm-te-world-theme">
          <i class="fas fa-crown"></i> ${escapeHtml(t("TDM_CAM.Editor.WorldThemeLabel"))}
        </label>
        <select id="tdm-te-world-theme" class="tdm-te-input">
          <option value="polaroid" ${worldTheme === "polaroid" ? "selected" : ""}>${escapeHtml(t("TDM_CAM.Themes.Polaroid"))}</option>
          <option value="fantasy" ${worldTheme === "fantasy" ? "selected" : ""}>${escapeHtml(t("TDM_CAM.Themes.Fantasy"))}</option>
          <option value="scifi" ${worldTheme === "scifi" ? "selected" : ""}>${escapeHtml(t("TDM_CAM.Themes.SciFi"))}</option>
        </select>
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
          <div class="tdm-te-preview-title">${escapeHtml(t("TDM_CAM.Editor.Preview"))}</div>
          <div class="tdm-te-preview-stage">
            <div class="tdm-te-preview-card" id="tdm-te-preview-card">
              <div class="tdm-te-preview-video">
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

          <a class="tdm-te-template-btn" href="${TEMPLATE_FRAME_PATH}" download="tdm-frame-template-800x600.png">
            <i class="fas fa-download"></i>
            <span>${escapeHtml(t("TDM_CAM.Editor.DownloadTemplate"))}</span>
          </a>
          <p class="tdm-te-template-hint">${escapeHtml(t("TDM_CAM.Editor.TemplateHint"))}</p>
        </div>

        <div class="tdm-te-form-col">
          ${gmWorldThemeHtml}

          <label class="tdm-te-check-row tdm-te-enable-row">
            <input type="checkbox" id="tdm-te-enabled" ${draft.enabled ? "checked" : ""} />
            <span><strong>${escapeHtml(t("TDM_CAM.Editor.EnableCustom"))}</strong></span>
          </label>

          <div class="tdm-te-fields" id="tdm-te-fields">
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

            <div class="tdm-te-grid-2">
              <div class="tdm-te-section">
                <label class="tdm-te-label">${escapeHtml(t("TDM_CAM.Editor.FontSize"))}: <strong id="tdm-te-fontsize-val">${draft.fontSize}px</strong></label>
                <input type="range" id="tdm-te-fontsize" min="10" max="36" step="1" value="${draft.fontSize}" class="tdm-te-range" />
              </div>
              <div class="tdm-te-section">
                <label class="tdm-te-label" for="tdm-te-align">${escapeHtml(t("TDM_CAM.Editor.TextAlign"))}</label>
                <select id="tdm-te-align" class="tdm-te-input">
                  <option value="left" ${draft.textAlign === "left" ? "selected" : ""}>${escapeHtml(t("TDM_CAM.Editor.AlignLeft"))}</option>
                  <option value="center" ${draft.textAlign === "center" ? "selected" : ""}>${escapeHtml(t("TDM_CAM.Editor.AlignCenter"))}</option>
                  <option value="right" ${draft.textAlign === "right" ? "selected" : ""}>${escapeHtml(t("TDM_CAM.Editor.AlignRight"))}</option>
                </select>
              </div>
            </div>

            <div class="tdm-te-grid-2">
              <div class="tdm-te-section">
                <label class="tdm-te-label">${escapeHtml(t("TDM_CAM.Editor.OffsetY"))}: <strong id="tdm-te-offsety-val">${draft.offsetY}px</strong></label>
                <input type="range" id="tdm-te-offsety" min="-80" max="80" step="1" value="${draft.offsetY}" class="tdm-te-range" />
              </div>
              <div class="tdm-te-section">
                <label class="tdm-te-label">${escapeHtml(t("TDM_CAM.Editor.OffsetX"))}: <strong id="tdm-te-offsetx-val">${draft.offsetX}px</strong></label>
                <input type="range" id="tdm-te-offsetx" min="-80" max="80" step="1" value="${draft.offsetX}" class="tdm-te-range" />
              </div>
            </div>

            <div class="tdm-te-grid-2">
              <div class="tdm-te-section">
                <label class="tdm-te-label">${escapeHtml(t("TDM_CAM.Editor.TextShadow"))}: <strong id="tdm-te-tshadow-val">${draft.textShadow}%</strong></label>
                <input type="range" id="tdm-te-tshadow" min="0" max="100" step="5" value="${draft.textShadow}" class="tdm-te-range" />
              </div>
              <div class="tdm-te-section">
                <label class="tdm-te-label">${escapeHtml(t("TDM_CAM.Editor.FrameShadow"))}: <strong id="tdm-te-fshadow-val">${draft.frameShadow}%</strong></label>
                <input type="range" id="tdm-te-fshadow" min="0" max="100" step="5" value="${draft.frameShadow}" class="tdm-te-range" />
              </div>
            </div>

            <div class="tdm-te-section tdm-te-portrait-box">
              <label class="tdm-te-check-row">
                <input type="checkbox" id="tdm-te-show-portrait" ${draft.showPortrait ? "checked" : ""} />
                <span>${escapeHtml(t("TDM_CAM.Editor.ShowPortrait"))}</span>
              </label>
              <div class="tdm-te-grid-2" style="margin-top:8px;">
                <div>
                  <label class="tdm-te-label" for="tdm-te-portrait-corner">${escapeHtml(t("TDM_CAM.Editor.PortraitCorner"))}</label>
                  <select id="tdm-te-portrait-corner" class="tdm-te-input">
                    <option value="bottom-left" ${draft.portraitCorner === "bottom-left" ? "selected" : ""}>${escapeHtml(t("TDM_CAM.Editor.CornerLeft"))}</option>
                    <option value="bottom-right" ${draft.portraitCorner === "bottom-right" ? "selected" : ""}>${escapeHtml(t("TDM_CAM.Editor.CornerRight"))}</option>
                  </select>
                </div>
                <div>
                  <label class="tdm-te-label">${escapeHtml(t("TDM_CAM.Editor.PortraitSize"))}: <strong id="tdm-te-psize-val">${draft.portraitSize}px</strong></label>
                  <input type="range" id="tdm-te-psize" min="32" max="90" step="2" value="${draft.portraitSize}" class="tdm-te-range" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <footer class="tdm-te-footer">
        <button type="button" class="tdm-te-btn-sec" id="tdm-te-reset">
          <i class="fas fa-undo"></i> ${escapeHtml(t("TDM_CAM.Editor.Reset"))}
        </button>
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
      frameImg: $("#tdm-te-frame-img")?.value,
      fontFamily: $("#tdm-te-font")?.value,
      fontSize: $("#tdm-te-fontsize")?.value,
      textColor: $("#tdm-te-color")?.value,
      textAlign: $("#tdm-te-align")?.value,
      offsetX: $("#tdm-te-offsetx")?.value,
      offsetY: $("#tdm-te-offsety")?.value,
      textShadow: $("#tdm-te-tshadow")?.value,
      frameShadow: $("#tdm-te-fshadow")?.value,
      showPortrait: $("#tdm-te-show-portrait")?.checked,
      portraitCorner: $("#tdm-te-portrait-corner")?.value,
      portraitSize: $("#tdm-te-psize")?.value
    });

  const updatePreview = () => {
    const cfg = readForm();
    $("#tdm-te-fontsize-val").textContent = `${cfg.fontSize}px`;
    $("#tdm-te-offsetx-val").textContent = `${cfg.offsetX}px`;
    $("#tdm-te-offsety-val").textContent = `${cfg.offsetY}px`;
    $("#tdm-te-tshadow-val").textContent = `${cfg.textShadow}%`;
    $("#tdm-te-fshadow-val").textContent = `${cfg.frameShadow}%`;
    $("#tdm-te-psize-val").textContent = `${cfg.portraitSize}px`;

    const fieldsBox = $("#tdm-te-fields");
    if (fieldsBox) fieldsBox.classList.toggle("is-disabled", !cfg.enabled);

    const card = $("#tdm-te-preview-card");
    const frameEl = $("#tdm-te-preview-frame");
    const nameEl = $("#tdm-te-preview-name");
    const badgeEl = $("#tdm-te-preview-portrait");

    card.style.boxShadow = buildFrameShadowCss(cfg.frameShadow);
    frameEl.style.backgroundImage = cfg.frameImg ? `url("${cfg.frameImg.replaceAll('"', '\\"')}")` : "none";

    nameEl.style.fontFamily = getFontStack(cfg.fontFamily);
    nameEl.style.fontSize = `${cfg.fontSize}px`;
    nameEl.style.color = cfg.textColor;
    nameEl.style.textAlign = cfg.textAlign;
    nameEl.style.textShadow = buildTextShadowCss(cfg.textShadow);
    nameEl.style.transform = `translate(${cfg.offsetX}px, ${cfg.offsetY}px)`;
    nameEl.style.paddingLeft = "0px";
    nameEl.style.paddingRight = "0px";

    const showBadge = Boolean(cfg.showPortrait && portraitUrl);
    badgeEl.style.display = showBadge ? "block" : "none";
    if (showBadge) {
      badgeEl.style.width = `${cfg.portraitSize}px`;
      badgeEl.style.height = `${cfg.portraitSize}px`;
      badgeEl.classList.toggle("is-left", cfg.portraitCorner === "bottom-left");
      badgeEl.classList.toggle("is-right", cfg.portraitCorner === "bottom-right");
      if (cfg.portraitCorner === "bottom-left") {
        nameEl.style.paddingLeft = `${cfg.portraitSize + 12}px`;
        nameEl.style.textAlign = "left";
      } else {
        nameEl.style.paddingRight = `${cfg.portraitSize + 12}px`;
        nameEl.style.textAlign = "right";
      }
    }
  };

  overlay.querySelectorAll("input, select").forEach((el) => {
    if (el.id === "tdm-te-world-theme") return;
    el.addEventListener("input", updatePreview);
    el.addEventListener("change", updatePreview);
  });

  $("#tdm-te-world-theme")?.addEventListener("change", async (ev) => {
    if (game.user?.isGM) {
      await game.settings.set(CAM_MODULE_ID, "worldTheme", ev.currentTarget.value);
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
    const d = DEFAULT_CUSTOM_THEME;
    $("#tdm-te-enabled").checked = false;
    $("#tdm-te-frame-img").value = d.frameImg;
    $("#tdm-te-font").value = d.fontFamily;
    $("#tdm-te-fontsize").value = String(d.fontSize);
    $("#tdm-te-color").value = d.textColor;
    $("#tdm-te-align").value = d.textAlign;
    $("#tdm-te-offsetx").value = String(d.offsetX);
    $("#tdm-te-offsety").value = String(d.offsetY);
    $("#tdm-te-tshadow").value = String(d.textShadow);
    $("#tdm-te-fshadow").value = String(d.frameShadow);
    $("#tdm-te-show-portrait").checked = d.showPortrait;
    $("#tdm-te-portrait-corner").value = d.portraitCorner;
    $("#tdm-te-psize").value = String(d.portraitSize);
    updatePreview();
  });

  const close = () => {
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
    await saveUserCustomTheme(cfg, game.user);
    ui.notifications?.info(t("TDM_CAM.Editor.Saved"));
    close();
  });

  document.body.appendChild(overlay);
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
    bar.appendChild(btn);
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
