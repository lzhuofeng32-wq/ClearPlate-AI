"""Run from the project root in a fresh process. Only a temporary test database is used."""
import contextlib, os, secrets, sys, tempfile, threading, types
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from fastapi.testclient import TestClient
from PIL import Image

class Device:
    def __init__(self, config):
        self.mock = True
        self.stop = threading.Event()
        self.thread = threading.Thread(target=self.stop.wait, daemon=True)
    def state(self): return dict(weight_g=132, stable=True)
    def frame(self): return Image.new('RGB', (24, 24))
    def close(self): pass

def show(client, role, expected):
    response = client.get('/api/records/export')
    print(f'{role}    {response.status_code} {response.reason_phrase}')
    assert response.status_code == expected
    if expected == 200:
        assert 'text/csv' in response.headers['content-type'] and 'broccoli' in response.text
        print('CSV 包含本食堂的西兰花测试记录')
    else:
        assert 'broccoli' not in response.text

def main():
    with tempfile.TemporaryDirectory() as folder:
        cfg = Path(folder) / 'demo.yaml'
        cfg.write_text('camera: {driver: mock}\nweight: {}\nmodel: {path: mock, image_size: 416, confidence: 0.5}\ncarbon: {factor_kg_co2e_per_kg: 1.62}', encoding='ascii')
        os.environ.update(FOOD_DATA=folder, FOOD_CONFIG=str(cfg))
        sys.modules['devices'] = types.SimpleNamespace(Camera=Device, Scale=Device, jpeg=lambda im: b'test')
        if not hasattr(os, 'getuid'): os.getuid = lambda: 0
        import app, canteen_access as auth
        app.visual_slot = lambda: contextlib.nullcontext(False)
        app.predict = lambda frame: ([], frame)
        pw, code = secrets.token_urlsafe(24), secrets.token_urlsafe(20)
        with TestClient(app.app, headers={'X-Food-App':'1'}) as client:
            with auth.connect(app.dbfile) as db:
                db.execute('INSERT INTO activation VALUES(?,?)',(auth.digest(code), auth.time.time()+120))
            client.post('/api/setup', json=dict(code=code,name='demoOwner',password=pw,canteen='演示食堂')).raise_for_status()
            for name in ['viewer', 'admin']:
                client.post('/api/team',json=dict(name=name,role=name,password=pw)).raise_for_status()
            shot = client.post('/api/infer').raise_for_status().json()
            client.post('/api/records',json=dict(inference_id=shot['inference_id'],note='broccoli')).raise_for_status()
            print('独立测试库  |  GET /api/records/export')
            for name, role, expected in [('viewer','只读成员',403), ('admin','管理员  ',200)]:
                client.post('/api/logout').raise_for_status()
                client.post('/api/login',json=dict(name=name,password=pw)).raise_for_status()
                assert client.get('/api/session').json()['user']['role'] == name
                show(client, role, expected)

if __name__ == '__main__':
    main()
