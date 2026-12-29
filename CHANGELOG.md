# Change Log

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## yujunhuang.drawslidescode [Unreleased]

### Added

- A presentation in two files, `<name>.drawslides.xml` with the slides and `<name>.drawslides.jsonc` with the title, the words of the check of the spelling and the settings, lies in any folder, without a `package.json` and a `.vscode/settings.json`.
  The editor loads the plugins of the slides for it without a setting, and the build writes into `build/<name>/`, so several presentations lie in one folder.
  The key `slides` of the settings file names a folder of section files in place of the one file.
  The guide describes the files, the keys and the order in which the settings count.
- The editor follows a change of the settings file, and the sections Deck colors and Deck styles of the Format panel write their changes into it.
- VS Code completes the keys of `<name>.drawslides.jsonc`, shows their descriptions, marks an unknown key and shows a swatch before each color.
- The command *New Slide Deck…* and the mode `new` of the command line start a presentation in two files.
- The commands *Open the Settings of the Deck* and *Open the Slides of the Deck*, also as buttons in the title of the editor, lead from the slides to the settings and back.
  The button of the settings shows on each open drawing of a presentation, and on no other.
- The command *Move the Presentation to a Deck File…* and the mode `to-deck-file` write the settings file of a presentation in a folder from its `package.json`, its `.vscode/settings.json` and its `language-check-words.txt`.
  The slides and the templates take the ending `.drawslides.xml` when the user asks for it, a single slide file also takes the name of the settings file, and no file is deleted.
- The modes of the command line that read a presentation take a settings file or a slide file in place of the folder.

### Changed

- The commands of VS Code run on the presentation of the slides or of the settings file in the active tab, also in a window without a folder.
  They ask for the presentation when a folder holds several, such as two in two files, or one in two files beside that of a `package.json`.
- A folder of section files may hold files ending in `.drawslides.xml`, and the build stops on a folder that holds both this ending and `.drawio.xml`.
- The default of `drawSlidesCode.templates` also lists the files `*.drawslides.xml` in `templates/` of the presentation.
- *Set Up a Presentation in This Folder* and `init` start no presentation in a folder that holds a settings file `<name>.drawslides.jsonc`.
- The command line names a missing path as missing, where it reported a folder without slides.

### Fixed

- The build reads a `.vscode/settings.json` that starts with a byte order mark, where it stopped with a message on the syntax.
- *Import Colors from TeX* ends the lines that it writes as the settings file does, where it wrote LF into a file with CRLF.
- A library of `drawSlidesCode.customLibraries` that does not load is left out with a line in the output channel, where it kept every other setting from the editor.
- A setting or a path that holds `</script>` or `$&` reaches the page of the editor as it is written, where it broke the page.
- A drawing whose `<mxfile>` holds the attribute `host` after another attribute is saved with one `host`, where the extension added a second one.

## yujunhuang.drawslidescode [0.4.0]

### Added

- A row of the Slides list drags to another place among the rows of the section file in the editor, and its pages move there.
  A slide carries its steps and the hidden pages between them, and a step or a hidden page carries its own page.
  The left half of the list drops the row as a slide and the right half as a step of the slide above the place, and a line between the rows marks the place with a label such as `step 3 of Plot`.
  A bar over the list names the two halves and lights the one of the place, that half is tinted, and a step place outlines the rows of the slide that the drop joins.
  The drop renames the pages, so that their names give the slides and the steps of the new order, and a step dropped as a slide asks the name of its new slide.
  A drop that makes a slide name disappear or gives another warning of the build asks first, and Cancel leaves the file as it was.
  The gray rows and the rest of the editor take no drop, and each drop is one edit of the undo history.
- A right click on a row of the Slides list opens a menu of the operations on its slide, its step or its page, and the key ContextMenu and Shift+F10 open the menu of the current row.
  The menu closes as the menus of the systems close: at a press outside it, at Escape, when the focus leaves the editor, when the window changes size, at a turn of the wheel, and when its row leaves the list.
  A slide offers *Insert slide after*, *Duplicate slide*, *Rename slide…*, *Hide slide*, *Move up*, *Move down*, *Make steps of the slide before*, *Delete slide*, and *Collapse steps* or *Expand steps* for a slide with steps, which fold the step rows as the triangle does.
  A step offers *Duplicate step*, *Rename slide…*, which renames its slide after a warning in its dialog, *Move step up*, *Move step down*, *Split into a new slide here…*, *Hide step* and *Delete step*.
  A hidden slide offers *Show slide*, *Duplicate hidden slide* and *Delete hidden slide*, which act on the pages of the hidden slide, and a hidden step, an indented hidden page, offers *Show step*, *Duplicate hidden step* and *Delete hidden step*.
  These rows keep the page items of draw.io in a submenu *Slide tab*, as *Rename…*, *Duplicate* and *Remove*, and a gray row of another section file offers *Open at this slide*.
  Every text of the Slides list and of its menus, such as the labels of the items and of the places of a drop, the tooltips, the header and the warnings, calls a page a slide.
  Each item renames the pages as a drop does, asks first when it gives a warning or removes or hides a page that a link leads to, and is one edit of the undo history.
- The Slides list selects several rows of the section file in the editor, as the slide navigators of Keynote and PowerPoint do.
  A click with Ctrl or Cmd adds a row or takes it out, a click with Shift selects a run of rows, and Shift with an arrow key extends the selection, whose rows are tinted.
  A row of the selection drags every selected row to the place together, in the order of the list, and the selected steps that drop as a slide become one new slide whose name a dialog asks.
  A right click on a row of the selection opens a menu of *Duplicate selected rows*, *Hide selected rows*, *Show selected rows* and *Delete selected rows*.
  Each item does to every selected row what the item of that row does, in one edit of the undo history.
- The up and down arrow keys on the canvas, while no cell is selected, select the page of the row above or below in the Slides list, where draw.io scrolled the page.
- Cells copied or cut on one slide paste onto another slide at the coordinates that they had on their slide, wherever the mouse pointer is, through the plugin `paste-in-place.plugin.js`.
  A paste onto the slide of the copy, a second paste onto the same slide and *Paste here* keep the paste of draw.io.
- While the mouse drags a rubber band of selection over the canvas, the cells that the release would select have a blue outline, and the selected cells that it would take out of the selection a dashed red outline, through the plugin `selection-preview.plugin.js`.
  Without Alt, a cell that the rubber band touches and does not contain has a dashed orange rectangle on the box that the rubber band has to contain to select it, such as the bounding box of a rotated shape.
  The outlines follow Alt and the keys of a toggle, Shift, Ctrl and Cmd, and go away at the release and at Escape.
- While a label is edited, the tab Text of the Format panel holds the sections Deck colors and Deck styles right after the section Font.
  A style and the buttons Fill and Line give the cell of the label a style or a color, and a swatch and Font color the selected text, without ending the edit.
- The setting `drawSlidesCode.undoHistorySize`, 200 by default and at least 10, gives the number of edits that the undo history of the editor keeps, and the editor follows a change of it without a reload.

### Changed

- The slide numbers, the total and the Slides list follow the unsaved edits of the section files, about 100 ms after each edit, where they waited for a save.
  A rename of a page renumbers the deck at once, also with `files.autoSave` set to `onFocusChange` or `off`, and the warnings of unsaved changes in the status bar and the header of the Slides list are gone.
- A hidden page of the section file in the editor shows its preview in the Slides list, faded, under its gray title, where its row held the title alone.
  The pages of a hidden slide after its first one and a hidden last step of the slide name of its slide are indented as steps.
  The triangle of the slide hides such a step, and the drag and the items of the slide carry it with the slide, under the new slide name of a drop as a step or of a split.
  Both halves of the gap before such a step drop a row as a step of the slide.
- The gray rows of the other section files of a deck show previews of their saved pages, with their saved numbers, where they showed titles alone.
  A change of the pages of such a file on disk, such as by an agent or by git, draws its previews again.
  A new outline or new settings that come while a preview of the list draws have the preview drawn again, where the first preview of a page kept the numbers and the saved page of the outline before.
- The text of a section file changes only at an edit, so VS Code marks the file modified from an edit on and never after a look.
  Showing a page, a move or a new name of pages, the load and a merged change of the text keep the text of each page that is not in the form of the editor, such as a page that an agent wrote, where the first look at such a page marked the file modified.
  An edit writes its page alone in the form of the editor, and its undo gives the page its text back.
  A merged change of the form of a page alone, such as a new order of the attributes of a cell, stays in the text.
- An undo in the drawing that brings the text back to the file on disk, such as the undo of every change since the save, marks the file unmodified again.
  VS Code clears the mark only after its own undo, so the editor saves the file then, which writes the same bytes.
- The previews of the Slides list start as the drawing opens, where they waited 2 seconds, because a load is no edit.
  Each preview draws the graph of its page and its SVG in two idle tasks, each in an idle period of 10 ms or more, which takes the longest task of the previews on a deck of 82 pages with a CPU four times slower from about 260 ms to 180 ms.
  A page that has no such idle period for 2 seconds, such as one with an animated edge on a slow machine, waits once and then draws its previews in the shorter idle periods.
- A switch of pages, such as a click on a row of the Slides list or on a page tab, is no step of the undo history.
  An edit made before looking at other slides therefore takes one press of Undo, and a switch of pages after an undo keeps the redo.
  Undo and Redo first show the page on which the edit was made.
- A switch of pages no longer writes the whole file into one text for the autosave, which halves the time of a click on a row of the Slides list on a deck of 82 pages, from about 63 ms to 32 ms.
  The extension finds the part of the text that an edit changes in about 0.2 ms on that deck, where it took about 14 ms.
  The autosave of an edit, an undo or a drop writes again only the text of the pages that changed, which takes an edit on that deck from about 37 ms to 16 ms, an undo from 44 ms to 23 ms and a drop in the Slides list from 73 ms to 63 ms.
- The undo of a move, an insert or a removal of pages puts each page back beside the pages that were beside it, so a change of the text merged in the meantime leaves the undo right.
- Ctrl+Z, Ctrl+Shift+Z and Ctrl+Y in a text field of the Format panel or of a dialog undo the typing in the field, where they reached the undo of the text document in VS Code.
  On a checkbox or a radio button outside a dialog, such as *Fill* of the Format panel after a click, they undo and redo the edits of the drawing.
- A change of the text of a section file merged into its drawing, such as *Edit › Undo* of VS Code, gives the drawing every change of the text: its cells, its pages, their order and their names follow the text.
  The drawing kept an edit of a cell or a deletion of a slide that the text took back, and the next edit of the drawing wrote it into the text again.
- The build and the plugins of the editor read the checks of a slide name that starts two slides and of steps out of order from `drawio-custom-plugins/slides/slide-name-rules.js`, so a move in the Slides list warns as the build does.

### Fixed

- A deck in one file, `slides.drawio.xml`, leaves its backup slides out of the total of the slides, from a shown page whose slide name contains `backup-slides`, such as `section-backup-slides-1`, to the end of the file.
  Only the name of a section file marked the backup slides before, so every slide of a deck in one file counted.
  The build, the numbers of the editor, the status bar and the outline of `npm run outline` read the backup slides alike, and a page marks them in a deck of section files as well.
- A second click on the button ☰ of the HTML file, or a click on the slide, closes the open outline, where the outline covered the button and a click on the slide left it open.
  The bar of the buttons stays shown right of the open outline.
- The previews of the Slides list show the pictures of the deck, such as `image=assets/plot.png`, which they left blank in VS Code.
  draw.io sent each picture through a proxy that the webview lacks, because the pictures have another origin than the page there.
  A preview now draws each picture at the size that it shows, about 1.5 times its pixels, and keeps at most 200 such small copies, where draw.io kept every picture at its full size for the session.
- The preview of a slide with content past its edge has the size of one slide, where it covered the content with pages and showed the slide shrunk into a corner.
- The editor lays out a list of a label as the HTML file and the PDF do.
  A style sheet of the Export Properties dialog gave every `li` of the editor a padding of 3 px above and below, so each item of a list in a label stood 6 px lower than the one before it in the build, and a circle or an arrow placed on an item in the editor missed it in the build.
  The dialog holds no list, and the style sheet is gone.
- The slide template names STIX Two Text by its `css2` address of Google Fonts, so the editor draws bold italic text in the bold italic face, as the HTML file does.
  The address `css?family=` of the first API serves no bold italic face for the axis syntax `ital,wght@` that draw.io writes, so on a machine without the font the editor drew such text as italic.
  Every cell names its web font in its own style, so a deck made from an earlier template keeps the old address until its cells change.

## yujunhuang.drawslidescode [0.3.0]

### Added

- The editor of a section file shows the Slides list on the left, through the plugin `slide-navigator.plugin.js`.
  In the themes kennedy and simple, the tabs Slides and Shapes at the top of the pane of the shapes switch between the list and the shapes.
  The pane shows when the editor opens and stays shown in a narrow editor while the list shows, and the item Shapes of the menus and Ctrl+Shift+K choose the tab Shapes while the list shows.
  In the themes min and sketch, the list is a floating window.
  The item Slides of the menus, such as View, shows and hides the list.
  Each section of the deck heads its slides, and a row of a slide holds the slide number, a preview and the title that the HTML file and the PDF give the slide.
  The later steps of a slide sit under it and collapse, also when they run on from the section file before, and a page whose name ends in `-hide` is a short gray row.
  A click on a row selects its page, and the list follows the current page.
  The slides of the other section files show in gray, and a click on one opens its file, or brings its editor to the front, at that slide.
  The previews draw a copy of each page with its slide number while the editor is idle, and change nothing in the file.
- The editor of a section file draws `%slide%` and `%slides%` as the numbers of the deck saved on disk, through the plugin `slide-numbers.plugin.js`, while the file keeps the tokens.
  The status bar shows the place of the current page, such as `Slide 12/61`.
  The status bar and the header of the Slides list warn while a section file of the deck has unsaved changes, which the numbers leave out until the save.
  The header of the Slides list also names a section file that the last build found out of the form of the editor, with the command Normalize Section Files.
- A picture of the current page first asks whether it shows the slide number as the number, as the placeholders or not at all.
  Copy as Image, Copy as SVG and the command Export of the extension to PNG or SVG ask so.
  The dialog opens only when the cells of the picture draw a number, and it offers the last choice first.
  The picture of the command Convert To... to `.drawio.svg` or `.drawio.png` draws the placeholders, as the drawing in the new file holds them.
- The command Normalize Section Files and the mode `normalize` of the command line write each section file of a deck in the form of the editor.
  Showing a page in the editor then leaves the file unchanged.
  The command changes no cell, and no attribute of a page other than the position of the view.
  `normalize --check` only reads, and ends with exit status 1 when a file is out of that form.
  Every build warns of a section file out of that form and names the pages that the editor would rewrite.

### Changed

- The build and the plugins of the editor read the rules of the page names from one file, `drawio-custom-plugins/slides/slide-name-rules.js`, so the editor and the built formats give a slide one number and one title.
- `dist/THIRD-PARTY-NOTICES.md` also holds the license of each package that `src/vendor/` ports, such as the formatter of XML.

### Fixed

- The editor keeps the final line break of a file, where it took the line break out when it wrote the file.
- The editor writes an edit of a drawing to its document in a time proportional to the size of the drawing.
  The formatting of the text grew much faster before, and took most of a second per edit of a large drawing.
  Edits that follow one another quickly reach the document in their order.
- The build reads an empty page written as `<diagram .../>` as a page of its own, where it took the page after it into the empty page.
  The build reads the name of a page from the page alone, where a page without a name took the name of a cell inside it.
- The editor writes the host of the extension into the `<mxfile>` of a file without a host as an attribute of its own, where it wrote it against the next attribute, as in `host="65bd71144e"agent="…"`.
- A save that follows an edit of the document that VS Code refused leaves the file as it is, where it wrote the file without the last change of the drawing.
- A hidden file of the slides folder, such as `.2-copy.drawio.xml`, is no section file for the build, the colors and the editor alike.
- The check of the language leaves out a label that holds `%slides%` alone, as it leaves out a label with `%slide%`.

## yujunhuang.drawslidescode [0.2.2]

### Changed

- The fork takes in version 1.19.0 of the original hediet.vscode-drawio, whose section follows the section of the fork's version 0.1.0 below, and draw.io 32.7.4 in place of 32.6.9.
  The setting `drawSlidesCode.config` holds options of the configuration of draw.io, such as `{"zoomWheel": false}`, which scrolls the editor with the mouse wheel instead of zooming it.
  The dialog Extras > Configuration of the editor writes the options into the user settings, and keeps the API keys of the AI options in the secret storage of VS Code.
  The Markdown with Diagrams editor shows the text as the Markdown preview of VS Code does, and edits the source of the block clicked.
  The setting `drawSlidesCode.inlineEditor.theme`, which had no effect, is removed.

### Fixed

- The inline Markdown editors run only the commands of VS Code that the code block editor allows, and open only http, https and mailto links, where they ran any command and opened any link that a diagram asked for.

## yujunhuang.drawslidescode [0.2.1]

### Fixed

- The editor of a deck writes the attributes of `<mxGraphModel>` of every page in one order, through the plugin `page-attribute-order.plugin.js`.
  The editor wrote a page off screen whose cells had changed, such as a page that a merge of a file rewritten by a script reached, with `page` second among the attributes, so git showed the section file as modified on pages that nobody edited.
- The command Export Colors to TeX names the settings file in the header of the TeX file with `/` on Windows too, so that a deck writes the same file on every system.

## yujunhuang.drawslidescode [0.2.0]

### Added

- A build without the path of a browser tries the programs `chromium`, `chromium-browser`, `google-chrome` and `google-chrome-stable` of the PATH after the Chromium of Playwright, Google Chrome and Microsoft Edge, so that a Linux such as NixOS builds without `--browser`.
  A program of the PATH that takes more than 30 seconds to start counts as one that fails to start.
  When no browser starts, the message names each program of the PATH that the build tried, or says that the PATH holds none of the four.

- The section Deck styles of the Format panel, after Deck colors, lists the styles of the setting `drawSlidesCode.deckStyles` of a deck, one grid per kind of geometry.
  The kind of an edge is wire, and the kind of a vertex is its shape, such as rectangle or ellipse.
  A click on a style gives it to the selected cells, and New style from selection saves the style of a selected cell.
  Update redefines a style from a changed cell and writes the change into every cell of the deck linked to it.
  A cell links to its style through `deckStyle=<name>` beside the keys of the style, keeps its keys of geometry, and keeps the keys in which it differs from the style.
  The build warns of a cell linked to a style that the setting does not define.
- A new deck starts with the styles `talkTitle`, `slideTitle`, `bulletText` and `slideNumber` of the kind text in `drawSlidesCode.deckStyles`, which the cells of the template link to, so a slide inserted from the template takes the styles of its deck.

### Changed

- The build of the extension and `dist/cli.js` need Node.js 22 or later, as `engines` of `package.json` says, and the continuous integration builds and tests on Node.js 22 and 24.
  On Node.js 26, `yarn build` stops in `vsce package`, as the README says.
  The commands of the README leave out `NODE_OPTIONS=--no-experimental-strip-types`, which the build does not need on those two versions.

## yujunhuang.drawslidescode [0.1.0]

The first version of the fork yujunhuang.drawslidescode, which edits slide decks drawn in draw.io and builds them into one HTML file and a PDF, in place of the Python build of the draw.io presentation framework.
The versions below are those of the original hediet.vscode-drawio, from which the fork starts at version 1.18.0.

### Added

- The settings of the extension read `drawSlidesCode.<name>`, the editor is `drawSlidesCode.textEditor`, and `*.drawio.xml` opens in it.
- The extension loads the plugins of the slides from its own folder for a drawing whose setting `drawSlidesCode.slides` is true: single page, click-through, edit at click, list styles and markers, language check, view position, deck pictures, Insert slide from the templates of the deck, and media.
- The colors of a deck are the setting `drawSlidesCode.colors`, which defines them for the formulas, the color picker, the swatches and the list styles, and which the editor follows without a reload.
- The section Deck colors of the Format panel applies a color of the deck by a click on its swatch, and renames, recolors, adds and removes the colors, written back into `.vscode/settings.json` with its comments kept.
- A shape, a line or a text that takes a color from the section Deck colors keeps a link to the name of the color beside its value, such as `fillColor=#B20000;deckFillColor=red`, and the editor and the build draw it in the current value of the color.
  A new value, a new name or a removal of a color from the section goes into the section files, the templates and the open drawings of the deck in one edit of VS Code.
  A new value goes into each linked use, a new name into each link and each formula, and the last value of a removed color into each linked use and each formula, as `\textcolor[RGB]{178,0,0}{x}`.
  A drawing with unsaved changes takes the edit in its editor and stays unsaved.
  The removal asks first, in a dialog that counts the linked shapes, lines and texts and the formulas that keep the value, with the buttons Delete and Cancel.
  A new value written in `.vscode/settings.json` goes into the files after a question.
- The build of a deck in TypeScript, in `src/deck/`, with no Python.
  The build exports the pages with the draw.io viewer of the extension in a headless Chrome, Edge or Chromium driven through `playwright-core`.
  The build then writes the HTML file with the links, the videos and the embedded pages of the cells, and the PDF with its bookmarks.
- The commands Build the Presentation, Build the HTML File of the Presentation, Build the PDF of the Presentation, Watch the Presentation, Stop Watching the Presentation, Check the Spelling and Grammar of the Presentation, Show the Outline of the Presentation, Import Colors from TeX, Export Colors to TeX and Install Chromium for the Build.
  The build, the check and the installation of Chromium show their progress in a notification that cancels, and a watch shows an item in the status bar.
  Every command writes its lines into the output channel, and the check puts its issues into the Problems view.
- The setting `drawSlidesCode.browserPath`, the browser of the build.
- The command line `dist/cli.js`, with the modes `init`, `vscode`, `build`, `html`, `pdf`, `watch`, `outline`, `check`, `from-tex`, `to-tex`, `color-config`, `embed-pictures`, `migrate`, `place-logos` and `screenshots`.
- The launcher `drawslidescode.cjs`, which the set-up copies into each deck, and which runs the command line of the newest version of the extension that VS Code, VS Code Insiders or VSCodium has installed, for the scripts of the `package.json` of the deck.
- The command Set Up a Presentation in This Folder starts a deck or sets up the editor for one from the template and the starting palette in `deck-templates/`, and offers to move a deck whose scripts run `build-slides.py` of the framework to the launcher.
- The guide for authors of slides, `docs/presentations.md`, the skills `deck-skeleton`, `deck-html` and `deck-pdf` in `skills/`, and `GOALS.md`, from the draw.io presentation framework.

### Changed

- The extension needs VS Code 1.90 or later, whose Node.js 20 `playwright-core` needs.

### Removed

- The workflows of the original that published to the Marketplace, triaged issues and opened pull requests for new versions of draw.io.

## [1.19.0]

### Added

- `hediet.vscode-drawio.config` holds options of the [Draw.io configuration](https://www.drawio.com/doc/faq/configure-diagram-editor), for example `{"zoomWheel": false}` to scroll with the mouse wheel instead of zooming [#552](https://github.com/hediet/vscode-drawio/issues/552). The Draw.io editor and the inline Markdown editors use it; a setting of the extension that is set wins over the same option there. In newer Draw.io versions, _Extras > Configuration_ in the editor changes it too and keeps API keys in VS Code's secret storage instead of the settings

### Changed

- Updated Draw.io to v32.6.10
- The Markdown with Diagrams editor shows the text as VS Code's Markdown preview does and edits it as Markdown: a click on a paragraph, heading or list shows its source, and an edit changes only its lines. Enter continues lists and quotes, Tab indents list items, Ctrl/Cmd+B and Ctrl/Cmd+I toggle bold and italic, and Ctrl/Cmd+click opens a link

### Removed

- The `drawio-inline-editor.theme` setting, which had no effect: the inline editors follow `hediet.vscode-drawio.theme`

### Fixed

- The inline Markdown editors ran any VS Code command and opened any link a diagram asked for. They now run only the commands the code block editor allows and open only http(s) and mailto links
- Saving a diagram in the Markdown with Diagrams editor could write it into another block that looked the same. It now saves nothing if its block can't be found for sure

## [1.18.0]

### Added

- The inline Markdown diagram editor shows the inline toolbar for selected shapes and the spring move handle, which moves a shape together with the shapes connected to it. The full editor opened from an inline diagram shows them too
- `hediet.vscode-drawio.export` takes `{ source, destination?, format?, overwrite? }` and exports a diagram file to SVG, PNG or `.drawio` without opening it and without prompts, for other extensions and automations [#548](https://github.com/hediet/vscode-drawio/issues/548)

### Changed

- Updated Draw.io to v32.6.9

### Fixed

- In Restricted Mode, the settings of an untrusted workspace could load custom libraries and plugins from any local file and change which Draw.io app the editor loads. VS Code now ignores the workspace values of `customLibraries`, `plugins`, `offline` and `online-url` there and uses only your own settings [#494](https://github.com/hediet/vscode-drawio/pull/494)
- In online mode, the editor exchanged messages with any page its Draw.io frame showed. It now only talks to the origin of the configured `online-url`
- Inserting PlantUML (Arrange > Insert > Advanced > PlantUML) never finished: the editor kept showing the loading spinner and inserted nothing [jgraph/drawio#5822](https://github.com/jgraph/drawio/issues/5822)
- The color buttons of the inline toolbar in the inline editor opened nothing

## [1.17.0]

### Added

- `hediet.vscode-drawio.svgAppearance` sets the colors of `.drawio.svg` files and SVG exports: `light` (the default), `auto` (adapts to the color scheme of the page that shows the SVG) or `dark`. Files saved in a dark editor were adaptive SVGs and are light again unless the setting is `auto` [#217](https://github.com/hediet/vscode-drawio/issues/217)

### Changed

- Updated Draw.io to v32.3.0

## [1.16.0]

### Added

- PlantUML code blocks (```` ```plantuml ```` and ```` ```puml ````) get a `Convert to draw.io` CodeLens and a `Convert PlantUML to Draw.io` command, which turn them into editable Draw.io diagrams like Mermaid blocks

### Changed

- Updated Draw.io to v32.0.1

### Fixed

- Saving a `drawio` code block removed the blank line between the block and the next paragraph
- `Convert Mermaid to Draw.io` from the command palette always reported that no mermaid code block was found. It now converts the block at the cursor
- A failed Mermaid conversion left an empty diagram that an edit would autosave over the Mermaid source. The source block is now restored and the reason is shown
- `Export To...` as .png always exported the first page of a diagram with several pages. It now exports the page that is visible in the editor, like the .svg export [#522](https://github.com/hediet/vscode-drawio/issues/522)

## [1.15.0]

### Fixed

- Diagram background colors were ignored in the inline editor, its full screen viewer, the Diagram Preview panel and the Markdown code block editor, so a white background with Adaptive Colors set to None showed the dark editor background in dark themes [#536](https://github.com/hediet/vscode-drawio/issues/536)

## [1.14.0]

### Changed

- The inline editor toolbar tells the viewer and the full editor apart: a present icon opens the read-only viewer and the expand icon opens the full editor. The Edit label is gone since the inline diagram itself is editable
- The mouse wheel zooms in the full screen viewer
- The viewer's fit button toggles between fit and actual size (1:1) and shows which one comes next

## [1.13.0]

### Changed

- Clearer inline editor toolbar icons: fit, actual size (1:1), full screen view and a labeled Edit button, and the toolbar tooltips now show

## [1.12.0]

### Changed

- Updated Draw.io to v31.5.3

### Fixed

- `Convert to draw.io`, `Edit Diagram` and the Draw.io Inline Editor for `.drawio` files were stuck on "Loading draw.io editor..." [#534](https://github.com/hediet/vscode-drawio/issues/534)
- An uncaught `Unexpected end of JSON input` error was logged every time a diagram was opened

## [1.11.0]

### Changed

- Updated Draw.io to v31.5.2

### Fixed

- `Properties`, `Import...`, `Export...` and `Convert...` were missing from the File menu of the default Kennedy theme, so the export zoom could not be set and PNG exports were limited to 100% [#532](https://github.com/hediet/vscode-drawio/issues/532)
- `Save` was listed twice in the File menu of the simple, sketch and min themes

## [1.10.0]

### Added

- Inline Draw.io editors for ```` ```drawio ```` fenced code blocks in VS Code's experimental Markdown editor (Insiders only), via the `markdown.codeBlockEditorProviders` contribution [#521](https://github.com/hediet/vscode-drawio/issues/521)
- Inline diagram editing in Markdown files: `drawio` code blocks and linked `.drawio.svg`/`.drawio.png` images get CodeLens actions to edit, preview and lock them, and render in the built-in Markdown preview
- `Convert Mermaid to Draw.io` command, which turns a Mermaid block into an editable Draw.io diagram
- New themes: `auto`, `simple` and `sketch`
- New settings `showTooltipIcons`, `showLinkIcons` and `showConnectHandle`, replacing the tooltips example plugin
- README section on using `.drawio` files with AI assistants

### Changed

- Updated Draw.io to v31.4.5

### Fixed

- Autosave in the standalone diagram editor
- `extensions.min.js` was loaded twice
- Saving linked diagrams in the full-page inline editor
- Save shortcuts in the inline editor: `Ctrl+S` saves and `Ctrl+Shift+S` opens Save As

## [1.9.0]

### Fixed

- Reverts change to automatically follow VS Code dark/light theme [#457](https://github.com/hediet/vscode-drawio/issues/457)


## [1.8.0]

### Fixed

- v1.7.0 breaks themes [#456](https://github.com/hediet/vscode-drawio/issues/456)

## [1.7.0]

### Changed

-   Updates Draw.io to 26.0.2
-   Removes donation dialog
-   Do not let draw.io handle cmd+p/cmd+shift+p keyboard shortcuts on Mac

### Added

-   Introduces setting `hediet.vscode-drawio.resizeImages` (fixes [#360](https://github.com/hediet/vscode-drawio/issues/360))

### Fixed

-   Maths not rendered when exporting diagram (address [#180](https://github.com/hediet/vscode-drawio/issues/180))
-   Shapes not loading (BPMN + general) (fixes [#354](https://github.com/hediet/vscode-drawio/issues/354))

## [1.6.5] - 2022-03-16

### Added

-   Two commands to allow code linking to work with hierarchical document symbols (addresses [#167](https://github.com/hediet/vscode-drawio/issues/167), [291](https://github.com/hediet/vscode-drawio/issues/291))
    -   `linkSymbolWithSelectedNode` to link by symbol path and document URI
    -   `linkWsSymbolWithSelectedNode` to link solely by symbol path
-   Add support for settings:
    -   `zoomFactor` to control trackpad and mouse wheel sensitivity (fixes [#301](https://github.com/hediet/vscode-drawio/issues/301))
    -   `globalVars` to bypass arbitrary custom plugin configuration to `Editor.globalVars` (addresses [#298](https://github.com/hediet/vscode-drawio/issues/298))

## [1.6.4] - 2021-12-21

### Changed

-   Updates Draw.io to 16.0.0

## [1.6.3]

### Changed

-   Add support for settings:
    -   `style`
    -   `defaultVertexStyle`
    -   `defaultEdgeStyle`
    -   `colorNames`
-   `defaultColorSchemes` setting can now have a title attribute
-   Updates Draw.io to 14.9.9
-   Migrates to memento for draw.io local-storage

## [1.6.2]

### Fixed

-   Removes redundant web extension kind definition.

## [1.6.1]

### Fixed

-   Files can be linked again.

## [1.6.0] - 2021-07-11

### Changed

-   Updates Draw.io to 14.8.0
-   Code Link Match filter includes characters `<`, `>` and `,` to support generic class names (fixes [#240](https://github.com/hediet/vscode-drawio/issues/240)).

### Fixed

-   When Draw.io applies an external change to the document, it no longer emits another change (fixes [#215](https://github.com/hediet/vscode-drawio/issues/215)).
-   Emits proper line breaks instead of &#xa; (fixes [#209](https://github.com/hediet/vscode-drawio/issues/209)).
-   When execution of a command throws, a more detailed error message is shown (fixes [#239](https://github.com/hediet/vscode-drawio/issues/239)).

### Added

-   Uses full `zh-tw` language code (instead of just `zh`) if VS Code reports this language.
-   Makes the extension ui, workspace and web ready.

## [1.5.0] - 2021-05-29

### Changed

-   Updates Draw.io to 14.7.3.

### Added

-   Add support for untrusted workspaces.
-   Adds support for sketch theme.

## [1.4.0] - 2021-02-14

### Changed

-   Removes metadata from xml. This includes an etag, last modified date and other information.

### Added

-   SVG link targets are configurable now (see [#204](https://github.com/hediet/vscode-drawio/issues/204)).
-   Option to disable SVG 1.1 warning

### Fixed

-   When changing properties in the properties dialog and saving the diagram after applying the change, the diagram was saved as compressed xml (if it was opened as xml). With this fix it is always saved as uncompressed xml.

## [1.3.0] - 2021-01-17

### Changed

-   Updates drawio to 14.2.4.
-   Implements _Properties_ dialog to configure scale and border for SVG and PNG exports.

## [1.2.0] - 2020-11-19

### Changed

-   Updates drawio to 13.10.0.

## [1.1.0] - 2020-11-08

### Added

-   A context menu item has been added to the explorer view to link nodes to arbitrary files (see [#169](https://github.com/hediet/vscode-drawio/issues/169)).

### Fixed

-   `shift+f3` (find previous) is uncovered when the find-widget is visible (see [#174](https://github.com/hediet/vscode-drawio/pull/174), by [@fbehrens](https://github.com/fbehrens)).
-   Fixes that code link changes didn't trigger a document change.

## [1.0.3] - 2020-10-15

### Added

-   Add "Preset Colors" and "Custom Color Schemes" settings (see [#145](https://github.com/hediet/vscode-drawio/issues/145), by [@AvroraPolnareff](https://github.com/AvroraPolnareff)).
-   Add "New Draw.io Diagram" to the command palette (see [#145](https://github.com/hediet/vscode-drawio/issues/145)).

## [1.0.2] - 2020-10-12

### Fixed

-   Fix webview error when data directory is symlink (see [#152](https://github.com/hediet/vscode-drawio/pull/152), by [@jingyu9575](https://github.com/jingyu9575)).

## [1.0.1] - 2020-10-07

### Fixed

-   Fixes bug that leads to too many sponsorship dialogs.
-   Disables Alt+Shift+S and Ctrl+Shift+S, as everything save-related is handled by VS Code (see [#144](https://github.com/hediet/vscode-drawio/issues/144)).

## [1.0.0] - 2020-10-04

### Added

-   Enhanced Liveshare support: Cursors and selections of other participants are now shown.
-   Code Links can now refer to arbitrary code spans, not only to symbols.
-   Adds export/convert/save entries to the drawio menu.
-   Supports custom drawio plugins.
-   Other VS Code extensions can provide custom drawio plugins.
-   Adds a status bar item to quickly change the current drawio theme.
-   Adds drawio-language-mode (see [#130](https://github.com/hediet/vscode-drawio/issues/130)).
-   Users of the Insiders Build are asked for feedback after some activity time.
-   Users of the Stable Build are asked for sponsorship after some activity time.

### Changed

-   Updates drawio to 13.6.5.
-   Code Link looks for `#symbol` references in the entire label, not just in the beginning.
-   Hides the option to convert a drawio file format to itself.
-   Changes Category to "Visualization".

### Fixed

-   Fixes loss of data when changing theme in binary drawio editor with unsaved changes.
-   Fixes export/convert output to wrong directory when filepath contains '.' (see [#117](https://github.com/hediet/vscode-drawio/pull/117), by [@fatalc](https://github.com/fatalc)).
-   Fixes color problem when using light drawio theme in dark vscode theme (see [#129](https://github.com/hediet/vscode-drawio/issues/129)).

## [0.7.2] - 2020-06-28

### Added

-   Symbol Code Link Feature
-   "Draw.io: Change Theme" Command
-   Experimental Manual Code Link Feature (disabled by default)
-   Experimental Command "Edit Diagram as Text" (disabled by default)

### Changed

-   Uses `https://embed.diagrams.net/` as default URL when using the online mode.

## [0.7.1] - 2020-06-13

### Fixed

-   Fixes base URL. Resolves [#53](https://github.com/hediet/vscode-drawio/issues/53) and [#74](https://github.com/hediet/vscode-drawio/issues/74). (Implemented by [Speedy37](https://github.com/Speedy37))

## [0.7.0] - 2020-06-11

### Added

-   Support for creating and editing \*.drawio.png files!

### Changed

-   Ctrl-P is now forwarded to VS Code (see [#77](https://github.com/hediet/vscode-drawio/issues/77)).

## [0.6.6] - 2020-05-31

### Added

-   Read-only view when diffing diagrams.

### Changed

-   Better xml canonicalization. If only non-significant whitespace has been changed, the diagram should never reload.

### Fixed

-   Prevents Draw.io from marking the diagram as changed if it got reloaded from disk.

## [0.6.1]

-   Adds hediet.vscode-drawio.editor.customFonts to configure custom fonts.
-   Adds hediet.vscode-drawio.editor.customLibraries to configure custom fonts.
-   Encodes hediet.vscode-drawio.local-storage to make editing more difficult (other settings should be used for that).
-   Reloads diagram editor when the config changes.
-   Writes localStorage to the settings file it was read from.

## [0.6.0]

-   Implements a command that lets you export a diagram to svg, png or drawio.

## [0.5.2]

-   Implements a command that lets you convert a diagram to other editabled formats (e.g. drawio.svg).

## [0.5.1]

-   Fixes F1/Ctrl+Tab/Ctrl+Shift+P shortcuts.

## [0.5.0]

-   Reduces the size of the extension significantly.
-   Does not spawn an http server anymore to host Draw.io
-   Uses new Draw.io merge API for better Live-Share experience.

## [0.4.0]

-   Supports Draw.io features that required local storage:
    -   Scratchpad
    -   Languages
    -   Selected Libraries
    -   Layout Settings
-   Uses current VS Code locale settings for Draw.io.
-   Removes export options as they did not work.
-   Fixes bug when using VS Code remote development.
-   Fixes bug that caused empty drawio diagrams to be saved with xml compression.
-   Technical code improvements.

## [0.3.0]

-   Supports editing `*.drawio.svg` files.
-   Introduces `hediet.vscode-drawio.theme` to configure the theme used in the Draw.io editor.
-   Logs the drawio iframe/extension communication.
-   Fixes a memory leak.
-   Fixes a bug that resets the view/undo stack on save.

## [0.2.0]

-   Implements offline mode (enabled by default).
-   Implements config to disable offline mode.
-   Implements config to choose a custom drawio url.

## [0.1.3]

-   Treats `*.dio` files the same as `*.drawio` files.
-   Makes extension compatible with VS Code 1.44.

## [0.1.0]

-   Initial release
