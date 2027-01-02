# DETEL: navodila za uporabo

DETEL je za ljudi ob strojih. Operater laserja ali plazme vidi, kaj čaka na razrez, in potrdi, kaj je izrezano. Operater krivilnega stroja
odpira risbe in 3D modele ter jih meri. Dela na tablici s prsti ali pisalom, pa tudi na računalniku.

DETEL v KOS in v mapo z risbami **ničesar ne zapiše**. V mapo laserja shrani samo program, ki ga zavrtiš, in program za en sam kos; izvirnega ne spremeni nikoli. GNEZDU sporoči samo, katere table se režejo in katere so izrezane.

Namestitev je v [INSTALLATION GUIDE](INSTALLATION%20GUIDE/README.md).

## Prijava

Prijavi se z imenom in geslom, ki ti ju da skrbnik. Prijava na tablici velja 30 dni. Zgoraj desno je tvoje ime: tam se odjaviš ali spremeniš geslo.

## Stroji

Na levi ima vsak stroj svoj gumb. Številka na gumbu pove, koliko tabel čaka.

Seznam ob gumbih skriješ in spet pokažeš z gumbom levo zgoraj ob naslovu. Na pokončni tablici se seznam odpre čez sliko.

## Laser in plazma

### Seznam

* **Čaka**, **Izrezano**, **Slabi:** kaj je še za razrez, kaj je potrjeno in kateri kosi so prijavljeni za ponovni razrez.
* **Naloga**, **Del**, **Naročilo**, **Material:** po čem je seznam urejen in po čem iščeš. Iskanje gleda čakajoče in izrezane table. Če iskanega ni, DETEL ponudi, kje drugje je.
* Če je bilo naročilo najprej **ponudba**, šteje zanj tudi vse, kar je bilo zgnezdeno in izrezano pod številko ponudbe. Ta piše zraven številke naročila; iščeš lahko po obeh.
* Pod **Material** sta dva menija: v enem izbereš material, v drugem debelino. Nastavi enega ali oba. Po potrjeni tabli se odpre naslednja iz istega izbora. Ko v izboru ni nobene več, DETEL to pove in ne odpre table iz drugega materiala. S355JR je pod S355, natančno ime piše pri tabli.
* Nov program v mapi stroja se pokaže sam, običajno v nekaj sekundah.

### Tabla

| | |
|---|---|
| **Program NC** | odpre se najprej: tabla, narisana iz programa, točno to bo stroj rezal. Številka na kosu je vrstni red rezanja. Drsnik gre **po kosih** ali **po rezih**: zeleno je izrezano, oranžno je naslednje. Dotakni se kosa, da vidiš, čigav je, in odpri njegovo risbo |
| **Razpored** | kaj je na tabli; barva pomeni naročilo. Dotakni se kosa, da vidiš, čigav je, in odpri njegovo risbo. **Imena** skrije ali pokaže številke na kosih |
| **Poročilo** | poročilo gnezda z deli, masami in ostankom; lahko ga natisneš. Časov rezanja v programu ni, zato jih ni v poročilu |

**Program je enak razporedu** pomeni, da je v programu vsak kos iz GNEZDA in nič drugega. Kadar DETEL prepozna drugačno število kosov, to napiše.

### Zavrti program (laser)

Kadar kos ali majhno gnezdo ne gre na ostanek, kot je narisano, ga lahko zavrtiš.

1. Odpri **Program NC** in pritisni **Zavrti**. Izberi 90°, 180° ali 270° in poglej, kako bo ležalo in koliko prostora potrebuje.
2. **Shrani:** v mapi stroja nastane nov program, na primer `19_1_R90.CNC`. Izvirni ostane, kot je.
3. Na stroju naloži zavrteni program. V DETLU začneš in potrdiš isto tablo kot vedno; tako je označena tudi v GNEZDU.

* V seznamu ima taka tabla oznako **↻ 90°**. Zavrtenega programa ni v seznamu posebej, ker je to ista tabla. Odpri jo in pod **Program NC** izberi **90°**. Rumena oznaka pomeni, da je
  zavrteni program star.
* Zavrti se samo lega kosov, zato je vsak kos izrezan enako kot prej. Rez ostanka je izpuščen, ker velja za prvotno tablo.
* Če zavrteno ne gre na tablo ali mizo, DETEL to pove in ne shrani ničesar.
* **Preden prvič režeš zavrten program, preizkusi en majhen kos na odpadku.**
* Če se izvirni program pozneje spremeni, DETEL opozori, da je zavrteni star. Zavrti ga znova.
* Zavrtenih programov DETEL ne briše. Ko umakneš izvirnega, umakni tudi tega z `_R90`.

### Program samo za en kos (laser)

Kadar moraš izrezati samo en kos s table, na primer ker je bil prvi slab, iz programa narediš novega, v katerem je samo ta kos v vogalu 0,0.

1. Odpri **Program NC**, tapni kos na tabli in pritisni **Samo ta kos**. Pri slabem kosu pod *Slabi* je tam tudi **Program samo za ta kos**.
2. Poglej, kako bo ležal in kako velika mora biti plošča. Če gre bolje na ostanek obrnjen, izberi 90°, 180° ali 270°.
3. **Shrani:** v mapi stroja nastane nov program, na primer `21_1_K3.CNC` (kos številka 3 s table 21_1). Izvirni ostane, kot je.
4. Na stroju naloži novi program. V seznamu je kot svoja tabla pri isti nalogi: **Začni rez** in **Izrezano** kot vedno.

* Kos je izrezan enako kot na prvotni tabli: isti rezi, uvodi, gravura in tehnologija. V vogalu 0,0 je rob vsega, kar se reže, z uvodi vred.
* Če je bil ta kos prijavljen kot slab, se prijava zapre, ko potrdiš **Izrezano**. Kos šteje enkrat. V GNEZDU se ne spremeni nič.
* Če kos potrebuješ še enkrat, naredi program znova. Dobi ime `21_1_K3-2.CNC`.
* Ne gre, kadar ima kos skupen rez s sosednjim kosom: sam ne bi bil cel. Enako, kadar je tabla razdeljena na dva programa (`21_1A`, `21_1B`) in ima kos reze v obeh. DETEL to pove in ne shrani ničesar.
* Gravura in prebadanje vnaprej ostaneta, kot sta na prvotni tabli. Če se je kos začel v luknji sosednjega (skupni prebod), se zdaj prebode sam.
* **Preden nov program prvič režeš, ga preveri na stroju.**
* Teh programov DETEL ne briše. Ko jih ne potrebuješ več, jih umakni iz mape.

### Začetek in konec reza

* **Začni rez** pritisni, ko stroj začne rezati. Od takrat je tabla v GNEZDU zaklenjena in je nihče ne more več spremeniti. Deli še ne štejejo kot izrezani.
* **Izrezano:** tabla je narejena in odpre se naslednja. Če se ista tabla reže večkrat, šteje: 1 od 3, 2 od 3 …
* **Tabla z dvema programoma** (`21_1A` in `21_1B`): GNEZDO jo tako zapiše, kadar ima prebadanje vnaprej in so nekateri kosi na vrsti prvi. Najprej odreži A, potem na isti plošči B, z istim
  vogalom 0,0. DETEL po A sam odpre B, in če začneš B prej, te na to opozori. V GNEZDU je tabla izrezana, ko potrdiš oba. Potrditi moraš sam, ker ura pri teh programih ne teče. Zavrteti ju ni mogoče.
* Ko začneš naslednjo tablo, DETEL vpraša, ali je prejšnja izrezana. Tako je dovolj en pritisk na tablo.
* Če pozabiš potrditi: DETEL od GNEZDA izve, koliko časa se tabla reže, in jo po izteku (z desetino rezerve) sam potrdi. V seznamu piše, koliko časa še.
* Če se stroj ustavi, izberi **⋯ → Odloži tablo**. Ura takrat stoji. **Nadaljuj rez** jo spet požene.
* **⋯ → Že izrezano:** za tablo, pri kateri začetka nisi pritisnil. **⋯ → Rez se ni začel:** začetek je bil pomota, tabla v GNEZDU ni več zaklenjena.
* Če si se zmotil, takoj pritisni **Razveljavi** v vrstici spodaj. Pozneje: odpri tablo pod *Izrezano* in izberi **Ni izrezano**.
* Če je DETEL tablo potrdil po izteku časa, stroj pa jo še reže, izberi **Ni izrezano**: rez teče naprej in tabla ostane zaklenjena. Potem jo potrdi sam, ko je res izrezana.
* Če je DETEL povezan z GNEZDOM, se začetek in konec reza pokažeta tudi tam. Če GNEZDO takrat ne odgovarja, DETEL to pošlje pozneje.
* **Slab kos:** izberi kos, število in razlog. Prijava čaka pod *Slabi*, dokler je nekdo ne zapre z **Ponovno izrezano**.
* **⋯** ima še: nalogo reži prej ali kasneje, odloži tablo (na primer *Ni pločevine*).

### Ko se stroj ustavi

Odpri **Program NC**, izberi **Po rezih** in drsnik postavi na zadnji narejeni rez. Spodaj piše, kje nadaljevati (števca ali blok programa). **Zapiši: izrezano do tu** to shrani za
druge. **Koda** pokaže program z označeno vrstico, ob tabli ali pod njo. Podatek pred nadaljevanjem vedno primerjaj s krmilnikom.

## Krivljenje

1. Izberi naročilo. Pod njim so sklopi in v njih risbe, enako kot v KOS. Podsestavi so zamaknjeni.
2. Dotakni se risbe. Na naslednjo greš s puščico ali s potegom levo oziroma desno.
3. **Samo risbe s pločevino** skrije tiste, ki po kosovnici nimajo pločevine.

Oznaka ob risbi (na primer 4 / 7) pove, koliko kosov te risbe je že izrezanih od tistih, ki so v programih. Ko se začne krivljenje, piše, koliko je upognjenih.

### Potrjevanje krivljenja

**Ob risbi:** pritisni **Upognjeno** desno zgoraj. Za vsako pozicijo je predlagano število izrezanih kosov; popravi ga, če jih je manj, in potrdi.

**Po debelini, iz vseh naročil skupaj:**

1. Nad seznamom izberi **Debelina** (ali **Material**). **Za krivljenje** kaže vse, kar je izrezano in še ni upognjeno. V menijih pod tem lahko izbereš samo en material, samo eno debelino ali oboje.
2. Odkljukaj pozicije ali pritisni **Izberi vse** pri debelini. Dotik vrstice odpre risbo, puščici ob naslovu gresta po tem seznamu.
3. Pritisni **Upognjeno** pod seznamom.

* Če si se zmotil, takoj pritisni **Razveljavi**. Pozneje: pod *Upognjeno* izberi pozicijo in pritisni **Ni upognjeno**.
* **Brez krivljenja** (pod **⋯** ali ob risbi): ravna pozicija, ki se nikoli ne krivi. Ne pokaže se več med tistimi za krivljenje, tudi v drugih naročilih ne.
* **Vse** kaže tudi, kar še ni izrezano. Kar ni potrjeno pri laserju ali plazmi, je samo tam.
* **Slab kos** prijaviš tudi tukaj. Kos gre v ponovni razrez, novi pa spet čaka na krivljenje.

### Pozicije in pogledi na risbi

* **Lupa** nad risbo pokaže pozicije, ki imajo na risbi balonček ali svoj naslov (*Poz. 2*). Dotakni se pozicije: risba se poveča tja, pika pokaže, na kateri del kaže
  črta balončka. Če je pozicija na več mestih, pritisni še enkrat.
* V polje vpiši tudi drugo besedilo, na primer mero ali material, in potrdi.
* Ko risbo odpreš iz seznama po debelini, je pozicija pokazana takoj.
* **En pogled** (ali dvojni dotik na pogled) pokaže samo en pogled, ostalo zatemni. Puščici gresta na naslednjega, **Cel list** nazaj.
* Deluje, kadar so v datoteki prava besedila (DWG, DXF, večina PDF). Na skenu ne.

### Cel zaslon

Gumb z dvema puščicama narazen (nad risbo desno, pri 3D in tabli med gumbi za povečavo) da risbi, modelu ali tabli **cel zaslon**. Seznam, stroji in vrstice se skrijejo,
potrebno pa ostane na robu: puščici za prejšnjo in naslednjo risbo, **Slab kos**, **Upognjeno** ali **Začni rez**, povečava in **Orodja**. Orodja odpreš z dotikom, **Skrij** jih pospravi.

* Nazaj greš z gumbom levo zgoraj ali s tipko Esc.
* Na celem zaslonu risbo zamenjata samo puščici ob imenu. S prstom jo le premikaš, tudi če povlečeš do roba.
* Cel zaslon ostane, ko greš na naslednjo risbo, in tudi po ponovnem zagonu. Velja za to napravo.
* V brskalniku se skrijejo tudi njegove vrstice. Po ponovnem zagonu jih brskalnik spet pokaže, dokler ne tapneš gumba še enkrat.

### Datoteke in listi

Kadar ima risba več datotek ali več listov, jih izbereš v spustnem meniju nad risbo: ob njenem imenu ali, če tam ni prostora, ob lupi. Hitreje gre z **zavihki**: *Nastavitve → Ta naprava → Datoteke in listi risbe → Zavihki*.
Potem je vsaka datoteka in vsak list en dotik stran. Kar je vsem imenom skupno (številka risbe), na zavihkih ne piše.

### Merjenje

| Orodje | |
|---|---|
| **Mera** | izberi dve točki, dve črti ali krožnici: najkrajša razdalja, tudi poševno |
| **Mera X/Y** | izberi dve točki, nato pokaži, kam gre mera: nad ali pod njima meri vodoravno (X), levo ali desno navpično (Y) |
| **Ø in R** | izberi krog ali lok |
| **Lok** | izberi lok, na primer rob ukrivljene pločevine: dolžina po loku, spodaj še polmer in kot. Za cel krog napiše obseg |
| **Kot** | izberi dve črti |
| **Pomožna črta**, **Opomba** | črta čez cel list, besedilo s puščico |
| **Merilo** | izberi dve točki znane mere in vpiši pravo vrednost v milimetrih |
| **Briši** | tapni mero, črto ali opombo, da jo izbrišeš. Pri shranjeni tapni dvakrat, ker izgine vsem. **Razveljavi** vrne zadnjo neshranjeno |

* **Lovljenje** (spodaj, ko je orodje izbrano): vklopi ali izklopi, na kaj se točka lovi: konci, sredine, središča, presečišča, na črto, pomožne črte in kotirne črte.
  Na kotirne črte se na začetku ne lovi. Velja za to napravo.

* S prstom: pridrži, da se pokaže povečevalo, in spusti na pravi točki. Ko uporabiš pisalo, prsti samo še premikajo list.
* **Vedno velja mera, zapisana na risbi.** Merilo prebere DETEL sam, za vsak pogled posebej. Če ga pogled nima, počaka na eno znano mero. Če napiše, da ga risba ne
  potrjuje, najprej primerjaj eno zapisano mero.
* **Prelom:** če je dolg kos narisan s prelomom, DETEL to pove in pred mero napiše ≥. Kos je v resnici daljši, zato velja zapisana mera.
* Mere ostanejo, ko greš na drugo risbo. **Shrani** jih pokaže vsem.

### 3D

Gumb **3D** odpre model STEP iz mape naročila. Z enim prstom vrtiš, z dvema premikaš in povečaš.

* **Mera:** dotakni se dveh oglišč, robov, lukenj ali ploskev. Med luknjama meri od osi do osi, od luknje do roba pravokotno. Spodaj so še ΔX, ΔY in ΔZ.
* Pri pločevini spodaj pišejo debelina in pregibi: kot, notranji polmer in dolžina. Pri ceveh, vijakih in profilih debeline ni.
* Sestav lahko **razstaviš**. Spodaj so našteti njegovi deli: dotik del izbere, **dolg pritisk** (ali desni klik) pa ponudi **Izoliraj**, ki pokaže samo ta del, in
  **Odpri risbo**. **Nazaj na sklop** spet pokaže vse.
* Če modela v mapi ni, lahko odpreš datoteko STEP s tablice.

## Iskanje po strežniku (SOKOL)

Ko je SOKOL povezan, je njegov gumb levo pod stroji. Išče po vseh mapah na strežniku z datotekami, tudi po starih naročilih. Kaže risbe **DWG**, **DXF** in **PDF**.

1. Vpiši številko, ime ali mapo, lahko več besed skupaj. `16061002` najde tudi `1606-10-02`. Dokler ne vpišeš ničesar, so tu zadnje spremenjene risbe.
2. Datoteko **pridrži s prstom** ali jo klikni z **desnim gumbom**. Pokaže se, kje je. Deluje tudi navaden dotik.
3. Izberi **Odpri**. Risba se odpre na enakem mestu in z enakimi orodji za merjenje kot pri krivljenju. Puščici ob imenu gresta na naslednjo najdeno risbo.

* Taka risba ne spada k nobeni nalogi, zato tu ni gumbov **Upognjeno** in **Slab kos**, mere pa se ne shranijo. Ko DETEL zapreš, jih ni več.
* **Pazi, katera risba je prava:** v starih mapah so tudi stare različice. Mapa in datum pišeta pod imenom.
* Svetlejše datoteke DETEL najde, odpreti pa jih ne more, ker te mape ne vidi. Skrbnik jo lahko poveže.

## Nastavitve

Meni odpre gumb **DETEL** levo zgoraj.

* **Ta naprava:** kateri stroj je ob tej tablici, ali sme potrjevati samo na njem, velikost zaslona in gumbov, način dela in videz.
  * **Velikost zaslona:** na velikem zaslonu so gumbi in besedilo sami od sebe manjši, da ostane več prostora za risbo. Če niso pravi, izberi, koliko palcev meri zaslon po diagonali.
  * **Povečava** vse skupaj poveča ali pomanjša, če želiš drugače. Povečuje, dokler ostane dovolj prostora za risbo.
* **Zgodovina:** kdo je kaj naredil.

### Samo za skrbnika

* **Stroji in mape:** dodaj ali uredi stroje in vsakemu izberi mapo s programi NC. Spodaj je mapa z naročili in risbami.
* **Kdo vidi ta stroj:** pri stroju klikni *Uredi* in izberi *Vsi* ali *Samo izbrani* ter obkljukaj ljudi. Kdor ni izbran, na levi nima gumba tega stroja in na njem ne more
  ničesar potrditi. Število izrezanih kosov pri krivljenju vseeno vidi, slab kos pa lahko prijavi. Skrbniki vedno vidijo vse stroje.
* **Krmilnik:** za običajni laser in plazmo pusti *Vgrajeno*. Za drug stroj pritisni **Uvozi** in izberi datoteko stroja iz GNEZDA (`.gnezdo-machine.zip`, *Settings → Machines → Export machine*), potem
  shrani. V njej piše, kakšne kode ima program in ali ga DETEL sme zavrteti ali iz njega vzeti en kos. Pri *Drug krmilnik* DETEL programe samo prikaže.
* **Miza stroja:** pri laserju vpiši, kako velika je. Program se zavrti samo, če gre nanjo.
* **Naloge iz GNEZDA:** v GNEZDU pri stroju vklopi zapis datoteke naloge (*Settings → Machines → Folders → Also write a job file*) in nalogo znova shrani. Iz nje DETEL
  izve naročila, ponovitve in razpored. Za plazmo je to edini vir imen delov.
* **Povezave:**
  * **KOS:** naslov in ključ, ki ga narediš v KOS.
  * **GNEZDO:** naslov in ključ. V GNEZDU ga narediš pod *Settings → Administration → Status API keys*, s kljukico *May mark sheets as cut*.
    Pri vsakem stroju lahko izklopiš *Po izteku časa je tabla izrezana*.
  * **SOKOL:** samo naslov, ključa ni. Risbe iz mape z naročili se odprejo takoj. Za druge mape vpiši, kje so na strežniku DETLA; prej jih je treba priklopiti
    ([navodila za namestitev](INSTALLATION%20GUIDE/README.md#5-povezave)).
  * **Dostop za SOVO in AI:** ključ, s katerim SOVA ali AI agent bere slabe kose, table in krivljenje. Pokaže se samo enkrat. Spremeniti z njim ni mogoče ničesar.
    AI agentu lahko naročiš na primer: »Naredi poročilo o slabih kosih zadnjega tedna.«
* **Administracija:** uporabniki in varnostna kopija.

| Pravice | |
|---|---|
| **Samo ogled** | vidi vse, spremeni nič |
| **Operater** | potrjuje razrez in krivljenje, zavrti program za laser ali naredi program za en kos, prijavlja slabe kose, shranjuje mere |
| **Skrbnik** | vse, tudi stroji, mape in uporabniki |

## Aplikacija na tablici

Na tablici ob stroju se DETEL lahko odpre sam, čez cel zaslon, takoj ko tablico vklopiš. Kako jo pripraviš, piše v
[navodilih za namestitev](INSTALLATION%20GUIDE/README.md#7-aplikacija-za-tablico).

* **Temen zaslon:** ko tablice nekaj časa nihče ne uporablja, se zaslon zatemni. Prvi dotik ga samo zbudi in v DETLU ne naredi ničesar.
* **»DETEL se ne odziva«:** tablica nima povezave s strežnikom ali pa se DETEL še zaganja. Pod besedilom piše, zakaj. Ni ti treba narediti ničesar: ko je strežnik na voljo,
  se DETEL odpre sam. Če traja dlje, preveri Wi-Fi in strežnik.
* **Nastavitve tablice:** v štirih sekundah se sedemkrat dotakni **levega spodnjega kota** in vpiši PIN. Tam so naslov strežnika, čas do zatemnitve, PIN, Wi-Fi in izhod v
  Android. Po petih napačnih poskusih počakaj minuto.
* Tiskanja, prenosa datotek in odpiranja datotek STEP s tablice v aplikaciji ni. Za to uporabi DETEL na računalniku.

## Če kaj ne dela

| | |
|---|---|
| Programa ni v seznamu | Preveri mapo in končnice pri stroju. Program, starejši od nastavljenega števila dni, se ne pokaže. Meni DETEL → *Preveri mape strojev zdaj* |
| »Mape stroja trenutno ni mogoče brati« | Strežnik s programi ne odgovarja. Seznam je zadnji znani; ko se vrne, se osveži sam |
| Potrjena tabla spet čaka | V mapo je prišel drug program z istim imenom |
| Ni pozicij *Za krivljenje* | Table morajo biti potrjene kot izrezane. Vse ostalo je pod *Vse* |
| Tabla v GNEZDU ni označena | Nastavitve → Povezave → GNEZDO: tam piše, kaj čaka in katerih programov GNEZDO ne pozna |
| Zavrtenega programa ni mogoče shraniti | Mapa laserja je povezana samo za branje. Skrbnik znova zažene `detel-mapa.sh laser` in dovoli shranjevanje |
| SOKOL risbo najde, *Odpri* pa ne dela | DETEL te mape ne vidi: *Nastavitve → Povezave → SOKOL* |
| Risbe ni | V mapi `RISBE` naročila mora biti datoteka, ki se začne s številko risbe |
| Ni povezave s strežnikom | DETEL poskuša sam. Kar je potrjeno, je shranjeno |
