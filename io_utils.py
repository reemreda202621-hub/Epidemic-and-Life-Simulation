import csv
def save_to_csv(history, file_name="simulation_results.csv"):
    #prevent creating an empty csv file if no data is provided
    if not history:
        raise ValueError("History is empty; nothing to save.")
    
    column_names = ["day", "S", "I", "R", "Q", "V"]

    with open(file_name, mode="w", newline="", encoding= "utf-8") as csv_file:
        writer = csv.DictWriter(csv_file, fieldnames=column_names)
        writer.writeheader()
        writer.writerows(history)
    return file_name


# Local test block to verify save_to_csv works properly when running this file directly
if __name__ == "__main__":
    sample_history = [
        {"day": 0, "S": 99, "I": 1, "R": 0, "Q": 0, "V": 0},
        {"day": 1, "S": 95, "I": 4, "R": 1, "Q": 0, "V": 0},
    ]
    saved_file = save_to_csv(sample_history, "test_output.csv")
    print(f"Saved successfully to {saved_file}")
