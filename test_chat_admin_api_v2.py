"""Chat Admin adapter on an ephemeral SQLite database — no Render connections."""
import unittest
import chat_admin_api_v2 as api
import chat_messaging_v2 as chat
from test_chat_messaging_v2 import db


class ChatAdminApiTests(unittest.TestCase):
    def setUp(self):
        self.c=db()
        # Production users has a name; domain unit fixtures only need id/role.
        self.c.execute("ALTER TABLE users ADD COLUMN name TEXT")
        self.c.execute("UPDATE users SET name=id")
        self.cid=chat.get_or_create_chef_conversation(self.c,"chef-a")

    def tearDown(self):
        self.c.close()

    def call(self,path,method="GET",body=None,query=""):
        return api.handle(self.c,"admin-a",path,method,query,lambda:body)

    def test_pending_only_metadata_and_explicit_assignment(self):
        status,d=self.call("/api/v2/admin/chat")
        self.assertEqual(status,200)
        self.assertEqual(len(d["pending"]),1)
        self.assertEqual(d["assigned"],[])
        self.assertNotIn("body",str(d))
        with self.assertRaises(chat.ChatAccessError):
            self.call("/api/v2/admin/chat/messages",query="conversation_id="+self.cid)
        status,_=self.call("/api/v2/admin/chat/assign","POST",
                           {"conversation_id":self.cid,"staff_id":"admin-a"})
        self.assertEqual(status,200)
        self.assertEqual(len(self.call("/api/v2/admin/chat")[1]["assigned"]),1)
        self.assertEqual(self.call("/api/v2/admin/chat")[1]["pending"],[])
        status,data=self.call("/api/v2/admin/chat/messages",query="conversation_id="+self.cid)
        self.assertEqual(data["messages"],[])
        msg=self.call("/api/v2/admin/chat/messages","POST",
                      {"conversation_id":self.cid,"body":"Resposta","client_key":"admin-msg"})
        self.assertEqual(msg[0],201)
        self.assertEqual(len(self.call("/api/v2/admin/chat/messages",query="conversation_id="+self.cid)[1]["messages"]),1)
        self.assertTrue(self.call("/api/v2/admin/chat/read","POST",
            {"conversation_id":self.cid,"message_id":msg[1]["message"]["id"]})[1]["changed"])
        self.assertEqual(chat.unread_count(self.c,self.cid,"chef-a"),1)

    def test_unassigned_staff_cannot_read_or_reply(self):
        self.call("/api/v2/admin/chat/assign","POST",
                  {"conversation_id":self.cid,"staff_id":"admin-b"})
        with self.assertRaises(chat.ChatAccessError):
            self.call("/api/v2/admin/chat/messages",query="conversation_id="+self.cid)
        with self.assertRaises(chat.ChatAccessError):
            self.call("/api/v2/admin/chat/messages","POST",
                      {"conversation_id":self.cid,"body":"Unauthorized","client_key":"attempt"})

    def test_invalid_inputs(self):
        self.call("/api/v2/admin/chat/assign","POST",
                  {"conversation_id":self.cid,"staff_id":"admin-a"})
        with self.assertRaises(api.ChatApiError):
            self.call("/api/v2/admin/chat/messages",query="conversation_id=")
        with self.assertRaises(api.ChatApiError):
            self.call("/api/v2/admin/chat/assign","POST",{"conversation_id":self.cid})
        with self.assertRaises(api.ChatApiError):
            self.call("/api/v2/admin/chat/messages",query="conversation_id="+self.cid+"&limit=999")
        with self.assertRaises(api.ChatApiError):
            self.call("/api/v2/admin/chat/nope")


class CareTeamChatTests(unittest.TestCase):
    def setUp(self):
        import athlete_care_team_v2 as team
        self.team=team
        self.c=db()
        self.c.execute("ALTER TABLE users ADD COLUMN name TEXT")
        self.c.execute("UPDATE users SET name=id")
        self.c.execute("ALTER TABLE v2_athletes ADD COLUMN name TEXT")
        self.c.execute("UPDATE v2_athletes SET name=id")
        self.c.execute("ALTER TABLE v2_chef_links ADD COLUMN archived_at BIGINT")
        team.initialize(self.c)
        team.initialize(self.c)
        self.a=chat.get_or_create_chef_conversation(self.c,"chef-a")
        self.b=chat.get_or_create_chef_conversation(self.c,"chef-b")

    def tearDown(self):
        self.c.close()

    def call(self,actor,action="",method="GET",body=None,query=""):
        return api.handle(self.c,actor,"/api/v2/admin/chat"+action,method,query,lambda:body)[1]

    def assign(self,primary,extra):
        before=self.team.get(self.c,"a","admin-a")
        return self.team.save(self.c,"a","admin-a",{"primary_id":primary,"additional_ids":extra,
            "expected_primary_id":before["primary_id"],"expected_additional_ids":before["additional_ids"]})

    def test_team_access_and_independent_read_state(self):
        self.assign("admin-a",["admin-b"])
        for actor in ("admin-a","admin-b"):
            mine=self.call(actor,query="scope=mine")
            self.assertEqual([x["id"] for x in mine["assigned"]],[self.a])
            self.assertEqual(len(self.call(actor,query="scope=all")["assigned"]),2)
            self.call(actor,"/open","POST",{"conversation_id":self.a})
        first,_=chat.send_message(self.c,self.a,"chef-a","Olá","test-one")
        chat.mark_read(self.c,self.a,"admin-a",first["id"])
        self.assertEqual(chat.unread_count(self.c,self.a,"admin-a"),0)
        self.assertEqual(chat.unread_count(self.c,self.a,"admin-b"),1)
        chat.send_message(self.c,self.a,"admin-b","Resposta","test-two")
        self.assertEqual(len(chat.list_messages(self.c,self.a,"admin-a")),2)
        self.assertEqual(len(chat.list_messages(self.c,self.a,"chef-a")),2)
        self.assign("admin-a",[])
        self.assertEqual(self.call("admin-b",query="scope=mine")["assigned"],[])
        self.assertEqual(len(self.call("admin-b",query="scope=all")["assigned"]),2)

    def test_invalid_staff_and_stale_update(self):
        for primary,extra in (("chef-a",[]),("inactive-admin",[]),("admin-a",["admin-a"]),(None,["admin-b"])):
            with self.assertRaises(ValueError):self.assign(primary,extra)
        self.assign("admin-a",[])
        with self.assertRaises(RuntimeError):
            self.team.save(self.c,"a","admin-b",{"primary_id":"admin-b","additional_ids":[],
                "expected_primary_id":None,"expected_additional_ids":[]})
        with self.assertRaises(PermissionError):self.team.mine(self.c,"chef-a")
        self.assertEqual(self.team.mine(self.c,"admin-a"),{"a"})
        self.assertEqual(self.team.mine(self.c,"admin-b"),set())

    def test_archived_or_closed_threads_excluded(self):
        self.assign("admin-a",["admin-b"])
        self.c.execute("UPDATE v2_chef_links SET archived_at=1 WHERE user_id='chef-a'")
        self.assertEqual(self.call("admin-b",query="scope=mine")["assigned"],[])
        with self.assertRaises(api.ChatApiError):
            self.call("admin-b","/open","POST",{"conversation_id":self.a})

    def test_old_team_is_copied_once(self):
        self.c.execute("DELETE FROM v2_client_team")
        self.c.execute("DELETE FROM v2_client_team_migrations")
        self.c.execute("INSERT INTO v2_athlete_care_team VALUES('a','admin-b',1,1,'admin-a')")
        self.team.initialize(self.c)
        self.assertEqual(self.team.get(self.c,"a","admin-a")["primary_id"],"admin-b")
        self.assign(None,[])
        self.team.initialize(self.c)  # não volta a copiar o que foi retirado
        self.assertIsNone(self.team.get(self.c,"a","admin-a")["primary_id"])

    def test_dashboard_filters_preserve_non_scope_metadata(self):
        data={"week_start":"2026-11-23","players":[{"id":"a"},{"id":"b"}],
              "today_events":{"games":[{"athlete_id":"b"}],"recent_responses":[{"athlete_id":"a"},{"athlete_id":"b"}]}}
        self.team.filter_dashboard(data,{"a"})
        self.assertEqual(data["players"],[{"id":"a"}])
        self.assertEqual(data["today_events"]["games"],[])
        self.assertEqual(data["today_events"]["recent_responses"],[{"athlete_id":"a"}])


if __name__=="__main__":unittest.main()
