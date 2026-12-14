import { useEffect, useState } from "react";
import { AudioLines } from "lucide-react";
import { command, idle, settings, type Settings } from "./model";
export function Logo() {
  return (
    <strong className="brand">
      <AudioLines size={34} /> overbeat<span>.</span>
    </strong>
  );
}
export function useStatus() {
  const [status, set] = useState(idle);
  useEffect(() => {
    let alive = true;
    async function tick() {
      try {
        const s = await command("status");
        if (alive && s) set(s);
      } catch {
        if (alive)
          set({ ...idle, error: "Extension unavailable. Reload this page." });
      }
    }
    tick();
    const t = setInterval(
      tick,
      location.pathname.includes("popup") ? 110 : 700,
    );
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);
  return status;
}
export function useSettings() {
  const [s, set] = useState(settings);
  useEffect(() => {
    const sync = () => set(settings());
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);
  function change(fields: Partial<Settings>) {
    const next = { ...settings(), ...fields };
    localStorage.settings = JSON.stringify(next);
    set(next);
  }
  return { s, change };
}
export function useMic() {
  const [permission, set] = useState("Checking"),
    [devices, update] = useState<MediaDeviceInfo[]>([]);
  useEffect(() => {
    async function refresh() {
      const r = await navigator.permissions.query({
        name: "microphone" as PermissionName,
      });
      if (r.state === "denied") localStorage.removeItem("micChecked");
      set(
        r.state === "prompt" && localStorage.micChecked === "yes"
          ? "tested"
          : r.state,
      );
      update(
        (await navigator.mediaDevices.enumerateDevices()).filter(
          (d) => d.kind === "audioinput",
        ),
      );
    }
    refresh();
    navigator.mediaDevices.addEventListener("devicechange", refresh);
    return () =>
      navigator.mediaDevices.removeEventListener("devicechange", refresh);
  }, []);
  return { permission, devices };
}
export function Device({
  devices,
  s,
  change,
}: ReturnType<typeof useSettings> & { devices: MediaDeviceInfo[] }) {
  return (
    <select
      aria-label="Microphone"
      value={s.device}
      onChange={(e) => change({ device: e.target.value })}
    >
      <option value="">System microphone</option>
      {s.device && !devices.some((d) => d.deviceId === s.device) && (
        <option value={s.device} disabled>
          Disconnected · choose another mic
        </option>
      )}
      {devices
        .filter((d) => d.deviceId && d.deviceId !== "default")
        .map((d) => (
          <option key={d.deviceId} value={d.deviceId}>
            {d.label || "Microphone"}
          </option>
        ))}
    </select>
  );
}
export function Slider({
  name,
  value,
  min,
  max,
  unit = "",
  on,
  step = 1,
}: {
  name: string;
  value: number;
  min: number;
  max: number;
  unit?: string;
  on: (x: number) => void;
  step?: number;
}) {
  return (
    <label className="slider">
      <span>
        {name}
        <output>
          {value} {unit}
        </output>
      </span>
      <input
        type="range"
        {...{ min, max, step, value }}
        onChange={(e) => on(+e.target.value)}
      />
    </label>
  );
}
