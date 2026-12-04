import random
def create_grid(rows, cols, initial_infected=1):
    """Create a 2D grid filled with Susceptible ('S') cells, and places infected in random positions in the grid."""
    grid = []
    for _ in range(rows):
        row = ['S'] * cols
        grid.append(row)
    placed = 0 # Counter for placed infected cells.
    while placed < initial_infected:
        r = random.randint(0, rows - 1)
        c = random.randint(0, cols - 1)
        if grid[r][c] == 'S':
            grid[r][c] = 'I'
            placed += 1
    return grid


def print_grid(grid):
    """Prints the grid in a readable format, firstly combining the elements of each row with a space, then making a new line after each row."""
    for row in grid:
        print(" ".join(row))


def get_neighbors(grid, r, c):
    """Returns a list of the valid neighboring cells (up, down, left, right) of a cell at position (r, c) in the grid."""
    rows = len(grid)
    cols = len(grid[0]) if rows > 0 else 0  # Counts how many items there are in one row, which is the number of columns. Also if there are no rows, then the number of columns is 0.
    neighbors = []

    # Organized in (row change, column change), where row change is dr and column change is dc. Each tuple will be added to the current cell's position. This would calculate Up, Down, Left, Right neighbors.
    directions = [(-1, 0), (1, 0), (0, -1), (0, 1)]
    for dr, dc in directions:
        newrow = r + dr
        newcol = c + dc
        if 0 <= newrow < rows and 0 <= newcol < cols:  # This checks if the new row and column are within the bounds of the grid (ensures that the neighbor isn't wrapped around to the other side of the grid!)
            neighbors.append((newrow, newcol))

    return neighbors

def count_states(grid, day):
    """Counts days, S, I, R, Q, V counts daily, and returns them in a dictionary."""
    counts = {'day': day, 'S': 0, 'I': 0, 'R': 0, 'Q': 0, 'V': 0}
    for row in grid:
        for cell in row:
            if cell in counts:
                counts[cell] += 1
    return counts


def step(grid, day, params):
    """Takes grid of previous day, the current day's number and applies the parameters. Essentially makes a copy of the grid for the 
    new day but with the cells changed depending on the parameters."""
    rows = len(grid)
    cols = len(grid[0]) if rows > 0 else 0
    # Now, we would like to have a completely new copy of the original grid. However, we cannot simply say new_grid = grid.copy().
    # While grid.copy() creates a new list, it only creates a new outer list, but the inner lists still point to the same memory as the original grid.
    # Thus any changes done to the inner lists would change the inner grid, which is not desirable.
    # Instead, a list comprehension will be made, which will go through each row (inner lists) individually in the outer list (grid), and copy them.

    new_grid = [row.copy() for row in grid]

    # START OF STAGE 1 -- Checks yesterday's grid. Infected are checked, neighbors are infected, infected recover, and quarantined.   
    for r in range(rows): 
        for c in range(cols):
            if grid[r][c] == 'I': # Finds the Infected cell.
                neighbors = get_neighbors(grid, r, c)
                for nr, nc in neighbors: # get_neighbors returned nr, nc in a list -> [(nr, nc) <-- Neighbor 1 and so on]. 
                                         # We check these coordinates against grid and see the status of the cells around the Infected cell, 
                                         # and roll to see how each cell would change based on the result of the roll and the parameters.
                    
                    if grid[nr][nc]== 'S':
                        if random.random() < params["infection_prob"]: # Rolls a random decimal from 0 to 1, if True, change S to I.
                            new_grid[nr][nc] = 'I'

                if random.random() < params["recovery_prob"] and day > 2: # Rolls a random decimal from 0 to 1. 
                                                                          # This assumes the original Infected has no chance of recovery after just Day 1.
                    new_grid[r][c] = 'R'
                elif day >= params["quarantine_day"] and random.random() < params["quarantine_rate"]:
                    new_grid[r][c] = 'Q'

            elif grid[r][c] == 'Q':
                if random.random() < params["recovery_prob"]: # Rolls a random decimal from 0 to 1, if lower than recovery_prob, change Q to R.
                    new_grid[r][c] = 'R'
    # END OF STAGE 1
    # START OF STAGE 2 - Today's grid is checked. This is after all the Susceptible, Infected, Quarantined, and Recovered from yesterday's grid 
    # make it through today's grid. For today's grid, we roll for vaccination.  
            
    if day >= params["vaccination_day"]:
        for r in range (rows):
            for c in range (cols):
                if random.random() < params["vaccination_rate"] and new_grid[r][c] == 'S': # Checks for vaccination day and if the cell is Susceptible.
                    new_grid[r][c] = 'V'

    return new_grid



def run_simulation(params):
    """This runs the simulation based on current parameters for each day. Appends each day's statistics into history."""
    grid = create_grid(params['rows'], params['cols'], params['initial_infected'])
    history = []
    history.append(count_states(grid, 0))
    grids = [grid]

    for day in range (1, params['max_days'] + 1):
        grid = step(grid, day, params)
        stats = count_states(grid, day)
        history.append(stats)
        grids.append(grid)








