import { Capacitor } from "@capacitor/core";
import { publicSiteUrl } from "./appPlatform";

describe("publicSiteUrl", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("shares this site's own address from a browser", () => {
    expect(publicSiteUrl()).toBe(window.location.origin);
  });

  it("shares the website, never the phone's local address, from the app", () => {
    vi.spyOn(Capacitor, "isNativePlatform").mockReturnValue(true);
    vi.stubEnv("VITE_PUBLIC_SITE_URL", "https://crm.example.ae");

    expect(publicSiteUrl()).toBe("https://crm.example.ae");
  });
});
