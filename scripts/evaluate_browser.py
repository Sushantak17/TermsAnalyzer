"""Compare the local checkpoint and its ONNX export on the same pre-segmented clauses."""

import json
from pathlib import Path

import numpy as np
import onnxruntime as ort
import torch
from sklearn.metrics import accuracy_score, classification_report, f1_score
from transformers import AutoModelForSequenceClassification, AutoTokenizer

ROOT = Path(__file__).resolve().parents[1]
CHECKPOINT = ROOT / "backend/model/checkpoints/best"


def split(name):
    return json.loads((ROOT / "backend/data/processed" / f"{name}.json").read_text())


def unique_test_indices(test):
    seen = {row["text"] for name in ("train", "val") for row in split(name)}
    print("Test rows also in training or validation:", sum(row["text"] in seen for row in test))
    indices = []
    for i, row in enumerate(test):
        if row["text"] not in seen:
            indices.append(i)
            seen.add(row["text"])
    return indices


@torch.inference_mode()
def evaluate():
    test = split("test")
    indices = unique_test_indices(test)
    tokenizer = AutoTokenizer.from_pretrained(CHECKPOINT)
    model = AutoModelForSequenceClassification.from_pretrained(CHECKPOINT).eval()
    session = ort.InferenceSession(
        str(ROOT / "frontend/public/models/classifier.onnx"), providers=["CPUExecutionProvider"]
    )
    predictions = []
    for row in test:
        tokens = tokenizer(row["text"], return_tensors="pt", truncation=True, max_length=256)
        original = model(**tokens).logits.argmax().item()
        exported = session.run(None, {"ids": tokens.input_ids.numpy()})[0].argmax()
        predictions.append((row["label"], original, exported))

    results = np.asarray(predictions)
    for name, rows in [("Original split", results), ("Unique unseen exact texts", results[indices])]:
        labels, original, exported = rows.T
        print(name, len(rows))
        for variant, predicted in [("PyTorch", original), ("ONNX", exported)]:
            print(variant, "accuracy", accuracy_score(labels, predicted),
                  "macro F1", f1_score(labels, predicted, average="macro"))
        print("Agreement", accuracy_score(original, exported))
        print(classification_report(labels, exported, digits=4,
                                    target_names=["fair", "potentially unfair", "unfair"]))


if __name__ == "__main__":
    evaluate()
