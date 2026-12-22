"""Run in the backend container. No outbound requests or real secrets required."""
import os
import time
from unittest.mock import patch, Mock

import bus
import horoscope
import weather

keys = {"WEATHER_API_KEY": "weather-test", "BUS_API_KEY": "bus-test",
        "HOROSCOPE_API_KEY": "stars-test"}
with patch.dict(os.environ, keys), patch("requests.get") as get:
    response = Mock()
    get.return_value = response
    hour = {"temp_c": 5, "is_day": 1, "time_epoch": time.time() + 3600,
            "condition": {"text": "Clear"}}
    day = {"date": "2026-12-23", "hour": [hour],
           "day": {"mintemp_c": 0, "maxtemp_c": 10, "daily_chance_of_rain": 30,
                   "condition": {"text": "Rain"}}}
    response.json.return_value = {
        "location": {"name": "Busan", "region": "Busan"},
        "current": dict(hour, last_updated_epoch=time.time()),
        "forecast": {"forecastday": [day, day]}}
    result = weather.fetch_forecast(35.18, 129.08)
    assert result["provider"] == "WeatherAPI" and result["now"]["temp"] == 5
    assert get.call_args.kwargs["params"]["key"] == "weather-test"
    assert get.call_args.kwargs["params"]["q"] == "35.18,129.08"
    response.json.return_value = {"horoscope": "hello"}
    assert horoscope.fetch_horoscope("aries") == "hello"
    assert get.call_args.kwargs["headers"]["X-Api-Key"] == "stars-test"
    response.content = b"<msg><itemList><rtNm>104</rtNm></itemList></msg>"
    assert bus._api_items("stationinfo", "getStationByUid", {"arsId": "02005"})[0]["rtNm"] == "104"
    assert get.call_args.kwargs["params"]["ServiceKey"] == "bus-test"
    assert get.call_count == 3
print("PASS environment credentials for weather, bus and horoscope")
