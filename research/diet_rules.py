"""Diet rule check for T3: maps the 103 FoodSeg103 classes onto MyKitchen's ingredient facts.

The facts are the same four that MyKitchen stores per ingredient (migration 20261125124359_catalog_growth.sql):
  diet_class   vegan < vegetarian < eggetarian < non_vegetarian   (strictest class the ingredient forces)
  meat_kind    chicken / mutton / beef / pork / fish   (only when non_vegetarian)
  jain_excluded  onion, garlic, root vegetables (potato, carrot, radish, ginger...), eggs, meat, brinjal, mushroom (#080, #092)
  onion_garlic   onion or garlic present (the lighter "no onion-garlic" kitchen rule, #067)
Each FoodSeg103 class is mapped BY HAND to those facts. Where a class is a whole prepared food (cake, sauce, soup,
dumplings...) the photo alone cannot tell us what is inside, so the class gets a `may_hide` list: what it MIGHT contain.
A confident hit on a `may_hide` class never gives a hard "not OK"; it gives "CHECK" (ask the cook / read the label).
"""

# name: (diet_class, meat_kind, jain_excluded, onion_garlic, may_hide)
# may_hide is a set of: egg, meat, onion_garlic, dairy, fish
V, VG, EG, NV = "vegetarian", "vegan", "eggetarian", "non_vegetarian"
RULES = {
    # sweets, snacks, drinks
    "candy": (VG, None, False, False, set()), "egg tart": (EG, None, True, False, set()),
    "french fries": (VG, None, True, False, set()),            # potato -> Jain-excluded
    "chocolate": (V, None, False, False, set()), "biscuit": (V, None, False, False, {"egg"}),
    "popcorn": (VG, None, False, False, set()), "pudding": (V, None, False, False, {"egg"}),
    "ice cream": (V, None, False, False, {"egg"}), "cheese butter": (V, None, False, False, set()),
    "cake": (V, None, False, False, {"egg"}), "wine": (VG, None, False, False, set()),
    "milkshake": (V, None, False, False, set()), "coffee": (VG, None, False, False, set()),
    "juice": (VG, None, False, False, set()), "milk": (V, None, False, False, set()), "tea": (VG, None, False, False, set()),
    # nuts, pulses
    "almond": (VG, None, False, False, set()), "red beans": (VG, None, False, False, set()), "cashew": (VG, None, False, False, set()),
    "dried cranberries": (VG, None, False, False, set()), "soy": (VG, None, False, False, set()), "walnut": (VG, None, False, False, set()),
    "peanut": (VG, None, False, False, set()),
    "egg": (EG, None, True, False, set()),
    # fruit
    **{f: (VG, None, False, False, set()) for f in ["apple", "date", "apricot", "avocado", "banana", "strawberry", "cherry", "blueberry",
                                                    "raspberry", "mango", "olives", "peach", "lemon", "pear", "fig", "pineapple", "grape",
                                                    "kiwi", "melon", "orange", "watermelon"]},
    # meat and seafood (meat_kind is the LIKELY kind: FoodSeg103 does not separate beef from other red meat)
    "steak": (NV, "beef", True, False, set()), "pork": (NV, "pork", True, False, set()),
    "chicken duck": (NV, "chicken", True, False, set()), "sausage": (NV, "pork", True, False, set()),
    "fried meat": (NV, "chicken", True, False, set()), "lamb": (NV, "mutton", True, False, set()),
    "hamburg": (NV, "beef", True, False, {"onion_garlic"}),   # hamburger patty
    "crab": (NV, "fish", True, False, set()), "fish": (NV, "fish", True, False, set()),
    "shellfish": (NV, "fish", True, False, set()), "shrimp": (NV, "fish", True, False, set()),
    # prepared foods whose inside the photo cannot show
    "sauce": (VG, None, False, False, {"onion_garlic", "egg", "fish", "meat", "dairy"}),
    "soup": (VG, None, False, False, {"onion_garlic", "meat", "fish", "dairy"}),
    "bread": (VG, None, False, False, {"egg", "dairy"}), "corn": (VG, None, False, False, set()),
    "pizza": (V, None, False, False, {"meat", "onion_garlic"}),
    "hanamaki baozi": (VG, None, False, False, {"meat", "onion_garlic"}),    # steamed bun, often filled
    "wonton dumplings": (VG, None, False, False, {"meat", "fish", "onion_garlic"}),
    "pasta": (VG, None, False, False, {"egg", "meat", "dairy"}), "noodles": (VG, None, False, False, {"egg"}),
    "rice": (VG, None, False, False, set()), "pie": (V, None, False, False, {"egg", "meat"}),
    "tofu": (VG, None, False, False, set()),
    "salad": (VG, None, False, False, {"onion_garlic", "egg", "meat", "dairy"}),   # a mix: contents shown by the other classes
    "other ingredients": (VG, None, False, False, {"onion_garlic", "egg", "meat", "dairy", "fish"}),
    # vegetables
    "eggplant": (VG, None, True, False, set()),                  # brinjal: Jain-excluded in MyKitchen (#092 conservative)
    "potato": (VG, None, True, False, set()), "garlic": (VG, None, True, True, set()),
    "white radish": (VG, None, True, False, set()), "carrot": (VG, None, True, False, set()),
    "ginger": (VG, None, True, False, set()), "onion": (VG, None, True, True, set()),
    "spring onion": (VG, None, True, True, set()),
    "king oyster mushroom": (VG, None, True, False, set()), "shiitake": (VG, None, True, False, set()),
    "enoki mushroom": (VG, None, True, False, set()), "oyster mushroom": (VG, None, True, False, set()),
    "white button mushroom": (VG, None, True, False, set()),
    **{f: (VG, None, False, False, set()) for f in ["cauliflower", "tomato", "kelp", "seaweed", "rape", "okra", "lettuce", "pumpkin", "cucumber",
                                                    "asparagus", "bamboo shoots", "broccoli", "celery stick", "cilantro mint", "snow peas",
                                                    "cabbage", "bean sprouts", "pepper", "green beans", "French beans"]},
}

# the rules a person / household can pick. Each returns what is violated.
DIETS = {
    "Vegetarian": "no meat, fish or eggs", "Eggetarian": "no meat or fish (eggs are fine)", "Vegan": "no meat, fish, eggs or dairy",
    "Jain": "no meat, eggs, onion, garlic, root vegetables, brinjal, mushroom", "No onion-garlic": "no onion or garlic",
    "Eggless": "no eggs", "No beef": "no beef", "No pork": "no pork",
}
_RANK = {VG: 0, V: 1, EG: 2, NV: 3}

def _hard(diet, cls):
    dc, mk, jx, og, _ = RULES[cls]
    if diet == "Vegetarian": return dc in (EG, NV)
    if diet == "Eggetarian": return dc == NV
    if diet == "Vegan": return dc in (V, EG, NV)
    if diet == "Jain": return jx or dc in (EG, NV)
    if diet == "No onion-garlic": return og
    if diet == "Eggless": return cls in ("egg", "egg tart")
    if diet == "No beef": return mk == "beef"
    if diet == "No pork": return mk == "pork"
    raise KeyError(diet)

def _soft(diet, cls):
    """could the class HIDE something this diet forbids?"""
    h = RULES[cls][4]
    need = {"Vegetarian": {"meat", "fish", "egg"}, "Eggetarian": {"meat", "fish"}, "Vegan": {"meat", "fish", "egg", "dairy"},
            "Jain": {"meat", "fish", "egg", "onion_garlic"}, "No onion-garlic": {"onion_garlic"}, "Eggless": {"egg"},
            "No beef": {"meat"}, "No pork": {"meat"}}[diet]
    return sorted(h & need)

def verdicts(detected, diets=None):
    """detected: list of (class_name, probability) already above the chosen thresholds.
    returns {diet: dict(status, because, check)} with status 'NOT OK' / 'CHECK' / 'no problem found'."""
    out = {}
    for d in (diets or DIETS):
        bad = [(c, p) for c, p in detected if _hard(d, c)]
        chk = [(c, p, _soft(d, c)) for c, p in detected if not _hard(d, c) and _soft(d, c)]
        status = "NOT OK" if bad else ("CHECK" if chk else "no problem found")
        out[d] = dict(status=status, because=[f"{c} ({p:.0%})" for c, p in bad],
                      check=[f"{c} may contain {'/'.join(w)}" for c, p, w in chk])
    return out

if __name__ == "__main__":
    import sys
    from t1_common import load_labels
    names = [n.strip() for n in load_labels()[0]]
    missing = [n for n in names if n not in RULES]; extra = [n for n in RULES if n not in names]
    print("classes:", len(names), "missing:", missing, "extra:", extra)
    print(verdicts([("egg", .9), ("onion", .8), ("rice", .9), ("sauce", .5)]))
