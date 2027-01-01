import base64
import io
import json
import os
import tempfile
import unittest
from urllib.parse import urlparse, parse_qs

temp = tempfile.TemporaryDirectory()
os.environ['MILE_DATA_DIR'] = temp.name
import app

PDF = b'%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n'

class Client:
    def __init__(self):
        self.cookie=''
        self.csrf=''
    def request(self,path,method='GET',body=None,csrf=True,origin=None):
        parsed=urlparse(path)
        blob=body if isinstance(body,bytes) else json.dumps(body or {}).encode()
        env={'REQUEST_METHOD':method,'PATH_INFO':parsed.path,'QUERY_STRING':parsed.query,'wsgi.input':io.BytesIO(blob),'CONTENT_LENGTH':str(len(blob)), 'HTTP_COOKIE':self.cookie,'REMOTE_ADDR':'127.0.0.1'}
        if csrf:env['HTTP_X_CSRF_TOKEN']=self.csrf
        if origin:env['HTTP_ORIGIN']=origin
        result={}
        def start(status,headers):
            result['status']=int(status.split()[0]);result['headers']=dict(headers)
        out=b''.join(app.application(env,start))
        if 'Set-Cookie' in result['headers']:self.cookie=result['headers']['Set-Cookie'].split(';')[0]
        result['body']=json.loads(out) if result['headers']['Content-Type'].startswith('application/json') else out
        if path=='/api/me' and result['status']==200:self.csrf=result['body']['csrf'] or ''
        return result
    def activate(self,link):
        token=parse_qs(urlparse(link).query)['activate'][0]
        result=self.request('/api/activate','POST',{'token':token,'password':'private-password-123'})
        self.request('/api/me')
        return result

class PortalTest(unittest.TestCase):
    def setUp(self):
        for p in app.DATA.glob('pdfs/*'):p.unlink()
        db=app.DATA/'mile.sqlite3'
        db.unlink(missing_ok=True)
        app.initialize()
        self.admin=Client()
        with app.connect() as c:
            # Integration fixtures mirror the admin-owned published Planos tables.
            # These tables exist in the shared production database, but the
            # standalone player SQLite setup cannot create them itself.
            # Keep these mock tables strictly in the disposable test database.
            c.execute("""CREATE TABLE IF NOT EXISTS v2_food_plan_editor_publications (
                draft_id TEXT PRIMARY KEY, athlete_id TEXT NOT NULL,
                plan_type TEXT NOT NULL, snapshot_json TEXT NOT NULL,
                published_at INTEGER NOT NULL, state TEXT NOT NULL)""")
            c.execute("""CREATE TABLE IF NOT EXISTS v2_food_library (
                id TEXT PRIMARY KEY, display_name TEXT NOT NULL,
                variant TEXT NOT NULL, edible_fraction REAL NOT NULL,
                kcal REAL NOT NULL, protein_g REAL NOT NULL,
                carbs_g REAL NOT NULL, fat_g REAL NOT NULL,
                active INTEGER NOT NULL)""")
            uid=c.execute('SELECT id FROM users WHERE email=?',('filipesousa@themile.pt',)).fetchone()['id']
            self.link=app.activation(c,uid)
        self.assertEqual(self.admin.activate(self.link)['status'],200)
    def player(self,name,email):
        # Jogadores são criados com utilizador e palavra-passe (já não há links de ativação para jogadores).
        username=''.join(ch for ch in name.lower() if 'a'<=ch<='z')+'player'
        r=self.admin.request('/api/players','POST',{'name':name,'username':username,'password':'player-pass-12345',
            'birth_date':'2000-01-01','sex':'M','height':180,'weight':75,'plan_name':'Plano','renewal_date':'2027-06-30',
            'menus_enabled':True,'anthropometry_enabled':True,
            'photo':'data:image/png;base64,'+base64.b64encode(b'\x89PNG\r\n\x1a\n').decode()})
        self.assertEqual(r['status'],201,r)
        client=Client()
        self.assertEqual(client.request('/api/login','POST',{'identifier':username,'password':'player-pass-12345'})['status'],200)
        return client,r['body']['id']
    def second_admin(self):
        # Os links de ativação são hoje só para contas da equipa (administradores).
        with app.connect() as c:
            c.execute("INSERT INTO users(id,name,email,role,password,active) VALUES('admin-two','Outra Admin','outra@example.com','admin',NULL,1)")
            return app.activation(c,'admin-two')
    def upload(self,uid,pdf=PDF):
        return self.admin.request('/api/documents?player='+uid+'&folder=nutrition&title=Plan.pdf','POST',pdf)
    def test_admin_seed_and_no_shared_password(self):
        with app.connect() as c:
            rows=c.execute("SELECT email,password FROM users WHERE role='admin'").fetchall()
        self.assertEqual(len(rows),2)
        self.assertIsNone(next(r['password'] for r in rows if r['email']=='raquelgomes@themile.pt'))
    def test_cross_player_access_and_session_boundaries(self):
        p1,id1=self.player('One','one@example.com');p2,id2=self.player('Two','two@example.com')
        document=self.upload(id1)['body']['id']
        self.assertEqual(p1.request('/api/documents/'+document)['body'],PDF)
        self.assertEqual(p2.request('/api/documents/'+document)['status'],403)
        self.assertEqual(p2.request('/api/documents?player='+id1)['status'],403)
        self.assertEqual(Client().request('/api/documents/'+document)['status'],401)
        self.assertEqual(p1.request('/api/players')['status'],403)
        self.assertEqual(p1.request('/api/documents/'+document,'DELETE',{})['status'],403)
        self.assertEqual(p1.request('/api/documents?player='+id1+'&folder=other&title=x.pdf','POST',PDF)['status'],403)
        self.assertEqual(p2.request('/api/documents')['body']['documents'],[])
    def test_csrf_and_origin(self):
        self.assertEqual(self.admin.request('/api/players','POST',{'name':'X','email':'x@example.com'},csrf=False)['status'],403)
        self.assertEqual(self.admin.request('/api/players','POST',{},origin='https://evil.example')['status'],403)
    def test_replace_delete_and_pdf_validation(self):
        p,uid=self.player('One','one@example.com')
        self.assertEqual(self.upload(uid,b'not a PDF')['status'],400)
        did=self.upload(uid)['body']['id']
        updated=PDF+b'\n'
        self.assertEqual(self.admin.request('/api/documents/'+did,'PUT',updated)['status'],200)
        self.assertEqual(p.request('/api/documents/'+did)['body'],updated)
        self.assertEqual(self.admin.request('/api/documents/'+did,'DELETE',{})['status'],200)
        self.assertEqual(p.request('/api/documents/'+did)['status'],404)
    def test_deactivation_revokes_session(self):
        p,uid=self.player('One','one@example.com')
        self.assertEqual(self.admin.request('/api/players/'+uid+'/status','POST',{'active':False})['status'],200)
        self.assertEqual(p.request('/api/documents')['status'],401)
    def test_single_use_activation_and_password_reset(self):
        first=Client();self.assertEqual(first.activate(self.second_admin())['status'],200)
        link=self.admin.request('/api/admins/admin-two/activation','POST',{})['body']['activation_url']
        new=Client();self.assertEqual(new.activate(link)['status'],200)
        self.assertEqual(first.request('/api/admins')['status'],401)
        self.assertEqual(Client().activate(link)['status'],400)
    def test_expired_activation_and_rate_limit(self):
        link=self.second_admin()
        with app.connect() as c:c.execute('UPDATE activations SET expires=0')
        self.assertEqual(Client().activate(link)['status'],400)
        client=Client()
        for i in range(10):self.assertEqual(client.request('/api/login','POST',{'email':'unknown@example.com','password':'invalid-password'})['status'],401)
        self.assertEqual(client.request('/api/login','POST',{'email':'unknown@example.com','password':'invalid-password'})['status'],429)
    def test_player_session_is_persistent_and_renews_without_password(self):
        import time
        with app.connect() as c:
            c.execute(
                "INSERT INTO users(id,name,email,role,password,active,username) VALUES(?,?,?,?,?,?,?)",
                ('persistent-player', 'Persistent Player', 'persistent@example.com',
                 'player', app.password_hash('example-password-123'), 1, 'persistent')
            )
            c.commit()
        player = Client()
        login = player.request('/api/login', 'POST', {
            'identifier': 'persistent', 'password': 'example-password-123'
        })
        self.assertEqual(login['status'], 200)
        self.assertIn(f'Max-Age={app.PLAYER_SESSION_SECONDS}', login['headers']['Set-Cookie'])
        self.assertIn('HttpOnly', login['headers']['Set-Cookie'])
        self.assertIn('SameSite=Lax', login['headers']['Set-Cookie'])
        self.assertEqual(self.admin.request('/api/logout', 'POST', {})['status'], 200)
        admin_login = self.admin.request('/api/login', 'POST', {
            'identifier': 'filipesousa@themile.pt', 'password': 'private-password-123'
        })
        self.assertEqual(admin_login['status'], 200)
        self.assertIn('Max-Age=43200', admin_login['headers']['Set-Cookie'])
        self.admin.request('/api/me')
        first_cookie = player.cookie
        self.assertIsNotNone(player.request('/api/me')['body']['user'])
        self.assertEqual(player.cookie, first_cookie)
        with app.connect() as c:
            c.execute('UPDATE sessions SET expires=? WHERE token=?',
                      (int(time.time()) + app.PLAYER_SESSION_RENEW_WINDOW - 60,
                       app.digest(first_cookie.split('=', 1)[1])))
            c.commit()
        renewed = player.request('/api/me')
        self.assertEqual(renewed['status'], 200)
        self.assertIn(f'Max-Age={app.PLAYER_SESSION_SECONDS}', renewed['headers']['Set-Cookie'])
        self.assertNotEqual(player.cookie, first_cookie)
        old = Client()
        old.cookie = first_cookie
        self.assertIsNone(old.request('/api/me')['body']['user'])
        self.assertIsNotNone(player.request('/api/me')['body']['user'])
        self.assertEqual(player.request('/api/logout', 'POST', {})['status'], 200)
        self.assertIsNone(player.request('/api/me')['body']['user'])

    def test_no_data_files_served_and_session_security_headers(self):
        self.assertEqual(Client().request('/data/mile.sqlite3')['status'],404)
        self.assertEqual(Client().request('/logo.png')['status'],200)
        r=self.admin.request('/api/me')
        self.assertEqual(r['headers']['Cache-Control'],'no-store')
        self.assertEqual(r['headers']['X-Frame-Options'],'DENY')

if __name__=='__main__':unittest.main()
