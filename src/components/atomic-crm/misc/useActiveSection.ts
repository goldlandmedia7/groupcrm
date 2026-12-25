import { useEffect, useState } from "react";

/**
 * Which of the page's sections is being read: the one nearest the top of the
 * window. Used to highlight the matching entry in an in-page menu.
 */
export function useActiveSection(ids: readonly string[]): string | undefined {
  const [active, setActive] = useState<string | undefined>(ids[0]);
  const key = ids.join("|");

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const visible = new Set<string>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) visible.add(entry.target.id);
          else visible.delete(entry.target.id);
        }
        const first = key.split("|").find((id) => visible.has(id));
        if (first) setActive(first);
      },
      // A section counts once it reaches the upper part of the window.
      { rootMargin: "-80px 0px -55% 0px" },
    );
    for (const id of key.split("|")) {
      const element = document.getElementById(id);
      if (element) observer.observe(element);
    }
    return () => observer.disconnect();
  }, [key]);

  return active;
}
