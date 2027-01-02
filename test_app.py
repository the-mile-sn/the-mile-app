import base64
import io
import json
import os
import tempfile
import unittest
from unittest.mock import patch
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
    def upload(self,uid,pdf=PDF):
        return self.admin.request('/api/documents?player='+uid+'&folder=nutrition&title=Plan.pdf','POST',pdf)
    def test_v2_followup_details_and_birthday_do_not_change_access(self):
        created=self.admin.request('/api/v2/athletes','POST',{'name':'Jogadora Perfil','username':'perfiltest','password':'password-secure-123','sex':'F','weight_kg':70})
        self.assertEqual(created['status'],201,created)
        aid=created['body']['athlete']['id']
        base='/api/v2/athletes/'+aid+'/profile'
        initial=self.admin.request(base)
        self.assertEqual(initial['status'],200,initial)
        self.assertIsNone(initial['body']['details']['followup_plan'])
        self.assertIsNone(initial['body']['details']['followup_renewal_date'])
        self.assertIsNone(initial['body']['details']['birth_date'])
        payload={'name':'Jogadora Perfil','weight_kg':70,'height_cm':None,'profile_notes':'','sex':'F','followup_plan':'Elite','followup_renewal_date':'2027-05-20','birth_date':'2001-11-01'}
        saved=self.admin.request(base,'PUT',payload)
        self.assertEqual(saved['status'],200,saved)
        details=self.admin.request(base)['body']['details']
        self.assertEqual(details['followup_plan'],'Elite')
        self.assertEqual(details['followup_renewal_date'],'2027-05-20')
        self.assertEqual(details['birth_date'],'2001-11-01')
        with app.connect() as c:
            user=c.execute("SELECT u.renewal_date,u.access_until,u.birth_date FROM users u JOIN v2_player_links l ON l.user_id=u.id WHERE l.athlete_id=?",(aid,)).fetchone()
            self.assertIsNone(user['renewal_date'])
            self.assertIsNone(user['access_until'])
            self.assertEqual(user['birth_date'],'2001-11-01')
        # Legacy saves must not erase follow-up data.
        legacy=self.admin.request(base,'PUT',{'name':'Jogadora Perfil','weight_kg':70,'height_cm':None,'profile_notes':'','sex':'F'})
        self.assertEqual(legacy['status'],200,legacy)
        self.assertEqual(self.admin.request(base)['body']['details']['followup_plan'],'Elite')
        invalid=self.admin.request(base,'PUT',{**payload,'followup_plan':'Basic'})
        self.assertEqual(invalid['status'],400)
        self.assertEqual(self.admin.request(base)['body']['details']['followup_plan'],'Elite')
        invalid_date=self.admin.request(base,'PUT',{**payload,'followup_renewal_date':'2027-02-30'})
        self.assertEqual(invalid_date['status'],400)
        self.assertEqual(self.admin.request(base)['body']['details']['followup_renewal_date'],'2027-05-20')
        self.assertEqual(Client().request(base)['status'],401)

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
        # Os links de ativação são hoje só para administradores.
        created=self.admin.request('/api/admins','POST',{'name':'Outra Admin','email':'outra@example.com'})
        self.assertEqual(created['status'],201,created)
        uid=self.admin.request('/api/admins')['body']['admins']
        uid=next(a['id'] for a in uid if a['email']=='outra@example.com')
        first=Client();self.assertEqual(first.activate(created['body']['activation_url'])['status'],200)
        link=self.admin.request('/api/admins/'+uid+'/activation','POST',{})['body']['activation_url']
        new=Client();self.assertEqual(new.activate(link)['status'],200)
        self.assertEqual(first.request('/api/admins')['status'],401)
        self.assertEqual(Client().activate(link)['status'],400)
    def test_expired_activation_and_rate_limit(self):
        r=self.admin.request('/api/admins','POST',{'name':'Outra Admin','email':'outra@example.com'})
        with app.connect() as c:c.execute('UPDATE activations SET expires=0')
        self.assertEqual(Client().activate(r['body']['activation_url'])['status'],400)
        client=Client()
        for i in range(10):self.assertEqual(client.request('/api/login','POST',{'email':'unknown@example.com','password':'invalid-password'})['status'],401)
        self.assertEqual(client.request('/api/login','POST',{'email':'unknown@example.com','password':'invalid-password'})['status'],429)
    def test_admin_light_theme_css_is_served_and_not_exposed_on_player_site(self):
        # A CSS file linked from the admin HTML must be reachable at its exact URL.
        with patch.object(app, 'SITE_ROLE', 'admin'):
            page = Client().request('/')
            self.assertEqual(page['status'], 200)
            self.assertRegex(page['body'], rb'/admin-light-theme\.css\?v=\d+')
            response = Client().request('/admin-light-theme.css?v=1')
            self.assertEqual(response['status'], 200)
            self.assertEqual(response['headers']['Content-Type'], 'text/css')
            self.assertIn(b'html[data-admin-theme="light"]', response['body'])
            self.assertIn(b'.tm-appearance-choices', response['body'])
        with patch.object(app, 'SITE_ROLE', 'player'):
            self.assertEqual(Client().request('/admin-light-theme.css?v=1')['status'], 404)

    def test_no_data_files_served_and_session_security_headers(self):
        self.assertEqual(Client().request('/data/mile.sqlite3')['status'],404)
        self.assertEqual(Client().request('/logo.png')['status'],200)
        r=self.admin.request('/api/me')
        self.assertEqual(r['headers']['Cache-Control'],'no-store')
        self.assertEqual(r['headers']['X-Frame-Options'],'DENY')

if __name__=='__main__':unittest.main()
