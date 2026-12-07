'use strict';

((root) => {
  function contentBounds(items) {
    if (!items.length) return { left: 0, top: 0, width: 1040, height: 540 };
    const left = Math.min(...items.map(item => item.x));
    const top = Math.min(...items.map(item => item.y));
    const right = Math.max(...items.map(item => item.x + item.width));
    const bottom = Math.max(...items.map(item => item.y + item.height));
    return { left, top, width: Math.max(1, right - left), height: Math.max(1, bottom - top) };
  }
  function fitCamera(bounds, width, height, padding = 32) {
    const zoom = Math.min(1, Math.max(1, width - padding * 2) / bounds.width, Math.max(1, height - padding * 2) / bounds.height);
    return { zoom, x: (width - bounds.width * zoom) / 2 - bounds.left * zoom, y: (height - bounds.height * zoom) / 2 - bounds.top * zoom };
  }
  const api = Object.freeze({ contentBounds, fitCamera });
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.sorloCanvasGeometry = api;
})(globalThis);
