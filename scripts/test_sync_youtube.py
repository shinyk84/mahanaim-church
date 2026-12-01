import contextlib
import importlib.util
import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('sync_youtube', Path(__file__).with_name('sync_youtube.py'))
sync = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sync)


def video(vid, **extra):
    return dict(id=vid, date='2026-11-27', cat='dawn', title='같은 설교', preacher='목사',
                shortChecked=True, liveChecked=True, embedChecked=True, **extra)


class EmbedSyncTest(unittest.TestCase):
    def run_sync(self, videos, statuses):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'pulpit.json'
            path.write_text(json.dumps(videos), encoding='utf-8')
            with patch.object(sync, 'OUT', Path(folder)), patch.object(sync, 'from_rss', return_value=[]), \
                 patch.object(sync, 'from_tabs', return_value=[]), patch.object(sync, 'embeddable', side_effect=lambda vid: statuses[vid]), \
                 contextlib.redirect_stdout(io.StringIO()):
                sync.sync('pulpit')
            return {v['id']: v for v in json.loads(path.read_text(encoding='utf-8'))}

    def test_restored_original_and_matching_recording(self):
        result = self.run_sync([video('restored', noembed=True), video('blocked', noembed=True), video('recording')],
                               {'restored': True, 'blocked': False, 'recording': True})
        self.assertNotIn('noembed', result['restored'])
        self.assertIn(result['blocked']['playbackId'], ['restored', 'recording'])
        self.assertIn('embedCheckedAt', result['restored'])

    def test_new_restriction_does_not_keep_playing_stale_alternative(self):
        result = self.run_sync([video('blocked', noembed=True, playbackId='recording'), video('recording')],
                               {'blocked': False, 'recording': False})
        self.assertNotIn('playbackId', result['blocked'])
        self.assertTrue(result['recording']['noembed'])

    def test_different_message_and_hidden_recording_are_never_substituted(self):
        different = video('different'); different['title'] = '다른 설교'
        result = self.run_sync([video('blocked', noembed=True), different, video('hidden', hidden=True)],
                               {'blocked': False, 'different': True, 'hidden': True})
        self.assertNotIn('playbackId', result['blocked'])

    def test_unknown_status_preserves_previous_restriction(self):
        result = self.run_sync([video('blocked', noembed=True)], {'blocked': None})
        self.assertTrue(result['blocked']['noembed'])
        self.assertNotIn('embedCheckedAt', result['blocked'])


if __name__ == '__main__':
    unittest.main()
