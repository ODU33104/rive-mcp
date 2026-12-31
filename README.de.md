# rive-mcp

**Rive-Animationen (`.riv`) von Claude aus erstellen, bearbeiten, prüfen, rendern und live in der Vorschau anzeigen: ohne Rive-Editor und ohne Abo. Der Server läuft auf Ihrem Rechner; die wenigen Zugriffe nach außen stehen unter [Netzwerkzugriff](#network-access).**

|  | Offizieller Rive-MCP | Offizielle Rive-CLI | Bild-zu-Maskottchen-Generatoren | **rive-mcp** |
|---|---|---|---|---|
| Offener Editor nötig | Ja (Desktop) | Nein | Nein | **Nein** |
| Erstellt `.riv` von Grund auf | Im Editor | Aus RML-Text | Aus einem Bild | **Aus einer JSON-Szenenspezifikation** |
| Bearbeitet vorhandene `.riv`-Dateien | Die geöffnete Datei | Nein | Nein | **Ja, verlustfrei** |
| Rendert Vorschauen, die die KI prüfen kann | — | Screenshots | — | **Frames, GIF/APNG/Video, Critique-Paket** |
| Lint / Reparatur / Runtime-Prüfung | — | Tests | — | **Ja** |
| Lokales Studio mit Chat zwischen Mensch und KI | Der Editor selbst | — | — | **Ja** |
| Lizenz | Rive-Tarif | Rive-Tarif | Kostenpflichtige Tarife | **FSL-1.1-MIT (Fair Source; jede Version wird nach 2 Jahren MIT)** |

Roadmap: [docs/ROADMAP.md](./docs/ROADMAP.md). `.riv`-Dateien prüfen Sie in der CI mit der [GitHub Action](./docs/github-action.md) oder im lokalen Studio im Tab „Verify“.

🌐 [English](./README.md) | [日本語](./README.ja.md) | [简体中文](./README.zh-CN.md) | [한국어](./README.ko.md) | [Español](./README.es.md) | [Français](./README.fr.md) | **Deutsch** | [Português (Brasil)](./README.pt-BR.md)

**Website: [rive-mcp.pages.dev](https://rive-mcp.pages.dev)**

[![rive-mcp on Glama](https://glama.ai/mcp/servers/ODU33104/rive-mcp/badges/score.svg)](https://glama.ai/mcp/servers/ODU33104/rive-mcp)

Alles, was sich dort bewegt, ist eine mit rive-mcp erstellte `.riv`-Datei. Sie können den Wal direkt auf der Seite im Studio öffnen und bearbeiten, ohne etwas zu installieren.

<p align="center"><a href="https://rive-mcp.pages.dev"><img src="docs/media/site-hero.gif" width="720" alt="Die Website von rive-mcp: Ein mit rive-mcp erstellter Wal schwimmt durch ein Riff"></a></p>

## Mit v0.15 erstellen

70 bearbeitbare Vektorvorlagen, Farbe, Design, Tempo und Größe einstellen, Zustandsmaschineneingaben testen und geprüfte .riv-Dateien herunterladen. Das lokale Studio benötigt keinen MCP-Client. Die Befehle verwenden das auf npm veröffentlichte Paket.

```bash
npx -y rive-mcp-server setup   # prüft die Umgebung, installiert Chromium nur, wenn kein Browser gefunden wird
npx -y rive-mcp-server studio
```

Private Studio-URL öffnen, Vorlagen wählen und der dreistufigen Anleitung folgen. Keine externe KI-API; das aktive Projekt wird nicht überschrieben.

<p align="center"><img src="docs/media/gallery-demo.gif" width="640" alt="Template gallery: change color and theme, then download a validated .riv"></p>

[Echte Vorschauen und Demo](https://github.com/ODU33104/rive-mcp/actions/workflows/first-experience.yml) · [Qualitätsprüfungen und Grenzen](docs/v0.13-first-experience.md)

rive-mcp ist ein kostenloser MCP-Server (Model Context Protocol), der Claude (oder jedem anderen MCP-Client) volle Kontrolle über `.riv`-Dateien gibt. Anders als der offizielle Rive-MCP, der einen laufenden Editor braucht, und anders als kostenpflichtige Server von Drittanbietern kommt rive-mcp mit einer einzigen `.riv`-Datei aus. Er kann `.riv`-Dateien sogar **von Grund auf erzeugen**, indem er das Binärformat direkt schreibt.

Das Rendering läuft mit der **offiziellen Rive-Runtime** (`@rive-app/canvas-advanced` als WASM) in einem headless Chromium. Die Vorschau folgt also der Ausgabe der Runtime, abgesehen von den Canvas2D-Abweichungen, die unter [Einschränkungen](#limitations) aufgelistet sind.

![Screenshot des Studio](docs/media/studio-overview-v05-en.jpg)

<p align="center"><img src="docs/media/showcase-weather.gif" width="380" alt="Wetter-Widget, erstellt mit der Pipeline Tokens → Pro-Assets → Presets → Critique (Grafik: Twemoji)"></p>
<p align="center"><i>Diese Animation wurde vollständig mit <code>riv_create</code> erzeugt. Ein Rive-Editor kam dabei nicht zum Einsatz.</i></p>

## Highlights

- **`.riv` aus JSON erzeugen**: Formen, Verläufe, eingebettete PNGs, Text (auch Text auf einem Pfad), Bones mit Skinning, IK, Mesh-Verformung, Keyframe-Animation mit Easing, mehrschichtige State Machines, Listener, Events, Physik-Baking, Partikel und eingebettetes Audio (WAV/MP3/FLAC), das aus der Timeline oder einer State Machine ausgelöst wird
- **Szenerie aus wenigen Zeilen**: die `generators` in der Szenenspezifikation zeichnen aus einem Seed Fischschwärme, kreisende Gruppen, schwankende Äste, Tentakel und aufsteigende Blasen, als nahtlose Schleifen. `"smooth": true` zeichnet eine Kurve durch die angegebenen Punkte, eine `points`-Spur verwandelt eine Kontur in eine andere, und `dots` setzt Hunderte kleiner Punkte in eine Form
- **Profi-Qualität durch den Aufbau**: 28 semantische Bewegungs-Presets (`pop-in`, gestaffeltes `rise-in`, `breathing`, `stagger-in`, `parallax-drift`, `shimmer` …) mit sorgfältig abgestimmten Amplituden und Easings, ein OKLCH-Generator für Design-Tokens (`riv_design_tokens`), Lint-Regeln für die Bewegungsqualität (roboterhaft lineare Bewegung, Teleportieren, fehlendes Stagger, einseitige Skalierung) und eine Critique-Schleife mit einem einzigen Aufruf (`riv_critique`: Frames, objektive Kennzahlen und eine Bewertungscheckliste)
- **Echte Vektorgrafik-Pipeline**: SVG-Dateien (aus Figma, Illustrator, Iconify oder npm-SVG-Sets wie `@twemoji/svg`, wenn Sie offline arbeiten) werden als echte Bézier-Pfade importiert (`riv_import_svg`, `riv_asset_search`). Vorhandene `.riv`-Dateien lassen sich mit `riv_decompile` in bearbeitbare Spezifikationen zurückführen, einschließlich Verläufen, Mischmodi und von Hand abgestimmten Animationsspuren. Dazu kommen in der Szenenspezifikation Trim-Pfade (Zeichnen-Effekt), Clipping-Masken, Mischmodi (`multiply` für Schatten, `screen` für Glühen), Bewegung entlang eines Pfads, Solos und losgelöste Bézier-Griffe.
- **Füll-, Strich- und Kompositionseffekte**: innen oder außen liegende Striche, gestrichelte Linien, Winkelverläufe, Bilder als Füllung oder Strich, additives Überblenden, Ebenenmasken mit weichen Kanten und Bitmap-Caching für aufwendige Grafiken, alles über die Szenenspezifikation. Die lokale Vorschau zeichnet weder Ebenenmasken noch eine teilweise additive Stärke, und `riv_create` warnt, sobald Sie sie verwenden
- **Bestehende `.riv`-Dateien verlustfrei bearbeiten**: Beliebige Eigenschaften ändern, Texte austauschen, Teilbäume löschen (Referenzen werden automatisch neu zugeordnet).
- **Lokale Web-Studio**: eine dreispaltige Oberfläche im Stil des Rive-Editors (Hierarchie / Canvas mit Klick-Auswahl und Ziehen / Inspektor / Timeline) mit Hot Reload. Änderungen wirken sofort. Ein **Bézier-Kurveneditor** dient der Feinabstimmung des Keyframe-Easings (Kontrollpunkte ziehen, zwischen Hold, Linear und Cubic umschalten, 10 Presets mit einem Klick). Die **Graphansicht der State Machine** zeigt Layer, States und Übergänge als Knotengraph mit Lint-Befunden und hebt den aktuellen Zustand bei der Wiedergabe hervor. Das **Onion-Skin-Overlay** blendet 0 bis 5 umgebende Frames ein, damit sich Bewegungen auf einen Blick prüfen lassen.
- **Das Studio wächst weiter**: Bilder eingebetteter Assets lassen sich per Drag-and-drop ersetzen (verlustfrei), es gibt Artboard-Tabs und benannte Snapshots (speichern, wiederherstellen, löschen). Im Dope Sheet wählen Sie per Marquee oder Shift-Klick mehrere Keyframes aus, ziehen sie gruppiert und kopieren sie mit Ctrl+C/V. Ein Bone-Overlay mit FK-Ziehen zum Posieren übernimmt die Pose direkt als Keyframe.
- **Schleife zwischen Mensch und KI**: Im Studio führen Sie einen zweiseitigen **Agent-Chat**. Sie schreiben Feedback, und die aktuelle Auswahl, das Artboard, die Animation und die Zeitposition werden automatisch angehängt. Die KI liest das über `riv_studio_notes`, korrigiert die Datei und antwortet im selben Thread. Ihr Browser aktualisiert sich sofort.
- **Automatisches Rigging von Charakteren**: Ein Aufruf macht aus einem Charakter-PNG eine `.riv` mit Rig, mit ausgeschnittenen Teilen, einem per Bone geskinnten Kopf-Mesh, Augenblinzeln, Idle- und Happy-Animationen und einer State Machine.
- **Data Binding und Pipeline-Werkzeuge**: `riv_inspect` liest ViewModel-Definitionen, Instanzen (mit aufgelösten Werten), Enums, Converter und die Bind-Verdrahtung aus. Damit lässt sich das Data Binding prüfen, was bisher nur wenige Werkzeuge bieten. `riv_batch_render` exportiert in einem glob-fähigen Aufruf viele Dateien in mehrere Formate, gedacht für CI. `riv_ab_compare` legt zwei Dateien nebeneinander in eine beschriftete GIF- oder APNG-Datei, etwa für ein Design-Review.
- **Prüfen und reparieren vor der Veröffentlichung** — `riv_preflight` meldet je Runtime (web, iOS, Android, Flutter, Unity, React Native), was eine Tabelle mit dokumentierter Quelle bestätigen kann, und nennt den Rest `unknown`; `riv_repair` behebt Lint-Befunde einzeln und überspringt jede Änderung, die das Rendering verändert; `riv_export_lottie` listet auf, was verloren geht oder angenähert wird
- **End-to-End getestet**: `test/e2e.mjs` startet den Server und ruft seine Werkzeuge per JSON-RPC mit `samples/vehicles.riv` auf. Erzeugte Dateien werden in diesen Tests von der offiziellen Runtime geladen, gerendert und per State Machine gesteuert.

## Vorlagen im Detail

Die Bewegung der 50 Vorlagen ohne Charaktere wird mit einem Federmodell berechnet und in Keyframes festgehalten, deren Geschwindigkeit über die Segmente hinweg stetig bleibt. Auf der echten Laufzeitumgebung bei 240 Hz gemessen, weist keine davon einen Geschwindigkeitsknick auf, die Schleifenübergänge weichen im Wert um weniger als 0.5% ab, und die zahlengesteuerten Vorlagen (Fortschrittsring und Fortschrittsbalken, Akkuanzeige, Tachometer) folgen ihrer Eingabe bei jeder ganzen Zahl von 0 bis 100 genau. Die Messung betrifft nur Position, Rotation und Skalierung; Charakter-Vorlagen sind noch nicht erfasst.

Eine eigene Szene wird als Vorlage gespeichert, indem sie zusammen mit `register: {"id": "my-hero-card", "label": "Hero card"}` über `scene` an `riv_quick_create` übergeben wird. IDs müssen mit `my-` beginnen, dürfen nur Kleinbuchstaben, Ziffern und Bindestriche enthalten und höchstens 40 Zeichen lang sein. Integrierte IDs können nicht verwendet werden; eine bestehende ID wird abgelehnt, sofern nicht `overwrite: true` gesetzt ist. Jede Vorlage wird als eigene JSON-Datei im Ordner gespeichert, der über `RIVE_MCP_TEMPLATES_DIR` angegeben ist (Standard: `~/.rive-mcp/templates`), und lässt sich danach mit `template: "my-hero-card"` verwenden. Eigene Vorlagen dürfen keinen Text und keine Bilder enthalten; registrierte Vorlagen erscheinen in der Studio-Galerie in der Kategorie „custom“.

Um mehrere integrierte Vorlagen in einer einzigen Datei zu kombinieren, übergeben Sie `compose` an `riv_quick_create` mit 2 bis 4 Vorlagen. Jeder Eintrag kann eine eigene Anpassung und einen optionalen `name` haben; jede Vorlage wird als eigenes Artboard in derselben .riv geschrieben. Anpassungen auf oberster Ebene sind zusammen mit `compose` nicht erlaubt. In der Studio-Galerie lassen sich Favoriten und Presets nach `rive-mcp-gallery-settings.json` exportieren und wieder importieren; ungültige Werte und doppelte Schlüssel werden abgelehnt, bestehende gültige Presets bleiben erhalten und Konflikte werden gemeldet. Im Animate-Modus verschieben die Pfeiltasten Links und Rechts ausgewählte Keyframes um 1 Frame, mit Umschalt+Links bzw. Umschalt+Rechts um 10 Frames.

## Tools (42)

| Tool | Funktion |
|---|---|
| `riv_quick_create` | Erstellt und prüft Vorlagen; Vorschau oder .riv speichern. `batch` mit `outDir` erstellt mehrere Vorlagen in einem Aufruf und liefert ein Kontaktblatt zurück |
| `riv_doctor` | Prüft Node, Browser, WASM, Ports und Rendering. |
| `riv_list` | Rekursiv `.riv`-Dateien finden (Größe, Formatversion) |
| `riv_inspect` | Vollständige Metadaten: Artboards, Animationen (Dauer, FPS, Schleife), State Machines und Inputs sowie, wenn die Datei sie nutzt, die Struktur des Data Binding (ViewModel-Definitionen, Instanzen mit aufgelösten Werten, Enums, Converter, Bind-Verdrahtung) |
| `riv_verify` | Zustandsautomaten prüfen: Eingabekombinationen durchspielen (begrenzt, mit festem Seed), erreichte Zustände, repräsentative Bilder und einen HTML/JSON-Bericht speichern. CLI: `rive-mcp verify <file.riv>` (Exit-Code 0/1 für CI) |
| `riv_contract` | Typisierten Vertragscode aus ViewModel- und Eingabedefinitionen erzeugen und inkompatible Änderungen zwischen Versionen finden. CLI: `rive-mcp contract <file.riv> [--check baseline.json]`. Siehe [docs/contract.md](./docs/contract.md) |
| `riv_lint` | Statische Diagnose: defekte Referenzen, übergroße eingebettete Assets, nicht erreichbare States einer State Machine, bedingungslose Self-Transitions (Gefahr einer Endlosschleife), ungenutzte Inputs, Easing, das auf dem letzten Keyframe einer Spur stillschweigend verworfen wird, **Regeln zur Bewegungsqualität** (durchgehend lineare, „roboterhafte“ Bewegung, teleportierende Objekte, fehlendes Stagger, einseitige Skalierung) |
| `riv_perf` | Spielt eine Datei im Headless-Browser ab und meldet fps, JavaScript-Zeit pro Frame, Kurven und Draw-Calls sowie die Formen, die in jedem Frame neu aufgebaut werden. Die Werte sind Schätzungen für den jeweiligen Rechner |
| `riv_preview` | Eine `.riv` im Chat abspielen, mit Spulen, Eingaben und ViewModel-Werten (Clients mit MCP-Apps-Unterstützung). Andere Clients erhalten eine Textübersicht und ein Standbild |
| `riv_render_frame` | Einen beliebigen Zeitpunkt als PNG rendern (Bild inline und als Datei) |
| `riv_render_gif` | Eine Animation in ein Vorschau-GIF umwandeln |
| `riv_render_apng` | Export als animiertes PNG: 24-Bit-Farbe mit Alpha-Transparenz (wird auf GitHub abgespielt) |
| `riv_render_video` | Eine Animation oder State Machine als WebM-Video aufnehmen |
| `riv_render_sprites` | Sprite-Sheet als PNG plus JSON-Metadaten (für Game-Engines) |
| `riv_batch_render` | Eine Liste von Jobs (einzelne Dateien oder Globs) in einem Aufruf nach png/gif/apng/webm/sprites rendern; Fehler werden pro Job isoliert, und es gibt einen Zeitbericht. Für CI gebaut |
| `riv_play_state_machine` | Inputs setzen oder auslösen, weiterlaufen lassen, Bericht über die Zustandsübergänge (optional mit Frame-Aufnahmen) |
| `riv_generate_code` | Integrationscode mit den echten Artboard-, SM- und Input-Namen (React / JS / Vue / Svelte / Flutter). `worker: true` (nur JS) zeichnet in einem Web Worker, sodass aufwendige Grafiken die Seite nicht blockieren |
| `riv_create` | **`.riv` aus einer JSON-Szenenspezifikation erstellen**: Die Spezifikation wird mit der offiziellen Runtime validiert, und Sie erhalten eine Vorschau. Unterstützt werden Bézier-Vertices, elastisches Easing, Verläufe, Physik-Baking, Partikel und **semantische Bewegungs-Presets** (`{"preset":"pop-in","target":"card"}` wird serverseitig zu fein abgestimmten Keyframes erweitert, für Einblendungen, Ausblendungen, Betonungen und Dauerschleifen, bei Gruppen über `stagger`). `generators`, `smooth`-Kurven, `points`-Morphing und `dots` decken Szenerie ohne manuelle Koordinatenberechnung ab, und `scenePath` liest eine große Spezifikation aus einer JSON-Datei. Audio (WAV/MP3/FLAC) lässt sich ebenfalls einbetten und wird von Timeline-Frames oder beim Eintritt in einen State ausgelöst. AudioAsset und AudioEvent werden korrekt geschrieben, spielen aber nur in einer GPU-basierten Rive-Runtime ab, nicht in der Vorschau dieses Servers |
| `riv_design_tokens` | **Design-Tokens vor dem Entwurf erzeugen**: eine im OKLCH-Raum harmonisierte Palette (mit WCAG-Kontrast), Verlaufspaare, Dauern und Easing-Rollen nach Material Motion, Skalen für Abstände, Radien und Typografie. Deterministisch aus einer Ausgangsfarbe und einer Stimmung |
| `riv_import_svg` | **SVG → Rive-Bézier-Formen** (Exporte aus Figma/Illustrator, Icons, Illustrationen): vollständige kubische Vertices, Pfade mit mehreren Konturen, Verläufe, Strokes, verschachtelte Transformationen. So setzt die KI professionelle Grafik zusammen, statt mit Grundformen zu zeichnen. Fragmente lassen sich über `imports` in `riv_create` einbinden |
| `riv_asset_search` | Durchsucht **rund 200.000 professionell gestaltete Icons von Iconify** und importiert ein Icon direkt als Rive-Formen (benötigt Netzwerk) |
| `riv_lottie_import` | **Lottie/Bodymovin-JSON → Rive-Szenenfragment**: übernimmt die große Bibliothek kostenloser, professionell animierter Assets von LottieFiles, Grafik *und* Choreografie: Transformationen mit Keyframes und exakten Bézier-Easing-Kurven (nicht durch Presets angenähert), Pfad-Morphing (Keyframes pro Vertex), Form-, Null- und Precomp-Layer, Verläufe, Trim-Pfad für den Zeichnen-Effekt, Sichtbarkeitsfenster. Nicht unterstützte Teile (Textlayer, Masken, Mattes …) werden gezählt und nicht stillschweigend verworfen |
| `riv_from_gif` | **Animiertes GIF → bearbeitbare, interaktive .riv**: zeichnet das GIF als Vektorteile mit Keyframes nach, wählt eine Ruheschleife und ergänzt eine Tipp-Reaktion, `lookX`/`lookY`, einen Schalter zum Auseinanderziehen der Teile und umfärbbare ViewModel-Farben. Jedes Bild wird in der offiziellen Runtime mit dem GIF verglichen; nicht reproduzierbare Grafiken werden mit Begründung abgelehnt statt fehlerhaft ausgegeben. Am besten für flache Animationen im Cartoon-Stil |
| `riv_decompile` | **.riv → bearbeitbare Szenenspezifikation**: professionelle Dateien studieren oder remixen (Bézier-Pfade, Verläufe, Solos, Trim-Pfade, Animationen mit benannten Easings). Nicht unterstützte Typen werden gezählt und nicht stillschweigend verworfen |
| `riv_critique` | **Ein Aufruf liefert ein Review-Paket, das Bewegung für ein VLM sichtbar macht**: einen Filmstreifen (Frames von links nach rechts), ein Onion-Skin-Overlay (Bewegungsspuren), einen Bewegungsbericht (Nettoverschiebungsvektor je animiertem Objekt), objektive Kennzahlen (Bézier-Anteil, Paletten-Flags, Verteilung der Easings), Lint-Befunde und eine feste Bewertungscheckliste mit sieben Achsen, einschließlich räumlicher und richtungsbezogener Kohärenz (bewegt sich jedes bewegte Objekt auf die Vorderseite seiner Grafik zu? Ist die Perspektive einheitlich?) |
| `riv_edit` | Verlustfreies Bearbeiten bestehender `.riv`-Dateien: Eigenschaften setzen, benannte Texte austauschen, Teilbäume löschen, **Keyframes hinzufügen, ersetzen und entfernen**. Mit `scope` wird nur gespeichert, wenn sich außerhalb der angegebenen Animationen, Zeitspanne oder Fläche kein einziges Pixel ändert |
| `riv_optimize` | Verkleinert eine `.riv`-Datei, ohne ihre visuelle Ausgabe zu ändern: entfernt nicht referenzierte Interpolatoren, Events und leere Spuren aus früheren Bearbeitungen und dünnt redundante Keyframes auf streng linearen Abschnitten aus (Douglas-Peucker; Easing bleibt erhalten, kubische und Hold-Segmente werden nie angefasst). Ein Bericht mit `dryRun` zeigt den Plan vorab (`limit` legt fest, wie viele Einträge aufgelistet werden) |
| `riv_repair` | Behebt Lint-Befunde, die sich sicher beheben lassen, jeweils eine Änderung nach der anderen. Jeder Kandidat wird pixelweise mit dem Original verglichen; verändert eine Änderung das Rendering, wird sie mit Begründung übersprungen. Erfasst werden ungenutzte Inputs, tote Easings, defekte Referenzen und ungenutzte Interpolatoren. `dryRun` meldet den Plan, ohne etwas zu schreiben. Schreibt nach `out`; ohne `out` entsteht `<name>.repaired.riv` neben der Quelle |
| `riv_export_lottie` | Exportiert eine Animation einer `.riv`-Datei als Lottie-JSON. Nicht umwandelbare Merkmale werden als `lost` aufgeführt, angenäherte als `approximated`. Der Pixelvergleich wird als nicht überprüft gemeldet |
| `riv_preflight` | Prüft, welche Laufzeitumgebungen eine `.riv`-Datei ausführen können. Erkennt die verwendeten Merkmale und liefert pro Ziel (Web, iOS, Android, Flutter, Unity, React Native) `ok` / `warn` / `unsupported` / `unknown`. Die Kompatibilitätstabelle deckt nur Kombinationen mit belegter Quelle ab, alle anderen sind `unknown`. Außerdem wird versucht, die Datei in der mitgelieferten offiziellen WASM-Laufzeit zu laden |
| `riv_extract_assets` | Eingebettete Bilder und Schriften aus einer `.riv`-Datei extrahieren |
| `riv_visual_diff` | Pixelvergleich zweier `.riv`-Dateien mit hervorgehobenem Differenzbild. Mit `scope` schlägt der Vergleich fehl, wenn sich außerhalb des angegebenen Bereichs etwas geändert hat |
| `riv_ab_compare` | Rendert zwei `.riv`-Dateien unter identischen Bedingungen in eine beschriftete Nebeneinander- (oder Untereinander-)Datei als GIF/APNG für die Prüfung durch Menschen. Während `riv_visual_diff` eine Abweichung auf Pixelebene misst, dient dieses Werkzeug dazu, zwei verschiedene Dinge direkt nebeneinander ablaufen zu sehen |
| `riv_dump` | Strukturdump der Binärdatei auf niedriger Ebene (typeKeys / Eigenschaften / Hierarchie) |
| `riv_slice_image` | Zerschneidet Charakterteile per Polygon aus einem PNG (für das Cutout-Rigging) |
| `riv_rig_character` | **Charakter-PNG → `.riv` mit vollständigem Rig in einem Aufruf** |
| `riv_diff` | Strukturvergleich zweier `.riv`-Dateien |
| `riv_studio` | **Lokale Web-Studio**: dunkle Oberfläche im Stil des Rive-Editors mit Hierarchiebaum, Auswählen, Ziehen und Skalieren auf dem Canvas, Inspektor, Keyframe-Bearbeitung in der Timeline, **Bézier-Kurveneditor** (Kontrollpunkte ziehen, Hold/Linear/Cubic, 10 Easing-Presets), **Graphansicht der State Machine** (Knotengraph, Übergangsdetails, nach Lint markierte Zustände, Hervorhebung des aktiven Zustands bei der Wiedergabe), **Onion-Skin-Overlay**, Undo/Redo, Wiedergabegeschwindigkeit, Export mit einem Klick (PNG/APNG/GIF/WebM), Live-Vorschau mit Hot Reload, EN/JA. Mit `share: true` öffnet sich zusätzlich eine **schreibgeschützte LAN-Ansicht** hinter einer nicht erratbaren Token-URL (nur Abspielen, Scrubben und State-Machine-Inputs; die bearbeitbare Studio bleibt auf 127.0.0.1) |
| `riv_studio_notes` | Liest den Agent-Chat der Studio (mit automatisch angehängtem Kontext: Auswahl, Artboard, Animation, Wiedergabezeit) und schreibt Antworten zurück in den Chat |
| `riv_ui_detect` | **Liest einen UI-Screenshot** oder mit `svgPath` eine SVG-Datei aus Figma/Illustrator: findet Panels, Textzeilen und Bilder und liefert einen verschachtelten Elementbaum mit Rechtecken, Eckenradien und Füllfarben sowie ein nummeriertes Overlay-PNG. Jedes Element nennt in getrennten Feldern, wie es nachgebaut würde (`vector-panel` / `vector-shape` / `vector-text` / `raster`) und wie es aussieht (`panel` / `text` / `image` / `line`). Das Werkzeug arbeitet nur mit der Geometrie und unterscheidet keinen Button von einer Karte |
| `riv_ui_prototype` | **Screenshot → animierte `.riv` mit einem weiteren Aufruf**: Jedem erkannten Element wird eine Rolle zugewiesen, und Sie erhalten einen funktionierenden Prototyp: Vektorrechtecke, wo sie sich nachbauen lassen, Bildausschnitte, wo nicht, ein Einblenden pro Rolle sowie Hover und Press bei Karten und Buttons. Text wird mit einer echten Alpha-Maske freigestellt, wo das Farbmodell das zulässt. Wo nicht, blendet das Element an Ort und Stelle ein, statt sich zu bewegen, und die Warnungen weisen ausdrücklich darauf hin |
| `riv_setup` | **Einrichtung der Umgebung mit einem Aufruf**: installiert den mitgelieferten Skill `rive-design-guidelines` in `.claude/skills/` (Projekt) oder `~/.claude/skills/` (Benutzer), damit der Pro-Workflow automatisch greift. Die Bestätigung erfolgt über die übliche Berechtigungsabfrage des Tools |

### Screenshot → animierter Prototyp

![Screenshot zu Prototyp](docs/media/ui-prototype-demo.gif)

`riv_ui_detect` liest einen UI-Screenshot in einen Elementbaum mit nummeriertem
Overlay ein. Weisen Sie jedem Element eine Rolle zu, dann schreibt `riv_ui_prototype`
eine funktionierende `.riv`-Datei. Panels kommen als bearbeitbare Vektorrechtecke
zurück, Bilder als Bildausschnitte. Text wird mit einer echten Alpha-Maske freigestellt,
wo das Farbmodell das zulässt. Wo nicht, blendet das Element an Ort und Stelle ein,
statt sich zu bewegen, und das wird ausgewiesen. Die Grenzen des Erkenners sind
gemessen, nicht behauptet. Siehe [docs/ui-screenshot-to-prototype.md](docs/ui-screenshot-to-prototype.md).

**Wenn Sie noch die Vektorquelle haben, übergeben Sie `svgPath` statt `imagePath`**
an dieselben beiden Werkzeuge. Dafür genügt Figma (Rechtsklick → Copy as SVG) oder
jeder Illustrator-Export. Dann wird nichts geschätzt: Rechtecke, Füllungen, Eckenradien
und die Eltern-Kind-Struktur werden aus der Datei gelesen, die Grafik behält ihre
echten Bézier-Vertices. `<text>` wird zu bearbeitbarem Rive-Text (übergeben Sie `fonts`
für die Schriften des Entwurfs; ein Textabschnitt, dessen Glyphen fehlen, wird als Bild
eingebrannt statt als Platzhalterzeichen (Tofu), immer mit einer Warnung). Eingebettete
`<image>`-Daten werden zu einem Bild-Asset, und Figma-Ebenennamen kommen als Rollenhinweise
an. Es wird nichts über das Netzwerk abgerufen, außer Sie setzen `FIGMA_TOKEN` und stimmen
damit ausdrücklich zu. Dann aktiviert sich das Argument `figmaUrl`, das einen Frame direkt
über die REST-API von Figma abruft. Ohne die Variable liefert dieses Argument einen Fehler,
und es wird keine Anfrage gestellt; kein anderes Werkzeug liest sie. Der Rive-Editor akzeptiert
eingefügte SVGs bereits seit 2023. Neu an diesen beiden Aufrufen ist, dass weder Editor noch
Mensch im Ablauf vorkommen müssen, und dass die Rollen die Bewegung gleich mitbringen:
Einblenden, Dauerschleifen und Hover- und Press-Zustände.

### Showcases: professionelle Assets hinein, professionelle Bewegung heraus

Vier Beispielszenen entstehen von Anfang bis Ende in der Pipeline. Jede lässt sich mit `node samples/<name>/build-scene.mjs` neu erzeugen:

- [`samples/weather-widget/`](samples/weather-widget/): die Hero-Animation oben, eine UI-Wetterkarte, die auf einer einzigen Schleife von sonnig über Regen (mit Blitzlicht) wieder zu sonnig wechselt. Twemoji-Sonne, Wolke und Blitz sind als SVG importiert, die Farben stammen aus `riv_design_tokens`, die Dauerbewegung aus Presets, und alles ist auf die Karte beschnitten (Clipping).
- [`samples/cosmic-journey/`](samples/cosmic-journey/): **jede Grafik ist professionell gestaltet** (Twemoji-Rakete, Planet mit Ring, Mond, Sterne, Komet; als SVG über npm bezogen und mit `riv_import_svg` konvertiert). Farben aus `riv_design_tokens`, Bewegung aus Presets, Komposition festgelegt durch die `riv_critique`-Schleife.
- [`samples/night-delivery/`](samples/night-delivery/): **remixt eine professionelle `.riv`**. Rives offizieller Lkw (handgezeichnete Bézier-Grafik *und* seine von Hand abgestimmten Spuren für Rad- und Karosserieanimation) wird mit `riv_decompile` extrahiert und in eine neue Nachtszene eingesetzt, mit einem Twemoji-Mond, einer scrollenden Straße und einem Scheinwerferlicht im `screen`-Mischmodus.
- [`samples/launch-success/`](samples/launch-success/): handgeschriebenes SVG, Tokens, Presets, TrimPath-Zeichnen-Effekt, Partikel und eine State Machine von Intro zu Idle.

<p align="center"><img src="samples/cosmic-journey/cosmic.gif" width="420" alt="Cosmic Journey: alle Grafiken aus professionell gestalteten SVGs importiert"><br><img src="samples/night-delivery/delivery.gif" width="420" alt="Night Delivery: professionelle .riv dekompiliert und remixt"></p>

Twemoji-Grafiken © Twitter/X und Mitwirkende, [CC-BY 4.0](https://creativecommons.org/licenses/by/4.0/); der Lkw stammt aus den offiziellen Beispieldateien von Rive.

### Hinweise zur Gestaltungsqualität

`riv_create`-Ausgaben können wie flache „KI-Platzhalter“-Formen aussehen, wenn ein Client die Szenenspezifikation aus dem Stegreif schreibt. Der Server verankert Qualität deshalb strukturell. Für jede nicht triviale Szene empfiehlt sich dieser Ablauf:

1. `riv_design_tokens` ausführen und nur die zurückgegebenen Paletten, Verläufe, Dauern und Easings verwenden (niemals Hex-Werte oder Zeiten frei erfinden)
2. `riv_create` mit Bewegungs-`presets` ausführen, statt Keyframes von Hand zu schreiben, wo immer ein Preset passt
3. `riv_critique` ausführen, die Frames ansehen, die Checkliste mit sieben Achsen bewerten, alles unter 4 beheben und erneut ausführen (mindestens zweimal)

Derselbe Ablauf, ergänzt um handwerkliche Regeln für das Erstellen (Bézier-Kurven, Bedeutung des Easings, Rigging), steht als MCP-Prompt `rive-design-guidelines` bereit. Er enthält außerdem Zahlenrezepte (Abstände und Timing-Tokens, Regeln für Komposition und Layering, zu vermeidende Anti-Muster) in 6 eigenen Abschnitten. Clients ohne MCP-Prompt-Unterstützung erhalten die Richtlinien als portable Skill-Datei unter [`skills/rive-design-guidelines/SKILL.md`](skills/rive-design-guidelines/SKILL.md).

## Schnellstart

**Claude-Code-Plugin (empfohlen)**: Eine Installation bringt den MCP-Server, den Skill mit den Gestaltungsrichtlinien und den Agenten `rive-designer` mit.

```
/plugin marketplace add ODU33104/rive-mcp
/plugin install rive-mcp@rive-tools
```

Oder über npm installieren:

```bash
# Register with Claude Code (user scope = available in every project)
claude mcp add --scope user rive -- npx -y rive-mcp-server
```

Oder zuerst global installieren:

```bash
npm install -g rive-mcp-server
claude mcp add --scope user rive -- rive-mcp
```

Oder aus dem Quellcode ausführen:

```bash
git clone https://github.com/ODU33104/rive-mcp.git
cd rive-mcp
npm install
npm run build
claude mcp add --scope user rive -- node /absolute/path/to/rive-mcp/dist/index.js
```

Zur Kontrolle der Registrierung führen Sie `claude mcp list` aus: `rive` sollte als Connected erscheinen. Starten Sie Claude Code nach der Registrierung neu und bitten Sie es, `riv_list` für einen Ordner auszuführen, um zu sehen, dass die Werkzeuge antworten.

Ein Chromium-basierter Browser wird in dieser Reihenfolge automatisch erkannt (ist Chrome oder Edge bereits vorhanden, ist nichts zu installieren):

1. Umgebungsvariable `RIVE_MCP_CHROME` (Pfad zur Programmdatei von Chrome oder Edge)
2. Playwright-Browsercache
3. Installiertes Chrome, dann Edge

Voraussetzung sind Node.js 20+ und ein Chromium-basierter Browser (Chrome, Edge oder Chromium). Wird keiner erkannt, setzen Sie die Umgebungsvariable `RIVE_MCP_CHROME` auf den Pfad der Programmdatei.

Relative Pfade in Werkzeugargumenten werden gegen das Arbeitsverzeichnis aufgelöst, in dem der MCP-Server gestartet wurde. Im Zweifel verwenden Sie absolute Pfade.

## Vorschau im Chat und Werkzeugprofile

`riv_preview` öffnet einen Player direkt im Chat, wenn der Client [MCP Apps](https://modelcontextprotocol.io/extensions/apps/overview) unterstützt: abspielen, spulen, Eingaben und ViewModel-Werte ändern, die Grafik anfassen. `riv_create`, `riv_quick_create` und `riv_critique` zeigen ihre Ergebnisse im selben Player. Andere Clients erhalten wie bisher Text und ein Standbild. Der Player lädt nichts aus dem Netz.

Tool-Definitionen belegen bei jeder Anfrage Modellkontext. `RIVE_MCP_PROFILE` beschränkt sie auf das Nötige:

| Profil | Tools | Zweck |
|---|---|---|
| `full` (Standard) | 42 | Alles |
| `creator` | 30 | Gestalten, Assets importieren, exportieren, Studio |
| `ci` | 13 | Prüfungen und Vergleiche; nichts, was eine `.riv` umschreibt |
| `core` | 8 | Erstellen, bearbeiten, rendern, Vorschau, Kritik, Lint. Definitionen unter 4.000 Token |

Beispiel: `claude mcp add --scope user -e RIVE_MCP_PROFILE=core rive -- npx -y rive-mcp-server`. `RIVE_MCP_UI=off` schaltet den Player im Chat ab, `on` erzwingt ihn.

Denselben Player gibt es als VS-Code-Erweiterung, die `.riv`-Dateien öffnet und auflistet, was darin defekt ist. Sie lässt sich aus [vscode/](vscode/README.md) bauen.

## Das Studio: Zusammenarbeit von Mensch und KI

`riv_studio` öffnet eine lokale Webseite, auf der Sie prüfen, direkt bearbeiten und Änderungen an dem anfordern können, was die KI gebaut hat. Enthalten sind eine Einführung beim ersten Start; die Oberfläche gibt es auf Englisch und Japanisch.

1. **Die KI bauen lassen**: Erstellen Sie eine riv-Datei mit einem hüpfenden Ball und öffnen Sie sie mit `riv_studio`.
2. **Selbst eingreifen**: Klicken und ziehen Sie Objekte auf dem Canvas, ändern Sie Zahlen und Farben im Inspektor (wirkt sofort).
3. **Die KI fragen**: Schreiben Sie größere Änderungen in das **Agent**-Panel und sagen Sie im Chat danach „Prüfen Sie die Studio-Notizen“.
4. Ändert die KI die Datei, lädt der Browser sofort neu und schreibt im selben Chat auf, was sie geändert hat.

Auch ohne Szenen-JSON funktioniert das: Jede `.riv`-Datei lässt sich Eigenschaft für Eigenschaft über Hierarchie und Inspektor bearbeiten.

![Im Studio gerenderte Animationsvorschau](docs/media/studio-anim-preview-v05.gif)

### Funktionsüberblick

**Aufgebaut wie der Editor, den Sie schon kennen**: Das Studio folgt dem Bedienkonzept des offiziellen Rive-Editors. Es hat einen Umschalter **Design / Animate**, ein Hierarchie-Panel mit `Expand All` / `Collapse All` / `Deep Expand` / `Deep Collapse` per Rechtsklick und einem Namensfilter, die Akkordeons `Data / Assets / Animations / Agent` am unteren Rand des linken Panels sowie eine Statusleiste `Console / Problems / Changes` ganz unten. Problems ist an dieselben statischen Prüfungen angebunden wie `riv_lint`, und ein Klick auf einen Befund springt in der Graphansicht der State Machine zur Stelle.

**Keys entstehen dort, wo Sie sie erwarten**: Im Animate-Modus erhält jede animierbare Zeile des Inspektors einen Rautenknopf mit drei Zuständen: hohl (keine Spur), blau umrandet (animiert, aber kein Key unter dem Playhead), blau gefüllt (hier gesetzt). Ein Klick setzt oder entfernt den Key am Playhead. Das Dope Sheet darunter dient dem Lesen und Umordnen dessen, was schon vorhanden ist.

**Mehrere Artboards und Snapshots**: Mit einer Tab-Leiste wechseln Sie zwischen den Artboards einer Datei. Benannte Snapshots Ihrer Änderungen können Sie speichern, wiederherstellen oder löschen. Sie sind getrennt von Undo/Redo.

![Artboard-Tabs und Snapshots](docs/media/studio-artboards-v05-en.jpg)

**Timeline / Dope Sheet**: Keyframes je Spur, mit Scrubben, Zoom und Steuerung der Wiedergabegeschwindigkeit. Mit Marquee-Auswahl oder Shift-Klick wählen Sie über Spuren hinweg aus, ziehen eine ganze Auswahl von Keyframes gemeinsam und kopieren oder fügen sie mit Ctrl+C/V am Playhead ein (Kurven werden mitkopiert).

![Timeline](docs/media/studio-timeline-v05-en.jpg)

![Dope Sheet mit Mehrfachauswahl](docs/media/studio-dopesheet-v05-en.jpg)

**Bézier-Kurveneditor**: Wählen Sie ein Keyframe-Intervall, ziehen Sie an den Kontrollpunkten oder wenden Sie eines von 10 Easing-Presets an. Jedes Intervall lässt sich zwischen Hold, Linear und Cubic umschalten.

![Kurveneditor](docs/media/studio-curve-v05-en.jpg)

**Graphansicht der State Machine**: Layer, States und Übergänge als Knotengraph. Ein Klick auf einen Übergang zeigt Dauer, exitTime und Bedingungen. Die Ansicht ist mit Lint verknüpft: nicht erreichbare States sind rot, bedingungslose Self-Transitions gelb, und der aktive State leuchtet während der Wiedergabe.

![State-Machine-Graph](docs/media/studio-smgraph-v05-en.jpg)

**Playground für State Machines**: Schalten Sie Bool-Inputs um und lösen Sie Trigger im Browser aus, um die Übergänge zu beobachten.

![State-Machine-Inputs](docs/media/studio-sm-inputs-v05-en.jpg)

**Onion Skinning**: Die umgebenden 0 bis 5 Frames werden mit abstandsabhängiger Deckkraft eingeblendet, damit Sie Bewegungsbögen auf einen Blick prüfen können.

![Onion Skin](docs/media/studio-onion-v05-en.jpg)

**Direkte Bearbeitung**: Wählen Sie ein Objekt in der Hierarchie oder auf dem Canvas und bearbeiten Sie dann Position, Rotation, Skalierung, Farben und Text im Inspektor, mit Undo/Redo.

![Bearbeitung im Inspektor](docs/media/studio-edit-v05-en.jpg)

**Bone-Overlay und Posing**: Das Skelett der Bones liegt über dem Canvas und folgt dem Playhead. Beim Scrubben, bei der Wiedergabe und im Pausenmodus zeigt es immer die von der Runtime berechnete Pose. Im Pausenmodus ziehen Sie einen Bone, um ihn zu drehen (FK), und die aktuelle Pose lässt sich als Keyframe übernehmen.

![Bone-Overlay](docs/media/studio-bones-v05-en.jpg)

**Agent-Chat**: ein zweiseitiges Gespräch, kein Vorschlagskasten. Ihre Nachricht enthält die aktuelle Auswahl, das Artboard, die Animation und die Playhead-Zeit. Die KI holt sie über `riv_studio_notes` ab und schreibt ihr Ergebnis in denselben Thread zurück. So sehen Sie, was sich geändert hat, ohne das Studio zu verlassen.

![Agent-Chat](docs/media/studio-agent-chat-v05-en.jpg)

## Export mit einem Klick

Klicken Sie in der Werkzeugleiste des Studios auf PNG / APNG / GIF / WebM, um die aktuelle Animation sofort zu rendern. Für eine schnelle Vorschau ist kein Umweg über MCP nötig.

![Export-Panel](docs/media/studio-export-v05-en.jpg)

## Charakteranimation

Aus einem einzigen Charakter-PNG machen Sie eine natürlich bewegte `.riv`-Datei:

- `riv_slice_image` schneidet Ohren, Schwanz und Ähnliches per Polygon aus. `riv_rig_character` baut das ganze Rig in einem Aufruf: Pivot-Gruppen, ein nahtloses 2-Bone-Kopf-Mesh zum Neigen, ein Augenlid zum Blinzeln als Vektor, Idle- und Happy-Animationen und einen `happy`-Trigger
- Oder manuell mit `riv_create` zusammensetzen: Bild-Einbettung, Grid-Meshes mit Keyframes pro Vertex, Bone-Ketten mit distanzgewichtetem Skinning, IK-Constraints

## Beispielprompts

Beispiele für ein geklontes Repository. Bei der npm-Version liegt das Beispiel im Paket unter `<npm root -g>/rive-mcp-server/samples/` (globale Installation), oder Sie verwenden den Pfad zu Ihrer eigenen `.riv`-Datei.

- „Listen Sie die riv-Dateien in `samples/` auf und prüfen Sie `vehicles.riv`“
- „Rendern Sie die Animation `curves` als GIF“
- „Erstellen Sie eine riv-Datei mit fallendem Schnee über einem Nachthimmel und öffnen Sie sie im Studio“
- „Erstellen Sie für `characters/cat.png` ein Rig: Ohren und Schwanz sollen sich bewegen, und bei einem Klick soll die Katze glücklich aussehen“
- „Prüfen Sie die Studio-Notizen“ *(nachdem Sie Feedback in die Studio-Oberfläche eingetragen haben)*
- „Schreiben Sie den React-Integrationscode für diese Datei“

## Entwicklung

```bash
npm run build      # vendor runtime assets + tsc
npm run test:e2e   # spawns the real server, calls the tools over JSON-RPC
```

`docs/riv-format.md` dokumentiert das durch Reverse Engineering gewonnene Wissen über das `.riv`-Binärformat, das der Writer verwendet (typeKeys/propertyKeys, aufgelöst aus den offiziellen Typdefinitionen von `rive-runtime`, die in `vendor/rive-defs/defs.json` mitgeliefert werden).

<a id="limitations"></a>
## Benchmark

[benchmark/](https://github.com/ODU33104/rive-mcp/tree/main/benchmark) lässt defekte Dateien und Szenen durch rive-mcp, die offizielle Web-Runtime und die offizielle CLI laufen. Fälle, Kriterien, Rohergebnisse und auch der erste, schwächere Durchlauf liegen dort, und ein einziger Befehl wiederholt alles.

## Einschränkungen

- Die Aufzählung von Textläufen ist über die Runtime-API nicht verfügbar (der Zugriff per Name funktioniert)
- GIF-Ausgaben haben keine Transparenz (sie werden auf eine Hintergrundfarbe zusammengesetzt)
- Der Canvas2D-Vorschau-Renderer kann Mesh-Nähte zeigen, die in der Datei nicht existieren (WebGL und Skia rendern sauber)
- `fill.feather`/`stroke.feather` (Vektorunschärfe) werden korrekt in die `.riv` geschrieben, aber von der Canvas2D-Vorschau dieses Servers nicht dargestellt. Nur ein GPU-Rive-Renderer unterstützt das
- Luau-Scripting und die Layout-Engine werden nicht erzeugt (die Runtime-Spezifikation ist noch in Bewegung)
- Die Screenshot-Erkennung (`riv_ui_detect`) reagiert empfindlich auf kleine Pixeländerungen: Eine verlustfreie PNG-Neukodierung liefert dasselbe Ergebnis, aber ±2 RGB-Rauschen ordnet die meisten Vektorpanels neu ein und kann die Zahl der Elemente nahezu verdreifachen. Jede flächige Füllung wird vor der Auslieferung gegen den Screenshot testgerendert, sodass nur übernommen wird, was nachweislich übereinstimmt. Der Preis: Auf fotolastigen Seiten steht Treue über Bearbeitbarkeit, und die meisten Elemente kommen als Ausschnitte zurück, die nur einblenden. Die gemessenen Werte und die übrigen Grenzen finden Sie in [docs/ui-screenshot-to-prototype.md](docs/ui-screenshot-to-prototype.md)

## Dateizugriff

Jeder Pfad, den ein Tool zum Lesen oder Schreiben verwendet, muss innerhalb eines erlaubten Ordners liegen. Standardmäßig ist das das Arbeitsverzeichnis des Servers (das Home-Verzeichnis, wenn der Server mit `/` als Arbeitsverzeichnis gestartet wird). Pfade, die über `..`, einen absoluten Pfad oder einen symbolischen Link hinausführen, werden abgelehnt. Um weitere Ordner zuzulassen, wird `RIVE_MCP_ROOTS` auf eine Liste gesetzt, getrennt durch `:` (unter Windows `;`), zum Beispiel `claude mcp add --scope user -e RIVE_MCP_ROOTS=/Users/me/designs rive -- npx -y rive-mcp-server`. Das Setzen ersetzt den Standardwert, das Arbeitsverzeichnis muss also ergänzt werden, falls es weiterhin gebraucht wird.

<a id="network-access"></a>
## Netzwerkzugriff

Der Server läuft lokal. Er stellt nur in diesen Fällen Anfragen nach außen:

- `riv_asset_search`: die Iconify-API (`api.iconify.design`)
- `figmaUrl` bei `riv_ui_detect` / `riv_ui_prototype`: die Figma-REST-API (`api.figma.com`), und nur, wenn `FIGMA_TOKEN` in der Umgebung des Servers gesetzt ist. Ohne die Variable wird keine Anfrage gestellt
- `riv_studio` mit `share: true`: eine schreibgeschützte Ansicht, die andere Geräte im selben LAN öffnen können. Das ist eingehender Verkehr, kein Zugriff nach außen
- Der erste Aufruf von `npx -y rive-mcp-server` lädt das Paket von npm herunter

## Häufige Fragen

### Worin unterscheidet sich das vom eigenen MCP-Server von Rive?

Der MCP-Server von Rive ist Teil des Desktop-Editors für Windows und macOS. Die App muss geöffnet sein, und die KI bearbeitet dort die Datei, die Sie gerade geöffnet haben. rive-mcp arbeitet direkt mit `.riv`-Dateien, ohne den Editor, und rendert sie, damit die KI das Ergebnis prüfen kann. Wenn Sie bereits im Editor gestalten, nutzen Sie den offiziellen. Die offizielle CLI von Rive erzeugt Dateien aus dem eigenen Textformat (RML) und funktioniert ohne geöffneten Editor. rive-mcp öffnet die `.riv`-Dateien, die Sie bereits haben, bearbeitet sie und schickt gerenderte Bilder an die KI zurück. Das passt, wenn Sie eine fertige Datei ändern möchten.

### Kann es SVG in Rive umwandeln?

Ja. `riv_import_svg` wandelt die Pfade, Verläufe und Konturen einer SVG-Datei in Rive-Formen um. Danach können Sie Bewegung hinzufügen lassen. Gruppen im SVG werden auf eine Ebene gebracht.

### Kann es Lottie in Rive umwandeln oder Rive in Lottie?

Beides. `riv_lottie_import` übernimmt die Formen und Keyframes einer Lottie-JSON-Datei, jedoch keine Textebenen, Masken oder Mattes. `riv_export_lottie` arbeitet in umgekehrter Richtung und listet auf, was nicht umgewandelt werden konnte.

### Mit welchen KI-Apps funktioniert es?

Mit jedem MCP-Client, der auf Ihrem Computer einen Server starten kann. Die Einrichtungsbefehle gelten für Claude Code, und es wurde auch mit Codex verwendet. In anderen Clients tragen Sie `npx -y rive-mcp-server` als Befehl ein.

### Ist es für kommerzielle Projekte kostenlos?

Ja. Die `.riv`-Dateien und der Code, den es erzeugt, gehören Ihnen; Sie dürfen sie nutzen und verkaufen. rive-mcp selbst ist nicht Open Source. Ändern oder Weitergeben braucht deshalb eine schriftliche Genehmigung. Ihre KI-App kann eigene Kosten verursachen.

### Werden meine Dateien irgendwo hochgeladen?

rive-mcp liest und rendert sie auf Ihrem Computer und lädt sie nicht hoch. Online geht es nur für wenige Dinge, etwa für die Suche nach Icons oder das Lesen einer Figma-URL, die Sie angeben. Was Ihre KI-App an ihr Modell sendet, hängt von dieser App ab.

### Wo kann ich die Dateien abspielen?

In Apps und Websites, die die offiziellen Rive-Runtimes verwenden. `riv_preflight` prüft eine Datei für Web, iOS, Android, Flutter, Unity und React Native und antwortet mit `unknown`, wenn die Dokumentation von Rive dazu nichts sagt.

### Kann ich es vor der Installation ausprobieren?

Ja. Auf der Website läuft Studio, der visuelle Editor, im Browser mit einer fertigen Animation. Für den Chat mit einer KI brauchen Sie die installierte Version.

## License

**FSL-1.1-MIT** (Functional Source License 1.1, MIT Future License) — Fair Source.
Use, copy, modify and redistribute freely, including commercially, for any purpose
other than a competing product or service. The `.riv` files and code it generates
are yours without restriction. Each version becomes available under the MIT
license two years after release. See [LICENSE](./LICENSE) for the exact terms and
[CONTRIBUTING.md](./CONTRIBUTING.md) to contribute, and [NOTICE.md](./NOTICE.md) for
provenance. Bundled third-party components:
Inter font (OFL 1.1), Rive runtime & type definitions (MIT, © Rive, Inc.).

*Translation of this section is pending; the English README is authoritative.
rive-mcp is an unofficial tool and is not affiliated with or endorsed by Rive, Inc.*
