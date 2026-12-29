"""Download the open datasets the app is built from into .sources/.

Files already present are kept; delete .sources/ to refresh them.
Also reduces Tatoeba's large exports to one small file, .sources/sentences.tsv:
Mandarin sentences owned by self-declared native speakers, with an English translation.
"""
import bz2
import pathlib
import tarfile
import urllib.request

OUT = pathlib.Path(__file__).resolve().parent.parent / ".sources"
TATOEBA = "https://downloads.tatoeba.org/exports/"
URLS = [
    "https://www.mdbg.net/chinese/export/cedict/cedict_1_0_ts_utf-8_mdbg.txt.gz",
    "https://raw.githubusercontent.com/fxsjy/jieba/master/jieba/dict.txt",
    "https://raw.githubusercontent.com/BYVoid/OpenCC/master/data/dictionary/TSCharacters.txt",
    "https://raw.githubusercontent.com/BYVoid/OpenCC/master/data/dictionary/STCharacters.txt",
    "https://raw.githubusercontent.com/mozillazg/pinyin-data/master/kHanyuPinlu.txt",
    "https://raw.githubusercontent.com/drkameleon/complete-hsk-vocabulary/main/complete.min.json",
    TATOEBA + "user_languages.tar.bz2",
    TATOEBA + "per_language/cmn/cmn_sentences_detailed.tsv.bz2",
    TATOEBA + "per_language/cmn/cmn-eng_links.tsv.bz2",
    TATOEBA + "per_language/eng/eng_sentences_detailed.tsv.bz2",
]


def rows(name):
    with bz2.open(OUT / name, "rt", encoding="utf8", newline="\n") as f:
        for line in f:
            yield line.rstrip("\n").split("\t")


def main():
    OUT.mkdir(exist_ok=True)
    for url in URLS:
        dest = OUT / url.rsplit("/", 1)[1]
        if not dest.exists():
            print("downloading", dest.name)
            part = dest.with_suffix(".part")
            urllib.request.urlretrieve(url, part)
            part.replace(dest)

    native = {"cmn": set(), "eng": set()}
    with tarfile.open(OUT / "user_languages.tar.bz2") as tar:
        for raw in tar.extractfile(tar.getmembers()[0]):
            cols = raw.decode("utf8").rstrip("\n").split("\t")
            if len(cols) >= 3 and cols[1] == "5" and cols[0] in native:
                native[cols[0]].add(cols[2])

    zh = {r[0]: (r[2], r[3]) for r in rows("cmn_sentences_detailed.tsv.bz2") if r[3] in native["cmn"]}
    links = {}
    for a, b in rows("cmn-eng_links.tsv.bz2"):
        if a in zh:
            links.setdefault(b, []).append(a)

    # Prefer a translation owned by a native English speaker, then the oldest.
    best = {}
    for r in rows("eng_sentences_detailed.tsv.bz2"):
        for a in links.get(r[0], ()):
            rank = (r[3] not in native["eng"], int(r[0]))
            if a not in best or rank < best[a][0]:
                best[a] = (rank, r[2])

    with open(OUT / "sentences.tsv", "w", encoding="utf8", newline="\n") as f:
        for a in sorted(best, key=int):
            f.write("\t".join((a, zh[a][1], zh[a][0], best[a][1])) + "\n")
    print(len(best), "sentences")


main()
