"""Readings from an MQTT broker. Topic: downtime/<anything>, message: {"key": "dt_...", "readings": [...]}"""
import json
import logging
import os

import paho.mqtt.client as mqtt
from pydantic import ValidationError

from .monitor import Refused

log = logging.getLogger("downtime.mqtt")


def connect(monitor, parse):
    """Starts listening if a broker is set. `parse` checks a message like the HTTP address does."""
    host = os.environ.get("DOWNTIME_MQTT_HOST")
    if not host:
        return None
    # A fixed name and no clean session: the broker keeps messages for us while we are away.
    client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id=os.environ.get("DOWNTIME_MQTT_ID") or "downtime-inspector", clean_session=False, manual_ack=True)
    if os.environ.get("DOWNTIME_MQTT_USER"):
        client.username_pw_set(os.environ["DOWNTIME_MQTT_USER"], os.environ.get("DOWNTIME_MQTT_PASSWORD"))
    if os.environ.get("DOWNTIME_MQTT_TLS") == "yes":
        client.tls_set()

    def on_connect(client, _data, _flags, reason, _properties):
        if reason.is_failure:
            log.warning("the MQTT broker refused us: %s", reason)
        else:
            client.subscribe("downtime/#", qos=1)

    def on_message(client, _data, message):
        while not monitor.stop.is_set():
            try:
                body = parse(json.loads(message.payload))
                monitor.receive(body.key, body.rows())
            except (ValueError, ValidationError, Refused) as error:
                # It would be wrong again next time, so do not ask for it again. Never log the message: it holds the key.
                log.warning("a message on %s was refused: %s", message.topic, str(error) if isinstance(error, Refused) else "it has the wrong form")
            except Exception:
                # Not saved, for example because the disk is full. Without our answer the broker keeps it.
                log.exception("a message could not be saved, next try in 5 seconds")
                monitor.stop.wait(5)
                continue
            client.ack(message.mid, message.qos)
            return

    client.on_connect, client.on_message = on_connect, on_message
    client.reconnect_delay_set(1, 60)
    client.connect_async(host, int(os.environ.get("DOWNTIME_MQTT_PORT") or 1883))
    client.loop_start()
    return client
