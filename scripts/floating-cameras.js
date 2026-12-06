/**
 * El Taller de Meix - Reordenado Drag & Drop de Cámaras en la Barra (v2.1)
 *
 * Permite arrastrar cualquier cámara arriba o abajo dentro de la barra de Foundry
 * para cambiar su orden, recordándolo en localStorage y sincronizándolo con la
 * Ventana Externa (dejando el botón nativo de Foundry para sacar cámaras).
 */

const ORDER_STORAGE_KEY = "tdm-cam-ext-user-order";
let _draggedUserId = null;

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

  // Solo mover nodos si el orden actual difiere, para no interrumpir los <video>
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
  }
}

function bindDragReorder(cardEl) {
  const userId = cardEl?.dataset?.user;
  if (!userId || cardEl._tdmReorderBound) return;
  cardEl._tdmReorderBound = true;
  cardEl.draggable = true;

  cardEl.addEventListener("dragstart", (ev) => {
    if (document.body.classList.contains("do-cam-center-active")) {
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
    if (!_draggedUserId || _draggedUserId === userId) return;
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
    if (!_draggedUserId || _draggedUserId === userId) return;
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

export function refreshFloatingCameras() {
  applyStoredOrderToSidebar();
  document.querySelectorAll("#camera-views .camera-view[data-user]").forEach((el) => {
    bindDragReorder(el);
  });
}

Hooks.once("ready", () => {
  refreshFloatingCameras();
});

Hooks.on("renderCameraViews", () => {
  refreshFloatingCameras();
});
