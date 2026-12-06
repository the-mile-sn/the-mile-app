import sqlite3
import unittest
from plan_recipe_links_v2 import normalize_links, validate_plan_links, public_links, link_ref
from food_plan_drafts_v2 import validate
from meal_option_selection_v2 import option_ref

A="a"*24
B="b"*24
FOODS=[{"id":"oats","grams":60},{"id":"egg","grams":50},{"id":"yogurt","grams":150},{"id":"milk","grams":100,"alternative_to":0}]
def option():
    return {"title":"Pancakes","foods":FOODS,"notes":[]}
def plan(o):
    return {"name":"Plan","plan_type":"Plano azul","meals":[{"name":"Intermédia","options":[o]}]}

class PlanRecipeLinksTest(unittest.TestCase):
    def test_links_survive_validation_without_changing_clinical_identity(self):
        old=validate(plan(option()))["meals"][0]["options"][0]
        linked=validate(plan({**option(),"recipe_links":[{"recipe_id":A,"food_indices":[1,0]},{"recipe_id":B,"food_indices":[]}]}))["meals"][0]["options"][0]
        self.assertEqual(linked["recipe_links"][0]["food_indices"],[0,1])
        self.assertEqual(option_ref(old),option_ref(linked))
        self.assertEqual(old,{k:v for k,v in linked.items() if k!="recipe_links"})
        self.assertNotEqual(option_ref(linked),option_ref({**linked,"title":"Changed"}))

    def test_rejects_duplicate_out_of_bounds_or_alternative(self):
        for raw in [[{"recipe_id":A,"food_indices":[3]}],[{"recipe_id":A,"food_indices":[4]}],[{"recipe_id":A,"food_indices":[0,0]}],[{"recipe_id":A,"food_indices":[0]},{"recipe_id":B,"food_indices":[0]}]]:
            with self.subTest(raw=raw),self.assertRaises(ValueError):
                normalize_links(raw,FOODS)

    def test_unavailable_link_does_not_change_prescription(self):
        linked={**option(),"recipe_links":[{"recipe_id":A,"food_indices":[0,1]}]}
        self.assertEqual(public_links(linked,{}),[])
        public=public_links(linked,{A:{"name":"Pancakes","recipe_type":"adaptable"}})
        self.assertEqual(public[0]["food_indices"],[0,1])
        self.assertEqual(public[0]["link_ref"],link_ref(linked["recipe_links"][0]))
        self.assertNotEqual(link_ref(linked["recipe_links"][0]),link_ref({"recipe_id":A,"food_indices":[2]}))
        self.assertEqual(public_links(linked,{A:{"name":"Pancakes","recipe_type":"standard"}}),[])

    def test_published_recipe_type_validation(self):
        c=sqlite3.connect(":memory:")
        c.row_factory=sqlite3.Row
        c.execute("CREATE TABLE v2_recipe_library(id TEXT, recipe_type TEXT, status TEXT)")
        c.executemany("INSERT INTO v2_recipe_library VALUES(?,?,?)",[(A,"adaptable","published"),(B,"standard","published")])
        def check(links):
            validate_plan_links(c,validate(plan({**option(),"recipe_links":links})))
        check([{"recipe_id":A,"food_indices":[0,1]},{"recipe_id":B,"food_indices":[]}])
        for links in [[{"recipe_id":A,"food_indices":[]}],[{"recipe_id":B,"food_indices":[2]}],[{"recipe_id":"c"*24,"food_indices":[1]}]]:
            with self.subTest(links=links),self.assertRaises(ValueError):check(links)
        c.execute("UPDATE v2_recipe_library SET status='draft' WHERE id=?",(A,))
        with self.assertRaises(ValueError):check([{"recipe_id":A,"food_indices":[0]}])
        c.close()

if __name__=="__main__":
    unittest.main()
