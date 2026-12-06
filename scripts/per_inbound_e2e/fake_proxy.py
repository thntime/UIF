# 端到端验证用的假上游：任何请求都直接回一段带标记的文本
# 用法：python fake_proxy.py <port> <marker>
import sys
import http.server


def _resp(marker):
    body = (marker + "\n").encode()
    return (
        b"HTTP/1.1 200 OK\r\n"
        b"Content-Type: text/plain\r\n"
        b"Content-Length: " + str(len(body)).encode() + b"\r\n\r\n" + body
    )


class Handler(http.server.BaseHTTPRequestHandler):
    marker = ""

    def do_GET(self):
        body = (self.marker + "\n").encode()
        self.send_response(200)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Content-Type", "text/plain")
        self.end_headers()
        self.wfile.write(body)

    def do_CONNECT(self):
        # sing-box 的 http 出站可能用 CONNECT：先回 200，再在隧道里回一条带标记的响应
        self.send_response(200, "Connection Established")
        self.end_headers()
        try:
            self.connection.recv(4096)
            self.connection.sendall(_resp(self.marker))
        except Exception:
            pass
        self.close_connection = True

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    port = int(sys.argv[1])
    Handler.marker = sys.argv[2]
    http.server.ThreadingHTTPServer(("127.0.0.1", port), Handler).serve_forever()
