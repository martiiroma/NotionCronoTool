# Fase 6 — Configuració del pla setmanal

*Registre del procés · 13–17/12/2026 · Documents de referència: [SPEC.md](../SPEC.md) (v1.6) i [README.md](../README.md)*

Aquest document explica com es va gestionar la fase 6 de NotionCronoTool: què es va demanar, quines decisions es van prendre i per què, com va evolucionar l'abast i com es va comprovar el resultat.

**Rols.** L'autor del repositori és el responsable del projecte: defineix els requisits, aprova cada pla, prova l'eina i decideix. Claude Code (Claude Opus) proposa els plans, escriu el codi i les proves automàtiques i documenta.

![Pestanya de configuració del pla setmanal, amb valors d'exemple](img/plan.png)

## 1. Petició

Després de la v1, les hores previstes de cada setmana eren en un fitxer de text (`config/plan.toml`). Canviar-les volia dir editar-lo a mà o demanar-ho a Claude Code. La petició: *una secció de «backoffice» dins l'eina per editar les hores, els grups dels blocs i les setmanes especials*, documentant el procés per mostrar-lo a GitHub.

## 2. Objectiu i criteris d'èxit

**Objectiu:** configurar el pla des de l'eina, amb la mateixa interfície, sense canviar res del que ja funcionava (cronòmetre, notes, enviament a Notion, vista setmanal).

| Criteri | Resultat |
|---|---|
| Crear un tipus de setmana, posar-hi hores i assignar-lo a un dilluns sense obrir cap fitxer | ✅ |
| No es perd cap dada: Notion no es toca i el pla actual es converteix al format nou amb totes les hores | ✅ |
| La fase es fa en unes 5,75 h de dedicació | ✅ 3 h (tres sessions d'una hora) |

## 3. Decisions

Cada decisió es va presentar amb alternatives i la va prendre el responsable del projecte.

| Decisió | Alternatives considerades | Triada | Per què |
|---|---|---|---|
| Com escriure el fitxer del pla | **A:** escriptor propi, sense dependències; es perden els comentaris escrits a mà · **B:** llibreria `tomlkit`, que els conserva | A | L'estructura és simple i, amb la pestanya, ja no caldrà editar el fitxer a mà. Una dependència menys a mantenir |
| Com representar les setmanes especials | **1:** com a la v1, hores pròpies per a cada data · **2:** tipus de setmana amb nom, assignats a dilluns amb un calendari | 2 | Un patró («Setmana amb curs presencial») es reutilitza triant-ne el nom, sense tornar a escriure les hores |
| On es creen els blocs | A l'eina · a Notion | Notion | L'eina no modifica propietats de Notion (norma del projecte). La pestanya només hi assigna hores i grups |
| Què passa amb les setmanes passades quan canvia un tipus | Totes canvien · triar «a partir d'un dilluns» | Preguntar en desar | La vista d'una setmana passada ha de mostrar el pla que hi havia aleshores. L'eina en guarda una còpia automàtica |
| Mínim setmanal (terra) | Un per grup · un per grup i tipus de setmana | Per tipus, opcional | Una setmana de vacances no ha de tenir el mateix mínim que una de normal. Si un tipus no en té, val el del grup |
| Grups | Fixos al codi · editables | Editables i comuns a totes les setmanes | Un grup nou ha d'aparèixer a la vista Setmana sense tocar codi |

## 4. Gestió del canvi

L'abast inicial (canvis 15–19 de l'[SPEC](../SPEC.md#9-registre-de-canvis)) es va ampliar tres vegades. Cada ampliació es va registrar amb el motiu i l'impacte en el temps abans de construir-la.

| # | Canvi | Origen | Impacte |
|---|---|---|---|
| 15–19 | Pestanya de configuració, tipus de setmana, grups editables, escriptor propi, blocs a Notion | Petició inicial i decisions de la secció 3 | 3–4 h (+ ~1 h pels tipus amb nom) |
| 20 | Canvis «a partir d'un dilluns» i calendari amb intervals | L'usuari, en revisar l'SPEC | ~45 min |
| 21 | Terra per tipus de setmana | L'usuari, en provar el pas 6.3 | ~45 min |
| 22 | Fitxers de la pàgina amb número de versió i avís «L'eina s'ha actualitzat» | Incidència en provar a Firefox (secció 7) | ~15 min |

Retall previst si el temps s'allargava: el pas 6.4 (grups editables). No va caldre.

## 5. Pla i execució

Cada pas va seguir el mateix cicle: pla curt → «ok» → construcció → prova manual de l'usuari → correccions → commit.

| Pas | Contingut | Commit |
|---|---|---|
| 6.1 | SPEC v1.5: objectiu, HU9, format nou del pla, supòsits i canvis | `92388e9` (13/12) |
| 6.2 | Lectura del format nou (i conversió del de la v1), validació i escriptura segura del pla, amb proves automàtiques | `bdeb447` (15/12) |
| 6.3 | Pestanya ⚙: tipus de setmana i calendari | `71e88d6` (16/12) |
| 6.3b | Terra per tipus (canvi 21) i més contrast a les subpestanyes | `b3342cf` (16/12) |
| 6.4 | Grups editables i pestanyes de grups de l'esfera generades des del pla | `eddcf8c` (17/12) |
| 6.5 | Fitxers amb versió (canvi 22), README, captura, aquest document i SPEC v1.6 | Commits del 17/12 |

## 6. Proves

- **Proves automàtiques (30):** conversió del format de la v1, tipus de setmana, terres, escriptura i relectura del fitxer, validacions (hores, dates, grups, el nom reservat «Altres»), canvis «a partir d'un dilluns» i desat amb detecció de conflictes. S'executen amb `.\.venv\Scripts\python.exe -m unittest -v` i no toquen mai el pla real.
- **Proves de la interfície en un entorn aïllat:** una còpia de l'eina amb el pla d'exemple, sense connexió a Notion, conduïda per un navegador automàtic (Edge i Firefox sense finestra) per revisar el disseny i els fluxos abans de cada prova manual.
- **Proves manuals de l'usuari** al seu navegador i amb el seu pla, al final dels passos 6.2, 6.3 i 6.4, seguint una guia pas a pas.
- **Xarxa de seguretat:** cada vegada que l'eina desa el pla, abans en guarda la versió anterior a `config/plan.backup.toml`. La guia de prova també proposava una còpia manual abans de la primera escriptura real, però no es va fer: la protecció va ser la còpia automàtica.

## 7. Incidències

| Incidència | Causa | Solució |
|---|---|---|
| Un bloc del pla real tenia dos noms diferents («PM» i «Project Management»), i unes hores previstes no es comptaven | Error antic del fitxer escrit a mà | La validació nova el va detectar. L'usuari el va corregir des de la pestanya, aplicant-ho a totes les setmanes |
| A Firefox, el camp del terra no deixava escriure | La pàgina feia servir una còpia antiga del codi (es va arreglar amb Ctrl+F5). No es va poder reproduir en un navegador net | Canvi 22: fitxers amb número de versió i avís quan l'eina s'actualitza |
| L'ordre de PowerShell per activar l'entorn virtual estava bloquejada | Política d'execució de Windows | Les ordres criden directament el Python de `.venv`. README i guia actualitzats |
| Concordança incorrecta en un missatge de confirmació | Error de redacció | Detectat i corregit per Claude Code a la prova amb el navegador automàtic, abans de la prova de l'usuari |
| Desordre dels grups en enviar-los al navegador | Flask ordenava alfabèticament les claus | Configuració per mantenir l'ordre del pla |

## 8. Resultat

- Pestanya ⚙ *Configuració del pla setmanal* amb tres seccions: **Tipus de setmana**, **Calendari** i **Grups**.
- El pla es desa només en prémer *Desa*, amb validació prèvia, còpia de seguretat, escriptura segura i avís si el fitxer ha canviat per una altra via.
- La vista Setmana mostra el nom del tipus de setmana i fa servir el pla nou sense reiniciar l'eina.
- Notion no es toca: l'eina continua escrivint només sessions.

## 9. Lliçons

- **Quan una eina passa de llegir dades a escriure-les, el risc canvia.** Les proves automàtiques i la còpia de seguretat es van planificar abans de la primera escriptura, no després.
- **Provar amb dades reals destapa errors antics.** La validació va trobar un error antic del pla que feia que unes hores previstes no es comptessin.
- **Les ampliacions d'abast es poden acceptar sense perdre el control** si cadascuna es registra amb motiu i cost abans de construir-la. Tres ampliacions i la fase va acabar per sota del pressupost.
- **Les incidències que no es poden reproduir també es poden resoldre**: si la causa probable és clara (una còpia antiga del codi), es pot eliminar perquè no torni a passar.
