import { useEffect, useState, type FormEvent } from "react";
import { monitor, useFresh, when } from "../../lib/monitor";

export function Messages({ name, onOut }: { name: string; onOut: () => void }) {
  const { data, setData, problem } = useFresh(monitor.messages, onOut);
  const [emails, setEmails] = useState(""), [webhook, setWebhook] = useState(""), [status, setStatus] = useState(""), [wrong, setWrong] = useState("");
  const ready = !!data;
  useEffect(() => { if (data) { setEmails(data.emails.join(", ")); setWebhook(data.webhook); } }, [ready]);
  if (!data) return problem ? <p className="error" role="alert">{problem}</p> : <p className="busy">Loading…</p>;
  const work = async (job: () => Promise<void>, done: string) => { setWrong(""); setStatus(""); try { await job(); setStatus(done); } catch (e) { setWrong((e as Error).message); } };
  const save = (e: FormEvent) => { e.preventDefault(); work(async () => setData(await monitor.targets({ emails: emails.split(/[,;\s]+/).filter(Boolean), webhook })), "Saved"); };
  const saved = data.emails.join(", ") === emails && data.webhook === webhook;
  return <>
    {problem && <p className="error" role="alert">{problem}</p>}
    <section className="intro"><h1>Who gets the warnings?</h1>
      {!data.emails.length && !data.webhook && <p className="note">Nobody gets a message yet. You only see warnings when you open this app.</p>}
      <form className="form" onSubmit={save}>
        <label className="field">Email addresses, with a comma between them <input value={emails} onChange={(e) => { setEmails(e.target.value); setStatus(""); }} />
          <small>{data.mail_server ? `Sent through ${data.mail_server}.` : "Emails need a mail server. Write it into the file .env, the README shows how. Until then emails wait."}</small></label>
        <label className="field">Webhook address <input type="url" value={webhook} onChange={(e) => { setWebhook(e.target.value); setStatus(""); }} placeholder="https://" /><small>For Slack, Mattermost or your own software.</small></label>
        {wrong && <p className="error" role="alert">{wrong}</p>}
        <p className="run"><button className="button">Save</button>
          <button type="button" className="button plain" disabled={!saved || (!data.emails.length && !data.webhook)} onClick={() => work(async () => setData(await monitor.test()), "The test message is on its way. The list below shows if it arrived.")}>Send a test message</button><span role="status">{status}</span></p>
      </form>
    </section>
    {!!data.messages.length && <section><h2>The last messages</h2><div className="scroll"><table><thead><tr><th>Time</th><th>Message</th><th>To</th><th>Result</th></tr></thead>
      <tbody>{data.messages.map((m) => <tr key={m.id}><td>{when(m.created)}</td><td>{m.title}</td><td>{m.channel === "email" ? m.target : "Webhook"}</td>
        <td>{m.sent ? "Sent" : m.given_up ? `Given up after 7 days. ${m.error}` : m.tries ? `Not sent yet, tried ${m.tries} times. ${m.error}` : "Waiting"}</td></tr>)}</tbody></table></div></section>}
    <Login name={name} onOut={onOut} />
  </>;
}

function Login({ name, onOut }: { name: string; onOut: () => void }) {
  const [old, setOld] = useState(""), [next, setNext] = useState(""), [status, setStatus] = useState(""), [wrong, setWrong] = useState("");
  const change = async (e: FormEvent) => {
    e.preventDefault(); setWrong(""); setStatus("");
    try { await monitor.password(old, next); setOld(""); setNext(""); setStatus("Changed. All other browsers were logged out."); } catch (x) { setWrong((x as Error).message); }
  };
  return (
    <section className="intro"><h2>Login</h2><p className="run"><span>You are logged in as <strong>{name}</strong>.</span><button className="button plain" onClick={() => monitor.leave().finally(onOut)}>Log out</button></p>
      <details><summary>Change the password</summary><form className="form" onSubmit={change}>
        <input type="text" autoComplete="username" value={name} readOnly hidden />
        <label className="field">Old password <input type="password" autoComplete="current-password" value={old} onChange={(e) => setOld(e.target.value)} required /></label>
        <label className="field">New password <input type="password" autoComplete="new-password" minLength={10} maxLength={200} value={next} onChange={(e) => setNext(e.target.value)} required /><small>At least 10 characters</small></label>
        {wrong && <p className="error" role="alert">{wrong}</p>}
        <p className="run"><button className="button">Change the password</button><span role="status">{status}</span></p></form></details>
    </section>
  );
}
