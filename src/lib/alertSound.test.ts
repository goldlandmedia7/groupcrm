import { afterEach, beforeEach, expect, it, vi } from "vitest";

// A phone browser: audio opens only at an event that counts as a tap.
let isTap = false;
class PhoneAudio {
  static last: PhoneAudio;
  state: string = isTap ? "running" : "suspended";
  constructor() {
    PhoneAudio.last = this;
  }
  resume = async () => {
    if (isTap) this.state = "running";
  };
}

const fire = (name: string, counts: boolean) => {
  isTap = counts;
  document.body.dispatchEvent(new Event(name, { bubbles: true }));
  isTap = false;
};

let sound: typeof import("./alertSound");
let stop: () => void;

beforeEach(async () => {
  vi.resetModules();
  vi.stubGlobal("AudioContext", PhoneAudio);
  sound = await import("./alertSound");
  stop = sound.unlockAlertSound();
});
afterEach(() => {
  stop();
  vi.unstubAllGlobals();
});

it("opens sound at the end of a tap, which is what phones count", () => {
  fire("pointerdown", false);
  expect(sound.isSoundAllowed()).toBe(false);
  fire("touchend", true);
  expect(sound.isSoundAllowed()).toBe(true);
});

it("opens sound again after the phone closed it in the background", () => {
  fire("click", true);
  PhoneAudio.last.state = "interrupted";
  expect(sound.isSoundAllowed()).toBe(false);
  fire("click", true);
  expect(sound.isSoundAllowed()).toBe(true);
});
