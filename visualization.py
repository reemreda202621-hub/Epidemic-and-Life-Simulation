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
    """Animate a sequence of 2D grids over time."""
    if not grids:
        raise ValueError("Grids list is empty; nothing to animate.")

    state_to_int = {"S": 0, "I": 1, "R": 2, "Q": 3, "V": 4}
    colors = ["blue", "red", "green", "orange", "purple"]
    labels = ["Susceptible (S)", "Infected (I)", "Recovered (R)", "Quarantined (Q)", "Vaccinated (V)"]
    cmap = ListedColormap(colors)

    numeric_grids = [
        np.array([[state_to_int[cell] for cell in row] for row in grid])
        for grid in grids
    ]

    fig, ax = plt.subplots(figsize=(7, 7))
    img = ax.imshow(numeric_grids[0], cmap=cmap, vmin=0, vmax=4)
    ax.set_xticks([])
    ax.set_yticks([])

    legend_handles = [Patch(facecolor=c, label=lbl) for c, lbl in zip(colors, labels)]
    ax.legend(handles=legend_handles, loc="upper center", bbox_to_anchor=(0.5, -0.04), ncol=3)

    def update(frame):
        img.set_data(numeric_grids[frame])
        ax.set_title(f"{title} — Day {frame}")
        return [img]

    anim = FuncAnimation(fig, update, frames=len(numeric_grids), interval=interval, blit=False, repeat=False)

    if save_path:
        anim.save(save_path, writer="pillow")
        print(f"Animation saved to {save_path}")

    if show:
        plt.show()

    plt.close(fig)


def animate_comparison_grids(scenario_grids, title="Scenario Comparison — 2D Spread", interval=250, save_path=None, show=True):
    """Animate 4 comparison scenarios side-by-side in a 2x2 grid."""
    if not scenario_grids:
        raise ValueError("Scenario grids dictionary is empty; nothing to animate.")

    state_to_int = {"S": 0, "I": 1, "R": 2, "Q": 3, "V": 4}
    colors = ["blue", "red", "green", "orange", "purple"]
    labels = ["Susceptible (S)", "Infected (I)", "Recovered (R)", "Quarantined (Q)", "Vaccinated (V)"]
    cmap = ListedColormap(colors)

    numeric_scenarios = {
        name: [np.array([[state_to_int[cell] for cell in row] for row in grid]) for grid in grids]
        for name, grids in scenario_grids.items()
    }

    max_frames = max(len(grids) for grids in numeric_scenarios.values())

    fig, axes = plt.subplots(2, 2, figsize=(10, 10))
    images = []
    items = list(numeric_scenarios.items())

    for ax, (name, grids) in zip(axes.flat, items):
        img = ax.imshow(grids[0], cmap=cmap, vmin=0, vmax=4)
        ax.set_title(f"{name} (Day 0)")
        ax.set_xticks([])
        ax.set_yticks([])
        images.append((ax, img, name, grids))

    legend_handles = [Patch(facecolor=c, label=lbl) for c, lbl in zip(colors, labels)]
    fig.legend(handles=legend_handles, loc="lower center", ncol=5, bbox_to_anchor=(0.5, 0.01))
    fig.suptitle(f"{title} — Day 0", fontsize=14)
    plt.tight_layout(rect=[0, 0.05, 1, 0.95])

    def update(frame):
        fig.suptitle(f"{title} — Day {frame}", fontsize=14)
        updated = []
        for ax, img, name, grids in images:
            # Freeze scenarios that ended early on their final day
            idx = min(frame, len(grids) - 1)
            img.set_data(grids[idx])
            ax.set_title(f"{name} (Day {idx})")
            updated.append(img)
        return updated

    anim = FuncAnimation(fig, update, frames=max_frames, interval=interval, blit=False, repeat=False)

    if save_path:
        anim.save(save_path, writer="pillow", fps=4)
        print(f"Comparison animation saved to {save_path}")

    if show:
        plt.show()

    plt.close(fig)