# Downtime Inspector

**Know before it breaks.**

Finds unusual behaviour in machine readings and says what happened, since when, and what to check first.

**Try it, free and without an account:** https://ubaidur404786.github.io/downtime-inspector/

The online app runs completely in your browser. Your file is not sent anywhere. The first start loads Python and can take up to a minute.

![The chart of a real server with three unusual places marked and named](web/public/guide/inspect.webp)

| Folder | What is in it |
|---|---|
| [core/](core) | Reads files, learns what is normal, finds and explains problems. No web server, no database |
| [api/](api) | FastAPI around the core, and the monitor: database, login, messages |
| [web/](web) | React app: inspect a file, save the answer as PDF, compare with past stops, and watch machines |
| [samples/](samples) | Four real example files to download and try |
| [device/](device) | Example of a device that sends its readings |

## How to use it

The app has the same guide with more details under **Guide**.

**1. Add a file.** Click a real example on the left, or drop your own file.

![The start page with the example files on the left](web/public/guide/start.webp)

Your file should look like this. One file at a time: `.csv`, `.tsv` or `.txt`, 60 to 1 million lines.

![A CSV file as a table: names in the first line, one column with date and time, one column for each sensor](web/public/guide/csv.webp)

**2. Click Inspect.** The unusual places are marked and named on the chart. Drag over it to zoom.

**3. Read the answer** in three columns: label, type and explanation. Save it as a PDF, or share it.

![The answer with the columns label, type and explanation](web/public/guide/answer.webp)

**4. Would a warning have come in time?** Open **Past stops** with the same file and add the dates of past stops. You see which ones we would have noticed, how early, and with how many false alarms.

![How many stops we would have noticed, how early, and with how many false alarms](web/public/guide/result.webp)

**5. Watch the machine day and night**, in your own copy with Docker. Add the machine, connect a device, and say what you found when a warning comes.

![The monitor with open warnings, here with recorded data](web/public/guide/monitor.webp)

### Example files

All four are real recordings: [machine temperature](samples/machine_temperature.csv), [server CPU](samples/server_cpu.csv), [train compressor](samples/compressor.csv), [taxi passengers](samples/taxi_passengers.csv). [Sources and licenses](samples/README.md).

What Inspect finds on them, compared with what the source reports:

| File | Reported events found | Places we marked | Of these, reported by the source |
|---|---|---|---|
| Server CPU | 3 of 3 | 3 | 3 |
| Taxi passengers | 5 of 5 | 8 | 5 |
| Machine temperature | 2 of 4 | 2 | 2 |
| Train compressor | 0 of 1 | 9 | 0 |

The air leak of the compressor is missed by Inspect. The compressor rule under **Past stops** is made for it. Inspect looks back at the whole file, so these numbers say nothing about how early a warning comes.

## Run it with Docker

You only need [Docker](https://docs.docker.com/get-started/get-docker/). Python and Node are inside the image.

```
git clone https://github.com/ubaidur404786/downtime-inspector
cd downtime-inspector
docker compose up
```

Open http://localhost:8000. The first start downloads the finished image (`ghcr.io/ubaidur404786/downtime-inspector`). After that it works without internet.

| What | Command |
|---|---|
| Start in the background | `docker compose up -d` |
| Stop | `docker compose down` |
| Use changed code | `docker compose up --build` |
| Run all tests | `docker compose run --rm --build test` |

Files you check are only kept in memory. Only your own computer can open the app. For another port, write `DOWNTIME_PORT=9000` into a file called `.env`.

## Watch machines day and night

The page **Monitor** exists only in your own copy (Docker or Python), not in the online app. Make your login there first, then add a machine. You get a device key, which is shown only once. The machine first learns what is normal (one week, you can change it). In this time there are no warnings about unusual readings.

A device sends its readings like this, one or many at once:

```
POST http://localhost:8000/api/readings
X-Device-Key: dt_...
Content-Type: application/json

{"readings": [{"time": "2026-12-31T10:00:00Z", "values": {"vibration": 1.2, "temperature": 48}}]}
```

**Status 200 means saved.** With any other answer or no answer, send the same readings again: repeats do no harm. [device/laptop.py](device/laptop.py) is a complete example that watches your own computer and keeps its readings when the network is gone:

```
pip install psutil
$env:DOWNTIME_KEY = "dt_..."
python device/laptop.py
```

Copy [.env.example](.env.example) to `.env` for these settings:

| What | Settings |
|---|---|
| Emails | `DOWNTIME_SMTP_...`. The addresses and a webhook are written in the app. A message that fails is tried again for 7 days |
| MQTT | `DOWNTIME_MQTT_...`. Topic `downtime/<any name>`, QoS 1, content `{"key": "dt_...", "readings": [...]}`. `COMPOSE_PROFILES=mqtt` starts a broker too |
| Other computers and devices | `DOWNTIME_BIND=0.0.0.0`. The connection is not encrypted: use it only in a network you trust, or put a proxy with HTTPS in front. The file check needs no login |

| What | Command |
|---|---|
| Was any warning lost? Judges all saved readings again | `docker compose exec downtime-inspector python -m downtime_api.audit` |
| Forgot the password | `docker compose exec downtime-inspector python -m downtime_api.reset_login` |
| Backup into the folder `backup` | `docker compose stop`, then `docker compose cp downtime-inspector:/data backup`, then `docker compose start` |

Everything is in one SQLite file in the Docker volume `monitor`. `docker compose down` keeps it, **`docker compose down -v` deletes it**. Readings are kept for 400 days. Without Docker the file is in `.downtime-inspector` in your user folder. Hours of the day are learned in UTC, so the change to summer time can disturb machines with a strict daily rhythm.

## Run it without Docker

You need Python 3.12 and Node 22 or newer.

```
pip install -e core -e api
python -m uvicorn downtime_api.main:app --port 8000
```

In a second terminal:

```
cd web
npm install
npm run dev
```

Open http://localhost:5181. Other programs can use the API directly: http://localhost:8000/docs.

The page “Compare 3 answers” shows saved answers of XGBoost, [our fine-tuned Qwen3-1.7B](https://huggingface.co/ubaidii123/rats-qwen3-1.7b) and the original Qwen3-1.7B on 5 example signals that we made ourselves. They never decide about your file.

## The online app

`npm run build:pages` builds it. It loads [Pyodide](https://pyodide.org) (Python for the browser) from a public server and runs the same `core/` files as the API. A test checks that both give the same answers. [The workflow](.github/workflows/pages.yml) tests and publishes it after each push to `main`.

## Extend it

- **New pictures for the guide:** `node web/make_guide.mjs ADDRESS NAME PASSWORD`, with the app running and machines in the monitor.
- **New kind of machine:** add a YAML file in [core/downtime/packs](core/downtime/packs) with causes and steps.
- **New example file:** put it in [samples](samples) and add it to [web/src/lib/samples.ts](web/src/lib/samples.ts).
- **New way to find problems:** add a class with `learn` and `find` in [core/downtime/detectors](core/downtime/detectors) and list it in `__init__.py`.

## Tests

```
pip install pytest httpx2
pytest
cd web
npm test
```

## What we know, and what we do not

- In version 1 a rule for one train compressor noticed all 4 reported air leaks within about 2 hours of their reported start. In the final test it raised 1.3 false alarms per month. It is one machine. Version 2 uses the same rule and gives the same numbers on the open part of the data.
- The general method of version 2 found 80% of the problems on 14 website recordings, and only 43% of its warnings were right. It is not tested on other machines.
- The monitor was killed 19 times while two machines sent 462,184 values of recorded data: all values were saved and all 8 warnings came. A test over a full week is still open.
- It helps to plan repairs. It is not a safety system.

From the maker of [Anomaly Inspector](https://ubaidur404786.github.io/anomaly-inspector/).
