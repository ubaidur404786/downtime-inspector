# Downtime Inspector

**Know before it breaks.**

Finds unusual behaviour in machine readings and says what happened, since when, and what to check first.

**Try it, free and without an account:** https://ubaidur404786.github.io/downtime-inspector/

The online app runs completely in your browser. Your file is not sent anywhere. The first start loads Python and can take up to a minute.

| Folder | What is in it |
|---|---|
| [core/](core) | Reads files, learns what is normal, finds and explains problems. No web server, no database |
| [api/](api) | FastAPI around the core |
| [web/](web) | React app: check a file, see the result, the warnings and a report to print |

## Run it with Docker

You only need [Docker](https://docs.docker.com/get-started/get-docker/). Python and Node are inside the image.

```
git clone https://github.com/ubaidur404786/downtime-inspector
cd downtime-inspector
docker compose up
```

Open http://localhost:8000. The first start builds the image and takes some minutes. After that it works without internet.

| What | Command |
|---|---|
| Start in the background | `docker compose up -d` |
| Stop | `docker compose down` |
| Use changed code | `docker compose up --build` |
| Run all tests | `docker compose run --rm --build test` |

Files are only kept in memory. Only your own computer can open the app: there is no login yet, so do not open it to a network. For another port, write `DOWNTIME_PORT=9000` into a file called `.env`.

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
- It helps to plan repairs. It is not a safety system.

From the maker of [Anomaly Inspector](https://ubaidur404786.github.io/anomaly-inspector/).
