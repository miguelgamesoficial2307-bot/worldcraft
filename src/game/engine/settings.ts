// Graphics preferences belong to the device, so they stay in the browser.
export interface Settings {
  renderDistance: number;
  resolution: number;
  fpsCap: number;
  fov: number;
  sensitivity: number;
  showFps: boolean;
  sound: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  renderDistance: 5,
  resolution: 1,
  fpsCap: 60,
  fov: 72,
  sensitivity: 1,
  showFps: true,
  sound: true,
};

/** For old PCs: short view, half resolution, 30 frames a second. */
export const ULTRALIGHT: Partial<Settings> = { renderDistance: 3, resolution: 0.5, fpsCap: 30 };

const KEY = "worldcraft.settings.v1";

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<Settings>) };
  } catch {
    // ignore unreadable settings
  }
  return { ...DEFAULT_SETTINGS };
}

export function saveSettings(s: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // storage unavailable
  }
}
