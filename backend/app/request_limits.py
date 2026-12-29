"""Bound request bodies before FastAPI parses JSON or multipart uploads."""

import asyncio

from starlette.responses import JSONResponse

from app.config.settings import settings


class RequestLimits:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        headers = dict(scope["headers"])
        upload = scope["path"] in {"/api/transactions/upload", "/api/policies/upload"}
        limit = settings.max_request_bytes if upload else settings.max_json_bytes

        async def reject(status, detail):
            await JSONResponse(
                {"detail": detail},
                status_code=status,
                headers={"Cache-Control": "no-store, private", "X-Content-Type-Options": "nosniff"},
            )(scope, receive, send)

        try:
            length = int(headers.get(b"content-length", b"0"))
            if length < 0:
                raise ValueError
        except ValueError:
            return await reject(400, "Invalid Content-Length")
        if length > limit:
            return await reject(413, "Request body exceeds the configured limit")
        # Do not trust Content-Length: chunked or misleading bodies must also be bounded.
        body = bytearray()
        try:
            async with asyncio.timeout(30):
                while True:
                    message = await receive()
                    if message["type"] == "http.disconnect":
                        return
                    chunk = message.get("body", b"")
                    if len(body) + len(chunk) > limit:
                        return await reject(413, "Request body exceeds the configured limit")
                    body.extend(chunk)
                    if not message.get("more_body", False):
                        break
        except TimeoutError:
            return await reject(408, "Request body timed out")
        consumed = False

        async def bounded_receive():
            nonlocal consumed
            if consumed:
                return await receive()
            consumed = True
            return {"type": "http.request", "body": bytes(body), "more_body": False}

        await self.app(scope, bounded_receive, send)
