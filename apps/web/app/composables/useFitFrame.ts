/**
 * A frame as tall as the document in it. A fixed height gave it a scrollbar of its own inside the
 * page's, and in a full-page view it simply stopped, with the sidebar running on beside empty
 * space. The frame is same-origin, so the hub — which runs script — can measure it; the share page
 * inside still runs none.
 *
 * `height` is 0 until the document has loaded. `missing` says what loaded was not the work.
 */
export function useFitFrame() {
  const frameEl = ref<HTMLIFrameElement | null>(null);
  const height = ref(0);
  const missing = ref(false);
  let watcher: ResizeObserver | null = null;

  function fit() {
    const doc = frameEl.value?.contentDocument;
    if (!doc?.documentElement) return;
    missing.value = !doc.querySelector(".work-page");
    const measure = () => {
      height.value = Math.ceil(doc.documentElement.scrollHeight);
    };
    measure();
    // A link's card in the document (`.ref`) opens under the link by the stylesheet alone, and the
    // frame is exactly as tall as the document, so one near the end was cut off at the frame's edge.
    // Here, where script may run, a card that would pass the bottom opens above its link instead.
    const flip = (e: Event) => {
      const ref = (e.target as Element | null)?.closest?.(".ref");
      const card = ref?.querySelector<HTMLElement>(".ref-card");
      if (!ref || !card) return;
      ref.classList.remove("up");
      requestAnimationFrame(() => {
        if (card.getBoundingClientRect().bottom > doc.documentElement.clientHeight - 4)
          ref.classList.add("up");
      });
    };
    doc.addEventListener("mouseover", flip);
    doc.addEventListener("focusin", flip);
    watcher?.disconnect();
    // Opening a <details> in the document changes its height; follow it.
    watcher = new ResizeObserver(measure);
    watcher.observe(doc.documentElement);
  }
  function reset() {
    watcher?.disconnect();
    height.value = 0;
    missing.value = false;
  }
  onBeforeUnmount(() => watcher?.disconnect());

  return { frameEl, height, missing, fit, reset };
}
