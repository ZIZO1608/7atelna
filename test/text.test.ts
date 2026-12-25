import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cleanText, fold, safeFileName, saysNothing, songKey, splitTitle, stripNoise, titleFromFileName } from '../shared/text.ts';
import { findLink, youtubeIdOf } from '../server/music/links.ts';

test('spelling variants of the same Arabic title compare equal', () => {
  assert.equal(fold('أنا لَحَبيبي'), fold('انا لحبيبى'));
  assert.equal(fold('یلا'), fold('يلا'));
  assert.equal(fold('أغنية'), fold('اغنيه'));
  assert.equal(songKey('Beyoncé!', "Don't"), songKey('beyonce', 'dont'));
});

test('site noise goes, versions stay', () => {
  assert.equal(stripNoise('Tamally Maak (Official Video) [4K Remaster]'), 'Tamally Maak');
  assert.equal(stripNoise('يا ليل يا عين (فيديو كليب حصري) 2024'), 'يا ليل يا عين 2024');
  assert.equal(stripNoise('Habibi (Remix)'), 'Habibi (Remix)');
  assert.equal(stripNoise('Song | Official Music Video'), 'Song');
});

test('video titles split into artist and title', () => {
  assert.deepEqual(splitTitle('Rick Astley - Never Gonna Give You Up (Official Video) (4K Remaster)', 'Rick Astley'), {
    title: 'Never Gonna Give You Up',
    artist: 'Rick Astley',
  });
  assert.deepEqual(splitTitle('تملي معاك - عمرو دياب', 'عمرو دياب'), { title: 'تملي معاك', artist: 'عمرو دياب' });
  assert.deepEqual(splitTitle('Blinding Lights', 'The Weeknd - Topic'), { title: 'Blinding Lights', artist: 'The Weeknd' });
});

test('downloaded file names become readable titles', () => {
  assert.deepEqual(titleFromFileName('03 - amr_diab - tamally_maak (320 kbps) [y2mate.com].mp3'), { title: 'tamally maak', artist: 'amr diab' });
  assert.deepEqual(titleFromFileName('C:\\Music\\فيروز - نسم علينا الهوا.mp3'), { title: 'نسم علينا الهوا', artist: 'فيروز' });
  assert.deepEqual(titleFromFileName('Will.I.Am - Scream.m4a'), { title: 'Scream', artist: 'Will.I.Am' });
});

test('names that WhatsApp and recorders make up are not song titles', () => {
  const title = (file: string) => titleFromFileName(file).title;
  for (const empty of ['AUD-20261225-WA0001.mp3', 'PTT-20261225-WA0012.opus', 'WhatsApp Audio 2026-12-25 at 21.30.05.mp3', 'New Recording 12.m4a', 'track01.mp3', '0042.wav']) {
    assert.ok(saysNothing(title(empty)), empty);
  }
  for (const real of ['Music Sounds Better With You.mp3', 'Voice of the Heart.mp3', '1999 Prince.mp3', 'تملي معاك.mp3']) assert.ok(!saysNothing(title(real)), real);
});

test('file names are safe on Windows and keep Arabic', () => {
  assert.equal(safeFileName('AC/DC', 'What? "Yes": <no>', 'mp3'), 'AC DC - What Yes no.mp3');
  assert.equal(safeFileName('', 'CON', 'mp3'), 'CON_.mp3');
  assert.equal(safeFileName('فيروز', 'نسم علينا', 'mp3'), 'فيروز - نسم علينا.mp3');
  assert.equal(safeFileName('', '../../etc/passwd', 'mp3'), 'etc passwd.mp3');
});

test('typed text loses control characters, direction tricks and stacked accents', () => {
  assert.equal(cleanText('  hi\u202Eevil\u0000 \n there ', 50), 'hievil there');
  assert.equal(cleanText('a\u0301\u0301\u0301\u0301\u0301', 50), 'á\u0301\u0301'.normalize('NFC'));
  assert.equal(cleanText('👨‍👩‍👧 party', 50), '👨‍👩‍👧 party');
  assert.equal(cleanText('x'.repeat(500), 10), 'xxxxxxxxxx');
  assert.equal(cleanText({ toString: () => 'x' }, 10), '');
});

test('links are found inside pasted messages', () => {
  assert.equal(findLink('اسمع هي https://youtu.be/dQw4w9WgXcQ?si=abc 🔥')?.href, 'https://youtu.be/dQw4w9WgXcQ?si=abc');
  assert.equal(findLink('youtube.com/watch?v=dQw4w9WgXcQ')?.hostname, 'youtube.com');
  assert.equal(findLink('تملي معاك عمرو دياب'), null);
  assert.equal(findLink('http://user:pass@localhost:9000/x'), null);
  assert.equal(youtubeIdOf('https://music.youtube.com/watch?v=dQw4w9WgXcQ&list=x'), 'dQw4w9WgXcQ');
  assert.equal(youtubeIdOf('https://www.youtube.com/shorts/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(youtubeIdOf('https://notyoutube.com/watch?v=dQw4w9WgXcQ'), null);
});
