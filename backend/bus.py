"""Seoul TOPIS bus stop search and arrival API proxy."""
import os
import re
import xml.etree.ElementTree as ET

import requests
from fastapi import HTTPException

BUS_API_BASE = "https://ws.bus.go.kr/api/rest"


def _public_items(params):
    search = "stSrch" in params
    query = params.get("stSrch") or params["arsId"]
    try:
        if search:
            response = requests.post("https://topis.seoul.go.kr/map/busMap/selectBusStnList.do",
                                     data={"pageIndex": 1, "pageSize": 5, "routName": query,
                                           "jsFunction": "fn_searchBusStn"}, timeout=6)
        else:
            response = requests.get("https://topis.seoul.go.kr/map/getBusStn.do",
                                    params={"url": "/getStationByUidDetourAt", "arsId": query}, timeout=6)
        response.raise_for_status()
        rows = response.json()["rows"]
        if not isinstance(rows, list):
            raise ValueError()
        return rows
    except (requests.RequestException, ValueError, KeyError, TypeError):
        raise HTTPException(502, "서울시 버스 정보를 일시적으로 조회할 수 없습니다.")


def _api_items(service, operation, params):
    api_key = os.getenv("BUS_API_KEY", "").strip()
    if not api_key:
        return _public_items(params)
    try:
        response = requests.get(
            f"{BUS_API_BASE}/{service}/{operation}",
            params={"ServiceKey": api_key, **params},
            timeout=10,
        )
        response.raise_for_status()
        root = ET.fromstring(response.content)
    except (requests.RequestException, ET.ParseError):
        return _public_items(params)

    header = root.find(".//msgHeader")
    code = header.findtext("headerCd") if header is not None else None
    if not code:
        com_header = root.find(".//comMsgHeader")
        code = com_header.findtext("returnReasonCode") if com_header is not None else None
    if code and code not in ("0", "00", "INFO-000"):
        return _public_items(params)

    result = []
    for item in root.findall(".//itemList"):
        fields = {}
        for child in item:
            fields[child.tag.split("}")[-1]] = (child.text or "").strip()
        result.append(fields)
    return result


def register_bus(app):
    @app.get("/api/bus/stations")
    def search_stations(q: str):
        query = q.strip()
        if len(query) < 2 or len(query) > 40:
            raise HTTPException(400, "정류장 이름을 2~40자로 입력하세요.")
        if query.isdigit() and len(query) <= 5:
            rows = _api_items("stationinfo", "getStationByUid", {"arsId": query.zfill(5)})
        else:
            rows = _api_items("stationinfo", "getStationByName", {"stSrch": query})
        stations = {}
        for row in rows:
            station_id = row.get("stationId") or row.get("stId") or row.get("stnId")
            ars_id = row.get("arsId", "")
            if not station_id or not ars_id:
                continue
            stations[station_id] = {
                "station_id": station_id,
                "ars_id": ars_id,
                "name": row.get("stNm") or row.get("stnName") or row.get("stationNm", "정류장"),
            }
        return list(stations.values())[:15]

    @app.get("/api/bus/arrivals")
    def station_arrivals(ars_id: str):
        ars_id = ars_id.strip().upper()
        if not re.fullmatch(r"\d{4,5}[A-Z]?", ars_id):
            raise HTTPException(400, "정류장 정보를 다시 선택하세요.")
        rows = _api_items("stationinfo", "getStationByUid", {"arsId": ars_id})
        arrivals = []
        for row in rows:
            arrivals.append({
                "route": row.get("rtNm") or row.get("busRouteAbrv", "노선 정보 없음"),
                "direction": row.get("adirection") or row.get("dir", ""),
                "first": row.get("arrmsg1", "도착 정보 없음"),
                "second": row.get("arrmsg2", ""),
                "route_type": row.get("routeType", ""),
                "updated_at": row.get("repTm1", ""),
            })
        return arrivals
