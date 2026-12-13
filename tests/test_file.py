"""Automated unit tests for the SIRQV Epidemic and Life Simulation project."""
import random
import csv
import pytest

from simulation import create_grid, get_neighbors, count_states, move_cells, run_simulation
from io_utils import save_to_csv
from main import DEFAULT_PARAMETERS, build_comparison_scenarios
from visualization import plot_simulation, plot_comparison, animate_grid


# --- simulation.py tests ---

def test_create_grid_size_and_infected_count():
    """Verify grid dimensions and exact initial Susceptible/Infected counts."""
    grid = create_grid(rows=5, cols=6, initial_infected=4)
    assert len(grid) == 5
    assert all(len(row) == 6 for row in grid)

    counts = count_states(grid, day=0)
    assert counts["I"] == 4
    assert counts["S"] == (5 * 6) - 4


def test_get_neighbors_bounds():
    """Verify neighbor counts for corner, edge, and interior cells without wrap-around."""
    grid = create_grid(rows=4, cols=4, initial_infected=1)
    assert len(get_neighbors(grid, 0, 0)) == 2  # corner
    assert len(get_neighbors(grid, 0, 1)) == 3  # edge
    assert len(get_neighbors(grid, 1, 1)) == 4  # middle


def test_run_simulation_conserves_population():
    """Verify total population (S + I + R + Q + V) remains constant every day."""
    params = DEFAULT_PARAMETERS.copy()
    params["rows"] = 10
    params["cols"] = 10
    params["max_days"] = 30

    history = run_simulation(params, seed=42)
    total_pop = params["rows"] * params["cols"]

    for entry in history:
        assert entry["S"] + entry["I"] + entry["R"] + entry["Q"] + entry["V"] == total_pop


def test_run_simulation_reproducible_with_seed():
    """Verify running the simulation twice with the same seed produces identical results."""
    h1 = run_simulation(DEFAULT_PARAMETERS, seed=123)
    h2 = run_simulation(DEFAULT_PARAMETERS, seed=123)
    assert h1 == h2


def test_run_simulation_return_grids():
    """Verify return_grids=True returns one 2D grid per day matching the grid dimensions."""
    history, grids = run_simulation(DEFAULT_PARAMETERS, seed=42, return_grids=True)
    assert len(history) == len(grids)
    assert len(grids[0]) == DEFAULT_PARAMETERS["rows"]
    assert len(grids[0][0]) == DEFAULT_PARAMETERS["cols"]


# --- main.py tests ---

def test_build_comparison_scenarios():
    """Verify all 4 comparison scenarios disable the right rates without mutating defaults."""
    original = DEFAULT_PARAMETERS.copy()
    scenarios = build_comparison_scenarios(original)

    assert set(scenarios.keys()) == {
        "No Intervention",
        "Quarantine Only",
        "Vaccine Only",
        "Both",
    }
    assert scenarios["No Intervention"]["quarantine_rate"] == 0.0
    assert scenarios["No Intervention"]["vaccination_rate"] == 0.0
    assert scenarios["Quarantine Only"]["vaccination_rate"] == 0.0
    assert scenarios["Vaccine Only"]["quarantine_rate"] == 0.0

    # Make sure the original dictionary was not modified
    assert original == DEFAULT_PARAMETERS


# --- io_utils.py tests ---

def test_save_to_csv_writes_expected_file(tmp_path):
    """Verify save_to_csv creates a valid CSV whose rows match the original history."""
    sample_history = [
        {"day": 0, "S": 99, "I": 1, "R": 0, "Q": 0, "V": 0},
        {"day": 1, "S": 95, "I": 4, "R": 1, "Q": 0, "V": 0},
    ]
    out_file = tmp_path / "test_results.csv"
    save_to_csv(sample_history, str(out_file))

    assert out_file.exists()
    with open(out_file, mode="r", encoding="utf-8") as f:
        rows = list(csv.DictReader(f))

    rows_as_ints = [{k: int(v) for k, v in row.items()} for row in rows]
    assert rows_as_ints == sample_history
    assert rows_as_ints == sample_history


def test_save_to_csv_empty_raises_error(tmp_path):
    """Verify save_to_csv raises a ValueError when given an empty history list."""
    with pytest.raises(ValueError):
        save_to_csv([], str(tmp_path / "empty.csv"))


# --- visualization.py tests ---

def test_visualization_empty_inputs_raise_error():
    """Verify all visualization functions raise a ValueError on empty inputs."""
    with pytest.raises(ValueError):
        plot_simulation([], show=False, save_path=None)
    with pytest.raises(ValueError):
        plot_comparison({}, show=False, save_path=None)
    with pytest.raises(ValueError):
        animate_grid([], show=False, save_path=None)


# --- Movement related tests ---
def test_move_cells_conserves_population():
    """Swapping cells must never create or erase individuals."""
    random.seed(42)
    grid = [
        ["S", "I", "R"],
        ["Q", "V", "S"],
        ["I", "S", "S"],
    ]
    before = count_states(grid, 0)
    move_cells(grid, move_prob=1.0)
    after = count_states(grid, 0)

    assert before == after


def test_move_cells_keeps_quarantined_stationary():
    """Quarantined ('Q') cells must never move or be swapped with."""
    random.seed(42)
    grid = [
        ["S", "I", "S"],
        ["S", "Q", "S"],
        ["Q", "S", "V"],
    ]
    for _ in range(10):
        move_cells(grid, move_prob=1.0)

    assert grid[1][1] == "Q"
    assert grid[2][0] == "Q"


def test_run_simulation_reproducible_with_movement():
    """Simulations with cell movement must produce identical histories for the same seed."""
    params = {
        "rows": 10,
        "cols": 10,
        "initial_infected": 3,
        "infection_prob": 0.3,
        "recovery_prob": 0.1,
        "quarantine_rate": 0.2,
        "vaccination_rate": 0.15,
        "quarantine_day": 3,
        "vaccination_day": 5,
        "move_prob": 0.3,
        "max_days": 20,
    }
    history_1 = run_simulation(params, seed=42)
    history_2 = run_simulation(params, seed=42)

    assert history_1 == history_2