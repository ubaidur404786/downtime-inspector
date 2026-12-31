import { useEffect, useState, type FormEvent } from "react";
import { monitor, type Account } from "../../lib/monitor";
import type { Pack } from "../../lib/source";
import { Machines } from "./Machines";
import { Messages } from "./Messages";
import { Now } from "./Now";

const TABS = [["warnings", "Warnings now"], ["machines", "Machines"], ["messages", "Messages and login"]] as const;

export default function Monitor({ tab, detail, packs }: { tab?: string; detail?: string; packs: Pack[] }) {
  const [account, setAccount] = useState<Account>(), [problem, setProblem] = useState("");
  const look = () => monitor.account().then((a) => { setAccount(a); setProblem(""); }, (e: Error) => setProblem(e.message));
  useEffect(() => { look(); }, []);
  if (!account) return <div className="page">{problem ? <p className="error" role="alert">{problem}</p> : <p className="busy">Opening the monitor…</p>}</div>;
  if (!account.name) return <Door first={account.needs_setup} onIn={look} />;
  const at = TABS.some(([t]) => t === tab) ? tab : "warnings";
  return (
    <div className="page">
      <nav className="tabs" aria-label="Monitor">{TABS.map(([t, name]) => <a key={t} href={`#/monitor/${t}`} aria-current={t === at ? "page" : undefined}>{name}</a>)}</nav>
      {at === "warnings" && <Now detail={detail} onOut={look} />}
      {at === "machines" && <Machines detail={detail} packs={packs} onOut={look} />}
      {at === "messages" && <Messages name={account.name} onOut={look} />}
    </div>
  );
}

function Door({ first, onIn }: { first: boolean; onIn: () => void }) {
  const [name, setName] = useState(""), [password, setPassword] = useState(""), [problem, setProblem] = useState(""), [busy, setBusy] = useState(false);
  const enter = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setProblem("");
    try { await monitor.enter(first ? "setup" : "login", name, password); onIn(); } catch (x) { setProblem((x as Error).message); setBusy(false); }
  };
  return (
    <div className="page"><section className="intro">
      <h1>{first ? "Watch your machines day and night" : "Log in to the monitor"}</h1>
      <p className="lead">{first ? "Your machines send their readings here. You get a message when something becomes unusual, or when a machine goes silent. First choose a name and a password." : "The readings and warnings of your machines are only for you."}</p>
      <form className="form" onSubmit={enter}>
        <label className="field">Name <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="username" maxLength={60} required /></label>
        <label className="field">Password <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={first ? "new-password" : "current-password"} minLength={first ? 10 : 1} maxLength={200} required />
          {first && <small>At least 10 characters. It is not saved as text, so nobody can look it up for you.</small>}</label>
        {problem && <p className="error" role="alert">{problem}</p>}
        <button className="button" disabled={busy}>{first ? "Create the login" : "Log in"}</button>
      </form>
    </section></div>
  );
}
