import matplotlib.pyplot as plt
import numpy as np
from matplotlib.animation import FuncAnimation
from matplotlib.colors import ListedColormap
from matplotlib.patches import Patch


def plot_simulation(history, title="Epidemic Simulation", save_path="simulation_plot.png", show=True):
    """
    Plot simulation counts (S, I, R, Q, V) over time.

    Parameters:
- history: List of dictionaries containing daily simulation data.
- title: Title of the plot.
- save_path: File path to save the plot image (optional).
- show: Whether to display the plot window.
    """
    if not history:
        raise ValueError("History is empty; nothing to plot.")

    days = [entry["day"] for entry in history]
    S = [entry["S"] for entry in history]
    I = [entry["I"] for entry in history]
    R = [entry["R"] for entry in history]
    Q = [entry["Q"] for entry in history]
    V = [entry["V"] for entry in history]

    plt.figure(figsize=(10, 6))
    plt.plot(days, S, label="Susceptible (S)", color="blue", linewidth=2)
    plt.plot(days, I, label="Infected (I)", color="red", linewidth=2)
    plt.plot(days, R, label="Recovered (R)", color="green", linestyle="--", linewidth=2)
    plt.plot(days, Q, label="Quarantined (Q)", color="orange", linestyle="-.", linewidth=2)
    plt.plot(days, V, label="Vaccinated (V)", color="purple", linestyle=":", linewidth=2)

    plt.title(title)
    plt.xlabel("Days")
    plt.ylabel("Population Count")
    plt.legend()
    plt.grid(alpha=0.3)

    if save_path:
        plt.savefig(save_path, dpi=130, bbox_inches="tight")
        print(f"Plot saved to {save_path}")

    if show:
        plt.show()

    plt.close()


def plot_comparison(scenarios, metric="I", title="Scenario Comparison", save_path="comparison_plot.png", show=True):
    """
    Compare a single metric (default: Infected 'I') across multiple scenarios.

    Parameters:
- scenarios: Dictionary mapping scenario name to its history list.
- metric: The state key to compare ('S', 'I', 'R', 'Q', or 'V').
- title: Title of the plot.
- save_path: File path to save the plot image (optional).
- show: Whether to display the plot window.
    """
    if not scenarios:
        raise ValueError("Scenarios dictionary is empty; nothing to plot.")

    plt.figure(figsize=(10, 6))

    for name, history in scenarios.items():
        if not history:
            continue
        days = [entry["day"] for entry in history]
        values = [entry[metric] for entry in history]
        plt.plot(days, values, label=name, linewidth=2)

    plt.title(title)
    plt.xlabel("Days")
    plt.ylabel(f"Population Count ({metric})")
    plt.legend()
    plt.grid(alpha=0.3)

    if save_path:
        plt.savefig(save_path, dpi=130, bbox_inches="tight")
        print(f"Comparison plot saved to {save_path}")

    if show:
        plt.show()

    plt.close()


def animate_grid(grids, title="Epidemic 2D Spread", interval=250, save_path=None, show=True):
    """
    Animate a sequence of 2D grids over time.

    Parameters:
    - grids: List of 2D lists (one per day) containing 'S', 'I', 'R', 'Q', 'V'.
    - title: Title of the animation.
    - interval: Delay between frames in milliseconds.
    - save_path: Optional file path to save the animation (e.g., 'spread.gif').
    - show: Whether to display the animation window.
    """
    if not grids:
        raise ValueError("Grids list is empty; nothing to animate.")

    state_to_int = {"S": 0, "I": 1, "R": 2, "Q": 3, "V": 4}
    colors = ["blue", "red", "green", "orange", "purple"]
    labels = [
        "Susceptible (S)",
        "Infected (I)",
        "Recovered (R)",
        "Quarantined (Q)",
        "Vaccinated (V)",
    ]
    cmap = ListedColormap(colors)

    numeric_grids = []
    for grid in grids:
        day_array = np.array([[state_to_int[cell] for cell in row] for row in grid])
        numeric_grids.append(day_array)



