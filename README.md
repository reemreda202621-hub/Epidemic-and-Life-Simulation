# SIRQV Epidemic Simulation
This program visualizes the spread of an epidemic over the course of multiple days on a *2D grid* across **5** population states: **S**usceptible, **I**nfected, **R**ecovered, **Q**uarantined, **V**accinated (**SIRQV**!).

## Preview
![2D Epidemic Spread](sample_data/epidemic_spread.gif)
![Population Curves](sample_data/simulation_plot.png)
![Intervention Comparison](sample_data/comparison_plot.png)

## Key Features
- Starts with a terminal menu giving the user several options between running with default or custom epidemic parameters, and scenario comparison mode.
- "Realistic" spatial movement of the cells while keeping quarantined cells stationary.
- Optional integer seed for reproducible simulations.
- Automated CSV, population trends export, and 2D animated grid display (exported as GIF).

## Quick Start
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
| ![Infected (I)](https://img.shields.io/badge/Infected_(I)-FECACA?style=flat-square) | Cells that carry the disease and can spread it to neighboring cells. Initial infected have no chance of recovery at Day 1. |
| ![Recovered (R)](https://img.shields.io/badge/Recovered_(R)-BBF7D0?style=flat-square) | Cells that previously carried the disease and cannot be reinfected. |
| ![Quarantined (Q)](https://img.shields.io/badge/Quarantined_(Q)-FED7AA?style=flat-square) | Infected cells that cannot infect neighboring cells and cannot move. |
| ![Vaccinated (V)](https://img.shields.io/badge/Vaccinated_(V)-E9D5FF?style=flat-square) | Previously Susceptible cells that got the vaccination and cannot be infected. |

### Daily Simulation Cycle
Each simulated day goes through **three stages:**
- **Stage 1: Spread, Recovery, and Quarantine** 

Infected cells start to spread the disease to neighboring Susceptible cells (up, down, left, right) based on `infected_prob`. Starting on Day 2, Infected cells can either enter recovery based on `recovery_prob` or once `quarantine_day` is reached, the cell enters Quarantine based on `quarantine_rate`.

* **Stage 2: Vaccination**

On `vaccination_day`, vaccinations start to occur to Susceptible cells based on `vaccination_prob`.

* **Stage 3: Cell Movement**

All cells move by randomly swapping places with neighboring cells **except for the Quarantined cells.** 

## Parameters Table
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
2. Select **Option 1** (default parameters), enter seed **`42`**, and confirm the 2D animation to reproduce `simulation_results.csv`, `simulation_plot.png`, and `epidemic_spread.gif`.
3. Select **Option 3** (scenario comparison), choose **`n`** for default parameters, enter seed **`42`**, and enter **`y`** for the 2×2 animation to reproduce `comparison_plot.png` and `comparison_spread.gif`.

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
| **Adham Ahmed** | Core SIRQV simulation engine (`simulation.py`), cell movement, unit tests, README.md file |
| **Jana Walid** | CLI interface & comparison orchestration (`main.py`), unit tests, README.md file |
| **Reem Reda** | Data visualization & 2D grid animations (`visualization.py`), CSV export (`io_utils.py`) |