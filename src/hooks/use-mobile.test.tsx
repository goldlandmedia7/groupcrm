import { page } from "vitest/browser";
import { render } from "vitest-browser-react";
import { useIsMobile } from "./use-mobile";

const PhoneApp = () => <input aria-label="Phone form" />;
const DesktopApp = () => <input aria-label="Desktop form" />;

const layoutsRendered: string[] = [];
const App = () => {
  const isMobile = useIsMobile();
  layoutsRendered.push(isMobile ? "phone" : "desktop");
  return isMobile ? <PhoneApp /> : <DesktopApp />;
};

const emulateDevice = (device: {
  touch: boolean;
  width: number;
  height: number;
}) => {
  const matchMedia = window.matchMedia.bind(window);
  vi.spyOn(window, "matchMedia").mockImplementation((query) => {
    const list = matchMedia(query);
    if (query === "(pointer: coarse)") {
      Object.defineProperty(list, "matches", { value: device.touch });
    }
    return list;
  });
  vi.spyOn(window.screen, "width", "get").mockReturnValue(device.width);
  vi.spyOn(window.screen, "height", "get").mockReturnValue(device.height);
};

describe("useIsMobile", () => {
  beforeEach(() => {
    layoutsRendered.length = 0;
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    await page.viewport(1280, 800);
  });

  it("keeps an unsaved form when a phone is turned sideways", async () => {
    emulateDevice({ touch: true, width: 390, height: 844 });
    await page.viewport(390, 844);
    const screen = await render(<App />);
    await screen.getByLabelText("Phone form").fill("Site visit notes");

    await page.viewport(844, 390);
    await expect.poll(() => window.innerWidth).toBe(844);

    await expect
      .element(screen.getByLabelText("Phone form"))
      .toHaveValue("Site visit notes");
  });

  it("never renders the desktop layout first on a phone", async () => {
    emulateDevice({ touch: true, width: 390, height: 844 });
    await page.viewport(390, 844);

    await render(<App />);

    expect(new Set(layoutsRendered)).toEqual(new Set(["phone"]));
  });

  it("shows the desktop layout on a large tablet held sideways", async () => {
    emulateDevice({ touch: true, width: 820, height: 1180 });
    await page.viewport(1180, 820);

    const screen = await render(<App />);

    await expect.element(screen.getByLabelText("Desktop form")).toBeVisible();
  });

  it("follows the window width on a computer", async () => {
    emulateDevice({ touch: false, width: 1366, height: 700 });
    await page.viewport(1280, 650);
    const screen = await render(<App />);
    await expect.element(screen.getByLabelText("Desktop form")).toBeVisible();

    await page.viewport(600, 650);

    await expect.element(screen.getByLabelText("Phone form")).toBeVisible();
  });
});
