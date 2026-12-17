"""Tipo de cliente (acompanhamento/consulta) e ligação ao perfil de Consulta.

Por defeito todos são acompanhamento. Passar a Consulta liga (ou cria) o perfil
de Consulta; o acesso à app de um cliente de Consulta só é criado quando a
equipa o ativa, e perfis parecidos são apenas propostos."""
import pathlib
import sqlite3
import unittest

from test_app import Client, app
import consult_app_link_v2
import microcycles_v2


class ServiceModeSchemaTests(unittest.TestCase):
    def setUp(self):
        self.c = sqlite3.connect(":memory:")
        self.c.row_factory = sqlite3.Row
        microcycles_v2.initialize(self.c)

    def tearDown(self):
        self.c.close()

    def test_defaults_and_wellness_becomes_consulta(self):
        self.c.execute("INSERT INTO v2_athletes(id,name,created_at) VALUES('a','A',1)")
        self.c.execute("UPDATE v2_athletes SET service_mode='wellness' WHERE id='a'")
        self.c.execute("INSERT INTO v2_athletes(id,name,created_at) VALUES('b','B',1)")
        microcycles_v2.initialize(self.c)
        modes = dict(self.c.execute("SELECT id,service_mode FROM v2_athletes").fetchall())
        self.assertEqual(modes, {"a": "consulta", "b": "acompanhamento"})

    def test_normalization(self):
        self.assertEqual(microcycles_v2.normalize_service_mode("consulta"), "consulta")
        self.assertEqual(microcycles_v2.normalize_service_mode("wellness"), "consulta")
        for value in (None, "", "Consulta", "outro"):
            self.assertEqual(microcycles_v2.normalize_service_mode(value), "acompanhamento")


class AdminClientTypeTests(unittest.TestCase):
    def setUp(self):
        for p in app.DATA.glob('pdfs/*'): p.unlink()
        (app.DATA/'mile.sqlite3').unlink(missing_ok=True)
        app.initialize()
        self.admin = Client()
        with app.connect() as c:
            uid = c.execute('SELECT id FROM users WHERE email=?', ('filipesousa@themile.pt',)).fetchone()['id']
            link = app.activation(c, uid)
        self.assertEqual(self.admin.activate(link)['status'], 200)

    def athlete(self, name='Cliente Tipo', username='tipotest'):
        created = self.admin.request('/api/v2/athletes', 'POST', {'name': name, 'username': username, 'password': 'password-secure-123', 'sex': 'F', 'weight_kg': 64})
        self.assertEqual(created['status'], 201, created)
        return created['body']['athlete']['id']

    def test_switching_to_consulta_links_a_consult_profile_and_keeps_it(self):
        aid = self.athlete()
        base = '/api/v2/athletes/'+aid+'/profile'
        details = self.admin.request(base)['body']['details']
        self.assertEqual(details['service_mode'], 'acompanhamento')
        self.assertIsNone(details['consult_client_id'])
        core = {'name': 'Cliente Tipo', 'weight_kg': 64, 'height_cm': None, 'profile_notes': '', 'sex': 'F'}
        saved = self.admin.request(base, 'PUT', {**core, 'service_mode': 'consulta'})
        self.assertEqual(saved['status'], 200, saved)
        cid = saved['body']['athlete']['consult_client_id']
        self.assertTrue(cid)
        consult = self.admin.request('/api/v2/admin/consult-clients/'+cid)
        self.assertEqual(consult['status'], 200, consult)
        self.assertEqual(consult['body']['name'], 'Cliente Tipo')
        self.assertEqual(consult['body']['sex'], 'F')
        app_state = self.admin.request('/api/v2/admin/consult-clients/'+cid+'/app')['body']['app']
        self.assertEqual(app_state['athlete_id'], aid)
        self.assertEqual(app_state['service_mode'], 'consulta')
        self.assertFalse(app_state['access_active'])  # sem consulta agendada
        # Voltar a Acompanhamento mantém a ligação (histórico de consultas).
        back = self.admin.request(base, 'PUT', {**core, 'service_mode': 'acompanhamento'})
        self.assertEqual(back['body']['athlete']['consult_client_id'], cid)
        again = self.admin.request(base, 'PUT', {**core, 'service_mode': 'consulta'})
        self.assertEqual(again['body']['athlete']['consult_client_id'], cid)
        self.assertEqual(self.admin.request(base, 'PUT', {**core, 'service_mode': 'outro'})['status'], 400)
        # «wellness» antigo é aceite como consulta.
        self.assertEqual(self.admin.request(base, 'PUT', {**core, 'service_mode': 'wellness'})['body']['athlete']['service_mode'], 'consulta')

    def test_consult_client_gets_app_access_only_when_activated(self):
        created = self.admin.request('/api/v2/admin/consult-clients', 'POST', {'name': 'Joana Consulta', 'sex': 'F', 'birth_date': '1995-04-02', 'height_cm': 165})
        self.assertEqual(created['status'], 201, created)
        cid = created['body']['id']
        state = self.admin.request('/api/v2/admin/consult-clients/'+cid+'/app')['body']
        # Quem está em Clientes tem perfil logo (Planos, Avaliações…), mas sem acesso à app.
        profile_id = state['app']['athlete_id']
        self.assertTrue(profile_id)
        self.assertIsNone(state['app']['username'])
        bad = self.admin.request('/api/v2/admin/consult-clients/'+cid+'/app-access', 'POST', {'username': 'joanaconsulta', 'password': 'curta', 'weight_kg': 60})
        self.assertEqual(bad['status'], 400)
        made = self.admin.request('/api/v2/admin/consult-clients/'+cid+'/app-access', 'POST', {'username': 'joanaconsulta', 'password': 'password-secure-123', 'weight_kg': '60,5'})
        self.assertEqual(made['status'], 201, made)
        app_state = made['body']['app']
        self.assertEqual(app_state['athlete_id'], profile_id)  # o acesso usa o mesmo perfil, sem duplicar
        self.assertEqual(app_state['username'], 'joanaconsulta')
        self.assertEqual(app_state['service_mode'], 'consulta')
        with app.connect() as c:
            row = c.execute("SELECT a.service_mode,a.height_cm,a.weight_kg,u.birth_date,u.sex FROM v2_athletes a JOIN v2_player_links l ON l.athlete_id=a.id JOIN users u ON u.id=l.user_id WHERE a.id=?", (app_state['athlete_id'],)).fetchone()
        self.assertEqual((row['service_mode'], row['height_cm'], row['weight_kg'], row['birth_date'], row['sex']), ('consulta', 165, 60.5, '1995-04-02', 'F'))
        again = self.admin.request('/api/v2/admin/consult-clients/'+cid+'/app-access', 'POST', {'username': 'outronome', 'password': 'password-secure-123', 'weight_kg': 60})
        self.assertEqual(again['status'], 409)
        # Peso inicial nos dados pessoais: passa para o perfil da app ligado.
        prof = self.admin.request('/api/v2/admin/consult-clients/'+cid)['body']
        upd = self.admin.request('/api/v2/admin/consult-clients/'+cid, 'PUT', {'version': prof['version'], 'weight_kg': 62})
        self.assertEqual(upd['status'], 200, upd)
        with app.connect() as c:
            self.assertEqual(c.execute("SELECT weight_kg FROM v2_athletes WHERE id=?", (app_state['athlete_id'],)).fetchone()['weight_kg'], 62)

    def test_photo_without_app_account_is_kept_and_moves_to_account(self):
        import base64, io
        from PIL import Image
        buf = io.BytesIO(); Image.new("RGB", (40, 40), (200, 80, 120)).save(buf, format="PNG")
        photo = "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode()
        cid = self.admin.request('/api/v2/admin/consult-clients', 'POST', {'name': 'Foto Consulta', 'sex': 'F'})['body']['id']
        aid = self.admin.request('/api/v2/admin/consult-clients/'+cid+'/app')['body']['app']['athlete_id']
        base = '/api/v2/athletes/'+aid+'/profile'
        core = {'name': 'Foto Consulta', 'weight_kg': None, 'height_cm': None, 'profile_notes': '', 'sex': 'F'}
        saved = self.admin.request(base, 'PUT', {**core, 'photo': photo})
        self.assertEqual(saved['status'], 200, saved)
        self.assertTrue(self.admin.request(base)['body']['details']['has_photo'])
        self.assertEqual(self.admin.request('/api/v2/athletes/'+aid+'/photo')['status'], 200)
        overview = self.admin.request('/api/v2/admin/players-overview')['body']['players']
        self.assertTrue([p for p in overview if p['id'] == aid][0]['has_photo'])
        made = self.admin.request('/api/v2/admin/consult-clients/'+cid+'/app-access', 'POST', {'username': 'fotoconsulta', 'password': 'password-secure-123', 'weight_kg': 60})
        self.assertEqual(made['status'], 201, made)
        with app.connect() as c:
            self.assertIsNotNone(c.execute("SELECT u.photo FROM v2_player_links l JOIN users u ON u.id=l.user_id WHERE l.athlete_id=?", (aid,)).fetchone()['photo'])
            self.assertIsNone(c.execute("SELECT 1 FROM v2_athlete_photos WHERE athlete_id=?", (aid,)).fetchone())
        self.assertEqual(self.admin.request('/api/v2/athletes/'+aid+'/photo')['status'], 200)

    def test_app_access_uses_initial_weight_from_profile(self):
        created = self.admin.request('/api/v2/admin/consult-clients', 'POST', {'name': 'Rita Peso', 'sex': 'F', 'weight_kg': 58})
        self.assertEqual(created['status'], 201, created)
        cid = created['body']['id']
        made = self.admin.request('/api/v2/admin/consult-clients/'+cid+'/app-access', 'POST', {'username': 'ritapeso', 'password': 'password-secure-123'})
        self.assertEqual(made['status'], 201, made)
        with app.connect() as c:
            self.assertEqual(c.execute("SELECT weight_kg FROM v2_athletes WHERE id=?", (made['body']['app']['athlete_id'],)).fetchone()['weight_kg'], 58)

    def test_same_name_is_only_proposed_then_linked_on_request(self):
        aid = self.athlete('Rui Gonçalves', 'ruigoncalves')
        created = self.admin.request('/api/v2/admin/consult-clients', 'POST', {'name': 'rui goncalves'})
        cid = created['body']['id']
        state = self.admin.request('/api/v2/admin/consult-clients/'+cid+'/app')['body']
        self.assertIsNone(state['app']['athlete_id'])  # nada ligado automaticamente
        self.assertEqual([x['athlete_id'] for x in state['candidates']], [aid])
        linked = self.admin.request('/api/v2/admin/consult-clients/'+cid+'/app-link', 'POST', {'athlete_id': aid})
        self.assertEqual(linked['status'], 200, linked)
        self.assertEqual(linked['body']['app']['service_mode'], 'consulta')
        self.assertEqual(self.admin.request('/api/v2/athletes/'+aid+'/profile')['body']['details']['consult_client_id'], cid)
        other = self.admin.request('/api/v2/admin/consult-clients', 'POST', {'name': 'Rui Gonçalves'})['body']['id']
        self.assertEqual(self.admin.request('/api/v2/admin/consult-clients/'+other+'/app')['body']['candidates'], [])
        self.assertEqual(self.admin.request('/api/v2/admin/consult-clients/'+other+'/app-link', 'POST', {'athlete_id': aid})['status'], 409)

    def test_profiles_merge_and_backfill_only_for_real_clients(self):
        # Por confirmar: sem perfil até ser confirmada.
        with app.connect() as c:
            import consult_clients_v2
            pending = consult_clients_v2.create(c, {"name": "Marcação Agenda"}, "system", status="pending")
            c.commit()
        self.assertIsNone(self.admin.request('/api/v2/admin/consult-clients/'+pending+'/app')['body']['app']['athlete_id'])
        prof = self.admin.request('/api/v2/admin/consult-clients/'+pending)['body']
        ok = self.admin.request('/api/v2/admin/consult-clients/'+pending+'/confirm', 'POST', {'version': prof['version']})
        self.assertEqual(ok['status'], 200, ok)
        after = self.admin.request('/api/v2/admin/consult-clients/'+pending)['body']
        self.assertEqual(after['version'], ok['body']['version'])  # versão devolvida já conta com o perfil
        self.assertTrue(self.admin.request('/api/v2/admin/consult-clients/'+pending+'/app')['body']['app']['athlete_id'])
        # Juntar: se só a origem tem perfil, passa para o destino.
        with app.connect() as c:
            target = consult_clients_v2.create(c, {"name": "Destino Junta"}, "system", status="pending")
            c.commit()
        src_profile = self.admin.request('/api/v2/admin/consult-clients/'+pending+'/app')['body']['app']['athlete_id']
        moved = self.admin.request('/api/v2/admin/consult-clients/'+pending+'/merge', 'POST', {'target_id': target})
        self.assertEqual(moved['status'], 200, moved)
        self.assertEqual(self.admin.request('/api/v2/admin/consult-clients/'+target+'/app')['body']['app']['athlete_id'], src_profile)
        # Arranque: todas as confirmadas ganham perfil; as «por confirmar» não.
        with app.connect() as c:
            c.execute("UPDATE consult_clients SET athlete_id=NULL")
            consult_clients_v2.create(c, {"name": "Confirmada Nova"}, "system")
            consult_clients_v2.create(c, {"name": "Ainda Pendente"}, "system", status="pending")
            result = consult_app_link_v2.backfill_profiles(c)
            rows = {r['name']: r['athlete_id'] for r in c.execute("SELECT name,athlete_id FROM consult_clients WHERE merged_into IS NULL")}
        self.assertTrue(rows['Confirmada Nova'])
        self.assertIsNone(rows['Ainda Pendente'])
        self.assertGreaterEqual(result['created'], 1)

    def test_one_ficha_saves_consult_data_both_ways(self):
        """Ficha única: a ficha de Clientes guarda os dados da Consulta ligada e vice-versa."""
        created = self.admin.request('/api/v2/admin/consult-clients', 'POST', {'name': 'Ficha Unica', 'sex': 'F', 'height_cm': 160})
        self.assertEqual(created['status'], 201, created)
        cid = created['body']['id']
        aid = self.admin.request('/api/v2/admin/consult-clients/'+cid+'/app')['body']['app']['athlete_id']
        base = '/api/v2/athletes/'+aid+'/profile'
        # Sem login: o nascimento e o sexo vêm da ficha de Consulta.
        details = self.admin.request(base)['body']['details']
        self.assertEqual(details['consult_client_id'], cid)
        self.assertEqual(details['sex'], 'F')
        saved = self.admin.request(base, 'PUT', {'name': 'Ficha Unica', 'sex': 'F', 'weight_kg': 59, 'height_cm': 161, 'profile_notes': '',
            'birth_date': '1992-03-04', 'consult': {'email': 'ficha@example.pt', 'guardian_name': 'Mãe Ficha', 'phone': '910000000'}})
        self.assertEqual(saved['status'], 200, saved)
        client = self.admin.request('/api/v2/admin/consult-clients/'+cid)['body']
        self.assertEqual((client['email'], client['guardian_name'], client['phone']), ('ficha@example.pt', 'Mãe Ficha', '910000000'))
        self.assertEqual((client['birth_date'], client['height_cm'], client['weight_kg']), ('1992-03-04', 161, 59))
        self.assertEqual(self.admin.request(base)['body']['details']['birth_date'], '1992-03-04')
        # Email inválido: não grava nada.
        bad = self.admin.request(base, 'PUT', {'name': 'Ficha Unica', 'profile_notes': '', 'consult': {'email': 'nao-e-email'}})
        self.assertEqual(bad['status'], 400, bad)
        # A ficha de Consulta muda nome, sexo e altura: o perfil acompanha.
        upd = self.admin.request('/api/v2/admin/consult-clients/'+cid, 'PUT', {'version': client['version'], 'name': 'Ficha Unica Nova', 'height_cm': 162})
        self.assertEqual(upd['status'], 200, upd)
        with app.connect() as c:
            row = c.execute("SELECT name,height_cm FROM v2_athletes WHERE id=?", (aid,)).fetchone()
        self.assertEqual((row['name'], row['height_cm']), ('Ficha Unica Nova', 162))
        # Sem Consulta ligada: o nascimento continua a pedir login, como antes.
        other = self.athlete('Sem Consulta', 'semconsulta')
        with app.connect() as c:
            c.execute("DELETE FROM v2_player_links WHERE athlete_id=?", (other,)); c.commit()
        refused = self.admin.request('/api/v2/athletes/'+other+'/profile', 'PUT', {'name': 'Sem Consulta', 'profile_notes': '', 'birth_date': '1990-01-01'})
        self.assertEqual(refused['status'], 409, refused)

    def test_chef_cooks_for_one_person_and_can_switch(self):
        rui = self.athlete('Rui Chef', 'ruichef')
        ana = self.athlete('Ana Chef', 'anachef')
        made = self.admin.request('/api/v2/admin/chefs', 'POST', {'name': 'Chef Troca', 'username': 'cheftroca', 'password': 'password-secure-123', 'athlete_id': rui, 'language': 'pt'})
        self.assertEqual(made['status'], 201, made)
        chef = made['body']['chef']['id']
        swap = self.admin.request('/api/v2/admin/chefs/'+chef+'/athlete', 'PUT', {'athlete_id': ana})
        self.assertEqual(swap['status'], 200, swap)
        self.assertEqual(swap['body']['chef']['athlete_name'], 'Ana Chef')
        listed = [x for x in self.admin.request('/api/v2/admin/chefs')['body']['chefs'] if x['id'] == chef][0]
        self.assertEqual(listed['athlete_id'], ana)
        self.assertEqual(self.admin.request('/api/v2/admin/chefs/'+chef+'/athlete', 'PUT', {'athlete_id': 'nao-existe'})['status'], 404)
        self.assertEqual(self.admin.request('/api/v2/admin/chefs/'+chef+'/athlete', 'PUT', {})['status'], 400)
        # Só Acompanhamento: uma cliente de Consulta não pode receber um chef.
        consulta = self.athlete('Cliente Consulta Chef', 'consultachef')
        self.assertEqual(self.admin.request('/api/v2/athletes/'+consulta+'/profile', 'PUT', {'name': 'Cliente Consulta Chef', 'profile_notes': '', 'service_mode': 'consulta'})['status'], 200)
        self.assertEqual(self.admin.request('/api/v2/admin/chefs/'+chef+'/athlete', 'PUT', {'athlete_id': consulta})['status'], 409)
        refused = self.admin.request('/api/v2/admin/chefs', 'POST', {'name': 'Chef Consulta', 'username': 'chefconsulta', 'password': 'password-secure-123', 'athlete_id': consulta, 'language': 'pt'})
        self.assertEqual((refused['status'], refused['body'].get('error')), (409, 'athlete_not_acompanhamento'))

    def test_ui_contract(self):
        dashboard = pathlib.Path("static/admin-dashboard.js").read_text()
        consult = pathlib.Path("static/admin-consult-clients.js").read_text()
        self.assertNotIn("wellness", dashboard.lower())
        self.assertIn('el("h4","tm-player-permissions-title","Tipo de cliente")', dashboard)
        self.assertIn('[["acompanhamento","Acompanhamento"],["consulta","Consulta"]]', dashboard)
        self.assertIn("service_mode:mode", dashboard)
        self.assertIn("window.tmOpenPlayerProfile=", dashboard)
        self.assertIn('"Dar acesso à app"', consult)
        self.assertIn("/app-link", consult)
        self.assertIn("/app-access", consult)


if __name__ == '__main__':
    unittest.main()
