const MODULE_ID = "tallerdemeix-camaras";
let _langOverrideDict = null;

export async function loadLangOverride(lang) {
  if (lang !== "en" && lang !== "es") {
    _langOverrideDict = null;
    return;
  }
  try {
    const res = await fetch(`modules/${MODULE_ID}/lang/${lang}.json`);
    if (res.ok) _langOverrideDict = await res.json();
  } catch {
    _langOverrideDict = null;
  }
}

export function t(key, data = null) {
  let str = _langOverrideDict?.[key];
  if (typeof str === "string") {
    if (data) {
      for (const [k, v] of Object.entries(data)) {
        str = str.replaceAll(`{${k}}`, String(v ?? ""));
      }
    }
    return str;
  }
  if (globalThis.game?.i18n) {
    return data ? game.i18n.format(key, data) : game.i18n.localize(key);
  }
  return key;
}
