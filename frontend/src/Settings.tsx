import { useEffect, useRef, useState, type FormEvent } from "react";
import { api, type Ev, type Kind, type MachineSet, type Role, type User } from "./api";
import { errorText, useDetel } from "./ctx";
import { device, inApp, INPUTS, SCREENS, setDevice, SIZES, ui } from "./device";
import { eventText } from "./events";
import { Bird, Icon, KIND_ICON } from "./icons";
import { isKey, type Key } from "./i18n";
import { when } from "./logic";

export type SetTab = "personal" | "thisDevice" | "machines" | "links" | "administration" | "history" | "about";
/** Settings as in the other apps: sections on the left, each saying whom it is for; what everybody shares only admins see. */
export function Settings({ version, tab: want, setTab, reload, back }: { version: string; tab: SetTab; setTab: (k: SetTab) => void; reload: () => Promise<void>; back: () => void }) {
  const { t, me } = useDetel(), admin = me.role === "admin";
  const tabs: [SetTab, Key][] = [["personal", "s.you"], ["thisDevice", "s.device"], ...(admin ? [["machines", "s.shared"], ["links", "s.shared"], ["administration", "s.admins"]] as [SetTab, Key][] : []), ["history", "s.history"], ["about", "s.version"]];
  const tab = tabs.some(([k]) => k === want) ? want : "personal";
  return (
    <section id="set" aria-label={t("settings")}>
      <nav aria-label={t("settings")}>{tabs.map(([k, sub]) => <button key={k} aria-pressed={tab === k} onClick={() => setTab(k)}>{t(k)}<small>{t(sub, { v: version })}</small></button>)}<button data-close="" onClick={back}><b>{t("backToWork")}</b></button></nav>
      <main>{tab === "administration" ? <><Users reload={reload} /><Backups /></> : tab === "machines" ? <><Machines /><section className="cardx"><DrawingsSet /></section></> : tab === "links" ? <><section className="cardx"><KosSet /></section><section className="cardx"><GnezdoSet /></section><section className="cardx"><SokolSet /></section><section className="cardx"><Keys /></section></> : <section className="cardx">{tab === "personal" ? <Personal reload={reload} /> : tab === "thisDevice" ? <Device /> : tab === "history" ? <History />
        : <><Bird size={72} /><h2>DETEL</h2><p>{t("version", { v: version })}</p><p>{t("aboutT")}</p></>}</section>}</main>
    </section>
  );
}

function Seg<V extends string>({ label, hint, value, options, set }: { label: string; hint?: string; value: V; options: [V, string][]; set: (v: V) => void }) {
  return <div className="opt"><div><b>{label}</b>{hint && <small>{hint}</small>}</div><div className="seg" role="group" aria-label={label}>{options.map(([v, l]) => <button key={v} type="button" aria-pressed={v === value} onClick={() => set(v)}>{l}</button>)}</div></div>;
}
function Personal({ reload }: { reload: () => Promise<void> }) {
  const { t, me, say, fail } = useDetel(), [cur, setCur] = useState(""), [pw, setPw] = useState("");
  const save = async (e: FormEvent) => {
    e.preventDefault();
    try { await api("POST", "/auth/password", { current: cur, password: pw }); setCur(""); setPw(""); await reload(); say(t("passwordSaved")); } catch (x) { fail(x); }
  };
  return (
    <>
      <h2>{t("personal")}</h2>
      <form className="frm" onSubmit={(e) => void save(e)}>
        <h3>{t("yourPassword")}</h3>
        <input type="text" autoComplete="username" value={me.name} readOnly hidden />
        {me.hasPassword && <label>{t("currentPassword")}<input type="password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} /></label>}
        <label>{t("newPassword")}<input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></label>
        <p className="sm">{t("noPasswordHint")}</p>
        <button className="btn main">{t("save")}</button>
      </form>
    </>
  );
}
function Users({ reload }: { reload: () => Promise<void> }) {
  const { t, ask, say, fail, me } = useDetel(), [list, setList] = useState<User[] | null>(null);
  const [edit, setEdit] = useState<{ id: number; what: "name" | "pw" } | null>(null), [text, setText] = useState("");
  const [name, setName] = useState(""), [pw, setPw] = useState(""), [role, setRole] = useState<Role>("viewer");
  const load = () => api<User[]>("GET", "/users").then(setList).catch(fail);
  useEffect(() => { void load(); }, []);
  const change = async (u: User, c: { name?: string; role?: Role; password?: string; clearPassword?: boolean }, done?: string) => {
    try { await api("PUT", `/users/${u.id}`, c); setEdit(null); if (done) say(done); } catch (e) { fail(e); }
    await load(); if (u.id === me.id) await reload();
  };
  const add = async (e: FormEvent) => {
    e.preventDefault();
    try { await api("POST", "/users", { name, role, password: pw }); say(t("userAdded", { n: name.trim() })); setName(""); setPw(""); setRole("viewer"); } catch (x) { fail(x); }
    await load();
  };
  const start = (u: User, what: "name" | "pw") => { setEdit({ id: u.id, what }); setText(what === "name" ? u.name : ""); };
  const field = (u: User, what: "name" | "pw") => (
    <form className="inl" onSubmit={(e) => { e.preventDefault(); if (what === "pw") { if (text) void change(u, { password: text }, t("passwordSet", { n: u.name })); } else if (text.trim() && text.trim() !== u.name) void change(u, { name: text }); else setEdit(null); }}>
      <input autoFocus type={what === "pw" ? "password" : "text"} autoComplete={what === "pw" ? "new-password" : "off"} maxLength={what === "pw" ? 200 : 60} placeholder={what === "pw" ? t("newPassword") : ""} aria-label={t(what === "pw" ? "newPasswordFor" : "newNameFor", { n: u.name })} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") setEdit(null); }} />
      <button className="btn s main">{t("save")}</button><button type="button" className="btn s" onClick={() => setEdit(null)}>{t("cancel")}</button>
    </form>
  );
  const is = (u: User, what: "name" | "pw") => edit?.id === u.id && edit.what === what;
  return (
    <section className="cardx">
      <h2>{t("administration")}</h2><p>{t("adminIntro")}</p>
      <h3>{t("users")}</h3>
      <div className="tbl"><table>
        <thead><tr><th>{t("name")}</th><th>{t("rights")}</th><th>{t("password")}</th><th>{t("lastSignIn")}</th><th /></tr></thead>
        <tbody>{(list ?? []).map((u) => (
          <tr key={u.id}>
            <td>{is(u, "name") ? field(u, "name") : <span className="inl"><b>{u.name}</b>{u.id === me.id && <small>{t("you")}</small>}<button className="btn s" aria-label={t("renameX", { n: u.name })} onClick={() => start(u, "name")}>{t("rename")}</button></span>}</td>
            <td><select aria-label={t("rightsOf", { n: u.name })} value={u.role} onChange={(e) => void change(u, { role: e.target.value as Role })}>{ROLES.map((k) => <option key={k} value={k}>{t(`r.${k}`)}</option>)}</select></td>
            <td data-l={t("password")}>{is(u, "pw") ? field(u, "pw") : <span className="inl">{t(u.hasPassword ? "yes" : "no")}<button className="btn s" aria-label={t("passwordOf", { n: u.name })} onClick={() => start(u, "pw")}>{t(u.hasPassword ? "change" : "set")}</button>
              {u.hasPassword && <button className="btn s" aria-label={t("clearPasswordOf", { n: u.name })} onClick={() => ask(t("clearPasswordQ"), t("clearPasswordT", { n: u.name }), [{ t: t("clearPassword"), icon: "x", run: () => void change(u, { clearPassword: true }) }])}>{t("remove")}</button>}</span>}</td>
            <td data-l={t("lastSignIn")}>{u.lastSignInAt ? when(u.lastSignInAt) : t("never")}</td>
            <td><button className="btn s bad" disabled={u.id === me.id} title={u.id === me.id ? t("notYourself") : undefined} aria-label={t("removeX", { n: u.name })} onClick={() => ask(t("removeUserQ", { n: u.name }), t("removeUserT"), [{ t: t("remove"), icon: "x", run: () => { api("DELETE", `/users/${u.id}`).then(load).catch(fail); } }])}>{t("remove")}</button></td>
          </tr>))}</tbody>
      </table></div>
      <form className="addu" onSubmit={(e) => void add(e)}>
        <b>{t("addUser")}</b>
        <input placeholder={t("name")} aria-label={t("newUserName")} value={name} maxLength={60} required autoComplete="off" onChange={(e) => setName(e.target.value)} />
        <input type="password" placeholder={t("passwordOptional")} aria-label={t("newUserPassword")} value={pw} autoComplete="new-password" onChange={(e) => setPw(e.target.value)} />
        <select aria-label={t("newUserRights")} value={role} onChange={(e) => setRole(e.target.value as Role)}>{ROLES.map((k) => <option key={k} value={k}>{t(`r.${k}`)}</option>)}</select>
        <button className="btn main">{t("add")}</button>
      </form>
      <p className="sm">{t("rightsHint")}</p><p className="sm">{t("usersHelp")}</p>
    </section>
  );
}
interface Copy { name: string; size: number; at: string }
function Backups() {
  const { t, say, fail } = useDetel(), [r, setR] = useState<{ folder: string; keep: number; files: Copy[] } | null>(null), [busy, setBusy] = useState(false);
  const load = () => api<{ folder: string; keep: number; files: Copy[] }>("GET", "/admin/backups").then(setR).catch(fail);
  useEffect(() => { void load(); }, []);
  const now = async () => { setBusy(true); try { await api("POST", "/admin/backups"); say(t("backupDone")); } catch (e) { fail(e); } setBusy(false); await load(); };
  return (
    <section className="cardx">
      <h3>{t("backup")}</h3><p>{t("backupHint")}</p>
      <button className="btn main" disabled={busy} onClick={() => void now()}>{t(busy ? "backingUp" : "backupNow")}</button>
      {r && r.files.length > 0 && <div className="tbl"><table>
        <thead><tr><th>{t("backupFile")}</th><th>{t("size")}</th><th>{t("made")}</th><th /></tr></thead>
        <tbody>{r.files.map((f) => <tr key={f.name}><td>{f.name}</td><td>{f.size < 1048576 ? `${Math.max(1, Math.round(f.size / 1024))} kB` : `${(f.size / 1048576).toFixed(1).replace(".", ",")} MB`}</td><td>{when(f.at)}</td><td>{!inApp && <a className="btn s" href={`/api/admin/backups/${f.name}`} download={f.name}>{t("download")}</a>}</td></tr>)}</tbody>
      </table></div>}
      {inApp && <p className="sm">{t("downloadOnPc")}</p>}
      {r && <p className="sm">{t("backupHelp", { p: r.folder, n: r.keep })}</p>}
    </section>
  );
}
/** A key as it is typed or pasted, to look at before it is saved. A saved one stays on the server and cannot be shown. */
function KeyBox({ name, value, hint, set }: { name: string; value: string; hint: string; set: (v: string) => void }) {
  const { t } = useDetel(), [seen, setSeen] = useState(false), open = seen && !!value;
  return (
    <div className="keybox">
      <label>{name}<input type={open ? "text" : "password"} autoComplete="off" autoCapitalize="none" spellCheck={false} value={value} placeholder={hint} onChange={(e) => set(e.target.value)} /></label>
      <button type="button" className="btn" disabled={!value} aria-pressed={open} onClick={() => setSeen(!open)}><Icon n="eye" />{t(open ? "keyHide" : "keyShow")}</button>
    </div>
  );
}

function KosSet() {
  const { t, say, fail } = useDetel(), [url, setUrl] = useState(""), [key, setKey] = useState(""), [has, setHas] = useState(false), [busy, setBusy] = useState(false), [ready, setReady] = useState(false), [info, setInfo] = useState<{ problem: string | null; orders: number; read: number } | null>(null);
  const load = () => api<{ url: string; hasKey: boolean; problem: string | null; orders: number; read: number }>("GET", "/settings/kos").then((r) => { setUrl(r.url); setHas(r.hasKey); setKey(""); setReady(true); setInfo(r); }).catch(fail);
  useEffect(() => { void load(); }, []);
  const save = async (u: string, k: string, msg: Key) => {
    setBusy(true);
    try { const r = await api<{ orders: number }>("PUT", "/settings/kos", { url: u, key: k }); await load(); say(t(msg, { n: r.orders })); } catch (e) { fail(e); }
    setBusy(false);
  };
  if (!ready) return null;   // what is typed must not be replaced by what is still being read
  return (
    <form className="frm" onSubmit={(e) => { e.preventDefault(); void save(url, key, "kosOk"); }}>
      <h2>KOS</h2>
      <p>{t("kosHint")}</p>
      <label>{t("kosAddress")}<input value={url} required placeholder="http://streznik:8080" onChange={(e) => setUrl(e.target.value)} /></label>
      <KeyBox name={t("kosKeyL")} value={key} hint={has ? "••••••••" : "kos_…"} set={setKey} />
      {has && <p className="sm">{t("kosKeySaved")}</p>}
      {url && info && (info.problem ? <p className="bad">{t(isKey(`e.${info.problem}`) ? `e.${info.problem}` as Key : "e.other", { url, status: info.problem })}</p> : <p className="sm">{t("kosRead", { a: info.read, b: info.orders })}</p>)}
      <div className="row"><button className="btn main" disabled={busy}>{t("checkSave")}</button>{has && <button type="button" className="btn bad" onClick={() => void save("", "", "kosDisconnected")}>{t("kosDisconnect")}</button>}</div>
    </form>
  );
}
/** GNEZDO is told which sheets are cut. */
function GnezdoSet() {
  const { t, s, say, fail } = useDetel(), [url, setUrl] = useState(""), [key, setKey] = useState(""), [busy, setBusy] = useState(false);
  const [r, setR] = useState<{ url: string; hasKey: boolean; problem: string | null; sent: number; waiting: number; unknown: { file: string; problem: string }[] } | null>(null);
  const load = (first?: boolean) => api<NonNullable<typeof r>>("GET", "/settings/gnezdo").then((x) => { setR(x); if (first) { setUrl(x.url); setKey(""); } }).catch(fail);
  useEffect(() => { void load(true); }, []);
  useEffect(() => { void load(); const h = setInterval(() => void load(), 5000); return () => clearInterval(h); }, [s]);
  const save = async (u: string, k: string, msg: Key) => { setBusy(true); try { await api("PUT", "/settings/gnezdo", { url: u, key: k }); await load(true); say(t(msg)); } catch (e) { fail(e); } setBusy(false); };
  if (!r) return null;
  return (
    <form className="frm" onSubmit={(e) => { e.preventDefault(); void save(url, key, "gnezdoOk"); }}>
      <h2>GNEZDO</h2>
      <p>{t("gnezdoHint")}</p>
      <label>{t("gnezdoAddress")}<input value={url} required placeholder="http://streznik:8090" onChange={(e) => setUrl(e.target.value)} /></label>
      <KeyBox name={t("gnezdoKeyL")} value={key} hint={r.hasKey ? "••••••••" : "gzcut_…"} set={setKey} />
      {r.hasKey && <p className="sm">{t("kosKeySaved")}</p>}
      {r.url && (r.problem ? <p className="bad">{t(isKey(`e.${r.problem}`) ? `e.${r.problem}` as Key : "e.other", { url: r.url, status: r.problem })} {r.waiting > 0 && t("gnezdoWaits", { n: r.waiting })}</p> : <p className="sm">{t("gnezdoSent", { n: r.sent })} {r.waiting > 0 && t("gnezdoWaits", { n: r.waiting })}</p>)}
      {r.unknown.length > 0 && <p className="sm">{t("gnezdoUnknown", { l: r.unknown.map((x) => x.file).join(", ") })}</p>}
      <div className="row"><button className="btn main" disabled={busy}>{t("checkSave")}</button>{r.hasKey && <button type="button" className="btn bad" onClick={() => void save("", "", "gnezdoDisconnected")}>{t("kosDisconnect")}</button>}</div>
    </form>
  );
}
/** SOKOL finds files on the whole file server. It has no key; what DETEL can open is what this server has connected as well. */
interface SokolFolder { name: string; share: string; path: string; orders: string | null }
function SokolSet() {
  const { t, s, say, fail } = useDetel(), [url, setUrl] = useState(""), [paths, setPaths] = useState<Record<string, string>>({}), [busy, setBusy] = useState(false), [r, setR] = useState<{ url: string; problem: string | null; folders: SokolFolder[] } | null>(null);
  const load = () => api<NonNullable<typeof r>>("GET", "/settings/sokol").then((x) => { setR(x); setUrl(x.url); setPaths(Object.fromEntries(x.folders.map((f) => [f.name, f.path]))); }).catch(fail);
  useEffect(() => { void load(); }, [s.drawings]);   // eslint-disable-line
  const save = async (u: string, msg: Key) => { setBusy(true); try { await api("PUT", "/settings/sokol", { url: u, folders: paths }); await load(); say(t(msg)); } catch (e) { fail(e); } setBusy(false); };
  if (!r) return null;
  return (
    <form className="frm" onSubmit={(e) => { e.preventDefault(); void save(url, "sokolOk"); }}>
      <h2>SOKOL</h2>
      <p>{t("sokolHint")}</p>
      <label>{t("sokolAddress")}<input value={url} required placeholder="http://streznik:8098" onChange={(e) => setUrl(e.target.value)} /></label>
      {r.problem && <p className="bad">{t(isKey(`e.${r.problem}`) ? `e.${r.problem}` as Key : "e.other", { url: r.url, status: r.problem })}</p>}
      {r.folders.map((f) => <label key={f.name}>{t("sokolFolderL", { n: f.name })}<input value={paths[f.name] ?? ""} placeholder={f.orders === null ? `/mnt/detel/${f.name}` : ""} onChange={(e) => setPaths({ ...paths, [f.name]: e.target.value })} />
        <small>{f.share && `${f.share} · `}{t(f.path ? "sokolAll" : f.orders !== null ? "sokolOrders" : "sokolNone")}</small></label>)}
      {r.folders.length > 0 && <p className="sm">{t("sokolMore")}</p>}
      <div className="row"><button className="btn main" disabled={busy}>{t("checkSave")}</button>{r.url && <button type="button" className="btn bad" onClick={() => void save("", "sokolDisconnected")}>{t("kosDisconnect")}</button>}</div>
    </form>
  );
}
interface ApiKey { id: number; name: string; prefix: string; createdAt: string; createdBy: string; lastUsedAt: string | null }
/** Keys with which SOVA and AI agents read: unusable parts, sheets, bending. */
function Keys() {
  const { t, ask, say, fail } = useDetel(), [l, setL] = useState<ApiKey[] | null>(null), [name, setName] = useState(""), [made, setMade] = useState<{ name: string; key: string } | null>(null);
  const load = () => api<ApiKey[]>("GET", "/settings/keys").then(setL).catch(fail);
  useEffect(() => { void load(); }, []);
  const add = async (e: FormEvent) => { e.preventDefault(); try { const r = await api<{ key: string }>("POST", "/settings/keys", { name }); setMade({ name: name.trim(), key: r.key }); setName(""); await load(); } catch (x) { fail(x); } };
  // without https a browser has no clipboard for a page: the key is selected instead, to be copied by hand
  const copy = () => { const i = document.getElementById("newkey") as HTMLInputElement; i.select(); if (navigator.clipboard) navigator.clipboard.writeText(i.value).then(() => say(t("copied"))).catch(() => say(t("copyByHand"))); else say(t(document.execCommand("copy") ? "copied" : "copyByHand")); };
  if (!l) return null;
  return (
    <>
      <h2>{t("keys")}</h2><p>{t("keysHint")}</p>
      {made && <div className="mc one"><b>{t("keyFor", { n: made.name })}</b><p className="sm">{t("keyOnce")}</p><span className="f"><input id="newkey" readOnly value={made.key} aria-label={t("keyFor", { n: made.name })} onFocus={(e) => e.target.select()} /><button className="btn" onClick={copy}>{t("copy")}</button></span></div>}
      {l.length > 0 && <div className="tbl"><table><thead><tr><th>{t("name")}</th><th>{t("kosKeyL")}</th><th>{t("made")}</th><th>{t("lastUsed")}</th><th /></tr></thead>
        <tbody>{l.map((k) => <tr key={k.id}><td><b>{k.name}</b></td><td>{k.prefix}…</td><td>{when(k.createdAt)}, {k.createdBy}</td><td>{k.lastUsedAt ? when(k.lastUsedAt) : t("never")}</td>
          <td><button className="btn s bad" aria-label={t("removeX", { n: k.name })} onClick={() => ask(t("removeKeyQ", { n: k.name }), t("removeKeyT"), [{ t: t("remove"), icon: "x", run: () => { api("DELETE", `/settings/keys/${k.id}`).then(load).catch(fail); } }])}>{t("remove")}</button></td></tr>)}</tbody></table></div>}
      <form className="addu" onSubmit={(e) => void add(e)}><b>{t("newKey")}</b><input required maxLength={60} value={name} placeholder={t("keyName")} aria-label={t("keyName")} onChange={(e) => setName(e.target.value)} /><button className="btn main">{t("makeKey")}</button></form>
      <p className="sm">{t("keysSova", { u: location.origin })}</p><p className="sm">{t("keysAi", { u: `${location.origin}/mcp` })}</p>
    </>
  );
}

function Device() {
  const { t, s, theme, setTheme } = useDetel(), [d, setD] = useState({ ...device });
  const set = (p: Partial<typeof device>) => { setDevice(p); setD({ ...device }); };
  return (
    <>
      <h2>{t("thisDevice")}</h2>
      <p>{t("deviceHint")}</p>
      <Seg label={t("home")} hint={t("homeHint")} value={String(d.home)} options={[["0", t("none")], ...s.machines.filter((m) => m.see || m.id === d.home).map((m): [string, string] => [String(m.id), m.name])]} set={(v) => set({ home: +v, ...(v === "0" ? { lock: false } : {}) })} />
      {d.home > 0 && <Seg label={t("lock")} hint={t("lockHint")} value={d.lock ? "1" : ""} options={[["", t("lockNo")], ["1", t("lockYes")]]} set={(v) => set({ lock: !!v })} />}
      <Seg label={t("input")} hint={t(`inT.${d.input}`)} value={d.input} options={INPUTS.map((k) => [k, t(`in.${k}`)])} set={(input) => set({ input })} />
      <div className="opt"><label htmlFor="screen"><b>{t("screen")}</b><small>{t("screenHint")}</small></label><select id="screen" value={d.screen} onChange={(e) => set({ screen: +e.target.value })}>{SCREENS.map((x) => <option key={x} value={x}>{x ? `${String(x).replace(".", ",")}"` : t("in.auto")}</option>)}</select></div>
      <div className="opt"><div><b>{t("zoomUi")}</b><small>{t("zoomNow", { u: Math.round(ui.u * 100), t: Math.round(ui.t * 100) })}</small></div><div className="stepz"><button className="btn sq" aria-label={t("smallerUi")} disabled={d.zoom <= 60} onClick={() => set({ zoom: d.zoom - 10 })}>−</button><output>{d.zoom} %</output><button className="btn sq" aria-label={t("biggerUi")} disabled={d.zoom >= 160 || ui.most} onClick={() => set({ zoom: d.zoom + 10 })}>+</button></div></div>
      <Seg label={t("buttons")} value={d.size} options={SIZES.map((k) => [k, t(`sz.${k}`)])} set={(size) => set({ size })} />
      <Seg label={t("pages")} hint={t("pagesHint")} value={d.tabs ? "1" : ""} options={[["", t("pagesMenu")], ["1", t("pagesTabs")]]} set={(v) => set({ tabs: !!v })} />
      <Seg label={t("theme")} hint={t("themeHint")} value={theme} options={(["light", "dark", "auto"] as const).map((k) => [k, t(`th.${k}`)])} set={setTheme} />
    </>
  );
}

const KINDS: Kind[] = ["laser", "plasma", "cnc", "bend"];
type Found = { id: number; programs: number; jobs: number };
/** The machines: the buttons on the left, each cutting machine with its own folder of programs. */
function Machines() {
  const { t, fail } = useDetel(), [list, setList] = useState<MachineSet[] | null>(null), [open, setOpen] = useState<number | null>(null), [users, setUsers] = useState<User[]>([]);
  const load = () => api<MachineSet[]>("GET", "/machines").then(setList).catch(fail);
  useEffect(() => { void load(); api<User[]>("GET", "/users").then(setUsers).catch(fail); }, []);   // eslint-disable-line
  const who = (m: MachineSet) => users.filter((u) => u.role !== "admin" && m.people.includes(u.id)).map((u) => u.name).join(", ");
  const move = (i: number, by: number) => { const l = [...list!]; [l[i], l[i + by]] = [l[i + by], l[i]]; setList(l); api("PUT", "/machines/order", { ids: l.map((m) => m.id) }).catch(fail); };
  if (!list) return null;
  return (
    <section className="cardx">
      <h2>{t("machines")}</h2><p>{t("machinesHint")}</p>
      {list.map((m, i) => <div key={m.id} className="mc one">
        <div className="mh"><Icon n={KIND_ICON[m.kind]} /><b>{m.name}</b><span className="sm">{t(`k.${m.kind}`)}{m.kind !== "bend" && ` · ${m.dir || t("noFolderSet")}`}{!m.everyone && ` · ${t("seenBy", { n: who(m) || t("adminsOnly") })}`}</span>
          <button className="btn sq s" disabled={!i} aria-label={t("earlier", { n: m.name })} onClick={() => move(i, -1)}><Icon n="up" /></button><button className="btn sq s" disabled={i === list.length - 1} aria-label={t("later", { n: m.name })} onClick={() => move(i, 1)}><Icon n="down" /></button>
          <button className="btn s" aria-expanded={open === m.id} aria-label={t("editX", { n: m.name })} onClick={() => setOpen(open === m.id ? null : m.id)}>{t("edit")}</button></div>
        {open === m.id && <MachineForm m={m} users={users} done={() => { setOpen(null); void load(); }} />}
      </div>)}
      {open === 0 ? <div className="mc one"><MachineForm users={users} done={() => { setOpen(null); void load(); }} /></div> : <button className="btn main" onClick={() => setOpen(0)}>+ {t("addMachine")}</button>}
    </section>
  );
}

function MachineForm({ m, users, done }: { m?: MachineSet; users: User[]; done: () => void }) {
  const { t, ask, say, fail, open, close } = useDetel(), [v, setV] = useState({ name: m?.name ?? "", kind: m?.kind ?? ("laser" as Kind), dir: m?.dir ?? "", jobDir: m?.jobDir ?? "", ext: m?.ext ?? "nc cnc ncp", days: String(m?.days ?? 60), auto: m?.auto ?? true, tableW: String(m?.tableW ?? 3000), tableH: String(m?.tableH ?? 1500), everyone: m?.everyone ?? true, people: m?.people ?? [], format: undefined as string | undefined }), [nc, setNc] = useState(m?.reads ?? null), took = useRef<{ format: string; name: string; can: string[] } | null>(null), file = useRef<HTMLInputElement>(null), [busy, setBusy] = useState(false);
  const put = (p: Partial<typeof v>) => setV((x) => ({ ...x, ...p })), cuts = v.kind !== "bend", some = users.filter((u) => u.role !== "admin");
  const save = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true);
    try { const r = await api<Found>(m ? "PUT" : "POST", `/machines${m ? `/${m.id}` : ""}`, { ...v, days: Math.max(1, Math.round(+v.days) || 60), tableW: Math.max(0, Math.round(+v.tableW) || 0), tableH: Math.max(0, Math.round(+v.tableH) || 0) }); say(cuts && v.dir ? t("machineFound", { n: r.programs, j: r.jobs }) : t("saved")); done(); } catch (x) { fail(x); setBusy(false); }
  };
  // what programs are written for: what is built in, nothing that is known, or a file made for this machine
  const from = v.format === undefined ? nc?.from ?? "built" : v.format === "" ? "built" : v.format === "other" ? "other" : "file", own = took.current ?? (m?.reads?.from === "file" ? { format: undefined, name: m.reads.name, can: m.reads.can } : null);
  const can = from === "other" ? [] : from === "file" ? own?.can ?? [] : v.kind === "laser" ? ["turn", "one"] : [];
  const bring = async (f: File) => { try { const r = await api<{ format: string; name: string; can: string[] }>("POST", "/machines/format", f); took.current = r; setNc({ name: r.name, can: r.can, from: "file" }); put({ format: r.format }); say(t("formatRead", { n: r.name })); } catch (x) { fail(x); } };
  const dir = (k: "dir" | "jobDir", hint: Key) => <label className="w">{t(k === "dir" ? "dir" : "jobDir")}<span className="f"><input aria-label={t(k === "dir" ? "dir" : "jobDir")} value={v[k]} placeholder="/mnt/detel/laser" onChange={(e) => put({ [k]: e.target.value })} /><button type="button" className="btn" onClick={() => open(<Folders at={v[k]} take={(p) => { put({ [k]: p }); close(); }} />)}><Icon n="folder" />{t("browse")}</button></span><small>{t(hint)}</small></label>;
  return (
    <form className="mf" onSubmit={(e) => void save(e)}>
      <label>{t("name")}<input required maxLength={30} value={v.name} onChange={(e) => put({ name: e.target.value })} /></label>
      <label>{t("kind")}<select value={v.kind} onChange={(e) => put({ kind: e.target.value as Kind })}>{KINDS.map((k) => <option key={k} value={k}>{t(`k.${k}`)}</option>)}</select></label>
      {cuts ? <>{dir("dir", "dirHint")}{dir("jobDir", "jobDirHint")}
        <label>{t("ext")}<input value={v.ext} onChange={(e) => put({ ext: e.target.value })} /><small>{t("extHint")}</small></label><label>{t("days")}<input type="number" min={1} max={3650} value={v.days} onChange={(e) => put({ days: e.target.value })} /><small>{t("daysHint")}</small></label>
        <div className="w ctl"><label>{t("control")}<span className="f"><select value={from} onChange={(e) => put({ format: e.target.value === "built" ? "" : e.target.value === "other" ? "other" : own?.format })}><option value="built">{t("controlBuilt", { k: t(`k.${v.kind}`) })}</option>{own && <option value="file">{t("controlFile", { n: own.name })}</option>}<option value="other">{t("controlOther")}</option></select>
          <button type="button" className="btn" onClick={() => file.current?.click()}>{t("controlImport")}</button></span></label><input ref={file} type="file" hidden accept=".zip,.json" aria-label={t("controlImport")} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void bring(f); }} />
          <p className="sm">{can.length ? t("controlCan", { l: can.map((x) => t(x === "turn" ? "turn" : "one")).join(", ") }) : t("controlShows")} {t("controlHint")}</p></div>
        {can.includes("turn") && <><label>{t("tableW")}<input type="number" min={0} max={100000} value={v.tableW} onChange={(e) => put({ tableW: e.target.value })} /></label><label>{t("tableH")}<input type="number" min={0} max={100000} value={v.tableH} onChange={(e) => put({ tableH: e.target.value })} /></label><p className="w sm">{t("tableHint")}</p></>}
        <label className="w ckb"><input type="checkbox" checked={v.auto} onChange={(e) => put({ auto: e.target.checked })} /><span>{t("auto")}<small>{t("autoHint")}</small></span></label></> : <p className="w sm">{t("bendHint")}</p>}
      <div className="w who"><Seg label={t("whoSees")} hint={t("whoSeesHint")} value={v.everyone ? "1" : ""} options={[["1", t("whoAll")], ["", t("whoSome")]]} set={(x) => put({ everyone: !!x })} />
        {!v.everyone && (some.length ? <div className="ppl" role="group" aria-label={t("whoSees")}>{some.map((u) => <label key={u.id} className="ckb"><input type="checkbox" checked={v.people.includes(u.id)} onChange={(e) => put({ people: e.target.checked ? [...v.people, u.id] : v.people.filter((x) => x !== u.id) })} /><span>{u.name}</span></label>)}</div> : <p className="sm">{t("whoNobody")}</p>)}</div>
      <div className="w two"><button className="btn main" disabled={busy}>{t("save")}</button><button type="button" className="btn" onClick={done}>{t("cancel")}</button>{m && <button type="button" className="btn bad" onClick={() => ask(t("removeMachineQ", { n: m.name }), t("removeMachineT"), [{ t: t("remove"), icon: "x", run: () => { api("DELETE", `/machines/${m.id}`).then(done).catch(fail); } }])}>{t("remove")}</button>}</div>
    </form>
  );
}

/** Chooses a folder of the server. */
function Folders({ at, take }: { at: string; take: (p: string) => void }) {
  const { t, close } = useDetel(), [r, setR] = useState<{ path: string; up: string | null; dirs: string[] } | null>(null), [bad, setBad] = useState("");
  const go = (p: string, first?: boolean) => { api<{ path: string; up: string | null; dirs: string[] }>("GET", `/folders?path=${encodeURIComponent(p)}`).then((x) => { setR(x); setBad(""); }).catch((e: unknown) => { if (first) go("/"); else setBad(errorText(e)); }); };
  useEffect(() => go(at || "/mnt", true), []);   // eslint-disable-line
  return (
    <>
      <h2>{t("folderChoose")}</h2><p>{t("folderOn")}</p>
      {r && <><p className="path">{r.path}</p><div className="fb">{r.up && <button className="btn l" onClick={() => go(r.up!)}><Icon n="up" />{t("folderUp")}</button>}{r.dirs.map((d) => <button key={d} className="btn l" onClick={() => go((r.path === "/" ? "" : r.path) + "/" + d)}><Icon n="folder" />{d}</button>)}{!r.dirs.length && <p className="sm">{t("folderEmpty")}</p>}</div></>}
      {bad && <p className="bad" role="alert">{bad}</p>}
      <div className="two"><button className="btn main" disabled={!r} onClick={() => take(r!.path)}>{t("folderTake")}</button><button className="btn" onClick={close}>{t("cancel")}</button></div>
    </>
  );
}

function DrawingsSet() {
  const { t, say, fail, open, close } = useDetel(), [path, setPath] = useState(""), [tools, setTools] = useState<{ dxf: boolean; dwg: boolean } | null>(null), [busy, setBusy] = useState(false);
  useEffect(() => { api<{ path: string; tools: { dxf: boolean; dwg: boolean } }>("GET", "/settings/drawings").then((r) => { setPath(r.path); setTools(r.tools); }).catch(fail); }, [fail]);
  if (!tools) return null;
  const save = async () => { setBusy(true); try { const r = await api<{ folders: number }>("PUT", "/settings/drawings", { path }); say(path.trim() ? t("drawingsOk", { n: r.folders }) : t("drawingsOff")); } catch (e) { fail(e); } setBusy(false); };
  return (
    <form className="frm" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <h2>{t("drawingsFolder")}</h2>
      <p>{t("drawingsHint")}</p>
      <label>{t("drawingsPathL")}<span className="f"><input aria-label={t("drawingsPathL")} value={path} placeholder="/mnt/narocila" onChange={(e) => setPath(e.target.value)} /><button type="button" className="btn" onClick={() => open(<Folders at={path} take={(p) => { setPath(p); close(); }} />)}><Icon n="folder" />{t("browse")}</button></span></label>
      <button className="btn main" disabled={busy}>{t("checkSave")}</button>
      <ul className="works">
        <li>PDF, PNG, JPG, STEP<small className="good">✓ {t("works")}</small></li>
        <li>DXF<small className={tools.dxf ? "good" : "bad"}>{tools.dxf ? `✓ ${t("works")}` : t("e.noEzdxf")}</small></li>
        <li>DWG<small className={tools.dwg ? "good" : "bad"}>{tools.dwg ? `✓ ${t("works")}` : t("e.noOda")}</small></li>
      </ul>
    </form>
  );
}

function History() {
  const { t, s, fail } = useDetel(), [list, setList] = useState<Ev[] | null>(null), [end, setEnd] = useState(false);
  useEffect(() => { let on = true; api<Ev[]>("GET", "/history").then((l) => { if (on) { setList(l); setEnd(l.length < 100); } }).catch(fail); return () => { on = false; }; }, [s, fail]);
  const more = () => api<Ev[]>("GET", `/history?before=${list![list!.length - 1].id}`).then((l) => { setList([...list!, ...l]); setEnd(l.length < 100); }).catch(fail);
  if (!list) return null;
  return (
    <>
      <h2>{t("history")}</h2><p>{t("historyHint")}</p>
      <div className="tbl"><table><thead><tr><th>{t("whenC")}</th><th>{t("who")}</th><th>{t("machine")}</th><th>{t("what")}</th></tr></thead>
        <tbody>{list.map((e) => <tr key={e.id} className={e.undone ? "off" : undefined}><td>{when(e.at)}</td><td>{e.by}</td><td>{e.machine}</td><td className="wrap">{eventText(t, e.act, e.args)}{e.undone && `, ${t("undone")}`}</td></tr>)}</tbody></table></div>
      {!list.length && <p>{t("noHistory")}</p>}
      {!end && list.length > 0 && <button className="btn" onClick={() => void more()}>{t("showOlder")}</button>}
    </>
  );
}

const ROLES: Role[] = ["viewer", "operator", "admin"];
