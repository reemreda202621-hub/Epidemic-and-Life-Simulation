"""Command-line interface for the SIRQV Epidemic and Life Simulation."""
from io_utils import save_to_csv
from simulation import run_simulation
from visualization import plot_simulation, plot_comparison, animate_grid, animate_comparison_grids

# Default simulation settings used for Option 1 (quick run) and Option 3 (comparison)
DEFAULT_PARAMETERS = {"rows":20, 
                      "cols":20,
                      "initial_infected":5,
                      "infection_prob":0.3,
                      "recovery_prob":0.1,
                      "quarantine_rate":0.2,
                      "vaccination_rate":0.15,
                      "quarantine_day":5,
                      "vaccination_day":10,
                      "max_days":100,
                      "move_prob": 0.2
                      }

def get_int(prompt,min_val=1,max_val=None):
    """ Prompt the user for an integer within [min_val, max_val]."""
    while True:
        try:
            # Convert user input string to an integer; raises ValueError if invalid
            val=int(input(prompt))
            if val<min_val:
                print(f"Please enter a whole number >={min_val}: ")
                continue
            # Check != None first to avoid comparing an int to None (TypeError)
            if max_val != None and val>max_val:
                print(f"Please enter a whole number <={max_val}: ")
                continue
            return val 
        except ValueError:
            print("ERROR! Please enter a whole number")


def get_float(prompt,min_val=0.0,max_val=1.0):
    """ Prompt the user for a float within [min_val, max_val]."""
    while True:
        try:
            # Convert user input string to a decimal number; raises ValueError if invalid
            val=float(input(prompt))
            if val>max_val or val<min_val:
                print(f"Please enter a number between {min_val} and {max_val}: ")
                continue
            return val
        except ValueError:
            print("ERROR! Please enter a valid decimal number")


def get_seed():
    """Prompt the user for an optional custom integer seed, or None for random."""
    while True:
        raw = input("Enter a custom seed (or press Enter for default/random): ").strip()
        # Pressing Enter leaves the seed as None so each run is randomized
        if raw == "":
            return None
        try:
            return int(raw)
        except ValueError:
            print("Please enter a whole number or press Enter for random.")


def get_custom_parameters():
    """ Collect all 10 simulation parameters from the user."""
    print("\n--- Custom Parameters ---")
    # Grid must be at least 2x2 so cells have neighbors to infect
    rows=get_int("please enter number of rows >=2: ",min_val=2)
    cols=get_int("please enter number of columns >=2: ",min_val=2)

    # Cap initial_infected at rows * cols so it never exceeds total grid cells
    custom_params={ "rows":rows,
                    "cols":cols,
                    "initial_infected":get_int(f"Please enter initial infected(1-{rows*cols}: )",min_val=1,max_val=rows*cols),
                    "infection_prob":get_float("Please enter probability of infection (0.0-1.0): "),
                    "recovery_prob":get_float("Please enter probability of recovery: "),
                    "quarantine_rate":get_float("Please enter quarantine rate(0.0-1.0): "),
                    "vaccination_rate":get_float("Please enter vaccination rate (0.0-1.0): "),
                    "quarantine_day":get_int("Please enter quarantine start day (>=0): ",min_val=0),
                    "vaccination_day":get_int("Please enter vaccination day(>=0): ",min_val=0),
                    "move_prob":get_float("Please enter cell movement probability (0.0-1.0): "),
                    "max_days":get_int("Please enter maximum simulation days(>=1): ",min_val=1),
                    }
    return custom_params


def build_comparison_scenarios(base_params):
    """Create 4 parameter sets comparing intervention strategies"""
    # Use .copy() for each scenario so modifying rates does not overwrite base_params
    no_intervention=base_params.copy()
    no_intervention["quarantine_rate"]=0.0
    no_intervention["vaccination_rate"]=0.0

    quarantine_only=base_params.copy()
    quarantine_only["vaccination_rate"]=0.0

    vaccine_only=base_params.copy()
    vaccine_only["quarantine_rate"]=0.0

    both=base_params.copy()

    return {
        "No Intervention":no_intervention,
        "Quarantine Only":quarantine_only,
        "Vaccine Only":vaccine_only,
        "Both":both,
    }

    
def run_comparison(base_params, seed=None):
    """Run all comparison scenarios and plot the results."""
    scenario_params=build_comparison_scenarios(base_params)
    # Run each scenario with the same seed so the comparison is fair and reproducible
    scenarios={}
    scenario_grids={}
    for name, params in scenario_params.items():
        history, grids = run_simulation(params, seed=seed, return_grids=True)
        scenarios[name] = history
        scenario_grids[name] = grids
    plot_comparison(scenarios)
    if input("Show 2x2 comparison grid animation? (y/n): ").strip().lower() == "y":
        animate_comparison_grids(scenario_grids, save_path="comparison_spread.gif")


def main():
    """Run the main terminal menu for the SIRQV epidemic simulation."""
    while True:
        print("\n=== SIRQV Epidemic Simulation ===")
        print("1. Run with default parameters")
        print("2. Run with custom parameters")
        print("3. Run scenario comparison ")
        print("4. Exit")
        choice=input("select an option(1-4): ").strip()
        if choice=="1":
            # Copy DEFAULT_PARAMETERS so the global defaults stay unmodified
            params=DEFAULT_PARAMETERS.copy()
        elif choice=="2":
            params=get_custom_parameters()
        elif choice=="3":
            if input("Use custom parameters for comparison? (y/n): ").strip().lower() == "y":
                base_params=get_custom_parameters()
            else:
                base_params=DEFAULT_PARAMETERS
            seed=get_seed()
            run_comparison(base_params,seed=seed)
            continue
        elif choice=="4":
            print("goodbye :p")
            break 
        else: 
            print("Invalid choice. Please enter 1-4")
            continue
        # Ask for an optional seed, then run the simulation and save/visualize results
        seed=get_seed()
        print(params)
        # return_grids=True returns both daily counts (history) and 2D grid snapshots (grids)
        history,grids=run_simulation(params, seed=seed, return_grids=True)
        saved_file = save_to_csv(history)
        print(f"Results saved to {saved_file}")
        plot_simulation(history)
        animate_grid(grids, save_path="epidemic_spread.gif")
# Only launch the interactive menu when main.py is run directly (not when imported by pytest)
if __name__ == "__main__":
    main()