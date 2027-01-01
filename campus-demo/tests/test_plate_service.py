"""Run with python -B -m unittest discover -s tests. Uses a temporary database only."""
import http.client
import json
import os
import sys
import tempfile
import threading
import unittest
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from unittest.mock import patch


from backend import plate_service as api

BATCH = {"date":"2026-12-31","meal":"午餐","window":"一号窗口"}
FOOD = {"dish":"米饭","category":"主食"}


def row(num=1, sample=False, grams=50, sale=False):
    waste = [{**FOOD,"grams":grams}] if grams is not None else []
    plate = {"id":f"tray-{num:08d}",**BATCH,"waste":waste,"status":"valid"}
    sales = [{**BATCH,**FOOD,"preparedKg":20,"soldKg":19,"matchedKg":0.1,"soldOut":False}] if sale else []
    return {"plate":plate,"sample":sample,"sales":sales}


def put(payload):
    return api.apply_request("/plates/put", payload)


def snapshot():
    return api.apply_request("/plates/snapshot", {})


class TestLedger(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.db_path = Path(tmp.name)/"管理数据"/"测试.sqlite3"
        env = patch.dict(os.environ, HL_PLATES_DB=str(self.db_path))
        env.start()
        self.addCleanup(env.stop)

    def test_empty_update_and_clean_plate(self):
        self.assertEqual(snapshot()["revision"],0)
        data=row(sale=True)
        data["plate"].update(photo="NOT_SAVED",name="NOT_SAVED")
        data["sales"][0]["note"]="NOT_SAVED"
        data["plate"]["waste"][0]["url"]="NOT_SAVED"
        first=put(data)
        self.assertNotIn("NOT_SAVED",json.dumps(first))
        self.assertTrue(first["ok"])
        self.assertIsNotNone(datetime.fromisoformat(first["updatedAt"]).tzinfo)
        self.assertEqual(first,snapshot())
        put(data)
        second=put(row(grams=30))
        self.assertEqual(len(second["records"]),1)
        self.assertEqual(second["sales"],first["sales"])
        self.assertEqual(second["records"][0]["plate"]["waste"][0]["grams"],30)
        self.assertGreater(second["revision"],first["revision"])
        third=put(row(2,grams=None))
        self.assertEqual(third["records"][1]["plate"]["waste"],[])
        self.assertNotIn(b"NOT_SAVED", self.db_path.read_bytes())

    def test_separate_and_clear(self):
        put(row(sale=True))
        other=row(2,sample=True,sale=True)
        other["plate"]["waste"][0]["category"]="蔬菜"
        other["sales"][0]["category"]="蔬菜"
        mixed=put(other)
        self.assertEqual([r["sample"] for r in mixed["records"]],[False,True])
        self.assertEqual([r["sample"] for r in mixed["sales"]],[False,True])
        with self.assertRaises(ValueError):put(row(1,sample=True))
        for confirm in (None,1,False):
            with self.assertRaises(ValueError):
                api.apply_request("/plates/clear-samples",{"confirm":confirm})
        clear=api.apply_request("/plates/clear-samples",{"confirm":True})
        self.assertEqual(clear["records"],mixed["records"][:1])
        self.assertEqual(clear["sales"],mixed["sales"][:1])
        self.assertEqual(clear,snapshot())

    def test_totals_and_atomicity(self):
        put(row(sale=True))
        data=row(2,grams=20)
        data["plate"]["waste"].append({**FOOD,"grams":30})
        before=put(data)
        with self.assertRaisesRegex(ValueError,"超过"):
            put(row(3,grams=1))
        self.assertEqual(before,snapshot())
        wrong=row(2,grams=80,sale=True)
        wrong["sales"][0]["matchedKg"]=.129
        with self.assertRaisesRegex(ValueError,"130 克"):
            put(wrong)
        self.assertEqual(before,snapshot())
        wrong["sales"][0]["matchedKg"]=.13
        corrected=put(wrong)
        self.assertEqual(len(corrected["sales"]),1)
        self.assertEqual(corrected["sales"][0]["matchedKg"],.13)
        separate=row(3,grams=500,sale=False)
        separate["plate"]["meal"]="晚餐"
        put(separate)
        changed=row(2,grams=90)
        changed["plate"]["meal"]="晚餐"
        self.assertEqual(put(changed)["sales"],corrected["sales"])
        put(row(4,grams=50))

    def test_invalid_rows(self):
        def replace(path,field,value):
            obj=row(2,sale=True)
            target=obj
            for node in path:target=target[node]
            target[field]=value
            return obj
        invalid=[
            ((),"sample",1), ((),"sales",{}), ((),"plate",None),
            (("plate",),"meal","夜宵"), (("plate",),"id","foo"),
            (("plate",),"status","pending"), (("plate",),"date","2026-02-29"),
            (("plate",),"window","\n"),(("plate",),"window","一"*49),
            (("plate",),"waste",[{**FOOD,"grams":2}]*33),
            (("plate",),"waste",[{**FOOD,"grams":6000}]*2),
            (("plate","waste",0),"category","生食"), (("plate","waste",0),"category","蔬菜"),
            (("plate","waste",0),"dish","<b>"),(("plate","waste",0),"dish","\ud800"),
            (("sales",0),"window","二号窗口"),(("sales",0),"soldOut",1),
            (("sales",0),"soldKg",21),(("sales",0),"matchedKg",22),
        ]
        for n in (-1,10001,False,None,"0",float("nan"),float("inf")):
            invalid.append((("plate","waste",0),"grams",n))
        before=put(row())
        for path,field,val in invalid:
            with self.subTest(path=path,field=field,val=val),self.assertRaises(ValueError):
                put(replace(path,field,val))
        dup=row(2,sale=True)
        dup["sales"]*=2
        with self.assertRaisesRegex(ValueError,"一条供餐"):put(dup)
        self.assertEqual(snapshot(),before)

    def test_concurrent_updates(self):
        with ThreadPoolExecutor(max_workers=6) as pool:
            results=list(pool.map(put,[row(i) for i in range(25)]))
        self.assertEqual(len(snapshot()["records"]),25)
        self.assertEqual(sorted(r["revision"] for r in results),list(range(1,26)))

    def test_transport(self):
        class Handler(BaseHTTPRequestHandler):
            def do_POST(self):api.handle(self,self.server.origin)
            do_GET=do_POST
            def log_message(self,*args):pass
        server=ThreadingHTTPServer(("127.0.0.1",0), Handler)
        host=f"127.0.0.1:{server.server_port}"
        server.origin="http://"+host
        thread=threading.Thread(target=server.serve_forever,args=(.05,),daemon=True)
        thread.start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        def request(route="snapshot",method="POST",data=b"{}",headers=None):
            hdr={"Host":host,"Origin":server.origin,"X-HL":"1","Content-Type":"application/json; charset=UTF-8"}
            hdr.update(headers or {})
            conn=http.client.HTTPConnection(host,timeout=5)
            try:
                conn.request(method,"/plates/"+route,body=data,headers=hdr)
                res=conn.getresponse()
                return res.status,json.loads(res.read())
            finally:
                conn.close()
        for extras in ({"Origin":"null"},{"Origin":"http://localhost"},{"X-HL":"0"},{"Host":"other"}):
            status,body=request(headers=extras)
            self.assertEqual(status,403)
            self.assertFalse(body["ok"])
        self.assertEqual(request(method="GET")[0],405)
        self.assertEqual(request(headers={"Content-Type":"text/plain"})[0],415)
        self.assertEqual(request(data=b"{")[0],400)
        self.assertEqual(request(route="invalid")[0],404)
        self.assertFalse(self.db_path.exists())
        status,body=request("put",data=json.dumps(row(sale=True)).encode())
        self.assertEqual(status,200)
        self.assertEqual(body,request()[1])
        self.assertEqual(body["sales"][0]["dish"],"米饭")


if __name__ == "__main__":
    unittest.main(verbosity=2)
