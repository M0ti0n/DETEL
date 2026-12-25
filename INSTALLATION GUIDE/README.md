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
