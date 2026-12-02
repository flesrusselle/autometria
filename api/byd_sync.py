import asyncio
import json
import os
from http.server import BaseHTTPRequestHandler

import certifi

os.environ.setdefault("SSL_CERT_FILE", certifi.where())

from pybyd import BydClient, BydConfig  # noqa: E402


async def fetch_byd_telemetry() -> dict:
    username = os.environ.get("BYD_USERNAME", "").strip()
    password = os.environ.get("BYD_PASSWORD", "").strip()
    if not username or not password:
        return {"ok": False, "error": "BYD_USERNAME or BYD_PASSWORD not configured"}

    config = BydConfig(
        username=username,
        password=password,
        base_url=os.environ.get("BYD_BASE_URL", "https://dilinkappoversea-sg.byd.auto"),
        country_code=os.environ.get("BYD_COUNTRY_CODE", "PH"),
        time_zone=os.environ.get("BYD_TIME_ZONE", "Asia/Manila"),
        mqtt_enabled=False,
    )

    async with BydClient(config) as client:
        vehicles = await client.get_vehicles()
        if not vehicles:
            return {"ok": False, "error": "No vehicles found on BYD account"}

        vin = vehicles[0].vin
        rt = await client.get_vehicle_realtime(vin)

        tire_pressure = {
            k: v
            for k, v in {
                "fl": getattr(rt, "left_front_tire_pressure", None),
                "fr": getattr(rt, "right_front_tire_pressure", None),
                "rl": getattr(rt, "left_rear_tire_pressure", None),
                "rr": getattr(rt, "right_rear_tire_pressure", None),
            }.items()
            if v is not None
        }

        return {
            "ok": True,
            "modelName": getattr(vehicles[0], "model_name", None),
            "odometerKm": getattr(rt, "total_mileage", None),
            "batterySocPercent": getattr(rt, "elec_percent", None),
            "evRangeKm": getattr(rt, "ev_endurance", None),
            "fuelPercent": getattr(rt, "oil_percent", None),
            "fuelRangeKm": getattr(rt, "oil_endurance", None),
            "combinedRangeKm": getattr(rt, "endurance_mileage", None),
            "tirePressure": tire_pressure or None,
        }


class handler(BaseHTTPRequestHandler):
    def do_POST(self):
        expected_secret = os.environ.get("AUTH_SECRET", "").strip()
        provided_secret = self.headers.get("x-internal-sync-secret", "").strip()

        if not expected_secret or provided_secret != expected_secret:
            self._send_json(401, {"ok": False, "error": "Unauthorized"})
            return

        try:
            result = asyncio.run(fetch_byd_telemetry())
            status = 200 if result.get("ok") else 502
            self._send_json(status, result)
        except Exception as exc:
            self._send_json(500, {"ok": False, "error": str(exc)})

    def _send_json(self, status_code: int, payload: dict):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status_code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)
