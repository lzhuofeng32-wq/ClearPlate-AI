"""Embed the official ONNX Runtime Web CPU bundle for offline HTML use."""
import base64
import gzip
from pathlib import Path
from functools import lru_cache

HERE = Path(__file__).resolve().parent
DIST = HERE


@lru_cache(maxsize=1)
def runtime_html():
    """Call once in the document body, before the application script."""
    wasm = (DIST / 'ort-wasm-simd-threaded.wasm').read_bytes()
    binary = base64.b64encode(gzip.compress(wasm, compresslevel=9, mtime=0)).decode('ascii')
    module = (DIST / 'ort.wasm.min.mjs').read_text('utf-8').split('//# sourceMappingURL=')[0]
    factory = (DIST / 'ort-wasm-simd-threaded.mjs').read_text('utf-8')
    licenses = '\n\n'.join((HERE / name).read_text('utf-8') for name in ('LICENSE', 'ThirdPartyNotices.txt'))
    assert '</script' not in (module + licenses + factory).lower()
    return (
        '<script type="text/plain" id="ort-licenses">ONNX Runtime Web 1.23.2\n' + licenses + '</script>\n'
        '<script type="text/plain" id="ort-cpu-js">' + module + '</script>\n'
        '<script type="text/plain" id="ort-cpu-factory">' + factory + '</script>\n'
        '<script type="application/octet-stream" id="ort-cpu-bin">' + binary + '</script>\n'
        + (HERE / 'loader.html').read_text('utf-8')
    )
