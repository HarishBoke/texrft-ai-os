from __future__ import annotations

import csv
import io
import uuid
from typing import Any

from backend.models import ShadePredictionRequest
from backend.rft_engine import predict_shade_correction


def _lab_to_approx_hex(l_val: float, a_val: float, b_val: float) -> str:
    """Approximate CIELAB to sRGB hex for inline UI shade swatch display."""
    y = (l_val + 16.0) / 116.0
    x = a_val / 500.0 + y
    z = y - b_val / 200.0

    def f_inv(t: float) -> float:
        return t**3 if t**3 > 0.008856 else (t - 16.0 / 116.0) / 7.787

    xn, yn, zn = 0.95047, 1.0, 1.08883
    xr, yr, zr = xn * f_inv(x), yn * f_inv(y), zn * f_inv(z)

    r = xr * 3.2406 + yr * -1.5372 + zr * -0.4986
    g = xr * -0.9689 + yr * 1.8758 + zr * 0.0415
    b = xr * 0.0557 + yr * -0.2040 + zr * 1.0570

    def gamma(c: float) -> int:
        c = max(0.0, min(1.0, c))
        v = 12.92 * c if c <= 0.0031308 else 1.055 * (c ** (1.0 / 2.4)) - 0.055
        return max(0, min(255, int(round(v * 255))))

    return f"#{gamma(r):02x}{gamma(g):02x}{gamma(b):02x}"


def parse_spectro_file(filename: str, content: str) -> list[dict[str, Any]]:
    """Parse Datacolor/X-Rite .qtx key-value exports or .csv spectral batch sheets."""
    lower = filename.lower()
    records: list[dict[str, Any]] = []

    if lower.endswith(".qtx") or "STD_L" in content or "[STANDARD]" in content:
        kv: dict[str, str] = {}
        for line in content.splitlines():
            line = line.strip()
            if not line or line.startswith("[") or line.startswith("#"):
                continue
            if "=" in line:
                k, v = line.split("=", 1)
                kv[k.strip().upper()] = v.strip()

        def flt(key: str, default: float) -> float:
            try:
                return float(kv.get(key, default))
            except ValueError:
                return default

        records.append(
            {
                "id": kv.get("BATCH_ID", f"DB-{uuid.uuid4().hex[:4].upper()}"),
                "style_code": kv.get("STYLE_CODE", "SW-12"),
                "machine": kv.get("MACHINE", "Datacolor Jet J-06"),
                "substrate": kv.get("SUBSTRATE", "Cotton 100% 30s Combed"),
                "dye_class": kv.get("DYE_CLASS", "Reactive"),
                "shade_name": kv.get("STD_NAME", kv.get("SHADE_NAME", "Uploaded QTX Shade")),
                "target_l": flt("STD_L", 35.0),
                "target_a": flt("STD_A", 2.0),
                "target_b": flt("STD_B", -14.0),
                "actual_l": flt("BAT_L", 36.4),
                "actual_a": flt("BAT_A", 2.6),
                "actual_b": flt("BAT_B", -12.9),
                "bath_ph": flt("BATH_PH", 10.6),
                "bath_temp_c": flt("BATH_TEMP", 60.5),
                "conductivity_ms": flt("CONDUCTIVITY", 42.0),
                "liquor_ratio": flt("LIQUOR_RATIO", 7.8),
                "batch_weight_kg": flt("WEIGHT_KG", 420.0),
            }
        )
    else:
        reader = csv.DictReader(io.StringIO(content))
        for row in reader:
            if not row:
                continue
            norm = {k.strip().lower(): (v or "").strip() for k, v in row.items() if k}
            if "target_l" not in norm and "std_l" not in norm:
                continue

            def cflt(keys: tuple[str, ...], default: float) -> float:
                for k in keys:
                    if k in norm and norm[k] != "":
                        try:
                            return float(norm[k])
                        except ValueError:
                            pass
                return default

            records.append(
                {
                    "id": norm.get("batch_id") or f"DB-{uuid.uuid4().hex[:4].upper()}",
                    "style_code": norm.get("style_code") or "WC-31",
                    "machine": norm.get("machine") or "Spectro Import Jet",
                    "substrate": norm.get("substrate") or "Poly-Cotton 65/35",
                    "dye_class": norm.get("dye_class") or "Reactive",
                    "shade_name": norm.get("shade_name") or norm.get("std_name") or "CSV Imported Shade",
                    "target_l": cflt(("target_l", "std_l"), 40.0),
                    "target_a": cflt(("target_a", "std_a"), 1.0),
                    "target_b": cflt(("target_b", "std_b"), -10.0),
                    "actual_l": cflt(("actual_l", "bat_l"), 41.2),
                    "actual_a": cflt(("actual_a", "bat_a"), 1.5),
                    "actual_b": cflt(("actual_b", "bat_b"), -9.2),
                    "bath_ph": cflt(("bath_ph", "ph"), 10.6),
                    "bath_temp_c": cflt(("bath_temp_c", "temp_c"), 60.0),
                    "conductivity_ms": cflt(("conductivity_ms",), 40.0),
                    "liquor_ratio": cflt(("liquor_ratio", "lr"), 7.5),
                    "batch_weight_kg": cflt(("batch_weight_kg", "weight_kg"), 450.0),
                }
            )

    if not records:
        raise ValueError(
            "Could not parse spectrophotometer data. Upload a Datacolor/X-Rite .qtx file or a .csv with target_l/actual_l columns."
        )

    enriched: list[dict[str, Any]] = []
    for rec in records:
        pred = predict_shade_correction(
            ShadePredictionRequest(
                substrate=rec["substrate"],
                dye_class=rec["dye_class"],
                target_l=rec["target_l"],
                target_a=rec["target_a"],
                target_b=rec["target_b"],
                actual_l=rec["actual_l"],
                actual_a=rec["actual_a"],
                actual_b=rec["actual_b"],
                bath_ph=rec["bath_ph"],
                bath_temp_c=rec["bath_temp_c"],
                liquor_ratio=rec["liquor_ratio"],
                batch_weight_kg=rec["batch_weight_kg"],
            )
        )
        rec["delta_e"] = pred.delta_e_cmc
        rec["rft_status"] = pred.rft_status
        rec["target_hex"] = _lab_to_approx_hex(rec["target_l"], rec["target_a"], rec["target_b"])
        rec["actual_hex"] = _lab_to_approx_hex(rec["actual_l"], rec["actual_a"], rec["actual_b"])
        rec["prediction"] = pred.model_dump()
        enriched.append(rec)

    return enriched
