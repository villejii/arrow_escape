# Arrow Escape

Rauhallinen nuolisokkelo puhelimelle. Napauta nuolta, ja se liukuu ulos laudalta. Jos tiellä on toinen nuoli, se jää siihen, joten järjestyksellä on väliä. Siirrot voi aina perua. Kello laskee vain ylöspäin ja sen voi piilottaa. Ei elämiä, mainoksia eikä ostoja.

**Pelaa: https://villejii.github.io/arrow_escape/**

iPhonella: avaa osoite Safarissa → Jaa → *Lisää Koti-valikkoon*. Ensimmäisen avauksen jälkeen peli toimii ilman verkkoa. Koti-valikon sovelluksella voi olla oma, Safarista erillinen etenemisensä, joten asenna peli ennen kuin pelaat pitkälle. Äänet seuraavat puhelimen äänetöntä tilaa.

## Paikallisesti

Vaatii Node 22:n.

```bash
npm install
```

```bash
npm run dev
```

Peli aukeaa osoitteeseen http://localhost:5173/arrow_escape/.

| Komento | Tekee |
| --- | --- |
| `npm test` | Yksikkötestit; tasot 1–300 ratkaistaan ja tarkistetaan |
| `npm run build` | Tyyppitarkistus ja tuotantobuildi kansioon `dist/` |
| `npm run e2e` | Pelaa buildiä oikeilla kosketuksilla 390×844-näkymässä, kuvat `.shots/` (vaatii Playwrightin) |
| `npm run levels` | Etsii tasot uudelleen, kun generaattori muuttuu (noin 8 min) |
| `npm run icons` | Piirtää sovelluskuvakkeet uudelleen (vaatii Playwrightin) |
| `npm run deploy` | Buildaa ja pushaa tuotoksen haaraan `gh-pages` |

Service worker toimii vain buildissä: `npm run build && npm run preview`. Uusi julkaisu latautuu taustalla ja tulee käyttöön seuraavalla avauksella.

## Rakenne

- `src/core/` – pelilogiikka ilman DOMia: lauta, ratkaisija, generaattori, tasokäyrä
- `src/game/` – Canvas-piirto, animaatiot ja kosketus
- `src/ui/` – valikot ja pelin kulku
- `src/audio.ts`, `src/theme.ts`, `src/storage.ts`, `src/daily.ts`
- `src/i18n.ts` – kaikki tekstit

Valintojen perustelut: [DECISIONS.md](DECISIONS.md).
