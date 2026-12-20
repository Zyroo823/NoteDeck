import { useEffect, useRef, useState, type FormEvent } from "react";
import { accountSettingsSchema, generationLanguageLabels, settingsProfileUpdateSchema, setPasswordSchema, type AccountSettings } from "@/src/lib/schemas";
import type { AuthUser } from "@/src/types/api";
import { ProfilePhotoEditor } from "./ProfilePhotoEditor";

type SettingsError = string | { code: string; message: string };

function errorText(error: SettingsError | undefined, fallback: string) {
  return typeof error === "string" ? error : error?.message ?? fallback;
}

const fieldClass = "min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5B6CFA] dark:border-slate-700 dark:bg-[#0B0E17] dark:text-slate-100";
const outlineButton = "inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5B6CFA] disabled:bg-slate-100 disabled:text-slate-600 dark:border-slate-700 dark:disabled:bg-slate-800 dark:disabled:text-slate-300";
const primaryButton = "min-h-11 rounded-xl bg-[#494bd2] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#4B5CE8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5B6CFA] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-700 dark:focus-visible:ring-offset-[#141926] dark:disabled:bg-slate-800 dark:disabled:text-slate-300";

function NumberPreference({ id, label, value, min, max, onChange }: {
  id: string; label: string; value: number; min: number; max: number; onChange: (value: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const numeric = draft === null ? value : Number(draft);
  const invalid = !Number.isInteger(numeric) || numeric < min || numeric > max;
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">{label}</label>
      <input id={id} type="number" inputMode="numeric" min={min} max={max} step={1}
        value={draft ?? value} className={fieldClass} aria-invalid={invalid}
        aria-describedby={`${id}-range`}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => {
          if (invalid) return;
          if (numeric !== value) onChange(numeric);
          setDraft(null);
        }}
        onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} />
      <p id={`${id}-range`} className={`mt-1 text-sm ${invalid ? "text-red-700 dark:text-red-300" : "text-slate-600 dark:text-slate-300"}`} aria-live="polite">
        {invalid ? `Enter a whole number from ${min} to ${max}.` : `${min}–${max}`}
      </p>
    </div>
  );
}

function PasswordField({ id, name, label, autoComplete, minLength, value, onChange, describedBy }: {
  id: string;
  name: string;
  label: string;
  autoComplete: "current-password" | "new-password";
  minLength?: number;
  value?: string;
  onChange?: (value: string) => void;
  describedBy?: string;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium">{label}</label>
      <div className="flex items-stretch gap-2">
        <input id={id} name={name} type={visible ? "text" : "password"} autoComplete={autoComplete}
          spellCheck={false} autoCapitalize="none" minLength={minLength} maxLength={72}
          required={autoComplete === "new-password"} value={value}
          onChange={onChange ? (event) => onChange(event.target.value) : undefined}
          aria-describedby={describedBy} className={`${fieldClass} min-w-0`} />
        <button type="button" onClick={() => setVisible(!visible)} aria-controls={id}
          aria-label={`${visible ? "Hide" : "Show"} ${label.toLowerCase()}`} className={`${outlineButton} shrink-0`}>
          {visible ? "Hide" : "Show"}
        </button>
      </div>
    </div>
  );
}

interface SettingsViewProps {
  user: AuthUser;
  theme: "dark" | "light";
  appearance: AccountSettings;
  onUpdateAppearance: (patch: Partial<AccountSettings>) => void;
  appearanceAvailable: boolean;
  themeSaveStatus: "loading" | "ready" | "saving" | "saved" | "error";
  themeSaveError?: string;
  onRetryTheme: () => void;
  onUserUpdated: (user: AuthUser) => void;
  onAccountDeleted: () => void;
}

export function SettingsView({
  user,
  theme,
  appearance,
  onUpdateAppearance,
  appearanceAvailable,
  themeSaveStatus,
  themeSaveError,
  onRetryTheme,
  onUserUpdated,
  onAccountDeleted,
}: SettingsViewProps) {
  const [name, setName] = useState(user.name);
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [savedMessage, setSavedMessage] = useState("");
  const [savingSection, setSavingSection] = useState<"appearance" | "study" | "notifications">("appearance");
  const [nameEdited, setNameEdited] = useState(false);
  const profileRequest = useRef<AbortController | null>(null);
  const parsedName = settingsProfileUpdateSchema.safeParse({ name });
  const nameError = nameEdited && !parsedName.success ? parsedName.error.issues[0]?.message : undefined;
  const canSaveName = parsedName.success && parsedName.data.name !== user.name;

  function updatePreferences(section: typeof savingSection, patch: Partial<AccountSettings>) {
    setSavingSection(section);
    onUpdateAppearance(patch);
  }

  function preferenceSaveStatus(section: typeof savingSection) {
    if (section !== savingSection) return null;
    return <div className="mt-3">
      <p role="status" aria-live="polite" className="text-sm text-slate-600 dark:text-slate-300">
        {themeSaveStatus === "loading" ? "Loading account preferences…" :
          themeSaveStatus === "saving" ? "Saving…" : themeSaveStatus === "saved" ? "Saved" : ""}
      </p>
      {themeSaveError && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{themeSaveError}</p>}
    </div>;
  }

  useEffect(() => () => profileRequest.current?.abort(), []);
  const [deleteEmail, setDeleteEmail] = useState("");
  const [deletePassword, setDeletePassword] = useState("");
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [verifyingPassword, setVerifyingPassword] = useState(false);
  const [confirmingGoogle, setConfirmingGoogle] = useState<"delete" | "set-password" | null>(null);
  const query = new URLSearchParams(window.location.search);
  const googleDeleteFailed = query.get("confirmGoogle") === "failed";
  const googlePasswordFailed = query.get("passwordGoogle") === "failed";
  const [checkingProof, setCheckingProof] = useState(true);
  const [deleteUntil, setDeleteUntil] = useState(0);
  const [passwordSetupUntil, setPasswordSetupUntil] = useState(0);
  const [passwordError, setPasswordError] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordSaved, setPasswordSaved] = useState(false);
  const deleteDialog = useRef<HTMLDialogElement>(null);
  const deleteTrigger = useRef<HTMLButtonElement>(null);
  const deleteCancel = useRef<HTMLButtonElement>(null);
  const deleteEmailInput = useRef<HTMLInputElement>(null);
  const deleteRequest = useRef(false);
  const moveFocusAfterVerification = useRef(false);
  const emailMatches = deleteEmail.trim().toLowerCase() === user.email.toLowerCase();
  const canDelete = emailMatches && deleteUntil > Date.now() && !deletingAccount && !confirmingGoogle;
  const showPasswordForm = passwordSetupUntil > Date.now();

  useEffect(() => {
    const request = new AbortController();
    async function loadProof() {
      try {
        const response = await fetch("/api/account/confirmation", { signal: request.signal, cache: "no-store" });
        if (!response.ok) return;
        const proof = await response.json() as { deleteMs: number; passwordSetupMs: number };
        if (request.signal.aborted) return;
        setDeleteUntil(proof.deleteMs > 0 ? Date.now() + proof.deleteMs : 0);
        setPasswordSetupUntil(proof.passwordSetupMs > 0 ? Date.now() + proof.passwordSetupMs : 0);
      } catch {
        // A failed check leaves confirmation unavailable until the user retries.
      } finally {
        if (!request.signal.aborted) setCheckingProof(false);
      }
    }
    void loadProof();
    return () => request.abort();
  }, [user.id]);

  useEffect(() => {
    if (!deleteUntil) return;
    if (moveFocusAfterVerification.current) {
      moveFocusAfterVerification.current = false;
      if (deleteTrigger.current?.disabled) deleteEmailInput.current?.focus();
      else deleteTrigger.current?.focus();
    }
    const timer = window.setTimeout(() => {
      setDeleteUntil(0);
      setDeleteError("Identity confirmation expired. Confirm again to delete your account.");
      deleteDialog.current?.close();
    }, Math.max(0, deleteUntil - Date.now()));
    return () => window.clearTimeout(timer);
  }, [deleteUntil]);

  useEffect(() => {
    if (!passwordSetupUntil) return;
    const timer = window.setTimeout(() => {
      setPasswordSetupUntil(0);
      setPasswordError("Google confirmation expired. Confirm with Google again.");
    }, Math.max(0, passwordSetupUntil - Date.now()));
    return () => window.clearTimeout(timer);
  }, [passwordSetupUntil]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (profileRequest.current || !parsedName.success || !canSaveName) return;
    setErrorMessage("");
    setSavedMessage("");
    const request = new AbortController();
    profileRequest.current = request;
    setSaving(true);
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsedName.data),
        signal: request.signal,
      });
      const data = (await res.json()) as { user?: AuthUser; error?: SettingsError };
      if (profileRequest.current !== request || request.signal.aborted) return;
      if (!res.ok || !data.user) {
        setErrorMessage(errorText(data.error, "Failed to update profile."));
        return;
      }
      setName(data.user.name);
      setNameEdited(false);
      onUserUpdated(data.user);
      setSavedMessage("Profile updated.");
    } catch {
      if (!request.signal.aborted) setErrorMessage("Network error while saving profile.");
    } finally {
      if (profileRequest.current === request) {
        profileRequest.current = null;
        if (!request.signal.aborted) setSaving(false);
      }
    }
  }

  async function handleVerifyDeletePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!deletePassword || verifyingPassword || checkingProof || confirmingGoogle) return;
    setDeleteError("");
    setVerifyingPassword(true);
    try {
      const response = await fetch("/api/account/delete-confirmation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: deletePassword }),
      });
      const data = await response.json() as { deleteMs?: number; error?: SettingsError };
      if (!response.ok || !data.deleteMs) {
        setDeleteError(errorText(data.error, "Could not confirm your password."));
        return;
      }
      setDeletePassword("");
      moveFocusAfterVerification.current = true;
      setDeleteUntil(Date.now() + data.deleteMs);
    } catch {
      setDeleteError("Could not reach NoteDeck. Try again.");
    } finally {
      setVerifyingPassword(false);
    }
  }

  function openDeleteDialog() {
    if (!canDelete || deleteDialog.current?.open) return;
    setDeleteError("");
    deleteDialog.current?.showModal();
    setDeleteDialogOpen(true);
    deleteCancel.current?.focus();
  }

  async function handleDeleteAccount() {
    if (!canDelete || deleteRequest.current) return;
    deleteRequest.current = true;
    setDeleteError("");
    setDeletingAccount(true);
    try {
      const res = await fetch("/api/account", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: deleteEmail.trim() }),
      });
      const data = (await res.json()) as { error?: SettingsError; ok?: boolean };
      if (!res.ok || !data.ok) {
        if (res.status === 401 || res.status === 403) {
          setDeleteUntil(0);
          deleteDialog.current?.close();
        }
        setDeleteError(errorText(data.error, "Could not delete your account."));
        return;
      }
      onAccountDeleted();
    } catch {
      setDeleteError("Network error. Your account was not confirmed as deleted; try again.");
    } finally {
      deleteRequest.current = false;
      setDeletingAccount(false);
    }
  }

  async function confirmGoogleAccount(intent: "delete" | "set-password") {
    const setError = intent === "delete" ? setDeleteError : setPasswordError;
    setError("");
    setConfirmingGoogle(intent);
    try {
      const response = await fetch("/api/auth/google", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-NoteDeck-Settings": "1" },
        body: JSON.stringify({ intent }),
      });
      const data = (await response.json()) as { authorizationUrl?: string; error?: SettingsError };
      if (!response.ok || !data.authorizationUrl) throw new Error(errorText(data.error, "Could not confirm with Google."));
      window.location.assign(data.authorizationUrl);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not confirm with Google.");
      setConfirmingGoogle(null);
    }
  }

  async function handleSetPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!showPasswordForm || savingPassword) return;
    setPasswordError("");
    const fields = new FormData(event.currentTarget);
    const parsed = setPasswordSchema.safeParse({ password: fields.get("password") });
    if (!parsed.success) {
      setPasswordError(parsed.error.issues[0]?.message ?? "Check your new password.");
      return;
    }
    if (parsed.data.password !== fields.get("confirmPassword")) {
      setPasswordError("The passwords don't match.");
      return;
    }

    setSavingPassword(true);
    try {
      const response = await fetch("/api/account/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const data = (await response.json()) as { user?: AuthUser; error?: SettingsError };
      if (!response.ok || !data.user) {
        if (response.status === 403) setPasswordSetupUntil(0);
        setPasswordError(errorText(data.error, "Could not set your password."));
        return;
      }
      setPasswordSaved(true);
      setPasswordSetupUntil(0);
      setDeleteUntil(0);
      onUserUpdated(data.user);
    } catch {
      setPasswordError("Could not reach NoteDeck. Try again.");
    } finally {
      setSavingPassword(false);
    }
  }

  return (
    <div className="space-y-6 pb-24">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Settings</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Manage your profile, password, appearance, study preferences, and account data.
        </p>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 dark:border-slate-800 dark:bg-[#141926]">
        <h2 className="text-base font-bold">Profile</h2>
        <div className="mt-4"><ProfilePhotoEditor user={user} onUserUpdated={onUserUpdated} disabled={saving} /></div>

        {errorMessage ? (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
          >
            {errorMessage}
          </div>
        ) : null}

        {savedMessage ? (
          <div
            role="status"
            className="mt-4 rounded-xl border border-teal-300 bg-teal-50 px-4 py-3 text-sm text-teal-800 dark:border-teal-900/60 dark:bg-teal-950/40 dark:text-teal-200"
          >
            {savedMessage}
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="mt-4 max-w-lg space-y-4" noValidate>
          <div>
            <label htmlFor="settings-email" className="mb-1.5 block text-sm font-medium">
              Email
            </label>
            <input
              id="settings-email"
              type="email"
              value={user.email}
              disabled
              aria-describedby="settings-email-note"
              className={`${fieldClass} disabled:bg-slate-100 disabled:text-slate-700 disabled:opacity-100 dark:disabled:bg-slate-800 dark:disabled:text-slate-200`}
            />
            <p id="settings-email-note" className="mt-1.5 text-sm text-slate-600 dark:text-slate-300">Email can't be changed here.</p>
          </div>

          <div>
            <label htmlFor="settings-name" className="mb-1.5 block text-sm font-medium">
              Display name
            </label>
            <input
              id="settings-name"
              type="text"
              value={name}
              readOnly={saving}
              autoComplete="name"
              aria-invalid={Boolean(nameError)}
              aria-describedby="settings-name-hint"
              onChange={(event) => {
                setName(event.target.value);
                setNameEdited(true);
                setSavedMessage("");
                setErrorMessage("");
              }}
              className={fieldClass}
            />
            <p id="settings-name-hint" aria-live="polite"
              className={`mt-1.5 text-sm ${nameError ? "text-red-700 dark:text-red-300" : "text-slate-600 dark:text-slate-300"}`}>
              {nameError || "2–60 characters."}
            </p>
          </div>

          <button
            type="submit"
            disabled={saving || !canSaveName}
            className={primaryButton}
          >
            {saving ? "Saving..." : "Save profile"}
          </button>
        </form>
      </section>

      {user.hasGoogle && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 dark:border-slate-800 dark:bg-[#141926]">
          <h2 className="text-base font-bold">NoteDeck password</h2>
          {user.hasPassword ? (
            <p role={passwordSaved ? "status" : undefined} className="mt-2 text-sm text-slate-600 dark:text-slate-300">
              Your NoteDeck password is set. You can sign in with your email and password or continue with Gmail.
            </p>
          ) : (
            <>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                Confirm your linked Google account to add a NoteDeck password for email sign-in.
              </p>
              {(passwordError || (googlePasswordFailed && !showPasswordForm)) && (
                <p id="settings-password-error" role="alert" className="mt-3 text-sm text-red-700 dark:text-red-300">
                  {passwordError || "Google confirmation failed. Choose the Google account linked to NoteDeck and try again."}
                </p>
              )}
              {showPasswordForm && (
                <form onSubmit={handleSetPassword} className="mt-4 max-w-lg space-y-3">
                  <p role="status" className="text-sm text-slate-600 dark:text-slate-300">Google confirmed. Set your password within five minutes.</p>
                  <input type="hidden" name="username" autoComplete="username" value={user.email} />
                  <PasswordField id="settings-new-password" name="password" label="New NoteDeck password"
                    autoComplete="new-password" minLength={8} describedBy={passwordError ? "settings-password-error" : undefined} />
                  <PasswordField id="settings-confirm-password" name="confirmPassword" label="Confirm new password"
                    autoComplete="new-password" describedBy={passwordError ? "settings-password-error" : undefined} />
                  <button type="submit" disabled={savingPassword || Boolean(confirmingGoogle)} className={primaryButton}>
                    {savingPassword ? "Saving…" : "Set password"}
                  </button>
                </form>
              )}
              <button type="button" disabled={checkingProof || Boolean(confirmingGoogle) || savingPassword || deletingAccount || verifyingPassword}
                onClick={() => void confirmGoogleAccount("set-password")}
                className={`${outlineButton} mt-4`}>
                {confirmingGoogle === "set-password" ? "Opening Google…" : showPasswordForm ? "Confirm with Google again" : "Confirm with Google"}
              </button>
            </>
          )}
        </section>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 dark:border-slate-800 dark:bg-[#141926]">
        <h2 className="text-base font-bold">Appearance</h2>
        <fieldset disabled={!appearanceAvailable} className="mt-4 max-w-lg space-y-4">
          <legend className="sr-only">Appearance preferences</legend>
          <div>
            <label htmlFor="settings-theme" className="mb-1.5 block text-sm font-medium">Theme</label>
            <select id="settings-theme" className={fieldClass} value={appearance.theme} aria-describedby="settings-active-theme"
              onChange={(event) => {
                const theme = accountSettingsSchema.shape.theme.safeParse(event.target.value);
                if (theme.success) updatePreferences("appearance", { theme: theme.data });
              }}>
              <option value="system">System</option>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
            <p id="settings-active-theme" className="mt-1.5 text-sm text-slate-600 dark:text-slate-300">
              {appearance.theme === "system" ? `Following this device · ${theme === "dark" ? "Dark" : "Light"} mode` :
                `Active theme: ${theme === "dark" ? "Dark" : "Light"} mode`}
            </p>
          </div>
          <div>
            <label className="flex min-h-11 w-fit items-center gap-3 text-sm font-medium">
              <input type="checkbox" className="size-5 shrink-0 accent-indigo-600" checked={appearance.reduceMotion}
                aria-describedby="settings-motion-note"
                onChange={(event) => updatePreferences("appearance", { reduceMotion: event.target.checked })} />
              <span>Reduce motion</span>
            </label>
            <p id="settings-motion-note" className="text-sm text-slate-600 dark:text-slate-300">
              Minimize interface animations. Your device’s reduced motion preference still applies.
            </p>
          </div>
          <div>
            <label htmlFor="settings-text-size" className="mb-1.5 block text-sm font-medium">Text size</label>
            <select id="settings-text-size" className={fieldClass} value={appearance.textSize}
              onChange={(event) => {
                const textSize = accountSettingsSchema.shape.textSize.safeParse(event.target.value);
                if (textSize.success) updatePreferences("appearance", { textSize: textSize.data });
              }}>
              <option value="normal">Normal</option>
              <option value="large">Large</option>
            </select>
          </div>
        </fieldset>
        {preferenceSaveStatus("appearance")}
          {themeSaveStatus === "error" && !appearanceAvailable && (
            <button type="button" onClick={onRetryTheme} className={`${outlineButton} mt-2`}>Retry loading preferences</button>
          )}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 dark:border-slate-800 dark:bg-[#141926]">
        <h2 className="text-base font-bold">Notifications</h2>
        <fieldset disabled={!appearanceAvailable} className="mt-3">
          <label className="flex min-h-11 w-fit items-center gap-3 text-sm font-medium">
            <input type="checkbox" role="switch" checked={appearance.muteGroupNotifications} className="peer sr-only"
              aria-describedby="group-notification-note" onChange={event => updatePreferences("notifications", { muteGroupNotifications: event.target.checked })} />
            <span aria-hidden="true" className="relative h-6 w-11 shrink-0 rounded-full bg-slate-300 after:absolute after:top-0.5 after:left-0.5 after:size-5 after:rounded-full after:bg-white after:content-[''] motion-safe:after:transition-transform peer-checked:bg-[#494bd2] peer-checked:after:translate-x-5 peer-focus-visible:ring-2 peer-focus-visible:ring-[#5B6CFA] peer-focus-visible:ring-offset-2 peer-disabled:opacity-50 dark:bg-slate-700 dark:peer-checked:bg-[#494bd2]" />
            Mute group message notifications
          </label>
          <p id="group-notification-note" className="text-sm text-slate-600 dark:text-slate-400">Hide new-message pop-ups from study groups.</p>
        </fieldset>
        {preferenceSaveStatus("notifications")}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 dark:border-slate-800 dark:bg-[#141926]">
        <h2 className="text-base font-bold">Study preferences</h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Choose the starting options for new study sessions. You can change them for each session.</p>
        <fieldset disabled={!appearanceAvailable} className="mt-4 max-w-lg space-y-5">
          <legend className="sr-only">Study preferences</legend>
          <NumberPreference id="study-goal" label="Daily study goal (cards per day)" value={appearance.dailyStudyGoal} min={5} max={200}
            onChange={(dailyStudyGoal) => updatePreferences("study", { dailyStudyGoal })} />
          <fieldset className="space-y-2 border-t border-slate-200 pt-2 dark:border-slate-700">
            <legend className="pr-2 text-sm font-semibold">Flashcards</legend>
            <label className="flex min-h-11 items-center gap-3 text-sm font-medium">
              <input type="checkbox" checked={appearance.flashcardShuffle} className="size-5 shrink-0 accent-indigo-600"
                onChange={(event) => updatePreferences("study", { flashcardShuffle: event.target.checked })} />
              Shuffle flashcards
            </label>
            <label htmlFor="study-first-side" className="block text-sm font-medium">Show first</label>
            <select id="study-first-side" className={fieldClass} value={appearance.flashcardFirstSide}
              onChange={(event) => updatePreferences("study", { flashcardFirstSide: event.target.value === "definition" ? "definition" : "term" })}>
              <option value="term">Term</option>
              <option value="definition">Definition</option>
            </select>
          </fieldset>
          <fieldset className="space-y-2 border-t border-slate-200 pt-2 dark:border-slate-700">
            <legend className="pr-2 text-sm font-semibold">Quizzes</legend>
            <label className="flex min-h-11 items-center gap-3 text-sm font-medium">
              <input type="checkbox" checked={appearance.quizTimer} className="size-5 shrink-0 accent-indigo-600"
                onChange={(event) => updatePreferences("study", { quizTimer: event.target.checked })} />
              Show elapsed time
            </label>
          </fieldset>
          <fieldset className="grid gap-3 border-t border-slate-200 pt-2 sm:grid-cols-2 dark:border-slate-700">
            <legend className="pr-2 text-sm font-semibold">AI generation</legend>
            <div>
              <label htmlFor="study-language" className="mb-1.5 block text-sm font-medium">Output language</label>
              <select id="study-language" className={fieldClass} value={appearance.generationLanguage}
                onChange={(event) => {
                  const language = accountSettingsSchema.shape.generationLanguage.safeParse(event.target.value);
                  if (language.success) updatePreferences("study", { generationLanguage: language.data });
                }}>
                {Object.entries(generationLanguageLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="study-difficulty" className="mb-1.5 block text-sm font-medium">Flashcard difficulty</label>
              <select id="study-difficulty" className={fieldClass} value={appearance.generationDifficulty}
                onChange={(event) => {
                  const difficulty = accountSettingsSchema.shape.generationDifficulty.safeParse(event.target.value);
                  if (difficulty.success) updatePreferences("study", { generationDifficulty: difficulty.data });
                }}>
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
              </select>
            </div>
          </fieldset>
        </fieldset>
        {preferenceSaveStatus("study")}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 dark:border-slate-800 dark:bg-[#141926]">
        <h2 className="text-base font-bold">Your data</h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          Download a copy of your account and study materials, or permanently remove your NoteDeck account and its linked materials from NoteDeck.
        </p>
        <a href="/api/account/export" className={`${outlineButton} mt-4 underline-offset-4 hover:bg-slate-100 hover:underline dark:hover:bg-[#1C2336]`}>
          Download my data (JSON)
        </a>

        <div className="mt-6 border-t border-slate-200 pt-5 dark:border-slate-800">
          <h3 className="font-semibold text-red-700 dark:text-red-300">Delete account</h3>
          <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            This permanently removes your account, study data, and any study groups you own. Confirm your identity before deleting your account.
          </p>
          {!deleteDialogOpen && (deleteError || (googleDeleteFailed && !deleteUntil)) && (
            <div id="settings-delete-error" role="alert" className="mt-4 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
              {deleteError || "Google confirmation failed. Choose the Google account linked to NoteDeck and try again."}
            </div>
          )}
          <div className="mt-4 max-w-lg space-y-3">
            <label htmlFor="delete-account-email" className="block text-sm font-medium">
              Type <span className="font-mono wrap-anywhere">{user.email}</span> to confirm
            </label>
            <input id="delete-account-email" ref={deleteEmailInput} type="email" autoComplete="email"
              placeholder="Enter your account email" value={deleteEmail} onChange={(event) => setDeleteEmail(event.target.value)}
              className={fieldClass} />
            {deleteUntil ? (
              <p role="status" className="text-sm font-medium text-teal-800 dark:text-teal-200">Identity confirmed.</p>
            ) : (
              <>
                {user.hasPassword && user.hasGoogle && (
                  <p className="text-sm text-slate-600 dark:text-slate-300">Confirm with your password or with Google.</p>
                )}
                {user.hasPassword && (
                  <form onSubmit={handleVerifyDeletePassword} className="space-y-3">
                    <input type="hidden" name="username" autoComplete="username" value={user.email} />
                    <PasswordField id="settings-delete-password" name="password" label="Current password"
                      autoComplete="current-password" value={deletePassword} onChange={setDeletePassword}
                      describedBy={deleteError ? "settings-delete-error" : undefined} />
                    <button type="submit" disabled={!deletePassword || checkingProof || verifyingPassword || Boolean(confirmingGoogle)} className={outlineButton}>
                      {verifyingPassword ? "Checking password…" : "Confirm password"}
                    </button>
                  </form>
                )}
                {user.hasGoogle && (
                  <button type="button" disabled={checkingProof || Boolean(confirmingGoogle) || verifyingPassword || deletingAccount || savingPassword}
                    onClick={() => void confirmGoogleAccount("delete")} className={outlineButton}>
                    {confirmingGoogle === "delete" ? "Opening Google…" : "Confirm with Google"}
                  </button>
                )}
              </>
            )}
          </div>
          <div className="mt-5 flex flex-col items-start gap-2">
            <button ref={deleteTrigger} type="button" disabled={!canDelete} onClick={openDeleteDialog}
              aria-describedby={!canDelete ? "settings-delete-hint" : undefined}
              className="min-h-11 rounded-xl bg-red-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-red-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-700 dark:disabled:bg-slate-800 dark:disabled:text-slate-300">
              Permanently delete my account
            </button>
            <p id="settings-delete-hint" aria-live="polite" className="text-sm text-slate-600 dark:text-slate-300">
              {!emailMatches && !deleteUntil ? "Enter your account email and confirm your identity." :
                !emailMatches ? "Enter the email on your NoteDeck account." :
                !deleteUntil ? "Confirm your identity to continue." : ""}
            </p>
          </div>
          <dialog ref={deleteDialog} aria-labelledby="settings-delete-title" aria-describedby="settings-delete-warning"
            className="fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-slate-200 bg-white p-5 text-slate-900 shadow-xl backdrop:bg-black/70 dark:border-slate-700 dark:bg-[#141926] dark:text-slate-100"
            onCancel={(event) => { if (deleteRequest.current) event.preventDefault(); }}
            onClose={() => {
              setDeleteDialogOpen(false);
              if (deleteTrigger.current?.disabled) deleteEmailInput.current?.focus();
              else deleteTrigger.current?.focus();
            }}>
            <h2 id="settings-delete-title" className="text-lg font-bold">Permanently delete your account?</h2>
            <p id="settings-delete-warning" className="mt-2 text-sm text-slate-700 dark:text-slate-200">
              This cannot be undone. Your account, study materials, and groups you own will be removed.
            </p>
            <a href="/api/account/export" className={outlineButton + " mt-4"}>Download my data first</a>
            {deleteDialogOpen && deleteError && <p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-300">{deleteError}</p>}
            <div className="mt-5 grid gap-2 sm:flex sm:justify-end">
              <button ref={deleteCancel} type="button" disabled={deletingAccount} onClick={() => deleteDialog.current?.close()}
                className={outlineButton}>Cancel</button>
              <button type="button" disabled={!canDelete} onClick={() => void handleDeleteAccount()}
                className="min-h-11 rounded-xl bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 disabled:bg-slate-200 disabled:text-slate-700 dark:disabled:bg-slate-800 dark:disabled:text-slate-300">
                {deletingAccount ? "Deleting account…" : "Delete my account"}
              </button>
            </div>
          </dialog>
        </div>
      </section>
    </div>
  );
}
