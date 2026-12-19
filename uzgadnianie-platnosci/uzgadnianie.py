"""Uzgadnianie wyciągu bankowego z fakturami sprzedaży."""
import datetime as dt
import random
import re
from difflib import SequenceMatcher
from itertools import combinations

import pandas as pd

import narzedzia as N

TOL = 0.01          # różnica kwot traktowana jako zgodność (1 grosz)
MIN_PODOB = 0.82    # od jakiego podobieństwa nazwa nadawcy = nazwa kontrahenta
MINUT_NA_PRZELEW = 1.5


# ----------------------------------------------------------------- odczyt plików

def _wczytaj(dane, od):
    przelewy, faktury, kontr = [], [], []
    for r in dane.get("wyciag") or []:
        d, k = N.data(r.get("data")), N.liczba(r.get("kwota"))
        if d is None:
            od.dodaj("Wyciąg", "brak daty albo nieczytelna data", r["_nr"]); continue
        if k is None:
            od.dodaj("Wyciąg", "brak kwoty albo nieczytelna kwota", r["_nr"]); continue
        przelewy.append(dict(nr=r["_nr"], data=d, kwota=round(k, 2), tytul=N.tekst(r.get("tytul")),
                             nadawca=N.tekst(r.get("nadawca")), rachunek=re.sub(r"\D", "", r.get("rachunek") or "")[-26:]))
    for r in dane.get("faktury") or []:
        numer, k = N.tekst(r.get("numer")), N.liczba(r.get("kwota"))
        if not numer:
            od.dodaj("Faktury", "brak numeru faktury", r["_nr"]); continue
        if k is None:
            od.dodaj("Faktury", "brak kwoty albo nieczytelna kwota", r["_nr"]); continue
        nazwa, nip = N.tekst(r.get("kontrahent")), N.nip(r.get("nip"))
        if not nazwa and not nip:
            od.dodaj("Faktury", "brak kontrahenta", r["_nr"]); continue
        d = N.data(r.get("data"))
        t = N.data(r.get("termin")) or (d + dt.timedelta(days=14) if d else None)
        faktury.append(dict(nr=r["_nr"], numer=numer, data=d, termin=t, kwota=round(k, 2), nazwa=nazwa, nip=nip))
    for r in dane.get("kontrahenci") or []:
        nazwa, nip = N.tekst(r.get("nazwa")), N.nip(r.get("nip"))
        if not nazwa and not nip:
            od.dodaj("Kontrahenci", "brak nazwy i NIP-u", r["_nr"]); continue
        kontr.append(dict(nazwa=nazwa, nip=nip, rachunek=re.sub(r"\D", "", r.get("rachunek") or "")[-26:]))
    return przelewy, faktury, kontr


# >>> KOD: rozpoznanie kontrahenta i numerów faktur

class Kontrahenci:
    """Kartoteka kontrahentów: szukanie po rachunku, NIP-ie i nazwie."""

    def __init__(self):
        self.lista, self.po_nip, self.po_nazwie, self.po_rachunku = [], {}, {}, {}

    def dodaj(self, nazwa, nip="", rachunek=""):
        n = N.nazwa(nazwa)
        idx = self.po_nip.get(nip) if nip else None
        if idx is None and n:
            idx = self.po_nazwie.get(n)
        if idx is None:
            idx = len(self.lista)
            self.lista.append(dict(nazwa=nazwa or nip, nip=nip, zwarta=n.replace(" ", "")))
        k = self.lista[idx]
        if nip and not k["nip"]:
            k["nip"] = nip
        if nip:
            self.po_nip[nip] = idx
        if n:
            self.po_nazwie.setdefault(n, idx)
        if len(rachunek) >= 20:
            self.po_rachunku[rachunek] = idx
        return idx

    def rozpoznaj(self, przelew):
        """Kto zapłacił? Najpierw rachunek, potem NIP w tytule, na końcu nazwa nadawcy."""
        if przelew["rachunek"] in self.po_rachunku:
            return self.po_rachunku[przelew["rachunek"]], "numer rachunku"
        for ciag in re.findall(r"\d[\d -]{8,14}\d", przelew["tytul"] + " " + przelew["nadawca"]):
            c = re.sub(r"\D", "", ciag)
            if len(c) == 10 and N.nip_poprawny(c) and c in self.po_nip:
                return self.po_nip[c], "NIP w tytule"
        n = N.nazwa(przelew["nadawca"])
        if not n:
            return None, ""
        if n in self.po_nazwie:
            return self.po_nazwie[n], "nazwa nadawcy"
        zw, best, wynik = n.replace(" ", ""), None, 0.0
        for i, k in enumerate(self.lista):
            if not k["zwarta"]:
                continue
            if len(k["zwarta"]) >= 5 and (k["zwarta"] in zw or zw in k["zwarta"]):
                s = 0.95
            else:
                s = SequenceMatcher(None, zw, k["zwarta"]).ratio()
            if s > wynik:
                best, wynik = i, s
        if wynik >= MIN_PODOB:
            return best, f"podobna nazwa nadawcy (zgodność {wynik:.0%})"
        return None, ""


_ZNAKI_JAK_CYFRY = str.maketrans({"O": "0", "o": "0", "Q": "0", "I": "1", "l": "1", "L": "1", "|": "1"})


def liczby_w_tekscie(tekst):
    """Ciągi cyfr z tytułu przelewu. Poprawia literówki typu '1o3' -> '103'."""
    wynik = []
    for slowo in re.findall(r"[0-9A-Za-z|]+", tekst):
        if re.search(r"\d", slowo) and re.fullmatch(r"[0-9OoQIlL|]+", slowo):
            slowo = slowo.translate(_ZNAKI_JAK_CYFRY)
        wynik += [int(g) for g in re.findall(r"\d+", slowo) if len(g) <= 8]
    return wynik


def rozbierz_numer(numer):
    """'FV/0118/11/2026' -> (118, 11). Rok jest pomijany, miesiąc może nie wystąpić."""
    grupy = [int(g) for g in re.findall(r"\d+", numer)]
    bez_roku = [g for g in grupy if not 1990 <= g <= 2100] or grupy
    if not bez_roku:
        return None, None
    if len(bez_roku) >= 2:
        a, b = bez_roku[0], bez_roku[1]
        if a <= 12 < b:
            return b, a
        return a, (b if b <= 12 else None)
    return bez_roku[0], None


def faktury_z_tytulu(przelew, indeks, faktury, platnik):
    """Faktury, których numery są w tytule przelewu (z uwzględnieniem miesiąca, gdy jest)."""
    liczby = liczby_w_tekscie(przelew["tytul"])
    kwota_calk = int(abs(przelew["kwota"]))
    trafione, zuzyte = [], set()
    for i, l in enumerate(liczby):
        if i in zuzyte or l == kwota_calk or l == 0:
            continue
        kandydaci = indeks.get(l, [])
        if not kandydaci:
            continue
        ocenione = []
        for f in kandydaci:
            ocena = 1
            mies = faktury[f]["mies"]
            if mies is not None and mies in liczby[i + 1:i + 3]:
                ocena += 2
            if platnik is not None and faktury[f]["klient"] == platnik:
                ocena += 3
            if faktury[f]["otwarte"] > TOL:
                ocena += 1
            ocenione.append((ocena, f))
        najlepsza = max(o for o, _ in ocenione)
        if platnik is not None and najlepsza < 4:
            continue  # numer pasuje tylko do faktur innego kontrahenta
        wybrane = [f for o, f in ocenione if o == najlepsza]
        trafione += wybrane
        mies = faktury[wybrane[0]]["mies"]
        for j in (i + 1, i + 2):  # miesiąc z numeru nie jest numerem innej faktury
            if j < len(liczby) and liczby[j] == mies:
                zuzyte.add(j)
                break
    return list(dict.fromkeys(trafione))

# <<< KOD


# >>> KOD: parowanie przelewów z fakturami

def uzgodnij(przelewy, faktury, kartoteka):
    """Dwa przejścia: najpierw pary pewne, potem propozycje do sprawdzenia."""
    indeks = {}
    for i, f in enumerate(faktury):
        if f["seq"] is not None:
            indeks.setdefault(f["seq"], []).append(i)
    otwarte_klienta = {}
    for i, f in enumerate(faktury):
        otwarte_klienta.setdefault(f["klient"], []).append(i)
    for lista in otwarte_klienta.values():
        lista.sort(key=lambda i: (faktury[i]["data"] or dt.date.min, faktury[i]["numer"]))

    def otwarte(klient):
        return [i for i in otwarte_klienta.get(klient, []) if faktury[i]["otwarte"] > TOL]

    def rozlicz(p, lista, status, powod):
        reszta = p["kwota"]
        for i in lista:
            ile = min(reszta, faktury[i]["otwarte"])
            if ile <= 0:
                continue
            faktury[i]["otwarte"] = round(faktury[i]["otwarte"] - ile, 2)
            faktury[i]["wplaty"].append(p["id"])
            if status == "sprawdz":
                faktury[i]["niepewne"] = True
            p["faktury"].append(faktury[i]["numer"])
            reszta = round(reszta - ile, 2)
        if reszta > TOL and status != "sprawdz":
            status, powod = "nadplata", powod + ", nadpłata " + N.zl(reszta)
        p.update(status=status, powod=powod, reszta=max(reszta, 0))

    # Przejście 1: pewne
    for p in przelewy:
        klient, sposob = kartoteka.rozpoznaj(p)
        ref = faktury_z_tytulu(p, indeks, faktury, klient)
        if klient is None and ref:
            klienci = {faktury[f]["klient"] for f in ref}
            if len(klienci) == 1:
                klient, sposob = klienci.pop(), "numer faktury w tytule"
        p.update(klient=klient, sposob=sposob, ref=ref)
        ref_otw = [f for f in ref if faktury[f]["otwarte"] > TOL]
        if ref_otw:
            suma = sum(faktury[f]["otwarte"] for f in ref_otw)
            if abs(suma - p["kwota"]) <= TOL:
                rozlicz(p, ref_otw, "pewne", "numer faktury w tytule, kwota się zgadza" if len(ref_otw) == 1
                        else f"numery {len(ref_otw)} faktur w tytule, kwota równa ich sumie")
            elif len(ref_otw) == 1 and p["kwota"] < suma:
                rozlicz(p, ref_otw, "czesciowa", f"numer faktury w tytule, wpłata częściowa ({p['kwota'] / suma:.0%})")
            elif len(ref_otw) == 1:
                rozlicz(p, ref_otw, "pewne", "numer faktury w tytule")
        elif klient is not None:
            rowne = [i for i in otwarte(klient) if abs(faktury[i]["otwarte"] - p["kwota"]) <= TOL]
            if len(rowne) == 1:
                rozlicz(p, rowne, "pewne", f"rozpoznany nadawca ({sposob}), kwota zgodna z fakturą")

    # Przejście 2: to, czego nie dało się sparować na pewno
    for p in przelewy:
        if p["status"]:
            continue
        klient = p["klient"]
        ref_otw = [f for f in p["ref"] if faktury[f]["otwarte"] > TOL]
        if ref_otw:
            rozlicz(p, ref_otw, "sprawdz", "numery faktur w tytule, ale kwota różni się od ich sumy")
            continue
        if klient is not None:
            otw = otwarte(klient)
            rowne = [i for i in otw if abs(faktury[i]["otwarte"] - p["kwota"]) <= TOL]
            if rowne:
                rozlicz(p, rowne[:1], "pewne", f"rozpoznany nadawca i kwota; faktur o tej kwocie: {len(rowne)}, przypisano najstarszą")
                continue
            kombi = None
            for ile in (2, 3, 4):
                for c in combinations(otw[:14], ile):
                    if abs(sum(faktury[i]["otwarte"] for i in c) - p["kwota"]) <= TOL:
                        kombi = list(c); break
                if kombi:
                    break
            if kombi:
                rozlicz(p, kombi, "pewne" if len(kombi) == 2 else "sprawdz",
                        f"kwota równa sumie {len(kombi)} otwartych faktur nadawcy")
                continue
            if otw:
                wieksze = [i for i in otw if faktury[i]["otwarte"] > p["kwota"]]
                if wieksze:
                    rozlicz(p, wieksze[:1], "sprawdz", "nadawca rozpoznany, kwota niższa niż faktura, prawdopodobnie wpłata częściowa")
                else:
                    rozlicz(p, otw, "sprawdz", "nadawca rozpoznany, kwota wyższa niż każda jego otwarta faktura")
                continue
            p.update(status="brak", powod="nadawca rozpoznany, ale nie ma otwartych faktur (możliwa nadpłata)")
            continue
        rowne = [i for i, f in enumerate(faktury) if abs(f["otwarte"] - p["kwota"]) <= TOL]
        if len(rowne) == 1:
            p["klient"] = faktury[rowne[0]]["klient"]
            rozlicz(p, rowne, "sprawdz", "zgadza się tylko kwota, nadawca nieznany")
        else:
            p.update(status="brak", powod="nie znaleziono faktury ani nadawcy" if not rowne
                     else f"nadawca nieznany, faktur o tej kwocie: {len(rowne)}")

# <<< KOD


def uruchom(dane):
    od = N.Odczyt()
    przelewy, faktury, kontr = _wczytaj(dane, od)
    if not przelewy:
        return {"blad": "W wyciągu nie ma żadnej czytelnej operacji. Sprawdź, czy kolumny Data i Kwota są przypisane poprawnie.", "uwagi": od.lista()}
    if not faktury:
        return {"blad": "W pliku faktur nie ma żadnej czytelnej faktury. Sprawdź, czy kolumny Numer faktury i Kwota brutto są przypisane poprawnie.", "uwagi": od.lista()}

    kart = Kontrahenci()
    for k in kontr:
        kart.dodaj(k["nazwa"], k["nip"], k["rachunek"])
    for f in faktury:
        f["klient"] = kart.dodaj(f["nazwa"], f["nip"])
        f["seq"], f["mies"] = rozbierz_numer(f["numer"])
        f.update(otwarte=f["kwota"], wplaty=[], niepewne=False)
    duble = pd.Series([f["numer"] for f in faktury]).duplicated(keep=False).sum()

    wplywy = [p for p in przelewy if p["kwota"] > 0]
    wydatki = len(przelewy) - len(wplywy)
    if not wplywy:
        return {"blad": "W wyciągu są same wydatki (kwoty ujemne). Do uzgodnienia potrzebne są wpływy od klientów.",
                "uwagi": od.lista()}
    for i, p in enumerate(sorted(wplywy, key=lambda p: (p["data"], p["nr"]))):
        p.update(id=i, status="", powod="", faktury=[], klient=None, reszta=0.0)
    wplywy.sort(key=lambda p: p["id"])
    uzgodnij(wplywy, faktury, kart)

    dzien = max(p["data"] for p in przelewy)
    P = pd.DataFrame([{
        "data": p["data"], "kwota": p["kwota"], "nadawca": p["nadawca"], "tytul": p["tytul"],
        "kontrahent": kart.lista[p["klient"]]["nazwa"] if p["klient"] is not None else "",
        "sposob": p["sposob"], "faktury": ", ".join(p["faktury"]), "status": p["status"], "powod": p["powod"],
    } for p in wplywy])
    F = pd.DataFrame([{
        "numer": f["numer"], "kontrahent": kart.lista[f["klient"]]["nazwa"], "data": f["data"], "termin": f["termin"],
        "kwota": f["kwota"], "zaplacono": round(f["kwota"] - f["otwarte"], 2), "pozostalo": f["otwarte"],
        "niepewne": f["niepewne"],
    } for f in faktury])
    F["status"] = "otwarta"
    F.loc[F["pozostalo"] <= TOL, "status"] = "zaplacona"
    F.loc[(F["pozostalo"] > TOL) & (F["zaplacono"] > TOL), "status"] = "czesciowo"
    F["dni_po_terminie"] = [
        (dzien - t).days if (t is not None and s != "zaplacona" and dzien > t) else 0
        for t, s in zip(F["termin"], F["status"])
    ]

    salda = (F.groupby("kontrahent")
             .agg(faktur=("numer", "count"), wystawiono=("kwota", "sum"), zaplacono=("zaplacono", "sum"),
                  do_zaplaty=("pozostalo", "sum"), max_dni=("dni_po_terminie", "max"))
             .reset_index())
    po_terminie = F[F["dni_po_terminie"] > 0].groupby("kontrahent")["pozostalo"].sum()
    salda["po_terminie"] = salda["kontrahent"].map(po_terminie).fillna(0.0)
    salda = salda[salda["do_zaplaty"] > TOL].sort_values("po_terminie", ascending=False)

    ile = P["status"].value_counts().to_dict()
    kw = P.groupby("status")["kwota"].sum().to_dict()
    sposoby = P[P["sposob"] != ""]["sposob"].str.replace(r" \(zgodność \d+%\)", "", regex=True).value_counts().to_dict()
    uwagi = od.lista()
    if duble:
        uwagi.append(f"Faktury: wiersze z powtórzonym numerem: {duble}. Każdy z nich liczony jest jako osobna faktura.")
    if wydatki:
        uwagi.append(f"Wyciąg: pominięte wydatki (kwoty ujemne): {wydatki}.")

    kolejnosc = {"brak": 0, "sprawdz": 1, "czesciowa": 2, "nadplata": 3, "pewne": 4}
    P["_k"] = P["status"].map(kolejnosc)
    P = P.sort_values(["_k", "data"]).drop(columns="_k")
    otwarte = F[F["status"] != "zaplacona"].sort_values("dni_po_terminie", ascending=False)

    return N.czysc({
        "dzien": dzien,
        "kpi": {
            "przelewy": len(wplywy), "kwota": round(P["kwota"].sum(), 2),
            "pewne": ile.get("pewne", 0) + ile.get("nadplata", 0), "czesciowe": ile.get("czesciowa", 0),
            "sprawdz": ile.get("sprawdz", 0), "brak": ile.get("brak", 0),
            "kw_pewne": kw.get("pewne", 0) + kw.get("nadplata", 0), "kw_brak": kw.get("brak", 0),
            "faktury": len(F), "zaplacone": int((F["status"] == "zaplacona").sum()),
            "czesciowo": int((F["status"] == "czesciowo").sum()), "otwarte": int((F["status"] == "otwarta").sum()),
            "po_terminie": round(F.loc[F["dni_po_terminie"] > 0, "pozostalo"].sum(), 2),
            "do_zaplaty": round(F["pozostalo"].sum(), 2),
            "minuty": round(len(wplywy) * MINUT_NA_PRZELEW),
        },
        "sposoby": sposoby,
        "przelewy": P.head(20000).to_dict("records"),
        "otwarte": otwarte.head(20000).to_dict("records"),
        "salda": salda.head(500).to_dict("records"),
        "uwagi": uwagi,
    })


# ----------------------------------------------------------------- dane testowe

_RDZENIE = ["Bud", "Dom", "Stal", "Tech", "Grand", "Eko", "Kam", "Drew", "Inter", "Mar", "Pol", "Term", "Agro",
            "Euro", "Mega", "Sol", "Wik", "Las", "Rem", "Tor"]
_KONCOWKI = ["-Max", "pol", "ex", "bud", "-Trans", "mar", "-Serwis", "dom", "kom", "-Plast", "met", "-Hurt"]
_FORMY = ["Sp. z o.o.", "Sp. z o.o.", "S.A.", "Sp.j.", "", "PPHU"]
_IMIONA = ["Jan", "Anna", "Piotr", "Ewa", "Marek", "Katarzyna", "Tomasz", "Agnieszka"]
_NAZWISKA = ["Kowalczyk", "Nowicka", "Wróbel", "Zielińska", "Mazur", "Krawczyk", "Pawlak", "Dudek"]


def _nip(r):
    while True:
        c = [r.randint(1, 9)] + [r.randint(0, 9) for _ in range(8)]
        k = sum(a * b for a, b in zip(c, (6, 5, 7, 2, 3, 4, 5, 6, 7))) % 11
        if k < 10:
            return "".join(map(str, c + [k]))


def _rachunek(r):
    return str(r.randint(10, 99)) + "".join(str(r.randint(0, 9)) for _ in range(24))


def _wariant_nazwy(r, nazwa):
    rdzen = re.sub(r"\s*(Sp\. z o\.o\.|S\.A\.|Sp\.j\.|PPHU)\s*", " ", nazwa).strip()
    w = r.random()
    if w < 0.35:
        return nazwa.upper()
    if w < 0.55:
        return rdzen.upper().replace("-", "")
    if w < 0.7:
        return rdzen.replace("-", " ") + " SP Z OO"
    if w < 0.8:
        return rdzen.lower()
    return nazwa


def _tytul(r, numer):
    seq, mies = rozbierz_numer(numer)
    w = r.random()
    if w < 0.30:
        return numer
    if w < 0.45:
        return f"Faktura {seq}/{mies}/2026"
    if w < 0.57:
        return f"zapłata za fv {seq}"
    if w < 0.66:
        return f"FV {seq:04d} {mies:02d} 2026"
    if w < 0.76:
        s = str(seq)
        s = s.replace("0", "o", 1) if "0" in s else s.replace("1", "l", 1) if "1" in s else s
        return f"zapłata fakt. {s}"
    if w < 0.86:
        return "Przelew"
    return f"Płatność {r.choice(['za towar', 'za materiały', 'zgodnie z umową'])}"


def przyklad(_=None, ziarno=7):
    """Fikcyjne dane: 40 kontrahentów, ok. 420 faktur i wyciąg z okresu wrzesień–listopad 2026."""
    r = random.Random(ziarno)
    klienci, nazwy = [], set()
    while len(klienci) < 40:
        if r.random() < 0.15:
            nazwa = f"{r.choice(_IMIONA)} {r.choice(_NAZWISKA)} Usługi Remontowe"
        else:
            nazwa = (r.choice(_RDZENIE) + r.choice(_KONCOWKI) + " " + r.choice(_FORMY)).strip()
        if N.nazwa(nazwa) in nazwy:
            continue
        nazwy.add(N.nazwa(nazwa))
        klienci.append(dict(nazwa=nazwa, nip=_nip(r), rachunek=_rachunek(r), waga=r.random() ** 2 + 0.05,
                            zwloka=r.choice([0, 0, 0, 5, 12, 25])))

    faktury, nr_mies = [], {}
    start, koniec = dt.date(2026, 9, 1), dt.date(2026, 11, 30)
    dzien = start
    while dzien <= dt.date(2026, 11, 27):
        if dzien.weekday() < 5:
            for _ in range(r.choice([5, 6, 7, 8])):
                k = r.choices(range(len(klienci)), weights=[c["waga"] for c in klienci])[0]
                nr_mies[dzien.month] = nr_mies.get(dzien.month, 0) + 1
                numer = f"FV/{nr_mies[dzien.month]:04d}/{dzien.month:02d}/2026"
                kwota = round(r.lognormvariate(8.0, 0.8) * 1.23, 2)
                termin = dzien + dt.timedelta(days=r.choice([14, 14, 30]))
                faktury.append(dict(numer=numer, data=dzien, termin=termin, k=k, kwota=kwota))
        dzien += dt.timedelta(days=1)

    przelewy, prawda = [], []

    def przelew(data, kwota, k, tytul, numery):
        c = klienci[k]
        przelewy.append([data, kwota, _wariant_nazwy(r, c["nazwa"]), tytul,
                         c["rachunek"] if r.random() < 0.9 else _rachunek(r)])
        prawda.append(numery)

    otwarte = {}
    for f in faktury:
        c = klienci[f["k"]]
        los = r.random()
        dni = max(1, int(r.gauss(f["termin"].toordinal() - f["data"].toordinal() + c["zwloka"], 5)))
        kiedy = f["data"] + dt.timedelta(days=dni)
        if los < 0.07 or kiedy > koniec:
            continue  # niezapłacona
        if los < 0.13:
            czesc = round(f["kwota"] * r.choice([0.3, 0.4, 0.5]), 2)
            przelew(kiedy, czesc, f["k"], _tytul(r, f["numer"]), [f["numer"]])
            if r.random() < 0.5 and kiedy + dt.timedelta(days=10) <= koniec:
                przelew(kiedy + dt.timedelta(days=10), round(f["kwota"] - czesc, 2), f["k"], _tytul(r, f["numer"]), [f["numer"]])
            continue
        if los < 0.22:
            otwarte.setdefault(f["k"], []).append((kiedy, f))
            continue
        przelew(kiedy, f["kwota"], f["k"], _tytul(r, f["numer"]), [f["numer"]])

    for k, lista in otwarte.items():
        lista.sort(key=lambda x: x[0])
        while lista:
            grupa, lista = lista[:2], lista[2:]
            kiedy = max(x[0] for x in grupa)
            numery = [x[1]["numer"] for x in grupa]
            suma = round(sum(x[1]["kwota"] for x in grupa), 2)
            if len(grupa) == 2 and r.random() < 0.6:
                a, b = (rozbierz_numer(n) for n in numery)
                tytul = f"FV {a[0]}/{a[1]} i {b[0]}/{b[1]}"
            else:
                tytul = "płatność za faktury" if len(grupa) == 2 else _tytul(r, numery[0])
            przelew(kiedy, suma, k, tytul, numery)

    obce = [("ZUS ZWROT NADPLATY", "Zwrot nadpłaty składki"), ("BANK", "Odsetki od lokaty"),
            ("Urząd Skarbowy", "Zwrot VAT"), ("Jan Malinowski", "zwrot kaucji za paletę"),
            ("ALLEGRO PAY", "Wypłata środków"), ("Hurt-Bud Partner", "Zwrot za reklamację 14/2026")]
    for nad, tyt in obce:
        przelewy.append([dt.date(2026, r.randint(9, 11), r.randint(2, 28)), round(r.uniform(40, 2400), 2), nad, tyt, _rachunek(r)])
        prawda.append([])
    for _ in range(60):
        przelewy.append([dt.date(2026, r.randint(9, 11), r.randint(2, 28)), -round(r.uniform(100, 9000), 2), "Dostawca materiałów",
                         "Zapłata za FZ " + str(r.randint(10, 999)), _rachunek(r)])
        prawda.append(None)

    kolej = sorted(range(len(przelewy)), key=lambda i: przelewy[i][0])
    przelewy = [przelewy[i] for i in kolej]
    prawda = [prawda[i] for i in kolej]
    wyciag = N.csv_tekst(["Data operacji", "Kwota", "Nadawca / Odbiorca", "Tytuł", "Rachunek nadawcy"],
                         [[p[0], p[1], p[2], p[3], " ".join([p[4][:2]] + [p[4][i:i + 4] for i in range(2, 26, 4)])]
                          for p in przelewy])
    fakt = N.csv_tekst(["Numer faktury", "Data wystawienia", "Termin płatności", "Kontrahent", "NIP", "Brutto"],
                       [[f["numer"], f["data"], f["termin"], klienci[f["k"]]["nazwa"],
                         klienci[f["k"]]["nip"] if r.random() < 0.8 else "", f["kwota"]] for f in faktury])
    kon = N.csv_tekst(["Nazwa", "NIP", "Rachunek"],
                      [[c["nazwa"], f"{c['nip'][:3]}-{c['nip'][3:6]}-{c['nip'][6:8]}-{c['nip'][8:]}",
                        c["rachunek"] if i % 2 == 0 else ""] for i, c in enumerate(klienci)])
    return {"wyciag": wyciag, "faktury": fakt, "kontrahenci": kon, "_prawda": prawda}
