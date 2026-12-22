import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { Trash2 } from "lucide-react";
import type { AuthUser } from "../types/api";
import { ProfileAvatar } from "./ProfileAvatar";

const imageTypes = ["image/jpeg", "image/png", "image/webp"];
const maxBytes = 5 * 1024 * 1024;
const button = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5B6CFA] disabled:opacity-50 dark:border-slate-700 dark:hover:bg-[#1C2336]";
const fileInput = "block min-h-11 w-full min-w-0 rounded-xl border border-slate-300 p-2 text-sm focus-visible:ring-2 focus-visible:ring-[#5B6CFA] disabled:opacity-50 file:mr-2 file:rounded-lg file:border-0 file:bg-[#494bd2] file:px-3 file:py-2 file:font-semibold file:text-white dark:border-slate-700";

export function ProfilePhotoEditor({ user, onUserUpdated, disabled = false }: {
  user: Pick<AuthUser, "name" | "avatarId" | "frameId" | "avatarUrl">;
  onUserUpdated: (user: AuthUser) => void;
  disabled?: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [image, setImage] = useState<HTMLImageElement>();
  const [zoom, setZoom] = useState(1);
  const [x, setX] = useState(50);
  const [y, setY] = useState(50);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (!image || !canvas.current) return;
    const context = canvas.current.getContext("2d");
    if (!context) return;
    const side = Math.min(image.naturalWidth, image.naturalHeight) / zoom;
    context.clearRect(0, 0, 512, 512);
    context.drawImage(image, (image.naturalWidth - side) * x / 100, (image.naturalHeight - side) * y / 100,
      side, side, 0, 0, 512, 512);
  }, [image, zoom, x, y]);

  async function choose(file: File | undefined) {
    if (!file) return;
    setError("");
    setNotice("");
    setImage(undefined);
    if (!imageTypes.includes(file.type) || file.size > maxBytes || file.size === 0) {
      setError("Choose a JPG, PNG, or WebP image up to 5 MB.");
      return;
    }
    setPending(true);
    try {
      const reader = new FileReader();
      const source = await new Promise<string>((resolve, reject) => {
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      const decoded = new Image();
      decoded.src = source;
      await decoded.decode();
      if (!decoded.naturalWidth || !decoded.naturalHeight) throw new Error();
      setZoom(1); setX(50); setY(50);
      setImage(decoded);
    } catch {
      setError("This image could not be opened. Choose another photo.");
    } finally {
      setPending(false);
    }
  }

  async function save(remove = false) {
    setPending(true);
    setError("");
    setNotice("");
    try {
      let body: FormData | undefined;
      if (!remove) {
        const preview = canvas.current;
        if (!preview) throw new Error("Choose a photo first.");
        const blob = await new Promise<Blob | null>(resolve => preview.toBlob(resolve, "image/webp", 0.85));
        if (!blob || !imageTypes.includes(blob.type) || blob.size > maxBytes) throw new Error("Could not prepare this image.");
        body = new FormData();
        body.append("photo", blob, blob.type === "image/webp" ? "avatar.webp" : "avatar.png");
      }
      const response = await fetch("/api/profile/avatar", { method: remove ? "DELETE" : "POST", body });
      const data = await response.json() as { user?: AuthUser; error?: string };
      if (!response.ok || !data.user) throw new Error(data.error ?? "Could not update your profile photo.");
      onUserUpdated(data.user);
      setImage(undefined);
      setNotice(remove ? "Photo removed." : "Profile photo updated.");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not update your profile photo.");
    } finally {
      setPending(false);
    }
  }

  const busy = disabled || pending;
  function selectPhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    void choose(file);
  }

  return <div className="space-y-4">
    <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
      <ProfileAvatar {...user} className="size-16 text-2xl" />
      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex flex-wrap items-end gap-2">
          <label className="min-w-0 flex-1 basis-56 space-y-1 text-sm font-semibold">
            <span>Upload photo</span>
            <input type="file" accept="image/*" className={fileInput} disabled={busy} onChange={selectPhoto} />
          </label>
          {user.avatarUrl && <button type="button" className={button} disabled={busy} onClick={() => void save(true)}>
            <Trash2 className="size-4" aria-hidden="true" /> Remove photo
          </button>}
        </div>
        <details className="text-sm">
          <summary className="cursor-pointer py-2 font-medium text-[#3739aa] dark:text-indigo-300">Photo picker not opening? Browse files instead</summary>
          <input type="file" aria-label="Browse files instead" className={fileInput} disabled={busy} onChange={selectPhoto} />
        </details>
        <p className="text-sm text-slate-600 dark:text-slate-400">JPG, PNG or WebP · Up to 5 MB. Visible to your study groups.</p>
      </div>
    </div>
    {image && <div className="space-y-4 rounded-xl border border-slate-200 p-3 sm:p-4 dark:border-slate-700">
      <h3 className="text-sm font-semibold">Crop and preview</h3>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
        <canvas ref={canvas} width={512} height={512} role="img" aria-label="Square photo preview" className="aspect-square w-full max-w-52 self-center rounded-xl bg-slate-100 sm:self-auto dark:bg-[#0B0E17]" />
        <div className="min-w-0 flex-1 space-y-3">
          <label className="block text-sm font-medium">Zoom<input type="range" min={1} max={3} step={0.05} value={zoom} disabled={busy} onChange={event => setZoom(Number(event.target.value))} className="block h-8 w-full accent-[#494bd2]" /></label>
          <label className="block text-sm font-medium">Horizontal position<input type="range" min={0} max={100} value={x} disabled={busy} onChange={event => setX(Number(event.target.value))} className="block h-8 w-full accent-[#494bd2]" /></label>
          <label className="block text-sm font-medium">Vertical position<input type="range" min={0} max={100} value={y} disabled={busy} onChange={event => setY(Number(event.target.value))} className="block h-8 w-full accent-[#494bd2]" /></label>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy} className="min-h-11 rounded-xl bg-[#494bd2] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#4B5CE8] disabled:opacity-50" onClick={() => void save()}>Save photo</button>
        <button type="button" className={button} disabled={busy} onClick={() => setImage(undefined)}>Cancel</button>
      </div>
    </div>}
    {pending && <p role="status" className="text-sm text-slate-600 dark:text-slate-400">Updating photo…</p>}
    {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
    {notice && <p role="status" className="text-sm text-teal-700 dark:text-teal-300">{notice}</p>}
  </div>;
}
