"""Local-only launcher for Apple's unmodified ml-flito FastAPI demo.
Run from the ml-flito checkout using its Pixi environment.
"""
import runpy
import sys
from pathlib import Path

SITE = 'https://veeramanohar.in'
HOST = '127.0.0.1:8000'


class LocalOnly:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope['type'] == 'http':
            headers = dict(scope['headers'])
            if headers.get(b'host') != HOST.encode() or headers.get(b'origin') not in (
                None, SITE.encode(), b'http://127.0.0.1:8000'
            ):
                await send({'type': 'http.response.start', 'status': 403, 'headers': []})
                return await send({'type': 'http.response.body', 'body': b'Forbidden'})
            if scope['method'] == 'OPTIONS' and headers.get(b'origin') == SITE.encode():
                await send({'type': 'http.response.start', 'status': 204, 'headers': [
                    (b'access-control-allow-origin', SITE.encode()),
                    (b'access-control-allow-methods', b'GET, POST, OPTIONS'),
                    (b'access-control-allow-headers', b'Content-Type, Cache-Control, Pragma'),
                    (b'access-control-allow-private-network', b'true'),
                ]})
                return await send({'type': 'http.response.body', 'body': b''})
        await self.app(scope, receive, send)


def launch():
    import uvicorn
    path = Path('demos/flito/fastapi_flito_demo.py').resolve()
    if not path.is_file():
        sys.exit('Run iris-flito.py from the ml-flito repository directory.')
    serve = uvicorn.run

    def serve_local(app, **options):
        options.update(host='127.0.0.1', port=8000)
        print('Iris Lab FLiTo is bound only to http://' + HOST)
        serve(LocalOnly(app), **options)

    uvicorn.run = serve_local
    sys.path.insert(0, str(path.parent))
    sys.argv = [str(path), '--port', '8000', '--checkpoint_url', 'flito_1step']
    runpy.run_path(str(path), run_name='__main__')


if __name__ == '__main__':
    launch()
