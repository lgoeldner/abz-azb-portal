# Abstände und Overlays im Portal

Der [UI Style Guide](style-guide.md) legt Typografie, Farben und Komponenten fest. Dieser Guide ergänzt ihn um Abstände und Verhalten für Seiten, Listen und schwebende Panels.

## Abstände nach Funktion

Innerhalb einer Gruppe liegen zusammengehörige Elemente dicht beieinander. Zwischen Gruppen entsteht mehr Abstand, damit ihre Überschriften und Aktionen beim Überfliegen eindeutig zugeordnet werden können. Wiederholt sich eine Struktur, wiederholt sich auch ihr Abstand. Diese Abstufung folgt dem Prinzip der räumlichen Gruppierung. [Carbon Design System · Spacing](https://www.carbondesignsystem.com/building-blocks/foundations/spacing/overview)

| Beziehung | Ausgangswert im Portal |
| --- | --- |
| Titel und zugehörige Statuszeile | 4 px (`gap-1`) |
| Icon und Label, benachbarte Elemente innerhalb einer Zeile | 8–12 px (`gap-2`, `gap-3`) |
| Panel-Innenrand und Abstand zwischen gleichrangigen Gruppen | 16 px (`p-4`, `gap-4`) |
| Abstand zwischen Seitenabschnitten | 24–32 px (`gap-6`, `gap-8`) |
| Seitlicher Abstand zum Seiteninhalt | Der zentrale Rahmen in `App.tsx` setzt 24 px, ab `sm` 32 px. |

- Lass den Container über den Abstand zwischen seinen Kindern entscheiden, etwa mit `gap`. Ein Panel erhält einen gemeinsamen Innenrand. Die Zeile erhält zusätzlich ihren eigenen Innenabstand. Titel, Listen und Aktionen richten sich je nach Ebene an derselben Kante aus.
- Trenne die Größe eines Icons von seiner Klickfläche. Für eigenständige Icon-Buttons gilt die 44-px-Vorgabe aus dem Style Guide. Listenzeilen mit mehreren Textzeilen dürfen höher werden.
- Avatar und Fortschrittsring bilden zusammen die Konto-Pille. Beide sind 48 px groß und sitzen 6 px vom Rand entfernt. Die Pille und das aufgeklappte Menü haben einen Außenradius von 30 px. Im Menükopf sorgen 16 px Innenabstand und 16 px zwischen Avatar und Name für Platz. Einstellungen und Abmelden haben gefüllte, runde 56-px-Buttons. Darunter folgen die eigenen Beiträge.

## Popover und Bottom Sheet

- **Popover** für einen kurzen Überblick oder ergänzende Aktionen. Auf Desktop öffnet die Konto-Pille ein Popover über dem Auslöser. Die Seite bleibt bedienbar und ein Klick außerhalb schließt das Popover. Base UI übernimmt Ankerposition, Kollision mit dem Fensterrand, Escape und Fokusverwaltung. [Base UI · Popover](https://base-ui.com/react/components/popover)
- **Bottom Sheet** auf schmalen Viewports, wenn dieselben Inhalte mehr Platz und eine gut erreichbare Fläche brauchen. Das Sheet hat eine sichtbare Schließen-Aktion, Platz für die Safe Area und einen scrollbar begrenzten Inhalt. Der Kopf bleibt beim Scrollen sichtbar. Eine Wischgeste ergänzt die Schließen-Aktion. [Base UI · Drawer](https://base-ui.com/react/components/drawer)
- Bis 650 px öffnet sich das Kontomenü als Bottom Sheet am unteren Fensterrand, ab 651 px als Popover an der Pille. Plane die Höhe mit ein, damit die letzte Aktion auch in einem niedrigen Fenster oder im Querformat erreichbar bleibt.

## Verhalten aus `origin/ui-redesign` übertragen

1. Benenne das Verhalten am konkreten Element. Bei Luca Bovellis `Dock` in `deployables/portal/web/src/app/chrome/frame.tsx` ist das zum Beispiel die räumliche Verbindung zwischen Fortschrittsring und aufgeklapptem Bereich.
2. Setze das Verhalten mit den Komponenten und Styles des Portals um. Das Kontomenü nutzt die vorhandene Konto-Pille, die Farben und Schriftrollen des Portals sowie Base UI für die Interaktion. Die Überschrift der Beiträge und der Fortschrittsstatus bilden eine Gruppe. Beitragslisten und der Link „Meine Beiträge“ bleiben leicht zu finden.
3. Vergleiche beide Zustände im Browser. Prüfe bei 320/390 px, an der Grenze 650/651 px und auf Desktop, dazu in einem niedrigen Fenster. Teste leere und lange Listen, lange deutsche Titel, Tastaturfokus, Escape, Klick außerhalb und die Navigation aus dem Panel. Erfasse Vergleichsbilder mit Testdaten.

## Agent-Skills für UI-Arbeit

Die Zahlen sind Momentaufnahmen von skills.sh vom 6. Dezember 2026. Der Portal-Style-Guide bleibt bei allen Reviews maßgeblich.

| Skill | Einsatz im Portal | Installationen laut skills.sh | Installation |
| --- | --- | --- | --- |
| Impeccable | `layout` für Abstände, Gruppierung und Rhythmus. `critique` für einen UX-Durchgang anhand der geöffneten Oberfläche. | [463.900](https://skills.sh/pbakaus/impeccable/impeccable) | `npx skills add pbakaus/impeccable --skill impeccable` |
| Web Design Guidelines von Vercel | Code-Review für Fokus, Scrollverhalten, Touch-Ziele, Überlauf und reduzierte Bewegung. | [949.500](https://skills.sh/vercel-labs/agent-skills/web-design-guidelines) | `npx skills add vercel-labs/agent-skills --skill web-design-guidelines` |
| Frontend Design von Anthropic | Visuelle Richtung bei neuen Ansichten und Review von Hierarchie und Komposition anhand unserer bestehenden Typografie und Farben. | [1,2 Mio.](https://skills.sh/anthropics/skills/frontend-design) | `npx skills add anthropics/skills --skill frontend-design` |

Ein möglicher Prüfauftrag lautet „Prüfe die Abstände im Fortschrittsbereich bei 390 und 1280 px. Vergleiche Header, Listengruppen und Aktionen mit diesem Guide. Nenne konkrete Stellen, an denen Ausrichtung oder Gruppierung auseinanderfallen, und prüfe den Vorschlag im Browser.“
