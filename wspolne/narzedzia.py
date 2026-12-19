"""Wspólne funkcje: odczyt liczb, dat, NIP-ów i nazw firm z plików z Excela."""
import datetime as dt
import math
import re
import unicodedata

_EXCEL_0 = dt.date(1899, 12, 30)


def liczba(s):
    """'1 234,50' -> 1234.5; '(120,00)' -> -120.0; pusta lub nieczytelna -> None."""
    if s is None:
        return None
    if isinstance(s, (int, float)):
        return None if isinstance(s, float) and math.isnan(s) else float(s)
    t = str(s).strip().replace(" ", "").replace(" ", "").replace(" ", "")
    t = t.replace("−", "-").replace("zł", "").replace("PLN", "").replace("pln", "").replace("%", "")
    if not t:
        return None
    minus = False
    if t.startswith("(") and t.endswith(")"):
        minus, t = True, t[1:-1]
    if t.endswith("-") and t[:-1].replace(",", "").replace(".", "").isdigit():
        minus, t = True, t[:-1]
    if "," in t and "." in t:
        if t.rfind(",") > t.rfind("."):
            t = t.replace(".", "").replace(",", ".")
        else:
            t = t.replace(",", "")
    elif "," in t:
        t = t.replace(",", ".") if t.count(",") == 1 else t.replace(",", "")
    elif t.count(".") > 1:
        t = t.replace(".", "")
    try:
        v = float(t)
    except ValueError:
        return None
    if math.isnan(v) or math.isinf(v):
        return None
    return -v if minus else v


_WZORY_DAT = [
    (re.compile(r"^(\d{4})[-./](\d{1,2})[-./](\d{1,2})"), "rmd"),
    (re.compile(r"^(\d{1,2})[-./](\d{1,2})[-./](\d{4})"), "dmr"),
    (re.compile(r"^(\d{1,2})[-./](\d{1,2})[-./](\d{2})$"), "dmr2"),
]


def data(s):
    """Data z tekstu: 2026-11-05, 05.11.2026, 5/11/2026, 05.11.26 albo liczba seryjna Excela."""
    if s is None:
        return None
    if isinstance(s, dt.date):
        return s if not isinstance(s, dt.datetime) else s.date()
    t = str(s).strip()
    if not t:
        return None
    for wzor, kol in _WZORY_DAT:
        m = wzor.match(t)
        if m:
            a, b, c = (int(x) for x in m.groups())
            if kol == "rmd":
                r, mies, d = a, b, c
            elif kol == "dmr":
                d, mies, r = a, b, c
            else:
                d, mies, r = a, b, 2000 + c
            try:
                return dt.date(r, mies, d)
            except ValueError:
                return None
    if re.fullmatch(r"\d{5}(\.\d+)?", t):
        n = float(t)
        if 20000 < n < 80000:
            return _EXCEL_0 + dt.timedelta(days=int(n))
    return None


def nip(s):
    """Same cyfry NIP-u ('PL 123-456-78-90' -> '1234567890'); pusty, gdy nie ma 10 cyfr."""
    if s is None:
        return ""
    c = re.sub(r"\D", "", str(s))
    return c if len(c) == 10 else ""


def nip_poprawny(c):
    if len(c) != 10 or not c.isdigit():
        return False
    w = (6, 5, 7, 2, 3, 4, 5, 6, 7)
    k = sum(int(c[i]) * w[i] for i in range(9)) % 11
    return k != 10 and k == int(c[9])


_FORMY = re.compile(
    r"\b(sp\s*z\s*o\s*o|spolka z ograniczona odpowiedzialnoscia|sp\s*k|sp\s*j|spolka jawna|"
    r"spolka komandytowa|s\s*a|spolka akcyjna|pphu|p\s*p\s*h\s*u|fhu|phu|zphu|ppuh|"
    r"przedsiebiorstwo|firma|handlowo uslugowe|uslugowo handlowe|spolka|sc|s\s*c)\b"
)


def bez_ogonkow(s):
    s = str(s).replace("ł", "l").replace("Ł", "L")
    return "".join(ch for ch in unicodedata.normalize("NFKD", s) if not unicodedata.combining(ch))


def nazwa(s):
    """Nazwa firmy do porównań: małe litery, bez ogonków, form prawnych i znaków."""
    if s is None:
        return ""
    t = bez_ogonkow(s).lower()
    t = re.sub(r"[^a-z0-9]+", " ", t)
    t = _FORMY.sub(" ", t)
    return re.sub(r"\s+", " ", t).strip()


def zl(v):
    """1234.5 -> '1 234,50 zł'"""
    return f"{v:,.2f}".replace(",", " ").replace(".", ",") + " zł"


def pr(v, miejsc=1):
    """0.1043 -> '10,4%'"""
    return f"{100 * v:.{miejsc}f}".replace(".", ",") + "%"


def pp(v, miejsc=1):
    """Liczba z przecinkiem: 1.53 -> '1,5'"""
    return f"{v:.{miejsc}f}".replace(".", ",")


def tekst(s):
    return "" if s is None else str(s).strip()


def czysc(o):
    """Wynik dla przeglądarki: bez NaN, typów numpy i dat pandas."""
    if o is None or isinstance(o, (str, bool)):
        return o
    if isinstance(o, dict):
        return {str(k): czysc(v) for k, v in o.items()}
    if isinstance(o, (list, tuple)):
        return [czysc(v) for v in o]
    if isinstance(o, (dt.datetime, dt.date)):
        return o.strftime("%Y-%m-%d")
    if hasattr(o, "item") and not isinstance(o, (list, dict)):
        try:
            o = o.item()
        except (ValueError, AttributeError):
            pass
    if isinstance(o, (dt.datetime, dt.date)):
        return o.strftime("%Y-%m-%d")
    if isinstance(o, float):
        return None if math.isnan(o) or math.isinf(o) else round(o, 6)
    if isinstance(o, int):
        return o
    if hasattr(o, "strftime"):
        try:
            return o.strftime("%Y-%m-%d")
        except ValueError:
            return None
    return str(o)


class Odczyt:
    """Zbiera informacje o wierszach, których nie da się odczytać."""

    def __init__(self):
        self.uwagi = {}

    def dodaj(self, plik, powod, nr_wiersza):
        k = (plik, powod)
        if k not in self.uwagi:
            self.uwagi[k] = [0, []]
        self.uwagi[k][0] += 1
        if len(self.uwagi[k][1]) < 5:
            self.uwagi[k][1].append(nr_wiersza)

    def lista(self):
        out = []
        for (plik, powod), (n, przyklady) in self.uwagi.items():
            w = ", ".join(str(x) for x in przyklady) + ("…" if n > len(przyklady) else "")
            out.append(f"{plik}: {n} {odm(n, 'wiersz', 'wiersze', 'wierszy')} pominięto, {powod} (wiersz {w}).")
        return out


def odm(n, j, m, w):
    n = abs(int(n))
    if n == 1:
        return j
    if 2 <= n % 10 <= 4 and not 12 <= n % 100 <= 14:
        return m
    return w


def csv_tekst(naglowki, wiersze, sep=";"):
    """Tabela jako tekst CSV, taki jak z Excela (przecinek dziesiętny)."""
    def pole(v):
        if v is None:
            return ""
        if isinstance(v, float):
            v = f"{v:.2f}".replace(".", ",")
        elif isinstance(v, dt.date):
            v = v.strftime("%d.%m.%Y")
        v = str(v)
        if sep in v or '"' in v or "\n" in v:
            v = '"' + v.replace('"', '""') + '"'
        return v

    linie = [sep.join(naglowki)]
    for w in wiersze:
        linie.append(sep.join(pole(v) for v in w))
    return "\n".join(linie)
