# Downtime Inspector

**Know before it breaks.**

Finds unusual behaviour in machine readings and says what happened, since when, and what to check first.

**Try it, free and without an account:** https://ubaidur404786.github.io/downtime-inspector/

The online app runs completely in your browser. Your file is not sent anywhere. The first start loads Python and can take up to a minute.

![The result page: how many stops we would have noticed, how early, and with how many false alarms](web/public/guide/result.webp)

*The pictures show the pump example. Its readings are invented.*

| Folder | What is in it |
|---|---|
| [core/](core) | Reads files, learns what is normal, finds and explains problems. No web server, no database |
| [api/](api) | FastAPI around the core, and the monitor: database, login, messages |
| [web/](web) | React app: check a file, see the result, the warnings and a report to print, and watch machines |
| [device/](device) | Example of a device that sends its readings |

## How to use it

The app has the same guide with more details under **Guide**.

**1. Choose a file.** Click an example, or take your own CSV file: names in the first line, one column with date and time, one column with numbers for each sensor. At most 1 million lines, and the first 8 columns with numbers are used.

```
time,temperature,vibration
2026-01-05 00:00,54.5,1.85
2026-01-05 00:10,54.7,1.73
```

**2. Tell us about the past.** Say until when the machine was healthy, when it stopped, and what kind of machine it is. Then click “Check my history”.

![The readings, the end of the calm time and the dates of the stops](web/public/guide/history.webp)

**3. Read the result.** The first sentence is the answer. Move the slider to choose how many false alarms you accept. Remember the strictness marked “(used)” for the monitor.

**4. Look at the warnings.** Each one says what happened, since when, and what to check first. A possible cause is always a guess.

![One warning with its chart and the first steps](web/public/guide/warnings.webp)

**5. Print the report** for your boss, on one page and with its limits.

**6. Watch the machine day and night**, in your own copy with Docker. Add the machine, connect a device, and say what you found when a warning comes.

![The monitor with open warnings, here with recorded data](web/public/guide/monitor.webp)

### Example files to download

| File | Healthy until | Stops | Kind of machine |
|---|---|---|---|
| [pump.csv](https://ubaidur404786.github.io/downtime-inspector/samples/pump.csv), invented readings | 9 Feb 2026, 00:00 | 10 Mar 2026, 14:00 to 23:00, and 22 Apr 2026, 09:00 to 21:00 | Any machine |
| [compressor.csv](https://ubaidur404786.github.io/downtime-inspector/samples/compressor.csv), real readings of a train | 1 Mar 2020, 00:00 | 18 Apr 2020, 00:00 to 23:59 | Compressed air: column `idle`, it works when the value is low |
| [machine_temperature_system_failure.csv](https://github.com/numenta/NAB/blob/master/data/realKnownCause/machine_temperature_system_failure.csv), real temperature of a large industrial machine, on the page of the Numenta benchmark | 9 Dec 2013, 00:00 | 16 Dec 2013, 17:25 (planned) and 8 Feb 2014, 14:30 (failure). The end is not published, we used one day later | Any machine |

On the last file we noticed both stops, 8.4 and 14.5 hours before, with 2 false alarms in 72.6 days. These are only two stops, and the setting was chosen on the same data.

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

Open http://localhost:5181 and click an example, or choose your own CSV file. This is the **Downtime Check**: add the dates of past stops, and it says how many we would have noticed, how early, with how many false alarms, and what that is worth. It also says when the result may be luck, or when a simple limit is just as good. Other programs can use the API directly: http://localhost:8000/docs.

The page “Compare 3 answers” shows saved answers of XGBoost, [our fine-tuned Qwen3-1.7B](https://huggingface.co/ubaidii123/rats-qwen3-1.7b) and the original Qwen3-1.7B on 5 example signals that we made ourselves. They never decide about your file.

The compressor example is a part of the [MetroPT-3 dataset](https://archive.ics.uci.edu/dataset/791/metropt+3+dataset) (CC BY 4.0), reduced to one reading per minute. The pump example is invented (`web/make_samples.py`).

## The online app

`npm run build:pages` builds it. It loads [Pyodide](https://pyodide.org) (Python for the browser) from a public server and runs the same `core/` files as the API. On both examples, all numbers were equal to those of the API. [The workflow](.github/workflows/pages.yml) tests and publishes it after each push to `main`.

## Extend it

- **New pictures for the guide:** `node web/make_guide.mjs ADDRESS NAME PASSWORD`, with the app running and machines in the monitor.
- **New kind of machine:** add a YAML file in [core/downtime/packs](core/downtime/packs) with causes and steps.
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
