# MEWS 운영 가이드

## 새 EC2에 설치

Linux, Docker Engine, Compose v2.24.4 이상과 systemd 기준입니다. 저장소를 /home/ec2-user/mews 에 복제하고 이 폴더에서 실행합니다. 기존 서버는 사전 빌드 이미지와 site, light-v2 마운트 및 별도 인증서 갱신 타이머를 사용합니다. 해당 디렉터리에 새 설치 파일을 덮어쓰지 마세요. 새 구성은 Git 소스에서 직접 빌드합니다. 작은 서버에서는 빌드 전 여유 공간을 확인합니다.

1. 보안 그룹에서 웹 80·443만 공개하고 SSH는 관리 IP로 제한합니다. DB 포트는 게시하지 않습니다.
2. `cp -n .env.example .env && chmod 600 .env` 후 DB_NAME=mews_public, DB_USER=news, DB_ROOT_PASSWORD, DB_PASSWORD, SESSION_SECRET, PUBLIC_HOST, COOKIE_SECURE=1 및 필요한 날씨 키를 설정합니다. 비밀값마다 `openssl rand -hex 32`를 따로 실행합니다. Linux용 COMPOSE_FILE과 COMPOSE_PROJECT_NAME 두 줄의 주석을 해제합니다. 기존 볼륨은 최초 생성 시의 DB 설정을 유지합니다.
3. PUBLIC_HOST는 인증서 이름과 같은 도메인 또는 IP입니다. 발급한 인증서 전체 트리를 certs에 둡니다. certs/live/호스트명/fullchain.pem 및 privkey.pem과 archive 링크 대상이 필요합니다. 새 서버의 인증서 발급과 갱신은 별도 구성합니다. 웹루트는 acme이며 갱신 후 `docker compose exec -T frontend nginx -s reload`를 실행합니다.
4. 아래 명령을 실행합니다. 기존 서버에는 별도의 override 파일이 있으므로 새 설치용 COMPOSE_FILE 설정을 추가하지 않습니다.

```sh
docker compose config -q
docker compose build
docker compose up -d --wait
docker compose ps
docker compose exec -T frontend nginx -t
```

HTTPS /api/health 및 /api/news 응답을 확인합니다. 경량 모드는 Ollama 없이 문장 추출 요약을 사용합니다. 운영 DB, 광고 이미지, 인증서 및 비밀값은 Git에 포함하지 않습니다.

## 매일 백업

```sh
sudo install -m 700 deploy/backup.sh /usr/local/sbin/mews-backup
sudo install -m 644 deploy/mews-backup.service deploy/mews-backup.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl start mews-backup.service && sudo systemctl enable --now mews-backup.timer
sudo systemctl list-timers mews-backup.timer
sudo journalctl -u mews-backup.service -n 30
sudo ls -lh /var/backups/mews
df -h /
```

한국 시간 03시 15분에 DB를 압축합니다. 임시 스키마에 복원하고 테이블 목록과 무결성을 확인한 후 최근 성공본 7개를 보관합니다. 여유 공간이 DB 추정 크기 3배와 300MiB의 합 이하면 작업이 실패합니다. 로그와 디스크를 확인하세요. 백업은 같은 디스크의 root 전용 파일입니다. 디스크 장애에 대비해 승인된 별도 암호화 저장소에도 복사하세요. 광고 파일과 .env, 인증서는 별도 보관합니다.

## 새 서버에서 복구

운영 서버와 분리한 새 호스트에서 위 설치 1~3단계를 마친 뒤 실행합니다. 백업 SQL은 같은 이름의 테이블을 교체할 수 있습니다. 반드시 새 빈 볼륨에서만 실행합니다. 웹 서비스와 자동 수집은 복구 후 시작합니다. 관리자 전용 경로에 복사한 백업 파일명을 지정합니다.

```bash
set -eo pipefail
backup=/var/backups/mews/복구할파일.sql.gz
sudo gzip -t "$backup"
docker compose up -d --wait db
sudo gzip -dc "$backup" | docker compose exec -T db sh -ec 'MYSQL_PWD="$MARIADB_ROOT_PASSWORD" mariadb -uroot "$MARIADB_DATABASE"'
docker compose exec -T db sh -ec 'MYSQL_PWD="$MARIADB_ROOT_PASSWORD" mariadb-check -uroot "$MARIADB_DATABASE"'
docker compose up -d --build --wait
docker compose ps
```

로그인, 기사 조회, 북마크와 요약을 확인하고 트래픽을 전환합니다. 검증 전 기존 서버와 볼륨을 유지합니다. 운영 중에는 docker compose down -v 명령을 사용하지 않습니다.
