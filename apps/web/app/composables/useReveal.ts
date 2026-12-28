/**
 * Plays an entrance once, as each part of a page is scrolled to. The page marks the parts with
 * `data-reveal` and styles two states of `data-seen`: "no" (waiting, not painted) and "yes" (play).
 *
 * The page arrives complete: nothing is hidden by the server's HTML, so it reads whole without script,
 * and only what is still below the window when this runs is made to wait. Attributes rather than
 * classes, because Vue rewrites a class it patches. With reduced motion nothing waits at all.
 */
export function useReveal(root: Readonly<Ref<HTMLElement | null>>) {
  let seen: IntersectionObserver | null = null;

  onMounted(() => {
    if (!root.value || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    seen = new IntersectionObserver(
      (entries) => {
        for (const { isIntersecting, target } of entries) {
          if (!isIntersecting) continue;
          target.setAttribute("data-seen", "yes");
          seen?.unobserve(target);
        }
      },
      // Everything above counts as reached, so a jump down the page (a link, the End key) leaves
      // nothing hidden behind it.
      { rootMargin: "1000000px 0px -12% 0px" },
    );
    for (const el of root.value.querySelectorAll("[data-reveal]")) {
      if (el.getBoundingClientRect().top < window.innerHeight) continue;
      el.setAttribute("data-seen", "no");
      seen.observe(el);
    }
  });
  onBeforeUnmount(() => seen?.disconnect());
}
