"""Create production_data.csv, the data file for the industry output
visualization, from the U.S. Bureau of Economic Analysis state GDP file
SAGDP2N__ALL_AREAS_1997_2023.csv (GDP by state and industry, in millions of
current dollars).

The output has rows for the United States and each state (including the
District of Columbia) at two levels: the 15 two-digit NAICS industry
groupings, and the sub-industries within each grouping (mostly three-digit
NAICS). For each row it has the 2023 value and the industry's percentage
within its parent group. For each geography, the two-digit rows also say
which grouping is the largest ("first") and which is the largest excluding
finance, insurance, real estate, rental, and leasing ("second"), which is
the highest in most states.

Run from this folder with: python import_production_data.py
Requires pandas.
"""

import pandas as pd

# The year of GDP data to use (a column of the BEA file)
YEAR = "2023"

# Rows for the BEA's regions are not used
REGIONS = ["New England", "Mideast", "Great Lakes", "Plains", "Southeast",
           "Southwest", "Rocky Mountain", "Far West"]

# The two-digit NAICS groupings used by the BEA
TWO_DIGIT_CODES = ["11", "21", "22", "23", "31-33", "42", "44-45", "48-49",
                   "51", "52,53", "54,55,56", "61,62", "71,72", "81", "92"]

# The sub-industries within the groupings. (The BEA spells the motor
# vehicles and transportation equipment code "3364-3466,3369" in its file,
# so it is spelled that way here too.)
SUB_INDUSTRY_CODES = ["111-112", "113-115", "211", "212", "213", "311-312",
                      "313-314", "315-316", "321", "322", "323", "324", "325",
                      "326", "327", "331", "332", "333", "334", "335",
                      "3361-3363", "3364-3466,3369", "337", "339", "481",
                      "482", "483", "484", "485", "486", "487-488,492", "493",
                      "511", "512", "515,517", "518-519", "521-522", "523",
                      "524", "525", "531", "532-533", "5411", "5412-5414",
                      "5415", "55", "56", "61", "621", "622", "623", "624",
                      "711-712", "713", "721", "722"]

# Government has no NAICS code in the BEA file; its sub-industries are
# rows with the code "..." and these descriptions
GOVERNMENT_CODES = {"Federal civilian": "92FC",
                    "Military": "92M",
                    "State and local": "92SL"}


def load_state_gdp():
    """Read the state-level GDP data, rename the United States, drop the
    rows for regions, and strip whitespace from the industry descriptions."""
    data = pd.read_csv('SAGDP2N__ALL_AREAS_1997_2023.csv')
    data["GeoName"] = data["GeoName"].replace("United States *", "United States")
    data = data[~data["GeoName"].isin(REGIONS)]
    data["Description"] = data["Description"].str.strip()
    return data


def keep_columns(data):
    """Keep only the geography name, the parent, the industry code, the
    industry description, and the GDP values, with the names the
    visualization uses."""
    data = data[["GeoName", "parent", "IndustryClassification", "Description", YEAR]]
    return data.rename(columns={"GeoName": "geography",
                                "IndustryClassification": "industry",
                                "Description": "industry_desc",
                                YEAR: "value"})


###
# Process the 2-digit NAICS data
###

data = load_state_gdp()
data = data[data["IndustryClassification"].isin(TWO_DIGIT_CODES)].copy()

# Add a "parent" column that has the value "universal" for all rows;
# this is needed for the visualization
data["parent"] = "universal"

data = keep_columns(data)

# Convert the GDP values from string to numeric
data["value"] = pd.to_numeric(data["value"])

# Calculate percentages within each geography
data["percent"] = round(data.groupby('geography')['value'].transform(lambda x: x / x.sum() * 100), ndigits=1)

# Create a column with the industry code of the highest producer
# within each state
data["first"] = data.loc[data.groupby('geography')['value'].idxmax()]['industry']
data["first"] = data.groupby('geography')["first"].transform('first')

# Create a column with the industry code of the highest producer
# within each state excluding the industry "52,53" ("Finance,
# insurance, real estate, rental, and leasing") as that is the
# highest in most states
data_no_5253 = data.loc[data["industry"] != "52,53"]
data["second"] = data_no_5253.loc[data_no_5253.groupby('geography')['value'].idxmax()]['industry']
data["second"] = data.groupby('geography')["second"].transform('first')

data_2digit = data.copy()


###
# Process the sub-industry data
###

data = load_state_gdp()
is_government = (data["IndustryClassification"] == "...") & data["Description"].isin(GOVERNMENT_CODES)
data = data[data["IndustryClassification"].isin(SUB_INDUSTRY_CODES) | is_government].copy()

for description, code in GOVERNMENT_CODES.items():
    data.loc[(data["IndustryClassification"] == "...") &
             (data["Description"] == description), "IndustryClassification"] = code

# The parent of each row is its two-digit grouping, which is mostly given
# by the first two digits of the code
data["NAICS1"] = data["IndustryClassification"].str.slice(stop=1)
data["NAICS2"] = data["IndustryClassification"].str.slice(stop=2)

data["parent"] = data["NAICS2"]
data.loc[data["NAICS1"] == "3", "parent"] = "31-33"
data.loc[data["NAICS2"].isin(["48", "49"]), "parent"] = "48-49"
data.loc[data["NAICS2"].isin(["52", "53"]), "parent"] = "52,53"
data.loc[data["NAICS2"].isin(["54", "55", "56"]), "parent"] = "54,55,56"
data.loc[data["NAICS2"].isin(["61", "62"]), "parent"] = "61,62"
data.loc[data["NAICS2"].isin(["71", "72"]), "parent"] = "71,72"

data = keep_columns(data)

# The U.S. BEA documentation states that a value of "(L)" indicates
# GDP of $50,000 or less; change this to the string "0" before
# converting values to numeric
data.loc[data["value"] == "(L)", "value"] = "0"

# Convert the GDP values from string to numeric
data["value"] = pd.to_numeric(data["value"])

# Calculate percentages within each geography and parent
data["percent"] = round(data.groupby(['geography', 'parent'])['value'].transform(lambda x: x / x.sum() * 100), ndigits=1)

# Add empty strings for the "first" and "second" columns
data["first"] = ""
data["second"] = ""


###
# Combine the datasets and write to .csv
###

# Combine the two-digit and sub-industry data together
data = pd.concat([data_2digit, data])

# Add a row to be the parent of all other rows
new_row = pd.DataFrame(columns=['geography', 'parent', 'industry', 'industry_desc', 'value', 'percent', 'first', 'second'])
new_row.loc[0] = ["", "", "universal", "", "", "", "", ""]
data = pd.concat([data, new_row])

# Write the results to a .csv file
data.to_csv("production_data.csv", index=False)
