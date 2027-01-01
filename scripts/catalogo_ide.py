"""Arma datos/capas-ide.json: servicios del catálogo de la IDE de Chile (geoportal.cl) más los
directorios ArcGIS públicos de MOP, CIREN, MMA y SMA, con el nombre de cada capa.
Uso: python scripts/catalogo_ide.py datos/capas-ide.json"""
import html, json, re, sys, time, urllib.request
from concurrent.futures import ThreadPoolExecutor

B = "https://geoportal.cl/geoportal/catalog"
DIRECTORIOS = {
    "MOP": "https://rest-sit.mop.gob.cl/arcgis/rest/services",
    "CIREN / MINAGRI": "https://esri.ciren.cl/server/rest/services",
    "MMA": "https://arcgis.mma.gob.cl/server/rest/services",
    "SMA": "https://ideserver.sma.gob.cl/arcgis/rest/services",
}

def get(u, intentos=2):
    for i in range(intentos):
        try:
            return urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "Mozilla/5.0"}), timeout=20).read().decode("utf8", "ignore")
        except Exception:
            time.sleep(1 + i)
    return ""

def js(u):
    try:
        return json.loads(get(u))
    except ValueError:
        return {}

def ids(p):
    return set(re.findall(r"geoportal/catalog/(\d+/[^\"?]+)\"", get(f"{B}?action=search&types%5B%5D=service&page={p}")))

def ficha(slug):
    h = get(f"{B}/{slug}")
    urls = [html.unescape(u) for u in re.findall(r"https?://[^\"<>\s']+", h)]
    urls = [u for u in urls if re.search(r"/(MapServer|FeatureServer)(/\d+)?/?$|/wms", u, re.I)]
    t = slug.split("/")[1].replace("-", " ").capitalize()
    return ("IDE de Chile", t, urls[0]) if urls else None

def directorio(par):
    org, base = par
    d = js(base + "?f=json")
    s = list(d.get("services", []))
    for c in d.get("folders", []):
        if not re.search("prueba|utilit|hosted|test", c, re.I):
            s += js(f"{base}/{urllib.request.quote(c)}?f=json").get("services", [])
    return [(org, x["name"].split("/")[-1].replace("_", " "), f"{base}/{urllib.request.quote(x['name'])}/MapServer") for x in s if x["type"] == "MapServer"]

def capas(s):
    org, t, u = s
    u = re.sub("^http:", "https:", u)
    m = re.match(r"(.*/(MapServer|FeatureServer))(?:/(\d+))?/?$", u)
    if m:
        d = js(m[1] + "?f=json")
        l = [[x["id"], x["name"]] for x in d.get("layers", []) if not x.get("subLayerIds") and x.get("type") != "Raster Layer" or m[2] == "MapServer" and not x.get("subLayerIds")]
        if m[3] is not None:
            l = [x for x in l if x[0] == int(m[3])]
        k, u = ("map" if m[2] == "MapServer" else "fs"), m[1]
    else:
        u, k = u.split("?")[0], "wms"
        x = get(u + "?service=WMS&version=1.1.1&request=GetCapabilities")
        l = [[html.unescape(a), html.unescape(b)] for a, b in re.findall(r"<Layer[^>]*queryable[^>]*>\s*<Name>([^<]+)</Name>\s*<Title>([^<]*)</Title>", x)]
    return {"o": org, "t": t, "k": k, "u": u, "l": l} if l else None

if __name__ == "__main__":
    n = max([int(x) for x in re.findall(r"page=(\d+)", get(f"{B}?action=search&types%5B%5D=service"))] or [1])
    with ThreadPoolExecutor(8) as ex:
        fichas = [f for f in ex.map(ficha, sorted(set().union(*ex.map(ids, range(1, n + 1))))) if f]
        servicios = fichas + [s for d in ex.map(directorio, DIRECTORIOS.items()) for s in d]
        filas, vistas = [], set()
        for c in ex.map(capas, servicios):
            clave = c and (c["u"], str(c["l"]))
            if c and clave not in vistas:
                vistas.add(clave)
                filas.append(c)
    with open(sys.argv[1], "w", encoding="utf8") as f:
        f.write("[\n" + ",\n".join(json.dumps(x, ensure_ascii=False, separators=(",", ":")) for x in filas) + "\n]\n")
    print(len(servicios), "servicios;", len(filas), "responden;", sum(len(x["l"]) for x in filas), "capas")
