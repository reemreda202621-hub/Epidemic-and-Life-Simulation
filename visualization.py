import matplotlib.pyplot as plt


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



