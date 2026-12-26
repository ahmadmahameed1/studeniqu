/* STUDENIQU voice input: Hebrew speech -> text for the existing plan chat.
   Uses the browser's Web Speech API (Chrome and Edge). No DOM access here: app.js owns the UI.
   The recognized text is never applied directly. app.js shows it to the student, who sends it
   to the chat, and the plan is saved only after "אישור ושמירה". */
(function (root) {
  'use strict';

  // Number words a recognizer may write instead of digits (feminine and masculine forms).
  var NUMBERS = {
    'אחת': 1, 'אחד': 1, 'שתיים': 2, 'שתים': 2, 'שתי': 2, 'שניים': 2, 'שנים': 2,
    'שלוש': 3, 'שלושה': 3, 'ארבע': 4, 'ארבעה': 4, 'חמש': 5, 'חמישה': 5,
    'שש': 6, 'שישה': 6, 'שבע': 7, 'שבעה': 7, 'שמונה': 8, 'תשע': 9, 'תשעה': 9,
    'עשר': 10, 'עשרה': 10
  };
  var NUM_WORDS = Object.keys(NUMBERS).sort(function (a, b) { return b.length - a.length; }).join('|');

  var B = '(^|[\\s"\'״׳.,!?])';   // word start (Hebrew letters are not \w, so \b does not work)
  var E = '(?=$|[\\s"\'״׳.,!?])'; // word end

  /*
   * Rewrites a spoken Hebrew request into the form the chat parser understands:
   * "מקסימום שלוש שעות ביום" -> "מקסימום 3 שעות ביום", "תוסיף שעתיים ביום חמישי" -> "תוסיף 2 שעות ביום חמישי".
   * Number words are turned into digits only before "שעה"/"שעות", so "יום שני" (Monday) stays a day.
   */
  function normalizeSpeech(text) {
    var t = String(text || '').replace(/\s+/g, ' ').trim();
    t = t.replace(/[.!?,]+$/, '');
    t = t.replace(new RegExp(B + 'חצי שעה' + E, 'g'), '$10.5 שעות');
    t = t.replace(new RegExp(B + 'שעתיים וחצי' + E, 'g'), '$12.5 שעות');
    t = t.replace(new RegExp(B + 'שעתיים' + E, 'g'), '$12 שעות');
    t = t.replace(new RegExp(B + 'שעה וחצי' + E, 'g'), '$11.5 שעות');
    t = t.replace(new RegExp(B + '(' + NUM_WORDS + ')( וחצי)? (שעות|שעה)' + E, 'g'), function (m, pre, word, half) {
      return pre + (NUMBERS[word] + (half ? 0.5 : 0)) + ' שעות';
    });
    t = t.replace(/(\d+(?:\.\d+)?) וחצי (שעות|שעה)/g, function (m, n) { return (Number(n) + 0.5) + ' שעות'; });
    // A lone "שעה" after add/max means one hour: "תוסיף שעה ביום ראשון".
    t = t.replace(new RegExp('(הוסף|תוסיף|להוסיף|מקסימום|עד|לכל היותר) שעה' + E, 'g'), '$1 1 שעות');
    return t;
  }

  var ERRORS = {
    'not-allowed': 'הגישה למיקרופון נחסמה. אפשרו מיקרופון לאתר (בסמל המנעול שליד הכתובת) ונסו שוב.',
    'service-not-allowed': 'הדפדפן לא מאפשר זיהוי דיבור באתר הזה. נסו ב-Chrome או ב-Edge.',
    'audio-capture': 'לא נמצא מיקרופון. בדקו שהוא מחובר ונסו שוב.',
    'no-speech': 'לא שמעתי דיבור. לחצו על המיקרופון ודברו מיד.',
    'network': 'זיהוי הדיבור צריך חיבור לאינטרנט. בדקו את החיבור ונסו שוב.',
    'language-not-supported': 'הדפדפן לא תומך בזיהוי דיבור בעברית. נסו ב-Chrome או ב-Edge.',
    'aborted': ''
  };

  function errorMessage(code) {
    return Object.prototype.hasOwnProperty.call(ERRORS, code) ? ERRORS[code] : 'זיהוי הדיבור נכשל. נסו שוב או הקלידו את הבקשה.';
  }

  function recognitionClass(win) {
    return (win && (win.SpeechRecognition || win.webkitSpeechRecognition)) || null;
  }

  function isSupported(win) { return !!recognitionClass(win); }

  /*
   * Wraps one SpeechRecognition session. handlers: onInterim(text), onFinal(normalized, raw),
   * onError(message), onState('listening' | 'idle'). Returns {start, stop, listening()}.
   */
  function createRecognizer(win, handlers) {
    var Rec = recognitionClass(win);
    if (!Rec) return null;
    var h = handlers || {};
    var rec = null, active = false, gotFinal = false, hadError = false;

    function setState(s) { active = s === 'listening'; if (h.onState) h.onState(s); }

    function start() {
      if (active) return;
      rec = new Rec();
      rec.lang = 'he-IL';
      rec.interimResults = true;
      rec.continuous = false;
      rec.maxAlternatives = 1;
      gotFinal = false;
      hadError = false;
      rec.onresult = function (e) {
        var interim = '', final = '';
        for (var i = e.resultIndex || 0; i < e.results.length; i++) {
          var r = e.results[i];
          if (r.isFinal) final += r[0].transcript; else interim += r[0].transcript;
        }
        if (final) {
          gotFinal = true;
          if (h.onFinal) h.onFinal(normalizeSpeech(final), final.trim());
        } else if (interim && h.onInterim) {
          h.onInterim(interim.trim());
        }
      };
      rec.onerror = function (e) {
        hadError = true;
        var msg = errorMessage(e && e.error);
        if (msg && h.onError) h.onError(msg);
      };
      rec.onend = function () {
        if (!gotFinal && !hadError && h.onInterim) h.onInterim('');
        setState('idle');
      };
      try {
        rec.start();
        setState('listening');
      } catch (err) {
        setState('idle');
        if (h.onError) h.onError(errorMessage(''));
      }
    }

    function stop() { if (rec && active) rec.stop(); }

    return { start: start, stop: stop, listening: function () { return active; } };
  }

  root.Studeniqu = root.Studeniqu || {};
  root.Studeniqu.voice = {
    normalizeSpeech: normalizeSpeech,
    errorMessage: errorMessage,
    isSupported: isSupported,
    createRecognizer: createRecognizer
  };
})(window);
