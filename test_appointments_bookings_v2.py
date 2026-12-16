"""Phase 4.1: private manual bookings, overlaps, versioning and audit."""
import unittest
from datetime import datetime, timedelta
from unittest.mock import patch
from zoneinfo import ZoneInfo

import app
import test_app as fixtures
import appointments_bookings_v2 as bookings


class ManualBookingsTests(unittest.TestCase):
    def setUp(self):
        self.portal=fixtures.PortalTest(methodName="test_deactivation_revokes_session")
        self.portal.setUp()
        self.admin=self.portal.admin
        self.base="/api/v2/admin/appointments"
        cat=self.req("/catalog")["body"]
        self.first=next(s for s in cat["services"] if s["duration_minutes"]==90)
        self.follow=next(s for s in cat["services"] if s["duration_minutes"]==45)
        data={"name":"Profissional Teste","email":"prof-booking@test.invalid",
              "active":True,"presencial_enabled":True,"online_enabled":True,
              "service_ids":[self.first["id"],self.follow["id"]]}
        response=self.req("/professionals","POST",data)
        self.assertEqual(response["status"],201,response)
        self.pid=response["body"]["id"]
        self.day=(datetime.now(ZoneInfo("Europe/Lisbon")).date()+timedelta(days=2)).isoformat()
        self.req("/availability","POST",{
            "professional_id":self.pid,"date":self.day,"start":"09:00","end":"13:00"})

    def req(self,suffix,method="GET",payload=None):
        return self.admin.request(self.base+suffix,method,payload)

    def payload(self,start="09:00",service=None,mode="presencial",**kwargs):
        return {"professional_id":self.pid,"service_id":service or self.first["id"],
                "mode":mode,"date":self.day,"start":start,
                "customer_name":"Cliente de Teste",
                "customer_email":"cliente@example.pt","customer_phone":"+351 912 345 678",
                **kwargs}

    def query(self,**filters):
        from urllib.parse import urlencode
        params={"from":self.day,"to":self.day,**filters}
        return self.req("/bookings?"+urlencode(params))

    def book(self,**kwargs):
        return self.req("/bookings","POST",self.payload(**kwargs))

    def test_delete_removes_booking_but_not_when_consultation_exists(self):
        a=self.book()
        self.assertEqual(a["status"],201,a)
        bid=a["body"]["id"]
        self.assertEqual(self.req("/bookings/"+bid+"/confirmation","POST",{"source":"manual","confirmed":True})["status"],200)
        deleted=self.req("/bookings/"+bid,"DELETE",{})
        self.assertEqual(deleted["status"],200,deleted)
        self.assertEqual(self.query()["body"]["bookings"],[])
        self.assertEqual(self.req("/bookings/"+bid,"DELETE",{})["status"],404)
        # Slot is free again.
        self.assertEqual(self.book()["status"],201)
        b=self.book(start="11:00")["body"]["id"]
        import app as appmod
        with appmod.connect() as c:
            c.execute("""INSERT INTO consult_sessions(id,org_id,client_id,booking_kind,booking_id,created_at,updated_at)
                VALUES('s1',?, 'x','manual',?,1,1)""",(bookings.ORG_ID,b))
        refused=self.req("/bookings/"+b,"DELETE",{})
        self.assertEqual((refused["status"],refused["body"]["error"]),(409,"booking_has_session"))

    def test_booking_notes_create_edit_clear_and_delete(self):
        a=self.book(note="  Trazer análises recentes. ")
        self.assertEqual(a["status"],201,a)
        bid=a["body"]["id"]
        item=self.query()["body"]["bookings"][0]
        self.assertEqual(item["note"],"Trazer análises recentes.")
        saved=self.req("/bookings/"+bid+"/note","POST",{"source":"manual","note":"Linha 1\nLinha 2"})
        self.assertEqual(saved["status"],200,saved)
        self.assertEqual(self.query()["body"]["bookings"][0]["note"],"Linha 1\nLinha 2")
        for bad in ({"source":"manual","note":"x"*2001},{"source":"outra","note":"x"},
                    {"source":"manual","note":5},{"source":"manual","note":"x","extra":1}):
            self.assertEqual(self.req("/bookings/"+bid+"/note","POST",bad)["status"],400)
        self.assertEqual(self.req("/bookings/"+"0"*32+"/note","POST",{"source":"manual","note":"x"})["status"],404)
        self.assertEqual(fixtures.Client().request(self.base+"/bookings/"+bid+"/note","POST",
                         {"source":"manual","note":"x"})["status"],401)
        self.req("/bookings/"+bid+"/note","POST",{"source":"manual","note":"   "})
        self.assertEqual(self.query()["body"]["bookings"][0]["note"],"")
        self.req("/bookings/"+bid+"/note","POST",{"source":"manual","note":"Para apagar"})
        self.assertEqual(self.req("/bookings/"+bid,"DELETE",{})["status"],200)
        import app as appmod
        with appmod.connect() as c:
            self.assertIsNone(c.execute("SELECT 1 FROM appt_booking_notes WHERE booking_id=?",(bid,)).fetchone())

    def test_display_name_shows_who_comes_without_changing_booking(self):
        """Nome na agenda: quem vem à consulta; o nome de quem marcou/pagou fica igual."""
        bid=self.book()["body"]["id"]
        saved=self.req("/bookings/"+bid+"/display-name","POST",{"source":"manual","name":"  Ana   Silva "})
        self.assertEqual((saved["status"],saved["body"]["display_name"]),(200,"Ana Silva"))
        item=self.query()["body"]["bookings"][0]
        self.assertEqual((item["display_name"],item["customer_name"]),("Ana Silva","Cliente de Teste"))
        for bad in ({"source":"manual","name":"A"},{"source":"outra","name":"Ana"},{"source":"manual","name":5},{"source":"manual"," name":"x"}):
            self.assertEqual(self.req("/bookings/"+bid+"/display-name","POST",bad)["status"],400,bad)
        self.assertEqual(self.req("/bookings/"+"0"*32+"/display-name","POST",{"source":"manual","name":"Ana"})["status"],404)
        self.assertEqual(self.req("/bookings/"+bid+"/display-name","POST",{"source":"shopify","name":"Ana"})["status"],404)
        # Vazio ou igual ao da marcação: volta a aparecer o nome original.
        self.req("/bookings/"+bid+"/display-name","POST",{"source":"manual","name":"Cliente de Teste"})
        self.assertEqual(self.query()["body"]["bookings"][0]["display_name"],"")
        self.req("/bookings/"+bid+"/display-name","POST",{"source":"manual","name":"Ana Silva"})
        self.req("/bookings/"+bid+"/display-name","POST",{"source":"manual","name":""})
        self.assertEqual(self.query()["body"]["bookings"][0]["display_name"],"")
        self.req("/bookings/"+bid+"/display-name","POST",{"source":"manual","name":"Ana Silva"})
        self.assertEqual(self.req("/bookings/"+bid,"DELETE",{})["status"],200)
        import app as appmod
        with appmod.connect() as c:
            self.assertIsNone(c.execute("SELECT 1 FROM appt_booking_names WHERE booking_id=?",(bid,)).fetchone())

    def test_visit_kind_fix_only_in_backoffice(self):
        """1.ª consulta / seguimento corrigido à mão; o serviço da marcação não muda."""
        bid=self.book()["body"]["id"]
        item=self.query()["body"]["bookings"][0]
        auto=item["first_visit"]; service=item["service_id"]
        self.assertFalse(item["first_visit_changed"])
        url="/bookings/"+bid+"/visit-kind"
        for bad in ({"source":"manual","first_visit":"sim"},{"source":"outra","first_visit":True},{"source":"manual"},{"source":"manual","first_visit":True,"x":1}):
            self.assertEqual(self.req(url,"POST",bad)["status"],400,bad)
        self.assertEqual(self.req("/bookings/"+"0"*32+"/visit-kind","POST",{"source":"manual","first_visit":True})["status"],404)
        ok=self.req(url,"POST",{"source":"manual","first_visit":not auto})
        self.assertEqual((ok["status"],ok["body"]["first_visit_changed"]),(200,True),ok)
        item=self.query()["body"]["bookings"][0]
        self.assertEqual((item["first_visit"],item["first_visit_changed"],item["service_id"]),(not auto,True,service))
        hist=self.req("/bookings/"+bid+"/history?source=manual")["body"]["events"]
        self.assertIn("visit_kind",[e["action"] for e in hist])
        back=self.req(url,"POST",{"source":"manual","first_visit":auto})
        self.assertFalse(back["body"]["first_visit_changed"])
        self.assertFalse(self.query()["body"]["bookings"][0]["first_visit_changed"])
        self.req(url,"POST",{"source":"manual","first_visit":not auto})
        self.assertEqual(self.req("/bookings/"+bid,"DELETE",{})["status"],200)
        import app as appmod
        with appmod.connect() as c:
            self.assertIsNone(c.execute("SELECT 1 FROM appt_booking_visit_kinds WHERE booking_id=?",(bid,)).fetchone())

    def test_no_show_is_an_indication_and_reschedule_keeps_history(self):
        bid=self.book()["body"]["id"]
        url="/bookings/"+bid+"/no-show"
        # Marcação futura: ainda não pode ter falta.
        self.assertEqual(self.req(url,"POST",{"source":"manual","no_show":True})["status"],409)
        today=datetime.now(ZoneInfo("Europe/Lisbon")).date().isoformat()
        import app as appmod
        with appmod.connect() as c:
            c.execute("UPDATE appt_bookings SET day=? WHERE id=?",(today,bid)); c.commit()
        self.assertEqual(self.req("/bookings/"+bid+"/confirmation","POST",{"source":"manual","confirmed":True})["status"],200)
        ok=self.req(url,"POST",{"source":"manual","no_show":True})
        self.assertEqual(ok["status"],200,ok)
        item=self.req("/bookings?from="+today+"&to="+today)["body"]["bookings"][0]
        self.assertTrue(item["no_show"]); self.assertTrue(item["confirmed"])  # mesmo confirmada
        self.assertEqual(self.req(url,"POST",{"source":"manual","no_show":True})["status"],200)  # repetir não duplica
        self.req(url,"POST",{"source":"manual","no_show":False})
        self.assertFalse(self.req("/bookings?from="+today+"&to="+today)["body"]["bookings"][0]["no_show"])
        self.req(url,"POST",{"source":"manual","no_show":True})
        # Reagendar continua possível; a falta fica no histórico da marcação.
        with appmod.connect() as c:
            c.execute("UPDATE appt_bookings SET day=? WHERE id=?",(self.day,bid)); c.commit()
        moved=self.query()["body"]["bookings"][0]
        self.assertFalse(moved["no_show"])
        self.assertEqual(moved["missed"],[{"day":today,"start_minute":540}])
        for bad in ({"source":"manual","no_show":"sim"},{"source":"outra","no_show":True},{"source":"manual","no_show":True,"x":1}):
            self.assertEqual(self.req(url,"POST",bad)["status"],400)
        self.assertEqual(self.req("/bookings/"+bid,"DELETE",{})["status"],200)
        with appmod.connect() as c:
            self.assertIsNone(c.execute("SELECT 1 FROM appt_booking_no_shows WHERE booking_id=?",(bid,)).fetchone())

    def test_booking_history_lists_what_happened(self):
        bid=self.book()["body"]["id"]
        data=self.query()["body"]["bookings"][0]
        change=self.payload(start="11:00"); change["version"]=data["version"]
        self.assertEqual(self.req("/bookings/"+bid,"PUT",change)["status"],200)
        self.req("/bookings/"+bid+"/confirmation","POST",{"source":"manual","confirmed":True})
        self.req("/bookings/"+bid+"/display-name","POST",{"source":"manual","name":"Ana Filha"})
        hist=self.req("/bookings/"+bid+"/history?source=manual")
        self.assertEqual(hist["status"],200,hist)
        actions=[e["action"] for e in hist["body"]["events"]]
        self.assertEqual(actions[:2],["created","rescheduled"])
        self.assertIn("confirmed",actions); self.assertIn("renamed",actions)
        moved=[e for e in hist["body"]["events"] if e["action"]=="rescheduled"][0]
        self.assertEqual((moved["from"]["start"],moved["to"]["start"]),("09:00","11:00"))
        self.assertEqual(self.req("/bookings/"+bid+"/history?source=shopify")["status"],404)
        self.assertEqual(self.req("/bookings/"+bid+"/history")["status"],404)

    def test_backoffice_any_professional_and_outside_hours(self):
        other=self.req("/professionals","POST",{"name":"Sem Este Serviço","email":"",
            "active":True,"presencial_enabled":True,"online_enabled":True,
            "service_ids":[self.follow["id"]]})["body"]["id"]
        self.req("/availability","POST",{"professional_id":other,"date":self.day,"start":"09:00","end":"13:00"})
        base={"professional_id":other,"service_id":self.first["id"],"mode":"presencial",
              "date":self.day,"start":"09:00","customer_name":"Cliente Wellness"}
        refused=self.req("/bookings","POST",base)
        self.assertEqual(refused["body"]["error"],"service_not_available")
        from urllib.parse import urlencode
        q={"professional_id":other,"service_id":self.first["id"],"mode":"presencial","month":self.day[:7]}
        month=self.req("/calendar-month?"+urlencode(q))["body"]
        self.assertFalse(any(d["available"] for d in month["days"]))
        month=self.req("/calendar-month?"+urlencode({**q,"any_professional":"1"}))["body"]
        self.assertTrue(next(d for d in month["days"] if d["date"]==self.day)["available"])
        ok=self.req("/bookings","POST",{**base,"any_professional":True})
        self.assertEqual(ok["status"],201,ok)
        # Fora do horário aberto (20:10, sem disponibilidade): só com a opção.
        late={**self.payload(start="20:10"),"customer_name":"Cliente Fim do Dia"}
        self.assertEqual(self.req("/bookings","POST",late)["status"],400)
        done=self.req("/bookings","POST",{**late,"outside_hours":True})
        self.assertEqual(done["status"],201,done)
        clash=self.req("/bookings","POST",{**late,"start":"20:30","outside_hours":True})
        self.assertEqual((clash["status"],clash["body"]["error"]),(409,"booking_overlap"))
        bad=self.req("/bookings","POST",{**late,"start":"22:00","outside_hours":"yes"})
        self.assertEqual(bad["status"],400)

    def test_crud_overlap_adjacent_and_payment_is_not_faked(self):
        a=self.book()
        self.assertEqual(a["status"],201,a)
        identifier=a["body"]["id"]
        duplicate=self.book(start="09:15",service=self.follow["id"],mode="online")
        self.assertEqual(duplicate["status"],409,duplicate)
        self.assertEqual(duplicate["body"]["error"],"booking_overlap")
        adjacent=self.book(start="10:30",service=self.follow["id"],mode="online")
        self.assertEqual(adjacent["status"],201,adjacent)
        listed=self.query()
        self.assertEqual(listed["status"],200,listed)
        items=listed["body"]["bookings"]
        self.assertEqual(len(items),2)
        self.assertEqual(items[0]["id"],identifier)
        self.assertEqual((items[0]["start"],items[0]["end"]),("09:00","10:30"))
        self.assertEqual(items[0]["status"],"scheduled")
        self.assertEqual(items[0]["source"],"manual")
        self.assertEqual(items[0]["payment_status"],"not_linked")
        self.assertIsNone(items[0]["shopify_order_id"])
        self.assertIsNone(items[0]["google_event_id"])
        self.assertTrue(listed["body"]["internal_only"])
        self.assertFalse(listed["body"]["integrations"]["sesami"])
        self.assertFalse(listed["body"]["integrations"]["google"])
        self.assertEqual(len(self.query(status="cancelled")["body"]["bookings"]),0)
        self.assertEqual(len(self.query(status="scheduled")["body"]["bookings"]),2)
        with app.connect() as c:
            actions=c.execute("SELECT action FROM appt_booking_history WHERE booking_id=?",
                              (identifier,)).fetchall()
        self.assertEqual([x["action"] for x in actions],["created"])

    def test_preview_subtracts_internal_bookings_and_cancel_reopens(self):
        before=self.req("/slots-preview?professional_id="+self.pid+
                        "&service_id="+self.first["id"]+"&mode=online&date="+self.day)
        self.assertEqual(len(before["body"]["slots"]),11)
        created=self.book()
        self.assertEqual(created["status"],201)
        after=self.req("/slots-preview?professional_id="+self.pid+
                       "&service_id="+self.first["id"]+"&mode=online&date="+self.day)
        self.assertTrue(after["body"]["includes_bookings"])
        self.assertFalse(after["body"]["includes_sesami"])
        self.assertEqual([s["start"] for s in after["body"]["slots"]],
                         ["10:30","10:45","11:00","11:15","11:30"])
        identifier=created["body"]["id"]
        item=self.query()["body"]["bookings"][0]
        stale=self.req("/bookings/"+identifier+"/cancel","POST",{"version":999})
        self.assertEqual(stale["status"],409)
        cancellation=self.req("/bookings/"+identifier+"/cancel","POST",{"version":item["version"]})
        self.assertEqual(cancellation["status"],200,cancellation)
        self.assertEqual(self.query()["body"]["bookings"][0]["status"],"cancelled")
        self.assertEqual(len(self.req("/slots-preview?professional_id="+self.pid+
                        "&service_id="+self.first["id"]+"&mode=online&date="+self.day)["body"]["slots"]),11)
        self.assertEqual(self.req("/bookings/"+identifier+"/cancel","POST",
                                  {"version":item["version"]})["status"],409)
        with app.connect() as c:
            history=c.execute("SELECT action FROM appt_booking_history WHERE booking_id=? ORDER BY created_at,id",
                              (identifier,)).fetchall()
        self.assertEqual(set(x["action"] for x in history),{"created","cancelled"})

    def test_rescheduling_updates_duration_professional_and_prevents_stale_writes(self):
        first=self.book()
        self.assertEqual(first["status"],201)
        identifier=first["body"]["id"]
        data=self.query()["body"]["bookings"][0]
        change=self.payload(start="11:00",service=self.follow["id"],mode="online")
        change["version"]=data["version"]
        result=self.req("/bookings/"+identifier,"PUT",change)
        self.assertEqual(result["status"],200,result)
        new=self.query()["body"]["bookings"][0]
        self.assertEqual((new["start"],new["end"]),("11:00","11:45"))
        self.assertEqual(new["mode"],"online")
        self.assertEqual(new["version"],2)
        self.assertEqual(self.req("/bookings/"+identifier,"PUT",change)["status"],409)
        other=self.req("/professionals","POST",{
            "name":"Segunda Profissional","email":"segunda@test.invalid","active":True,
            "presencial_enabled":True,"online_enabled":True,
            "service_ids":[self.first["id"],self.follow["id"]]})
        self.assertEqual(other["status"],201)
        second_id=other["body"]["id"]
        self.req("/availability","POST",{"professional_id":second_id,"date":self.day,
                                         "start":"09:00","end":"13:00"})
        change={**self.payload(start="09:00"),"professional_id":second_id}
        change["version"]=new["version"]
        result=self.req("/bookings/"+identifier,"PUT",change)
        self.assertEqual(result["status"],200,result)
        moved=self.query()["body"]["bookings"][0]
        self.assertEqual(moved["professional_id"],second_id)
        self.assertEqual(moved["version"],3)
        self.assertEqual(len(self.query(professional_id=self.pid)["body"]["bookings"]),0)
        self.assertEqual(len(self.query(professional_id=second_id)["body"]["bookings"]),1)

    def test_presence_confirmation_is_explicit_and_resets_on_new_time(self):
        created=self.book()
        identifier=created["body"]["id"]
        item=self.query()["body"]["bookings"][0]
        self.assertFalse(item["confirmed"])
        path="/bookings/"+identifier+"/confirmation"
        self.assertEqual(self.req(path,"POST",{"source":"manual","confirmed":"yes"})["status"],400)
        self.assertEqual(self.req("/bookings/"+"0"*32+"/confirmation","POST",
                                  {"source":"manual","confirmed":True})["status"],404)
        done=self.req(path,"POST",{"source":"manual","confirmed":True})
        self.assertEqual(done["status"],200,done)
        self.assertEqual(self.req(path,"POST",{"source":"manual","confirmed":True})["status"],200)
        item=self.query()["body"]["bookings"][0]
        self.assertTrue(item["confirmed"])
        self.assertEqual(item["confirmation_method"],"admin")
        self.assertEqual(item["payment_status"],"not_linked")
        undo=self.req(path,"POST",{"source":"manual","confirmed":False})
        self.assertEqual(undo["status"],200,undo)
        self.assertFalse(self.query()["body"]["bookings"][0]["confirmed"])
        self.req(path,"POST",{"source":"manual","confirmed":True})
        change=self.payload(start="11:00",service=self.follow["id"])
        change["version"]=self.query()["body"]["bookings"][0]["version"]
        self.assertEqual(self.req("/bookings/"+identifier,"PUT",change)["status"],200)
        self.assertFalse(self.query()["body"]["bookings"][0]["confirmed"])
        version=self.query()["body"]["bookings"][0]["version"]
        self.req("/bookings/"+identifier+"/cancel","POST",{"version":version})
        late=self.req(path,"POST",{"source":"manual","confirmed":True})
        self.assertEqual(late["status"],409,late)
        self.assertEqual(fixtures.Client().request(self.base+path,"POST",
            {"source":"manual","confirmed":True})["status"],401)
        self.assertEqual(self.admin.request(self.base+path,"POST",
            {"source":"manual","confirmed":True},csrf=False)["status"],403)

    def test_internal_event_blocks_chosen_agendas(self):
        work="/api/v2/admin/work"
        starts=lambda: [x["start"] for x in self.req("/slots-preview?professional_id="+self.pid+
            "&service_id="+self.follow["id"]+"&mode=presencial&date="+self.day)["body"]["slots"]]
        self.assertIn("10:00", starts())
        people=self.admin.request(work+"/admins")["body"]["agenda_professionals"]
        self.assertIn(self.pid, [p["id"] for p in people])
        early=self.book(start="09:00", service=self.follow["id"])  # 09:00-09:45
        self.assertEqual(early["status"],201,early)
        event={"date":self.day,"start":"09:30","end":"11:00","kind":"meeting",
               "title":"Reunião de equipa","block_professional_ids":[self.pid]}
        bad=self.admin.request(work+"/events","POST",{**event,"block_professional_ids":["nope"]})
        self.assertEqual(bad["status"],400,bad)
        made=self.admin.request(work+"/events","POST",event)
        self.assertEqual(made["status"],201,made)
        item=made["body"]["event"]
        self.assertEqual(item["block_professional_ids"],[self.pid])
        self.assertEqual([c["start"] for c in item["agenda_conflicts"]],["09:00"])
        self.assertNotIn("10:00", starts())
        self.assertIn("11:00", starts())
        blocked=self.book(start="10:00", service=self.follow["id"])
        self.assertEqual(blocked["status"],400,blocked)
        self.assertEqual(blocked["body"]["error"],"blocked_period")
        # Moving the event moves the block; keeping the list when it is omitted.
        moved=self.admin.request(work+"/events/"+item["id"],"PUT",{
            **{k:v for k,v in event.items() if k!="block_professional_ids"},
            "start":"12:00","end":"13:00","version":item["version"]})
        self.assertEqual(moved["status"],200,moved)
        self.assertEqual(moved["body"]["event"]["block_professional_ids"],[self.pid])
        self.assertIn("10:00", starts())
        self.assertNotIn("12:00", starts())
        freed=self.admin.request(work+"/events/"+item["id"],"PUT",{
            **event,"start":"12:00","end":"13:00","block_professional_ids":[],
            "version":moved["body"]["event"]["version"]})
        self.assertEqual(freed["status"],200,freed)
        self.assertIn("12:00", starts())
        again=self.admin.request(work+"/events/"+item["id"],"PUT",{
            **event,"version":freed["body"]["event"]["version"]})
        self.assertNotIn("10:00", starts())
        gone=self.admin.request(work+"/events/"+item["id"],"DELETE",
                                {"version":again["body"]["event"]["version"]})
        self.assertEqual(gone["status"],200,gone)
        self.assertIn("10:00", starts())
        with app.connect() as c:
            self.assertIsNone(c.execute("SELECT 1 FROM tm_internal_event_blocks").fetchone())

    def test_blocked_without_availability_and_nonquarter_are_rejected(self):
        self.assertEqual(self.book(start="09:05")["status"],400)
        self.assertEqual(self.book(start="12:30")["status"],400) # 90 min exceeds window
        self.req("/blocks","POST",{"professional_id":self.pid,"date":self.day,
                                   "start":"10:00","end":"11:00","note":"Privado"})
        blocked=self.book(start="09:00")
        self.assertEqual(blocked["status"],400)
        self.assertEqual(blocked["body"]["error"],"blocked_period")
        self.assertEqual(self.book(start="11:30")["status"],201)
        self.assertEqual(self.query(status="all")["body"]["bookings"][0]["customer_name"],
                         "Cliente de Teste")

    def test_month_calendar_matches_actual_service_duration_and_blocks(self):
        from urllib.parse import urlencode
        from datetime import date
        # This date was published as 09:00-13:00 in setUp.
        listed = self.req("/schedule?"+urlencode({
            "professional_id":self.pid,"from":self.day,"to":self.day
        }))["body"]
        self.assertEqual(len(listed["availability"]), 1)
        original = listed["availability"][0]["id"]
        self.assertEqual(self.req("/availability/"+original, "DELETE")["status"],200)
        self.assertEqual(self.req("/availability","POST",{
            "professional_id":self.pid,"date":self.day,
            "start":"09:00","end":"10:00"})["status"],201)
        def month(sid, mode="presencial"):
            return self.req("/calendar-month?"+urlencode({
                "professional_id":self.pid,"service_id":sid,
                "mode":mode,"month":self.day[:7]
            }))
        too_long = month(self.first["id"])
        self.assertEqual(too_long["status"],200,too_long)
        data=too_long["body"]
        self.assertTrue(data["preview_only"])
        self.assertTrue(data["includes_internal_bookings"])
        self.assertFalse(data["includes_sesami"])
        self.assertFalse(data["includes_google"])
        day = next(x for x in data["days"] if x["date"]==self.day)
        self.assertEqual(day["slots_count"],0)
        self.assertFalse(day["available"])

        suitable=month(self.follow["id"])
        self.assertEqual(suitable["status"],200,suitable)
        day=next(x for x in suitable["body"]["days"] if x["date"]==self.day)
        self.assertEqual(day["slots_count"],2)
        self.assertTrue(day["available"])
        self.assertEqual(len(self.req("/slots-preview?"+urlencode({
            "professional_id":self.pid,"service_id":self.follow["id"],
            "mode":"presencial","date":self.day}) )["body"]["slots"]),2)
        self.assertEqual(next(x for x in month(self.follow["id"],"online")["body"]["days"]
                              if x["date"]==self.day)["slots_count"],2)
        self.assertEqual(self.req("/blocks","POST",{
            "professional_id":self.pid,"date":self.day,
            "start":"09:00","end":"10:00","note":"Indisponível"})["status"],201)
        day=next(x for x in month(self.follow["id"])["body"]["days"] if x["date"]==self.day)
        self.assertFalse(day["available"])
        self.assertEqual(day["slots_count"],0)
        self.assertEqual(self.req("/calendar-month?"+urlencode({
            "professional_id":self.pid,"service_id":self.first["id"],
            "mode":"presencial","month":"2026-13"}) )["status"],400)

    def test_month_calendar_considers_internal_reservations_and_reschedule_exclusion(self):
        from urllib.parse import urlencode
        def query(exclude=None):
            params={"professional_id":self.pid,"service_id":self.first["id"],
                    "mode":"online","month":self.day[:7]}
            if exclude is not None:
                params["exclude_booking_id"]=exclude
            return self.req("/calendar-month?"+urlencode(params))
        before=next(x for x in query()["body"]["days"] if x["date"]==self.day)
        self.assertEqual(before["slots_count"],11)
        created=self.book()
        self.assertEqual(created["status"],201,created)
        bid=created["body"]["id"]
        after=next(x for x in query()["body"]["days"] if x["date"]==self.day)
        self.assertEqual(after["slots_count"],5)
        self.assertTrue(after["available"])
        for_edit=next(x for x in query(bid)["body"]["days"] if x["date"]==self.day)
        self.assertEqual(for_edit["slots_count"],11)
        daily=self.req("/slots-preview?"+urlencode({
            "professional_id":self.pid,"service_id":self.first["id"],
            "mode":"online","date":self.day,"exclude_booking_id":bid}))
        self.assertEqual(daily["status"],200,daily)
        self.assertEqual(daily["body"]["slots"][0]["start"],"09:00")
        self.assertEqual(len(daily["body"]["slots"]),11)
        self.assertEqual(query("no-such-booking")["status"],400)
        self.assertEqual(query("a"*32)["status"],404)
        item=self.query()["body"]["bookings"][0]
        self.assertEqual(self.req("/bookings/"+bid+"/cancel","POST",
                                  {"version":item["version"]})["status"],200)
        self.assertEqual(next(x for x in query()["body"]["days"]
                              if x["date"]==self.day)["slots_count"],11)

    def test_month_calendar_is_admin_only(self):
        from urllib.parse import urlencode
        path=self.base+"/calendar-month?"+urlencode({
            "professional_id":self.pid,"service_id":self.first["id"],
            "mode":"presencial","month":self.day[:7]})
        self.assertEqual(fixtures.Client().request(path)["status"],401)
        with patch.object(app,"SITE_ROLE","player"):
            self.assertEqual(self.admin.request(path)["status"],404)

    def test_authorization_and_org_boundary(self):
        self.assertEqual(fixtures.Client().request(self.base+"/bookings")["status"],401)
        self.assertEqual(fixtures.Client().request(self.base+"/bookings","POST",self.payload())["status"],401)
        self.assertEqual(self.admin.request(self.base+"/bookings","POST",self.payload(),csrf=False)["status"],403)
        with patch.object(app,"SITE_ROLE","player"):
            self.assertEqual(self.req("/bookings?from="+self.day+"&to="+self.day)["status"],404)
            self.assertEqual(self.req("/bookings","POST",self.payload())["status"],404)
            self.assertEqual(self.admin.request("/admin-appointments-bookings.js")["status"],404)
        with app.connect() as c:
            c.execute("INSERT INTO appt_organizations(id,name,timezone) VALUES(?,?,?)",
                      ("another-clinic","Test Clinic","Europe/Lisbon"))
            import appointments_catalog_v2 as catalogue
            outsider=catalogue.save_professional(c,{
                "name":"Externo","email":"external@clinic.test","active":True,
                "presencial_enabled":True,"online_enabled":True,"service_ids":[]
            },org_id="another-clinic")
        self.assertIn(self.req("/bookings","POST",
                    self.payload(professional_id=outsider))["status"],(400,404))
        self.assertEqual(len(self.query()["body"]["bookings"]),0)

    def test_manual_source_and_payment_cannot_be_spoofed(self):
        payload=self.payload()
        payload.update({"source":"shopify","status":"paid","payment_status":"paid",
                        "shopify_order_id":"999","google_event_id":"external"})
        result=self.req("/bookings","POST",payload)
        self.assertEqual(result["status"],201,result)
        stored=self.query()["body"]["bookings"][0]
        self.assertEqual(stored["status"],"scheduled")
        self.assertEqual(stored["source"],"manual")
        self.assertEqual(stored["payment_status"],"not_linked")
        self.assertIsNone(stored["shopify_order_id"])
        self.assertIsNone(stored["google_event_id"])


if __name__=="__main__":
    unittest.main()
