# I want to learn Chinese

A web app for studying simplified Chinese by reading. Tap any word for its pinyin and English meaning.
After the first visit everything works without a connection.

- **Books**: a reader with preloaded public-domain books. Add more by searching Chinese Wikisource, uploading a `.txt` or `.epub` file, or pasting text. Characters that form a word are grouped, and each character of a word can be looked up too.
- **Listen**: hear any word or sentence, using the device's built-in Mandarin voice.
- **繁體 button**: switches books and sentences to traditional characters. Lookups keep working.
- **Sentences**: about 26,000 sentences written by native speakers, with English translations, sorted by estimated HSK level. "Got it" brings a sentence back after 1, 3, 7, 16, 35, then 90 days.

## Run it

Needs Node 20 or later. There is nothing to install.

    npm start        # http://localhost:4173
    npm test

## Host it

The site is the static `site/` folder, so any static host over HTTPS works.

For GitHub Pages: in the repository settings, under **Pages**, set **Source** to **GitHub Actions**. Every push to `main` then deploys through `.github/workflows/deploy.yml`. Pages needs a public repository on GitHub's free plan.

If you use another host, run `npm run stamp` before uploading `site/`, so that devices that already have the app notice the new version.

## Using it offline

Open the site once while online and wait for **Ready offline** in the top corner. On a phone, add it to the home screen: iPhones can delete a website's saved data after a week without a visit, but not a home screen app's.

Books you add and your progress are stored only in the browser you use. They do not sync between devices, and clearing the browser's site data removes them. Searching for new books is the one feature that needs a connection.

## How it is put together

| Path | What it is |
| --- | --- |
| `site/js/text.js` | Dictionary access, word segmentation, chapter splitting |
| `site/js/wikisource.js` | Book search and download |
| `site/js/lookup.js` | Tappable words and the lookup panel |
| `site/js/reader.js`, `sentences.js`, `library.js` | The three screens |
| `scripts/sw.template.js` | Offline worker. `scripts/stamp.mjs` turns it into `site/sw.js` |
| `site/data/` | Generated files, committed so that hosting needs no build |

To refresh the dictionary and sentences, delete `.sources/` and run `npm run data` (also needs Python 3). `npm run books` downloads any preloaded book whose file is missing; edit the list in `scripts/build-books.mjs` to change them.

## Limits

- Traditional characters are converted word by word from simplified, so a character with several traditional forms is occasionally wrong (一只猫 shows 只, not 隻).
- Listen uses the device's own Mandarin voice, so quality varies. A device without one needs it added in its text-to-speech settings. A character with several readings is spoken with whichever the voice picks.
- Word grouping is statistical and is sometimes wrong, mostly on names and older prose.
- Pinyin above the text uses each word's most common reading. The lookup panel lists all of them.
- Sentence levels are estimates: the level of the hardest word, from the 2021 HSK lists.

## Data sources

- [CC-CEDICT](https://cc-cedict.org/), CC BY-SA 4.0. `site/data/dict.txt` is adapted from it and under the same licence.
- [Tatoeba](https://tatoeba.org/), CC BY 2.0. Each sentence links to its source.
- [Chinese Wikisource](https://zh.wikisource.org/), public-domain texts.
- Word frequencies from [jieba](https://github.com/fxsjy/jieba) (MIT), HSK lists from [complete-hsk-vocabulary](https://github.com/drkameleon/complete-hsk-vocabulary) (MIT), character conversion from [OpenCC](https://github.com/BYVoid/OpenCC) (Apache 2.0), usual readings from [pinyin-data](https://github.com/mozillazg/pinyin-data) (MIT).
