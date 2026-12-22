"""Create a consistent SQLite and annotated-image snapshot on the station."""
import argparse
import shutil
import sqlite3
import tarfile
import tempfile
from contextlib import closing
from pathlib import Path

if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("archive",type=Path)
    args = p.parse_args()
    root = Path(__file__).resolve().parent
    with tempfile.TemporaryDirectory() as temp:
        dest = Path(temp)/"foodwaste.db"
        with closing(sqlite3.connect(f"file:{root}/data/foodwaste.db?mode=ro",uri=True)) as src:
            with closing(sqlite3.connect(dest)) as snapshot:
                src.backup(snapshot)
                images = [Path(r[0]).name for r in snapshot.execute("SELECT image_path FROM records")]
        archive = Path(temp)/"snapshot.tar.gz"
        with tarfile.open(archive,"w:gz") as tar:
            tar.add(dest,"data/foodwaste.db")
            for name in images:
                tar.add(root/"data/images"/name,"data/images/"+name)
            tar.add(root/"config.yaml","config.yaml")
            tar.add(root/"models","models")
        with archive.open("rb") as source, args.archive.open("xb") as target:
            shutil.copyfileobj(source,target)
