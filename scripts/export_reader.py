"""Build the optional, on-device question reader from deepset's SQuAD 2 checkpoint."""
import sys
import tempfile
from pathlib import Path

import onnxruntime as ort
import torch
from onnxruntime.quantization import QuantType, quantize_dynamic
from transformers import AutoModelForQuestionAnswering, AutoTokenizer

MODEL = "deepset/minilm-uncased-squad2"
REVISION = "934656cdda79824eabf503ed56e15c01ddbdbe3f"
OUTPUT = Path(__file__).resolve().parents[1] / "frontend/public/models"


class Reader(torch.nn.Module):
    def __init__(self, model):
        super().__init__()
        self.model = model

    def forward(self, ids, types):
        return self.model(input_ids=ids, token_type_ids=types, return_dict=False)


def export(source=MODEL):
    OUTPUT.mkdir(parents=True, exist_ok=True)
    tokenizer = AutoTokenizer.from_pretrained(source, revision=REVISION)
    tokenizer.backend_tokenizer.save(str(OUTPUT / "reader.json"))
    reader = Reader(AutoModelForQuestionAnswering.from_pretrained(
        source, revision=REVISION, attn_implementation="eager", use_safetensors=True
    )).eval()
    tokens = tokenizer("Where are disputes resolved?", "Disputes are resolved in California.", return_tensors="pt")
    output = OUTPUT / "reader.onnx"
    with tempfile.TemporaryDirectory() as tmp:
        raw = Path(tmp) / "model.onnx"
        torch.onnx.export(reader, (tokens.input_ids, tokens.token_type_ids), str(raw),
                          input_names=["ids", "types"], output_names=["start", "end"],
                          dynamic_axes={k: {1: "sequence"} for k in ("ids", "types", "start", "end")},
                          dynamo=False, opset_version=18)
        quantize_dynamic(raw, output, weight_type=QuantType.QUInt8)
    session = ort.InferenceSession(str(output), providers=["CPUExecutionProvider"])
    start, end = session.run(None, {"ids": tokens.input_ids.numpy(), "types": tokens.token_type_ids.numpy()})
    answer = tokenizer.decode(tokens.input_ids[0, start.argmax():end.argmax() + 1])
    assert answer.lower() == "california", answer
    print(output, output.stat().st_size)


if __name__ == "__main__":
    export(*sys.argv[1:])
