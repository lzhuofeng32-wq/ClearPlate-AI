import json,re,sys
from pathlib import Path
src=Path(__file__).parent
home=Path.cwd()
def at(path,key):
    rows=(home/path).read_text(encoding='utf8').splitlines()
    return next(i for i,l in enumerate(rows,1) if key in l)
def locate():
    keys={'app.py':{77:'inference_id TEXT UNIQUE',119:'def health(',250:'def save(',257:'state = scale.state()',259:'if not state["stable"]',277:'del pending[key]',303:'def export(',308:'SELECT * FROM records WHERE site=? ORDER BY id"'},
    'canteen_access.py':{67:'def member(',75:'def guard(',86:"and p in ('/api/infer/upload'",223:'def admin(',232:'def create('},
    'static/index.html':{1817:'function poll()',751:'function controls()',752:'function refresh()',620:'const who=auth.user',622:'const roleNames=',708:"if(reader){document.body.classList.add",910:'function act(fn)',879:'function frame()',576:'href="/api/records/export"',348:'.readonly .ledger a.link',489:'id="frameTitle"',498:'id="scale"',513:'id="ops"',663:"el('toTeam').hidden=!manager"}}
    nums={}
    for f,items in keys.items():
        for n,k in items.items():
            try: nums[str(n)]=at(f,k)
            except StopIteration:
                print('CHECK',f,n,file=sys.stderr)
                nums[str(n)]=n
    return nums
if __name__=='__main__':
    nums=locate()
    nums['255']=nums['250']+5
    nums.update({str(k):nums[str(ref)]+k-ref for k,ref in [(125,119),(260,259),(278,277),(302,303),(314,308),(89,86),(246,232),(758,752),(909,910),(912,910)]})
    print('LINES='+json.dumps(nums))
    card=(src/'4号提词卡.md').read_text(encoding='utf8')
    card=re.sub(r'\d+',lambda m:str(nums.get(m[0],m[0])),card)
    out=home/'stage4'
    (out/'present.py').write_bytes((src/'present.py').read_bytes())
    (out/'4号提词卡.md').write_text(card,encoding='utf8')
    (out/'locate.py').write_text(Path(__file__).read_text(encoding='utf8'),encoding='utf8')
    (out/'show.sh').write_text((src/'show.sh').read_text(encoding='utf8'),encoding='utf8')
