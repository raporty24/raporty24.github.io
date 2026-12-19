/* Wczytywanie tabel: wklejka z Excela albo plik CSV, z przypisaniem kolumn do pól. */
(function () {
  "use strict";
  var MAX_WIERSZY = 200000, MAX_MB = 30;

  function bezOgonkow(s) {
    return String(s).toLowerCase().replace(/ł/g, "l").normalize("NFD").replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, " ").trim();
  }

  function esc(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function wykryjSeparator(tekst) {
    var linie = tekst.split(/\r?\n/).filter(function (l) { return l.trim(); }).slice(0, 20);
    var best = ";", wynik = -1;
    ["\t", ";", ",", "|"].forEach(function (sep) {
      var liczby = linie.map(function (l) { return podziel(l, sep).length; });
      if (!liczby.length || liczby[0] < 2) return;
      var zgodne = liczby.filter(function (n) { return n === liczby[0]; }).length;
      var ocena = zgodne * 100 + liczby[0];
      if (ocena > wynik) { wynik = ocena; best = sep; }
    });
    return best;
  }

  function podziel(linia, sep) {
    var out = [], pole = "", cyt = false;
    for (var i = 0; i < linia.length; i++) {
      var ch = linia[i];
      if (cyt) {
        if (ch === '"') { if (linia[i + 1] === '"') { pole += '"'; i++; } else cyt = false; }
        else pole += ch;
      } else if (ch === '"' && pole === "") cyt = true;
      else if (ch === sep) { out.push(pole); pole = ""; }
      else pole += ch;
    }
    out.push(pole);
    return out;
  }

  // Pełny parser CSV (pola w cudzysłowach mogą zawierać nowe linie).
  function parsuj(tekst) {
    tekst = tekst.replace(/^﻿/, "");
    var sep = wykryjSeparator(tekst);
    var wiersze = [], pole = "", w = [], cyt = false;
    for (var i = 0; i < tekst.length; i++) {
      var ch = tekst[i];
      if (cyt) {
        if (ch === '"') { if (tekst[i + 1] === '"') { pole += '"'; i++; } else cyt = false; }
        else pole += ch;
      } else if (ch === '"' && pole === "") cyt = true;
      else if (ch === sep) { w.push(pole); pole = ""; }
      else if (ch === "\n" || ch === "\r") {
        if (ch === "\r" && tekst[i + 1] === "\n") i++;
        w.push(pole); pole = "";
        if (w.some(function (x) { return x.trim() !== ""; })) wiersze.push(w);
        w = [];
        if (wiersze.length > MAX_WIERSZY + 1) break;
      } else pole += ch;
    }
    w.push(pole);
    if (w.some(function (x) { return x.trim() !== ""; })) wiersze.push(w);
    if (!wiersze.length) return { blad: "Plik jest pusty." };
    var nag = wiersze[0].map(function (h, j) { return h.trim() || "Kolumna " + (j + 1); });
    var dane = wiersze.slice(1);
    if (dane.length > MAX_WIERSZY) return { blad: "Za dużo wierszy. Limit to " + MAX_WIERSZY.toLocaleString("pl-PL") + "." };
    if (!dane.length) return { blad: "Pod nagłówkami nie ma danych." };
    return { naglowki: nag, wiersze: dane, separator: sep };
  }

  async function czytajPlik(plik) {
    if (plik.size > MAX_MB * 1024 * 1024) throw new Error("Plik ma ponad " + MAX_MB + " MB.");
    var buf = await plik.arrayBuffer();
    try { return new TextDecoder("utf-8", { fatal: true }).decode(buf); }
    catch (e) { return new TextDecoder("windows-1250").decode(buf); }
  }

  function dopasuj(naglowki, pole) {
    var nn = naglowki.map(bezOgonkow), syn = (pole.syn || []).concat([pole.n]).map(bezOgonkow);
    for (var a = 0; a < syn.length; a++) for (var i = 0; i < nn.length; i++) if (nn[i] === syn[a]) return i;
    for (a = 0; a < syn.length; a++) for (i = 0; i < nn.length; i++) if (syn[a].length > 2 && (" " + nn[i] + " ").indexOf(" " + syn[a] + " ") >= 0) return i;
    return -1;
  }

  /* Jedno miejsce na plik. cfg: {id, tytul, opis, wymagany, pola:[{k, n, w, syn, opis}], zmiana()} */
  function slot(el, cfg) {
    var stan = null, mapa = {};
    el.classList.add("slot");
    el.innerHTML =
      '<div class="slot-gl"><div><h3>' + esc(cfg.tytul) + (cfg.wymagany ? "" : ' <span class="slot-opc">opcjonalny</span>') + '</h3>' +
      '<p class="slot-opis">' + cfg.opis + '</p></div><span class="slot-stan">nie wczytano</span></div>' +
      '<div class="slot-wej"><button type="button" class="slot-btn" data-a="wklej">Wklej z Excela</button>' +
      '<label class="slot-btn">Wczytaj plik CSV<input type="file" accept=".csv,.txt,.tsv,text/csv,text/plain" hidden></label>' +
      '<button type="button" class="slot-btn slot-usun" data-a="usun" hidden>Usuń dane</button></div>' +
      '<div class="slot-wklej" hidden><textarea rows="5" placeholder="Zaznacz w Excelu tabelę razem z nagłówkami, skopiuj (Ctrl+C) i wklej tutaj (Ctrl+V)."></textarea>' +
      '<button type="button" class="slot-btn slot-uzyj">Użyj wklejonych danych</button></div>' +
      '<div class="slot-blad" hidden></div>' +
      '<div class="slot-mapa" hidden></div>' +
      '<div class="slot-podglad" hidden></div>' +
      '<p class="slot-pola">Potrzebne kolumny: ' + cfg.pola.map(function (p) { return p.w ? "<b>" + esc(p.n) + "</b>" : esc(p.n) + " (opcjonalnie)"; }).join(", ") + ".</p>";

    var $ = function (s) { return el.querySelector(s); };
    $('[data-a="wklej"]').onclick = function () { $(".slot-wklej").hidden = !$(".slot-wklej").hidden; if (!$(".slot-wklej").hidden) $("textarea").focus(); };
    $(".slot-uzyj").onclick = function () { ustawTekst($("textarea").value, "wklejone z Excela"); };
    $('input[type="file"]').onchange = async function (e) {
      var f = e.target.files[0]; if (!f) return;
      try { ustawTekst(await czytajPlik(f), f.name); } catch (er) { blad(er.message); }
      e.target.value = "";
    };
    $('[data-a="usun"]').onclick = function () { stan = null; rysuj(); cfg.zmiana && cfg.zmiana(); };
    el.addEventListener("dragover", function (e) { e.preventDefault(); el.classList.add("slot-nad"); });
    el.addEventListener("dragleave", function () { el.classList.remove("slot-nad"); });
    el.addEventListener("drop", async function (e) {
      e.preventDefault(); el.classList.remove("slot-nad");
      var f = e.dataTransfer.files[0]; if (!f) return;
      try { ustawTekst(await czytajPlik(f), f.name); } catch (er) { blad(er.message); }
    });

    function blad(t) { var b = $(".slot-blad"); b.textContent = t; b.hidden = !t; }

    function ustawTekst(tekst, zrodlo) {
      blad("");
      if (!tekst || !tekst.trim()) { blad("Nie ma czego wczytać."); return; }
      var p = parsuj(tekst);
      if (p.blad) { blad(p.blad); return; }
      if (p.naglowki.length < 2) { blad("Nie rozpoznano kolumn. Sprawdź, czy dane mają nagłówki i separator (średnik, przecinek albo tabulator)."); return; }
      stan = p; stan.zrodlo = zrodlo; mapa = {};
      var zajete = {};
      cfg.pola.forEach(function (pole) {
        var i = dopasuj(p.naglowki, pole);
        if (i >= 0 && !zajete[i]) { mapa[pole.k] = i; zajete[i] = 1; } else mapa[pole.k] = -1;
      });
      $(".slot-wklej").hidden = true;
      rysuj();
      cfg.zmiana && cfg.zmiana();
    }

    function rysuj() {
      var st = $(".slot-stan");
      $('[data-a="usun"]').hidden = !stan;
      if (!stan) {
        st.textContent = "nie wczytano"; st.className = "slot-stan";
        $(".slot-mapa").hidden = $(".slot-podglad").hidden = true;
        el.classList.remove("slot-ok", "slot-brak");
        return;
      }
      var brak = brakujace();
      st.textContent = stan.wiersze.length.toLocaleString("pl-PL") + " wierszy · " + stan.zrodlo;
      st.className = "slot-stan " + (brak.length ? "slot-stan-uw" : "slot-stan-ok");
      el.classList.toggle("slot-ok", !brak.length);
      el.classList.toggle("slot-brak", !!brak.length);
      var opcje = '<option value="-1">— brak —</option>' + stan.naglowki.map(function (h, i) { return '<option value="' + i + '">' + esc(h) + "</option>"; }).join("");
      var m = $(".slot-mapa");
      m.hidden = false;
      m.innerHTML = '<p class="slot-mapa-t">Przypisz kolumny z pliku do pól. Program odgadł je po nazwach, popraw, jeśli trzeba.</p>' +
        cfg.pola.map(function (pole) {
          var i = mapa[pole.k], przyk = i >= 0 ? przyklady(i) : "";
          return '<label class="slot-pole' + (pole.w && i < 0 ? " slot-pole-brak" : "") + '"><span>' + esc(pole.n) + (pole.w ? " *" : "") + "</span>" +
            '<select data-k="' + pole.k + '">' + opcje + "</select>" +
            '<small>' + (i >= 0 ? "np. " + esc(przyk) : (pole.w ? "wskaż kolumnę" : esc(pole.opis || "pole można pominąć"))) + "</small></label>";
        }).join("");
      m.querySelectorAll("select").forEach(function (s) {
        s.value = String(mapa[s.dataset.k]);
        s.onchange = function () { mapa[s.dataset.k] = +s.value; rysuj(); cfg.zmiana && cfg.zmiana(); };
      });
      var pg = $(".slot-podglad"), n = Math.min(4, stan.wiersze.length);
      pg.hidden = false;
      pg.innerHTML = '<div class="slot-tab"><table><thead><tr>' + stan.naglowki.map(function (h) { return "<th>" + esc(h) + "</th>"; }).join("") +
        "</tr></thead><tbody>" + stan.wiersze.slice(0, n).map(function (w) {
          return "<tr>" + stan.naglowki.map(function (_, j) { return "<td>" + esc(w[j]) + "</td>"; }).join("") + "</tr>";
        }).join("") + "</tbody></table></div>" +
        (stan.wiersze.length > n ? '<p class="slot-wiecej">Pierwsze ' + n + " z " + stan.wiersze.length.toLocaleString("pl-PL") + " wierszy.</p>" : "");
    }

    function przyklady(i) {
      var out = [];
      for (var r = 0; r < stan.wiersze.length && out.length < 2; r++) {
        var v = (stan.wiersze[r][i] || "").trim();
        if (v && out.indexOf(v) < 0) out.push(v.length > 28 ? v.slice(0, 27) + "…" : v);
      }
      return out.join(", ") || "(puste)";
    }

    function brakujace() {
      return cfg.pola.filter(function (p) { return p.w && !(mapa[p.k] >= 0); }).map(function (p) { return p.n; });
    }

    return {
      id: cfg.id,
      ustawTekst: ustawTekst,
      wczytany: function () { return !!stan; },
      brakujace: function () { return stan ? brakujace() : null; },
      dane: function () {
        if (!stan) return null;
        var pola = cfg.pola.filter(function (p) { return mapa[p.k] >= 0; });
        return stan.wiersze.map(function (w, r) {
          var o = { _nr: r + 2 };
          pola.forEach(function (p) { o[p.k] = (w[mapa[p.k]] || "").trim(); });
          return o;
        });
      },
      pola: function () { return cfg.pola.filter(function (p) { return mapa[p.k] >= 0; }).map(function (p) { return p.k; }); }
    };
  }

  window.PLIKI = { parsuj: parsuj, slot: slot, esc: esc };
})();
