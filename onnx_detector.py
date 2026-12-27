"""CPU inference for a static, raw-output Ultralytics YOLO11 detection export."""

import ast
from collections.abc import Mapping
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image, ImageDraw

SESSION_THREADS = 3
DEFAULT_NMS_IOU = 0.7
LETTERBOX_COLOR = (114, 114, 114)
MAX_DETECTIONS = 300


class OnnxDetector:
    def __init__(self, path: str | Path, config: Mapping[str, Any]) -> None:
        import onnxruntime as ort

        class_names = config.get("class_names")
        if not isinstance(class_names, Mapping):
            raise ValueError("配置中的 class_names 必须是映射")
        if not all(
            isinstance(name, str) and isinstance(category, str)
            for name, category in class_names.items()
        ):
            raise ValueError("配置中的类别名称和类别值必须是字符串")

        self.config = config
        self.class_names: Mapping[str, str] = class_names

        options = ort.SessionOptions()
        options.intra_op_num_threads = SESSION_THREADS
        options.add_session_config_entry("session.intra_op.allow_spinning", "0")
        self.session = ort.InferenceSession(
            str(path),
            options,
            providers=["CPUExecutionProvider"],
        )

        inputs = self.session.get_inputs()
        if len(inputs) != 1:
            raise ValueError("模型必须只有一个图像输入")
        self.input_info = inputs[0]

        input_shape = self.input_info.shape
        if len(input_shape) != 4:
            raise ValueError("模型输入必须是 NCHW 四维张量")
        if input_shape[1] != 3:
            raise ValueError("模型输入必须有 3 个颜色通道")
        height, width = input_shape[-2:]
        if not isinstance(height, int) or not isinstance(width, int):
            raise ValueError("模型输入的高和宽必须是固定整数")
        if height <= 0 or width <= 0:
            raise ValueError("模型输入的高和宽必须大于零")
        self.height, self.width = height, width

        metadata_names = self.session.get_modelmeta().custom_metadata_map.get("names")
        if metadata_names is None:
            raise ValueError("模型元数据中缺少 names 类别信息")
        self.labels = self._load_labels(metadata_names)
        if set(self.labels) != set(self.class_names):
            raise ValueError("模型类别与配置不一致")

    @staticmethod
    def _load_labels(metadata_names: str) -> list[str]:
        names = ast.literal_eval(metadata_names)
        if isinstance(names, Mapping):
            try:
                labels = [
                    names[index] if index in names else names[str(index)]
                    for index in range(len(names))
                ]
            except KeyError as exc:
                raise ValueError("模型 names 元数据的类别索引不连续") from exc
        elif isinstance(names, (list, tuple)):
            labels = list(names)
        else:
            raise ValueError("模型 names 元数据必须是字典或列表")

        if not labels or not all(isinstance(label, str) for label in labels):
            raise ValueError("模型 names 元数据必须包含字符串类别名称")
        return labels

    def _prepare_input(
        self,
        frame: Image.Image,
    ) -> tuple[np.ndarray, float, int, int]:
        if not isinstance(frame, Image.Image):
            raise TypeError("frame 必须是 PIL.Image.Image")
        if frame.width <= 0 or frame.height <= 0:
            raise ValueError("输入图像的高和宽必须大于零")

        ratio = min(self.width / frame.width, self.height / frame.height)
        size = (round(frame.width * ratio), round(frame.height * ratio))
        left = (self.width - size[0]) // 2
        top = (self.height - size[1]) // 2

        canvas = Image.new("RGB", (self.width, self.height), LETTERBOX_COLOR)
        resized = frame.convert("RGB").resize(size, Image.Resampling.BILINEAR)
        canvas.paste(resized, (left, top))
        pixels = (
            np.asarray(canvas, dtype=np.float32).transpose(2, 0, 1)[None] / 255.0
        )
        return pixels, ratio, left, top

    def _run_model(self, pixels: np.ndarray) -> np.ndarray:
        outputs = self.session.run(None, {self.input_info.name: pixels})
        if not outputs:
            raise ValueError("模型没有返回检测输出")

        raw_predictions = outputs[0]
        expected_channels = 4 + len(self.labels)
        if (
            raw_predictions.ndim != 3
            or raw_predictions.shape[0] != 1
            or raw_predictions.shape[1] != expected_channels
        ):
            raise ValueError("需要批次为 1 的原始 YOLO11 检测输出")
        return raw_predictions[0].T

    @staticmethod
    def _non_max_suppression(
        boxes: np.ndarray,
        classes: np.ndarray,
        scores: np.ndarray,
        iou_threshold: float,
    ) -> list[int]:
        order = np.argsort(-scores)
        kept: list[int] = []

        while order.size and len(kept) < MAX_DETECTIONS:
            selected = int(order[0])
            remaining = order[1:]
            kept.append(selected)
            if not remaining.size:
                break

            selected_box = boxes[selected]
            intersection = (
                np.minimum(selected_box[2:], boxes[remaining, 2:])
                - np.maximum(selected_box[:2], boxes[remaining, :2])
            ).clip(0).prod(axis=1)
            selected_area = (selected_box[2:] - selected_box[:2]).prod()
            remaining_areas = (boxes[remaining, 2:] - boxes[remaining, :2]).prod(axis=1)
            union = selected_area + remaining_areas - intersection
            iou = intersection / np.maximum(union, 1e-6)

            order = remaining[
                (classes[remaining] != classes[selected]) | (iou <= iou_threshold)
            ]
        return kept

    def predict(
        self,
        frame: Image.Image,
        confidence: float | None = None,
        iou: float | None = None,
    ) -> tuple[list[dict[str, Any]], Image.Image]:
        if confidence is None:
            confidence = self.config["confidence"]
        if iou is None:
            iou = self.config.get("nms_iou", DEFAULT_NMS_IOU)
        if not 0.0 <= confidence <= 1.0:
            raise ValueError("confidence 必须在 0 到 1 之间")
        if not 0.0 <= iou <= 1.0:
            raise ValueError("iou 必须在 0 到 1 之间")

        pixels, ratio, left, top = self._prepare_input(frame)
        predictions = self._run_model(pixels)
        classes = predictions[:, 4:].argmax(axis=1)
        scores = predictions[:, 4:].max(axis=1)
        candidate_indices = np.flatnonzero(scores >= confidence)

        centers = predictions[:, :2]
        sizes = predictions[:, 2:4]
        boxes = np.column_stack((centers - sizes / 2, centers + sizes / 2))
        candidate_boxes = boxes[candidate_indices]
        candidate_classes = classes[candidate_indices]
        candidate_scores = scores[candidate_indices]
        kept_indices = self._non_max_suppression(
            candidate_boxes,
            candidate_classes,
            candidate_scores,
            iou,
        )
        kept_indices = [int(candidate_indices[index]) for index in kept_indices]

        output: list[dict[str, Any]] = []
        marked = frame.copy()
        draw = ImageDraw.Draw(marked)
        offsets = np.array([left, top, left, top])
        limits = np.array([frame.width, frame.height, frame.width, frame.height])

        for index in kept_indices:
            box = boxes[index]
            xyxy = np.clip((box - offsets) / ratio, 0, limits).tolist()
            name = self.labels[classes[index]]
            score = float(scores[index])
            output.append(
                {
                    "category": self.class_names[name],
                    "confidence": score,
                    "xyxy": xyxy,
                }
            )
            draw.rectangle(xyxy, outline="#39bf78", width=3)
            draw.text(
                xyxy[:2],
                f"{name} {score:.2f}",
                fill="white",
                stroke_width=1,
                stroke_fill="black",
            )

        return output, marked
