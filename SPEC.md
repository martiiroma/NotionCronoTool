# SPEC — NotionCronoTool v1

*Versió 1.6 (final de la fase 6) · 17/12/2026 · Responsable: autor del repositori · Canvis respecte a la 1.0 a la secció 9*

## 1. Problema i objectiu

Segueixo un pla d'estudi amb hores previstes per bloc (PM, Python, SQL...). Sense un registre, la revisió del pla es fa de memòria i no és fiable.

**Objectiu:** registrar amb un clic el temps real que dedico a cada bloc, desar-lo a Notion i veure cada setmana les hores previstes davant de les reals.

**Criteris d'èxit del projecte**
- La v1 funciona el diumenge 22/11/2026.
- Registra totes les sessions de la setmana del 23/11.
- La construcció no passa de ~6 h de dedicació.

**Fase 6 (desembre 2026): configuració del pla des de l'eina**

Fins ara, canviar les hores previstes volia dir editar `config/plan.toml` a mà o demanar-ho a Claude Code. **Objectiu:** fer-ho des de l'eina, amb la mateixa interfície, sense canviar res del que ja funciona (cronòmetre, notes, enviament a Notion, vista setmanal).

*Criteris d'èxit de la fase 6*
- Puc crear un tipus de setmana nou, posar-hi hores i assignar-lo a un dilluns sense obrir cap fitxer ni Claude Code.
- No es perd cap dada: les sessions i les notes de Notion no es toquen, i el pla actual es converteix al format nou amb totes les seves hores.
- La fase es fa en unes 5,75 h de dedicació.

## 2. Usuari i context

- Un sol usuari (jo), a un sol ordinador Windows, amb l'eina oberta en una pestanya del navegador.
- Treballo en blocs d'1,5 a 3 h. Algunes sessions les registro a mà a Notion; l'eina ha de conviure amb aquestes files.

## 3. Abast

**Dins de la v1**
- Cronòmetre amb iniciar, pausar, reprendre i aturar.
- Límit automàtic de 3 h de temps actiu per sessió.
- Desar cada sessió a ⏱ Sessions, amb sensació i nota opcionals.
- Vincular una tasca de ✅ Tasques (opcional).
- Vista setmanal de previst davant de real.
- Arrencada amb un doble clic.

**Fora de la v1**
- Mòbil o altres dispositius.
- Editar o esborrar sessions des de l'eina (es fa directament a Notion).
- Diversos usuaris, inici de sessió, desplegament a internet.
- Estadístiques avançades o gràfics.

**Dins de la fase 6**
- Una pestanya de configuració del pla setmanal.
- Tipus de setmana amb nom (hores per bloc) i calendari que assigna un tipus a cada dilluns.
- Grups editables (nom, blocs i terra).
- Validacions, còpia de seguretat i escriptura segura de `config/plan.toml`.

**Fora de la fase 6**
- Crear, canviar el nom o esborrar blocs: es continua fent a Notion (opcions de `Bloc`).
- Editar els paràmetres de `[app]` (títol, límit de 3 h, missatge del límit, vídeo de fons).
- Historial de versions del pla més enllà d'una còpia de seguretat.
- Conservar els comentaris escrits a mà dins `plan.toml`.

## 4. Històries d'usuari i criteris d'acceptació

### HU1 — Iniciar una sessió
*Com a estudiant, vull triar un bloc i prémer «Inicia» per registrar el temps sense haver-hi de pensar.*
- [x] Hi ha un selector amb els blocs, que són les opcions de la propietat `Bloc` de Notion, en el mateix ordre (inicialment: PM, Python, SQL i bases de dades, Excel/Power BI online, Exercici de comandes, Portafoli, Cerca de feina, Tancament setmanal, Formació presencial, IT Academy). Un bloc nou afegit a Notion hi apareix sol.
- [x] Al costat del selector hi ha un camp opcional de **nota inicial** (per exemple, «Avui toca acabar el curs»), que es veu durant tota la sessió.
- [x] «Inicia» està desactivat fins que hi ha un bloc triat.
- [x] En iniciar, el cronòmetre mostra el temps actiu en format hh:mm:ss.
- [x] Durant la sessió, «Afegeix a la nota» permet escriure més text, que s'uneix a la nota inicial.
- [x] Només hi pot haver una sessió activa alhora.

### HU2 — Pausar i reprendre
*Com a estudiant, vull poder pausar el cronòmetre si m'interrompen, sense tancar la sessió.*
- [x] Amb una sessió activa, hi ha un botó «Pausa». En pausa, es converteix en «Reprèn».
- [x] En pausa, el cronòmetre s'atura i la pantalla ho indica clarament.
- [x] Hi pot haver diverses pauses dins la mateixa sessió.
- [x] En aturar, el total de minuts en pausa es desa a `Pausa (min)`.

### HU3 — Aturar, revisar i enviar la sessió
*Com a estudiant, vull aturar la sessió, revisar-ne el resum i enviar-la a Notion quan estigui a punt.*
- [x] En aturar, s'obre un modal amb el resum: bloc, temps actiu en hores i minuts (per exemple, «1 h 25 min») i nota final.
- [x] La nota final uneix la nota inicial i el text afegit durant la sessió. Si només n'hi ha un, és aquest.
- [x] El modal té un selector de **sensació** opcional (Peatge, Neutre, Plaer), amb el mateix component de vidre que el selector de blocs.
- [x] «Envia» crea la fila a ⏱ Sessions amb `Sessió` = «Bloc · dd/mm», `Bloc`, `Franja` (inici i final), `Pausa (min)`, `Nota`, `Sensació` i `Origen` = Eina.
- [x] «Cancel·la» torna a la pantalla principal: la sessió queda pendent, la nota es pot retocar i «Revisa i envia» torna a obrir el modal. No es pot iniciar una sessió nova fins que s'envia o es descarta.
- [x] «Descarta» (amb confirmació) elimina la sessió pendent sense enviar res.
- [x] Les `Hores` que calcula Notion coincideixen amb el temps actiu del cronòmetre (marge d'1 minut).

### HU4 — Límit de 3 hores
*Com a estudiant, vull que la sessió s'aturi sola a les 3 h, per si me n'oblido i per recordar-me que he de descansar.*
- [x] Quan el temps actiu arriba a 3:00:00, la sessió s'atura i es desa sola, com a HU3.
- [x] El temps en pausa no compta per al límit.
- [x] Apareix un missatge visible amb to amè, que m'anima a descansar i continuar més tard o l'endemà. El text és provisional i es pot canviar a `config/plan.toml`.
- [x] Si la pestanya no és visible, surt també una notificació del navegador (si he donat permís).

### HU5 — No perdre cap sessió
*Com a estudiant, no vull perdre una sessió per haver tancat la pestanya o perquè Notion falli.*
- [x] Si tanco o recarrego la pestanya amb una sessió activa o en pausa, en tornar-la a obrir la sessió continua amb el temps correcte.
- [x] Si tanco o recarrego la pestanya amb una sessió pendent d'enviar, en tornar-la a obrir la sessió hi continua.
- [x] Si Notion no respon en enviar, la sessió es guarda en un fitxer local i es torna a enviar automàticament quan Notion respon.
- [x] Els errors es mostren en català i amb llenguatge clar (sense codis tècnics).

### HU6 — Vincular una tasca
*Com a estudiant, vull vincular, si cal, la sessió a una tasca de Notion.*
- [x] Al modal de final de sessió, un selector opcional amb cerca per nom (sense distingir majúscules ni accents) mostra les tasques de ✅ Tasques que no estan en estat Fet, Done ni Arxivat, ordenades alfabèticament. L'opció «Sense tasca» desfà la tria.
- [x] Triar una tasca és opcional: puc iniciar la sessió sense tasca.
- [x] Si en trio una, l'eina l'assigna sola a la relació `Tasca` de la fila, sense que hagi d'anar a Notion.

### HU7 — Previst davant de real
*Com a estudiant, vull veure cada setmana si arribo a les hores previstes.*
- [x] Dues pestanyes amb icona sobre el títol: 📌 Inici (cronòmetre) i 📅 Setmana.
- [x] La vista Setmana mostra la setmana actual (de dilluns a diumenge) amb una taula per bloc: hores previstes, hores reals (fórmula `Hores`) i diferència.
- [x] L'esfera del cronòmetre mostra un grup cada vegada (pestanyes PM · Dades · Altres): una porció per bloc, amb un arc pàl·lid (previst) i un d'intens (real). En passar-hi el ratolí surt el nom; en clicar-la, una llegenda amb previst, real, diferència i la sensació més habitual de la setmana (si n'empaten dues, totes dues).
- [x] Les hores reals inclouen totes les files de ⏱ Sessions de la setmana, tant `Manual` com `Eina`.
- [x] Les hores previstes surten de `config/plan.toml`, segons el tipus de setmana.
- [x] Hi ha dos totals amb el terra marcat: **PM** (terra 10 h) i **Dades** (terra 8 h). Dades = Python + SQL i bases de dades + Excel/Power BI online + Exercici de comandes + IT Academy + Formació presencial.
- [x] Puc anar a la setmana anterior i a la següent.

### HU8 — Arrencar fàcil
*Com a estudiant, vull obrir l'eina sense haver d'escriure ordres.*
- [x] Un doble clic a `start.bat` engega el servidor i obre la pàgina al navegador.
- [x] El `README.md` explica com instal·lar-la i fer-la servir, pensat per a algú que no programa.

### HU9 — Configurar el pla setmanal (fase 6)
*Com a estudiant, vull canviar el meu pla d'hores des de l'eina, sense editar fitxers ni demanar-ho a Claude Code.*
- [x] Una tercera pestanya, al costat de 📌 Inici i 📅 Setmana, amb icona d'engranatge. El títol «Configuració del pla setmanal» surt en passar-hi el ratolí o el focus del teclat, i el llegeix el lector de pantalla.
- [x] **Tipus de setmana:** puc crear-ne un de nou (en blanc o com a còpia d'un altre), canviar-ne el nom, editar-ne les hores per bloc i esborrar-lo amb confirmació. Un dels tipus és el **per defecte** i no es pot esborrar.
- [x] Els blocs de cada tipus són les opcions de `Bloc` de Notion. Les hores són ≥ 0 i admeten decimals (per exemple, 1,5). Mentre edito, veig el total de cada grup al costat del seu terra i el total de la setmana.
- [x] **Terra per tipus:** cada tipus pot tenir un terra propi per a cada grup (per exemple, PM 0 h en una setmana de vacances). Si el deixo buit, fa servir el terra general del grup. La vista Setmana fa servir el terra del tipus de la setmana.
- [x] **Canvis a partir d'una data:** si deso canvis (d'hores o de terres) d'un tipus que ja s'ha fet servir en setmanes passades, l'eina em pregunta si s'apliquen a totes les setmanes o només a partir d'un dilluns (per defecte, el de la setmana actual). En el segon cas, guarda les hores anteriors en una còpia («Nom (fins al dd/mm/aaaa)») i l'assigna a les setmanes passades que feien servir el tipus, de manera que el seu previst no canvia.
- [x] **Calendari:** assigno un tipus a un dilluns concret o a un interval de dilluns (de… a…) i veig la llista de setmanes assignades. Puc canviar o treure una assignació. Les setmanes sense assignació fan servir el tipus per defecte. Si esborro un tipus assignat, l'eina m'avisa i aquelles setmanes tornen al tipus per defecte.
- [x] **Grups:** puc crear-ne, canviar-los el nom, esborrar-los, canviar-ne l'ordre, fixar-ne el terra general i assignar-hi blocs. Cada bloc és com a màxim a un grup; els que no en tenen surten a «Altres», un nom reservat. Si esborro un grup, els seus blocs passen a «Altres»; si li canvio el nom, els terres propis dels tipus el segueixen.
- [x] Si el pla fa servir un bloc que no existeix a Notion, l'eina ho marca i em deixa passar-ne les hores a un bloc existent o esborrar-lo.
- [x] Els canvis només es desen en prémer «Desa». Si surto de la pestanya amb canvis sense desar, l'eina m'avisa.
- [x] Abans de desar, l'eina guarda una còpia de la versió anterior a `config/plan.backup.toml`. Si `plan.toml` ha canviat fora de l'eina mentre tenia la pestanya oberta, no el sobreescriu i m'avisa.
- [x] Després de desar, la vista Setmana fa servir el pla nou sense reiniciar el servidor: mostra el nom del tipus de setmana i les pestanyes de grups de l'esfera surten de la configuració.
- [x] L'eina no toca Notion en cap moment: ni les sessions, ni les notes, ni les propietats.

## 5. Model de dades a Notion

**⏱ Sessions** (l'eina hi escriu)

| Propietat | Tipus | Qui l'omple |
|---|---|---|
| Sessió | Títol | Eina («Bloc · dd/mm», per exemple «Python · 20/11») |
| Bloc | Select (10 opcions) | Eina |
| Franja | Data amb inici i final, amb hora | Eina |
| Pausa (min) | Número | Eina |
| Hores | Fórmula: (franja − pausa) / 60 | Notion, només lectura |
| Tasca | Relació amb ✅ Tasques | Eina: hi escriu la tasca que l'usuari tria al selector. Triar-ne una és opcional per a l'usuari; si no en tria cap, queda buida |
| Sensació | Select: Plaer, Neutre, Peatge | Eina, opcional |
| Nota | Text | Eina, opcional (nota inicial + text afegit durant la sessió) |
| Origen | Select: Manual, Eina | Eina (sempre «Eina») |

**✅ Tasques** (només lectura): `Nom` (títol), `Estat` (status).

**Variables de `.env`:** `NOTION_TOKEN`, `NOTION_SESSIONS_DS_ID`, `NOTION_TASKS_DS_ID`.

## 6. Configuració: `config/plan.toml`

Conté el missatge del límit de 3 h, els grups (PM, Dades), els terres, els tipus de setmana amb les hores previstes i el calendari que assigna un tipus a cada dilluns. Des de la fase 6 s'edita des de l'eina (HU9); es pot continuar editant a mà.

> Les hores reals de cada usuari són al seu `config/plan.toml`, que **no es publica** (és a `.gitignore`). Al repositori hi ha `config/plan.example.toml`, amb la mateixa estructura i valors d'exemple com aquests:

| Bloc | Setmana tipus | Setmana amb curs presencial (exemple) |
|---|---|---|
| PM | 10 | 8 |
| Python | 4 | 2 |
| SQL i bases de dades | 3 | 2 |
| Excel/Power BI online | 2 | 1 |
| Exercici de comandes | 1 | 1 |
| Formació presencial | 0 | 10 |
| Portafoli | 2 | 1 |
| Cerca de feina | 1 | 1 |
| Tancament setmanal | 0,5 | 1 |
| IT Academy | 0 | 0 |

- Qualsevol setmana sense tipus assignat fa servir el tipus per defecte («Setmana tipus»).
- Els tipus s'assignen per data d'inici (dilluns) al calendari.

**Estructura des de la fase 6** (resum; els grups i `[app]` no canvien):

```toml
[plan]
default_week_type = "Setmana tipus"

[week_types."Setmana tipus"]
"PM" = 10
"Python" = 4
# ... un valor per bloc

[week_types."Setmana amb curs presencial"]
"PM" = 8
"Formació presencial" = 10
# ...

# Opcional: terra propi d'un tipus per a un grup (si no n'hi ha, val el del grup)
[floors."Setmana amb curs presencial"]
"PM" = 6

[calendar]
"2027-01-04" = "Setmana amb curs presencial"

# Només si el tipus per defecte ha canviat «a partir d'una data»:
# les setmanes sense assignació anteriors a cada dilluns fan servir aquest tipus.
[default_history]
"2026-12-14" = "Setmana tipus (fins al 13/12/2026)"
```

**Conversió del format de la v1.** L'eina continua llegint el format antic (`[weeks.default]` i setmanes especials per data). En desar des de l'eina per primera vegada, el converteix: `default` passa a ser el tipus «Setmana tipus» i cada setmana especial passa a ser un tipus propi («Setmana del dd/mm/aaaa»), ja assignat al seu dilluns i amb les mateixes hores.

## 7. Fases

| Fase | Contingut | Històries | Prova manual (resum) |
|---|---|---|---|
| 0. Preparació | Entorn virtual, git, `.gitignore`, `.env.example`, integració de Notion (guiada pas a pas), prova de connexió que llegeix el nom de ⏱ Sessions | — | El servidor arrenca i mostra «Connectat a ⏱ Sessions» |
| 1. Cronòmetre local | Selector de bloc, iniciar, pausar, reprendre, aturar, límit de 3 h; sense Notion encara | HU1 (part local), HU2, HU4 | Una sessió curta amb una pausa; límit provat amb un temps reduït de prova |
| 2. Desar a Notion | Modal de final de sessió (resum, sensació, Envia / Cancel·la / Descarta), crear la fila en enviar, recuperació en recarregar, cua local si Notion falla | HU1, HU3, HU5 | La fila apareix a Notion amb les Hores correctes; recarregar a mitja sessió no la perd |
| 3. Tasques | Selector de tasques amb cerca | HU6 | La sessió queda vinculada a la tasca triada |
| 4. Previst davant de real | Lectura de la setmana i de `plan.toml`, taula i totals | HU7 | Els totals coincideixen amb la vista «Per bloc» de Notion |
| 5. Tancament | `start.bat`, `README.md` per al portafoli, captura de pantalla | HU8 | Obrir l'eina amb doble clic des de zero |
| 6. Configuració del pla | 6.1 SPEC v1.5 · 6.2 lectura, validació i escriptura del pla, amb proves automàtiques · 6.3 pestanya de configuració: tipus de setmana i calendari · 6.4 grups editables i pestanyes de grups dinàmiques · 6.5 README, captura amb valors d'exemple i `docs/fase-6-configuracio-pla.md` | HU9 | Crear un tipus nou, assignar-lo a un dilluns i veure'l a la vista Setmana; el pla antic es converteix sense perdre hores |

## 8. Supòsits (revisar si algun no és correcte)

1. El temps actiu exclou les pauses; el límit de 3 h compta només el temps actiu.
2. Una pausa no té límit de durada. La sessió s'acaba quan l'aturo o quan arriba a les 3 h actives.
3. La setmana va de dilluns a diumenge; les sessions de diumenge compten per a aquella setmana.
4. La notificació del navegador demana permís la primera vegada; si dic que no, només surt el missatge a la pàgina.
5. El missatge del límit de 3 h és provisional fins que en definim el to.
6. Per provar el límit de 3 h a la fase 1, es pot reduir temporalment a la configuració (per exemple, a 1 minut).
7. *(Fase 6)* Canviar les hores d'un tipus de setmana canvia el previst de totes les setmanes que el fan servir, **llevat que** en desar triï «només a partir d'un dilluns»: llavors les setmanes anteriors conserven el previst que tenien (HU9).
8. *(Fase 6)* La configuració s'edita des d'una sola pestanya alhora. Si el fitxer canvia per una altra via, l'eina no el sobreescriu (HU9).
9. *(Fase 6)* Els grups (quins blocs hi ha a cada grup, l'ordre i el terra general) són comuns a totes les setmanes, també les passades: no s'hi aplica «només a partir d'un dilluns». Les hores de cada bloc no canvien; només com s'agrupen.

## 9. Registre de canvis

### v1.1 — 20/11/2026 (revisió de la UI de la fase 1)

| # | Canvi | Abans (v1.0) | Motiu |
|---|---|---|---|
| 1 | El camp del costat del bloc és la **nota inicial** | Era la descripció i feia de títol de la fila | En provar la UI, la descripció i la nota es confonien. Una sola nota que creix durant la sessió és més natural |
| 2 | Títol de la fila: **«Bloc · dd/mm»** | Descripció o nom del bloc | Com que la descripció passa a ser nota, cal un títol fix; amb la data, les files es distingeixen d'un cop d'ull |
| 3 | La fila es crea **en prémer «Envia»** al modal | Es creava en prémer «Inicia» i es completava en aturar | El nou flux de revisió (Envia / Cancel·la) no deixa files a mig fer a Notion. La sessió es guarda al navegador fins que s'envia (HU5) |
| 4 | **Modal de final de sessió** amb resum, Envia, Cancel·la i Descarta | Tres botons de sensació, nota i «Ometre» | Permet revisar abans d'enviar i corregir la nota |
| 5 | Sensació amb un **selector de vidre** dins el modal | Tres botons, «un sol clic» | Coherència visual amb el selector de blocs. Passa de 1 a 2 clics; acceptat |
| 6 | Selectors de vidre fets a mida | Selector natiu del navegador | El natiu no es pot fer de vidre; el component es reaprofita per a sensació (fase 2) i tasques amb cerca (fase 3) |

**Impacte en el pressupost:** el selector a mida i el modal allarguen el projecte uns 45–60 min respecte a la previsió inicial. Acceptat el 20/11/2026.

### v1.2 — fase 3 (tasques)

| # | Canvi | Abans | Motiu |
|---|---|---|---|
| 7 | El selector de tasca és **al modal** de final de sessió | La v1.0 no en fixava el lloc | En acabar ja saps en què has treballat de veritat; un sol lloc nou i la pantalla principal neta |
| 8 | Les tasques acabades es filtren **a l'eina**, no amb un filtre de Notion | — | Un filtre de Notion sobre un estat que no existís donaria error; filtrant a l'eina, no passa res |

### v1.3 — fase 4 (previst davant de real)

| # | Canvi | Abans | Motiu |
|---|---|---|---|
| 9 | Els blocs del selector surten de les opcions de `Bloc` a **Notion** | Llista fixa de 10 blocs a `plan.toml` | Un bloc nou a Notion apareix sol. L'eina continua sense crear mai opcions: abans d'escriure comprova que el bloc existeix |
| 10 | Vista setmanal en una **pestanya** amb l'esfera del cronòmetre per grups, *tooltip* i llegenda al clic | Una vista amb una fila per bloc | Coherència amb la interfície i lectura d'un cop d'ull; la taula es manté com a vista detallada i accessible |
| 11 | La llegenda mostra la **sensació més habitual** de cada bloc a la setmana | — | Afegeix el «com» al «quant» sense estadístiques avançades |
| 12 | Les hores reals sumen la fórmula **`Hores`** de Notion | — | Els totals coincideixen exactament amb la vista «Per bloc» de Notion |

**Impacte en el pressupost:** la vista per pestanyes i l'esfera interactiva afegeixen ~1 h a la fase 4. Acceptat el 21/11/2026.

### v1.4 — fase 5 (tancament)

| # | Canvi | Abans | Motiu |
|---|---|---|---|
| 13 | El pla d'hores personal (`config/plan.toml`) queda fora del repositori; es publica `config/plan.example.toml` | El pla real era al repositori | El repositori és públic. L'historial es va netejar abans de publicar-lo (sense noms ni hores reals) |
| 14 | `start.bat` crida `launcher.py`: arrenca sense *debug*, obre el navegador quan el servidor respon i, si l'eina ja està en marxa, només obre el navegador | Un sol `start.bat` | Les comprovacions i les esperes són més clares i segures en Python |

**Tancament de la v1:** totes les històries d'usuari (HU1–HU8) superen la seva prova manual. Resultat respecte als criteris d'èxit (§1): v1 operativa el 22/11/2026 ✅; registre de la setmana del 23/11 en curs ⏳; construcció en menys de 8 h davant de les ~6 h previstes ⚠️, per canvis d'abast acceptats i documentats en aquesta secció.

**Actualització 07/12/2026:** criteri d'èxit 2 complert ✅. Del 23 al 27/11 es van registrar 14 sessions amb l'eina i cap a mà.

### v1.5 — fase 6 (configuració del pla) · 13/12/2026

| # | Canvi | Abans | Motiu |
|---|---|---|---|
| 15 | El pla es configura des d'una **pestanya de l'eina** (HU9) | S'editava `plan.toml` a mà o amb Claude Code | Fer canvis i ampliacions del pla sense eines tècniques |
| 16 | **Tipus de setmana amb nom**, assignats a dilluns des d'un calendari | Una setmana tipus i setmanes especials amb hores pròpies per data | Reutilitzar un patró de setmana (per exemple, «amb curs presencial») triant-ne el nom, sense tornar a escriure les hores. Decisió de l'usuari (opció 2) |
| 17 | **Grups editables**; les pestanyes de grups de l'esfera surten de la configuració | Pestanyes PM · Dades · Altres fixes a la plantilla HTML | Un grup nou ha d'aparèixer a la vista Setmana sense tocar codi |
| 18 | L'eina escriu `plan.toml` amb un **escriptor propi** (sense dependències noves); els comentaris escrits a mà no es conserven i l'eina hi escriu els seus | Només es llegia, amb `tomllib` | Opció A, triada per l'usuari: l'estructura és simple i ja no caldrà editar el fitxer a mà. Una llibreria que conservés els comentaris (`tomlkit`) afegiria una dependència |
| 19 | Els blocs **continuen creant-se a Notion**; la configuració només hi assigna hores i grups | — | L'eina no modifica propietats de Notion (`CLAUDE.md`). Es valida que cada bloc del pla existeixi a Notion, perquè el mateix bloc amb dos noms diferents dins el pla feia que les seves hores no es comptessin |
| 20 | En desar un tipus, puc aplicar els canvis **només a partir d'un dilluns**; l'eina conserva les hores anteriors en una còpia per a les setmanes passades. El calendari admet **intervals** de dilluns | Editar un tipus canviava també el previst de les setmanes passades | Petició de l'usuari en revisar l'SPEC: la vista Setmana d'una setmana passada ha de mostrar el pla que hi havia aleshores |
| 21 | **Terra per tipus de setmana**, opcional: si un tipus no en té, val el terra general del grup | El terra era del grup i valia igual per a totes les setmanes | Petició de l'usuari en provar el pas 6.3: una setmana de vacances no ha de tenir el mateix mínim que una setmana normal |
| 22 | Els fitxers de la pàgina es demanen amb un **número de versió**, i si l'eina s'actualitza amb una pestanya oberta surt l'avís «L'eina s'ha actualitzat: recarrega la pàgina» | El navegador podia fer servir una còpia antiga del codi | En provar el pas 6.3 a Firefox, el camp del terra no deixava escriure fins a recarregar amb Ctrl+F5: la pàgina barrejava codi vell i nou |

**Impacte en el pressupost:** la fase 6 s'estima en 3–4 h; els tipus de setmana amb nom (canvi 16) hi afegeixen ~1 h i els canvis a partir d'una data (canvi 20), ~45 min. Acceptat el 13/12/2026. El terra per tipus (canvi 21) hi afegeix ~45 min més; acceptat el 16/12/2026. Si la fase s'allarga, el primer retall és el pas 6.4 (grups editables). El canvi 22 és petit (~15 min) i no es va retallar res.

**Tancament de la fase 6 (17/12/2026):** HU9 supera la seva prova manual, amb els passos 6.2 a 6.4 provats per l'usuari i 30 proves automàtiques del pla. Resultat respecte als criteris (§1): crear, omplir i assignar un tipus de setmana sense obrir cap fitxer ✅; cap dada perduda (l'eina no escriu a Notion i el pla real es va convertir al format nou amb totes les hores) ✅; unes 3 h de dedicació, segons l'estimació de l'usuari, davant de les ~5,75 h previstes ✅. El registre del procés és a `docs/fase-6-configuracio-pla.md`.
