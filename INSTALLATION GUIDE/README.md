# Namestitev DETLA

DETEL teče na strežniku Linux (Ubuntu 22.04 ali novejši, ali Debian 12). Lahko je isti strežnik kot za GNEZDO, KOS ali SOVO: DETEL ima
svojo bazo, svojo mapo in svoja vrata (8097).

## 1. Namestitev

Prijavi se na strežnik in zaženi, eno za drugo:

```
wget -O detel-install.sh "https://raw.githubusercontent.com/M0ti0n/DETEL/main/INSTALLATION%20GUIDE/install.sh"
```

```
sudo bash detel-install.sh
```

Na koncu se izpiše naslov, na primer `http://192.168.1.10:8097`.

## 2. Prva prijava

1. Odpri naslov v brskalniku in se prijavi kot **Admin**, brez gesla.
2. Takoj nastavi geslo: ime zgoraj desno → *Nastavi geslo*. Do takrat se lahko kot Admin prijavi vsak v omrežju.
3. Gumb DETEL → *Administracija*: dodaj operaterje.

## 3. Mape strojev

DETEL bere programe NC iz mape, v katero jih zapisuje GNEZDO. Obstoječih programov nikoli ne spremeni.

**Mapa je na istem strežniku:** v DETLU odpri *Stroji in mape*, pri stroju *Uredi* in jo izberi. Uporabnik `detel` jo mora smeti brati; map pod `/home` ne vidi.

**Mapa je na drugem strežniku** (Windows ali NAS): najprej jo poveži s skripto. Tam naj bo uporabnik, ki jo sme brati (za vrtenje programov tudi spreminjati).

```
wget -O detel-mapa.sh "https://raw.githubusercontent.com/M0ti0n/DETEL/main/INSTALLATION%20GUIDE/folder.sh"
```

```
sudo bash detel-mapa.sh laser
```

```
sudo bash detel-mapa.sh plazma
```

Vpraša za pot (na primer `\\streznik\nc\laser`), uporabnika in geslo, povezavo preizkusi in izpiše **DELUJE** z mapo, ki jo vpišeš pri stroju, na primer
`/mnt/detel/laser`. Če kaj ne gre, pove razlog in ne spremeni ničesar.

**Vrtenje programov na laserju** (neobvezno): DETEL lahko program zavrti za 90° in ga shrani kot novo datoteko zraven izvirnega. Za to mora smeti pisati v mapo
laserja. Na drugem strežniku: skripta to vpraša; če je mapa že povezana samo za branje, jo zaženi znova, izberi *n* in dovoli shranjevanje. Na istem strežniku
(zamenjaj pot):

```
sudo apt install -y acl
```

```
sudo setfacl -m u:detel:rwx /srv/nc/laser
```

**Naloge iz GNEZDA:** v GNEZDU pri vsakem stroju vklopi *Also write a job file* (*Settings → Machines → Folders*). Mapa z nalogami je lahko ista kot za programe;
če je druga, jo poveži enako in jo pri stroju vpiši v drugo polje.

## 4. Risbe

DETEL uporabi isto povezavo kot KOS in SOVA (`/mnt/narocila`). Zaženi:

```
sudo bash detel-mapa.sh risbe
```

Če je mapa že povezana, jo skripta ponudi in ne sprašuje za geslo. Datoteke STEP naj bodo v isti mapi `RISBE` kot risbe.

**DWG:** če na istem strežniku datoteke DWG že odpira GNEZDO, DETEL uporabi isti pretvornik in ni treba narediti ničesar. Sicer zaženi GNEZDOVO skripto
[dwg-converter.sh](https://github.com/M0ti0n/GNEZDO/blob/main/INSTALLATION%20GUIDE/dwg-converter.sh).

## 5. Povezave

**KOS:** naročila, risbe in pločevine.

1. V KOS odpri *Administracija → AI dostop (MCP)*, ga vklopi in naredi ključ z imenom DETEL.
2. V DETLU odpri *Nastavitve → Povezave*, vpiši naslov KOS (na primer `http://192.168.1.11:8080`) in ključ ter klikni *Preveri in shrani*.

Naročila se preberejo v ozadju. Pri velikih strojih prvič traja nekaj minut.

**GNEZDO** (neobvezno): tabla, ki se začne rezati, je v GNEZDU zaklenjena, izrezana pa tam tudi tako označena.

1. V GNEZDU odpri *Settings → Administration → Status API keys*, vpiši ime DETEL, obkljukaj *May mark sheets as cut* in naredi ključ. Če te kljukice ni, GNEZDO
   najprej posodobi.
2. V DETLU pod *Nastavitve → Povezave → GNEZDO* vpiši naslov GNEZDA in ključ ter klikni *Preveri in shrani*.

**SOKOL** (neobvezno): iskanje risb po vsem strežniku z datotekami. SOKOL je lahko na drugem strežniku, tudi na Windows. Ključa ne potrebuje, iskanje pa mora biti v
njegovi namestitvi vklopljeno (vrata 8098).

1. V DETLU pod *Nastavitve → Povezave → SOKOL* vpiši naslov, na primer `http://192.168.1.10:8098`, in klikni *Preveri in shrani*. Levo pod stroji se pokaže SOKOL.
2. Risbe iz mape z naročili se že odprejo. Da se odprejo tudi druge, na strežniku DETLA priklopi še mapo, ki jo pregleduje SOKOL. Ime (tu `skupno`) si izbereš sam:

```
sudo bash detel-mapa.sh skupno
```

Vpiši pot do mape v skupni rabi (piše v DETLU pri SOKOLU) in uporabnika, ki jo sme brati. Na vprašanje o shranjevanju pritisni samo Enter: ostane **samo za branje**.

3. Pot, ki jo skripta izpiše, na primer `/mnt/detel/skupno`, vpiši v DETLU pri SOKOLU v polje te mape in shrani.

Kar odpreš tu, lahko vidi vsak, ki se sme prijaviti v DETEL. DETEL pokaže samo DWG, DXF in PDF; če so med PDF tudi dokumenti, ki jih delavnica ne sme videti, daj
uporabniku za to mapo pravico samo do map z risbami.

**SOVA in AI agent** (neobvezno): bereta slabe kose, table in krivljenje. V DETLU pod *Nastavitve → Povezave → Dostop za SOVO in AI* naredi vsakemu svoj ključ. SOVA
rabi naslov DETLA, AI agent pa naslov DETLA z `/mcp` na koncu.

## 6. HTTPS in tablice (priporočeno)

Brez tega brskalnik kaže »Ni varno« in DETLA ni mogoče namestiti kot aplikacijo. DETEL uporabi isti Caddy in isti certifikat strežnika kot GNEZDO, KOS in SOVA,
na vratih 8445:

```
wget -O detel-https.sh "https://raw.githubusercontent.com/M0ti0n/DETEL/main/INSTALLATION%20GUIDE/https.sh"
```

```
sudo bash detel-https.sh
```

Enter sprejme ime in naslov strežnika. DETEL je nato na `https://STREZNIK:8445`; `http://STREZNIK:8097` dela še naprej.

**Tablica z Androidom** (imena menijev se med napravami malo razlikujejo):

1. V Chromu odpri `http://NASLOV-STREZNIKA/ca.crt` in shrani datoteko.
2. Odpri *Nastavitve → Varnost → Več varnostnih nastavitev → Namesti iz pomnilnika naprave → Certifikat CA*, potrdi opozorilo in izberi datoteko.
3. V Chromu odpri `https://NASLOV-STREZNIKA:8445`, nato meni ⋮ → *Dodaj na začetni zaslon*.
4. V DETLU odpri *Nastavitve → Ta naprava* in izberi stroj, ob katerem je tablica.

Če GNEZDOV `https.sh` pozneje zaženeš znova, znova zaženi tudi tega: GNEZDO nastavitve za Caddy napiše na novo.

## 7. Aplikacija za tablico

Za tablico, ki stoji ob stroju. DETEL odpre čez cel zaslon takoj, ko tablico vklopiš, in jo lahko zaklene samo nanj. Aplikacija je samo okno: DETEL ostane na strežniku,
zato je po posodobitvi strežnika na tablici ni treba posodabljati. Potrebuje Android 10 ali novejši.

Potrebuješ računalnik z Windows 11, kabel USB in datoteko `detel-android-0.1.0.apk` s strani
[Releases](https://github.com/M0ti0n/DETEL/releases) (izdaja *DETEL for Android*). Imena menijev se med tablicami malo razlikujejo.

### Pripravi tablico

1. Tablico ponastavi na tovarniške nastavitve. **Računa Google še ne dodaj:** če je na tablici kakšen račun, je Android ne pusti zakleniti.
2. Poveži jo z Wi-Fi.
3. Pod *Nastavitve → Varnost → Zaklepanje zaslona* izberi *Brez*.
4. Pod *Nastavitve → O tablici* se sedemkrat dotakni *Številka delovne različice*. Nato v *Nastavitve → Sistem → Možnosti za razvijalce* vklopi *Odpravljanje napak USB*.

### Namesti aplikacijo

Ukaze vpiši v PowerShell na računalniku, enega za drugim.

Namesti orodje ADB (samo prvič), nato PowerShell zapri in znova odpri:

```
winget install --id Google.PlatformTools
```

Pojdi v mapo s preneseno datoteko:

```
cd $HOME\Downloads
```

Tablico poveži s kablom. Na njej dovoli odpravljanje napak in obkljukaj *Vedno dovoli iz tega računalnika*: to boš potreboval, če kdaj pozabiš PIN. Preveri, ali jo računalnik
vidi (za številko mora pisati `device`):

```
adb devices
```

Namesti aplikacijo:

```
adb install detel-android-0.1.0.apk
```

Dovoli ji, da tablico zaklene (priporočeno). Izpisati se mora `Success`:

```
adb shell dpm set-device-owner io.github.m0ti0n.detel/.Admin
```

| | Brez zadnjega ukaza | Z njim |
|---|---|---|
| DETEL se odpre ob vklopu | da, ko ga izbereš za začetno aplikacijo | da |
| Iz DETLA prideš samo s PIN-om | ne | da |
| Zaklenjenega zaslona ob vklopu ni | samo če je zaklepanje na *Brez* | da |
| Android se posodablja in znova zažene samo ponoči (od 1. do 5. ure) | ne | da |

Če piše, da so na tablici računi, jih odstrani in ponovi ukaz. Če to ne pomaga, tablico znova ponastavi.

### Prvi zagon

1. Na tablici odpri DETEL. Če Android pokaže, da si v celozaslonskem načinu, to potrdi.
2. Vpiši naslov strežnika, na primer `192.168.1.10`, in pritisni *Preizkusi povezavo*. Izpiše se različica DETLA. **Priporočen je naslov s `http` in vrati 8097**; te
   DETEL doda sam.
3. Izberi PIN za nastavitve tablice in ga shrani na varno mesto.
4. Če tablice nisi zaklenil z ukazom, Android vpraša, ali naj bo DETEL začetna aplikacija. Izberi *DETEL* in potrdi.
5. Prijavi se in pod *Nastavitve → Ta naprava* izberi stroj, ob katerem je tablica.
6. Tablico izklopi in vklopi: DETEL se mora odpreti sam.

Če se po izhodu v Android pokaže zaklenjen zaslon, povleci navzgor.

Nastavitve tablice odpreš s sedmimi dotiki levega spodnjega kota v štirih sekundah in PIN-om.

**HTTPS** (neobvezno): najprej namesti certifikat strežnika, kot piše v 6. poglavju, nato vpiši `https://NASLOV-STREZNIKA:8445`. Brez certifikata aplikacija napiše, da
certifikat strežnika ni veljaven, in DETLA ne odpre. Nekatere tablice pred tem zahtevajo zaklepanje zaslona. V tem primeru raje ostani pri `http`.

### WebView

DETEL na tablici riše *Android System WebView*. DETEL od različice 0.3.1 naprej dela že z različico 113, vendar naj ostane posodobljen; njegova različica je izpisana v nastavitvah tablice. Posodablja ga Trgovina Play, ki za to
navadno potrebuje račun Google. Dodaj ga šele **po** ukazu za zaklep: v nastavitvah tablice pritisni *Izhod v Android*, nato *Nastavitve → Gesla in računi → Dodaj račun*. Ko
končaš, pritisni gumb za začetni zaslon in DETEL je spet zaklenjen.

### Posodobi aplikacijo

Prenesi novo datoteko `.apk`, poveži tablico in zaženi (z novo številko). Nastavitve, prijava in zaklep ostanejo:

```
adb install -r detel-android-0.1.1.apk
```

Google od leta 2027 omejuje aplikacije razvijalcev, ki se pri njem niso prijavili. Namestitev z ADB po njegovih navodilih ostane mogoča.

### Pozabljen PIN

Z računalnikom, ki mu tablica že zaupa, zaženi spodnji ukaz. Tablica nato vpraša za nov PIN, vse drugo ostane:

```
adb shell am broadcast -n io.github.m0ti0n.detel/.ForgetPin
```

Če takega računalnika nimaš ali je odpravljanje napak USB izklopljeno, pomaga samo ponastavitev na tovarniške nastavitve.

### Odstrani

Zaklenjene aplikacije Android ne pusti odstraniti. Zato najprej v nastavitvah tablice pritisni *Odstrani zaklep tablice* in potrdi. Nato jo odstrani:

```
adb uninstall io.github.m0ti0n.detel
```

## Različica: preveri, posodobi, vrni prejšnjo

Skripta je že na strežniku in se posodablja sama.

**Preveri** (nič ne spremeni):

```
sudo bash /opt/detel/update.sh --check
```

**Posodobi** na najnovejšo:

```
sudo bash /opt/detel/update.sh
```

**Vrni** ali izberi točno določeno različico:

```
sudo bash /opt/detel/update.sh 0.1.0
```

* Pred vsako spremembo skripta shrani bazo v `/var/backups/detel`. Uporabniki, nastavitve in podatki ostanejo.
* Če starejša različica z novejšo bazo ne zna delati, skripta vrne tudi bazo od prej: **kar je bilo narejeno po posodobitvi, se izgubi**. Prej to pove in vpraša.
* Če se nova različica ne zažene, skripta sama vrne prejšnjo.

## Dobro je vedeti

| | |
|---|---|
| Sporočila DETLA | `journalctl -u detel -n 50` |
| Ponovni zagon | `sudo systemctl restart detel` |
| Nastavitve strežnika | `/opt/detel/config.json` |
| Varnostne kopije, vsako noč ob 2:30, hranijo se 30 dni | `/var/backups/detel` |
| Varnostna kopija takoj | `sudo detel-backup` |

Kopije so na istem disku kot DETEL, zato mapo kopiraj še na drug strežnik.

Obnovitev iz kopije (vse v DETLU se zamenja s kopijo):

```
sudo systemctl stop detel
```

```
sudo -u postgres dropdb detel
```

```
sudo -u postgres createdb -O detel -E UTF8 -T template0 detel
```

```
sudo cat /var/backups/detel/detel-2026-12-31.dump | sudo -u postgres pg_restore -d detel
```

```
sudo systemctl start detel
```
