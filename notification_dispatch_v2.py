"""Manual, bounded v2 push dispatch. No scheduler, retries or legacy writes."""
import hashlib
import json
import os
import base64
import time
from notification_activation_v2 import _endpoint

def confirmation_digest(rows):
    return hashlib.sha256(json.dumps(sorted(rows,key=lambda r:r['recipient_id']),sort_keys=True,ensure_ascii=False,
        separators=(",",":")).encode()).hexdigest()

def lock_manual(c):
    # PostgreSQL transaction lock serialises manual v2 submissions only.
    if hasattr(c,"conn"):
        c.execute("SELECT pg_advisory_xact_lock(?)",(184028731,))
    else:
        c.execute("UPDATE v2_manual_notifications SET id=id WHERE 1=0")

def pilot_recipients():
    return {x.strip() for x in os.environ.get("MILE_NOTIFICATIONS_TEST_RECIPIENT_IDS","").split(",") if x.strip()}

def allowed_recipients(c):
    allowed=pilot_recipients()
    if os.environ.get("MILE_NOTIFICATIONS_ALL_PLAYERS","")=="1":
        # Active, linked, non-archived players only. Chefs remain pilot-scoped.
        allowed.update(r["id"] for r in c.execute("""SELECT DISTINCT u.id FROM users u
            JOIN v2_player_links l ON l.user_id=u.id
            JOIN v2_athletes a ON a.id=l.athlete_id
            WHERE u.role='player' AND u.active=1 AND a.archived_at IS NULL""").fetchall())
    return allowed

def enabled():
    return (os.environ.get("MILE_NOTIFICATIONS_SEND")=="1"
            and (bool(pilot_recipients()) or os.environ.get("MILE_NOTIFICATIONS_ALL_PLAYERS","")=="1"))

def transport():
    from pywebpush import webpush, WebPushException
    from cryptography.hazmat.primitives import serialization
    from notification_vapid_check import check
    check(prefix="MILE_NOTIFICATIONS_VAPID")
    key=serialization.load_pem_private_key(base64.b64decode(
        os.environ["MILE_NOTIFICATIONS_VAPID_PRIVATE_KEY_B64"]),password=None)
    der=key.private_bytes(serialization.Encoding.DER,serialization.PrivateFormat.PKCS8,
                          serialization.NoEncryption())
    private=base64.urlsafe_b64encode(der).rstrip(b"=").decode("ascii")
    def send(sub,payload):
        try:
            _endpoint(sub["endpoint"])
            response=webpush(subscription_info={"endpoint":sub["endpoint"],
                "keys":{"p256dh":sub["p256dh"],"auth":sub["auth"]}},
                data=json.dumps(payload),vapid_private_key=private,
                vapid_claims={"sub":"mailto:themile.sn@gmail.com"},timeout=3,ttl=300)
            status=getattr(response,"status_code",0)
            return "accepted" if 200<=status<300 else "failed"
        except WebPushException as exc:
            status=getattr(getattr(exc,"response",None),"status_code",None)
            return "failed" if status and 400<=status<500 else "unknown"
        except Exception:
            return "unknown"
    return send

def dispatch(c,ids,send,*,deadline_seconds=8,public_copy_confirmed=False):
    """Only newly committed IDs. Claim each notification once; never retry.
    A crash or timeout leaves unknown/not_attempted, never a false success.
    """
    result={}
    deadline=time.monotonic()+deadline_seconds
    for nid in ids:
        if time.monotonic()>=deadline:
            result[nid]="not_attempted"
            continue
        row=c.execute("""SELECT n.recipient_id,n.language,n.kind,n.title,n.body FROM v2_manual_notifications n
            JOIN users u ON u.id=n.recipient_id
            WHERE n.id=? AND n.push_status='not_attempted' AND u.active=1""",(nid,)).fetchone()
        if not row:
            continue
        uid=row["recipient_id"]
        if uid not in allowed_recipients(c):
            continue
        claimed=c.execute("""UPDATE v2_manual_notifications SET push_status='unknown'
            WHERE id=? AND push_status='not_attempted'""",(nid,)).rowcount
        c.commit()
        if not claimed:
            continue
        subs=c.execute("""SELECT d.device_id,d.endpoint,d.p256dh,d.auth,d.session_token
            FROM v2_notification_devices d JOIN sessions s ON s.token=d.session_token AND s.user_id=d.user_id
            WHERE d.user_id=? AND s.expires>? ORDER BY d.device_id""",(uid,int(time.time()))).fetchall()
        payload={"version":2,"id":nid,"language":row["language"]}
        # Never expose custom or unreviewed text on the lock screen.
        if public_copy_confirmed is True and row["kind"] in ("game","weight","birthday","document","assessment","menu"):
            payload.update(kind=row["kind"],title=row["title"],body=row["body"])
        outcomes=[]
        for sub in subs:
            if time.monotonic()>=deadline:
                outcomes.append("unknown");break
            # Recheck device ownership immediately before contacting the gateway.
            current=c.execute("""SELECT 1 FROM v2_notification_devices d
                JOIN sessions s ON s.token=d.session_token AND s.user_id=d.user_id
                WHERE d.device_id=? AND d.user_id=? AND d.endpoint=? AND d.session_token=? AND s.expires>?""",
                (sub["device_id"],uid,sub["endpoint"],sub["session_token"],int(time.time()))).fetchone()
            if current:
                try: outcomes.append(send(sub,payload))
                except Exception: outcomes.append("unknown")
        status=("accepted" if "accepted" in outcomes else "unknown" if "unknown" in outcomes
                else "failed" if outcomes else "not_subscribed")
        c.execute("UPDATE v2_manual_notifications SET push_status=? WHERE id=?",(status,nid))
        c.commit()
        result[nid]=status
    return result
