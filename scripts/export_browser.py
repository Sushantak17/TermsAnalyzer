"""Export only runtime assets from the trained checkpoint and local FAISS index."""
import json
import tempfile
from pathlib import Path

import numpy as np
import onnxruntime as ort
import torch
from onnxruntime.quantization import QuantType, quantize_dynamic
from transformers import AutoModel, AutoModelForSequenceClassification, AutoTokenizer

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "frontend/public/models"
INDEX = ROOT / "backend/data/rag_index"
ENCODER = "sentence-transformers/all-MiniLM-L6-v2"
REVISION = "1110a243fdf4706b3f48f1d95db1a4f5529b4d41"


class SingleClause(torch.nn.Module):
    """No padding is needed when evaluating one clause at a time."""
    def __init__(self, model, embed):
        super().__init__()
        self.model = model
        self.embed = embed

    def forward(self, ids):
        result = self.model(input_ids=ids, return_dict=False)[0]
        if self.embed:
            return torch.nn.functional.normalize(result.mean(dim=1))
        return result


def export(name, source, revision=None):
    embed = name == "encoder"
    factory = AutoModel if embed else AutoModelForSequenceClassification
    model = factory.from_pretrained(source, revision=revision, attn_implementation="eager")
    tokenizer = AutoTokenizer.from_pretrained(source, revision=revision)
    tokenizer.backend_tokenizer.save(str(OUTPUT / f"{name}.json"))
    wrapper = SingleClause(model, embed).eval()
    tokens = tokenizer("We may share your data with advertisers.", return_tensors="pt").input_ids
    output = OUTPUT / f"{name}.onnx"
    with tempfile.TemporaryDirectory() as tmp:
        raw = Path(tmp) / "model.onnx"
        torch.onnx.export(wrapper, (tokens,), str(raw), input_names=["ids"],
                          output_names=["output"], dynamic_axes={"ids": {1: "sequence"}},
                          dynamo=False, opset_version=18)
        quantize_dynamic(raw, output, weight_type=QuantType.QUInt8)
    session = ort.InferenceSession(str(output), providers=["CPUExecutionProvider"])
    for text in ["You can delete your account at any time.",
                 "We reserve the right to terminate your account without notice for any reason."]:
        ids = tokenizer(text, return_tensors="pt").input_ids
        actual = session.run(None, {"ids": ids.numpy()})[0]
        with torch.no_grad():
            expected = wrapper(ids).numpy()
        if embed:
            assert (actual * expected).sum() > 0.96
        else:
            assert actual.argmax() == expected.argmax()
    print(name, output.stat().st_size)


if __name__ == "__main__":
    OUTPUT.mkdir(exist_ok=True)
    export("classifier", ROOT / "backend/model/checkpoints/best")
    export("encoder", ENCODER, REVISION)
    import faiss
    index = faiss.read_index(str(INDEX / "faiss.index"))
    cases = json.loads((INDEX / "metadata.json").read_text())
    assert len(cases) == index.ntotal and index.d == 384
    index.reconstruct_n(0, index.ntotal).astype("<f4").tofile(OUTPUT / "vectors.bin")
    keys = ("company", "category", "explanation", "clause_text", "classification")
    (OUTPUT / "cases.json").write_text(json.dumps([{k: c.get(k, "") for k in keys} for c in cases]))
