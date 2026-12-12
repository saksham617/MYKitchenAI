"""Local smoke test of the Colab notebook's code on 40 images, 1 epoch (not a real run).
Fakes the Hugging Face `datasets` module with the local parquet files. Run from the research folder."""
import io, os, sys, types
from pathlib import Path
import pyarrow.parquet as pq
from PIL import Image
ROOT = Path(__file__).resolve().parent
def first_rows(pattern, n=40):
    f = sorted((ROOT / "data" / "foodseg103_hf" / "data").glob(pattern))[0]
    rows = next(pq.ParquetFile(f).iter_batches(batch_size=n, columns=["image", "label"])).to_pylist()
    return [dict(image=Image.open(io.BytesIO(r["image"]["bytes"])), label=Image.open(io.BytesIO(r["label"]["bytes"]))) for r in rows]
fake = types.ModuleType("datasets")
fake.load_dataset = lambda name: {"train": first_rows("train-*.parquet"), "validation": first_rows("validation-*.parquet")}
sys.modules["datasets"] = fake
os.environ.update(T2_SMOKE="1", T2_OUT=str(ROOT / "data" / "t2_smoke"))
src = (ROOT / "data" / "t2_cells.py").read_text().replace("EPOCHS = 30", "EPOCHS = 1").replace("BS = 16", "BS = 8")
src = src.replace("subprocess.run([sys.executable", "pass  # subprocess.run([sys.executable")
exec(compile(src, "t2_cells", "exec"), {"__name__": "__main__"})
