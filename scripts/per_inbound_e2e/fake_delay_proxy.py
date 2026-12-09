# Gemini 优选端到端验证用的可控延迟假上游：
#   /probe/general、/probe/gemini 按 profile.json 里的毫秒数延迟后回 200（模拟两个测速地址的快慢）
#   其它路径立刻回标记（模拟真实业务流量，用标记区分最终走了哪个节点）
# 注意：sing-box 的 http 出站走 CONNECT，真实请求在隧道里，所以必须先读隧道请求才能拿到路径。
# 用法：python fake_delay_proxy.py <port> <marker> <profile.json>
import json
import sys
import time
import http.server

PORT = 0
MARKER = ""
PROFILE = ""


def read_profile():
    try:
        # utf-8-sig：兼容 PowerShell 写出的带 BOM 的 JSON
        with open(PROFILE, "r", encoding="utf-8-sig") as f:
            return json.load(f)
    except Exception:
        return {}


def delay_for(path):
    key = ""
    if "/probe/gemini" in path:
        key = "gemini"
    elif "/probe/general" in path:
        key = "general"
    if key == "":
        return 0
    try:
        return int(read_profile().get(key, {}).get(str(PORT), 0))
    except Exception:
        return 0


def body_for(path):
    if "/probe/" in path:
        return b"OK\n"
    return (MARKER + "\n").encode()


def http_response(payload):
    return (
        b"HTTP/1.1 200 OK\r\n"
        b"Content-Type: text/plain\r\n"
        b"Content-Length: " + str(len(payload)).encode() + b"\r\n"
        b"Connection: close\r\n\r\n" + payload
    )


def path_of(raw_request):
    try:
        line = raw_request.split(b"\r\n", 1)[0].decode("latin1")
        parts = line.split(" ")
        if len(parts) >= 2:
            return parts[1]
    except Exception:
        pass
    return ""


class Handler(http.server.BaseHTTPRequestHandler):
    def _respond(self, with_body):
        path = self.path
        delay = delay_for(path)
        if delay > 0:
            time.sleep(delay / 1000.0)
        payload = body_for(path)
        self.send_response(200)
        self.send_header("Content-Type", "text/plain")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        if with_body:
            self.wfile.write(payload)

    def do_GET(self):
        self._respond(True)

    def do_HEAD(self):
        # urltest 用 HEAD 测速，延迟同样要生效
        self._respond(False)

    def do_CONNECT(self):
        self.send_response(200, "Connection Established")
        self.end_headers()
        try:
            self.connection.settimeout(5)
            raw = b""
            while b"\r\n\r\n" not in raw:
                chunk = self.connection.recv(4096)
                if not chunk:
                    break
                raw += chunk
            path = path_of(raw)
            delay = delay_for(path)
            if delay > 0:
                time.sleep(delay / 1000.0)
            self.connection.sendall(http_response(body_for(path)))
        except Exception:
            pass
        self.close_connection = True

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    PORT = int(sys.argv[1])
    MARKER = sys.argv[2]
    PROFILE = sys.argv[3]
    http.server.ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
