# Example files

Four real recordings. Download one, or open it directly in the [app](https://ubaidur404786.github.io/downtime-inspector/).

| File | What it is | Readings | Source and license |
|---|---|---|---|
| [machine_temperature.csv](machine_temperature.csv) | Temperature of a large industrial machine, 2013 to 2014 | every 5 minutes | [Numenta Anomaly Benchmark](https://github.com/numenta/NAB), [license](LICENSE-NAB.txt) |
| [server_cpu.csv](server_cpu.csv) | CPU usage of a server in an Amazon data centre, March 2014 | every 5 minutes | same |
| [taxi_passengers.csv](taxi_passengers.csv) | Taxi passengers in New York, 2014 to 2015 | every 30 minutes | same |
| [compressor.csv](compressor.csv) | Air compressor of a train, 2020: on or off, current, oil temperature, pressure | every minute (reduced by us) | [MetroPT-3](https://archive.ics.uci.edu/dataset/791/metropt+3+dataset), CC BY 4.0 |

In the three Numenta files we only changed the column names.

## How your own file should look

![A CSV file opened as a table: names in the first line, then one line for each moment](../web/public/guide/csv.webp)

- One file at a time: `.csv`, `.tsv` or `.txt`.
- Names in the first line, one column with date and time, one column with numbers for each sensor.
- 60 to 1 million lines. The first 8 columns with numbers are used.
