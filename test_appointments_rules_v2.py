"""Adjustable booking rules: secure writes, public slots and checkout TTL."""
import unittest
from datetime import datetime, timedelta
from unittest.mock import patch
from urllib.parse import urlencode
from zoneinfo import ZoneInfo

import app
import test_app as fixtures


class BookingRulesTests(unittest.TestCase):
    def setUp(self):
        self.portal=fixtures.PortalTest(methodName="test_deactivation_revokes_session")
        self.portal.setUp()
        self.admin=self.portal.admin
        self.guest=fixtures.Client()
        self.base="/api/v2/admin/appointments"
        self.public="/api/v2/public/appointments"
        self.preview=patch.dict("os.environ",{"MILE_BOOKING_PREVIEW_ENABLED":"1"})
        self.preview.start()
        self.addCleanup(self.preview.stop)
        catalogue=self.admin.request(self.base+"/catalog")["body"]
        self.service=next(item for item in catalogue["services"]
                          if item["duration_minutes"]==90)
        professional=self.admin.request(self.base+"/professionals","POST",{
            "name":"Test Rule Professional",
            "email":"rules-test@invalid.example",
            "active":True,
            "presencial_enabled":True,
            "online_enabled":True,
            "service_ids":[self.service["id"]],
        })
        self.assertEqual(professional["status"],201,professional)
        self.pid=professional["body"]["id"]
        self.day=(datetime.now(ZoneInfo("Europe/Lisbon")).date()+
                  timedelta(days=2)).isoformat()
        period=self.admin.request(self.base+"/availability","POST",{
            "professional_id":self.pid,"date":self.day,
            "start":"09:00","end":"13:00"
        })
        self.assertEqual(period["status"],201,period)

    def payload(self,version=0,start=10,hold=20):
        return {"start_interval_minutes":start,"checkout_hold_minutes":hold,
                "version":version}

    def day_slots(self,public=False):
        suffix="/slots" if public else "/slots-preview"
        params=urlencode({"professional_id":self.pid,
                          "service_id":self.service["id"],
                          "mode":"presencial","date":self.day})
        url=(self.public if public else self.base)+suffix+"?"+params
        return (self.guest if public else self.admin).request(url)

    def new_hold(self,start,key):
        return self.admin.request(self.base+"/checkout/holds","POST",{
            "professional_id":self.pid,"service_id":self.service["id"],
            "mode":"presencial","date":self.day,"start":start,
            "idempotency_key":key
        })

    def test_save_updates_public_slots_and_checkout_holds_without_restarting(self):
        default=self.admin.request(self.base+"/rules")
        self.assertEqual(default["status"],200,default)
        self.assertEqual(default["body"]["start_interval_minutes"],15)
        self.assertEqual(default["body"]["checkout_hold_minutes"],15)
        self.assertEqual(default["body"]["version"],0)
        self.assertEqual(self.day_slots()["body"]["slots"][1]["start"],"09:15")
        old=self.new_hold("09:00","booking-rules-hold-old-001")
        self.assertEqual(old["status"],201,old)
        self.assertEqual(old["body"]["remaining_seconds"],900)

        save=self.admin.request(self.base+"/rules","PUT",self.payload())
        self.assertEqual(save["status"],200,save)
        self.assertEqual(save["body"]["version"],1)
        self.assertEqual(save["body"]["start_interval_minutes"],10)
        self.assertEqual(save["body"]["checkout_hold_minutes"],20)

        public_catalog=self.guest.request(self.public+"/catalog")
        self.assertEqual(public_catalog["status"],200,public_catalog)
        self.assertEqual(public_catalog["body"]["interval_minutes"],10)
        self.assertEqual(public_catalog["body"]["checkout_hold_minutes"],20)
        days=self.day_slots(public=True)
        self.assertEqual(days["status"],200,days)
        self.assertIn("10:40",[s["start"] for s in days["body"]["slots"]])
        self.assertNotIn("10:45",[s["start"] for s in days["body"]["slots"]])
        self.assertEqual(self.day_slots()["body"]["interval_minutes"],10)
        new=self.new_hold("11:00","booking-rules-hold-new-001")
        self.assertEqual(new["status"],201,new)
        self.assertEqual(new["body"]["remaining_seconds"],1200)

        # Existing holds are never silently shortened or extended by a save.
        with app.connect() as c:
            first=c.execute("SELECT expires_at,created_at FROM appt_checkout_holds WHERE id=?",
                            (old["body"]["id"],)).fetchone()
            second=c.execute("SELECT expires_at,created_at FROM appt_checkout_holds WHERE id=?",
                             (new["body"]["id"],)).fetchone()
        self.assertEqual(first["expires_at"]-first["created_at"],900)
        self.assertEqual(second["expires_at"]-second["created_at"],1200)

        bad=self.admin.request(self.base+"/bookings","POST",{
            "professional_id":self.pid,"service_id":self.service["id"],
            "mode":"presencial","date":self.day,"start":"11:15",
            "customer_name":"Wrong minute"
        })
        self.assertEqual(bad["status"],400,bad)
        self.assertEqual(bad["body"]["error"],"start_not_on_interval")

    def test_rule_write_requires_admin_and_valid_version(self):
        path=self.base+"/rules"
        self.assertEqual(self.guest.request(path)["status"],401)
        self.assertEqual(self.guest.request(path,"PUT",self.payload())["status"],401)
        self.assertEqual(self.admin.request(path,"POST",{})["status"],404)
        for payload in (
            self.payload(start=7),
            self.payload(hold=120),
            self.payload(start=True),
            self.payload(hold="15"),
            {"start_interval_minutes":10,"checkout_hold_minutes":20},
            {**self.payload(),"secret":"oops"},
        ):
            response=self.admin.request(path,"PUT",payload)
            self.assertEqual(response["status"],400,response)
            self.assertEqual(response["body"]["error"],"invalid_booking_rules")
        first=self.admin.request(path,"PUT",self.payload())
        self.assertEqual(first["status"],200,first)
        collision=self.admin.request(path,"PUT",self.payload())
        self.assertEqual(collision["status"],409,collision)
        self.assertEqual(collision["body"]["error"],"stale_booking_rules")
        self.assertEqual(self.admin.request(path)["body"]["version"],1)
        with patch.object(app,"SITE_ROLE","player"):
            self.assertEqual(self.admin.request(path)["status"],404)

    def test_buffer_notice_and_horizon_rules(self):
        default=self.admin.request(self.base+"/rules")["body"]
        self.assertEqual((default["buffer_minutes"],default["max_days_ahead"],
                          default["min_notice_minutes"]),(0,60,0))
        booked=self.admin.request(self.base+"/bookings","POST",{
            "professional_id":self.pid,"service_id":self.service["id"],
            "mode":"presencial","date":self.day,"start":"09:00",
            "customer_name":"Buffer test"
        })
        self.assertEqual(booked["status"],201,booked)
        starts=[s["start"] for s in self.day_slots()["body"]["slots"]]
        self.assertIn("10:30",starts)
        save=self.admin.request(self.base+"/rules","PUT",{
            **self.payload(start=15,hold=15),"buffer_minutes":15,
            "max_days_ahead":30,"min_notice_minutes":60})
        self.assertEqual(save["status"],200,save)
        self.assertEqual(save["body"]["buffer_minutes"],15)
        result=self.day_slots()["body"]
        starts=[s["start"] for s in result["slots"]]
        self.assertNotIn("10:30",starts)
        self.assertIn("10:45",starts)
        self.assertEqual(result["buffer_minutes"],15)
        tight=self.admin.request(self.base+"/bookings","POST",{
            "professional_id":self.pid,"service_id":self.service["id"],
            "mode":"presencial","date":self.day,"start":"10:30",
            "customer_name":"Too close"
        })
        self.assertIn(tight["status"],(400,409),tight)
        self.assertEqual(tight["body"]["error"],"booking_overlap")
        # A equipa pode ignorar a folga com «fora do horário aberto».
        forced=self.admin.request(self.base+"/bookings","POST",{
            "professional_id":self.pid,"service_id":self.service["id"],
            "mode":"presencial","date":self.day,"start":"10:30",
            "customer_name":"Forced","outside_hours":True
        })
        self.assertEqual(forced["status"],201,forced)
        public_catalog=self.guest.request(self.public+"/catalog")["body"]
        today=datetime.now(ZoneInfo("Europe/Lisbon")).date()
        self.assertEqual(public_catalog["last_bookable_date"],(today+timedelta(days=30)).isoformat())
        far=self.admin.request(self.base+"/bookings","POST",{
            "professional_id":self.pid,"service_id":self.service["id"],
            "mode":"presencial","date":(today+timedelta(days=40)).isoformat(),"start":"10:00",
            "customer_name":"Far","outside_hours":True
        })
        self.assertEqual(far["body"]["error"],"outside_booking_window")
        for bad in ({"buffer_minutes":7},{"max_days_ahead":365},{"min_notice_minutes":True}):
            response=self.admin.request(self.base+"/rules","PUT",{**self.payload(version=1),**bad})
            self.assertEqual(response["status"],400,response)

    def test_min_notice_hides_and_rejects_close_slots(self):
        from appointments_availability_v2 import _slots_on_day
        from datetime import date, timezone
        day=date(2030,1,8)
        now=datetime(2030,1,8,8,0,tzinfo=timezone.utc)  # 08:00 em Lisboa (inverno)
        periods=[{"start_minute":9*60,"end_minute":12*60}]
        all_slots=[s["start"] for s in _slots_on_day(day,60,periods,[],[],now)]
        self.assertEqual(all_slots[0],"09:00")
        later=[s["start"] for s in _slots_on_day(day,60,periods,[],[],now,(),15,0,120)]
        self.assertEqual(later[0],"10:00")
        wide=[{"start_minute":9*60,"end_minute":13*60}]
        buffered=[s["start"] for s in _slots_on_day(day,60,wide,[],
                  [{"start_minute":10*60,"end_minute":11*60}],now,(),15,15,0)]
        self.assertNotIn("09:00",buffered)
        self.assertNotIn("11:00",buffered)
        self.assertEqual(buffered[0],"11:15")

if __name__=="__main__":
    unittest.main()
