import io,os,pty,threading,time
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from PIL import Image
from poe_station import PoeStation
class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        b=io.BytesIO()
        Image.new('RGB',(320,240),'green').save(b,'JPEG')
        self.send_response(200)
        self.send_header('Content-Type','multipart/x-mixed-replace; boundary=frame')
        self.end_headers()
        self.wfile.write(b'--frame\r\nContent-Type: image/jpeg\r\n\r\n'+b.getvalue()+b'\r\n')
server=ThreadingHTTPServer(('127.0.0.1',0),Handler)
threading.Thread(target=server.serve_forever,daemon=True).start()
a,b=pty.openpty()
station=PoeStation(dict(port=os.ttyname(b),baud_rate=115200,stability_window=5,stability_threshold_g=2),dict(url=f'http://127.0.0.1:{server.server_port}/',source='127.0.0.1'))
station.thread.start()
try:
    time.sleep(.3)
    os.write(a,b'EVENT: PLATE DETECTED\r\nLOCK_WEIGHT=123.45\r\nTRIGGER_CAMERA\r\n')
    time.sleep(.5)
    assert station.state()['weight_g']==123.45 and station.state()['stable']
    assert station.success==station.triggers==1 and station.frame().size==(320,240)
    os.write(a,b'EVENT: RETURN IDLE (plate removed)\r\n')
    time.sleep(.3)
    assert station.photo is None and station.state()['weight_g'] is None
    import select
    assert not select.select([a],[],[],.1)[0]
    print('PASS: locked weight, trigger, HTTP JPEG, clear on removal, no USB TX')
finally:
    station.close()
    station.thread.join(1)
    server.shutdown()
