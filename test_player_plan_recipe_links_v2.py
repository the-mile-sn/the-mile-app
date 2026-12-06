import json
import sqlite3
import unittest
from meal_option_selection_v2 import option_ref
from plan_recipe_links_v2 import link_ref
from player_recipes_v2 import plan_recipe_for_athlete, plan_recipe_photo_for_athlete
from food_plan_player_v2 import player_plans

RID="a"*24
OTHER="b"*24
LINK={"recipe_id":RID,"food_indices":[0,1]}
OPTION={"title":"Pancakes","foods":[{"id":"oats","grams":60},{"id":"egg","grams":50},{"id":"yogurt","grams":150}],"notes":[],"recipe_links":[LINK]}
PLAN={"athlete_id":"a","player_id":"u","meals":[{"name":"Intermédia","options":[OPTION]}]}

class PlayerPlanRecipesTest(unittest.TestCase):
    def setUp(self):
        self.c=sqlite3.connect(":memory:")
        self.c.row_factory=sqlite3.Row
        self.c.executescript("""
        CREATE TABLE v2_athletes(id TEXT,archived_at INTEGER);
        CREATE TABLE v2_player_links(user_id TEXT,athlete_id TEXT);
        CREATE TABLE v2_food_plan_editor_publications(draft_id TEXT,athlete_id TEXT,plan_type TEXT,snapshot_json TEXT,published_at INTEGER,state TEXT);
        CREATE TABLE v2_recipe_categories(id TEXT,name TEXT);
        CREATE TABLE v2_recipe_library(id TEXT,name TEXT,category_id TEXT,recipe_type TEXT,status TEXT,servings INTEGER,sections_json TEXT,steps_json TEXT,notes TEXT,photo_key TEXT,updated_at INTEGER,visibility TEXT DEFAULT 'category');
        CREATE TABLE v2_food_library(id TEXT,display_name TEXT,variant TEXT,edible_fraction REAL,kcal REAL,protein_g REAL,carbs_g REAL,fat_g REAL,active INTEGER);
        """)
        self.c.executemany("INSERT INTO v2_athletes VALUES(?,NULL)",[("a",),("b",)])
        self.c.executemany("INSERT INTO v2_player_links VALUES(?,?)",[("u","a"),("v","b")])
        self.c.execute("INSERT INTO v2_food_plan_editor_publications VALUES(?,?,?,?,?,?)",("draft","a","Plano azul",json.dumps(PLAN),1,"published"))
        self.c.execute("INSERT INTO v2_recipe_categories VALUES('cat','Breakfast')")
        self.c.execute("INSERT INTO v2_recipe_library(id,name,category_id,recipe_type,status,servings,sections_json,steps_json,notes,photo_key,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)",(RID,"Pancakes","cat","adaptable","published",2,json.dumps([{"ingredients":[{"name":"Oats","quantity":"100","unit":"g"}]}]),json.dumps(["Mix."]),"Tip","photo",1))
        self.c.executemany("INSERT INTO v2_food_library VALUES(?,?,?,?,?,?,?,?,?)",[(f,n,"net",1,100,10,10,5,1) for f,n in [("oats","Oats"),("egg","Egg"),("yogurt","Yogurt")]])

    def tearDown(self):
        self.c.close()

    def detail(self,athlete="a",draft="draft",ref=None,rid=RID,lref=None):
        return plan_recipe_for_athlete(self.c,athlete,draft,ref or option_ref(OPTION),rid,lref or link_ref(LINK))

    def test_only_explicit_ingredients_and_correct_athlete(self):
        self.c.execute("UPDATE v2_recipe_library SET visibility='associated' WHERE id=?",(RID,))
        detail=self.detail()
        self.assertEqual([x["name"] for x in detail["sections"][0]["ingredients"]],["Oats","Egg"])
        self.assertEqual(detail["sections"][0]["ingredients"][0]["quantity"],"60 g")
        self.assertEqual(detail["steps"],["Mix."])
        self.assertIsNone(self.detail(athlete="b"))
        self.assertIsNone(self.detail(draft="other"))
        self.assertIsNone(self.detail(lref="c"*64))
        self.assertIsNone(self.detail(rid=OTHER))
        self.assertEqual(plan_recipe_photo_for_athlete(self.c,"a",RID)["photo_key"],"photo")
        self.assertIsNone(plan_recipe_photo_for_athlete(self.c,"b",RID))

    def test_option_identity_and_publication(self):
        original={k:v for k,v in OPTION.items() if k!="recipe_links"}
        self.assertEqual(option_ref(original),option_ref(OPTION))
        data=player_plans(self.c,"a")["options_by_color"]["blue"]["breakfast"][0]
        self.assertEqual(data["recipe_links"][0]["name"],"Pancakes")
        self.assertTrue(data["recipe_links"][0]["has_photo"])
        self.assertNotIn("photo_key",data["recipe_links"][0])
        self.assertEqual(data["recipe_links"][0]["item_indices"],[0,1])
        self.c.execute("UPDATE v2_recipe_library SET photo_key=NULL")
        self.assertFalse(player_plans(self.c,"a")["options_by_color"]["blue"]["breakfast"][0]["recipe_links"][0]["has_photo"])
        self.assertEqual(len(data["items"]),3)
        self.assertEqual(data["items"][2]["name"],"Yogurt")
        self.assertEqual(data["option_ref"],option_ref(original))
        self.c.execute("UPDATE v2_recipe_library SET status='draft'")
        self.assertIsNone(self.detail())
        self.assertNotIn("recipe_links",player_plans(self.c,"a")["options_by_color"]["blue"]["breakfast"][0])

if __name__=="__main__":
    unittest.main()
