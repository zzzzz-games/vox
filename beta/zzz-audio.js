/* ZZzzz audio module v1 : sortie son stable pour les jeux web (iPhone, Android, PC).
   Un seul AudioContext (latence "interactive"), une sortie commune (gain + limiteur),
   deblocage au premier geste (pointerdown, touchend, click, keydown : iOS veut touchend/click),
   reprise apres veille / retour d'onglet / interruption, decodage, normalisation du volume, lecture.
   Utilisation : <script src="zzz-audio.js"></script> puis
     ZZA.ctx()                       -> AudioContext (le cree, tente un resume)
     ZZA.out()                       -> noeud de sortie (a utiliser a la place de ctx.destination)
     ZZA.onReady(fn)                 -> fn() des que le son est debloque (une fois)
     ZZA.decode(dataUrl|ArrayBuffer) -> Promise<AudioBuffer>
     ZZA.norm(buffer, cible, max)    -> gain conseille pour que le pic atteigne "cible" (defaut 0.8, max 4)
     ZZA.play(buffer,{rate,gain,onend}) -> {stop()} ; onend appele une seule fois (fin, stop ou garde-fou)
     ZZA.state()                     -> 'running' | 'suspended' | 'interrupted' | 'none' */
(function (g) {
  'use strict';
  var AC = g.AudioContext || g.webkitAudioContext, ac = null, mst = null, unlocked = false, readyCbs = [], silent = false;
  function resume() { if (ac && ac.state !== 'running' && ac.state !== 'closed') { try { var p = ac.resume(); if (p && p.catch) p.catch(function () {}); } catch (x) {} } }
  function ctx() {
    if (!AC) return null;
    if (!ac) {
      try { ac = new AC({ latencyHint: 'interactive' }); } catch (x) { try { ac = new AC(); } catch (y) { ac = null; return null; } }
      try { ac.onstatechange = function () { if (ac.state === 'running') fire(); else if (unlocked && ac.state !== 'closed') resume(); }; } catch (x) {}
    }
    resume(); return ac;
  }
  function out() {
    var a = ctx(); if (!a) return null;
    if (mst && mst.a === a) return mst.n;
    var n = a.createGain(); n.gain.value = 0.95;
    try { var c = a.createDynamicsCompressor(); c.threshold.value = -8; c.knee.value = 8; c.ratio.value = 10; c.attack.value = 0.003; c.release.value = 0.2; n.connect(c); c.connect(a.destination); }
    catch (x) { n.connect(a.destination); }
    mst = { a: a, n: n }; return n;
  }
  function fire() { if (!unlocked) return; var l = readyCbs; readyCbs = []; l.forEach(function (f) { try { f(); } catch (x) {} }); }
  function gesture() {
    var a = ctx(); if (!a) return;
    if (!silent || a.state !== 'running') { silent = true; try { var b = a.createBuffer(1, 1, 22050), s = a.createBufferSource(); s.buffer = b; s.connect(a.destination); s.start(0); } catch (x) {} } // son vide pendant le geste : debloque la sortie iOS
    unlocked = true; if (a.state === 'running') fire(); else resume();
  }
  ['pointerdown', 'touchend', 'click', 'keydown'].forEach(function (n) { document.addEventListener(n, gesture, true); });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) resume(); });
  g.addEventListener('pageshow', resume);
  g.addEventListener('focus', resume);
  function decode(src) {
    return new Promise(function (res, rej) {
      var a = ctx(); if (!a) return rej(new Error('no audio'));
      var u;
      if (typeof src === 'string') {
        var i = src.indexOf(','); if (i < 0) return rej(new Error('bad data'));
        var bin = atob(src.slice(i + 1)); u = new Uint8Array(bin.length); for (var k = 0; k < bin.length; k++) u[k] = bin.charCodeAt(k); u = u.buffer;
      } else u = src;
      try { var p = a.decodeAudioData(u, res, rej); if (p && p.catch) p.catch(rej); } catch (x) { rej(x); }
    });
  }
  function norm(buf, target, max) {
    target = target || 0.8; max = max || 4; var pk = 0;
    for (var c = 0; c < buf.numberOfChannels; c++) { var d = buf.getChannelData(c); for (var i = 0; i < d.length; i++) { var q = d[i] < 0 ? -d[i] : d[i]; if (q > pk) pk = q; } }
    return pk > 0.003 ? Math.min(max, target / pk) : 1;
  }
  function play(buf, o) {
    o = o || {}; var a = ctx(), o2 = out(), done = false, wd = null, s = null;
    var end = function () { if (done) return; done = true; if (wd) clearTimeout(wd); try { if (s) s.onended = null; } catch (x) {} if (o.onend) { try { o.onend(); } catch (x) {} } };
    if (!a || !o2) { setTimeout(end, 0); return { stop: end }; }
    try {
      s = a.createBufferSource(); s.buffer = buf; s.playbackRate.value = o.rate || 1;
      var gn = a.createGain(); gn.gain.value = o.gain == null ? 1 : o.gain; s.connect(gn); gn.connect(o2);
      s.onended = end; s.start(0);
      wd = setTimeout(end, (buf.duration / (o.rate || 1) + 3) * 1000); // garde-fou si onended n'arrive jamais (iOS interrompu)
    } catch (x) { setTimeout(end, 0); return { stop: end }; }
    return { stop: function () { try { s.stop(); } catch (x) {} end(); } };
  }
  g.ZZA = { ctx: ctx, out: out, onReady: function (f) { if (ac && ac.state === 'running' && unlocked) { try { f(); } catch (x) {} } else readyCbs.push(f); }, decode: decode, norm: norm, play: play,
    state: function () { return ac ? ac.state : 'none'; }, version: 1 };
})(window);
