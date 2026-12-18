# SIRQV Epidemic Simulation

This program visualizes the spread of an epidemic over the course of multiple days on a *2D grid* across **5** population states: **S**usceptible, **I**nfected, **R**ecovered, **Q**uarantined, and **V**accinated (**SIRQV**!).

## Preview

![2D Epidemic Spread](sample_data/epidemic_spread.gif)

![Population Curves](sample_data/simulation_plot.png)

![Intervention Comparison](sample_data/comparison_plot.png)

![2x2 Scenario Comparison](sample_data/comparison_spread.gif)

## Key Features

- Interactive terminal menu supporting default parameters, custom parameters, and a 4-strategy scenario comparison mode (using either default or custom base parameters).
- Spatial movement of cells across the grid (`move_prob`) while keeping quarantined cells stationary.
- Optional integer seed for reproducible simulations.
- Automated CSV export, population trend plots, single-run 2D grid `.gif` animation, and synchronized 2×2 comparison `.gif` animation.

## Quick Start

**Prerequisites:** Python 3.10+

1. **Clone the repository**
   ```bash
   git clone https://github.com/reemreda202621-hub/Epidemic-and-Life-Simulation
   cd Epidemic-and-Life-Simulation
   ```

2. **Install dependencies**
   ```bash
   pip install -r requirements.txt
   ```

3. **Run the simulation**
   - **Web Interface (local Python backend):**
     ```bash
     python web_app.py
     ```
     Opens the interactive **SIRQV Studio** dashboard in your browser at `http://127.0.0.1:8000` (use `--port` or `--no-browser` as needed).
   - **GitHub Pages (static browser mode):**
     Enable **Settings → Pages → Source: Deploy from a branch → Folder: `/docs`** to publish a live website that runs the SIRQV engine directly in the browser with no Python install required.
   - **Terminal CLI:**
     ```bash
     python main.py
     ```

4. **Run the test suite**
   ```bash
   python -m pytest -v
   ```
   *(Verifies grid initialization, neighbor bounds, population conservation, cell movement, seed reproducibility, scenario isolation, and CSV export.)*

## How the SIRQV Model Works

*Firstly,* let's explain the population states:

| State | Description |
| :--- | :--- |
| ![Susceptible (S)](https://img.shields.io/badge/Susceptible_(S)-BFDBFE?style=flat-square) | Cells that are prone to infection by neighboring infected cells; default state of all cells **except** the initially infected. |
| ![Infected (I)](https://img.shields.io/badge/Infected_(I)-FECACA?style=flat-square) | Cells that carry the disease and can spread it to neighboring cells. Infected cells cannot recover during Days 1–2. |
| ![Recovered (R)](https://img.shields.io/badge/Recovered_(R)-BBF7D0?style=flat-square) | Cells that previously carried the disease and cannot be reinfected. |
| ![Quarantined (Q)](https://img.shields.io/badge/Quarantined_(Q)-FED7AA?style=flat-square) | Infected cells that cannot infect neighboring cells and cannot move, but can still recover. |
| ![Vaccinated (V)](https://img.shields.io/badge/Vaccinated_(V)-E9D5FF?style=flat-square) | Previously Susceptible cells that received the vaccine and cannot be infected. |

### Daily Simulation Cycle

Each simulated day goes through **three stages:**

- **Stage 1: Spread, Recovery, and Quarantine**  
  Infected (`I`) cells can spread the disease to adjacent Susceptible (`S`) neighbors (up, down, left, right) based on `infection_prob`. Starting on Day 3 (`day > 2`), Infected cells can recover based on `recovery_prob`, or—once `quarantine_day` is reached—enter Quarantine (`Q`) based on `quarantine_rate`. Quarantined cells can also recover each day based on `recovery_prob`.
- **Stage 2: Vaccination**  
  Starting on `vaccination_day`, remaining Susceptible (`S`) cells can be vaccinated (`V`) each day based on `vaccination_rate`.
- **Stage 3: Cell Movement**  
  Non-quarantined cells randomly swap positions with an adjacent non-quarantined neighbor based on `move_prob` (at most once per day), while **Quarantined (`Q`) cells remain stationary**.

> **Early Termination:** The simulation stops automatically before `max_days` if no active Infected (`I`) or Quarantined (`Q`) cells remain.

### Simulation Parameters

| Parameter | Default | Valid Range | Description |
| :--- | :---: | :---: | :--- |
| `rows` | `20` | `>= 2` | Number of rows in the 2D grid |
| `cols` | `20` | `>= 2` | Number of columns in the 2D grid |
| `initial_infected` | `5` | `1` to `rows × cols` | Number of Infected cells placed on Day 0 |
| `infection_prob` | `0.3` | `0.0 – 1.0` | Probability an Infected cell infects an adjacent Susceptible neighbor |
| `recovery_prob` | `0.1` | `0.0 – 1.0` | Daily probability an Infected or Quarantined cell recovers |
| `quarantine_rate` | `0.2` | `0.0 – 1.0` | Daily probability an Infected cell enters Quarantine |
| `vaccination_rate` | `0.15` | `0.0 – 1.0` | Daily probability a Susceptible cell gets Vaccinated |
| `quarantine_day` | `5` | `>= 0` | Day when quarantine intervention begins |
| `vaccination_day` | `10` | `>= 0` | Day when vaccination rollout begins |
| `move_prob` | `0.2` | `0.0 – 1.0` | Daily probability a non-quarantined cell swaps with an adjacent neighbor |
| `max_days` | `100` | `>= 1` | Maximum number of days to simulate |

## Sample Data & Reproducibility

This simulation generates all data procedurally—no external input dataset is required. Reference outputs generated with `DEFAULT_PARAMETERS` and `seed=42` are included in the `sample_data/` folder:

* `sample_data/simulation_results.csv` — Daily S, I, R, Q, V population counts
* `sample_data/simulation_plot.png` — Population curves over time
* `sample_data/epidemic_spread.gif` — 2D grid animation of the single run
* `sample_data/comparison_plot.png` — Infected (`I`) curve comparison across all 4 intervention strategies
* `sample_data/comparison_spread.gif` — Synchronized 2×2 grid animation of all 4 strategies

### How to Reproduce the Exact Outputs

1. Run `python main.py`.
2. Select **Option 1** (default parameters) and enter seed **`42`** to generate `simulation_results.csv`, `simulation_plot.png`, and `epidemic_spread.gif`.
3. Select **Option 3** (scenario comparison), enter **`n`** for default parameters, enter seed **`42`**, and enter **`y`** for the 2×2 animation to generate `comparison_plot.png` and `comparison_spread.gif`.

### Sample CSV Output (`simulation_results.csv`)

```csv
day,S,I,R,Q,V
0,395,5,0,0,0
1,391,9,0,0,0
2,386,14,0,0,0
```

## Project Structure

```text
Epidemic-and-Life-Simulation/
├── main.py              # Interactive CLI menu and simulation orchestration
├── web_app.py           # Local web server and JSON/CSV/GIF API for the web UI
├── docs/                # Interactive SIRQV Studio web frontend (GitHub Pages + local UI)
├── simulation.py        # Core SIRQV grid engine, daily step logic, and cell movement
├── visualization.py     # Population plots, comparison charts, and 2D grid GIF animations
├── io_utils.py          # CSV export utility
├── requirements.txt     # Python dependencies
├── tests/               # Pytest unit test suite
└── sample_data/         # Reproducible seed=42 CSV, plots, and GIFs
```

## Team

| Member | Responsibilities |
| :--- | :--- |
| **Adham Ahmed** | Core SIRQV simulation engine (`simulation.py`), cell movement, unit tests, `README.md` |
| **Jana Walid** | CLI interface & comparison orchestration (`main.py`), unit tests, `README.md` |
| **Reem Reda** | Data visualization & 2D grid animations (`visualization.py`), CSV export (`io_utils.py`) |