"""Web interface server for the SIRQV Epidemic and Life Simulation.

Serves an interactive single-page web application backed directly by the
project's core simulation engine (`simulation.py`) and utilities (`io_utils.py`).

Usage:
    python web_app.py
    python web_app.py --port 8080 --no-browser
"""
from __future__ import annotations

import argparse
import csv
import io
import json
import mimetypes
import os
import random
import tempfile
import threading
import webbrowser
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

from io_utils import save_to_csv
from simulation import run_simulation

# Import defaults and scenario builder from main.py when matplotlib is available;
# otherwise fall back to identical definitions so the web UI works zero-dependency.
try:
    from main import DEFAULT_PARAMETERS, build_comparison_scenarios
except Exception:
    DEFAULT_PARAMETERS = {
        "rows": 20,
        "cols": 20,
        "initial_infected": 5,
        "infection_prob": 0.3,
        "recovery_prob": 0.1,
        "quarantine_rate": 0.2,
        "vaccination_rate": 0.15,
        "quarantine_day": 5,
        "vaccination_day": 10,
        "max_days": 100,
        "move_prob": 0.2,
    }

    def build_comparison_scenarios(base_params: dict[str, Any]) -> dict[str, dict[str, Any]]:
        """Create 4 parameter sets comparing intervention strategies."""
        no_intervention = base_params.copy()
        no_intervention["quarantine_rate"] = 0.0
        no_intervention["vaccination_rate"] = 0.0

        quarantine_only = base_params.copy()
        quarantine_only["vaccination_rate"] = 0.0

        vaccine_only = base_params.copy()
        vaccine_only["quarantine_rate"] = 0.0

        both = base_params.copy()

        return {
            "No Intervention": no_intervention,
            "Quarantine Only": quarantine_only,
            "Vaccine Only": vaccine_only,
            "Both": both,
        }

try:
    from PIL import Image, ImageDraw, ImageFont

    PIL_AVAILABLE = True
except Exception:
    PIL_AVAILABLE = False


BASE_DIR = Path(__file__).resolve().parent
WEB_DIR = BASE_DIR / "docs" if (BASE_DIR / "docs").is_dir() else BASE_DIR / "web"

# simulation.py uses Python's global `random` module, so serialize runs with a lock
# to guarantee deterministic, race-free reproducibility across concurrent HTTP requests.
SIM_LOCK = threading.Lock()
SYS_RNG = random.SystemRandom()

PRESETS = [
    {
        "id": "default",
        "name": "Default (Balanced)",
        "description": "Original project defaults with moderate spread, quarantine Day 5, vaccine Day 10.",
        "params": DEFAULT_PARAMETERS.copy(),
    },
    {
        "id": "rapid_outbreak",
        "name": "Rapid Outbreak",
        "description": "High contagion and mobility with delayed interventions.",
        "params": {
            "rows": 25,
            "cols": 25,
            "initial_infected": 8,
            "infection_prob": 0.55,
            "recovery_prob": 0.08,
            "quarantine_rate": 0.15,
            "vaccination_rate": 0.10,
            "quarantine_day": 10,
            "vaccination_day": 18,
            "move_prob": 0.45,
            "max_days": 120,
        },
    },
    {
        "id": "strict_containment",
        "name": "Strict Containment",
        "description": "Early, aggressive quarantine and low population mobility.",
        "params": {
            "rows": 20,
            "cols": 20,
            "initial_infected": 6,
            "infection_prob": 0.35,
            "recovery_prob": 0.12,
            "quarantine_rate": 0.55,
            "vaccination_rate": 0.10,
            "quarantine_day": 3,
            "vaccination_day": 14,
            "move_prob": 0.05,
            "max_days": 100,
        },
    },
    {
        "id": "vaccine_blitz",
        "name": "Early Vaccine Blitz",
        "description": "Rapid immunization rollout starting on Day 4.",
        "params": {
            "rows": 24,
            "cols": 24,
            "initial_infected": 5,
            "infection_prob": 0.35,
            "recovery_prob": 0.10,
            "quarantine_rate": 0.15,
            "vaccination_rate": 0.30,
            "quarantine_day": 8,
            "vaccination_day": 4,
            "move_prob": 0.20,
            "max_days": 100,
        },
    },
    {
        "id": "large_city",
        "name": "Large Grid (40x40)",
        "description": "Higher-resolution 1,600-cell spatial wave visualization.",
        "params": {
            "rows": 40,
            "cols": 40,
            "initial_infected": 12,
            "infection_prob": 0.32,
            "recovery_prob": 0.09,
            "quarantine_rate": 0.20,
            "vaccination_rate": 0.12,
            "quarantine_day": 6,
            "vaccination_day": 14,
            "move_prob": 0.25,
            "max_days": 120,
        },
    },
]

STATE_COLORS_RGB = {
    "S": (59, 130, 246),   # Blue
    "I": (239, 68, 68),    # Red
    "R": (16, 185, 129),   # Green
    "Q": (245, 158, 11),   # Orange
    "V": (139, 92, 246),   # Purple
}


def validate_params(raw: dict[str, Any] | None) -> dict[str, Any]:
    """Validate and coerce simulation parameters against project bounds."""
    data = DEFAULT_PARAMETERS.copy()
    if raw:
        data.update(raw)

    def parse_int(key: str, min_val: int, max_val: int) -> int:
        try:
            val = int(data[key])
        except (KeyError, TypeError, ValueError) as exc:
            raise ValueError(f"'{key}' must be an integer.") from exc
        if val < min_val or val > max_val:
            raise ValueError(f"'{key}' must be between {min_val} and {max_val}.")
        return val

    def parse_float(key: str, min_val: float = 0.0, max_val: float = 1.0) -> float:
        try:
            val = float(data[key])
        except (KeyError, TypeError, ValueError) as exc:
            raise ValueError(f"'{key}' must be a number.") from exc
        if val < min_val or val > max_val:
            raise ValueError(f"'{key}' must be between {min_val} and {max_val}.")
        return round(val, 6)

    rows = parse_int("rows", 2, 100)
    cols = parse_int("cols", 2, 100)
    total_cells = rows * cols

    return {
        "rows": rows,
        "cols": cols,
        "initial_infected": parse_int("initial_infected", 1, total_cells),
        "infection_prob": parse_float("infection_prob", 0.0, 1.0),
        "recovery_prob": parse_float("recovery_prob", 0.0, 1.0),
        "quarantine_rate": parse_float("quarantine_rate", 0.0, 1.0),
        "vaccination_rate": parse_float("vaccination_rate", 0.0, 1.0),
        "quarantine_day": parse_int("quarantine_day", 0, 1000),
        "vaccination_day": parse_int("vaccination_day", 0, 1000),
        "move_prob": parse_float("move_prob", 0.0, 1.0),
        "max_days": parse_int("max_days", 1, 500),
    }


def parse_seed(raw_seed: Any) -> int:
    """Return an explicit integer seed, generating a random one if blank/None."""
    if raw_seed is None or str(raw_seed).strip() == "":
        return SYS_RNG.randint(1, 999_999)
    try:
        return int(str(raw_seed).strip())
    except ValueError as exc:
        raise ValueError("Seed must be a whole number or left blank for random.") from exc


def encode_grids(grids: list[list[list[str]]]) -> list[list[str]]:
    """Compress each 2D grid day into a list of compact row strings."""
    return [["".join(row) for row in grid] for grid in grids]


def summarize_history(history: list[dict[str, int]], params: dict[str, Any]) -> dict[str, Any]:
    """Compute high-level epidemiological summary metrics from a simulation history."""
    total_pop = params["rows"] * params["cols"]
    final = history[-1]
    peak_i_entry = max(history, key=lambda h: h["I"])
    peak_active_entry = max(history, key=lambda h: h["I"] + h["Q"])
    peak_q_entry = max(history, key=lambda h: h["Q"])

    ever_infected = final["I"] + final["R"] + final["Q"]
    attack_rate = round((ever_infected / total_pop) * 100, 2) if total_pop else 0.0
    ended_early = (final["I"] == 0 and final["Q"] == 0) and (final["day"] < params["max_days"])

    return {
        "total_population": total_pop,
        "days_simulated": final["day"],
        "ended_early": ended_early,
        "peak_infected": peak_i_entry["I"],
        "peak_infected_day": peak_i_entry["day"],
        "peak_active": peak_active_entry["I"] + peak_active_entry["Q"],
        "peak_active_day": peak_active_entry["day"],
        "peak_quarantined": peak_q_entry["Q"],
        "peak_quarantined_day": peak_q_entry["day"],
        "ever_infected": ever_infected,
        "attack_rate_pct": attack_rate,
        "final_counts": final,
    }


def execute_single(params: dict[str, Any], seed: int) -> tuple[list[dict[str, int]], list[list[list[str]]]]:
    """Run a single simulation deterministically under SIM_LOCK."""
    with SIM_LOCK:
        return run_simulation(params, seed=seed, return_grids=True)


def execute_comparison(base_params: dict[str, Any], seed: int) -> dict[str, dict[str, Any]]:
    """Run all 4 intervention comparison scenarios with the same seed."""
    scenario_params = build_comparison_scenarios(base_params)
    results: dict[str, dict[str, Any]] = {}
    with SIM_LOCK:
        for name, s_params in scenario_params.items():
            history, grids = run_simulation(s_params, seed=seed, return_grids=True)
            results[name] = {
                "params": s_params,
                "history": history,
                "grids": grids,
            }
    return results


def _load_font(size: int) -> Any:
    if not PIL_AVAILABLE:
        return None
    for candidate in ("arial.ttf", "segoeui.ttf", "DejaVuSans.ttf"):
        try:
            return ImageFont.truetype(candidate, size)
        except Exception:
            continue
    return ImageFont.load_default()


def _render_grid_image(grid: list[list[str]], target_size: int) -> Image.Image:
    rows = len(grid)
    cols = len(grid[0]) if rows else 0
    cell_px = max(4, min(28, target_size // max(rows, cols, 1)))
    gap = 1 if cell_px >= 8 else 0
    width = cols * cell_px + gap
    height = rows * cell_px + gap

    img = Image.new("RGB", (width, height), (241, 245, 249))
    draw = ImageDraw.Draw(img)
    for r, row in enumerate(grid):
        y0 = r * cell_px + gap
        y1 = y0 + cell_px - gap - 1
        for c, cell in enumerate(row):
            x0 = c * cell_px + gap
            x1 = x0 + cell_px - gap - 1
            color = STATE_COLORS_RGB.get(cell, (203, 213, 225))
            draw.rectangle([x0, y0, max(x0, x1), max(y0, y1)], fill=color)
    return img


def _draw_legend(draw: ImageDraw.ImageDraw, width: int, y: int, font: Any) -> None:
    items = [
        ("S", "Susceptible"),
        ("I", "Infected"),
        ("R", "Recovered"),
        ("Q", "Quarantined"),
        ("V", "Vaccinated"),
    ]
    item_width = 104
    total_w = len(items) * item_width
    start_x = max(12, (width - total_w) // 2)
    for idx, (code, label) in enumerate(items):
        x = start_x + idx * item_width
        draw.rectangle([x, y + 2, x + 12, y + 14], fill=STATE_COLORS_RGB[code])
        draw.text((x + 17, y), label, fill=(51, 65, 85), font=font)


def build_single_gif(grids: list[list[list[str]]], history: list[dict[str, int]], fps: int = 5) -> bytes:
    """Render an animated GIF of a single 2D grid simulation using Pillow."""
    if not PIL_AVAILABLE:
        raise RuntimeError("Pillow is not installed; GIF export is unavailable.")

    fps = max(1, min(20, int(fps)))
    duration_ms = int(1000 / fps)
    title_font = _load_font(17)
    sub_font = _load_font(12)

    sample_grid_img = _render_grid_image(grids[0], target_size=460)
    gw, gh = sample_grid_img.size
    pad_x = 28
    header_h = 56
    footer_h = 44
    canvas_w = max(540, gw + pad_x * 2)
    canvas_h = header_h + gh + footer_h
    grid_x = (canvas_w - gw) // 2

    frames: list[Image.Image] = []
    for day_idx, grid in enumerate(grids):
        frame = Image.new("RGB", (canvas_w, canvas_h), (255, 255, 255))
        draw = ImageDraw.Draw(frame)
        grid_img = _render_grid_image(grid, target_size=460)
        frame.paste(grid_img, (grid_x, header_h))

        stats = history[day_idx]
        draw.text((pad_x, 12), f"SIRQV Epidemic Spread  —  Day {stats['day']}", fill=(15, 23, 42), font=title_font)
        counts_line = (
            f"S: {stats['S']}   I: {stats['I']}   R: {stats['R']}   "
            f"Q: {stats['Q']}   V: {stats['V']}"
        )
        draw.text((pad_x, 35), counts_line, fill=(71, 85, 105), font=sub_font)
        _draw_legend(draw, canvas_w, header_h + gh + 14, sub_font)
        frames.append(frame.convert("P", palette=Image.Palette.ADAPTIVE, colors=64))

    buf = io.BytesIO()
    frames[0].save(
        buf,
        format="GIF",
        save_all=True,
        append_images=frames[1:],
        duration=duration_ms,
        loop=0,
        optimize=True,
    )
    return buf.getvalue()


def build_comparison_gif(results: dict[str, dict[str, Any]], fps: int = 5) -> bytes:
    """Render a synchronized 2x2 animated GIF comparing all 4 scenarios."""
    if not PIL_AVAILABLE:
        raise RuntimeError("Pillow is not installed; GIF export is unavailable.")

    fps = max(1, min(20, int(fps)))
    duration_ms = int(1000 / fps)
    title_font = _load_font(18)
    label_font = _load_font(13)
    sub_font = _load_font(11)

    ordered = list(results.items())
    max_frames = max(len(item[1]["grids"]) for item in ordered)
    sample_img = _render_grid_image(ordered[0][1]["grids"][0], target_size=260)
    gw, gh = sample_img.size

    pad_x = 24
    col_gap = 24
    row_gap = 20
    panel_header = 34
    top_header = 44
    footer_h = 40

    canvas_w = max(580, pad_x * 2 + gw * 2 + col_gap)
    canvas_h = top_header + (panel_header + gh) * 2 + row_gap + footer_h
    left_offset = (canvas_w - (gw * 2 + col_gap)) // 2

    frames: list[Image.Image] = []
    for frame_idx in range(max_frames):
        frame = Image.new("RGB", (canvas_w, canvas_h), (255, 255, 255))
        draw = ImageDraw.Draw(frame)
        draw.text(
            (left_offset, 12),
            f"SIRQV 4-Strategy Comparison  —  Day {frame_idx}",
            fill=(15, 23, 42),
            font=title_font,
        )

        for idx, (name, data) in enumerate(ordered[:4]):
            grids = data["grids"]
            history = data["history"]
            day_i = min(frame_idx, len(grids) - 1)
            stats = history[day_i]

            col = idx % 2
            row = idx // 2
            px = left_offset + col * (gw + col_gap)
            py = top_header + row * (panel_header + gh + row_gap)

            suffix = f"Day {day_i}" if day_i == frame_idx else f"Ended Day {day_i}"
            draw.text((px, py), f"{name} ({suffix})", fill=(15, 23, 42), font=label_font)
            draw.text(
                (px, py + 17),
                f"I:{stats['I']}  Q:{stats['Q']}  R:{stats['R']}  V:{stats['V']}",
                fill=(100, 116, 139),
                font=sub_font,
            )

            g_img = _render_grid_image(grids[day_i], target_size=260)
            frame.paste(g_img, (px, py + panel_header))

        _draw_legend(draw, canvas_w, canvas_h - footer_h + 12, sub_font)
        frames.append(frame.convert("P", palette=Image.Palette.ADAPTIVE, colors=64))

    buf = io.BytesIO()
    frames[0].save(
        buf,
        format="GIF",
        save_all=True,
        append_images=frames[1:],
        duration=duration_ms,
        loop=0,
        optimize=True,
    )
    return buf.getvalue()


def history_to_csv_bytes(history: list[dict[str, int]]) -> bytes:
    """Use the project's io_utils.save_to_csv to generate exact CSV output."""
    tmp_path = None
    try:
        with tempfile.NamedTemporaryFile(mode="w", suffix=".csv", delete=False, encoding="utf-8") as tmp:
            tmp_path = tmp.name
        save_to_csv(history, file_name=tmp_path)
        return Path(tmp_path).read_bytes()
    finally:
        if tmp_path and os.path.exists(tmp_path):
            try:
                os.remove(tmp_path)
            except OSError:
                pass


def comparison_to_csv_bytes(scenarios: dict[str, list[dict[str, int]]]) -> bytes:
    """Export all 4 comparison scenario histories into one tidy CSV file."""
    output = io.StringIO()
    writer = csv.DictWriter(output, fieldnames=["scenario", "day", "S", "I", "R", "Q", "V"])
    writer.writeheader()
    for name, history in scenarios.items():
        for row in history:
            writer.writerow(
                {
                    "scenario": name,
                    "day": row["day"],
                    "S": row["S"],
                    "I": row["I"],
                    "R": row["R"],
                    "Q": row["Q"],
                    "V": row["V"],
                }
            )
    return output.getvalue().encode("utf-8")


class SIRQVRequestHandler(BaseHTTPRequestHandler):
    """HTTP request handler serving static UI files and simulation API endpoints."""

    server_version = "SIRQVWeb/1.0"

    def log_message(self, format: str, *args: Any) -> None:
        # Clean concise request logs
        print(f"[SIRQV] {self.address_string()} - {format % args}")

    def _send_bytes(
        self,
        data: bytes,
        content_type: str,
        status: int = HTTPStatus.OK,
        extra_headers: dict[str, str] | None = None,
    ) -> None:
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        if extra_headers:
            for k, v in extra_headers.items():
                self.send_header(k, v)
        self.end_headers()
        self.wfile.write(data)

    def _send_json(self, payload: Any, status: int = HTTPStatus.OK) -> None:
        body = json.dumps(payload, separators=(",", ":")).encode("utf-8")
        self._send_bytes(body, "application/json; charset=utf-8", status=status)

    def _read_json_body(self) -> dict[str, Any]:
        length = int(self.headers.get("Content-Length", "0") or "0")
        if length <= 0:
            return {}
        if length > 10 * 1024 * 1024:
            raise ValueError("Request payload too large.")
        raw = self.rfile.read(length)
        try:
            data = json.loads(raw.decode("utf-8"))
        except json.JSONDecodeError as exc:
            raise ValueError("Invalid JSON body.") from exc
        if not isinstance(data, dict):
            raise ValueError("JSON body must be an object.")
        return data

    def _serve_static(self, req_path: str) -> None:
        clean = req_path.lstrip("/")
        if clean == "":
            clean = "index.html"

        target = (WEB_DIR / clean).resolve()
        try:
            target.relative_to(WEB_DIR.resolve())
        except ValueError:
            self._send_json({"error": "Forbidden"}, status=HTTPStatus.FORBIDDEN)
            return

        if not target.is_file():
            self._send_json({"error": "Not found"}, status=HTTPStatus.NOT_FOUND)
            return

        mime, _ = mimetypes.guess_type(str(target))
        content_type = mime or "application/octet-stream"
        if content_type.startswith("text/") or content_type in ("application/javascript", "application/json"):
            content_type += "; charset=utf-8"
        self._send_bytes(target.read_bytes(), content_type)

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path

        if path == "/api/health":
            self._send_json({"status": "ok", "gif_available": PIL_AVAILABLE})
            return

        if path == "/api/defaults":
            self._send_json(
                {
                    "defaults": DEFAULT_PARAMETERS,
                    "presets": PRESETS,
                    "gif_available": PIL_AVAILABLE,
                }
            )
            return

        self._serve_static(path)

    def do_POST(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path

        try:
            body = self._read_json_body()

            if path == "/api/simulate":
                params = validate_params(body.get("params"))
                seed = parse_seed(body.get("seed"))
                history, grids = execute_single(params, seed=seed)
                self._send_json(
                    {
                        "params": params,
                        "seed": seed,
                        "history": history,
                        "grids": encode_grids(grids),
                        "summary": summarize_history(history, params),
                    }
                )
                return

            if path == "/api/compare":
                base_params = validate_params(body.get("params"))
                seed = parse_seed(body.get("seed"))
                raw_results = execute_comparison(base_params, seed=seed)

                scenarios_payload: dict[str, Any] = {}
                max_day = 0
                for name, data in raw_results.items():
                    summary = summarize_history(data["history"], data["params"])
                    max_day = max(max_day, summary["days_simulated"])
                    scenarios_payload[name] = {
                        "params": data["params"],
                        "history": data["history"],
                        "grids": encode_grids(data["grids"]),
                        "summary": summary,
                    }

                self._send_json(
                    {
                        "base_params": base_params,
                        "seed": seed,
                        "max_day": max_day,
                        "scenarios": scenarios_payload,
                    }
                )
                return

            if path == "/api/export/csv":
                mode = body.get("mode", "single")
                if mode == "compare":
                    scenarios = body.get("scenarios")
                    if not isinstance(scenarios, dict) or not scenarios:
                        raise ValueError("No comparison scenario data provided.")
                    csv_bytes = comparison_to_csv_bytes(scenarios)
                    filename = "comparison_results.csv"
                else:
                    history = body.get("history")
                    if not isinstance(history, list) or not history:
                        raise ValueError("No simulation history provided.")
                    csv_bytes = history_to_csv_bytes(history)
                    filename = "simulation_results.csv"

                self._send_bytes(
                    csv_bytes,
                    "text/csv; charset=utf-8",
                    extra_headers={"Content-Disposition": f'attachment; filename="{filename}"'},
                )
                return

            if path == "/api/export/gif":
                mode = body.get("mode", "single")
                params = validate_params(body.get("params"))
                seed = parse_seed(body.get("seed"))
                fps = int(body.get("fps", 5))

                if mode == "compare":
                    results = execute_comparison(params, seed=seed)
                    gif_bytes = build_comparison_gif(results, fps=fps)
                    filename = "comparison_spread.gif"
                else:
                    history, grids = execute_single(params, seed=seed)
                    gif_bytes = build_single_gif(grids, history, fps=fps)
                    filename = "epidemic_spread.gif"

                self._send_bytes(
                    gif_bytes,
                    "image/gif",
                    extra_headers={"Content-Disposition": f'attachment; filename="{filename}"'},
                )
                return

            self._send_json({"error": "Unknown API endpoint."}, status=HTTPStatus.NOT_FOUND)

        except ValueError as exc:
            self._send_json({"error": str(exc)}, status=HTTPStatus.BAD_REQUEST)
        except Exception as exc:
            self._send_json({"error": f"Server error: {exc}"}, status=HTTPStatus.INTERNAL_SERVER_ERROR)


def create_server(host: str = "127.0.0.1", port: int = 8000) -> ThreadingHTTPServer:
    """Create and configure the threaded HTTP server."""
    return ThreadingHTTPServer((host, port), SIRQVRequestHandler)


def main() -> None:
    parser = argparse.ArgumentParser(description="Run the SIRQV Epidemic Simulation web interface.")
    parser.add_argument("--host", default="127.0.0.1", help="Host interface to bind (default: 127.0.0.1)")
    parser.add_argument("--port", type=int, default=8000, help="Port to listen on (default: 8000)")
    parser.add_argument("--no-browser", action="store_true", help="Do not automatically open the web browser")
    args = parser.parse_args()

    server = create_server(args.host, args.port)
    url = f"http://{args.host}:{args.port}"
    print(f"SIRQV Epidemic Simulation Web Interface running at {url}")
    print("Press Ctrl+C to stop the server.")

    if not args.no_browser:
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down server...")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
