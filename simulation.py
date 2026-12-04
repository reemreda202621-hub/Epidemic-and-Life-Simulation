def create_grid(rows, cols):
    """Create a 2D grid filled with Susceptible ('S') cells for now"""
    grid = []
    for _ in range(rows):
        row = ['S'] * cols
        grid.append(row)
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