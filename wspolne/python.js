/* Python w przeglądarce (Pyodide + pandas). Dane nie opuszczają komputera. */
(function () {
  "use strict";
  var WERSJA = "314.0.8";
  var CDN = "https://cdn.jsdelivr.net/pyodide/v" + WERSJA + "/full/";
  var gotowy = null;

  function skrypt(src) {
    return new Promise(function (ok, blad) {
      var s = document.createElement("script");
      s.src = src;
      s.onload = ok;
      s.onerror = function () { blad(new Error("Nie udało się wczytać " + src)); };
      document.head.appendChild(s);
    });
  }

  function start(pliki, status) {
    if (gotowy) return gotowy;
    var t0 = performance.now();
    status = status || function () {};
    gotowy = (async function () {
      status("Przygotowuję prototyp…", 10);
      await skrypt(CDN + "pyodide.js");
      var py = await window.loadPyodide({ indexURL: CDN });
      status("Wczytuję obliczenia…", 55);
      await py.loadPackage(["pandas"]);
      status("Jeszcze chwila…", 90);
      for (var i = 0; i < pliki.length; i++) {
        var r = await fetch(pliki[i][1], { cache: "no-cache" });
        if (!r.ok) throw new Error("Brak pliku " + pliki[i][1]);
        py.FS.writeFile(pliki[i][0], await r.text());
      }
      py.runPython("import sys\nif '.' not in sys.path: sys.path.insert(0, '.')");
      status("Gotowe (" + ((performance.now() - t0) / 1000).toFixed(1) + " s)", 100);
      return py;
    })();
    return gotowy;
  }

  // Wywołuje funkcję modułu Pythona z danymi JSON; zwraca wynik i czas obliczeń.
  async function wywolaj(modul, funkcja, dane) {
    var py = await gotowy;
    await new Promise(function (r) { setTimeout(r, 30); }); // daj przeglądarce narysować komunikat
    py.globals.set("_wejscie", JSON.stringify(dane === undefined ? null : dane));
    var t0 = performance.now();
    var tekst = py.runPython(
      "import json, importlib, " + modul + "\n" +
      "json.dumps(" + modul + "." + funkcja + "(json.loads(_wejscie)), ensure_ascii=False)"
    );
    var czas = performance.now() - t0;
    return { wynik: JSON.parse(tekst), ms: czas };
  }

  // Zwraca fragment kodu źródłowego między znacznikami "# >>> KOD" i "# <<< KOD".
  async function kod(plik) {
    var py = await gotowy;
    var t = py.FS.readFile(plik, { encoding: "utf8" });
    var czesci = [], re = /# >>> KOD[^\n]*\n([\s\S]*?)# <<< KOD/g, m;
    while ((m = re.exec(t))) czesci.push(m[1].replace(/\s+$/, ""));
    return czesci.length ? czesci.join("\n\n\n") : t;
  }

  // Proste kolorowanie składni Pythona.
  function koloruj(kodTxt) {
    var esc = kodTxt.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    var tokeny = /("""[\s\S]*?"""|'[^'\n]*'|"[^"\n]*"|#[^\n]*|\b(?:def|return|for|in|if|elif|else|while|and|or|not|import|from|as|with|None|True|False|lambda|continue|break|class|try|except|yield|is)\b|\b\d+(?:\.\d+)?\b)/g;
    return esc.replace(tokeny, function (t) {
      if (t[0] === "#") return '<span class="k-kom">' + t + "</span>";
      if (t[0] === '"' || t[0] === "'") return '<span class="k-txt">' + t + "</span>";
      if (/^\d/.test(t)) return '<span class="k-licz">' + t + "</span>";
      return '<span class="k-sl">' + t + "</span>";
    });
  }

  window.PY = { start: start, wywolaj: wywolaj, kod: kod, koloruj: koloruj, WERSJA: WERSJA };
})();
