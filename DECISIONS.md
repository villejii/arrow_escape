# Merkittävimmät valinnat

## Generaattori

- **Veisto poistojärjestyksessä.** Tehtävänannon käänteisen lisäyksen sijaan lauta veistetään täyteen siinä järjestyksessä, jossa nuolet poistuvat. Uuden nuolen kärjen reitti saa kulkea vain jo varattujen (aiemmin poistuvien) tai tyhjien ruutujen yli, ja runko kasvaa varaamattomiin ruutuihin. Ratkaistavuus ja se, ettei nuoli estä itseään, seuraavat rakenteesta, ja lauta täyttyy lähes 100-prosenttisesti. Käänteinen lisäys jättäisi laudan harvaksi.
- **Ratkaisija on silti portti.** Jokainen ehdokas ajetaan ratkaisijan läpi; ratkeamaton hylätään.
- **Useita ehdokkaita, paras valitaan** täyttöasteen, vapaiden nuolten osuuden, ketjun syvyyden ja lyhyiden nuolten määrän perusteella.
- **Determinismi.** Vain kokonaislukuarvonta ja peruslaskutoimitukset, ei `Math.exp`-tyyppisiä funktioita, joiden viimeiset bitit vaihtelevat selaimittain. Snapshot-testi huomaa, jos tasot muuttuvat. Tarkoituksellinen muutos: kasvata `GEN_VERSION`.
- **Harvennus** opetustasoilla ja esittelytasoilla on aina turvallista: poisto ei voi tehdä tasosta ratkeamatonta.

## Säännöt

- **Muodon ulkopuoli ja reiät ovat tyhjää**, jonka yli nuoli liukuu. Vasta suorakulmion reuna on ulkona. Näin kaikki, mikä näyttää olevan tiellä, myös on tiellä.
- **Kääntölaatat ovat vinopeilejä** (`/` ja `\`). Peilireitti on käännettävä, joten se ei voi jäädä silmukkaan toisin kuin "käänny aina oikealle" -laatoilla.
- **Lukitun nuolen napautus ei ole virhe.** Lukko näkyy jo, joten nuoli vain pudistaa päätään ja avain välähtää.
- **Tähdet:** 0 virhettä = 3. Kahteen tähteen riittää 2 virhettä tai isolla laudalla yksi virhe 12 nuolta kohti. Vihje ei vähennä tähtiä.

## Tasopolku

- **Taso 10 on 14×20 ja taso 20 on 17×25**, vasta 30 eteenpäin ollaan kuvakaappauksen mittaluokassa (20×30 → 24×36). Muuten opetusjakso päättyisi seinään.
- **Laudan koko kasvaa vain rajaan asti:** tavallinen lauta noin 17 saraketta, iso 24×36. Sitä isompia ruutuja ei osu sormella. Muut parametrit kasvavat noin tasolle 340, minkä jälkeen uutuus tulee siemenestä.
- **Päivän pulmassa on vain muotoja ja seiniä**, jotta se on kaikille sama eikä vaadi vielä esittelemättömiä elementtejä.
- **Putki näkyy vain ollessaan elossa.** Katkennutta ei mainita.

## Tuntuma

- **Napautus toimii sormen noustessa**, joten väärän nuolen voi perua raahaamalla pois. 12 pikselin liike tai toinen sormi tekee eleestä raahauksen.
- **Lähes tasatilanteessa vapaa nuoli voittaa** valinnassa (0,15 ruutua). Tähden menetys sormen paksuuden takia ei ole reilua.
- **Zoomauspainike nipistyksen rinnalla**, koska nipistys vaatii kaksi kättä.
- **Neljä sävyä nuolille**, vierekkäiset mieluiten eri sävyä. Lukittu nuoli on ontto ja merkeissä on symbolit, joten mikään ei ole pelkän värin varassa.
- **Ketjun sävel jää kolmannen oktaavin kohdalla keinumaan**, muuten sadan nuolen lauta päättyisi vinkunaan.

## Tekniikka

- **Ei ajonaikaisia riippuvuuksia.** Service worker on 30 riviä käsin; tiedostolista syntyy pienessä Vite-lisäosassa.
- **Välimuisti ensin:** peli aukeaa heti, ja uusi versio on käytössä seuraavalla avauksella.
- **Canvas laudalle, HTML valikoille.** Lauta piirretään vain, kun jokin liikkuu, mikä säästää akkua.
- **Pages julkaistaan haarasta `gh-pages`** skriptillä, ei Actionsilla.
