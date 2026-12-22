# Merkittävimmät valinnat

## Sääntömuutos: nuoli jää siihen, mihin se pysähtyy

Alkuperäisessä säännössä estetty nuoli palasi paikalleen. Poisto vain vapautti ruutuja, joten jokainen vapaa nuoli oli aina oikea siirto: peli oli etsimistä, ei ajattelua (pelaajan palaute tasoilta 1–14). Nyt estetty nuoli liukuu esteeseen ja **jää siihen**. Sama liuku voi vetää hännän pois toisen tieltä tai tukkia reitin, joten järjestyksellä on väliä ja jumiin voi jäädä.

- Vaihtoehto oli rajattu värilokerikko, johon nuolet kerätään. Se olisi tehnyt pelistä värien lajittelua; jäävä liuku pitää pelin nuolissa eikä tarvitse uutta käyttöliittymää.
- **Jumi ei ole game over.** Peruminen on rajaton, ja vihje näyttää joko seuraavan siirron tai montako siirtoa pitää perua, jotta tie löytyy.
- **Tähdet** mittaavat omin päin pärjäämistä: 3 = ei perumisia eikä vihjeitä, 2 = enintään kolme, muuten 1. Peräkkäiset perumiset ovat yksi. Alusta aloittaminen nollaa laskurin.
- **Kello laskee ylöspäin eikä vaikuta mihinkään muuhun kuin omaan ennätykseen.** Se seisoo taustalla ja valikoissa, ja sen voi piilottaa asetuksista. Näin ajasta tulee halutessaan haaste, ei paine.
- **Laudat pienenivät** (isoimmat noin 12×16, 15–25 nuolta). Vaikeus tulee siirroista, ei etsimisestä.
- **Tasopolku alkoi alusta**, koska tasot ja opetus vaihtuivat. Asetukset ja Päivän pulman putki säilyivät, vanhat tähdet ovat tallessa kentässä `oldStars`.

## Generaattori

- **Arvo, ratkaise, seulo.** Lauta arvotaan niin, että nuolet saavat osoittaa toisiaan kohti. Hakualgoritmi etsii ratkaisun, ja vain ratkeava lauta kelpaa.
- **Naksuttelumittari.** Simuloitu pelaaja poistaa aina vapaat nuolet ja liu'uttaa muuten satunnaista. Tason vaikeus on hänen läpäisyosuutensa: alussa noin puolet, tasoilla 100+ noin neljännes. Ilman seulaa valtaosa laudoista ratkeaisi naksuttelemalla.
- **Alussa vapaana saa olla enintään 40–50 % nuolista**, jotta alku ei ole siivousta.
- **Kelpaavat yritykset on etsitty valmiiksi** (`npm run levels`, noin 8 min neljällä ytimellä) tiedostoon `attempts.ts`: 1000 tasoa ja 800 päivän pulmaa. Taso syntyy yhä siemenestä, mutta puhelimen ei tarvitse hakea.
- **Tason 1000 jälkeen** viimeiset 900 tasoa kiertävät peilattuina. Uusia lautoja on siis 1000 ja peilattuina 3700; sen jälkeen ne toistuvat.
- **Determinismi.** Vain kokonaislukuarvonta ja peruslaskutoimitukset; haku on rajattu tiloina, ei aikana. Muutos generaattoriin: kasvata `GEN_VERSION`, aja `npm run levels` ja päivitä snapshotit.

## Säännöt

- **Muodon ulkopuoli ja reiät ovat tyhjää**, jonka yli nuoli liukuu. Vasta suorakulmion reuna on ulkona. Näin kaikki, mikä näyttää olevan tiellä, myös on tiellä.
- **Kääntölaatat ovat vinopeilejä** (`/` ja `\`). Peilireitti on käännettävä, joten se ei voi jäädä silmukkaan toisin kuin "käänny aina oikealle" -laatoilla.
- **Tukossa olevan tai lukitun nuolen napautus ei muuta mitään** eikä vaikuta tähtiin.
- **Nuoli voi jäädä aukon tai kääntölaatan päälle.** Rata on kiinteä, joten nuolen koko tila on yksi luku ja peruminen on tarkka.

## Tasopolku

- **Opetus:** taso 1 ulos liukuminen, 2 jäävä liuku, 3 ensimmäinen lauta, jolla voi jäädä jumiin, 5 reitin esikatselu.
- **Päivän pulmassa on vain muotoja ja seiniä**, jotta se on kaikille sama eikä vaadi vielä esittelemättömiä elementtejä.
- **Putki näkyy vain ollessaan elossa.** Katkennutta ei mainita.

## Tuntuma

- **Napautus toimii sormen noustessa.** Painettuna nuoli näyttää, mihin se liukuisi, ja raahaamalla pois siirto peruuntuu. 12 pikselin liike tai toinen sormi tekee eleestä raahauksen.
- **Lähes tasatilanteessa liikkuva nuoli voittaa** valinnassa (0,15 ruutua).
- **Zoomauspainike nipistyksen rinnalla**, koska nipistys vaatii kaksi kättä.
- **Neljä sävyä nuolille**, vierekkäiset mieluiten eri sävyä. Lukittu nuoli on ontto ja merkeissä on symbolit, joten mikään ei ole pelkän värin varassa.
- **Ketjun sävel jää kolmannen oktaavin kohdalla keinumaan**, muuten sadan nuolen lauta päättyisi vinkunaan.

## Tekniikka

- **Ei ajonaikaisia riippuvuuksia.** Service worker on 30 riviä käsin; tiedostolista syntyy pienessä Vite-lisäosassa.
- **Välimuisti ensin:** peli aukeaa heti, ja uusi versio on käytössä seuraavalla avauksella.
- **Canvas laudalle, HTML valikoille.** Lauta piirretään vain, kun jokin liikkuu, mikä säästää akkua.
- **Pages julkaistaan haarasta `gh-pages`** skriptillä, ei Actionsilla.
- **Nimi on Arrow Escape** (aiemmin Nuolipako). Tallennusavain, tasojen siemenet ja välimuistin etuliite ovat yhä `nuolipako`, jotta eteneminen ja tasot säilyvät.
