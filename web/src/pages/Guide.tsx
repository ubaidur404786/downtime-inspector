import { useEffect, type ReactNode } from "react";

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
        <p className="lead">First test it on your past. If the result is good, let it watch the machine. The pictures show our pump example, whose readings are invented.</p>
        <p className="run"><a className="button" href="#/check">Check my data</a></p>
      </section>

      <Step id="file" title="1. Choose a file" picture="check" alt="The start page with the button for a CSV file and two examples">
        <p>Click an example to look around first, or choose your own CSV file. The file needs names in the first line, one column with date and time, and one column with numbers for each sensor:</p>
        <pre>{"time,temperature,vibration\n2026-01-05 00:00,54.5,1.85\n2026-01-05 00:10,54.7,1.73"}</pre>
        <ul>
          <li>At most 1 million lines. The first 8 columns with numbers are used.</li>
          <li>Take some months, with at least one stop in them. Without a stop we can only count alarms.</li>
        </ul>
      </Step>

      <Step id="past" title="2. Tell us about the past" picture="history" alt="The readings, a line at the end of the calm time, and the fields for stops">
        <ul>
          <li><strong>Healthy time:</strong> move the slider to the end of a time in which the machine ran well. We learn from it what is normal.</li>
          <li><strong>Stops:</strong> add the start and end of each stop after that time.</li>
          <li><strong>Kind of machine:</strong> this chooses the advice you get with a warning.</li>
          <li><strong>Costs:</strong> only if you want an estimate in money. Replace the example prices with your own.</li>
        </ul>
        <p>Then click “Check my history”.</p>
      </Step>

      <Step id="result" title="3. Read the result" picture="result" alt="The result page with the answer in one sentence, the slider and the history">
        <p>The first sentence is the answer: how many stops we would have noticed, how early, and with how many false alarms.</p>
        <ul>
          <li>Move the slider to choose how many false alarms you accept. Fewer false alarms also mean that more is missed.</li>
          <li>Read “How far you can trust this”. It says when a simple limit is just as good, or when luck could do the same.</li>
          <li>Remember the strictness marked “(used)” under “All settings we tried”. You need it for the monitor.</li>
        </ul>
      </Step>

      <Step id="warnings" title="4. Look at the warnings" picture="warnings" alt="One warning with its chart, what happened and what to check first">
        <p>Each warning says what happened, since when, and what to check first. A possible cause is always a guess, never a proof.</p>
        <p>Warnings without a stop after them are marked as false alarms.</p>
      </Step>

      <Step id="report" title="5. Show it to your boss" picture="report" alt="The report on one page">
        <p>The report puts everything on one page, with its limits. Click “Print or save as PDF”.</p>
      </Step>

      <section className="intro"><h2>Watch a machine day and night</h2>
        <p>{online ? <>This online version cannot do it, because a browser is not always open. <a href="https://github.com/ubaidur404786/downtime-inspector#run-it-with-docker">Install your own free copy with Docker</a>, then follow these steps.</> : <>Open <a href="#/monitor">Monitor</a> and make your login. Then follow these steps.</>}</p></section>

      <Step id="machine" title="6. Add the machine" picture="connect" alt="The page of a new machine with an example of how a device sends readings">
        <p>Give it a name, the kind of machine and the strictness from step 3. You get a device key, which is shown only once. Your device sends its readings with this key.</p>
        <p>The machine first learns what is normal, for a week if you do not change it. In this time there are no warnings about unusual readings.</p>
      </Step>

      <Step id="live" title="7. Answer the warnings" picture="monitor" alt="The monitor with open warnings and the buttons to say what you found">
        <p>Open warnings are on top. Look at the machine, then say what you found: checked, repair planned, solved or false alarm. So you always see how many warnings were useful.</p>
        <p>You are also warned when a machine sends nothing any more.</p>
      </Step>

      <Step id="messages" title="8. Get a message" picture="messages" alt="The page for email addresses and a webhook">
        <p>Write down who gets an email, or a webhook address for a chat program. Then send a test message and look if it arrived. Emails need a mail server, the README shows how to set it.</p>
      </Step>

      <section className="guide-files" id="files"><h2>Example files to download</h2>
        <p>Download a file, choose it under <a href="#/check">Check my data</a> and enter these values. The examples on that page fill them in for you.</p>
        <div className="scroll"><table><thead><tr><th>File</th><th>Healthy until</th><th>Stops</th><th>Kind of machine</th></tr></thead><tbody>
          <tr><td><a href="./samples/pump.csv" download>pump.csv</a><br />Invented readings</td><td>9 Feb 2026, 00:00</td><td>10 Mar 2026, 14:00 to 23:00<br />22 Apr 2026, 09:00 to 21:00</td><td>Any machine</td></tr>
          <tr><td><a href="./samples/compressor.csv" download>compressor.csv</a><br />Real readings of a train, from <a href="https://archive.ics.uci.edu/dataset/791/metropt+3+dataset" target="_blank" rel="noreferrer">MetroPT-3</a> (CC BY 4.0), reduced to one per minute</td><td>1 Mar 2020, 00:00</td><td>18 Apr 2020, 00:00 to 23:59</td><td>Compressed air. Column “idle”, it works when the value is low</td></tr>
          <tr><td><a href="https://github.com/numenta/NAB/blob/master/data/realKnownCause/machine_temperature_system_failure.csv" target="_blank" rel="noreferrer">machine_temperature_system_failure.csv</a><br />Real temperature of a large industrial machine, on the page of the Numenta benchmark</td><td>9 Dec 2013, 00:00</td><td>16 Dec 2013, 17:25, planned<br />8 Feb 2014, 14:30, failure<br />The end is not published, we used one day later</td><td>Any machine</td></tr>
        </tbody></table></div></section>
    </div>
  );
}
