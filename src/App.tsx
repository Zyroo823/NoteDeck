import { FolderView, FolderPageSkeleton } from "@/src/components/FolderView";
import { useSkeletonLoading } from "@/src/components/Skeleton";
import { Loader2 } from "lucide-react";
import { lazy, startTransition, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { AuthScreen } from "@/src/components/AuthScreen";
import { AppShell } from "@/src/components/AppShell";
import { HomeView } from "@/src/components/HomeView";
import { LandingPage } from "@/src/components/LandingPage";
import { assessmentPath, mockTestPath } from "@/src/lib/assessmentRoutes";
import { LegalPage, NotFoundPage } from "@/src/components/LegalPages";
import { useNotifications } from "@/src/lib/useNotifications";
import { useAccountSettings } from "@/src/lib/useAccountSettings";
import { defaultAccountSettings, type AccountSettings } from "@/src/lib/schemas";
import { AssistantFrame } from "@/src/components/FloatingAssistant";
import type { AuthUser, FolderSummary } from "@/src/types/api";
import type { DiscoveryResult } from "./types/discovery";

const GamesView = lazy(() => import("./components/GamesView"));
const SprintStage = lazy(() => import("./components/sprint/SprintStage"));
const LibraryView = lazy(() => import("./components/LibraryView").then(m => ({ default: m.LibraryView })));
const SetFormView = lazy(() => import("./components/SetFormView").then(m => ({ default: m.SetFormView })));
const StudySetView = lazy(() => import("./components/StudySetView").then(m => ({ default: m.StudySetView })));
const MatchGameView = lazy(() => import("./components/MatchGameView").then(m => ({ default: m.MatchGameView })));
const ActivityPage = lazy(() => import("./components/ActivityPage").then(m => ({ default: m.ActivityPage })));
const StudyGuideView = lazy(() => import("./components/StudyGuideView").then(m => ({ default: m.StudyGuideView })));
const SettingsView = lazy(() => import("./components/SettingsView").then(m => ({ default: m.SettingsView })));
const StudyProfileView = lazy(() => import("./components/StudyProfileView").then(m => ({ default: m.StudyProfileView })));
const AdminView = lazy(() => import("./components/AdminView").then(m => ({ default: m.AdminView })));
const GenerateModal = lazy(() => import("./components/GenerateModal").then(m => ({ default: m.GenerateModal })));
const HelpView = lazy(() => import("./components/HelpView").then(m => ({ default: m.HelpView })));
const NotificationsView = lazy(() => import("./components/NotificationsView").then(m => ({ default: m.NotificationsView })));
const StudyGroupsView = lazy(() => import("./components/StudyGroupsView").then(m => ({ default: m.StudyGroupsView })));
const StudyGroupView = lazy(() => import("./components/StudyGroupsView").then(m => ({ default: m.StudyGroupView })));
const GroupMessageNotifications = lazy(() => import("./components/GroupMessageNotifications").then(m => ({ default: m.GroupMessageNotifications })));
const PublicDiscoveryView = lazy(() => import("./components/PublicDiscoveryView").then(m => ({ default: m.PublicDiscoveryView })));
const LeaderboardView = lazy(() => import("./components/LeaderboardView").then(m => ({ default: m.LeaderboardView })));

function RouteLoading() {
  return <span role="status" className="sr-only">Loading page</span>;
}

function getInitialAppearance(): AccountSettings {
  if (typeof window === "undefined") return defaultAccountSettings;
  try {
    const theme = window.localStorage.getItem("notedeck-theme");
    return {
      ...defaultAccountSettings,
      theme: theme === "light" || theme === "system" ? theme : "dark",
      textSize: window.localStorage.getItem("notedeck-text-size") === "large" ? "large" : "normal",
      reduceMotion: window.localStorage.getItem("notedeck-reduce-motion") === "true",
    };
  } catch {
    return defaultAccountSettings;
  }
}

function useDevicePreference(query: string) {
  const [matches, setMatches] = useState(() => typeof window !== "undefined" && window.matchMedia(query).matches);
  useEffect(() => {
    const media = window.matchMedia(query);
    const sync = () => setMatches(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, [query]);
  return matches;
}

function readCurrentUrlPath(): string {
  if (typeof window === "undefined") return "/";
  return `${window.location.pathname}${window.location.search}`;
}

function isKnownPath(pathname: string): boolean {
  return ["/", "/login", "/signup", "/privacy", "/terms", "/cookies", "/library", "/practice-test", "/games", mockTestPath, "/profile", "/settings", "/help", "/notifications", "/admin", "/sets/new", "/study-groups", "/leaderboard"].includes(pathname) ||
    /^\/(?:sets\/[^/]+(?:\/(?:edit|match|sprint))?|guides\/[^/]+|folders\/[^/]+|study-groups\/[^/]+|discover\/(?:users|flashcards|practice|mock)\/[^/]+)$/.test(pathname);
}

function protectedPath(path: string): boolean {
  if (!path.startsWith("/") || path.startsWith("//") || path.includes("\\")) return false;
  const { pathname, origin } = new URL(path, window.location.origin);
  if (origin !== window.location.origin) return false;
  const normalized = pathname.replace(/\/+$/, "") || "/";
  return isKnownPath(normalized) && !["/", "/login", "/signup", "/privacy", "/terms", "/cookies"].includes(normalized);
}

export default function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [currentPath, setCurrentPath] = useState<string>(readCurrentUrlPath);
  const [authMode, setAuthMode] = useState<"login" | "signup">(() =>
    readCurrentUrlPath().startsWith("/signup") ? "signup" : "login"
  );
  const [browserAppearance, setBrowserAppearance] = useState(getInitialAppearance);
  const [generateOpen, setGenerateOpen] = useState(false);
  const [generateLoaded, setGenerateLoaded] = useState(false);
  useEffect(() => { if (generateOpen) setGenerateLoaded(true); }, [generateOpen]);
  const [folderList, setFolderList] = useState<{
    userId: string;
    folders: FolderSummary[];
    failed?: boolean;
  } | null>(null);
  const [folderRetry, setFolderRetry] = useState(0);
  const pageRef = useRef<HTMLDivElement>(null);
  const matchReturnSet = useRef<string | null>(null);
  const guardHistory = useRef<((event: PopStateEvent) => boolean) | null>(null);
  const userId = user?.id;
  const showFolderLoading = useSkeletonLoading(Boolean(userId && currentPath.startsWith("/folders/") && folderList?.userId !== userId));
  const accountSettings = useAccountSettings(userId);
  const savedAppearance = accountSettings.state.settings;
  const appearance = savedAppearance ?? browserAppearance;
  const studyPreferences = savedAppearance ?? (accountSettings.state.status !== "loading" ? defaultAccountSettings : undefined);
  const prefersLight = useDevicePreference("(prefers-color-scheme: light)");
  const prefersReducedMotion = useDevicePreference("(prefers-reduced-motion: reduce)");
  const theme = appearance.theme === "light" || (appearance.theme === "system" && prefersLight) ? "light" : "dark";
  const textSize = appearance.textSize;
  const reduceMotion = appearance.reduceMotion || prefersReducedMotion;
  const notifications = useNotifications(userId, currentPath);

  const navigate = useCallback((nextPath: string) => {
    window.history.pushState({ navIndex: (window.history.state?.navIndex ?? 0) + 1 }, "", nextPath);
    startTransition(() => setCurrentPath(nextPath));
    if (nextPath === "/login") setAuthMode("login");
    window.scrollTo({ top: 0, behavior: "instant" });
    pageRef.current?.scrollTo({ top: 0, behavior: "instant" });
  }, []);

  const handleGeneratedSet = useCallback((newSetId: string) => {
    setGenerateOpen(false);
    navigate(`/sets/${newSetId}`);
  }, [navigate]);

  useEffect(() => {
    if (window.history.state?.navIndex == null) {
      window.history.replaceState({ ...window.history.state, navIndex: 0 }, "");
    }
    function handlePopState(event: PopStateEvent) {
      if (guardHistory.current?.(event)) return;
      const next = readCurrentUrlPath();
      startTransition(() => setCurrentPath(next));
      if (next.startsWith("/signup")) setAuthMode("signup");
      if (next.startsWith("/login")) setAuthMode("login");
    }
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("dark", theme === "dark");
    root.dataset.textSize = textSize;
    root.dataset.reduceMotion = String(reduceMotion);
  }, [theme, textSize, reduceMotion]);

  useEffect(() => {
    if (userId && (!savedAppearance || accountSettings.state.status === "saving")) return;
    try {
      window.localStorage.setItem("notedeck-theme", appearance.theme);
      window.localStorage.setItem("notedeck-text-size", appearance.textSize);
      window.localStorage.setItem("notedeck-reduce-motion", String(appearance.reduceMotion));
    } catch {
      // Theme switching still works when the browser blocks persistent storage.
    }
  }, [appearance, userId, savedAppearance, accountSettings.state.status]);

  useEffect(() => {
    let active = true;
    async function hydrateUser() {
      try {
        const res = await fetch("/api/auth/me");
        if (!res.ok) {
          if (active) setUser(null);
          return;
        }
        const data = (await res.json()) as { user?: AuthUser };
        if (active && data.user) {
          setUser(data.user);
        }
      } catch {
        if (active) setUser(null);
      } finally {
        if (active) setCheckingAuth(false);
      }
    }
    void hydrateUser();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
    async function loadFolders(ownerId: string) {
      try {
        const response = await fetch("/api/folders", { signal: controller.signal });
        if (!response.ok) throw new Error();
        const { folders } = (await response.json()) as { folders: FolderSummary[] };
        if (!controller.signal.aborted) setFolderList({ userId: ownerId, folders });
      } catch {
        if (!controller.signal.aborted) setFolderList({ userId: ownerId, folders: [], failed: true });
      }
    }
    void loadFolders(userId);
    return () => controller.abort();
  }, [userId, folderRetry]);

  function toggleTheme() {
    const nextTheme = theme === "dark" ? "light" : "dark";
    if (userId) accountSettings.update({ theme: nextTheme });
    else setBrowserAppearance((current) => ({ ...current, theme: nextTheme }));
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    setFolderList(null);
    setAuthMode("login");
    navigate("/");
  }

  const parsedUrl = new URL(currentPath, "http://localhost");
  const pathname = parsedUrl.pathname.replace(/\/+$/, "") || "/";
  const returnTo = parsedUrl.searchParams.get("returnTo");
  useLayoutEffect(() => {
    if (checkingAuth) return;
    function replace(path: string) {
      window.history.replaceState(window.history.state, "", path);
      setCurrentPath(path);
    }
    if (!user && protectedPath(currentPath)) {
      try { sessionStorage.setItem("notedeck-return-to", currentPath); } catch { /* URL still preserves the destination. */ }
      setAuthMode("login");
      replace(`/login?returnTo=${encodeURIComponent(currentPath)}`);
    } else if (user && ["/", "/login", "/signup"].includes(pathname)) {
      let destination = returnTo;
      try {
        destination ||= sessionStorage.getItem("notedeck-return-to");
        sessionStorage.removeItem("notedeck-return-to");
      } catch { /* Use the URL destination when storage is unavailable. */ }
      if (destination && protectedPath(destination)) replace(destination);
      else if (pathname !== "/") replace("/");
    }
  }, [checkingAuth, user, currentPath, pathname, returnTo]);
  const groupMatch = pathname.match(/^\/study-groups\/([^/]+)$/);
  const groupView = parsedUrl.searchParams.get("view") === "chat" ? "chat" : "overview";
  const legacyMatchId = pathname === "/games" ? parsedUrl.searchParams.get("setId") : null;
  useLayoutEffect(() => {
    if (!legacyMatchId) return;
    const target = assessmentPath(legacyMatchId, "match");
    window.history.replaceState(window.history.state, "", target);
    setCurrentPath(target);
  }, [legacyMatchId]);
  if (legacyMatchId) return null;

  function withMessageNotifications(page: ReactNode) {
    return <>{page}{userId && savedAppearance && !savedAppearance.muteGroupNotifications &&
      <Suspense fallback={null}><GroupMessageNotifications key={userId} activeGroupId={groupView === "chat" ? groupMatch?.[1] : undefined}
        reduceMotion={reduceMotion} onOpenChat={id => navigate(`/study-groups/${encodeURIComponent(id)}?view=chat`)} /></Suspense>}</>;
  }

  function withAssistant(page: ReactNode) {
    return withMessageNotifications(<AssistantFrame pageRef={pageRef} pathname={pathname} userId={userId} onNavigate={navigate}>{page}</AssistantFrame>);
  }

  if (pathname === "/privacy" || pathname === "/terms" || pathname === "/cookies") {
    const document = pathname.slice(1) as "privacy" | "terms" | "cookies";
    return withAssistant(<LegalPage document={document} />);
  }

  if (!isKnownPath(pathname)) {
    return withAssistant(<NotFoundPage onHome={() => navigate("/")} />);
  }

  if (checkingAuth) {
    return (
      <div role="status" aria-label="Checking your session" className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-[#0B0E17]">
        <Loader2 aria-hidden="true" className="h-8 w-8 animate-spin text-[#5B6CFA]" />
      </div>
    );
  }

  if (!user && pathname === "/") return withAssistant(<LandingPage theme={theme} onToggleTheme={toggleTheme} reduceMotion={reduceMotion} />);

  if (!user) {
    return withAssistant(
      <AuthScreen
        mode={authMode}
        theme={theme}
        onToggleTheme={toggleTheme}
        onSwitchMode={(nextMode) => {
          setAuthMode(nextMode);
          navigate(`${nextMode === "signup" ? "/signup" : "/login"}${returnTo ? `?returnTo=${encodeURIComponent(returnTo)}` : ""}`);
        }}
        onAuthenticated={(authedUser) => {
          setUser(authedUser);
        }}
      />
    );
  }

  const searchQuery = parsedUrl.searchParams.get("q") ?? "";
  const typeParam = parsedUrl.searchParams.get("type");
  const modeParam = parsedUrl.searchParams.get("mode");
  const setMatch = pathname.match(/^\/sets\/([^/]+)$/);
  const gameMatch = pathname.match(/^\/sets\/([^/]+)\/match$/);
  const sprint = pathname.match(/^\/sets\/([^/]+)\/sprint$/);
  if (sprint) return withMessageNotifications(<Suspense fallback={<RouteLoading />}>
    <SprintStage key={sprint[1]} setPath={sprint[1]} onNavigate={navigate} guardHistory={guardHistory} />
  </Suspense>);
  if (gameMatch) {
    const setId = gameMatch[1];
    return withMessageNotifications(<Suspense fallback={<RouteLoading />}><MatchGameView key={setId} setId={setId} onBack={() => {
      matchReturnSet.current = setId;
      navigate(`/sets/${setId}`);
    }} /></Suspense>);
  }
  // Preserve old links that pointed to the Mock Test tab.
  const legacyMockSetId = modeParam === "mock" && pathname !== "/sets/new" ? setMatch?.[1] : undefined;
  const currentFolders = folderList?.userId === user.id ? folderList : null;
  const currentUserId = user.id;

  function renderMainRoute() {
    if (pathname === "/leaderboard") return <LeaderboardView onNavigate={navigate} />;
    const discovery = pathname.match(/^\/discover\/(users|flashcards|practice|mock)\/([^/]+)$/);
    if (discovery) return <PublicDiscoveryView key={pathname} kind={discovery[1] as DiscoveryResult["kind"]} id={discovery[2]} onNavigate={navigate} />;
    if (pathname === "/help") return <HelpView />;

    if (pathname === "/study-groups") {
      return <StudyGroupsView onOpenGroup={(id) => navigate(`/study-groups/${encodeURIComponent(id)}`)} />;
    }

    if (groupMatch) {
      return <StudyGroupView key={`${currentUserId}:${groupMatch[1]}`} groupId={groupMatch[1]} userId={currentUserId}
        view={groupView} onViewChange={view => { if (view !== groupView) navigate(`${pathname}${view === "chat" ? "?view=chat" : ""}`); }}
        onBack={() => navigate("/study-groups")} />;
    }

    if (pathname === "/notifications") {
      return <NotificationsView inbox={notifications.inbox} error={notifications.error} saving={notifications.saving}
        onRefresh={() => void notifications.update()}
        onMarkRead={(ids) => void notifications.update(ids)}
        onOpenSet={(setId, mode) => navigate(assessmentPath(setId, mode))}
        onOpenGenerate={() => setGenerateOpen(true)} />;
    }

    if (pathname === "/library" || pathname === "/practice-test") {
      const activeTab = pathname === "/practice-test" ? "practice"
        : typeParam === "sets" || typeParam === "guides" || typeParam === "activities" ? typeParam : "all";
      return (
        <LibraryView
          initialQuery={searchQuery}
          activeTab={activeTab}
          onNavigate={navigate}
          onOpenGenerate={() => setGenerateOpen(true)}
        />
      );
    }

    if (pathname === "/sets/new") {
      return <SetFormView mode="create" onNavigate={navigate} />;
    }

    if (pathname === "/games") return <Suspense fallback={<RouteLoading />}>
      <GamesView picking={parsedUrl.searchParams.get("game") === "sprint" ? "sprint" : parsedUrl.searchParams.get("game") === "match" ? "match" : null} onNavigate={navigate} />
    </Suspense>;

    if (pathname === mockTestPath || legacyMockSetId) {
      return <ActivityPage setId={legacyMockSetId ?? parsedUrl.searchParams.get("setId")}
        preferences={studyPreferences}
        onNavigate={navigate} onAttemptSaved={() => void notifications.update()} />;
    }

    const folderMatch = pathname.match(/^\/folders\/([^/]+)$/);
    if (folderMatch) {
      if (showFolderLoading || !currentFolders) return <FolderPageSkeleton creating={folderMatch[1] === "new"} />;
      if (currentFolders.failed) {
        return (
          <div className="space-y-2 text-sm">
            <p role="alert">Could not load your folders.</p>
            <button type="button" className="font-semibold text-indigo-700 hover:underline dark:text-indigo-300"
              onClick={() => {
                setFolderList(null);
                setFolderRetry((value) => value + 1);
              }}>Try again</button>
          </div>
        );
      }
      const folderId = folderMatch[1];
      const folder = currentFolders.folders.find((entry) => entry.id === folderId);
      if (!folder && folderId !== "new") {
        return <p role="alert" className="text-sm">Folder not found.</p>;
      }
      return (
        <FolderView
          key={folderId}
          folder={folder}
          onNavigate={navigate}
          onSaved={(updated) => setFolderList((current) =>
            current && current.userId === userId
              ? { ...current, folders: [...current.folders.filter((entry) => entry.id !== updated.id), updated] }
              : current
          )}
          onDeleted={(id) => setFolderList((current) =>
            current && current.userId === userId
              ? { ...current, folders: current.folders.filter((entry) => entry.id !== id) }
              : current
          )}
        />
      );
    }

    const editMatch = pathname.match(/^\/sets\/([^/]+)\/edit$/);
    if (editMatch) {
      return <SetFormView mode="edit" setId={editMatch[1]} onNavigate={navigate} />;
    }

    if (setMatch) {
      return (
        <StudySetView
          key={setMatch[1]}
          setId={setMatch[1]}
          preferences={studyPreferences}
          matchButtonRef={button => {
            if (button && matchReturnSet.current === setMatch[1]) {
              matchReturnSet.current = null;
              button.focus();
            }
          }}
          mode={modeParam === "test" || modeParam === "videos" ? modeParam : "flashcards"}
          onNavigate={navigate}
          onOpenGenerate={() => setGenerateOpen(true)}
        />
      );
    }

    const guideMatch = pathname.match(/^\/guides\/([^/]+)$/);
    if (guideMatch) {
      return <StudyGuideView guideId={guideMatch[1]} onNavigate={navigate} />;
    }

    if (pathname === "/profile") return <StudyProfileView key={userId} user={user!} onUserUpdated={updated => setUser(current => current?.id === updated.id ? { ...current, avatarUrl: updated.avatarUrl } : current)}
      onAppearanceChange={({ avatar: avatarId, frame: frameId }) => setUser(current => current && current.id === userId ? { ...current, avatarId, frameId } : current)} />;

    if (pathname === "/settings") {
      return (
        <SettingsView
          user={user!}
          theme={theme}
          appearance={appearance}
          onUpdateAppearance={accountSettings.update}
          appearanceAvailable={Boolean(savedAppearance)}
          themeSaveStatus={accountSettings.state.status}
          themeSaveError={accountSettings.state.error}
          onRetryTheme={accountSettings.reload}
          onUserUpdated={(updated) => setUser(current => current?.id === updated.id ? updated : current)}
          onAccountDeleted={() => {
            setUser(null);
            setFolderList(null);
            setAuthMode("login");
            navigate("/");
          }}
        />
      );
    }

    if (pathname === "/admin") {
      return user?.role === "admin"
        ? <AdminView currentUserId={user.id} />
        : <div role="alert" className="mx-auto max-w-4xl">Administrator access required.</div>;
    }

    if (pathname === "/") {
      return <HomeView onNavigate={navigate} onOpenGenerate={() => setGenerateOpen(true)} />;
    }
    return <NotFoundPage onHome={() => navigate("/")} />;
  }

  return withAssistant(
    <>
      <AppShell
        user={user}
        folders={currentFolders?.folders}
        foldersFailed={currentFolders?.failed}
        currentPath={currentPath}
        searchQuery={searchQuery}
        theme={theme}
        onToggleTheme={toggleTheme}
        onNavigate={navigate}
        onOpenGenerate={() => setGenerateOpen(true)}
        onLogout={handleLogout}
        unreadNotifications={notifications.inbox?.unreadCount ?? 0}
        onRefreshNotifications={() => void notifications.update()}
      >
        <Suspense fallback={<RouteLoading />}>{renderMainRoute()}</Suspense>
      </AppShell>

      {(generateOpen || generateLoaded) && <Suspense fallback={generateOpen ? <RouteLoading /> : null}><GenerateModal
        open={generateOpen}
        preferencesLoading={!studyPreferences}
        preferences={studyPreferences ?? defaultAccountSettings}
        onClose={() => setGenerateOpen(false)}
        onSaved={handleGeneratedSet}
      /></Suspense>}
    </>
  );
}
