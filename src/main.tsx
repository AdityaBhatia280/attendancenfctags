import React, {
  useState,
  useEffect,
  useCallback,
  createContext,
  useContext,
  type ReactNode,
  useRef,
} from "react";
import { createRoot } from "react-dom/client";
import {
  BrowserRouter,
  Routes,
  Route,
  NavLink,
  Link,
  useNavigate,
  useLocation,
  useSearchParams,
} from "react-router-dom";
import {
  LayoutDashboard,
  Users,
  Clock3,
  CalendarDays,
  BarChart3,
  ClipboardCheck,
  Settings,
  LogOut,
  ArrowUpRight,
  ArrowRight,
  Plus,
  ChevronLeft,
  ChevronRight,
  Search,
  Radio,
  Download,
  Check,
  AlertTriangle,
  Menu,
  X,
  Monitor,
  History,
  Target,
  SlidersHorizontal,
  FileUp,
  ShieldCheck,
  Bell,
  RefreshCw,
  Copy,
  CheckCircle2,
  UserRound,
  Activity,
} from "lucide-react";
import { DateTime } from "luxon";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import "@fontsource/inter/latin-400.css";
import "@fontsource/inter/latin-500.css";
import "@fontsource/inter/latin-600.css";
import "@fontsource/space-mono/latin-400.css";
import "@fontsource/space-mono/latin-700.css";
import { api, ApiError, setCsrf } from "./api";
import "./style.css";

const Context = createContext<any>(null);
const useApp = () => useContext(Context);
let activeZone = "America/Chicago";
const hours = (s: unknown) => `${(Number(s || 0) / 3600).toFixed(1)}`;
const fullName = (m: any) =>
  m.preferred_name || `${m.first_name} ${m.last_name}`;
const date = (s: string, fmt = "MMM d, h:mm a", zone = activeZone) =>
  DateTime.fromISO(s).setZone(zone).toFormat(fmt);
const today = () => DateTime.now().setZone(activeZone).toISODate()!;
const localInput = (s?: string) =>
  s
    ? DateTime.fromISO(s)
        .setZone(activeZone)
        .toFormat("yyyy-MM-dd'T'HH:mm:ss.SSS")
    : "";
const duration = (s: unknown) => {
  const n = Math.max(0, Math.floor(Number(s || 0)));
  return `${Math.floor(n / 3600)}h ${Math.floor((n % 3600) / 60)}m`;
};
function useData(path: string, poll = 0) {
  const [data, setData] = useState<any>(null),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true);
  const reload = useCallback(async () => {
    try {
      const d = await api(path);
      setData(d);
      setError("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [path]);
  useEffect(() => {
    setLoading(true);
    void reload();
    if (poll) {
      const timer = setInterval(() => {
        if (!document.hidden && navigator.onLine) void reload();
      }, poll);
      const focus = () => void reload();
      window.addEventListener("focus", focus);
      window.addEventListener("online", focus);
      return () => {
        clearInterval(timer);
        window.removeEventListener("focus", focus);
        window.removeEventListener("online", focus);
      };
    }
  }, [reload, poll]);
  return { data, error, loading, reload };
}
function ErrorBox({ message }: { message: string }) {
  return message ? (
    <div className="notice error" role="alert">
      <AlertTriangle size={18} />
      <span>{message}</span>
    </div>
  ) : null;
}
function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="empty">
      <Clock3 size={28} />
      <p>{children}</p>
    </div>
  );
}
function Loading() {
  return (
    <div className="empty" role="status">
      Loading attendance…
    </div>
  );
}
function Badge({
  children,
  green = false,
}: {
  children: ReactNode;
  green?: boolean;
}) {
  return <span className={`badge ${green ? "green" : ""}`}>{children}</span>;
}
function Avatar({ name, small = false }: { name: string; small?: boolean }) {
  return (
    <span className={`avatar ${small ? "small" : ""}`}>
      {name
        .split(" ")
        .map((s) => s[0])
        .slice(0, 2)
        .join("")}
    </span>
  );
}
function PageHead({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="page-head">
      <div>
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h1>
          {title}
          <span className="title-dot">.</span>
        </h1>
        {description && <p className="muted">{description}</p>}
      </div>
      {action}
    </div>
  );
}
function Panel({
  title,
  action,
  children,
  className = "",
}: {
  title?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`panel ${className}`}>
      {title && (
        <div className="panel-head">
          <h2>{title}</h2>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}
function Stat({
  label,
  value,
  unit,
  detail,
  icon: Icon = Clock3,
}: {
  label: string;
  value: ReactNode;
  unit?: string;
  detail?: string;
  icon?: any;
}) {
  return (
    <div className="stat">
      <div className="stat-label">
        {label}
        <Icon size={17} />
      </div>
      <div className="stat-value">
        {value}
        <span>{unit}</span>
      </div>
      {detail && <p>{detail}</p>}
    </div>
  );
}
function Clock({ since }: { since?: string }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return (
    <>
      {since ? (
        duration((now - +new Date(since)) / 1000)
      ) : (
        <time dateTime={new Date(now).toISOString()}>
          {DateTime.fromMillis(now)
            .setZone(activeZone)
            .toFormat("h:mm:ss a ZZZZ")}
        </time>
      )}
    </>
  );
}

type Field = {
  name: string;
  label: string;
  type?: string;
  options?: { value: string; label: string }[];
  required?: boolean;
  hint?: string;
  default?: any;
  min?: number;
  max?: number;
};
function ActionForm({
  title,
  fields,
  initial = {},
  onSubmit,
  onClose,
  submit = "Save changes",
  description,
}: {
  title: string;
  fields: Field[];
  initial?: any;
  onSubmit: (body: any, key: string) => Promise<any>;
  onClose: () => void;
  submit?: string;
  description?: string;
}) {
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [result, setResult] = useState<any>(null);
  const key = useRef(crypto.randomUUID());
  async function send(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formElement = e.currentTarget;
    setFieldErrors({});
    setError("");
    setBusy(true);
    const body: any = { ...initial };
    const form = new FormData(e.currentTarget);
    for (const f of fields) {
      const value = form.get(f.name);
      body[f.name] =
        f.type === "checkbox"
          ? value === "on"
          : f.type === "number"
            ? value === ""
              ? ""
              : Number(value)
            : value;
    }
    try {
      setResult(await onSubmit(body, key.current));
    } catch (e) {
      setError((e as Error).message);
      if (e instanceof ApiError) {
        setFieldErrors(e.fields);
        const first = Object.keys(e.fields)[0];
        if (first)
          formElement
            .querySelector<HTMLElement>(`[name="${CSS.escape(first)}"]`)
            ?.focus();
      }
      if (!(e instanceof ApiError) || (e.status > 0 && e.status < 500))
        key.current = crypto.randomUUID();
    } finally {
      setBusy(false);
    }
  }
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog ref={ref} onCancel={onClose}>
      <div className="dialog-head">
        <h2>{title}</h2>
        <button
          className="icon-button"
          aria-label="Close dialog"
          onClick={onClose}
        >
          <X />
        </button>
      </div>
      {description && <p className="muted">{description}</p>}
      {result !== null ? (
        <div className="form-success">
          <CheckCircle2 />
          <h3>Saved successfully</h3>
          {result.url && (
            <>
              <p>{result.delivery}</p>
              <input
                aria-label="One-use invitation URL"
                readOnly
                value={result.url}
              />
              <button onClick={() => navigator.clipboard.writeText(result.url)}>
                Copy invitation
              </button>
            </>
          )}
          {result.token && (
            <>
              <p>
                Copy this scoped credential to the room display. It expires
                after 30 days.
              </p>
              <input
                aria-label="Display credential"
                readOnly
                value={result.token}
              />
            </>
          )}
          {result.applied !== undefined && (
            <p>
              {result.applied} rows applied; {result.skipped} skipped.
            </p>
          )}
          <button className="primary" onClick={onClose}>
            Done
          </button>
        </div>
      ) : (
        <form onSubmit={send}>
          {fields.map((f) => (
            <label
              className={f.type === "checkbox" ? "checkbox-field" : "field"}
              key={f.name}
            >
              {f.type === "checkbox" ? (
                <input
                  name={f.name}
                  type="checkbox"
                  defaultChecked={initial[f.name] ?? f.default}
                />
              ) : (
                <span>{f.label}</span>
              )}
              {f.type === "checkbox" ? (
                <span>{f.label}</span>
              ) : f.options ? (
                <select
                  name={f.name}
                  aria-invalid={!!fieldErrors[f.name]}
                  aria-describedby={
                    fieldErrors[f.name] ? `error-${f.name}` : undefined
                  }
                  defaultValue={initial[f.name] ?? f.default ?? ""}
                  required={f.required !== false}
                >
                  {f.options.map((o) => (
                    <option value={o.value} key={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              ) : f.type === "textarea" ? (
                <textarea
                  name={f.name}
                  aria-invalid={!!fieldErrors[f.name]}
                  aria-describedby={
                    fieldErrors[f.name] ? `error-${f.name}` : undefined
                  }
                  defaultValue={initial[f.name] ?? f.default ?? ""}
                  required={f.required !== false}
                  maxLength={1000000}
                />
              ) : (
                <input
                  name={f.name}
                  type={f.type || "text"}
                  aria-invalid={!!fieldErrors[f.name]}
                  aria-describedby={
                    fieldErrors[f.name] ? `error-${f.name}` : undefined
                  }
                  minLength={f.type === "password" ? 12 : undefined}
                  defaultValue={initial[f.name] ?? f.default ?? ""}
                  required={f.required !== false}
                  min={f.min}
                  max={f.max}
                  step={
                    f.type === "number" || f.type === "datetime-local"
                      ? "any"
                      : undefined
                  }
                />
              )}{" "}
              {f.hint && <small>{f.hint}</small>}
              {fieldErrors[f.name] && (
                <small className="field-error" id={`error-${f.name}`}>
                  {fieldErrors[f.name]}
                </small>
              )}
            </label>
          ))}
          <ErrorBox message={error} />
          <div className="form-actions">
            <button type="button" onClick={onClose}>
              Cancel
            </button>
            <button className="primary" disabled={busy}>
              {busy ? "Saving…" : submit}
            </button>
          </div>
        </form>
      )}
    </dialog>
  );
}
const reasonField: Field = {
  name: "reason",
  label: "Reason",
  type: "textarea",
  hint: "Explain the change. This is kept in the audit history.",
};

function App() {
  const [boot, setBoot] = useState<any>(null),
    [error, setError] = useState("");
  const refresh = useCallback(async () => {
    try {
      const data = await api("/bootstrap");
      setCsrf(data.csrf);
      setBoot(data);
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  if (!boot)
    return (
      <div className="boot">
        <p className="brand">
          RADICUBS <span>7503</span>
        </p>
        {error ? (
          <>
            <ErrorBox message={error} />
            <button onClick={refresh}>Retry connection</button>
          </>
        ) : (
          <Loading />
        )}
      </div>
    );
  activeZone = boot.settings.timezone;
  return (
    <Context.Provider value={{ ...boot, refresh }}>
      <Routes>
        <Route path="/display" element={<Display />} />
        <Route path="/redeem" element={<Redeem />} />
        <Route path="/login" element={<Login />} />
        <Route path="/*" element={boot.user ? <Shell /> : <Login />} />
      </Routes>
    </Context.Provider>
  );
}
function Login() {
  const app = useApp(),
    nav = useNavigate(),
    loc = useLocation();
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const requestedReturn =
    new URLSearchParams(loc.search).get("returnTo") ||
    (loc.pathname === "/login"
      ? "/tap/room"
      : loc.pathname === "/"
        ? "/me"
        : loc.pathname);
  const returnTo =
    /^\/(tap\/room|me(?:\/history|\/profile)?|calendar|admin(?:\/[a-z-]+)?)$/.test(
      requestedReturn,
    )
      ? requestedReturn
      : "/tap/room";
  useEffect(() => {
    if (app.user)
      nav(
        returnTo === "/me" || returnTo === "/"
          ? app.user.role === "member"
            ? "/me"
            : "/admin"
          : returnTo,
        { replace: true },
      );
  }, [app.user, nav, returnTo]);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    const form = new FormData(e.currentTarget);
    try {
      const r = await api("/auth/login", {
        identifier: form.get("identifier"),
        password: form.get("password"),
        returnTo,
      });
      setCsrf(r.csrf);
      await app.refresh();
      nav(
        r.returnTo === "/" || r.returnTo === "/me"
          ? r.role === "member"
            ? "/me"
            : "/admin"
          : r.returnTo,
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="login">
      <section className="login-story">
        <p className="brand">
          RADICUBS <span>7503</span>
        </p>
        <div>
          <p className="eyebrow">FRC · Team attendance</p>
          <h1>
            Every hour.
            <br />
            Part of the build.
          </h1>
          <p>
            Check in, keep track of your time,
            <br />
            and see what’s coming up.
          </p>
        </div>
        <div className="login-footer">
          <span className="live-dot" /> One team. One shared entry link.
        </div>
      </section>
      <section className="login-form">
        <div>
          <div className="login-clock">
            <Clock />
          </div>
          <Badge green>Team access</Badge>
          <h2>Good to see you.</h2>
          <p className="muted">Sign in to your Radicubs account.</p>
          <form onSubmit={submit}>
            <label className="field">
              Email or user ID
              <input
                name="identifier"
                type="text"
                required
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="adityab or your email"
              />
            </label>
            <label className="field">
              Password
              <input
                name="password"
                type="password"
                required
                autoComplete="current-password"
              />
            </label>
            <ErrorBox message={error} />
            <button className="primary wide" disabled={busy}>
              {busy ? "Signing in…" : "Sign in"}
              <ArrowRight size={18} />
            </button>
          </form>
          <p className="fine">
            Stay signed in on this browser. Your saved login renews as you use
            the app, so returning visits go straight to attendance.
          </p>
          <details>
            <summary>Need an account or password reset?</summary>
            <p>
              Ask an administrator for a single-use invitation or recovery link.
              The link is bound to your approved member record.
            </p>
            {app.recoveryContact && <p>Contact: {app.recoveryContact}</p>}
          </details>
          {app.development && (
            <p className="dev-note">
              Development environment · Fictional account credentials are in{" "}
              <code>.local/dev-access.txt</code>.
            </p>
          )}
          <Link to="/display" className="text-link">
            Open room display <ArrowUpRight size={15} />
          </Link>
        </div>
      </section>
    </main>
  );
}
function Redeem() {
  const app = useApp(),
    nav = useNavigate();
  const t = useRef(location.hash.slice(1));
  useEffect(() => {
    history.replaceState(null, "", "/redeem");
  }, []);
  const [done, setDone] = useState(false);
  const [activatedAccount, setActivatedAccount] = useState<any>(null);
  return (
    <div className="redeem">
      <p className="brand">
        RADICUBS <span>7503</span>
      </p>
      {done ? (
        <Panel title="Your account is ready">
          <p>Sign in with your email or user ID and new password.</p>
          {activatedAccount?.username && (
            <p>
              Your user ID:{" "}
              <strong className="mono">{activatedAccount.username}</strong>
            </p>
          )}
          <button
            className="primary"
            onClick={() => nav("/login?returnTo=/tap/room")}
          >
            Continue to sign in
          </button>
        </Panel>
      ) : (
        <ActionForm
          title="Activate or recover your account"
          fields={[
            {
              name: "password",
              label: "New password",
              type: "password",
              hint: "Use at least 12 characters.",
            },
          ]}
          onClose={() => nav("/login")}
          submit="Set password"
          onSubmit={async (b) => {
            const account = await api("/auth/redeem", {
              token: t.current,
              password: b.password,
            });
            setActivatedAccount(account);
            setDone(true);
            await app.refresh();
            return { ok: true };
          }}
        />
      )}
    </div>
  );
}

const adminNav = [
  ["/admin", "Overview", LayoutDashboard],
  ["/admin/presence", "Live presence", Radio],
  ["/admin/attendance", "Attendance", Clock3],
  ["/admin/members", "Members", Users],
  ["/admin/calendar", "Calendar", CalendarDays],
  ["/admin/reports", "Reports", BarChart3],
  ["/admin/review", "Review queue", ClipboardCheck],
  ["/admin/goals", "Goals", Target],
  ["/admin/adjustments", "Hour adjustments", SlidersHorizontal],
  ["/admin/imports", "Import data", FileUp],
  ["/admin/audit", "Audit history", History],
  ["/admin/settings", "Settings", Settings],
] as const;
function Shell() {
  const app = useApp(),
    loc = useLocation(),
    nav = useNavigate();
  const [mobile, setMobile] = useState(false);
  const isStaff = app.user.role !== "member",
    isAdmin = app.user.role === "admin";
  const navItems = isStaff
    ? adminNav.filter(
        (n) =>
          isAdmin || !["Members", "Settings", "Import data"].includes(n[1]),
      )
    : ([
        ["/me", "My overview", LayoutDashboard],
        ["/tap/room", "Check in / out", Clock3],
        ["/me/history", "My history", History],
        ["/calendar", "Calendar", CalendarDays],
        ...(app.settings.memberLeaderboard
          ? [["/me/leaderboard", "Team contributions", BarChart3] as const]
          : []),
        ["/me/profile", "My profile", UserRound],
      ] as const);
  async function logout() {
    await api("/auth/logout", {});
    await app.refresh();
    nav("/login");
  }
  return (
    <div className={`app-shell ${mobile ? "menu-open" : ""}`}>
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <aside className="sidebar">
        <Link to={isStaff ? "/admin" : "/me"} className="brand">
          RADICUBS <span>7503</span>
        </Link>
        <div className="workspace-label">
          Attendance <Badge>Team workspace</Badge>
        </div>
        <p className="nav-label">Workspace</p>
        <nav>
          {navItems.map(([url, label, Icon]) => (
            <NavLink key={url} to={url} end onClick={() => setMobile(false)}>
              <Icon size={18} />
              <span>{label}</span>
              {url === "/admin/presence" && <span className="live-dot" />}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-bottom">
          {isStaff && (
            <Link to="/tap/room" className="entry-link">
              <span>My check-in</span>
              <ArrowUpRight size={16} />
            </Link>
          )}
          <Link to="/display" className="entry-link">
            <Monitor size={16} /> Room display
            <ArrowUpRight size={16} />
          </Link>
          <div className="season-label">
            <span className="live-dot" />
            {app.settings.season} season
          </div>
          <Link to="/me/profile" className="account">
            <Avatar name={fullName(app.user)} />
            <span>
              <strong>{fullName(app.user)}</strong>
              <small>
                {app.user.role === "admin" ? "Administrator" : app.user.role}
              </small>
            </span>
          </Link>
          <button className="logout" onClick={logout}>
            <LogOut size={16} />
            Sign out
          </button>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <button
            className="icon-button mobile-toggle"
            aria-label="Toggle navigation"
            aria-expanded={mobile}
            onClick={() => setMobile(!mobile)}
          >
            {mobile ? <X /> : <Menu />}
          </button>
          <div className="breadcrumb">
            Workspace <span>/</span>
            <strong>
              {navItems.find((n) => n[0] === loc.pathname)?.[1] ||
                "My attendance"}
            </strong>
          </div>
          <div className="topbar-right">
            <span className="top-clock" aria-label="Current local time">
              <Clock />
            </span>
            <span className="top-date">
              {date(new Date().toISOString(), "ccc, MMM d, yyyy")}
            </span>
            <Link
              to="/me/profile"
              aria-label="Notifications"
              className="icon-button"
            >
              <Bell size={18} />
            </Link>
            <Avatar name={fullName(app.user)} small />
          </div>
        </header>
        <main id="main">
          <Routes>
            <Route
              path="/"
              element={isStaff ? <Dashboard /> : <MemberHome />}
            />
            <Route path="/tap/room" element={<Tap />} />
            <Route path="/me" element={<MemberHome />} />
            <Route path="/me/history" element={<AttendanceTable own />} />
            <Route path="/me/profile" element={<Profile />} />
            <Route path="/me/leaderboard" element={<MemberLeaderboard />} />
            <Route path="/calendar" element={<Calendar />} />
            {isStaff && (
              <>
                <Route path="/admin" element={<Dashboard />} />
                <Route path="/admin/presence" element={<Presence />} />
                <Route path="/admin/attendance" element={<AttendanceTable />} />
                <Route path="/admin/members" element={<Members />} />
                <Route
                  path="/admin/calendar"
                  element={<Calendar adminMode />}
                />
                <Route path="/admin/reports" element={<Reports />} />
                <Route path="/admin/review" element={<Review />} />
                <Route path="/admin/goals" element={<Goals />} />
                <Route path="/admin/adjustments" element={<Adjustments />} />
                <Route path="/admin/imports" element={<Imports />} />
                <Route path="/admin/audit" element={<Audit />} />
                <Route path="/admin/settings" element={<TeamSettings />} />
              </>
            )}
            <Route
              path="*"
              element={
                <Empty>
                  This page is unavailable for your account.{" "}
                  <Link to="/me">Go to my overview</Link>
                </Empty>
              }
            />
          </Routes>
          <footer className="workspace-footer">
            <span>RADICUBS 7503</span>
            <span>
              {app.settings.timezone} ·{" "}
              <Link to="/me/profile">Account & help</Link>
            </span>
          </footer>
        </main>
      </div>
    </div>
  );
}

function Filters({
  member = true,
  defaultToday = false,
}: {
  member?: boolean;
  defaultToday?: boolean;
}) {
  const [params, setParams] = useSearchParams();
  const app = useApp();
  const startDefault = defaultToday
    ? today()
    : DateTime.now()
        .setZone(app.settings.timezone)
        .minus({
          days:
            (DateTime.now().setZone(app.settings.timezone).weekday -
              app.settings.weekStart +
              7) %
            7,
        })
        .toISODate()!;
  const roster = useData(member ? "/members" : "/bootstrap");
  const schedule = useData(
    member
      ? `/calendar?from=${params.get("from") || startDefault}&to=${params.get("to") || today()}`
      : "/bootstrap",
  );
  const period = (from: string, to: string) => {
    const p = new URLSearchParams(params);
    p.set("from", from);
    p.set("to", to);
    p.delete("page");
    setParams(p);
  };
  const change = (name: string, value: string) => {
    const p = new URLSearchParams(params);
    if (value) p.set(name, value);
    else p.delete(name);
    p.delete("page");
    setParams(p);
  };
  return (
    <div className="filters">
      <label>
        From
        <input
          aria-label="From date"
          type="date"
          value={params.get("from") || startDefault}
          onChange={(e) => change("from", e.target.value)}
        />
      </label>
      <label>
        Through
        <input
          aria-label="Through date"
          type="date"
          value={params.get("to") || today()}
          onChange={(e) => change("to", e.target.value)}
        />
      </label>
      {member && (
        <label>
          Subteam
          <select
            value={params.get("subteam") || ""}
            onChange={(e) => change("subteam", e.target.value)}
          >
            <option value="">All subteams</option>
            {app.settings.subteams.map((t: string) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
      )}
      <label>
        Category
        <select
          value={params.get("category") || ""}
          onChange={(e) => change("category", e.target.value)}
        >
          <option value="">All categories</option>
          {["Team work", "Open workshop", "Documentation", "Outreach"].map(
            (t) => (
              <option key={t}>{t}</option>
            ),
          )}
        </select>
      </label>
      <button onClick={() => period(today(), today())}>Today</button>
      <button
        onClick={() =>
          period(
            DateTime.now()
              .setZone(app.settings.timezone)
              .minus({
                days:
                  (DateTime.now().setZone(app.settings.timezone).weekday -
                    app.settings.weekStart +
                    7) %
                  7,
              })
              .toISODate()!,
            today(),
          )
        }
      >
        Week
      </button>
      <button
        onClick={() =>
          period(
            DateTime.now()
              .setZone(app.settings.timezone)
              .startOf("month")
              .toISODate()!,
            today(),
          )
        }
      >
        Month
      </button>
      <button
        onClick={() =>
          setParams({
            from: app.settings.seasonStart,
            to: today(),
            season: app.settings.season,
          })
        }
      >
        Season
      </button>
      {member && (
        <details className="advanced-filters">
          <summary>More filters</summary>
          <div className="advanced-filter-fields">
            <label>
              Member
              <select
                value={params.get("memberId") || ""}
                onChange={(e) => change("memberId", e.target.value)}
              >
                <option value="">All members</option>
                {Array.isArray(roster.data) &&
                  roster.data.map((m: any) => (
                    <option value={m.id} key={m.id}>
                      {fullName(m)}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Meeting
              <select
                value={params.get("meetingId") || ""}
                onChange={(e) => change("meetingId", e.target.value)}
              >
                <option value="">All meetings</option>
                {Array.isArray(schedule.data) &&
                  schedule.data.map((m: any) => (
                    <option value={m.id} key={m.id}>
                      {m.title} · {date(m.start_at, "MMM d")}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Season
              <input
                value={params.get("season") || ""}
                placeholder="All seasons"
                onChange={(e) => change("season", e.target.value)}
              />
            </label>
          </div>
        </details>
      )}
    </div>
  );
}
function Trend({ data }: { data: any[] }) {
  return (
    <div className="chart" role="img" aria-label="Completed team hours by date">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          barSize={17}
          margin={{ top: 15, right: 5, bottom: 0, left: -25 }}
        >
          <CartesianGrid stroke="#2c303a" vertical={false} />
          <XAxis
            dataKey="date"
            tickFormatter={(s) => DateTime.fromISO(s).toFormat("MMM d")}
            tick={{ fill: "#a9a9a9", fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            minTickGap={30}
          />
          <YAxis
            tick={{ fill: "#a9a9a9", fontSize: 11 }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            cursor={{ fill: "#2c303a" }}
            contentStyle={{
              background: "#1b1d23",
              border: "1px solid #2c303a",
              borderRadius: 8,
            }}
            formatter={(v: any) => [
              `${Number(v).toFixed(2)} hours`,
              "Recorded time",
            ]}
          />
          <Bar dataKey="hours" fill="#5ddb27" radius={[3, 3, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
function Dashboard() {
  const [params] = useSearchParams();
  const query = new URLSearchParams(params);
  if (!query.has("from")) {
    query.set("from", today());
    query.set("to", today());
  }
  const { data: d, error, loading } = useData(`/dashboard?${query}`, 20000);
  if (loading) return <Loading />;
  if (!d) return <ErrorBox message={error} />;
  const live = d.live.sessions.filter((s: any) => !s.stale),
    metrics = d.metrics;
  return (
    <>
      <PageHead
        eyebrow="Team workspace"
        title="Attendance overview"
        description="A little time, a lot of progress. Here’s where the team stands."
        action={
          <Link className="button primary" to="/admin/attendance">
            <Plus size={17} />
            Record attendance
          </Link>
        }
      />
      <div className="overview-banner">
        <div>
          <span className="live-dot" />
          <strong>The room, right now</strong>
          <span className="muted">
            {d.live.confirmedCount} members checked in
          </span>
        </div>
        <Link to="/admin/presence">
          View live presence <ArrowUpRight size={16} />
        </Link>
      </div>
      <ErrorBox message={error} />
      <Filters defaultToday />
      <div className="stats-grid">
        <Stat
          label="Currently present"
          value={d.live.confirmedCount}
          unit="members"
          detail={`${d.live.sessions.filter((s: any) => s.stale).length} uncertain sessions · live, all subteams`}
          icon={Users}
        />
        <Stat
          label="Unique attendees"
          value={metrics.uniqueParticipants}
          unit="members"
          detail="Distinct members in selected range"
          icon={UserRound}
        />
        <Stat
          label="Completed hours"
          value={hours(metrics.recordedSeconds)}
          unit="hrs"
          detail="Recorded time · selected range"
        />
        <Stat
          label="Needs review"
          value={d.reviewCount}
          unit="items"
          detail="Team-wide corrections and stale sessions"
          icon={ClipboardCheck}
        />
      </div>
      <div className="dashboard-grid">
        <Panel
          title="Team hours"
          action={
            <Link to="/admin/reports" className="text-link">
              Explore reports <ArrowUpRight size={15} />
            </Link>
          }
        >
          <div className="chart-summary">
            <strong>
              {hours(metrics.creditedSeconds)} <span>credited hours</span>
            </strong>
            <span className="legend">
              <i />
              Completed recorded time
            </span>
          </div>
          <Trend data={metrics.daily} />
          <details className="chart-data">
            <summary>View chart data</summary>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Recorded hours</th>
                    <th>Unique attendees</th>
                  </tr>
                </thead>
                <tbody>
                  {metrics.daily.map((r: any) => (
                    <tr key={r.date}>
                      <td>{r.date}</td>
                      <td>{r.hours.toFixed(2)}</td>
                      <td>{r.unique}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </Panel>
        <Panel title="In the room" action={<Badge green>Live</Badge>}>
          {live.length ? (
            <div className="people-list">
              {live.slice(0, 5).map((s: any) => (
                <div className="person-row" key={s.id}>
                  <Avatar name={fullName(s)} />
                  <div>
                    <strong>{fullName(s)}</strong>
                    <small>{s.subteams.join(", ") || "Team member"}</small>
                  </div>
                  <div className="person-time">
                    <strong>
                      <Clock since={s.start_at} />
                    </strong>
                    <small>since {date(s.start_at, "h:mm a")}</small>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <Empty>No confirmed sessions are open.</Empty>
          )}
          <Link to="/admin/presence" className="panel-bottom-link">
            View all {d.live.confirmedCount} members <ArrowRight size={16} />
          </Link>
        </Panel>
        <Panel
          title="Recent activity"
          action={
            <Link to="/admin/audit" className="text-link">
              View history <ArrowUpRight size={15} />
            </Link>
          }
        >
          <div className="activity-list">
            {d.activity.length ? (
              d.activity.slice(0, 5).map((a: any) => (
                <div className="activity-row" key={a.id}>
                  <span className="activity-icon">
                    <Check size={16} />
                  </span>
                  <div>
                    <strong>{a.operation.replaceAll("-", " ")}</strong>
                    <small>
                      {a.first_name
                        ? `${a.first_name} ${a.last_name}`
                        : "System"}{" "}
                      · {date(a.created_at, "MMM d, h:mm a")}
                    </small>
                  </div>
                  <Badge>Recorded</Badge>
                </div>
              ))
            ) : (
              <Empty>No activity yet.</Empty>
            )}
          </div>
        </Panel>
        <Panel
          title="Coming up"
          action={
            <Link to="/admin/calendar" className="text-link">
              Calendar <ArrowUpRight size={15} />
            </Link>
          }
        >
          {d.upcoming.length ? (
            d.upcoming.slice(0, 3).map((m: any) => (
              <div className="meeting-row" key={m.id}>
                <div className="date-tile">
                  <small>{date(m.start_at, "MMM")}</small>
                  <strong>{date(m.start_at, "dd")}</strong>
                </div>
                <div>
                  <strong>{m.title}</strong>
                  <small>
                    {date(m.start_at, "ccc, h:mm a")} –{" "}
                    {date(m.end_at, "h:mm a")}
                  </small>
                  <small>{m.room}</small>
                </div>
              </div>
            ))
          ) : (
            <Empty>No upcoming meetings.</Empty>
          )}
        </Panel>
      </div>
      <div className="secondary-stats">
        <span>
          <Activity size={16} />
          <strong>{d.weekUnique}</strong> unique attendees this week
        </span>
        <span>
          <Clock3 size={16} />
          <strong>
            {hours(
              live.reduce(
                (n: number, s: any) =>
                  n + (Date.now() - +new Date(s.start_at)) / 1000,
                0,
              ),
            )}{" "}
            hrs
          </strong>{" "}
          live elapsed · uncredited
        </span>
        <span className="muted">Updated {date(d.live.asOf, "h:mm:ss a")}</span>
      </div>
    </>
  );
}

function Tap() {
  const app = useApp(),
    { data: d, error, loading, reload } = useData("/me", 20000);
  const [receipt, setReceipt] = useState<any>(null),
    [failure, setFailure] = useState(""),
    [busy, setBusy] = useState(false),
    [meeting, setMeeting] = useState(""),
    [category, setCategory] = useState("Team work"),
    [note, setNote] = useState(""),
    [code, setCode] = useState("");
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    if (d?.lastReceipt && !receipt) setReceipt(d.lastReceipt);
  }, [d?.lastReceipt, receipt]);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  async function attend() {
    if (!d) return;
    setBusy(true);
    setFailure("");
    const action = d.open ? "check-out" : "check-in";
    const storageKey = `radicubs-pending:${app.user.id}`;
    let pending: any;
    try {
      pending = JSON.parse(sessionStorage.getItem(storageKey) || "null");
    } catch {
      /* discard unreadable pending request */
    }
    if (!pending)
      pending = {
        action,
        key: crypto.randomUUID(),
        body: {
          ...(d.open ? { sessionId: d.open.id, version: d.open.version } : {}),
          meetingId: meeting || undefined,
          category,
          note,
          roomCode: code || undefined,
        },
      };
    sessionStorage.setItem(storageKey, JSON.stringify(pending));
    try {
      const r = await api(
        `/attendance/${pending.action}`,
        pending.body,
        pending.key,
      );
      setReceipt(r);
      sessionStorage.removeItem(storageKey);
      await reload();
    } catch (e) {
      setFailure((e as Error).message);
      if (e instanceof ApiError && e.status > 0 && e.status < 500)
        sessionStorage.removeItem(storageKey);
    } finally {
      setBusy(false);
    }
  }
  if (loading) return <Loading />;
  if (!d) return <ErrorBox message={error} />;
  const eligible = d.meetings.filter(
    (m: any) =>
      +new Date(m.start_at) <= Date.now() && +new Date(m.end_at) > Date.now(),
  );
  return (
    <div className="member-width">
      <PageHead
        eyebrow="Shared entry link"
        title="Your time starts here"
        description={`${date(d.now, "cccc, MMMM d")} · ${app.settings.timezone}`}
      />
      <div className="tap-identity">
        <Avatar name={fullName(app.user)} />
        <div>
          <small>Signed in as</small>
          <strong>{fullName(app.user)}</strong>
        </div>
        <Link to="/me/profile">Switch account</Link>
      </div>
      {app.user.approval !== "approved" && (
        <ErrorBox message="Your account is awaiting approval. Ask an administrator before recording attendance." />
      )}
      <Panel className="tap-panel">
        <div className="tap-status">
          <span
            className={`status-icon ${d.open && !d.open.stale ? "active" : ""}`}
          >
            <Clock3 size={32} />
          </span>
          <Badge green={!!d.open && !d.open.stale}>
            {d.open?.stale
              ? "Needs review"
              : d.open
                ? "Checked in"
                : "Not checked in"}
          </Badge>
        </div>
        <h2>
          {d.open?.stale
            ? "Let’s resolve your last visit."
            : d.open
              ? "You’re part of the build."
              : "Ready to get to work?"}
        </h2>
        <p className="muted">
          {d.open
            ? `Checked in ${date(d.open.start_at)}.`
            : "Confirm your arrival with one tap."}
        </p>
        {d.open && !d.open.stale && (
          <div className="live-timer">
            <Clock since={d.open.start_at} />
            <small>Live elapsed · not yet credited</small>
          </div>
        )}
        {d.open?.stale ? (
          <>
            <p>
              This open session is older than {app.settings.reviewHours} hours.
              It has not been credited. Send staff your actual checkout time.
            </p>
            <Link className="button primary wide" to="/me/history">
              Request a correction <ArrowRight size={18} />
            </Link>
          </>
        ) : (
          <>
            {!d.open && eligible.length > 1 && (
              <label className="field">
                Meeting
                <select
                  value={meeting}
                  onChange={(e) => setMeeting(e.target.value)}
                >
                  <option value="">Choose a meeting</option>
                  {eligible.map((m: any) => (
                    <option key={m.id} value={m.id}>
                      {m.title}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {eligible.length === 1 && (
              <p className="meeting-label">
                <CalendarDays size={17} />
                {eligible[0].title}
              </p>
            )}
            {!d.open && (
              <details className="optional-work">
                <summary>Add work category or note</summary>
                <label className="field">
                  Category
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                  >
                    {[
                      "Team work",
                      "Open workshop",
                      "Documentation",
                      "Outreach",
                    ].map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  Work note
                  <input
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    maxLength={2000}
                  />
                </label>
              </details>
            )}
            {app.settings.roomCodeRequired && (
              <label className="field">
                Current room code
                <input
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  inputMode="numeric"
                  maxLength={6}
                />
              </label>
            )}
            <button
              className="primary check-button"
              disabled={
                busy ||
                !online ||
                app.user.approval !== "approved" ||
                (!d.open && eligible.length > 1 && !meeting)
              }
              onClick={attend}
            >
              {busy ? "Confirming…" : d.open ? "Check out" : "Check in"}
              <ArrowRight size={22} />
            </button>
            <p className="fine">Recorded only after server confirmation.</p>
          </>
        )}
        <ErrorBox
          message={
            !online
              ? "Not recorded — reconnect and try again."
              : failure || error
          }
        />
      </Panel>
      {receipt && (
        <div className="receipt" role="status">
          <CheckCircle2 />
          <div>
            <strong>
              {receipt.action === "check-in"
                ? "Check-in confirmed"
                : "Check-out confirmed"}
            </strong>
            <p>
              {receipt.memberName} · {date(receipt.at)} ·{" "}
              {app.settings.timezone}
            </p>
            <p>
              {receipt.action === "check-out"
                ? `${duration(receipt.seconds)} completed. You are checked out.`
                : "You are checked in."}
            </p>
            {receipt.session.meeting_id && (
              <p>
                Meeting:{" "}
                {d.meetings.find(
                  (m: any) => m.id === receipt.session.meeting_id,
                )?.title || "Recorded meeting"}
              </p>
            )}
          </div>
        </div>
      )}
      <div className="stats-grid three">
        <Stat
          label="Completed today"
          value={hours(d.totals.today)}
          unit="hrs"
        />
        <Stat label="This week" value={hours(d.totals.week)} unit="hrs" />
        <Stat label="This season" value={hours(d.totals.season)} unit="hrs" />
      </div>
      <Link className="text-link" to="/me/history">
        View attendance history <ArrowRight size={16} />
      </Link>
      <p className="fine">
        The shared link identifies your account. It does not verify your
        physical location. NFC may open a different browser with a separate
        login.
      </p>
    </div>
  );
}
function MemberHome() {
  const app = useApp(),
    { data: d, loading, error } = useData("/me", 30000);
  if (loading) return <Loading />;
  if (!d) return <ErrorBox message={error} />;
  return (
    <>
      <PageHead
        eyebrow="My attendance"
        title={`Hi, ${app.user.preferred_name || app.user.first_name}`}
        description="Your time, your next meeting, and the work ahead."
        action={
          <Link className="button primary" to="/tap/room">
            {d.open ? "Open check-out" : "Check in"}
            <ArrowRight size={16} />
          </Link>
        }
      />
      <div className="stats-grid three">
        <Stat
          label="Completed today"
          value={hours(d.totals.today)}
          unit="hrs"
        />
        <Stat label="This week" value={hours(d.totals.week)} unit="hrs" />
        <Stat label="This season" value={hours(d.totals.season)} unit="hrs" />
      </div>
      {d.open && (
        <div className="overview-banner">
          <strong>
            {d.open.stale
              ? "Your session needs review"
              : "Currently checked in"}
          </strong>
          <span>
            {d.open.stale ? (
              "Request a correction from your history."
            ) : (
              <>
                <Clock since={d.open.start_at} /> live elapsed · uncredited
              </>
            )}
          </span>
        </div>
      )}
      <div className="dashboard-grid">
        <Panel title="Your goals">
          {d.goals.map((g: any) => (
            <Goal key={g.id} goal={g} />
          ))}
          {!d.goals.length && <Empty>No goals have been assigned yet.</Empty>}
        </Panel>
        <Panel title="Next meetings">
          {d.meetings.slice(0, 3).map((m: any) => (
            <div className="meeting-row" key={m.id}>
              <div className="date-tile">
                <small>{date(m.start_at, "MMM")}</small>
                <strong>{date(m.start_at, "dd")}</strong>
              </div>
              <div>
                <strong>{m.title}</strong>
                <small>
                  {date(m.start_at)} · {m.room}
                </small>
              </div>
            </div>
          ))}
          <Link className="panel-bottom-link" to="/calendar">
            Open calendar <ArrowRight size={16} />
          </Link>
        </Panel>
        <Panel title="Correction requests">
          {d.requests.length ? (
            d.requests.map((r: any) => (
              <div className="simple-row" key={r.id}>
                <span>
                  {r.reason}
                  <small>{r.response || date(r.created_at)}</small>
                </span>
                <Badge green={r.state === "approved"}>{r.state}</Badge>
              </div>
            ))
          ) : (
            <Empty>No correction requests.</Empty>
          )}
        </Panel>
        <Panel title="Notifications">
          {d.notifications.length ? (
            d.notifications.map((n: any) => (
              <div className="simple-row" key={n.id}>
                <span>
                  <strong>{n.title}</strong>
                  <small>{n.body}</small>
                </span>
                {!n.read_at && n.member_id && (
                  <button
                    onClick={async () => {
                      await api(`/notifications/${n.id}/read`, {});
                      location.reload();
                    }}
                  >
                    Mark read
                  </button>
                )}
              </div>
            ))
          ) : (
            <Empty>You’re all caught up.</Empty>
          )}
        </Panel>
      </div>
      <RecentSessions />
    </>
  );
}
function RecentSessions() {
  const d = useData(
    `/history?from=${DateTime.now().minus({ days: 14 }).toISODate()}&to=${today()}`,
  );
  return (
    <Panel
      title="Recent sessions"
      action={
        <Link className="text-link" to="/me/history">
          All history <ArrowUpRight size={15} />
        </Link>
      }
    >
      {d.data?.rows.slice(0, 5).map((s: any) => (
        <div className="simple-row" key={s.id}>
          <span>
            {date(s.start_at)}
            <small>
              {s.category} · {s.state}
            </small>
          </span>
          <strong>
            {s.end_at
              ? duration((+new Date(s.end_at) - +new Date(s.start_at)) / 1000)
              : "Open"}
          </strong>
        </div>
      ))}
      {d.data && !d.data.rows.length && <Empty>No recent sessions.</Empty>}
    </Panel>
  );
}
function Goal({ goal: g }: { goal: any }) {
  const target = Number(g.target_hours),
    current = g.creditedHours;
  return (
    <div className="goal">
      <div>
        <strong>{g.title}</strong>
        <span>
          {current.toFixed(1)} / {target} hrs
        </span>
      </div>
      <progress value={current} max={target} />
      <small>
        {Math.max(0, target - current).toFixed(1)} hours remaining · due{" "}
        {date(g.end_at, "MMM d, yyyy")} · threshold {g.threshold}%
      </small>
    </div>
  );
}

function AttendanceTable({ own = false }: { own?: boolean }) {
  const app = useApp(),
    [params, setParams] = useSearchParams(),
    d = useData(
      `/history?${params}${own ? `&memberId=${app.user.member_id}` : ""}`,
    );
  const [form, setForm] = useState<any>(null),
    [detail, setDetail] = useState<any>(null),
    [selected, setSelected] = useState<string[]>([]),
    [bulkError, setBulkError] = useState("");
  const members = useData(own ? "/bootstrap" : "/members");
  const isAdmin = app.user.role === "admin";
  const memberOptions = (Array.isArray(members.data) ? members.data : []).map(
    (m: any) => ({ value: m.id, label: `${fullName(m)} · ${m.member_code}` }),
  );
  const fields: Field[] = [
    ...(!own
      ? [{ name: "memberId", label: "Member", options: memberOptions }]
      : []),
    {
      name: "startAt",
      label: `Check-in · ${activeZone}`,
      hint: "YYYY-MM-DDTHH:mm. For a daylight-saving overlap include -05:00 or -06:00.",
    },
    { name: "endAt", label: `Check-out · ${activeZone}` },
    { name: "category", label: "Category" },
    ...(!own
      ? [
          {
            name: "creditedSeconds",
            label: "Approved credit in seconds",
            type: "number",
            required: false,
            hint: "Empty uses actual duration; standalone adjustments preserve recorded time.",
          },
        ]
      : []),
    reasonField,
  ];
  async function showDetail(s: any) {
    setDetail(await api(`/sessions/${s.id}`));
  }
  function openCorrection(s?: any) {
    setForm({
      sessionId: s?.id,
      version: s?.version,
      memberId: s?.member_id,
      startAt: localInput(s?.start_at),
      endAt: localInput(s?.end_at),
      category: s?.category || "Team work",
      creditedSeconds: s?.credited_seconds ?? "",
      mode: own ? "request" : s ? "edit" : "create",
      state: s?.state,
    });
  }
  async function save(b: any, key: string) {
    if (!own && b.creditedSeconds === "") b.creditedSeconds = null;
    const out = await api(
      own
        ? "/corrections"
        : b.mode === "create"
          ? "/admin/attendance"
          : `/admin/attendance/${b.sessionId}`,
      own
        ? {
            sessionId: b.sessionId,
            startAt: b.startAt,
            endAt: b.endAt,
            category: b.category,
            reason: b.reason,
          }
        : {
            ...b,
            creditedSeconds:
              b.creditedSeconds === undefined || b.creditedSeconds === null
                ? b.creditedSeconds
                : Number(b.creditedSeconds),
          },
      key,
    );
    await d.reload();
    return out;
  }
  async function bulk(action: string) {
    const why = prompt(
      `Reason to ${action} ${selected.length} selected sessions (kept in audit):`,
    );
    if (!why) return;
    try {
      const items = d.data.rows
        .filter((s: any) => selected.includes(s.id))
        .map((s: any) => ({
          id: s.id,
          version: s.version,
          action,
          startAt: s.start_at,
          endAt: s.end_at,
          reason: why,
        }));
      const result = await api("/admin/attendance/actions/bulk", { items });
      const failed = result.filter((r: any) => !r.ok);
      setBulkError(
        failed.length ? failed.map((r: any) => r.error).join("; ") : "",
      );
      setSelected([]);
      await d.reload();
    } catch (e) {
      setBulkError((e as Error).message);
    }
  }
  return (
    <>
      <PageHead
        eyebrow={own ? "My records" : "Attendance management"}
        title={own ? "Your attendance" : "Attendance records"}
        description={
          own
            ? "Every recorded visit, credited hour, and correction."
            : "Review sessions, resolve forgotten checkouts, and keep the record accurate."
        }
        action={
          <button className="primary" onClick={() => openCorrection()}>
            <Plus size={16} />
            {own ? "Request missing time" : "Add session"}
          </button>
        }
      />
      <Filters member={!own} />
      <ErrorBox message={d.error || bulkError} />
      {!own && (
        <div className="table-toolbar">
          <span>
            {d.data?.count || 0} sessions · completed and review records
          </span>
          <a className="button" href={`/api/exports/attendance?${params}`}>
            <Download size={16} />
            Export CSV
          </a>
        </div>
      )}
      {selected.length > 0 && isAdmin && (
        <div className="overview-banner">
          <span>{selected.length} selected</span>
          <button onClick={() => bulk("void")}>Void selected</button>
          <button onClick={() => bulk("restore")}>Restore selected</button>
        </div>
      )}
      <Panel>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                {!own && isAdmin && <th>Select</th>}
                {!own && <th>Member</th>}
                <th>Date & check-in</th>
                <th>Check-out</th>
                <th>Recorded</th>
                <th>Credited</th>
                <th>Category / meeting</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {d.data?.rows.map((s: any) => (
                <tr key={s.id}>
                  {!own && isAdmin && (
                    <td>
                      <input
                        aria-label={`Select session ${s.id}`}
                        type="checkbox"
                        checked={selected.includes(s.id)}
                        onChange={(e) =>
                          setSelected(
                            e.target.checked
                              ? [...selected, s.id]
                              : selected.filter((x) => x !== s.id),
                          )
                        }
                      />
                    </td>
                  )}
                  {!own && (
                    <td>
                      <div className="table-person">
                        <Avatar name={fullName(s)} small />
                        <span>
                          <strong>{fullName(s)}</strong>
                          <small>{s.member_code}</small>
                        </span>
                      </div>
                    </td>
                  )}
                  <td>
                    <strong>{date(s.start_at, "MMM d, yyyy")}</strong>
                    <small>{date(s.start_at, "h:mm a")}</small>
                  </td>
                  <td>
                    {s.end_at ? date(s.end_at, "MMM d, h:mm a") : "— open"}
                  </td>
                  <td className="mono">
                    {s.end_at
                      ? duration(
                          (+new Date(s.end_at) - +new Date(s.start_at)) / 1000,
                        )
                      : "Uncredited"}
                  </td>
                  <td className="mono">
                    {s.end_at && s.state === "active"
                      ? `${hours(s.credited_seconds ?? (+new Date(s.end_at) - +new Date(s.start_at)) / 1000)} hrs`
                      : "0 hrs"}
                  </td>
                  <td>
                    {s.category}
                    <small>
                      {s.meeting_title || "Unscheduled"} · {s.source}
                    </small>
                  </td>
                  <td>
                    <Badge green={s.state === "active" && !!s.end_at}>
                      {s.state === "void"
                        ? "Voided"
                        : s.state === "review"
                          ? "Needs review"
                          : s.end_at
                            ? "Completed"
                            : "Open"}
                    </Badge>
                    {s.version > 1 && <small>Corrected · v{s.version}</small>}
                  </td>
                  <td>
                    <div className="row-actions">
                      <button onClick={() => showDetail(s)}>Details</button>
                      <button onClick={() => openCorrection(s)}>
                        {own ? "Request edit" : "Edit"}
                      </button>
                      {isAdmin && !own && (
                        <button
                          onClick={() =>
                            setForm({
                              ...s,
                              sessionId: s.id,
                              mode: "void",
                              action: s.state === "void" ? "restore" : "void",
                              startAt: s.start_at,
                              endAt: s.end_at,
                            })
                          }
                        >
                          {s.state === "void" ? "Restore" : "Void"}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {d.loading && <Loading />}
        {d.data && !d.data.rows.length && (
          <Empty>No sessions match these dates.</Empty>
        )}
        <div className="pagination">
          <span>{d.data?.count || 0} records · 30 per page</span>
          <button
            aria-label="Previous page"
            disabled={(d.data?.page || 1) <= 1}
            onClick={() => {
              const p = new URLSearchParams(params);
              p.set("page", String(d.data.page - 1));
              setParams(p);
            }}
          >
            <ChevronLeft size={16} />
          </button>
          <span>Page {d.data?.page || 1}</span>
          <button
            aria-label="Next page"
            disabled={(d.data?.page || 1) * 30 >= (d.data?.count || 0)}
            onClick={() => {
              const p = new URLSearchParams(params);
              p.set("page", String(d.data.page + 1));
              setParams(p);
            }}
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </Panel>
      {form && (
        <ActionForm
          title={
            form.mode === "void"
              ? `${form.action === "void" ? "Void" : "Restore"} attendance session`
              : own
                ? "Request an attendance correction"
                : form.mode === "create"
                  ? "Add a historical session"
                  : "Correct attendance session"
          }
          initial={form}
          fields={form.mode === "void" ? [reasonField] : fields}
          onClose={() => setForm(null)}
          submit={
            form.mode === "void"
              ? "Confirm change"
              : own
                ? "Submit for review"
                : "Save session"
          }
          onSubmit={save}
          description={
            form.mode === "void"
              ? "This changes counted hours. Original events and audit history remain intact."
              : own
                ? "Staff will review your proposed times before they affect credited hours."
                : undefined
          }
        />
      )}{" "}
      {detail && (
        <SessionDetails data={detail} onClose={() => setDetail(null)} />
      )}
    </>
  );
}

function SessionDetails({ data, onClose }: { data: any; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const s = data.session;
  return (
    <dialog ref={ref} onCancel={onClose}>
      <div className="dialog-head">
        <h2>Session detail</h2>
        <button
          className="icon-button"
          aria-label="Close session details"
          onClick={onClose}
        >
          <X />
        </button>
      </div>
      <dl className="profile-dl">
        <dt>Check-in</dt>
        <dd>{date(s.start_at)}</dd>
        <dt>Check-out</dt>
        <dd>{s.end_at ? date(s.end_at) : "Open · uncredited"}</dd>
        <dt>Category</dt>
        <dd>{s.category}</dd>
        <dt>Source</dt>
        <dd>{s.source}</dd>
        <dt>Status</dt>
        <dd>
          {s.state} · version {s.version}
        </dd>
        <dt>Original check-in</dt>
        <dd>
          {s.original.start_at ? date(s.original.start_at) : "Unavailable"}
        </dd>
        <dt>Original check-out</dt>
        <dd>
          {s.original.end_at ? date(s.original.end_at) : "Originally open"}
        </dd>
      </dl>
      <h3>Recorded changes</h3>
      {data.changes.length ? (
        data.changes.map((c: any, i: number) => (
          <div className="review-item" key={i}>
            <strong>{c.operation}</strong>
            <p>{c.reason}</p>
            <small>{date(c.created_at)}</small>
            <details>
              <summary>Before / after values</summary>
              <pre className="json-detail">
                {JSON.stringify(
                  { before: c.before_value, after: c.after_value },
                  null,
                  2,
                )}
              </pre>
            </details>
          </div>
        ))
      ) : (
        <p className="muted">No staff changes recorded.</p>
      )}
      <button onClick={onClose}>Close details</button>
    </dialog>
  );
}
function Presence() {
  const d = useData("/presence", 15000),
    m = useData("/members");
  const [search, setSearch] = useState(""),
    [form, setForm] = useState<any>(null);
  return (
    <>
      <PageHead
        eyebrow="Live room status"
        title="Who’s in the room"
        description="Open sessions update every 15 seconds. Stale sessions are uncertain."
        action={
          <button className="primary" onClick={() => setForm({ mode: "in" })}>
            <Plus size={16} />
            Manual check-in
          </button>
        }
      />
      <ErrorBox message={d.error} />
      <div className="stats-grid three">
        <Stat
          label="Confirmed present"
          value={d.data?.confirmedCount || 0}
          unit="members"
          icon={Users}
        />
        <Stat
          label="Needs review"
          value={d.data?.sessions.filter((s: any) => s.stale).length || 0}
          unit="sessions"
          icon={AlertTriangle}
        />
        <Stat
          label="As of"
          value={d.data ? date(d.data.asOf, "h:mm a") : "—"}
          detail="Polling pauses while the tab is hidden"
          icon={RefreshCw}
        />
      </div>
      <label className="search">
        <Search size={18} />
        <input
          placeholder="Search present members"
          aria-label="Search present members"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </label>
      <Panel>
        {d.data?.sessions
          .filter((s: any) =>
            fullName(s).toLowerCase().includes(search.toLowerCase()),
          )
          .map((s: any) => (
            <div className="person-row presence-row" key={s.id}>
              <Avatar name={fullName(s)} />
              <div>
                <strong>{fullName(s)}</strong>
                <small>
                  {s.subteams.join(", ")} · arrived {date(s.start_at)}
                </small>
              </div>
              <div className="person-time">
                <strong>
                  {s.stale ? "Uncertain" : <Clock since={s.start_at} />}
                </strong>
                <small>{s.meeting_title || "Unscheduled work"}</small>
              </div>
              <button
                onClick={() =>
                  setForm({
                    ...s,
                    mode: s.stale ? "resolve" : "out",
                    sessionId: s.id,
                    memberId: s.member_id,
                    endAt: localInput(new Date().toISOString()),
                    startAt: s.start_at,
                  })
                }
              >
                {s.stale ? "Resolve session" : "Check out"}
              </button>
            </div>
          ))}
        {d.data && !d.data.sessions.length && <Empty>The room is empty.</Empty>}
      </Panel>
      {form && (
        <ActionForm
          title={
            form.mode === "in"
              ? "Manual member check-in"
              : form.mode === "resolve"
                ? "Resolve forgotten checkout"
                : "Manual checkout"
          }
          initial={form}
          fields={[
            ...(form.mode === "in"
              ? [
                  {
                    name: "memberId",
                    label: "Member",
                    options: (m.data || [])
                      .filter((m: any) => m.active)
                      .map((m: any) => ({ value: m.id, label: fullName(m) })),
                  },
                ]
              : []),
            ...(form.mode === "resolve"
              ? [
                  {
                    name: "endAt",
                    label: `Reviewed actual checkout · ${activeZone}`,
                  },
                ]
              : []),
            reasonField,
          ]}
          onClose={() => setForm(null)}
          onSubmit={async (b, key) => {
            const result = await api(
              form.mode === "resolve"
                ? `/admin/attendance/${form.id}`
                : `/attendance/${form.mode === "in" ? "check-in" : "check-out"}`,
              b,
              key,
            );
            await d.reload();
            return result;
          }}
        />
      )}
    </>
  );
}

function Members() {
  const app = useApp(),
    d = useData("/members"),
    [search, setSearch] = useState(""),
    [team, setTeam] = useState(""),
    [form, setForm] = useState<any>(null),
    [profile, setProfile] = useState<any>(null),
    [selected, setSelected] = useState<string[]>([]);
  const isAdmin = app.user.role === "admin";
  const fields: Field[] = [
    { name: "memberCode", label: "Member ID" },
    { name: "firstName", label: "First name" },
    { name: "lastName", label: "Last name" },
    { name: "preferredName", label: "Preferred name", required: false },
    { name: "email", label: "Approved email", type: "email", required: false },
    {
      name: "kind",
      label: "Member type",
      options: [
        { value: "student", label: "Student" },
        { value: "mentor", label: "Mentor" },
      ],
    },
    {
      name: "graduationYear",
      label: "Graduation year",
      type: "number",
      required: false,
    },
    {
      name: "subteamsText",
      label: "Subteams",
      hint: "Separate subteams with semicolons.",
      required: false,
    },
    { name: "season", label: "Season", default: app.settings.season },
    {
      name: "approval",
      label: "Approval",
      options: [
        { value: "approved", label: "Approved" },
        { value: "pending", label: "Pending" },
      ],
    },
    { name: "active", label: "Active member", type: "checkbox", default: true },
    reasonField,
  ];
  const edit = (m?: any) =>
    setForm({
      mode: "member",
      id: m?.id,
      version: m?.version,
      memberCode: m?.member_code,
      firstName: m?.first_name,
      lastName: m?.last_name,
      preferredName: m?.preferred_name,
      email: m?.email || "",
      kind: m?.kind || "student",
      graduationYear: m?.graduation_year,
      subteamsText: m?.subteams?.join("; "),
      season: m?.season || app.settings.season,
      approval: m?.approval || "approved",
      active: m?.active ?? true,
    });
  async function submit(b: any, key: string) {
    let out;
    if (b.mode === "member")
      out = await api(
        b.id ? `/members/${b.id}` : "/members",
        {
          ...b,
          graduationYear: b.graduationYear || null,
          subteams: b.subteamsText
            .split(";")
            .map((s: string) => s.trim())
            .filter(Boolean),
        },
        key,
      );
    else if (b.mode === "role")
      out = await api(`/staff/${b.userId}/role`, b, key);
    else if (b.mode === "bulk")
      out = await api(
        "/members/actions/bulk-subteams",
        {
          ids: selected,
          subteams: b.subteamsText
            .split(";")
            .map((s: string) => s.trim())
            .filter(Boolean),
          reason: b.reason,
        },
        key,
      );
    else out = await api(`/members/${b.id}/invite`, b, key);
    await d.reload();
    return out;
  }
  const visible = (d.data || []).filter(
    (m: any) =>
      (fullName(m) + " " + m.member_code)
        .toLowerCase()
        .includes(search.toLowerCase()) &&
      (!team || m.subteams.includes(team)),
  );
  return (
    <>
      <PageHead
        eyebrow="People & access"
        title="Team members"
        description="Approved identities, subteams, and season participation."
        action={
          isAdmin && (
            <button className="primary" onClick={() => edit()}>
              <Plus size={16} />
              Add member
            </button>
          )
        }
      />
      <div className="table-toolbar">
        <label className="search">
          <Search size={18} />
          <input
            aria-label="Search members"
            placeholder="Search name or member ID"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <label>
          Subteam
          <select value={team} onChange={(e) => setTeam(e.target.value)}>
            <option value="">All subteams</option>
            {app.settings.subteams.map((t: string) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        {isAdmin && (
          <a className="button" href="/api/exports/roster">
            <Download size={16} />
            Export roster
          </a>
        )}
      </div>
      {selected.length > 0 && isAdmin && (
        <button onClick={() => setForm({ mode: "bulk" })}>
          Assign subteams to {selected.length} selected
        </button>
      )}
      <ErrorBox message={d.error} />
      <Panel>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                {isAdmin && <th>Select</th>}
                <th>Member</th>
                <th>Subteams</th>
                <th>Type</th>
                <th>Account</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((m: any) => (
                <tr key={m.id}>
                  {isAdmin && (
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`Select ${fullName(m)}`}
                        checked={selected.includes(m.id)}
                        onChange={(e) =>
                          setSelected(
                            e.target.checked
                              ? [...selected, m.id]
                              : selected.filter((s) => s !== m.id),
                          )
                        }
                      />
                    </td>
                  )}
                  <td>
                    <div className="table-person">
                      <Avatar name={fullName(m)} small />
                      <span>
                        <strong>{fullName(m)}</strong>
                        <small>
                          {m.member_code} · {m.email || "No email"}
                        </small>
                      </span>
                    </div>
                  </td>
                  <td>{m.subteams.join(", ") || "Unassigned"}</td>
                  <td>{m.kind}</td>
                  <td>
                    {m.role ||
                      (Number(m.active_invitations) ? "Invited" : "No account")}
                    {m.username && <small>User ID: {m.username}</small>}
                  </td>
                  <td>
                    <Badge green={m.active && m.approval === "approved"}>
                      {!m.active
                        ? "Archived"
                        : m.approval === "pending"
                          ? "Pending"
                          : "Active"}
                    </Badge>
                  </td>
                  <td>
                    <div className="row-actions">
                      <button
                        onClick={async () =>
                          setProfile(await api(`/members/${m.id}`))
                        }
                      >
                        View
                      </button>
                      {isAdmin && (
                        <>
                          <button onClick={() => edit(m)}>Edit</button>
                          <button
                            onClick={() =>
                              setForm({
                                mode: "invite",
                                id: m.id,
                                purpose: m.user_id ? "recovery" : "invite",
                              })
                            }
                          >
                            {m.user_id ? "Recovery" : "Invite"}
                          </button>
                          {m.user_id && (
                            <button
                              onClick={() =>
                                setForm({
                                  mode: "role",
                                  userId: m.user_id,
                                  role: m.role,
                                })
                              }
                            >
                              Role
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!visible.length && <Empty>No members match this search.</Empty>}
        <div className="pagination">
          {visible.length} members · archive preserves attendance history
        </div>
      </Panel>
      {form && (
        <ActionForm
          title={
            form.mode === "member"
              ? form.id
                ? "Edit member"
                : "Add approved member"
              : form.mode === "role"
                ? "Manage staff access"
                : form.mode === "bulk"
                  ? "Assign subteams"
                  : "Issue invitation / recovery link"
          }
          initial={form}
          fields={
            form.mode === "member"
              ? fields
              : form.mode === "role"
                ? [
                    {
                      name: "role",
                      label: "Access role",
                      options: [
                        { value: "member", label: "Member" },
                        { value: "staff", label: "Staff / mentor" },
                        { value: "admin", label: "Administrator" },
                      ],
                    },
                    reasonField,
                  ]
                : form.mode === "bulk"
                  ? [
                      {
                        name: "subteamsText",
                        label: "Subteams separated by semicolons",
                      },
                      reasonField,
                    ]
                  : [
                      {
                        name: "purpose",
                        label: "Link purpose",
                        options: [
                          { value: "invite", label: "New account invitation" },
                          {
                            value: "recovery",
                            label: "Reset existing account password",
                          },
                        ],
                      },
                      reasonField,
                    ]
          }
          onClose={() => setForm(null)}
          onSubmit={submit}
        />
      )}{" "}
      {profile && (
        <div className="detail-drawer">
          <button
            className="icon-button"
            aria-label="Close member details"
            onClick={() => setProfile(null)}
          >
            <X />
          </button>
          <h2>{fullName(profile.member)}</h2>
          <p>
            {profile.member.member_code} · {profile.member.approval} ·{" "}
            {profile.member.role || "No account"}
          </p>
          <div className="stats-grid three">
            <Stat
              label="Recorded"
              value={hours(profile.totals.recordedSeconds)}
              unit="hrs"
            />
            <Stat
              label="Credited"
              value={hours(profile.totals.creditedSeconds)}
              unit="hrs"
            />
            <Stat label="Visits" value={profile.totals.sessionCount} />
          </div>
          <Link
            to={`/admin/attendance?memberId=${profile.member.id}&from=${app.settings.seasonStart}&to=${today()}`}
            className="button"
          >
            View attendance history
          </Link>
          <h3>Goals</h3>
          {profile.goals.map((g: any) => (
            <Goal key={g.id} goal={g} />
          ))}
          <h3>Correction requests</h3>
          {profile.requests.map((r: any) => (
            <p key={r.id}>
              {r.state} · {r.reason}
            </p>
          ))}
          <h3>Audit trail</h3>
          {profile.audit.map((a: any) => (
            <p key={a.id}>
              {a.operation} · {date(a.created_at)}
              <small>{a.reason}</small>
            </p>
          ))}
        </div>
      )}
    </>
  );
}

function Calendar({ adminMode = false }: { adminMode?: boolean }) {
  const app = useApp(),
    [cursor, setCursor] = useState(
      DateTime.now().setZone(app.settings.timezone).startOf("month"),
    ),
    [view, setView] = useState("month"),
    [form, setForm] = useState<any>(null),
    [selected, setSelected] = useState<any>(null),
    [error, setError] = useState("");
  const from =
      view === "week"
        ? cursor.startOf("week")
        : view === "day"
          ? cursor.startOf("day")
          : cursor.startOf("month").startOf("week"),
    to =
      view === "week"
        ? from.plus({ days: 6 })
        : view === "day"
          ? from
          : cursor.endOf("month").endOf("week");
  const query = `from=${from.toISODate()}&to=${to.toISODate()}`,
    d = useData(`/calendar?${query}`);
  const days = [];
  for (let day = from; day <= to; day = day.plus({ days: 1 })) days.push(day);
  const fields: Field[] = [
    { name: "title", label: "Meeting title" },
    {
      name: "startAt",
      label: `Start · ${activeZone}`,
      type: "datetime-local",
    },
    { name: "endAt", label: `End · ${activeZone}`, type: "datetime-local" },
    { name: "room", label: "Room", default: "Robotics room" },
    { name: "category", label: "Work category", default: "Team work" },
    {
      name: "subteamsText",
      label: "Audience subteams · semicolon separated",
      required: false,
    },
    {
      name: "capacity",
      label: "Optional RSVP capacity",
      type: "number",
      required: false,
    },
    {
      name: "required",
      label: "Required for the explicit audience",
      type: "checkbox",
    },
    {
      name: "notes",
      label: "Member-visible notes",
      type: "textarea",
      required: false,
    },
    {
      name: "weekdaysText",
      label: "Repeat weekly on ISO weekdays",
      hint: "1 = Monday … 7 = Sunday. For example: 2,4. Leave blank for one meeting.",
      required: false,
    },
    { name: "until", label: "Repeat through", type: "date", required: false },
    {
      name: "holidaysText",
      label: "Skip holiday dates",
      hint: "Comma-separated YYYY-MM-DD values.",
      required: false,
    },
    reasonField,
  ];
  async function rsvp(m: any, response: string) {
    try {
      await api(`/meetings/${m.id}/rsvp`, { response });
      await d.reload();
      setSelected(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <>
      <PageHead
        eyebrow="Schedule & plans"
        title="Team calendar"
        description="Meeting plans and RSVPs stay separate from recorded attendance."
        action={
          adminMode &&
          app.user.role === "admin" && (
            <button
              className="primary"
              onClick={() => setForm({ mode: "create" })}
            >
              <Plus size={16} />
              Create meeting
            </button>
          )
        }
      />
      <div className="calendar-toolbar">
        <div className="calendar-nav">
          <button
            aria-label="Previous period"
            onClick={() =>
              setCursor(
                cursor.minus(
                  view === "week"
                    ? { weeks: 1 }
                    : view === "day"
                      ? { days: 1 }
                      : { months: 1 },
                ),
              )
            }
          >
            <ChevronLeft size={17} />
          </button>
          <h2>
            {cursor.toFormat(view === "day" ? "MMMM d, yyyy" : "MMMM yyyy")}
          </h2>
          <button
            aria-label="Next period"
            onClick={() =>
              setCursor(
                cursor.plus(
                  view === "week"
                    ? { weeks: 1 }
                    : view === "day"
                      ? { days: 1 }
                      : { months: 1 },
                ),
              )
            }
          >
            <ChevronRight size={17} />
          </button>
          <button
            onClick={() =>
              setCursor(DateTime.now().setZone(app.settings.timezone))
            }
          >
            Today
          </button>
        </div>
        <div className="segmented">
          {["month", "week", "day", "agenda"].map((v) => (
            <button
              className={view === v ? "selected" : ""}
              key={v}
              onClick={() => setView(v)}
            >
              {v}
            </button>
          ))}
        </div>
        <a className="button" href={`/api/calendar.ics?${query}`}>
          <Download size={16} />
          ICS
        </a>
      </div>
      <ErrorBox message={error || d.error} />
      {view !== "agenda" ? (
        <Panel className="calendar-panel">
          <div className={`calendar-grid ${view === "day" ? "day-view" : ""}`}>
            {view !== "day" &&
              ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((n) => (
                <div className="calendar-day-name" key={n}>
                  {n}
                </div>
              ))}
            {days.map((day) => (
              <div
                className={`calendar-cell ${day.toISODate() === today() ? "today" : ""} ${day.month !== cursor.month ? "outside" : ""}`}
                key={day.toISODate()}
              >
                <span>{day.day}</span>
                {d.data
                  ?.filter(
                    (m: any) =>
                      date(m.start_at, "yyyy-MM-dd") === day.toISODate(),
                  )
                  .map((m: any) => (
                    <button
                      className={`calendar-event ${m.cancelled ? "cancelled" : ""}`}
                      key={m.id}
                      onClick={() => setSelected(m)}
                    >
                      <small>{date(m.start_at, "h:mm a")}</small>
                      <strong>{m.title}</strong>
                      {m.cancelled && <small>Cancelled</small>}
                    </button>
                  ))}
              </div>
            ))}
          </div>
        </Panel>
      ) : (
        <Panel title="Meeting agenda">
          {d.data?.map((m: any) => (
            <button
              className="agenda-row"
              key={m.id}
              onClick={() => setSelected(m)}
            >
              <span>
                {date(m.start_at, "ccc, MMM d")}
                <small>
                  {date(m.start_at, "h:mm a")} – {date(m.end_at, "h:mm a")}
                </small>
              </span>
              <strong>{m.title}</strong>
              <Badge green={!m.cancelled}>
                {m.cancelled
                  ? "Cancelled"
                  : `${m.going} going · ${m.actual} actual`}
              </Badge>
            </button>
          ))}
          {d.data && !d.data.length && (
            <Empty>No meetings in this period.</Empty>
          )}
        </Panel>
      )}{" "}
      {selected && (
        <div className="detail-drawer">
          <button
            aria-label="Close meeting details"
            className="icon-button"
            onClick={() => setSelected(null)}
          >
            <X />
          </button>
          <Badge green={!selected.cancelled}>
            {selected.cancelled
              ? "Cancelled"
              : selected.required
                ? "Required · explicit audience"
                : "Optional meeting"}
          </Badge>
          <h2>{selected.title}</h2>
          <p>
            {date(selected.start_at)} – {date(selected.end_at, "h:mm a")} ·{" "}
            {selected.timezone}
          </p>
          <p>{selected.room}</p>
          <p>{selected.notes}</p>
          <p>
            Audience: {selected.subteams.join(", ") || "All approved members"}
          </p>
          <p>
            {selected.going} RSVP going · {selected.actual} actual attendees
          </p>
          {!selected.cancelled && (
            <>
              <h3>Your RSVP</h3>
              <div className="row-actions">
                {["going", "maybe", "not_going"].map((r) => (
                  <button
                    className={selected.my_rsvp === r ? "primary" : ""}
                    onClick={() => rsvp(selected, r)}
                    key={r}
                  >
                    {r.replace("_", " ")}
                  </button>
                ))}
              </div>
              <button
                onClick={() =>
                  setForm({
                    mode: "plan",
                    id: selected.id,
                    response: selected.my_rsvp || "going",
                  })
                }
              >
                Set planned arrival / departure
              </button>
            </>
          )}
          {adminMode && app.user.role === "admin" && (
            <>
              <h3>Manage this meeting</h3>
              <button
                onClick={() =>
                  setForm({
                    ...selected,
                    mode: "edit",
                    startAt: localInput(selected.start_at),
                    endAt: localInput(selected.end_at),
                    scope: "one",
                  })
                }
              >
                Edit occurrence
              </button>
              <button
                onClick={() =>
                  setForm({
                    ...selected,
                    mode: "cancel",
                    cancelled: !selected.cancelled,
                    scope: "one",
                  })
                }
              >
                {selected.cancelled ? "Reinstate" : "Cancel meeting"}
              </button>
            </>
          )}
        </div>
      )}
      {form && (
        <ActionForm
          title={
            form.mode === "create"
              ? "Create meeting or weekly series"
              : form.mode === "plan"
                ? "Planned attendance"
                : form.mode === "cancel"
                  ? "Cancel / reinstate meeting"
                  : "Edit meeting occurrence"
          }
          initial={form}
          fields={
            form.mode === "create"
              ? fields
              : form.mode === "plan"
                ? [
                    {
                      name: "response",
                      label: "RSVP",
                      options: [
                        { value: "going", label: "Going" },
                        { value: "maybe", label: "Maybe" },
                        { value: "not_going", label: "Not going" },
                      ],
                    },
                    {
                      name: "plannedStart",
                      label: "Planned arrival",
                      type: "datetime-local",
                    },
                    {
                      name: "plannedEnd",
                      label: "Planned departure",
                      type: "datetime-local",
                    },
                  ]
                : form.mode === "cancel"
                  ? [
                      {
                        name: "scope",
                        label: "Apply to",
                        options: [
                          { value: "one", label: "This occurrence" },
                          {
                            value: "future",
                            label: "This and future occurrences",
                          },
                        ],
                      },
                      reasonField,
                    ]
                  : [
                      { name: "title", label: "Title" },
                      {
                        name: "startAt",
                        label: "Start",
                        type: "datetime-local",
                      },
                      { name: "endAt", label: "End", type: "datetime-local" },
                      {
                        name: "notes",
                        label: "Notes",
                        type: "textarea",
                        required: false,
                      },
                      reasonField,
                    ]
          }
          onClose={() => setForm(null)}
          onSubmit={async (b, key) => {
            const out = await api(
              b.mode === "create"
                ? "/meetings"
                : `/meetings/${b.id}${b.mode === "plan" ? "/rsvp" : ""}`,
              b.mode === "create"
                ? {
                    ...b,
                    timezone: app.settings.timezone,
                    subteams: b.subteamsText
                      .split(";")
                      .map((s: string) => s.trim())
                      .filter(Boolean),
                    capacity: b.capacity || null,
                    weekdays: b.weekdaysText
                      .split(",")
                      .filter(Boolean)
                      .map(Number),
                    holidays: b.holidaysText
                      .split(",")
                      .map((s: string) => s.trim())
                      .filter(Boolean),
                    until: b.until || undefined,
                  }
                : b.mode === "cancel"
                  ? {
                      version: b.version,
                      cancelled: b.cancelled,
                      scope: b.scope,
                      reason: b.reason,
                    }
                  : b,
              key,
            );
            await d.reload();
            setSelected(null);
            return out;
          }}
        />
      )}
    </>
  );
}

function Reports() {
  const app = useApp(),
    [params] = useSearchParams(),
    d = useData(`/reports?${params}`);
  const [tab, setTab] = useState("overview"),
    [anonymous, setAnonymous] = useState(false);
  const [trendPeriod, setTrendPeriod] = useState("daily");
  if (!d.data && d.loading) return <Loading />;
  const r = d.data;
  return (
    <>
      <PageHead
        eyebrow="Reports & statistics"
        title="Time well accounted for"
        description="Completed time, credited contributions, and attendance patterns."
        action={
          <a
            className="button primary"
            href={`/api/exports/totals?${params}&anonymous=${anonymous}`}
          >
            <Download size={16} />
            Export totals
          </a>
        }
      />
      <Filters />
      <ErrorBox message={d.error} />
      {r && (
        <>
          <div className="stats-grid">
            <Stat
              label="Recorded hours"
              value={hours(r.recordedSeconds)}
              unit="hrs"
              detail="Completed sessions clipped to selected dates"
            />
            <Stat
              label="Credited hours"
              value={hours(r.creditedSeconds)}
              unit="hrs"
              detail="Approved credit plus effective adjustments"
              icon={CheckCircle2}
            />
            <Stat
              label="Unique participants"
              value={r.uniqueParticipants}
              unit="members"
              detail={`${r.sessionCount} completed visits`}
              icon={Users}
            />
            <Stat
              label="Peak occupancy"
              value={r.peakOccupancy}
              unit="members"
              detail="Maximum simultaneous completed intervals"
              icon={Activity}
            />
          </div>
          <div className="tabs">
            {["overview", "members", "subteams", "patterns", "turnout"].map(
              (t) => (
                <button
                  className={tab === t ? "selected" : ""}
                  key={t}
                  onClick={() => setTab(t)}
                >
                  {t}
                </button>
              ),
            )}
          </div>
          {tab === "overview" && (
            <>
              <Panel
                title={
                  trendPeriod === "daily"
                    ? "Completed hours by day"
                    : "Completed hours by week"
                }
                action={
                  <div className="segmented">
                    <button
                      className={trendPeriod === "daily" ? "selected" : ""}
                      onClick={() => setTrendPeriod("daily")}
                    >
                      Daily
                    </button>
                    <button
                      className={trendPeriod === "weekly" ? "selected" : ""}
                      onClick={() => setTrendPeriod("weekly")}
                    >
                      Weekly
                    </button>
                  </div>
                }
              >
                <Trend data={r[trendPeriod]} />
                <details>
                  <summary>View chart data</summary>
                  <div className="table-scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>Period starts</th>
                          <th>Recorded hours</th>
                          <th>Credited hours</th>
                          <th>Unique attendees</th>
                        </tr>
                      </thead>
                      <tbody>
                        {r[trendPeriod].map((row: any) => (
                          <tr key={row.date}>
                            <td>{row.date}</td>
                            <td>{row.hours.toFixed(2)}</td>
                            <td>{row.creditedHours.toFixed(2)}</td>
                            <td>{row.unique}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </details>
                <div className="secondary-stats">
                  <span>Mean visit: {duration(r.meanSeconds)}</span>
                  <span>Median visit: {duration(r.medianSeconds)}</span>
                  <span>
                    Previous range: {hours(r.previous.creditedSeconds)} credited
                    hrs
                  </span>
                  <span>
                    {r.previous.creditedSeconds
                      ? `${((r.creditedSeconds / r.previous.creditedSeconds - 1) * 100).toFixed(1)}% change`
                      : "No prior baseline"}
                  </span>
                </div>
              </Panel>
              <div className="dashboard-grid">
                <Panel title="Work categories">
                  {r.categories.map((c: any) => (
                    <div className="simple-row" key={c.name}>
                      <span>{c.name}</span>
                      <strong>{c.hours.toFixed(1)} hrs</strong>
                    </div>
                  ))}
                </Panel>
                <Panel title="Review quality">
                  <div className="simple-row">
                    <span>Marked for review in this range</span>
                    <strong>
                      {r.quality.reviews} / {r.quality.all_sessions}
                    </strong>
                  </div>
                  <div className="simple-row">
                    <span>Pending correction requests · all dates</span>
                    <strong>{r.aging.count}</strong>
                  </div>
                  <div className="simple-row">
                    <span>Oldest pending request</span>
                    <strong>
                      {Number(r.aging.oldest_days).toFixed(1)} days
                    </strong>
                  </div>
                </Panel>
              </div>
            </>
          )}
          {tab === "members" && (
            <Panel title="Member contributions · staff only">
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Rank</th>
                      <th>Member</th>
                      <th>Credited hours</th>
                      <th>Visits</th>
                      <th>Active days</th>
                      <th>Meetings</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.leaderboard.map((m: any) => (
                      <tr key={m.id}>
                        <td className="mono">
                          {String(m.rank).padStart(2, "0")}
                        </td>
                        <td>
                          <Link
                            to={`/admin/attendance?${params}&memberId=${m.id}`}
                          >
                            {m.name}
                          </Link>
                          <small>{m.code}</small>
                        </td>
                        <td className="mono green-text">{hours(m.seconds)}</td>
                        <td>{m.visits}</td>
                        <td>{m.activeDays}</td>
                        <td>{m.meetingCount}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          )}
          {tab === "subteams" && (
            <Panel title="Credited hours by historical subteam">
              <p className="muted">
                Multi-subteam sessions divide time equally so totals reconcile.
              </p>
              {r.subteams.map((s: any) => (
                <div className="goal" key={s.name}>
                  <div>
                    <strong>{s.name}</strong>
                    <span>{s.hours.toFixed(1)} hrs</span>
                  </div>
                  <progress
                    value={Math.max(0, s.hours)}
                    max={Math.max(1, ...r.subteams.map((s: any) => s.hours))}
                  />
                </div>
              ))}
            </Panel>
          )}
          {tab === "patterns" && (
            <>
              <Panel title="Average unique attendees by weekday">
                <p className="muted">
                  Includes empty calendar days. Sample size is shown for each
                  weekday.
                </p>
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Weekday</th>
                        <th>Average attendees</th>
                        <th>Included days</th>
                      </tr>
                    </thead>
                    <tbody>
                      {r.weekdays.map((w: any) => (
                        <tr key={w.day}>
                          <td>{w.day}</td>
                          <td>{w.average.toFixed(2)}</td>
                          <td>{w.sampleSize}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Panel>
              <Panel
                title={`Presence heatmap · person-hours · ${app.settings.timezone}`}
              >
                <div className="heatmap-scroll">
                  <div className="heatmap">
                    <span />
                    {Array.from({ length: 24 }, (_, i) => (
                      <small key={i}>{i}</small>
                    ))}
                    {r.heatmap.map((row: number[], i: number) => (
                      <React.Fragment key={i}>
                        <small>
                          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][i]}
                        </small>
                        {row.map((v, j) => (
                          <span
                            key={j}
                            title={`${["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][i]} ${j}:00 · ${v.toFixed(2)} person-hours`}
                            className="heat-cell"
                            style={{
                              background: `rgba(93,219,39,${v ? Math.min(0.95, 0.15 + (v / Math.max(1, ...r.heatmap.flat())) * 0.8) : 0.04})`,
                            }}
                            aria-label={`${i + 1}/${j}: ${v.toFixed(2)} person-hours`}
                          />
                        ))}
                      </React.Fragment>
                    ))}
                  </div>
                </div>
                <details>
                  <summary>Heatmap data table</summary>
                  <div className="table-scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>Day</th>
                          {Array.from({ length: 24 }, (_, h) => (
                            <th key={h}>{h}:00</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {r.heatmap.map((row: number[], i: number) => (
                          <tr key={i}>
                            <td>{i + 1}</td>
                            {row.map((n, j) => (
                              <td key={j}>{n.toFixed(2)}</td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </details>
                <p>
                  Busiest date by attendees: {r.busiestDate?.date || "—"} ·{" "}
                  {r.busiestDate?.unique || 0} members
                </p>
                <p>
                  Busiest date by time: {r.busiestHoursDate?.date || "—"} ·{" "}
                  {(r.busiestHoursDate?.hours || 0).toFixed(1)} person-hours
                </p>
              </Panel>
            </>
          )}
          {tab === "turnout" && (
            <Panel title="Scheduled turnout">
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Meeting</th>
                      <th>Date</th>
                      <th>Going</th>
                      <th>Actual</th>
                      <th>Policy</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.turnout.map((m: any) => (
                      <tr key={m.id}>
                        <td>{m.title}</td>
                        <td>{date(m.start_at)}</td>
                        <td>{m.expected}</td>
                        <td>{m.actual}</td>
                        <td>
                          {m.required
                            ? "Required audience"
                            : "Optional · no absence label"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          )}
          <Panel title="Export records">
            <label className="checkbox-field">
              <input
                type="checkbox"
                checked={anonymous}
                onChange={(e) => setAnonymous(e.target.checked)}
              />
              Use member codes and exclude identifying free text
            </label>
            <div className="row-actions">
              {["attendance", "totals", "adjustments", "meetings"].map((k) => (
                <a
                  className="button"
                  href={`/api/exports/${k}?${params}&anonymous=${anonymous}`}
                  key={k}
                >
                  <Download size={16} />
                  {k} CSV
                </a>
              ))}
            </div>
            <p className="fine">
              Exports use the selected date and attendance filters. Goal and
              metric definitions are documented in docs/metrics.md.
            </p>
          </Panel>
        </>
      )}
    </>
  );
}

function MemberLeaderboard() {
  const [params] = useSearchParams(),
    d = useData(`/leaderboard?${params}`);
  return (
    <>
      <PageHead
        eyebrow="Opt-in team view"
        title="Team contributions"
        description="Members who chose to share their credited progress. This view is available only to signed-in teammates."
      />
      <Filters member={false} />
      <ErrorBox message={d.error} />
      <Panel title="Credited contributions">
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Rank</th>
                <th>Member</th>
                <th>Credited hours</th>
                <th>Active days</th>
                <th>Meetings</th>
              </tr>
            </thead>
            <tbody>
              {d.data?.map((m: any) => (
                <tr key={m.id}>
                  <td>{m.rank}</td>
                  <td>{m.name}</td>
                  <td>{hours(m.seconds)}</td>
                  <td>{m.activeDays}</td>
                  <td>{m.meetingCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {d.data && !d.data.length && (
          <Empty>No opted-in members have completed time in this period.</Empty>
        )}
      </Panel>
      <Link to="/me/profile" className="text-link">
        Manage my sharing preference <ArrowRight size={16} />
      </Link>
    </>
  );
}
function Review() {
  const d = useData("/corrections"),
    [form, setForm] = useState<any>(null);
  const app = useApp();
  return (
    <>
      <PageHead
        eyebrow="Staff review"
        title="Make the hours right"
        description="Review member proposals against the actual visit. You cannot review your own request."
      />
      <ErrorBox message={d.error} />
      <Panel title="Correction & missing-time requests">
        {d.data?.map((c: any) => (
          <div className="review-item" key={c.id}>
            <div className="review-header">
              <strong>
                {c.first_name} {c.last_name}
              </strong>
              <Badge green={c.state === "approved"}>{c.state}</Badge>
            </div>
            <p>{c.reason}</p>
            <small>
              Requested: {date(c.proposed.startAt)} – {date(c.proposed.endAt)} ·{" "}
              {date(c.created_at, "MMM d")} submitted
            </small>
            {c.response && <p>Staff response: {c.response}</p>}
            {c.state === "pending" && c.member_id !== app.user.member_id && (
              <div className="row-actions">
                <button
                  className="primary"
                  onClick={() => setForm({ id: c.id, decision: "approved" })}
                >
                  <Check size={16} />
                  Approve correction
                </button>
                <button
                  onClick={() => setForm({ id: c.id, decision: "rejected" })}
                >
                  Reject request
                </button>
              </div>
            )}
          </div>
        ))}
        {d.data && !d.data.length && <Empty>No correction requests.</Empty>}
      </Panel>
      {form && (
        <ActionForm
          title={
            form.decision === "approved"
              ? "Approve proposed attendance"
              : "Reject correction request"
          }
          fields={[
            { name: "response", label: "Response to member", type: "textarea" },
          ]}
          initial={form}
          onClose={() => setForm(null)}
          onSubmit={async (b, key) => {
            const out = await api(`/corrections/${b.id}/review`, b, key);
            await d.reload();
            return out;
          }}
        />
      )}
    </>
  );
}
function Goals() {
  const app = useApp(),
    d = useData("/goals"),
    members = useData("/members"),
    [form, setForm] = useState(false);
  const [edit, setEdit] = useState<any>(null);
  return (
    <>
      <PageHead
        eyebrow="Team contribution"
        title="Goals with a purpose"
        description="Track credited hours within a defined season and date range."
        action={
          app.user.role === "admin" && (
            <button className="primary" onClick={() => setForm(true)}>
              <Plus size={16} />
              Assign goal
            </button>
          )
        }
      />
      <ErrorBox message={d.error} />
      <div className="goal-grid">
        {d.data?.map((g: any) => (
          <Panel key={g.id}>
            <Badge>
              {g.member_id
                ? (members.data || []).find((m: any) => m.id === g.member_id)
                    ?.first_name || "Member goal"
                : g.subteam || "Every member"}
            </Badge>
            <Goal goal={g} />
            <p className="fine">
              {date(g.start_at, "MMM d, yyyy")} –{" "}
              {date(g.end_at, "MMM d, yyyy")} · {g.season}
            </p>
            {app.user.role === "admin" && (
              <button
                onClick={() =>
                  setEdit({
                    ...g,
                    targetHours: Number(g.target_hours),
                    threshold: Number(g.threshold),
                    endAt: date(g.end_at, "yyyy-MM-dd"),
                  })
                }
              >
                Edit goal
              </button>
            )}
          </Panel>
        ))}
      </div>
      {d.data && !d.data.length && <Empty>No goals yet.</Empty>}
      {edit && (
        <ActionForm
          title="Edit contribution goal"
          initial={edit}
          fields={[
            { name: "title", label: "Goal name" },
            {
              name: "targetHours",
              label: "Target hours",
              type: "number",
              min: 1,
            },
            { name: "endAt", label: "Exclusive deadline", type: "date" },
            {
              name: "threshold",
              label: "Progress threshold (%)",
              type: "number",
              min: 0,
              max: 100,
            },
            reasonField,
          ]}
          onClose={() => setEdit(null)}
          onSubmit={async (b, key) => {
            const out = await api(`/goals/${edit.id}`, b, key);
            await d.reload();
            return out;
          }}
        />
      )}
      {form && (
        <ActionForm
          title="Assign hours goal"
          fields={[
            { name: "title", label: "Goal name" },
            {
              name: "memberId",
              label: "Individual member",
              required: false,
              options: [
                { value: "", label: "All / subteam members" },
                ...(members.data || []).map((m: any) => ({
                  value: m.id,
                  label: fullName(m),
                })),
              ],
            },
            {
              name: "subteam",
              label: "Subteam",
              required: false,
              options: [
                { value: "", label: "All subteams" },
                ...app.settings.subteams.map((s: string) => ({
                  value: s,
                  label: s,
                })),
              ],
            },
            {
              name: "targetHours",
              label: "Target credited hours",
              type: "number",
              min: 1,
            },
            {
              name: "startAt",
              label: "Start date",
              type: "date",
              default: app.settings.seasonStart,
            },
            {
              name: "endAt",
              label: "Deadline (exclusive)",
              type: "date",
              default: app.settings.seasonEnd,
            },
            { name: "season", label: "Season", default: app.settings.season },
            {
              name: "threshold",
              label: "Progress threshold (%)",
              type: "number",
              default: 80,
            },
            reasonField,
          ]}
          onClose={() => setForm(false)}
          onSubmit={async (b, key) => {
            const out = await api(
              "/goals",
              {
                ...b,
                memberId: b.memberId || null,
                subteam: b.subteam || null,
              },
              key,
            );
            await d.reload();
            return out;
          }}
        />
      )}
    </>
  );
}
function Adjustments() {
  const app = useApp(),
    [params] = useSearchParams(),
    d = useData(`/adjustments?${params}`),
    members = useData("/members"),
    [form, setForm] = useState<any>(null);
  return (
    <>
      <PageHead
        eyebrow="Credited time ledger"
        title="Hour adjustments"
        description="Add or subtract approved credit while preserving actual session timestamps."
        action={
          <button className="primary" onClick={() => setForm({ mode: "add" })}>
            <Plus size={16} />
            Add adjustment
          </button>
        }
      />
      <Filters />
      <ErrorBox message={d.error} />
      <Panel>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Member</th>
                <th>Effective date</th>
                <th>Credit change</th>
                <th>Reason</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {d.data?.map((a: any) => (
                <tr key={a.id}>
                  <td>
                    {a.first_name} {a.last_name}
                  </td>
                  <td>{date(a.effective_at)}</td>
                  <td className="mono">
                    {Number(a.seconds) > 0 ? "+" : ""}
                    {hours(a.seconds)} hrs
                  </td>
                  <td>{a.reason}</td>
                  <td>
                    <Badge>{a.voided ? "Voided" : "Approved"}</Badge>
                  </td>
                  <td>
                    {!a.voided && app.user.role === "admin" && (
                      <button onClick={() => setForm({ ...a, mode: "void" })}>
                        Void
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {d.data && !d.data.length && (
          <Empty>No adjustments in this range.</Empty>
        )}
      </Panel>
      {form && (
        <ActionForm
          title={
            form.mode === "void"
              ? "Void credited adjustment"
              : "Add credited adjustment"
          }
          initial={form}
          fields={
            form.mode === "void"
              ? [reasonField]
              : [
                  {
                    name: "memberId",
                    label: "Member",
                    options: (members.data || []).map((m: any) => ({
                      value: m.id,
                      label: fullName(m),
                    })),
                  },
                  {
                    name: "hours",
                    label: "Signed hours",
                    type: "number",
                    hint: "Use a negative number to subtract credit.",
                  },
                  {
                    name: "effectiveAt",
                    label: "Effective local date and time",
                    type: "datetime-local",
                  },
                  {
                    name: "season",
                    label: "Season",
                    default: app.settings.season,
                  },
                  { name: "category", label: "Category", default: "Team work" },
                  reasonField,
                ]
          }
          onClose={() => setForm(null)}
          onSubmit={async (b, key) => {
            const out = await api(
              b.mode === "void" ? `/adjustments/${b.id}/void` : "/adjustments",
              b.mode === "void" ? b : { ...b, seconds: b.hours * 3600 },
              key,
            );
            await d.reload();
            return out;
          }}
        />
      )}
    </>
  );
}
function Imports() {
  const [kind, setKind] = useState("roster"),
    [csv, setCsv] = useState(""),
    [preview, setPreview] = useState<any>(null),
    [decisions, setDecisions] = useState<any>({}),
    [error, setError] = useState(""),
    [form, setForm] = useState(false),
    [zone, setZone] = useState(activeZone);
  async function run() {
    try {
      setPreview(await api("/imports/preview", { kind, csv, timezone: zone }));
      setDecisions({});
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <>
      <PageHead
        eyebrow="Validated data import"
        title="Bring the records together"
        description="Preview every row, then explicitly choose create, update, or skip. Imports commit as one transaction."
      />
      <Panel title="Import source">
        <label className="field">
          Import type
          <select
            value={kind}
            onChange={(e) => {
              setKind(e.target.value);
              setPreview(null);
            }}
          >
            <option value="roster">Approved member roster</option>
            <option value="attendance">Historical attendance</option>
          </select>
        </label>
        <a className="button" href={`/api/imports/template?kind=${kind}`}>
          <Download size={16} />
          Download CSV template
        </a>
        <label className="field">
          Timezone for times without offsets
          <input value={zone} onChange={(e) => setZone(e.target.value)} />
        </label>
        <label className="field">
          CSV file
          <input
            type="file"
            accept=".csv,text/csv"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f) {
                setCsv(await f.text());
                setPreview(null);
              }
            }}
          />
        </label>
        <label className="field">
          CSV contents
          <textarea
            rows={8}
            value={csv}
            onChange={(e) => {
              setCsv(e.target.value);
              setPreview(null);
            }}
          />
        </label>
        <button className="primary" onClick={run}>
          <Search size={16} />
          Validate & preview
        </button>
        <ErrorBox message={error} />
      </Panel>
      {preview && (
        <Panel
          title={`${preview.valid} valid rows · ${preview.invalid} errors`}
        >
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>CSV row</th>
                  <th>Proposed data</th>
                  <th>Validation</th>
                  <th>Your decision</th>
                </tr>
              </thead>
              <tbody>
                {preview.rows.map((r: any) => (
                  <tr key={r.row}>
                    <td>{r.row}</td>
                    <td>
                      <code>{JSON.stringify(r.normalized)}</code>
                    </td>
                    <td>{r.errors.length ? r.errors.join(" ") : "Valid"}</td>
                    <td>
                      <select
                        aria-label={`Decision for row ${r.row}`}
                        value={decisions[r.row] || ""}
                        onChange={(e) =>
                          setDecisions({
                            ...decisions,
                            [r.row]: e.target.value,
                          })
                        }
                      >
                        <option value="">Choose…</option>
                        <option value={r.action}>{r.action}</option>
                        <option value="skip">Skip</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button
            className="primary"
            disabled={
              preview.invalid > 0 ||
              preview.rows.some((r: any) => !decisions[r.row])
            }
            onClick={() => setForm(true)}
          >
            Commit reviewed batch
          </button>
        </Panel>
      )}
      {form && (
        <ActionForm
          title="Commit import batch"
          fields={[reasonField]}
          onClose={() => setForm(false)}
          onSubmit={async (b, key) => {
            const out = await api(
              "/imports/commit",
              {
                kind,
                csv,
                timezone: zone,
                digest: preview.digest,
                decisions,
                reason: b.reason,
              },
              key,
            );
            setPreview(null);
            return out;
          }}
        />
      )}
    </>
  );
}
function Audit() {
  const [page, setPage] = useState(1),
    d = useData(`/audit?page=${page}`),
    [selected, setSelected] = useState<any>(null);
  return (
    <>
      <PageHead
        eyebrow="Append-only records"
        title="A history you can follow"
        description="Who changed what, when, and why. Audit entries cannot be edited or deleted."
      />
      <ErrorBox message={d.error} />
      <Panel>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Time</th>
                <th>Actor</th>
                <th>Operation</th>
                <th>Reason</th>
                <th>Source / request</th>
                <th>Detail</th>
              </tr>
            </thead>
            <tbody>
              {d.data?.map((a: any) => (
                <tr key={a.id}>
                  <td>{date(a.created_at)}</td>
                  <td>
                    {a.first_name ? `${a.first_name} ${a.last_name}` : "System"}
                  </td>
                  <td>{a.operation}</td>
                  <td>{a.reason}</td>
                  <td>
                    {a.source}
                    <small>{a.request_id}</small>
                  </td>
                  <td>
                    <button onClick={() => setSelected(a)}>
                      Before / after
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="pagination">
          <button disabled={page === 1} onClick={() => setPage(page - 1)}>
            Previous
          </button>
          <span>Page {page}</span>
          <button
            disabled={d.data?.length < 50}
            onClick={() => setPage(page + 1)}
          >
            Next
          </button>
        </div>
      </Panel>
      {selected && (
        <div className="detail-drawer">
          <button
            className="icon-button"
            aria-label="Close audit detail"
            onClick={() => setSelected(null)}
          >
            <X />
          </button>
          <h2>{selected.operation}</h2>
          <p>{selected.reason}</p>
          <h3>Before</h3>
          <pre>{JSON.stringify(selected.before_value, null, 2)}</pre>
          <h3>After</h3>
          <pre>{JSON.stringify(selected.after_value, null, 2)}</pre>
        </div>
      )}
    </>
  );
}

function Profile() {
  const app = useApp(),
    d = useData("/me"),
    [message, setMessage] = useState("");
  async function logout(all = false) {
    await api(all ? "/auth/revoke" : "/auth/logout", {});
    await app.refresh();
  }
  return (
    <div className="member-width">
      <PageHead eyebrow="Account & preferences" title="Your profile" />
      <Panel>
        <div className="profile-heading">
          <Avatar name={fullName(app.user)} />
          <div>
            <h2>{fullName(app.user)}</h2>
            <p>{app.user.member_code}</p>
          </div>
        </div>
        <dl className="profile-dl">
          <dt>Account email</dt>
          <dd>{app.user.email}</dd>
          <dt>User ID</dt>
          <dd className="mono">{app.user.username}</dd>
          <dt>Account binding</dt>
          <dd>Approved invitation / recovery</dd>
          <dt>Role</dt>
          <dd>{app.user.role}</dd>
          <dt>Subteams</dt>
          <dd>{app.user.subteams.join(", ") || "Unassigned"}</dd>
          <dt>Season</dt>
          <dd>{app.user.season}</dd>
          <dt>Approval</dt>
          <dd>{app.user.approval}</dd>
        </dl>
        <label className="checkbox-field">
          <input
            type="checkbox"
            checked={app.user.preferences.leaderboardOptIn || false}
            onChange={async (e) => {
              await api("/me/preferences", {
                ...app.user.preferences,
                leaderboardOptIn: e.target.checked,
              });
              await app.refresh();
              setMessage("Preference saved.");
            }}
          />
          Show my name on the member leaderboard when enabled
        </label>
        <p role="status">{message}</p>
        <div className="row-actions">
          <button onClick={() => logout()}>
            <LogOut size={16} />
            Sign out / switch account
          </button>
          <button onClick={() => logout(true)}>Sign out all sessions</button>
        </div>
        <p className="fine">
          Signing out all sessions requires signing in again on every browser,
          including this one. Saved login renews while you use this browser.
          Clearing cookies, private browsing, or using a different browser can
          require sign-in again.
        </p>
      </Panel>
      <Panel title="Help with attendance">
        <p>
          Tap the shared sticker or open the entry link, then press Check in or
          Check out. Opening the link does not record anything.
        </p>
        <p>
          If you forget to check out, request the actual time from your history.
          Staff must review the request.
        </p>
        <p>
          For account recovery, ask a team administrator
          {app.recoveryContact ? ` at ${app.recoveryContact}` : ""} for a
          one-use recovery link.
        </p>
      </Panel>
      <Panel title="Your notifications">
        {d.data?.notifications.map((n: any) => (
          <div className="simple-row" key={n.id}>
            <span>
              <strong>{n.title}</strong>
              <small>{n.body}</small>
            </span>
            <small>{date(n.created_at)}</small>
          </div>
        ))}
      </Panel>
    </div>
  );
}

function TeamSettings() {
  const app = useApp(),
    d = useData("/settings"),
    credentials = useData("/display/credentials"),
    [form, setForm] = useState<any>(null),
    [message, setMessage] = useState("");
  const cfg = d.data?.value;
  const fields: Field[] = [
    { name: "teamName", label: "Team name" },
    { name: "timezone", label: "IANA timezone" },
    {
      name: "weekStart",
      label: "Week begins",
      options: [
        "Monday",
        "Tuesday",
        "Wednesday",
        "Thursday",
        "Friday",
        "Saturday",
        "Sunday",
      ].map((s, i) => ({ value: String(i + 1), label: s })),
    },
    { name: "season", label: "Current season" },
    { name: "seasonStart", label: "Season starts", type: "date" },
    { name: "seasonEnd", label: "Season ends (exclusive)", type: "date" },
    { name: "subteamsText", label: "Subteams · semicolon separated" },
    {
      name: "reviewHours",
      label: "Flag open sessions after hours",
      type: "number",
      min: 1,
      max: 24,
    },
    {
      name: "sessionDays",
      label: "Remember login after inactivity (days)",
      type: "number",
      min: 1,
      max: 400,
    },
    {
      name: "allowUnscheduled",
      label: "Allow unscheduled work",
      type: "checkbox",
    },
    {
      name: "roomCodeRequired",
      label: "Require rotating room code",
      type: "checkbox",
    },
    {
      name: "displayNames",
      label: "Allow first name and last initial on credentialed display",
      type: "checkbox",
    },
    {
      name: "memberLeaderboard",
      label: "Enable opt-in member leaderboard",
      type: "checkbox",
    },
    {
      name: "lateMinutes",
      label: "Required-meeting late grace (minutes)",
      type: "number",
    },
    {
      name: "retentionDays",
      label: "Retention policy review period (days)",
      type: "number",
    },
    {
      name: "notifications",
      label: "Enable in-app reminders",
      type: "checkbox",
    },
    reasonField,
  ];
  return (
    <>
      <PageHead
        eyebrow="Team administration"
        title="Workspace settings"
        description="One shared entry URL. Clear policies. Controlled access."
        action={
          cfg && (
            <button
              className="primary"
              onClick={() =>
                setForm({
                  mode: "settings",
                  ...cfg,
                  subteamsText: cfg.subteams.join("; "),
                  version: d.data.version,
                })
              }
            >
              <Settings size={16} />
              Edit settings
            </button>
          )
        }
      />
      <ErrorBox message={d.error} />
      {cfg && (
        <>
          <Panel title="The shared NFC sticker">
            <div className="tag-url">
              <Clock3 size={24} />
              <div>
                <small>Stable shared entry URL</small>
                <strong>
                  {d.data.publicUrl
                    ? `${d.data.publicUrl}/tap/room`
                    : "Production domain not configured"}
                </strong>
              </div>
              {d.data.publicUrl && (
                <button
                  aria-label="Copy tag URL"
                  onClick={async () => {
                    await navigator.clipboard.writeText(
                      `${d.data.publicUrl}/tap/room`,
                    );
                    setMessage("Tag URL copied.");
                  }}
                >
                  <Copy size={17} />
                </button>
              )}
            </div>
            {d.data.publicUrl ? (
              <div className="qr-settings">
                <img
                  src="/api/tag/qr"
                  alt="QR code encoding the identical shared entry URL"
                />
                <div>
                  <a className="button" href="/api/tag/qr" download>
                    <Download size={16} />
                    Download QR
                  </a>
                  <button
                    onClick={() =>
                      window.open("/admin/settings?print=sign", "_blank")
                    }
                  >
                    Print entrance sign
                  </button>
                </div>
              </div>
            ) : (
              <p className="notice">
                Configure PUBLIC_URL with the real stable HTTPS domain. QR and
                entrance sign stay unavailable until then. Localhost is for
                development only.
              </p>
            )}
            <p className="fine">
              A shared NFC URL is not proof of physical presence. The optional
              room code proves knowledge of the current code.
            </p>
          </Panel>
          <div className="dashboard-grid">
            <Panel title="Attendance policy">
              <div className="simple-row">
                <span>Unscheduled work</span>
                <Badge green={cfg.allowUnscheduled}>
                  {cfg.allowUnscheduled ? "Enabled" : "Disabled"}
                </Badge>
              </div>
              <div className="simple-row">
                <span>Stale session threshold</span>
                <strong>{cfg.reviewHours} hours</strong>
              </div>
              <div className="simple-row">
                <span>Remembered login</span>
                <strong>Renews on use</strong>
              </div>
              <div className="simple-row">
                <span>Default timezone</span>
                <strong>{cfg.timezone}</strong>
              </div>
              <div className="simple-row">
                <span>Rotating room code</span>
                <Badge>
                  {cfg.roomCodeRequired ? "Required" : "Optional · off"}
                </Badge>
              </div>
            </Panel>
            <Panel title="Season & privacy">
              <div className="simple-row">
                <span>Current season</span>
                <strong>{cfg.season}</strong>
              </div>
              <div className="simple-row">
                <span>Season dates</span>
                <span>
                  {cfg.seasonStart} – {cfg.seasonEnd}
                </span>
              </div>
              <div className="simple-row">
                <span>Member leaderboard</span>
                <Badge>
                  {cfg.memberLeaderboard ? "Opt-in members" : "Staff only"}
                </Badge>
              </div>
              <div className="simple-row">
                <span>Display names</span>
                <Badge>
                  {cfg.displayNames ? "Scoped credential only" : "Hidden"}
                </Badge>
              </div>
              <p className="fine">
                Retention review: {cfg.retentionDays} days. No automated history
                deletion. External email and web push are disabled.
              </p>
            </Panel>
          </div>
          <Panel
            title="Scoped display credentials"
            action={
              <button onClick={() => setForm({ mode: "display" })}>
                <Plus size={16} />
                Create credential
              </button>
            }
          >
            <p className="muted">
              Credentials expire in 30 days and authorize minimal room display
              data only. Use a separate browser profile for the room display.
            </p>
            {credentials.data?.map((c: any) => (
              <div className="simple-row" key={c.id}>
                <span>
                  {c.label}
                  <small>
                    Expires {date(c.expires_at)} ·{" "}
                    {c.revoked_at ? "Revoked" : "Active"}
                  </small>
                </span>
                {!c.revoked_at && (
                  <button
                    onClick={async () => {
                      await api(`/display/credentials/${c.id}/revoke`, {});
                      await credentials.reload();
                    }}
                  >
                    Revoke
                  </button>
                )}
              </div>
            ))}
          </Panel>
          <Panel title="Application health">
            <Health />
            <p className="fine">
              Scheduled reminders require a task running{" "}
              <code>npm run jobs</code>. No browser tab is required. Account
              recovery uses administrator-issued one-use links.
            </p>
          </Panel>
        </>
      )}
      {form && (
        <ActionForm
          title={
            form.mode === "settings"
              ? "Edit team settings"
              : "Create scoped display credential"
          }
          fields={
            form.mode === "settings"
              ? fields
              : [
                  {
                    name: "label",
                    label: "Device label",
                    default: "Room computer",
                  },
                ]
          }
          initial={form}
          onClose={() => setForm(null)}
          onSubmit={async (b, key) => {
            let out;
            if (form.mode === "settings") {
              const {
                mode: _mode,
                version,
                reason,
                subteamsText,
                ...value
              } = b;
              value.weekStart = Number(value.weekStart);
              value.subteams = subteamsText
                .split(";")
                .map((s: string) => s.trim())
                .filter(Boolean);
              out = await api("/settings", { version, reason, value }, key);
              await d.reload();
              await app.refresh();
            } else {
              out = await api("/display/credentials", b, key);
              await credentials.reload();
            }
            return out;
          }}
        />
      )}
      <p role="status">{message}</p>
      {new URLSearchParams(location.search).get("print") === "sign" &&
        d.data?.publicUrl && (
          <div className="entrance-sign">
            <p>RADICUBS 7503</p>
            <h1>
              Tap here to
              <br />
              check in / out.
            </h1>
            <img src="/api/tag/qr" alt="Shared entry QR code" />
            <p>{d.data.publicUrl}/tap/room</p>
            <p>Scan. Sign in. Confirm your arrival or departure.</p>
            <button onClick={() => window.print()}>Print sign</button>
          </div>
        )}
    </>
  );
}
function Health() {
  const d = useData("/health");
  return (
    <div className="simple-row">
      <span>PostgreSQL connection</span>
      <Badge green={!!d.data?.ok}>
        {d.data?.ok ? "Connected" : d.error || "Checking…"}
      </Badge>
    </div>
  );
}
function Display() {
  const app = useApp(),
    d = useData("/display", 15000),
    [form, setForm] = useState(false),
    [code, setCode] = useState<any>(null),
    [error, setError] = useState("");
  useEffect(() => {
    if (d.data?.authorized && d.data?.codeRequired) {
      const refresh = async () => {
        try {
          setCode(await api("/display/room-code", {}));
          setError("");
        } catch (e) {
          setError((e as Error).message);
        }
      };
      void refresh();
      const timer = setInterval(refresh, 60000);
      return () => clearInterval(timer);
    }
  }, [d.data?.authorized, d.data?.codeRequired]);
  return (
    <main className="display">
      <header>
        <Link to="/me" className="brand">
          RADICUBS <span>7503</span>
        </Link>
        <span className="mono">
          <Clock />
        </span>
      </header>
      <div className="display-main">
        <p className="eyebrow">In the robotics room</p>
        <h1>{d.data?.count ?? "—"}</h1>
        <h2>members building together</h2>
        <p className="muted">
          Confirmed open sessions · {d.data?.uncertain || 0} uncertain sessions
          excluded
        </p>
        {d.error && <ErrorBox message={`Last refresh failed: ${d.error}`} />}
        <p className="fine">
          As of {d.data ? date(d.data.now, "h:mm:ss a") : "connecting"} ·
          {app.settings.timezone}
        </p>
        {d.data?.names.length > 0 && (
          <div className="display-names">
            {d.data.names.map((s: string) => (
              <Badge key={s}>{s}</Badge>
            ))}
          </div>
        )}
        {code && (
          <div className="room-code">
            <small>
              Current room code · expires {date(code.expiresAt, "h:mm:ss a")}
            </small>
            <strong>{code.code}</strong>
          </div>
        )}
        <ErrorBox message={error} />
      </div>
      <div className="display-meetings">
        {d.data?.meetings.slice(0, 3).map((m: any) => (
          <div key={m.id}>
            <small>{date(m.start_at, "ccc, MMM d · h:mm a")}</small>
            <h3>{m.title}</h3>
            <p>{m.room}</p>
          </div>
        ))}
      </div>
      <footer>
        <span>One team. Keep making progress.</span>
        <button onClick={() => setForm(true)}>
          <ShieldCheck size={16} />
          {d.data?.authorized ? "Reconnect display" : "Connect room display"}
        </button>
        {app.user && <Link to="/me">My account</Link>}
      </footer>
      {form && (
        <ActionForm
          title="Connect scoped display"
          fields={[
            { name: "token", label: "Display credential", type: "password" },
          ]}
          onClose={() => setForm(false)}
          submit="Connect display"
          onSubmit={async (b) => {
            const out = await api("/display/connect", b);
            await d.reload();
            return out;
          }}
          description="Use a scoped credential issued by an administrator. No admin session is needed."
        />
      )}
    </main>
  );
}

createRoot(document.getElementById("root")!).render(
  <BrowserRouter>
    <App />
  </BrowserRouter>,
);
