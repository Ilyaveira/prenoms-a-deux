#!/usr/bin/env python3
"""Convertit le fichier national des prénoms de l'INSEE en data/insee.json.

  python3 tools/maj_insee.py              # cherche l'édition la plus récente sur la page INSEE
  python3 tools/maj_insee.py fichier.zip  # utilise un fichier déjà téléchargé

Aucune valeur n'est calculée ni complétée : une année absente du fichier reste vide
(l'INSEE ne diffuse pas les effectifs de 1 ou 2 ; l'absence ne veut pas dire zéro).
"""
import csv, io, json, os, re, sys, urllib.request, zipfile
from collections import defaultdict

PAGE = "https://www.insee.fr/fr/statistiques/8595130"
NB_ANNEES = 10
SORTIE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data", "insee.json")
COLONNES = {"sexe", "prenom", "periode", "valeur"}


def lire_url(url):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (import annuel du fichier des prenoms)"})
    with urllib.request.urlopen(req, timeout=120) as r:
        return r.read()


def telecharger():
    page = lire_url(PAGE).decode("utf-8", "replace")
    annees = sorted({int(a) for a in re.findall(r"prenoms-(\d{4})-nat_csv\.zip", page)})
    if not annees:
        sys.exit(f"Aucun fichier national trouvé sur {PAGE} : l'INSEE a sans doute changé l'adresse de la page.")
    return lire_url(f"https://www.insee.fr/fr/statistiques/fichier/8595130/prenoms-{annees[-1]}-nat_csv.zip")


def convertir(contenu):
    z = zipfile.ZipFile(io.BytesIO(contenu))
    noms = [n for n in z.namelist() if n.lower().endswith(".csv")]
    if len(noms) != 1:
        sys.exit(f"Un seul CSV attendu dans l'archive, trouvé : {noms}")
    lecteur = csv.DictReader(io.StringIO(z.read(noms[0]).decode("utf-8-sig")), delimiter=";")
    if not COLONNES <= set(lecteur.fieldnames or []):
        sys.exit(f"Colonnes inattendues : {lecteur.fieldnames}. Le format INSEE a changé, rien n'a été modifié.")
    series = defaultdict(dict)
    for l in lecteur:
        an, val = int(l["periode"]), int(l["valeur"])
        if l["sexe"] not in ("1", "2") or val <= 0:
            sys.exit(f"Ligne inattendue : {l}")
        if ";" in l["prenom"] or "\n" in l["prenom"]:
            sys.exit(f"Prénom illisible : {l}")
        series[(l["prenom"], l["sexe"])][an] = val
    derniere = max(max(s) for s in series.values())
    annees = list(range(derniere - NB_ANNEES + 1, derniere + 1))
    lignes = []
    for (prenom, sexe), s in sorted(series.items()):
        d = max(s)  # dernière année publiée, utile quand il n'y a rien de récent
        if d >= annees[0]:
            lignes.append(f"{prenom};{sexe};" + ",".join(str(s.get(a, "")) for a in annees))
        else:
            lignes.append(f"{prenom};{sexe};;{d};{s[d]}")
    return {
        "source": "Insee, Fichier des prénoms (état civil)", "page": PAGE,
        "edition": derniere, "annees": annees, "lignes": lignes,
    }


if __name__ == "__main__":
    brut = open(sys.argv[1], "rb").read() if len(sys.argv) > 1 else telecharger()
    data = convertir(brut)
    if len(data["lignes"]) < 40000:
        sys.exit(f"Seulement {len(data['lignes'])} séries : fichier suspect, rien n'a été modifié.")
    with open(SORTIE, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
    print(f"Édition {data['edition']} : {len(data['lignes'])} séries, années {data['annees'][0]}-{data['annees'][-1]}")
