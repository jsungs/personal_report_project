"""Seoul TOPIS bus stop search and arrival API proxy."""
import os
import re
import xml.etree.ElementTree as ET

import requests
from fastapi import HTTPException

BUS_API_BASE = "https://ws.bus.go.kr/api/rest"


def _api_items(service, operation, params):
    api_key = os.getenv("BUS_API_KEY", "").strip()
    if not api_key:
        raise HTTPException(503, "서울 버스 API 키를 설정해야 합니다. .env의 BUS_API_KEY를 확인하세요.")
    try:
        response = requests.get(
            f"{BUS_API_BASE}/{service}/{operation}",
            params={"ServiceKey": api_key, **params},
            timeout=10,
        )
        response.raise_for_status()
        root = ET.fromstring(response.content)
    except requests.HTTPError as error:
        status = error.response.status_code if error.response is not None else 0
        if status in (401, 403):
            raise HTTPException(502, "서울 버스 API 인증에 실패했습니다. 인증키와 해당 서비스 신청 상태를 확인하세요.") from None
        raise HTTPException(502, "서울 버스정보 서버가 요청을 처리하지 못했습니다.") from None
    except requests.RequestException:
        raise HTTPException(502, "서울 버스정보 서버에 연결하지 못했습니다.") from None
    except ET.ParseError:
        raise HTTPException(502, "서울 버스정보 응답을 읽지 못했습니다. API 키와 신청 상태를 확인하세요.") from None

    header = root.find(".//msgHeader")
    code = header.findtext("headerCd") if header is not None else None
    message = header.findtext("headerMsg") if header is not None else None
    if not code:
        com_header = root.find(".//comMsgHeader")
        code = com_header.findtext("returnReasonCode") if com_header is not None else None
        message = com_header.findtext("returnAuthMsg") if com_header is not None else None
    if code and code not in ("0", "00", "INFO-000"):
        raise HTTPException(502, f"서울 버스정보 API 오류: {message or code}")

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
            station_id = row.get("stationId") or row.get("stId", "")
            ars_id = row.get("arsId", "")
            if not station_id or not ars_id:
                continue
            stations[station_id] = {
                "station_id": station_id,
                "ars_id": ars_id,
                "name": row.get("stNm") or row.get("stationNm", "정류장"),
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
                "updated_at": row.get("staOrd", ""),
            })
        return arrivals
