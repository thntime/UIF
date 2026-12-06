#!/usr/bin/env bash
set -u
IMG=thntime/uif:26.03.11-perin
docker rm -f uif-verify >/dev/null 2>&1 || true
printf '0.0.0.0:19527' > /tmp/web.txt
printf '0.0.0.0:19413' > /tmp/api.txt
docker run -d --name uif-verify --network host \
  -v /tmp/web.txt:/usr/bin/uif/uif_web_address.txt \
  -v /tmp/api.txt:/usr/bin/uif/uif_api_address.txt \
  "$IMG" >/dev/null 2>&1 && echo RUN_OK || echo RUN_FAIL
sleep 12
echo "=== container status ==="
docker ps --filter name=uif-verify --format "{{.Status}}"
echo "=== web 19527 ==="
curl -s -o /dev/null -w "http_code=%{http_code}\n" --max-time 8 http://127.0.0.1:19527/
echo "=== version ==="
docker exec uif-verify cat /usr/bin/uif/version/uif.txt
echo "=== webs dirs ==="
docker exec uif-verify ls /usr/bin/uif/webs
echo "=== app js sha256 in image ==="
docker exec uif-verify sh -c 'sha256sum /usr/bin/uif/webs/26.03.11/static/js/app.*.js'
echo "=== logs tail ==="
docker logs uif-verify 2>&1 | tail -6
