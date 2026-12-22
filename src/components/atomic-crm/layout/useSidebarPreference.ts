import { useStore } from "ra-core";

/** From this width the sidebar starts expanded when nothing was chosen yet. */
export const SIDEBAR_EXPANDED_MIN_WIDTH = 1280;

const STORE_KEY = "layout.sidebar.open";

const defaultOpen = () =>
  typeof window === "undefined" ||
  window.innerWidth >= SIDEBAR_EXPANDED_MIN_WIDTH;

/**
 * Whether the left sidebar is expanded. The person's last choice is kept
 * (ra-core store, saved in the browser); until then it is expanded on wide
 * screens and collapsed to icons on tablets and small laptops.
 */
export const useSidebarPreference = (): [boolean, (open: boolean) => void] => {
  const [stored, setStored] = useStore<boolean | undefined>(STORE_KEY);
  return [stored ?? defaultOpen(), setStored];
};
