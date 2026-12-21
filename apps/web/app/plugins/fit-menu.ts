const GAP = 8;

/**
 * `v-fit` on a menu drawn under its button: keeps it inside what can be seen. It opens upwards when
 * there is more room above, moves sideways when it would run off an edge, and scrolls when neither
 * way holds all of it. The phone's tab bar (hub/Dock.vue) counts as the bottom.
 */
function fit(menu: HTMLElement) {
  const seat = menu.offsetParent?.getBoundingClientRect();
  if (!seat) return;
  const dock = document.querySelector("[data-dock]")?.getBoundingClientRect();
  const floor = dock?.height ? dock.top : window.innerHeight;
  const below = floor - seat.bottom - GAP;
  const above = seat.top - GAP;
  // Layout sizes, not the drawn box: the menu is still rising into place.
  if (menu.offsetHeight > below) {
    if (above > below)
      Object.assign(menu.style, {
        top: "auto",
        bottom: "100%",
        marginTop: "0",
        marginBottom: "var(--s-1)",
      });
    const room = Math.max(above, below);
    if (menu.offsetHeight > room)
      Object.assign(menu.style, { maxHeight: `${room}px`, overflowY: "auto" });
  }
  // Lined up with its button's other edge when it would run off the side, then slid in to fit.
  const width = menu.offsetWidth;
  const last = document.documentElement.clientWidth - GAP - width;
  const at = seat.left + menu.offsetLeft;
  if (at > last || at < GAP) {
    const other = at > last ? seat.right - width : seat.left;
    const left = Math.max(GAP, Math.min(other, last));
    Object.assign(menu.style, { left: `${left - seat.left}px`, right: "auto" });
  }
}

export default defineNuxtPlugin((nuxtApp) => {
  nuxtApp.vueApp.directive<HTMLElement>("fit", { mounted: fit, getSSRProps: () => ({}) });
});
