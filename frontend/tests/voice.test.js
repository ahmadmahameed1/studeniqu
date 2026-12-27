/* Tests for js/voice.js. Registers into window.STUDENIQU_EXTRA_TESTS, which planner.test.js runs and reports. */
(function () {
  'use strict';
  var V = window.Studeniqu.voice;
  var C = window.Studeniqu.chat;
  var P = window.Studeniqu.planner;
  var list = window.STUDENIQU_EXTRA_TESTS = window.STUDENIQU_EXTRA_TESTS || [];
  function test(name, fn) { list.push({ name: name, fn: fn }); }
  function eq(a, b, msg) {
    var sa = JSON.stringify(a), sb = JSON.stringify(b);
    if (sa !== sb) throw new Error((msg || '') + ' expected ' + sb + ' got ' + sa);
  }
  function ok(v, msg) { if (!v) throw new Error(msg || 'expected true'); }

  test('voice: number words become digits before hours', function () {
    eq(V.normalizeSpeech('מקסימום שלוש שעות ביום'), 'מקסימום 3 שעות ביום');
    eq(V.normalizeSpeech('תוסיף שעתיים ביום חמישי'), 'תוסיף 2 שעות ביום חמישי');
    eq(V.normalizeSpeech('הוסף ארבע וחצי שעות ביום ראשון'), 'הוסף 4.5 שעות ביום ראשון');
    eq(V.normalizeSpeech('הוסף שעה וחצי ביום שלישי'), 'הוסף 1.5 שעות ביום שלישי');
    eq(V.normalizeSpeech('הוסף חצי שעה ביום רביעי'), 'הוסף 0.5 שעות ביום רביעי');
    eq(V.normalizeSpeech('תוסיף שעה ביום ראשון'), 'תוסיף 1 שעות ביום ראשון');
    eq(V.normalizeSpeech('הוסף 2 וחצי שעות ביום חמישי'), 'הוסף 2.5 שעות ביום חמישי');
  });

  test('voice: day names and punctuation are kept safe', function () {
    eq(V.normalizeSpeech('בלי יום שני.'), 'בלי יום שני', '"שני" is Monday, not 2');
    eq(V.normalizeSpeech('  בלי   יום שישי!  '), 'בלי יום שישי');
    eq(V.normalizeSpeech('הוסף שתי שעות ביום שני'), 'הוסף 2 שעות ביום שני');
    eq(V.normalizeSpeech(''), '');
    eq(V.normalizeSpeech(null), '');
  });

  test('voice: normalized speech is understood by the chat', function () {
    var base = P.defaultOptions();
    var r1 = C.applyCommand(V.normalizeSpeech('מקסימום שלוש שעות ביום.'), base);
    ok(r1.ok, r1.reply); eq(r1.options.maxPerDay, 3);
    var r2 = C.applyCommand(V.normalizeSpeech('תוסיף שעתיים ביום חמישי'), base);
    ok(r2.ok, r2.reply); eq(r2.options.extraHours[4], 2);
    var r3 = C.applyCommand(V.normalizeSpeech('בלי יום שישי.'), base);
    ok(r3.ok, r3.reply); eq(r3.options.excludedDays, [5]);
    var r4 = C.applyCommand(V.normalizeSpeech('תוכנית יומית'), base);
    ok(r4.ok); eq(r4.options.mode, 'day');
    eq(base.maxPerDay, P.defaultOptions().maxPerDay, 'input options are not changed');
  });

  test('voice: error messages are in Hebrew and aborts are silent', function () {
    ok(/מיקרופון/.test(V.errorMessage('not-allowed')));
    ok(/לא שמעתי/.test(V.errorMessage('no-speech')));
    eq(V.errorMessage('aborted'), '');
    ok(V.errorMessage('something-new').length > 0, 'unknown codes get a general message');
  });

  // A stand-in for the browser's SpeechRecognition.
  function fakeWindow() {
    var made = [];
    function FakeRec() { made.push(this); this.started = false; }
    FakeRec.prototype.start = function () { this.started = true; };
    FakeRec.prototype.stop = function () { if (this.onend) this.onend(); };
    function results(list) {
      var r = list.map(function (x) { var a = [{ transcript: x.t }]; a.isFinal = x.final; return a; });
      return { resultIndex: 0, results: r };
    }
    return { win: { webkitSpeechRecognition: FakeRec }, made: made, results: results };
  }

  test('voice: support check', function () {
    eq(V.isSupported({}), false);
    eq(V.isSupported(null), false);
    eq(V.isSupported({ SpeechRecognition: function () {} }), true);
    eq(V.createRecognizer({}, {}), null);
  });

  test('voice: recognizer listens in Hebrew and returns normalized text', function () {
    var f = fakeWindow(), log = [];
    var r = V.createRecognizer(f.win, {
      onState: function (s) { log.push('state:' + s); },
      onInterim: function (t) { log.push('interim:' + t); },
      onFinal: function (t, raw) { log.push('final:' + t + '|' + raw); },
      onError: function (m) { log.push('error:' + m); }
    });
    r.start();
    var rec = f.made[0];
    eq(rec.lang, 'he-IL'); ok(rec.started); ok(r.listening());
    rec.onresult(f.results([{ t: 'מקסימום שלוש', final: false }]));
    rec.onresult(f.results([{ t: 'מקסימום שלוש שעות ביום.', final: true }]));
    rec.onend();
    eq(r.listening(), false);
    eq(log, ['state:listening', 'interim:מקסימום שלוש', 'final:מקסימום 3 שעות ביום|מקסימום שלוש שעות ביום.', 'state:idle']);
  });

  test('voice: errors stay visible after the session ends', function () {
    var f = fakeWindow(), log = [];
    var r = V.createRecognizer(f.win, {
      onInterim: function (t) { log.push('interim:' + t); },
      onError: function (m) { log.push('error'); }
    });
    r.start();
    f.made[0].onerror({ error: 'no-speech' });
    f.made[0].onend();
    eq(log, ['error'], 'the error is not cleared by an empty interim update');
    r.start();
    eq(f.made.length, 2, 'a new session can start after the error');
  });
})();
