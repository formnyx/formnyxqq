"""Offline CLI invariants. Run from repo root with python -m unittest discover -s tests."""
from contextlib import closing
import sqlite3
import tempfile
import unittest
from pathlib import Path
from uuid import uuid4
from tools.form_vault import initialize, sync


class Vault(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.path = Path(temp.name) / 'backup.sqlite'
        self.db = sqlite3.connect(self.path)
        self.addCleanup(self.db.close)
        self.state = dict(scope='responses', protocol=1, installationId='app',
                          orgId='org', head='0', epoch='a', floor='0')
        self.row = dict(id=str(uuid4()), orgId='org', fields={'q': 'Example'})
        self.acks = []
        self.events = []
        initialize(self.db, self.state)

    def call(self, route, **data):
        if route == 'state':
            return self.state
        if route == 'baseline':
            return dict(epoch='a', startHead='0', items=[self.row],
                        nextAfterId=self.row['id'], done=True)
        if route == 'changes':
            return {'epoch': 'a', 'from': data['after'], 'through': data['through'],
                    'items': self.events, 'next': data['through'], 'done': True}
        if route == 'ack':
            with closing(sqlite3.connect(self.path)) as independent:
                phase, seq = independent.execute('SELECT phase,seq FROM progress').fetchone()
                self.assertEqual((phase, str(seq)), ('complete', data['seq']))
            self.acks.append(seq)
            return dict(reportedAt='now', head=str(seq), seq=str(seq))
        self.fail(route)

    def test_committed_before_ack_and_deletion(self):
        sync(self.db, self.call)
        self.state['head'] = '1'
        self.events = [dict(seq='1', op='purge', id=self.row['id'])]
        sync(self.db, self.call)
        self.assertEqual(self.acks, [0, 1])
        self.assertEqual(self.db.execute('SELECT count(*) FROM records').fetchone()[0], 0)

    def test_gap_rolls_back_whole_page(self):
        sync(self.db, self.call)
        self.state['head'] = '2'
        self.events = [dict(seq=str(n), op='purge', id=self.row['id']) for n in (1, 3)]
        with self.assertRaises(ValueError):
            sync(self.db, self.call)
        self.assertEqual(self.acks, [0])
        self.assertEqual(self.db.execute('SELECT count(*) FROM records').fetchone()[0], 1)

    def test_wrong_scope_and_epoch(self):
        self.row['orgId'] = 'other'
        with self.assertRaises(ValueError):
            sync(self.db, self.call)
        self.state['epoch'] = 'b'
        with self.assertRaises(ValueError):
            sync(self.db, self.call)
        self.assertEqual(self.acks, [])
