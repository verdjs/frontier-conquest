// game/minimap.js — minimap click-to-jump handler.

export function setupMinimapClick(minimapCanvas, input) {
  minimapCanvas.addEventListener('click', (e) => {
    const rect = minimapCanvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const scale = 220 / minimapCanvas.width; // map size / canvas size
    const worldX = mx * scale - 110;
    const worldZ = my * scale - 110;

    // Move camera target.
    const camTarget = input.getCamTarget();
    if (camTarget) {
      camTarget.x = worldX;
      camTarget.z = worldZ;
      input.updateCamera();
    }
  });
}
