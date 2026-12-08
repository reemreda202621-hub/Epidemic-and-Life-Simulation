"""Command-line interface for the SIRQV Epidemic and Life Simulation."""
try:
    from simulation import run_simulation
except ImportError:
    run_simulation=None

try:
    from visualization import plot_simulation, plot_comparison
except ImportError:
    plot_simulation=None
    plot_comparison=None


DEFAULT_PARAMETERS = {"rows":20, 
                      "cols":20,
                      "initial_infected":5,
                      "infection_prob":0.3,
                      "recovery_prob":0.1,
                      "quarantine_rate":0.2,
                      "vaccination_rate":0.15,
                      "quarantine_day":5,
                      "vaccination_day":10,
                      "max_days":100
                      }

def get_int(prompt,min_val=1,max_val=None):
    """ Prompt the user for an integer within [min_val, max_val]."""
    while True:
        try:
            val=int(input(prompt))
            if val<min_val:
                print(f"please enter a whole number >={min_val}")
                continue
            if max_val != None and val>max_val:
                print(f"please enter a whole number <={max_val}")
                continue
            return val 
        except ValueError:
            print("please enter a whole number")


def get_float(prompt,min_val=0.0,max_val=1.0):
    """ Prompt the user for a float within [min_val, max_val]."""
    while True:
        try:
            val=float(input(prompt))
            if val>max_val or val<min_val:
                print(f"please enter a number between {min_val} and {max_val}")
                continue
            return val
        except ValueError:
            print("please enter a valid decimal number")


def get_custom_parameters():
    """ Collect all 10 simulation parameters from the user."""
    print("\n--- Custom Parameters ---")
    rows=get_int("please enter number of rows >=2: ",min_val=2)
    cols=get_int("please enter number of columns >=2: ",min_val=2)

    custom_params={ "rows":rows,
                    "cols":cols,
                    "initial_infected":get_int(f"please enter inital infected(1-{rows*cols})",min_val=1,max_val=rows*cols),
                    "infection_prob":get_float("please enter probability of infection (0.0-1.0): "),
                    "recovery_prob":get_float("please enter probability of recovery: "),
                    "quarantine_rate":get_float("please enter quarantine rate(0.0-1.0): "),
                    "vaccination_rate":get_float("please enter vaccination rate (0.0-1.0): "),
                    "quaratine_day":get_int("please enter quarantine start day (>=0): ",min_val=0),
                    "vaccination_day":get_int("please enter vaccination day(>=0): ",min_val=0),
                    "max_days":get_int("please enter maximum simulation days(>=1): ",min_val=1)
                    }
    return custom_params
def main():
    while True:
        print("\n=== SIRQV Epidemic Simulation ===")
        print("1. Run with default parameters")
        print("2. Run with custom parameters")
        print("3. Run 2-scenario comparison (Wave 2)")
        print("4. Exit")
