import { useEffect, type ReactNode } from "react";
import { SAMPLES, address } from "../lib/samples";
import { date, parse } from "../lib/time";
import { FileLook } from "../parts/Drop";

/** The pictures come from web/make_guide.mjs. The README shows the same ones. */
function Step({ id, title, picture, alt, children }: { id: string; title: string; picture?: string; alt?: string; children: ReactNode }) {
  return (
    <section className="guide-step" id={id}>
      <div><h2>{title}</h2>{children}</div>
      {picture && <a href={`./guide/${picture}.webp`} target="_blank" rel="noreferrer" aria-label={`Open the picture in full size: ${alt}`}><img src={`./guide/${picture}.webp`} alt={alt} width={1200} height={800} loading="lazy" /></a>}
    </section>
  );
}

export function Guide({ online, part }: { online: boolean; part?: string }) {
  useEffect(() => { if (part) document.getElementById(part)?.scrollIntoView(); }, [part]);
  return (
    <div className="page guide">
      <section className="intro">
        <h1>How to use Downtime Inspector</h1>
        <p className="lead">Three clicks for a quick look. Everything after that is for machines you want to watch.</p>
      </section>

      <Step id="file" title="1. Add a file" picture="start" alt="The start page with the example files on the left and the place for your own file">
        <p>Click a real example on the left, or add your own file. One file at a time: .csv, .tsv or .txt, 60 to 1 million lines.</p>
      </Step>
      <section className="guide-files"><h2>How your file should look</h2><FileLook /></section>

      <Step id="inspect" title="2. Look at the chart and click Inspect" picture="inspect" alt="The chart with the unusual places marked and named">
        <p>Drag over the chart or use the buttons to zoom. Then click “Inspect”. Each unusual place is marked and named on the chart.</p>
      </Step>

      <Step id="answer" title="3. Read the answer and save the PDF" picture="answer" alt="The answer with the columns label, type and explanation">
        <ul>
          <li><strong>Label:</strong> anomaly or normal.</li>
          <li><strong>Type:</strong> short spike or drop, sudden or slow change, or a value that stands still.</li>
          <li><strong>Explanation:</strong> what happened, and what is usual. Click it to see the place on the chart.</li>
        </ul>
        <p>“Save PDF” and “Share PDF” put the charts and the answer on paper. This looks back: it does not say how early a warning would have come, and it does not know the reason.</p>
      </Step>

      <section className="intro"><h2>Would a warning have come in time?</h2><p>For this we need the dates of past stops. Open <a href="#/check">Past stops</a> with the same file.</p></section>

      <Step id="past" title="4. Tell us about the past" picture="history" alt="The readings, a line at the end of the calm time, and the fields for stops">
        <ul>
          <li><strong>Healthy time:</strong> move the slider to the end of a time in which the machine ran well. We learn from it what is normal.</li>
          <li><strong>Stops:</strong> add the start and end of each stop after that time.</li>
          <li><strong>Kind of machine:</strong> this chooses the advice you get with a warning.</li>
          <li><strong>Costs:</strong> only if you want an estimate in money. Replace the example prices with your own.</li>
        </ul>
        <p>Then click “Check my history”.</p>
      </Step>

      <Step id="result" title="5. Read the result" picture="result" alt="The result page with the answer in one sentence, the slider and the history">
        <p>The first sentence is the answer: how many stops we would have noticed, how early, and with how many false alarms.</p>
        <ul>
          <li>Move the slider to choose how many false alarms you accept. Fewer false alarms also mean that more is missed.</li>
          <li>Read “How far you can trust this”. It says when a simple limit is just as good, or when luck could do the same.</li>
          <li>Remember the strictness marked “(used)” under “All settings we tried”. You need it for the monitor.</li>
        </ul>
      </Step>

      <Step id="warnings" title="6. Look at the warnings" picture="warnings" alt="One warning with its chart, what happened and what to check first">
        <p>Each warning says what happened, since when, and what to check first. A possible cause is always a guess, never a proof.</p>
        <p>Warnings without a stop after them are marked as false alarms.</p>
      </Step>

      <Step id="report" title="7. Show it to your boss" picture="report" alt="The report on one page">
        <p>The report puts everything on one page, with its limits. Click “Print or save as PDF”.</p>
      </Step>

      <section className="intro"><h2>Watch a machine day and night</h2>
        <p>{online ? <>This online version cannot do it, because a browser is not always open. <a href="https://github.com/ubaidur404786/downtime-inspector#run-it-with-docker">Install your own free copy with Docker</a>, then follow these steps.</> : <>Open <a href="#/monitor">Monitor</a> and make your login. Then follow these steps.</>}</p></section>

      <Step id="machine" title="8. Add the machine" picture="connect" alt="The page of a new machine with an example of how a device sends readings">
        <p>Give it a name, the kind of machine and the strictness from step 5. You get a device key, which is shown only once. Your device sends its readings with this key.</p>
        <p>The machine first learns what is normal, for a week if you do not change it. In this time there are no warnings about unusual readings.</p>
      </Step>

      <Step id="live" title="9. Answer the warnings" picture="monitor" alt="The monitor with open warnings and the buttons to say what you found">
        <p>Open warnings are on top. Look at the machine, then say what you found: checked, repair planned, solved or false alarm. So you always see how many warnings were useful.</p>
        <p>You are also warned when a machine sends nothing any more.</p>
      </Step>

      <Step id="messages" title="10. Get a message" picture="messages" alt="The page for email addresses and a webhook">
        <p>Write down who gets an email, or a webhook address for a chat program. Then send a test message and look if it arrived. Emails need a mail server, the README shows how to set it.</p>
      </Step>

      <section className="guide-files" id="files"><h2>Real example files</h2>
        <p>Nobody invented these readings. We only changed the column names, and reduced the compressor to one reading per minute.</p>
        <div className="scroll"><table><thead><tr><th>File</th><th>What it is</th><th>What the source reports</th><th>Source</th></tr></thead><tbody>
          {SAMPLES.map((s) => <tr key={s.file}><td><a href={address(s)} download>{s.file}.csv</a></td><td>{s.about}</td><td>{s.known.map((k) => <div key={k.from}>{k.what}, {date((parse(k.from) + parse(k.to)) / 2)}</div>)}</td><td><a href={s.url} target="_blank" rel="noreferrer">{s.source}</a></td></tr>)}
        </tbody></table></div>
        <p className="hint">The Numenta files are shared under <a href="./samples/LICENSE-NAB.txt">this license</a>.</p></section>
    </div>
  );
}
