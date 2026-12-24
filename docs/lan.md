# MEWS 팀 서버 운영

현재 PC의 Docker Desktop에서 웹, API, MariaDB를 실행합니다. 팀원은 브라우저만 사용합니다. GitHub에는 데이터와 비밀번호를 저장하지 않습니다.

## 서버의 최초 설정

1. 로컬 실행용 `.env`를 준비하고 기본 계정의 비밀번호를 변경합니다. 기존 볼륨은 유지합니다.
2. 서버의 MariaDB에 통합용 DB를 별도로 준비합니다. 팀 백업은 새 DB에만 복원하세요. 덤프에는 기존 테이블을 삭제하는 명령이 포함될 수 있습니다. 다른 DB와 병합할 때는 기사 URL, 회원 계정과 태그 코드를 대조하고 외래 키를 새 번호로 변환해야 합니다.
3. 서버에서만 사용하는 `.env.team`에 통합 DB의 `DB_NAME`, `DB_USER`, `DB_PASSWORD`와 새로 생성한 `SESSION_SECRET`을 한 줄에 하나씩 기록합니다. 해당 계정에는 통합 DB에 대한 접근과 앱 초기화에 필요한 스키마 변경 권한이 필요합니다. 서버에 이미 구성된 파일은 다시 만들 필요가 없습니다.
4. Windows의 `.env`에 아래 두 줄을 추가합니다. 예시 IP는 서버의 실제 LAN IPv4 주소로 교체합니다. Linux에서는 파일 목록 구분자로 세미콜론 대신 콜론을 사용합니다.

```dotenv
COMPOSE_FILE=docker-compose.yml;compose.lan.yaml
MEWS_LAN_IP=192.168.0.10
```

## 시작과 점검

```powershell
docker compose up -d --build --wait
docker compose ps
Invoke-RestMethod http://127.0.0.1:8081/api/health
```

팀원은 같은 네트워크에서 `http://서버IP:8081/news/index.html`을 엽니다. IP가 바뀌면 `MEWS_LAN_IP`를 고치고 위 시작 명령을 다시 실행합니다. Docker가 시작되면 중지하지 않은 서비스는 자동 재시작됩니다. PC 절전 중에는 접속할 수 없습니다.

웹 서비스는 루프백과 지정한 LAN 주소에만 바인딩합니다. IP 바인딩만으로 접속자의 신원이 확인되지는 않습니다. 신뢰할 수 있는 내부망에서만 사용하고 방화벽에서 TCP 8081 인바운드를 팀 기기로 제한하세요. DB 포트는 로컬에만 유지합니다. 현재 HTTP 구성은 전송 내용을 암호화하지 않습니다. 공유기 포트 포워딩은 사용하지 마세요. 브라우저의 현재 위치 기능은 LAN HTTP에서 제한될 수 있습니다.

## 백업과 전환 취소

`python tools/backup_active_db.py`를 실행하면 현재 백엔드가 사용하는 DB를 확인한 후 `.local-archives`에 압축 백업을 만듭니다. 파일에는 개인 기록과 계정 정보가 포함됩니다. 서버 외부의 접근이 제한된 장소에도 별도로 보관하세요.

원래 DB로 전환하려면 통합본을 먼저 백업하고 `.env`에서 `COMPOSE_FILE`과 `MEWS_LAN_IP` 두 줄을 제거한 뒤 시작 명령을 실행합니다. 로컬 전용 설정으로 돌아가며 통합 후의 추가 기록은 통합 DB에 남습니다. 서버를 중지할 때는 `docker compose stop`을 사용하세요. 볼륨을 지우면 같은 MariaDB에 보관된 두 DB가 모두 사라집니다.
