# Presentations with DrawSlidesCode: the slide template, the build and the editor set-up

A presentation, or deck, is a set of draw.io slides that a person edits in the draw.io editor of this extension and an agent edits as XML text.
A presentation takes one of two forms:

- A presentation in two files is `<name>.drawslides.xml` with the slides and `<name>.drawslides.jsonc` with its settings, in any folder.
- A presentation in a folder has a folder of its own, with a `package.json`, a `.vscode/settings.json` and one draw.io file per section.

The settings file of a presentation is `<name>.drawslides.jsonc` in the first form and `.vscode/settings.json` in the second.
The build of the extension turns the slides into two things, both made of the same SVG of each page.
The first is one HTML file that presents the slides in a browser with their links, videos and interactive pages, and the second is a PDF.
The commands of the extension in VS Code and its command line `dist/cli.js` run the same build, so a person, an agent, a script and a CI job build a deck alike.
Paths in this guide that start at a folder of the extension, such as `deck-templates/`, are relative to the folder of the installed extension, or of a clone of this repository.

The folder `deck-templates/` holds what every presentation starts from:

| file | what it is |
|---|---|
| `slide-format.drawio.xml` | the template: six pages to copy slides from, three of which start a new presentation |
| `color-definitions.tex` | the starting palette, which a new presentation takes into its setting `drawSlidesCode.colors`, to change there: the `\definecolor` lines of the colors that the formulas of the co-design decks of the author name, whose header says where they come from |
| `named-colors.template.jsonc` | a color configuration of the editor to copy, with the names of the parts of draw.io that read its three settings |
| `named-colors-example.json` | an example color configuration of the editor, to replace with that of your own decks: the 26 colors of a deck of the author, with the names of their `\definecolor` for the colors of `color-definitions.tex` and of the codesign package, such as `green` and `cdF`, and names edited by hand for the others, so that no two names differ by a bracket or a shade word alone |
| `drawslidescode.cjs` | the launcher that the set-up copies into each presentation in a folder, which runs the command line of the newest installed version of the extension |
| `html-deck.html` | the page of the HTML file, whose placeholders the build fills in |

## The build needs the extension, git, Node.js and a Chromium

The build needs the following software:

- VS Code 1.90 or later with this extension, `yujunhuang.drawslidescode`, installed from its `.vsix` as the README of this repository says
- git, which makes each new presentation in a folder a repository of its own
- Node.js 22 or later with npm, for `npm run` and the command line
- a Chrome, an Edge or a Chromium for the export of the pages and for the PDF

The build draws each page with the diagrams.net viewer, the library of draw.io that draws a page in a web page, in a headless browser that it drives through `playwright-core`.
The browser is the first that starts of the Chromium that Playwright installs into its cache, Google Chrome, Microsoft Edge, and then the programs `chromium`, `chromium-browser`, `google-chrome` and `google-chrome-stable` that the folders of the PATH hold, in that order.
The programs of the PATH serve a Linux whose packages put Chromium or Chrome where Playwright does not look, such as NixOS.
A program of the PATH that takes more than 30 seconds to start counts as one that fails to start.
The command *DrawSlidesCode: Install Chromium for the Build* installs that Chromium once for every presentation, and the build then needs no network.
The user setting `drawSlidesCode.browserPath`, or the option `--browser <path>` of the command line, names another browser by the path of its program.
The viewer is the copy that the extension bundles, so the build draws with the draw.io of the editor.
The build also reads the plugins that it shares with the editor, the template and the defaults of the settings of the slides from the folder of the extension.
The environment variable `DRAWSLIDESCODE_EXTENSION` names a clone of this repository in its place.
`DRAWIO_VIEWER` names another `viewer-static.min.js`, as a path, a `file:` address or an address on the web, such as `https://viewer.diagrams.net/js/viewer-static.min.js`.
A viewer on this machine finds MathJax, the stencils and the pictures in the folder `webapp` of draw.io around it, so it sits in `webapp/js/`.
The build stops on a local viewer outside `webapp/js/` of draw.io, and on a path that names no file.

## Start a presentation in two files with the command New Slide Deck

In VS Code, run *DrawSlidesCode: New Slide Deck…* from the command palette.
The command asks where the slides go, writes the two files of the presentation there and opens the slides.
The dialog offers `talk.drawslides.xml` in the workspace folder, and the command also runs in a window without a folder.

The command line writes the same two files:

```sh
node <extension folder>/dist/cli.js new talk.drawslides.xml --title "My talk"
```

The extension folder of an installed version is `~/.vscode/extensions/yujunhuang.drawslidescode-<version>`, and a clone of this repository serves after its build.
`new` also takes the path with the ending `.drawslides.jsonc` or without an ending, and takes it after `--project` as well.
The title is the name of the presentation, unless `--title` gives another.
`new` and the command replace no file that exists.
Neither writes a `package.json`, a `.vscode/` or a git repository, so the two files may lie in any folder, such as the folder of a paper.
In a git repository, add `build/` to `.gitignore` by hand, because the build writes there.

The new presentation holds the three slides of the template that the section on a presentation in a folder below describes, with the starting palette and the styles that the cells of the template link to.

The files of the presentation are these:

```
talks/
├── talk.drawslides.xml               the slides, edited by hand
├── talk.drawslides.jsonc             the settings file, with the title, the colors, the styles and other settings
├── assets/                           pictures referenced as assets/<name>, and videos, when there are any
├── language-check-words.txt          words for the check of the spelling, when there are any
└── build/talk/                       written by the build
```

### The settings file holds the title, the place of the slides, the words and the settings of the presentation

The settings file `<name>.drawslides.jsonc` is JSON with comments, and a comma may follow the last entry.
`<name>` is the name of the presentation.
A settings file may read:

```jsonc
{
  "title": "Co-design of robots",
  // The words that the check of the spelling accepts.
  "words": ["antichain", "functor"],

  "drawSlidesCode.colors": {
    // The color of the markers of the lists.
    "accent": "#004D80",
    "green": "#008000"
  },
  "drawSlidesCode.slideSize": { "width": 1920, "height": 1080 }
}
```

Three keys belong to the settings file alone, and each may be left out:

| key | what it gives | without the key |
|---|---|---|
| `title` | the title of the HTML file | the name of the presentation |
| `slides` | the file of the slides, or a folder of section files | `<name>.drawslides.xml` beside the settings file |
| `words` | the list of the words that the check of the spelling accepts beside those of `language-check-words.txt` | the words of `language-check-words.txt` alone |

Every other key is a setting of the extension under its full name, with the value that it takes in the settings of VS Code.
The settings file may hold these settings:

| settings | where they are described |
|---|---|
| `drawSlidesCode.colors`, `drawSlidesCode.deckStyles`, `drawSlidesCode.listStyles`, `drawSlidesCode.listMarkers`, `drawSlidesCode.templates`, `drawSlidesCode.slideSize`, `drawSlidesCode.languageTool`, `drawSlidesCode.undoHistorySize` | in the sections of this guide on the colors, the styles, the editor, the spelling and the undo history |
| `drawSlidesCode.customColorSchemes`, `drawSlidesCode.presetColors`, `drawSlidesCode.colorNames` | in the section on the color configuration |
| `drawSlidesCode.customFonts`, `drawSlidesCode.customLibraries`, `drawSlidesCode.styles`, `drawSlidesCode.defaultVertexStyle`, `drawSlidesCode.defaultEdgeStyle`, `drawSlidesCode.globalVars`, `drawSlidesCode.simpleLabels`, `drawSlidesCode.plugins` | in the description that VS Code shows for the key |

VS Code completes these keys in the settings file, shows their descriptions and marks an unknown key.
The editor and the build ignore an unknown key, and name it in the output channel Drawio Integration Log and in a warning.
The editor also leaves out a value of the wrong kind, such as a list in place of a text, and the output channel names its place in the file.

A relative path in the settings file starts at the folder of the settings file.
`${deckFolder}` and `${workspaceFolder}` both stand for that folder there.

A setting in the settings file takes the place of the whole value that VS Code or the option `drawSlidesCode.config` gives it.
For a setting that the file leaves out, the editor takes the value of the settings of VS Code, and the build takes the value of `.vscode/settings.json` in the folder of the settings file.
A setting that none of them holds has the default of the extension.

The button *Open the Settings of the Deck* in the title of the editor of a drawing of a presentation opens its settings file, and the button *Open the Slides of the Deck* in the title of the settings file leads back.
Both are commands of the command palette as well.
On a drawing that belongs to no presentation, both commands stop and say so.

A `<name>.drawslides.xml` without a settings file is a presentation as well.
Its settings file is created by *Open the Settings of the Deck*, by *Import Colors from TeX*, and by the first change in the section Deck colors or Deck styles of the Format panel.
Such a change first copies the colors or the styles that the presentation has from the settings of VS Code into a settings file that holds none, because the setting of the file takes the place of theirs.

### The key slides names a folder of section files in place of one file

A long presentation may hold one file per section:

```jsonc
{
  "title": "My talk",
  "slides": "sections"
}
```

The folder then holds the section files, whose names order the sections, as the section on the file names below says.
The section files of one folder take one ending, `.drawslides.xml` or `.drawio.xml`, and the build stops on a folder that holds both.
This guide calls each file of slides a section file, also the one file `<name>.drawslides.xml`.

### Several presentations in two files lie in one folder

Each settings file is a presentation of its own, so `talk.drawslides.jsonc` and `poster.drawslides.jsonc` in one folder keep their slides, their settings and their builds apart.
They share `assets/`, `language-check-words.txt` and `.vscode/settings.json` of the folder.
A folder with a `package.json` and `sections/` may hold them as well, beside its own presentation.

A command of VS Code that runs on such a folder asks which presentation it takes, among those with a settings file, each `<name>.drawslides.xml` without one and the presentation of the `package.json`.
The command line stops on such a folder and names the settings files, one of which then goes into the command.

### The build of a presentation in two files writes into build/<name>/

The commands of VS Code in the table on the scripts below build the presentation of the slides or of the settings file in the active tab.
The command line takes the settings file or a file of the slides, after each mode that the table names:

```sh
node <extension folder>/dist/cli.js build talk.drawslides.jsonc
node <extension folder>/dist/cli.js watch talk.drawslides.jsonc
```

The build writes `build/<name>/<name>.html` and `build/<name>/<name>.pdf` beside the settings file, and its other files into `build/<name>/` as well.

The sections below give the paths and the commands of a presentation in a folder.
For a presentation in two files, read them as follows:

- `build/<folder>.html` is `build/<name>/<name>.html`, `build/<folder>.pdf` is `build/<name>/<name>.pdf`, and any other path in `build/` is one in `build/<name>/`.
- `npm run <mode>` and `node drawslidescode.cjs <mode>` are `node <extension folder>/dist/cli.js <mode>`, run in the presentation folder with `--project <name>.drawslides.jsonc` after the other arguments.
- The presentation folder is the folder of the settings file.

`watch` also builds again after a change of the settings file, whose new title and new slides it takes at once.

The build and `new` refuse the names `slides`, `media`, `export-cache` and `page-snapshots` for a presentation in two files that lies beside the presentation of a `package.json`, because that one writes folders of these names into `build/`.

### A workspace without trust shows the slides without the plugins

In a window whose workspace is not trusted, the editor opens the slides without the Slides list and the other plugins of the slides.
It also leaves out `drawSlidesCode.plugins` and `drawSlidesCode.customLibraries` of the settings file.
The command *Workspaces: Manage Workspace Trust* grants the trust, and the open editors then take the plugins and the settings.

New Slide Deck, Open the Settings of the Deck and Open the Slides of the Deck also run without trust.
Every other command that works on a presentation runs only in a trusted workspace.

### The name of a file and the settings files tell slides from other drawings

VS Code opens the files `*.drawslides.xml`, `*.drawio.xml`, `*.drawio` and `*.dio` in the draw.io editor of the extension.
The editor loads the plugins of the slides when the drawing belongs to a presentation, which the first of these rules that applies decides:

1. A settings file in the folder of the drawing, or in a folder above it, takes the drawing when the drawing is its file of slides, lies directly in its folder of section files, or is one of its templates.
   Among several settings files of one folder, the one with the name of the drawing comes first.
2. The setting `drawSlidesCode.slides` with the value `true` makes the drawing part of the presentation in its folder.
3. A `*.drawslides.xml` that no settings file takes is a presentation in two files whose settings file does not exist yet.
   When the settings file of its name exists and names other slides, the drawing belongs to no presentation.

Any other drawing, such as `figures/plot.drawio` beside a presentation in two files, opens as a plain drawing of draw.io.

## Start a presentation in a folder with the command Set Up a Presentation in This Folder

In VS Code, create a folder for the presentation, right-click it in the Explorer and run *DrawSlidesCode: Set Up a Presentation in This Folder*.
The command asks for the title, lists the files that it writes, and writes them after the confirmation.
The command line does the same without VS Code, from the folder that holds the new one:

```sh
node <extension folder>/dist/cli.js init my-talk --title "My talk"
cd my-talk
npm run build
```

`init` takes the folder relative to where it runs or as an absolute path, and creates the missing parent folders.
`init` refuses a folder that already holds a `package.json`, a `slides.drawio.xml`, a `sections/` that is not empty, a `.vscode/settings.json`, a `templates/slides.drawio.xml` or a `drawslidescode.cjs`, and a path below a file.
`init` also refuses a folder that holds a `<name>.drawslides.jsonc`, because the commands on that folder run on the presentation of that file, and the command of VS Code writes nothing there.
`init` also refuses to start when git is not installed.
`init` prints what it wrote:

```
sections/1-my-talk.drawio.xml written with the pages title-slide-1, section-divider-1, title-and-body-1
package.json, drawslidescode.cjs and .vscode/settings.json written, and .../my-talk is a git repository of its own
next, in .../my-talk: npm run build. Open the folder in VS Code to edit the slides.
```

A presentation in a folder is a git repository of its own, wherever it lies.
The user makes its first commit and adds its remote.

The new folder holds three slides, copied from the template: a title slide, a section divider and a slide of a title and a body.
Their text says what goes in each cell, in the style of real text, to overwrite in the `value` of each cell.
That text is the title, the date, the author and the affiliation of the title slide, and the title and the list of the body, whose formula and whose example of a word in italic show those constructs.

`init` writes the colors of `deck-templates/color-definitions.tex` into the setting `drawSlidesCode.colors` of `.vscode/settings.json` of the presentation, with the comment lines before each color and without the header of the file.
The formulas of the presentation then name those colors, as the section on colors below says.
`init` copies `deck-templates/slide-format.drawio.xml` to `templates/slides.drawio.xml`, the template of the presentation, from which the editor inserts a slide, as the section on VS Code below says.
`init` and the mode `vscode` also write the styles that the cells of the template link to into the setting `drawSlidesCode.deckStyles`, as the section on the styles of the deck below says.
The styles are of the kind `text`: `talkTitle` of the title slide, `slideTitle` of a slide and of a section divider, `bulletText` of the text with bullet points of a body, and `slideNumber`.
The cells of the template that play those roles link to them, so a slide inserted from the template takes the styles of its deck, and an update of `slideTitle` reaches every title of the deck.
`npm run build` prints what it did:

```
3 pages assembled from sections: 3 slides on 3 pages, and 0 backup slides on 0 pages
viewer: .../yujunhuang.drawslidescode-<version>/drawio/src/main/webapp/js/viewer-static.min.js
3 pages exported to .../my-talk/build/slides, 0 of them unchanged and copied from the cache
.../my-talk/build/my-talk.html written: 3 pages, 0 links, 0 videos, 0 embedded pages, 0 files beside the pages
3 pages printed to .../my-talk/build/my-talk.pdf
```

The command line prints each warning to its standard error, after `warning: `.
The commands of VS Code write the same lines and warnings into the output channel Drawio Integration Log.

The build exports several pages at once and copies a page that has not changed since the last build from `build/export-cache/`, so a build after an edit exports the edited pages alone.
`EXPORT_FRESH=1 npm run build` exports every page again.
A viewer on the web keeps the SVGs of the cache until `EXPORT_FRESH=1`, because the key of the cache holds the address alone of such a viewer.
`EXPORT_WORKERS` sets the number of pages exported at once, 4 by default, and `PAGE_WAIT` the most milliseconds that a page may take to draw, 15000 by default.
The pictures of the embedded pages wait `SNAPSHOT_LOAD_WAIT` milliseconds at most for the page to load, 30000 by default, and `SNAPSHOT_WAIT` milliseconds after the load, 500 by default.
The environment variables reach the command line and `npm run`, and the commands of VS Code take the defaults.

The pages count every step of a slide, so a slide in three steps is one slide on three pages.
`--outline` after `build`, `html`, `pdf` or `watch` in `package.json`, or `npm run outline` without a build, also prints the outline: each section file, and under it each slide with its number as the deck shows it and its pages.

## The scripts of package.json and the commands of VS Code build the presentation

Six scripts of `package.json` work on the presentation, and each has a command of the extension, in the command palette under the category DrawSlidesCode:

| script | command of VS Code | what it does |
|---|---|---|
| `npm run build` | Build the Presentation | exports the slides, then writes the HTML file and the PDF |
| `npm run html` | Build the HTML File of the Presentation | exports the slides, then writes `build/<folder>.html`, which presents the deck in a browser with an outline, the links, the videos and the embedded pages, and copies the videos and the pages into `build/media/` |
| `npm run pdf` | Build the PDF of the Presentation | exports the slides, then prints them into `build/<folder>.pdf`, with bookmarks of the sections, of their slides and of the pages of a slide in steps |
| `npm run watch` | Watch the Presentation | writes the HTML file again whenever a section file is saved, renamed, added or deleted, a file under `assets/` changes, or `.vscode/settings.json`, which holds the colors, changes. `watch` reads the key `config` of `package.json` at its start, so a change of the key takes effect when `watch` starts again |
| `npm run outline` | Show the Outline of the Presentation | prints the sections, the slides and their pages, without building |
| `npm run check` | Check the Spelling and Grammar of the Presentation | checks the spelling and the grammar of every label with LanguageTool on this machine, and prints each issue with its slide, as the section on spelling below says. The script ends with exit status 1 when it finds an issue, and the command puts each issue into the Problems view |

A command of VS Code runs on the presentation of the folder clicked in the Explorer, or else of the file in the active tab, or else of the workspace folder.
The command asks for the folder when the workspace has several, and for the presentation when the folder holds several.
The build, the check, the normalization of the section files and the installation of Chromium show their progress in a notification with the button Cancel.
A watch shows an item in the status bar, and every command writes its lines and warnings into the output channel Drawio Integration Log.
*Stop Watching the Presentation*, or a click on the item of the watch in the status bar, stops a watch.

The `package.json` of a presentation in a folder holds these scripts and no dependencies.
Each script runs the launcher `drawslidescode.cjs` with its mode alone, such as `node drawslidescode.cjs build`.
The launcher runs `dist/cli.js` of the folder that `DRAWSLIDESCODE_EXTENSION` names, or else of the newest version of the extension that VS Code, VS Code Insiders or VSCodium has installed.
The scripts therefore work on every machine with the extension, and after each update of it.
`node drawslidescode.cjs --help` lists the modes and the options of the command line.
The facts of the presentation that the scripts share stand once, under the key `config`:

```json
"config": {
  "title": "My talk"
}
```

`init` writes `title`, and writes `slides-dir` and `deck` only for a slides folder other than `sections` or a file other than `slides.drawio.xml`, the values of `--slides-dir` and `--deck`.
An option given after the `--` of `npm run` takes the place of its key, so `npm run html -- --title "Another title"` gives the HTML file another title.
An unknown key of `config`, or a value of the wrong kind, such as a list in place of a title, stops each of the six scripts with a message that names the key.

### A presentation of the draw.io presentation framework moves to the launcher

A presentation that the Python build of the draw.io presentation framework started runs `build-slides.py` of the framework in its scripts, such as `python3 '../tools/draw-io/build-slides.py' build`.
The commands of VS Code build such a presentation as it is.
For `npm run` without Python, the mode `migrate` copies the launcher into the presentation and rewrites each such script to `node drawslidescode.cjs <mode>`, with the options and the environment variables that the script gave:

```sh
node <extension folder>/dist/cli.js migrate path/to/old-talk
```

`migrate` prints the changes and asks before it makes them, and `--yes` makes them without asking.
The key `config` and every other key of `package.json` stay as they were, and so does the layout of the file.
A script that names `build-slides.py` in another place, such as after `&&`, stays as it is, with a warning to rewrite it by hand.
The command Set Up a Presentation in This Folder offers the same move, in a dialog that lists the changes, on a presentation whose scripts run `build-slides.py`.

## A presentation in a folder holds its sections and what the build writes

```
my-talk/
├── .git/                             the repository of the presentation
├── .gitignore                        leaves out what the build, macOS and Claude Code write
├── .vscode/settings.json             the editor set-up and the colors of the presentation, written by the set-up
├── package.json                      the scripts, and the title under config
├── drawslidescode.cjs                 the launcher of the command line, which the scripts run
├── templates/slides.drawio.xml       the template of the slides, copied by the set-up
├── sections/
│   ├── 1-opening.drawio.xml          section 1, edited by hand
│   └── 2-results.drawio.xml          section 2, edited by hand
├── assets/                           pictures referenced as assets/<name>, and videos, when there are any
└── build/                            written by the build
    ├── <folder>.html, media/         the HTML file and the videos and pages it shows
    ├── <folder>.pdf                  the PDF
    ├── slides/slide-NN.svg           one SVG per page, which both are made of
    ├── assembled.drawio.xml          every page in one file
    ├── outline.json                  the bookmarks of the PDF
    ├── export-cache/                 the SVG of each page, kept for the next build
    ├── page-snapshots/               a picture of each embedded page
    └── slide-file-forms.json         the form of each section file, kept for the next build
```

Edit the section files, the pictures, the files of `templates/`, `.vscode/settings.json` and the key `config` of `package.json`.
The build writes `build/` again on every run.
A picture is a cell whose style holds `shape=image;image=assets/<name>`, and the build writes the picture into the page as data from its file, because the export reads no file beside the page.
The editor of VS Code shows such a picture from its file, through the plugin `deck-pictures.plugin.js` of the extension.
`node drawslidescode.cjs embed-pictures` writes each such picture into its cell as data, with its name kept in the style key `assetSource`, so that another draw.io editor shows it as well.
The build writes the picture of such a cell from its file again, so a changed picture shows in the next build.
A presentation of a single file `slides.drawio.xml` instead of `sections/` builds as well.

## The command Move the Presentation to a Deck File gives a presentation in a folder a settings file

*DrawSlidesCode: Move the Presentation to a Deck File…* writes `<name>.drawslides.jsonc` into the folder of the presentation.
The new file holds the title and the slides of `package.json`, the words of `language-check-words.txt`, and the settings of `.vscode/settings.json` that a settings file may hold, with their comments.
From then on the presentation is one in two files, as the first sections of this guide describe it, and its settings file names its slides.

The command asks for the name and then offers two buttons:

- *Move* keeps the names of the slides.
- *Move and Rename* also gives the slides and the templates of the presentation folder the ending `.drawslides.xml`.
  A single slide file also takes the name of the settings file, so `slides.drawio.xml` becomes `my-talk.drawslides.xml` beside `my-talk.drawslides.jsonc`.
  An open drawing opens again under its new name, and the problems of the last check of the language move with it.
  The templates that another settings file names keep their names, with a warning that names that file.

The command line makes the same move, and the option `--rename` renames the files:

```sh
node <extension folder>/dist/cli.js to-deck-file my-talk --name my-talk --rename
```

The name is that of the folder when `--name` is left out, with `-` in place of a character that the name may not hold.

The move deletes no file and changes no text of a slide.
It writes nothing when a file of a new name exists.
The command of VS Code also stops while one of the files has unsaved changes, and while a build or a watch of the presentation runs.
The output lists the settings that stay in `.vscode/settings.json`, the drawings that are no slides and stay as they are, and the files that you may delete.
It keeps `.vscode/settings.json` while a drawing beside the slides takes its settings from there, such as `figures/plot.drawio.svg`.
It also lists the comments of `.vscode/settings.json` that belong to no setting that moved, for you to copy before you delete the file.

After the move, `npm run build` and the other scripts of `package.json` build the presentation with its settings file, and write into `build/<name>/`.
The key `config` of `package.json` no longer counts.
Each machine that runs the scripts then needs a version of the extension that has this command.
The move warns of a script that runs `build-slides.py`, that passes `--slides-dir` or `--deck`, or that names a renamed drawing, because such a script does not run on the moved presentation.
The move also warns when the folder holds the settings file of another presentation, because each script then has to name its settings file, as in `node drawslidescode.cjs build my-talk.drawslides.jsonc`.

## The file names order the sections, and the page names give the slides

A section file in a folder of section files is named `<number>-<name>.drawio.xml` or `<number>-<name>.drawslides.xml`, and the numbers order the sections.
Two files may not share a number, and the build stops with an error when they do.

A page is named `<name>-<step>`, such as `point-wise-probability-2`.
The pages present in the order of the files, and inside a file in the order of its page tabs in draw.io.
Pages that follow one another under one name are one slide shown in steps, which is how a slide makes something appear, so they share one slide number.

| page name | slide number shown |
|---|---|
| `title-slide-1` | 1/4 |
| `point-wise-probability-1` | 2/4 |
| `point-wise-probability-2` | 2/4 |
| `composition-1` | 3/4 |
| `summary-1` | 4/4 |

Nobody numbers a slide by hand.
Moving a page tab moves a slide, and renaming a file moves a section.
A name that ends in no `-<step>` is step 1.
Give two different slides two different names, or the build takes them for the steps of one slide.
A page whose name ends in `-hide`, such as `reset-metrics-example-1-hide`, stays in its file and out of the deck, and takes no slide number.

## The Slides list on the left of the editor shows the slides of the deck

The editor of a section file shows the Slides list on the left, where draw.io keeps the shapes.
In the themes `kennedy`, the default of the setting `drawSlidesCode.theme`, and `simple`, two tabs at the top of that pane, Slides and Shapes, switch between the list and the shapes, and Slides is chosen when the editor opens.
The pane then shows when the editor opens, also in a narrow editor, where draw.io would open it hidden, and it stays shown while the list shows and the editor narrows.
The item Shapes of the menus and Ctrl+Shift+K choose the tab Shapes while the list shows, hide the pane while the shapes show, and show the pane with the shapes while it is hidden.
The themes `min` and `sketch` keep the shapes in a floating window, and there the list is a floating window of its own on the left, shown when the editor opens.
The window of the shapes then moves to the right of the list.
The item Slides after the item Shapes of the menus, such as View, shows and hides the list.

The list holds every section of the deck in the order of the section numbers, each under a heading of its number and its title, such as `2 Results` for `2-results.drawio.xml`.
A row of a slide holds the slide number, a preview and the title of the slide.
The title is the slide name with spaces in place of its hyphens and a capital first letter, such as `Point wise probability` for the page `point-wise-probability-1`.
The outline of the HTML file and the bookmarks of the PDF give the slide the same title.
The later steps of a slide sit indented under its row as `step 2`, `step 3` and so on, and the triangle before the slide hides and shows them.
A slide whose steps run on from the section file before keeps them under its row in that file, as the build numbers them.
A page whose name ends in `-hide` is a row without a number whose preview is faded under a gray title, such as `Reset metrics example (hidden)`.
The pages of a hidden slide after its first one, a hidden page between two steps of a slide, and a hidden page of its slide name after its last step, such as `plot-3-hide` after `plot-2`, are indented as steps.
The triangle of the slide hides them with its steps.
A backup section heads its slides as the other sections do, and the backup slides carry the numbers past the total.

The rows of the section file in the editor follow its page tabs.
A click on a row selects its page, as a click on its page tab does, and the up and down arrow keys select the page of the row above or below while the list has the focus.
The same keys do so on the canvas while no shape, line or text is selected, where draw.io would scroll the page, and they move the selected cells otherwise.
The row of the current page has a frame, and the list scrolls to it after each switch of pages.
The previews are drawn while the editor is idle, for the rows in view and the rows near them.
A preview draws the slide number of its page, as the page draws it, and the linked colors and the pictures of the deck.
The preview of the current page changes when the user leaves the page after an edit.
Drawing a preview changes nothing in the section file.

A new outline of the deck, such as after a save, keeps the place of a list that the user has scrolled.

The rows of the section file in the editor also form a selection of several rows, as in the slide navigators of Keynote and PowerPoint.
A click with Ctrl, or Cmd on macOS, adds a row to the selection or takes it out of the selection.
A click with Shift selects the rows from the row clicked last without Shift to the row clicked, and Shift with the up or down arrow key extends the selection by the row above or below.
The page of the row clicked or reached is the current page, and the selection always holds its row.
A click without a key, a click on a page tab and an Undo that shows a page outside the selection therefore select that row alone.
The rows of a selection of several rows are tinted, and the row of the current page keeps its frame.
A row stands for every page that it carries, so a selected slide brings its steps along.
The gray rows of the other section files take no part in a selection.

A row of the section file in the editor drags to another place among the rows of that file, and its pages move there.
A slide carries its steps, the hidden pages between them and the hidden pages of its slide name after its last step.
The first page of a hidden slide carries the pages of the hidden slide indented under it, and a step or another hidden page carries its own page.
The height of the pointer picks the gap above or below the row under it, and the gap below a slide whose steps are hidden comes after the last row indented under it.
The left half of the list drops the row as a slide, and the right half drops it as a step of the slide above the gap.
Between two steps of one slide, before a hidden page of its slide name after its last step, and before the steps of a slide that runs on from the section file before, both halves drop the row as a step of that slide.
While the drag runs, a dashed line parts the two halves, and a bar over the top of the list names them, *Drop as a slide* and *Drop as a step*, and lights the one that the place gives.
The half of the list of that kind is tinted, so that a drop between two steps, where both halves give a step, shows the half of the steps.
A line between the rows marks the place, indented as a step for a step, with a label such as `slide after Intro`, `new slide after Plot` or `step 3 of Plot` at the end of the line away from the pointer.
A step place also outlines the rows of the section file in the editor that belong to the slide that the drop joins.
The gray rows, the headings of the other section files and the parts of the editor outside the list take no drop.
A list that holds more rows than it shows scrolls while the pointer is near its top or its bottom edge.

The drop renames the pages, so that their names give the slides and the steps of the new order.
A slide or a step dropped as a step takes the slide name of its new slide, and each shown page of a slide whose pages or order change is named `<slide name>-<step>`.
A slide dropped as a slide keeps its names, and a hidden page keeps its name wherever it drops.
A hidden page of the slide name of a slide dropped as a step is the exception, and takes the new slide name with its step and its `-hide`, so that `plot-3-hide` becomes `table-3-hide` and stays with the slide.
A step dropped as a slide asks the name of its new slide in a dialog, with `<slide name>-new` filled in, and the page takes that name followed by `-1`.
A dialog with Move and Cancel asks first when the drop gives a warning.
The warnings are a slide name that disappears, two slides of one name that join, a name that starts two slides, steps out of order, and pages of a later section file left under the old slide name.
Cancel leaves the file as it was.

| drag in the file `intro-1`, `plot-1`, `plot-2`, `plot-3`, `table-1`, `table-2`, `summary-1` | new names | dialog |
|---|---|---|
| the row of `table` in the left half, onto the upper half of the row of `plot` | none, and `table` comes before `plot` | none |
| the row of `table` in the right half, onto the lower half of `step 3` of `plot` | `table-1` and `table-2` become `plot-4` and `plot-5` | the slide name `table` disappears |
| `step 2` of `plot` in the left half, onto the upper half of the row of `summary` | `plot-2` becomes `plot-new-1`, and `plot-3` becomes `plot-2` | the name of the new slide |

The drop is one edit of the undo history, so one Undo takes back the move and the new names, and it shows the moved slide.
A link to a page leads to the page by its id, so it still leads there after a drop.
A drop changes the order and the names of the pages and no other text of a section file in the form of the editor.
In a file out of that form, the other pages keep their text as well.
In a drawing outside the section files of a deck, such as a template, and in a deck whose outline holds a problem, a drop moves the pages without new names, and both halves drop the row as a slide.

A row of a selection of several rows drags every selected row, and the drop puts their pages together at the place, in the order of the list.
The pages of the selected rows are left out of the rows around the place, so a gap between two selected rows takes the place of the rows next to them.
In the right half, and wherever one row would drop as a step, every shown page of the selection becomes a step of the slide of the place, as one row does.
In the left half, the selected slides and hidden pages keep their names, and the selected steps become one new slide, whose name a dialog asks, with `<slide name>-new` filled in.
The label of the place counts the rows, such as `2 rows as slides after Summary` or `2 rows as steps of Table`.
A drag of a row outside the selection moves that row alone.

A right click on a row opens a menu of the operations on its slide, its step or its page, and first selects the page of a row of the section file in the editor.
The key ContextMenu and Shift+F10 open the menu of the current row while the list has the focus, and Escape closes it.
The menu opens two pixels off the pointer, so that a small move opens no submenu.
As the menus of the systems do, it also closes at a press anywhere outside it, when the focus leaves the editor, such as at a click in another part of VS Code or in another application, when the window changes size, at a turn of the wheel or a press on the scroll bar, and when its row leaves the list, while the scroll of the list to the row of a right click keeps it.
The items depend on the kind of the row.

| row | items |
|---|---|
| a slide | *Insert slide after*, *Duplicate slide*, *Rename slide…*, *Hide slide*, *Move up*, *Move down*, *Make steps of the slide before*, *Delete slide*, *Collapse steps* or *Expand steps* for a slide with steps, *Slide tab* |
| a step | *Duplicate step*, *Rename slide…*, *Move step up*, *Move step down*, *Split into a new slide here…*, *Hide step*, *Delete step*, *Slide tab* |
| a hidden slide, a hidden page that is not indented | *Show slide*, *Duplicate hidden slide*, *Delete hidden slide*, *Slide tab* |
| a hidden step, an indented hidden page | *Show step*, *Duplicate hidden step*, *Delete hidden step*, *Slide tab* |
| a gray row of another section file | *Open at this slide* |

An item acts on every page of the slide, its steps, the hidden pages between them and the hidden pages of its slide name after its last step, or on the page of a step.
An item of a hidden slide acts on its first page and the pages of the hidden slide indented under it, and an item of a hidden step on its page.

- *Insert slide after* offers the layouts of the templates, as *Insert slide* of the menu *Insert* does, and inserts the copy after the last step of the slide.
- *Duplicate slide* inserts a copy of the slide after its last step, under the slide name followed by `-new`, or `-new2` and the next free number when the deck already has that name.
  A hidden page of another slide name between the steps takes a slide name that no page of the deck has, as *Duplicate hidden slide* gives it.
  A link between two pages of the slide leads between their copies in the copy.
- *Rename slide…* asks the new slide name, and each page of the slide keeps its step and its `-hide`.
  On a step it renames the slide of the step, and its dialog warns that the main slide and all its steps take the new name.
  It is disabled for a slide that starts in the section file before.
  A hidden page of another slide name between the steps keeps its name.
- *Hide slide* and *Hide step* append `-hide` to the pages, and *Show slide* and *Show step* remove it from every page of the row.
  *Show step* after *Hide step* gives the names back, and so does *Show slide* after *Hide slide* on a slide without hidden pages.
  A page of the slide that was hidden before *Hide slide*, such as a hidden last step, shows after *Show slide* as well.
  A hidden page of another slide name between the steps ends the hidden slide, so the steps after it stay hidden in a row of their own, which *Show slide* shows.
  Undo takes *Hide slide* back with the names.
- *Move up* and *Move down* move the slide past the whole slide above or below it in the section file, and *Move step up* and *Move step down* swap the step with the step before or after it.
- *Make steps of the slide before* renames the pages of the slide as the last steps of the slide above it, as a drop in the right half below that slide does.
- *Split into a new slide here…* asks the name of a new slide, and the step and the later steps of its slide take that name with the steps 1, 2 and so on.
  A hidden page of the slide name of the slide after the step takes the new name with its step and its `-hide`.
  The dialog stays open while the name is the slide name of the step.
- *Delete slide*, *Delete step*, *Delete hidden slide* and *Delete hidden step* remove the pages, and they are disabled when the pages are every page of the section file.
- *Duplicate step* inserts a copy of the step as the next step, and the later steps of the slide move up by one.
- *Duplicate hidden slide* and *Duplicate hidden step* insert a copy of the pages of the row after them, hidden under a slide name that no page of the deck has.
- *Collapse steps* and *Expand steps* fold and unfold the step rows in the list, as the triangle of the slide does, and change no page.
  The pages stay in the deck, unlike after *Hide step*, which leaves its page out of the deck.
- *Slide tab* holds *Rename…*, *Duplicate* and *Remove*, the items *Rename Page...*, *Duplicate Page* and *Remove Page* of draw.io, which act on the selected page and keep the page names as draw.io gives them.
- *Open at this slide* opens the section file of a gray row at its page, as a click on the row does.

An item renames the pages of each slide whose pages or order it changes to `<slide name>-<step>`, as a drop does.
An item that a row does not allow, such as *Move up* on the first slide of the file, is disabled.
An item asks first in a dialog when it gives one of the warnings of a drop, apart from the slide name that the item itself renames, hides or removes.
It also asks before it removes or hides a page that a link of another page leads to, and the dialog names the page of each link and its section file.
A link from a page that the item also removes or hides is left out, because the deck no longer shows that page either.
Each item is one edit of the undo history, which one Undo takes back.
In a drawing outside the section files of a deck, the items that rename pages are left out.

A right click on a row of a selection of several rows keeps the selection and opens the menu of the selection, and so do the key ContextMenu and Shift+F10.
The menu names the number of selected rows, such as `3 rows selected`, and offers *Duplicate selected rows*, *Hide selected rows*, *Show selected rows* and *Delete selected rows*.
Each item does to every selected row what the item of that row does, such as *Duplicate slide*, *Duplicate step* or *Duplicate hidden slide* for *Duplicate selected rows*.
*Hide selected rows* leaves the hidden rows of the selection as they are, and *Show selected rows* leaves the shown rows as they are.
The warnings, the dialogs and the one edit of the undo history are those of the items of one row.
A right click on a row outside the selection selects that row alone and opens its own menu.

The rows of the other section files of the deck are gray, and they show those files with their unsaved changes, each page with a preview and its number.
The list asks the extension for the pages of the rows in view, and asks again for the rows of a section file after a change of its pages, such as an edit in another tab or a checkout of git, and for a row whose number changes.
A preview of such a page draws the numbers of that page in its own file, also when a page of another file has its id, and it draws no background page of its own file.
A page without an `id` shows its title alone.
A click on a gray row opens its section file in the editor of the extension, or brings the editor of the file to the front when the file is open, and selects the page of the row there.
The up and down arrow keys stay among the rows of the section file in the editor.

The list numbers the deck with the unsaved changes of its section files, as the section on the slide number below says.
A new or moved slide shows its number about 100 ms after the edit, and shows none until then.
A deck that the build cannot read, such as one with two section files of one number, shows the reason in the header and the rows of the section file in the editor alone.
While the last build found a section file out of the form that the editor writes, the header names the file and the command *Normalize Section Files*, because the first edit of a page of that file writes the page in that form, as the section on that command below says.
The header then reads `⚠ 2-results.drawio.xml is not in the form that the editor writes, so the first edit of a slide writes that slide in that form. DrawSlidesCode: Normalize Section Files writes the form.`
A drawing outside the section files of a deck, such as a template, shows its pages in the list, with neither numbers nor sections.

## The undo history holds the edits of a drawing, and a switch of pages is no step of it

The editor of a section file keeps one undo history of its edits, in the order in which they were made.
An edit is a change of the cells, or an insert, a removal, a move or a new name of a page.
A switch of pages, such as a click on a row of the Slides list, a click on a page tab or an arrow key in the list, is no step of the history.
Undo, with Ctrl+Z or *Edit › Undo* of the menu of draw.io, takes back the last edit and first shows the page on which the edit was made, so the cells of the edit are selected on the page shown.
An edit made before the user looked at five other slides therefore takes one press of Undo.
Redo, with Ctrl+Shift+Z or Ctrl+Y, makes the edit again and shows its page in the same way, also after a switch of pages that followed the undo.
The undo of *Insert slide* removes the new page and shows the page before it.
An undo that brings the text of the section file back to the file on disk, such as the undo of every edit since the save, saves the file, which writes the same bytes and clears the mark of unsaved changes of VS Code.
The save runs what VS Code runs at every save, such as the setting `files.insertFinalNewline`.

The setting `drawSlidesCode.undoHistorySize`, 200 by default and at least 10, gives the number of edits that the history keeps, and each edit past that number drops the oldest.
The editor follows a change of the setting without a reload, and a smaller number drops the oldest edits at once.
A value that is no whole number of at least 10 gives 200, with a line in the output channel Drawio Integration Log.

The undo of a move, an insert or a removal of pages puts each page back beside the pages that were beside it.
A change of the text merged in the meantime, such as a slide that an agent added at the start of the file, therefore leaves the undo of such an edit right.

While the focus is in a text field, such as a field of the Format panel or of a dialog, Ctrl+Z, Ctrl+Shift+Z and Ctrl+Y undo and redo the typing in the field.
The history of the drawing and the text of the section file then stay as they are.
On a checkbox or a radio button outside a dialog, such as *Fill* of the Format panel after a click, the keys undo and redo the edits of the drawing.
On a Mac, Cmd takes the place of Ctrl, and whether VS Code lets Cmd+Z reach the field before its menu Edit has not been checked.

Four kinds of change stay outside the history:

- A reload of the editor starts a new history.
  A tab closed and opened again, *Developer: Reload Window*, a change of a setting that reloads the editor, such as `drawSlidesCode.theme`, and *Apply* in the Configuration dialog each reload it.
- A change merged from outside the drawing, such as an edit as text, a change by git or by an agent, or the command *Normalize Section Files*, is no step of the history, and Undo leaves it in place.
  An older step on a page or a cell that the change removed changes nothing visible.
- A new name or a removal of a color or a style of the deck starts a new history in every open drawing of the deck, as the sections on the colors and on the styles say.
- *Edit › Undo* of the menu of VS Code and the command Undo of the command palette undo the text of the section file, wherever the focus is.
  VS Code lets no extension take these commands over for its editor.
  The drawing takes the text back as a merged change: its cells, its pages, their order and their names follow the text.
  The history of the drawing keeps its steps, so its next Undo may change nothing visible, and its Redo makes the step again.

## The mark of unsaved changes follows the edits, and git compares the saved file with its commit

VS Code shows two marks of a changed file, and they compare different texts.

The mark of unsaved changes, a dot on the tab of the editor, says that the text of the document differs from the file on disk as VS Code last read or saved it.
Every edit of the drawing writes the text of the document at once, so the mark shows from the edit on.
Showing a page, scrolling, a move or a new name of pages without an edit of their cells, the load of the file and the previews of the Slides list change no text, so they leave the mark as it is.
The text of a page that is not in the form that the editor writes, such as a page that an agent wrote, stays as it is until an edit of that page, which writes the page in that form.
The undo of that edit gives the page its text back.
A merged change of such a page keeps the merged text, also a change of its form alone, such as a new order of the attributes of a cell.
An undo back to the text on disk clears the mark, as the section on the undo history says.
When another program changes the file and the document has no unsaved changes, VS Code reads the new text and the drawing takes it as a merged change.
When the document has unsaved changes, a save of VS Code stops with a message that offers to compare the two texts or to overwrite the file.

The letter M in the Explorer and in the view Source Control says that the file on disk differs from the file of the commit `HEAD` of git.
Only a write of the file changes it.
The extension writes a section file at a save alone: Ctrl+S, *File › Save*, or the setting `files.autoSave` of VS Code, which saves each change after a delay.
The save at an undo back to the file writes the same bytes, so git sees no change.

## The template defines the slide numbers, the formulas and the colors of a slide

The table points to the place of each part of a slide, and the sections below say more.

| what the slide shows | where it is defined |
|---|---|
| `45/61` at the bottom right of every slide that carries the number cell, which the title slide of the template does not | a cell holding `%slide%/%slides%`, which the build fills in and the editor draws as the numbers |
| a formula inside a sentence | `\(...\)` in the label, typeset by MathJax in draw.io |
| a colored formula such as `\textcolor{green}{F}` | the setting `drawSlidesCode.colors` of the settings file, whose colors the extension gives the editor and the build gives each page |
| the title, the body and the fonts | the pages of the template of the deck, which is `deck-templates/slide-format.drawio.xml` or a template of its own, as the section on VS Code below says |
| no slide at all for a page whose name ends in `-hide` | the build, which leaves the page out and gives it no number |

### The slide number reads current over total

A text cell whose value holds `%slide%` gets the number of the slide, and `%slides%` gets the number of slides.
The number cell of the template holds `%slide%/%slides%`, so the slide shows `45/61`.
The number of slides leaves out the backup slides.
The backup slides are the slides of a section file whose name contains `backup-slides`, such as `7-backup-slides.drawio.xml`.
In any file, a shown page whose slide name contains `backup-slides`, such as the divider `section-backup-slides-1`, starts the backup slides, which run to the end of its file, so a deck in the one file `slides.drawio.xml` marks them by that page.
A hidden page, whose name ends in `-hide`, starts none.
Those slides go on with the numbers past the total, and their `%slides%` adds the total with the backup slides, so after 40 slides and 14 backup slides the first backup slide shows `41/40-54`.

The editor of a section file draws the numbers in place of the tokens, as the build would number the deck once its section files are saved, so the number cell reads `45/61` on screen as well.
The file keeps `%slide%` and `%slides%`, and so do a copy of the cell, Find and Replace, and a label being edited, which shows the tokens.
Autosize sizes the cell to the tokens as well.
A page whose name ends in `-hide` and a drawing outside the section files of a deck, such as a template, draw the tokens.
The numbers follow an edit of a section file, such as a new page or a new name of a page, about 100 ms later and without a save.
The status bar of VS Code shows the place of the current page, such as `Slide 12/61`, with its step and its section in the tooltip, and `Slide 41/40-54` on a backup slide.

A picture of the current page first asks what it shows in place of the slide number, in a dialog of the editor.
The pictures that ask are those of Copy as Image and Copy as SVG of the menu Edit, and of the command Export of the extension to a `.png` or a `.svg` file.
The dialog offers the number, such as `Numbers, 3/3`, the tokens, `Placeholders, %slide%/%slides%`, and `No number`, which leaves the whole label of the number cell empty.
The choice made last is the first button, until the editor reloads.
The dialog opens only when the current page draws a number and the picture holds a cell with a token, so a copy of other cells copies at once.
The command *Convert To...* of the extension to `.drawio.svg` or `.drawio.png` asks nothing, and the picture of the new file draws the tokens, as the drawing in the file holds them.

The cell is right-aligned on one line, 200 px wide at x 1696 and y 1037, so the number ends at x 1896 and a longer number grows to the left and stays on the page.
Its style is `text;html=1;strokeColor=none;fillColor=none;align=right;verticalAlign=middle;whiteSpace=nowrap;overflow=visible;spacing=0;spacingTop=0;spacingBottom=0;spacingLeft=0;spacingRight=0;fontSize=22;fontFamily=Helvetica;fontColor=#000000;`.
A title slide carries no number cell, and still counts, so the three slides of a new presentation show nothing, `2/3` and `3/3`.

## A formula is written inside the sentence it belongs to

A formula goes between `\(` and `\)` inside the label of its sentence, so the sentence stays one cell:

```html
The cost \(\textcolor{red}{c}\) of a design is at most \(\textcolor{red}{r_1} + \textcolor{red}{r_2}\).
```

draw.io typesets a formula when the edit of the label ends, on a page whose mathematical typesetting is on.
A page made with the + tab of the editor starts with it off, unless the extension loads its plugin `math-definitions.plugin.js`, as the section on VS Code below says.
*Extras > Mathematical Typesetting* switches the typesetting on for the page on screen.
A duplicated page keeps the switch of the page it copies.

MathJax sets the formula in the font size of the words around it.
A `span` with a `font-size` and `font-family: Helvetica` sets it apart, `<span style="font-size: 40px; font-family: Helvetica">\(...\)</span>`, because MathJax scales a formula to the face around it.
A symbol set as text, such as e₁, is `<i>e</i><sub style="line-height: 0">1</sub>`, and the `line-height` keeps the line as tall as the others.
The page `text-with-mathematics-1` of the template shows each of these with its source beside it.

### The colors of a formula come from the setting `drawSlidesCode.colors` of the presentation

The MathJax of draw.io knows no color by a name of your own, such as `accent`, and draws it black, so a name needs a `\definecolor` before the formula is typeset.
The colors of a presentation are the setting `drawSlidesCode.colors` of its settings file, which maps each name to a value `#RRGGBB`, with a comment before a color where its use needs one:

```jsonc
"drawSlidesCode.colors": {
  // The color of the markers of the lists.
  "accent": "#004D80",
  "green": "#008000"
}
```

A name is letters and digits and starts with a letter, so that TeX reads it, and a value is `#` and six hexadecimal digits.
The extension and the build leave out an entry of another form, and the output channel Drawio Integration Log of the extension and a warning of the build name it.
The color picker offers the colors as presets after those of `drawSlidesCode.presetColors`, in the order of the names.
VS Code shows a swatch before each value in the settings file, and a click on the swatch opens its color picker, which writes the value back.
The section Deck colors of the Format panel of the editor lists the same colors, gives the selection a color of the list, and renames, recolors, adds and removes a color, as the README of this repository says.
A shape, a line or a text that takes a color from the section keeps a link to its name, as the next section says.
Two places read the setting:

- In the editor, the extension defines every color on every page, so a new page needs no definitions of its own, and names the colors in the color picker and adds them to its presets.
  The editor follows a change of the setting without a reload, as the section on VS Code below says.
- In the build, every page gets a locked layer `Equation colors, added by the build` with the definitions its formulas use, before the export.
  The section files stay as they were saved.

The extension and the build give MathJax each color in the model `RGB`, such as `\definecolor{green}{RGB}{0,128,0}`, so the color picker, the formulas of the editor and the build take one value.
A page may still carry its own locked layer `Equation colors`, and the build then leaves the colors it defines to the page.
The commands that MathJax lacks are defined the same way, from `drawio-custom-plugins/slides/mathjax-commands.tex`, which lists them.

### A shape, a line or a text colored from the section Deck colors follows the color, as a formula does

A click on a swatch, on Fill, on Line or on Font of the section Deck colors writes the value of the color into the style of each selected shape.
The style also takes a link to the name of the color, beside the value.
A fill of the color `red` of the value `#B20000` reads `fillColor=#B20000;deckFillColor=red;` in the style.
The link of a line is `deckStrokeColor`, of a font `deckFontColor`, and of the fill of a lane or of the background and the border of an image `deckSwimlaneFillColor`, `deckImageBackground` and `deckImageBorder`.
A style may also link `gradientColor` and `labelBackgroundColor`, through `deckGradientColor` and `deckLabelBackgroundColor`, which the section sets on no shape.
Selected text of a label being edited takes the color as the option Font Color of draw.io gives it, and the attribute `data-deck-color` with the name, as in `<span data-deck-color="red" style="color: rgb(178, 0, 0);">`.
When the selected text is the whole label, draw.io gives the shape the font color instead, and the shape takes the link.

Each linked use follows the color:

- The editor draws a linked use in the value that the color has now, also before the files change, and in every open drawing.
- The build gives a linked use the value of the color.
  The build warns of a link to a name that `drawSlidesCode.colors` does not define, whose use keeps the value beside the link.
  The build also warns of a value beside a link that differs from the value of the color, and draws the value of the color.
- A new value from the button ✎ goes into each linked use of the drawing files of the deck, so the files draw the color in a draw.io without the extension too.
- A new name typed in the section renames the links and every formula of the drawing files of the deck that names the color, as `\textcolor{red}{x}` becomes `\textcolor{crimson}{x}`.
- The button × asks first, in a dialog of VS Code that names the color and its value.
  The dialog counts the shapes, the lines and the texts linked to the color and the times that formulas name it, in the drawing files of the deck.
  Delete then takes the color out of the setting, writes its last value into each linked use and takes the link out.
  Each formula that names the color then names its value in the model `RGB`, as `\textcolor{red}{x}` becomes `\textcolor[RGB]{178,0,0}{x}`, which the MathJax of draw.io and TeX both read.
  Cancel changes nothing.

The drawing files of the deck are its section files, its templates, and each open drawing of the deck whose name ends in `.drawio`, `.dio`, `.drawio.xml` or `.drawslides.xml`, such as a figure outside the folder of the sections.
A formula is the text that MathJax typesets: between `\(` and `\)`, `$$` and `$$`, `\[` and `\]`, or `\begin{...}` and its `\end{...}`.
A command written in a label outside these delimiters is text, and keeps its name.
A command names the color with no model before it, or with the model `[named]`, as in `\color[named]{red}`.
A page that defines the color itself, in its own layer `Equation colors`, keeps the formulas that name it on a rename and on a removal, because its own definition colors them.

The extension writes the drawing files of the deck in one edit of VS Code and saves each file that had no unsaved changes, so an open drawing shows the change at once.
A drawing file with unsaved changes takes the change in its editor and stays unsaved, and a message names it.
The extension still refuses the change while the settings file has unsaved changes, because the settings are read from the disk.

After a new name or a removal of a color, the editor of each open drawing of the deck starts a new undo history.
Undo in the editor does not take back a change of the files by the extension.
An undo of an edit of a shape made before a new value gives the shape its old value beside the link, and the editor and the build still draw the new value.

Another color option of draw.io, a swatch of the Style tab and the dialog Edit Style take the link out of a key whose value they change.
The option Font Color takes the link out of the text whose color it changes.
A shape pasted from another deck, or from an older copy of the deck, takes the current value of each color that its links name.
A new value written in the settings file, by hand or with the color picker of VS Code, reaches the editor and the build through the links.
While a drawing of the deck is open, a message then asks whether to write the new value into the linked uses of the drawing files of the deck, as a value from ✎ goes in, and its button Write writes it.
A name renamed or removed by hand leaves the links and the formulas with the old name, and the build warns of it.

### The commands Import Colors from TeX and Export Colors to TeX convert the colors between the setting and a TeX file

A paper in LaTeX holds its colors as `\definecolor` lines of a TeX file.
The command *DrawSlidesCode: Import Colors from TeX* asks for TeX files and writes their colors into `drawSlidesCode.colors` of the presentation, after a confirmation that names the number of colors.
The command *DrawSlidesCode: Export Colors to TeX* writes the colors of the setting into a TeX file, `colors.tex` of the presentation by default.
The command line does the same, in the presentation folder:

```sh
node drawslidescode.cjs from-tex colors.tex
node drawslidescode.cjs to-tex colors.tex
```

The import writes the color of every `\definecolor` of the files into `drawSlidesCode.colors`, in the order of the files.
It reads the models `rgb`, `RGB`, `HTML`, `gray`, `Gray`, `cmy` and `cmyk`, and converts each color as the package xcolor converts it.
The comment lines before a definition become `//` lines before its color, so the comments of the TeX file stay with the colors.
The import replaces the value of `drawSlidesCode.colors` in the text of the settings file, or adds the key, and keeps every other key and comment of the file.
It stops before it writes on a definition that the setting cannot hold, such as a name with a hyphen.
The command refuses to import while the settings file has unsaved changes.

The export writes the colors of the setting as `\definecolor{<name>}{HTML}{<RRGGBB>}` lines, with the comments of the setting as `%` lines, for a paper to `\input`.
Its first line names the export and the settings file, and the import leaves that line out, so the two convert back and forth.

A presentation whose `.vscode/settings.json` still holds `drawSlidesCode.colorDefinitions`, the list of the TeX files that held its colors before, stops the build with a message that names the files for the import.
Import the files, remove `drawSlidesCode.colorDefinitions`, and delete the TeX files that nothing else reads.
The extension reads no `drawSlidesCode.colorDefinitions`, and its output channel names the import while the settings hold it.

## A rectangle or a wire takes a style of the deck from the section Deck styles

The setting `drawSlidesCode.deckStyles` of the settings file of a presentation holds its styles, with one object of names and style strings per kind of geometry:

```jsonc
"drawSlidesCode.deckStyles": {
  "rectangle": {
    "designProblem": "rounded=1;absoluteArcSize=1;arcSize=18;whiteSpace=wrap;html=1;fillColor=#FFFFFF;strokeColor=#000000;strokeWidth=3;"
  },
  "ellipse": {
    "node": "whiteSpace=wrap;html=1;fillColor=#000000;strokeColor=none;"
  },
  "wire": {
    "functionality": "edgeStyle=orthogonalEdgeStyle;rounded=0;orthogonalLoop=1;html=1;strokeColor=#008000;deckStrokeColor=dpgreen;strokeWidth=3;startArrow=none;endArrow=circle;endFill=1;endSize=3;targetPerimeterSpacing=-1.5;fixedPointSpacing=1;"
  }
}
```

The kind of an edge is `wire`.
The kind of a vertex is the shape that draw.io draws for it.
That shape is the value of the key `shape` of the style, or else its first name of the stylesheet, such as `ellipse` in `ellipse;whiteSpace=wrap;`, or else `rectangle`, rounded or square.
A style given to a selected group of draw.io reaches the cells in it, each by its own kind.
A name is letters and digits that start with a letter, and it stands for one style across every kind.

The section Deck styles of the Format panel follows the section Deck colors in the Style tab.
While a label is edited, draw.io shows the tab Text alone, and both sections sit there right after the section Font: a style, Fill and Line reach the cell of the label, and a swatch and Font color the selected text, without ending the edit.
It lists the styles of the kinds of the selected cells, one grid per kind, as the Format sidebar of Keynote lists the styles of the kind of object selected.
Each tile holds a preview of the style, its name under the preview, and the buttons ✎ and × under the name.
With nothing selected, the Style tab of the diagram lists the styles of every kind, to rename and to remove.
Each preview shows a vertex with the label Aa, so that a style of text shows its font, its size and its alignment.

- A click on a preview gives the style to each selected cell of its kind, and a selected group gives it to the cells in it, in one step of the undo history.
- New style from selection saves the style of the one selected cell of its kind under the name of the kind and the first free number, such as `ellipse1`, and links the cell to it.
- A frame marks the tile of the style that the selected cells link to.
  When one selected cell differs from its style, a line under the grid names the keys in which it differs, with the buttons Update and Revert.
  Update redefines the style from the cell, as Redefine Style from Selection of Keynote does, and writes the change into every cell of the deck linked to the style.
  Revert gives the cell the style again.
- The button ✎ opens the rename dialog of draw.io, and a new name renames the style and the links of the drawing files of the deck, after which a message counts the linked cells by kind.
- The button × asks first, in a dialog of VS Code that counts the cells of each kind linked to the style in the drawing files of the deck.
  Delete then takes the style out of the setting and the link out of each cell, and each cell keeps the keys of the style.

A cell linked to a style holds every key of the style in its own style, and the link `deckStyle=<name>` beside them, as in `...;fixedPointSpacing=1;exitX=1;exitY=0.5;exitDx=0;exitDy=0;deckStyle=functionality;`.
A draw.io without the extension therefore draws the cell as the editor does, as a hex value stays beside the link of a color of the deck.
A named style of the stylesheet of draw.io, written as `functionality;strokeWidth=3;`, would give the cell nothing in such a draw.io, whose stylesheet lacks the name.
The name would also take the place of the first token of the style, which draw.io reads as the kind of a cell, such as `text` or `ellipse`.

A style holds the keys of appearance alone, and keeps the links to the colors of the deck that it holds.
It never holds the keys of geometry `exitX`, `exitY`, `entryX` and `entryY`, their `Dx`, `Dy` and `Perimeter`, `sourcePort`, `targetPort` and `rotation`.
It never holds the keys `shape` and `perimeter` either, which decide the kind, so a style saved from `ellipse;...` given to a cell styled `shape=ellipse;perimeter=ellipsePerimeter;...` leaves the cell an ellipse.
The points, the source, the target and the place of a label sit in the geometry of a cell, outside its style.
A give or an update of a style therefore leaves each wire attached where it was, and each label where it was.
The dot of a co-design wire stays tangent to the border of its box, because the negative spacing that keeps it tangent is a key of the style.
The end of such a wire depends on the width of the wire alone, so an update of the size of the dot leaves the end where it was.
A new value, a new name or a removal of a color reaches the styles that link to it, as it reaches the linked cells.

A cell keeps the keys in which it differs from its style, as a paragraph of Keynote keeps its changes to its paragraph style.
An update writes each changed key into each linked cell whose value of the key is the one that the style held, and leaves a cell with a value of its own in that key as it is.
A key beside a link to a color counts as the style's while both link to the same color.
For example, functionality wires whose labels differ in their font size share one style, and an update of `endSize` reaches every one of them while each keeps its font size.
A click on the preview replaces every key of appearance of the cell, so the cell loses the keys in which it differed.

Update writes into the cells of the page being edited in one step of the undo history.
The extension writes the setting, and the change into the other pages and the other drawing files of the deck, as it writes a new value of a color.
The extension also sends the change to each open drawing of the deck, whose editor applies it to every page, also to a cell linked since the drawing was opened, which a change of the file alone would miss.
A new name and a removal reach the open drawings in the same way.
After a new name or a removal of a style, the editor of each open drawing of the deck starts a new undo history.
A style changed by hand in the settings file changes no cell until Update in the section writes it.
The build warns of a cell linked to a name that `drawSlidesCode.deckStyles` does not define, and draws the keys written in the cell.

## A cell links to an address or to a slide, and a shape plays a video or shows an HTML page

Three properties of a cell reach the HTML file of `npm run html`: a link, a video and an HTML page.
The PDF shows the cell as it is drawn.

A link is set with *Edit Link*, Alt and Shift and L, on the cell.
The link is an address, such as `https://example.org`, which the HTML file opens in a new tab, or a page of the deck, chosen under *Page* in the same dialog, which the HTML file shows.
A link written inside the text of a label works as well.

A video is set on a shape, such as a rectangle, a rounded rectangle or an ellipse, with *Edit Data*, Cmd and M on a Mac and Ctrl and M elsewhere.
*Add Property* adds each property below to the cell.

| property | value | what it does |
|---|---|---|
| `video` | `assets/videos/demo.mp4` | the video, relative to the presentation folder, or an address that starts with `https://` |
| `fit` | `contain`, the default | the whole video, smaller than the shape where the two differ in proportion, with the fill of the shape around it |
| | `stretch` | the video rescaled to the shape, out of its proportion |
| | `crop` | the video filling the shape, with the parts outside the shape cut |
| `autoplay` | `1` | starts the video when its slide shows |
| `loop` | `1` | plays the video again from the start when it ends |
| `muted` | `1` | plays the video without sound |
| `barHideDelay` | `0`, the default | the seconds the bar of the HTML file stays after the pointer has left the video and the bar |
| `barFadeOut` | `0.25`, the default | the seconds the bar of the HTML file takes to fade out after that |

The video shows only inside the outline of its shape, so an ellipse shows an elliptic video.
The video lies where the shape lies among the cells: a cell later in the file covers it, as it covers the shape, and the video covers no cell in front of it.
A label of the cell itself shows above the video.
Fill the shape with a still of the video, so that the PDF and the editor without the plugin show the still.
A slide in steps whose pages keep the shape at the same place plays the video on from one step to the next.
On each step the video takes the `barHideDelay`, the `barFadeOut` and the `fit` of its cell there, and its loop and its sound stay as the bar left them.
Encode a video as MP4 with H.264, which every common browser plays, or as WebM with VP9.
The HTML file has been tried in Chromium alone, so try it in the browser of the talk before presenting.

The HTML file shows the same bar of controls as the editor, which the section on VS Code below describes, in place of the controls of the browser.
Every video has the bar, and the build reads no property `controls`, so a cell that still carries `controls="0"` shows the bar as well.
The menu of the right button of the browser stays on the video.
The bar shows right under the picture of a video while the pointer is over the shape of the video or over the bar, and while a field of the bar has the focus.
The bar touches the picture, so the pointer goes from the video to the bar without the bar going away.
When the pointer has left both, the bar waits `barHideDelay` and then fades out in `barFadeOut`, and it shows whole again when the pointer comes back meanwhile.
Set the two with *Edit > Edit Data* on the cell, such as `barHideDelay` to `1` for a bar that stays a second.
The editor shows its bar while the shape is selected, under the arrows of draw.io, and reads neither property.
An embedded page shows a bar of `Page ⟳ Reload` in the same way, right under its shape and with the same two properties, and its page takes the pointer without an Interact.
A browser seeks a video only when it can read any part of the file, which it can when the HTML file is opened as a file and when a server answers requests for ranges of a file, so a server that sends whole files makes the bar unable to jump.

An HTML page, such as an interactive three-dimensional plot, is set on a shape in the same way, with the property `html`:

| property | value | what it does |
|---|---|---|
| `html` | `assets/plots/surface.html` | the page, relative to the presentation folder, or an address that starts with `https://` |

The page shows inside the outline of its shape and in its place among the cells, as a video does, and a cell with both a video and a page shows the video.
In the HTML file the page takes the pointer at once, so a drag turns the plot and the wheel zooms it.
After a click in the page, the keys go to the page, and when the pointer leaves it they go back to the slide.
A slide in steps that keeps the shape at the same place keeps the page and its state, such as the angle of a plot, from one step to the next and back, in a browser with `Element.moveBefore`, such as Chrome or Edge from version 133.
Another browser loads the page again on each step.
Every build shows the page as it first draws.
The build loads the page in the headless browser at the size of its shape on the slide, takes a picture once it has drawn, and draws the shape as that picture in the PDF and in the exported SVGs.
The build keeps the pictures of its last run in `build/page-snapshots/`.
The build takes the picture of a local page again when the file of the page is newer than the picture, or a file that the page names in its `src` and `href` attributes is.
The build takes the picture of a page of another server on every build.
A page that gives no picture keeps the picture of an earlier build, with a warning, so a build offline still shows a page of another server.
The HTML file shows the picture under the page until the page has drawn, and the editor leaves the shape empty until then, so none of them shows a fill of your own.
Give the shape the shape image, because the build draws the picture as an image in its rectangle, and a picture as its fill shows only in the editor without the plugin.

The build copies the file of the page into `build/media/`, with the files that the page names beside it in its `src` and `href` attributes, with or without quotes, such as a script or a picture.
A video or a page outside the presentation folder goes to `build/media/outside/<hash>/`, and a page there takes along the files that it names in its own folder or below it.
A build removes from `build/media/` each file that the previous build of the same HTML file copied and the deck no longer uses, and names the files it removes.
The lists of the copied files are in `build/media/.deck-media.json`, and a file of your own in `build/media/` stays.
A file that a script of the page loads in another way, such as by `fetch`, is missing from the HTML file, although the editor finds it, so such a page keeps its data inside it.
A Plotly figure works in both places when it is written with its library inside, `fig.write_html("surface.html", include_plotlyjs=True)`, about 4 MB, or with its library beside it, `include_plotlyjs="directory"`.
A figure with its library from the web, `include_plotlyjs="cdn"`, works as well, and needs a network connection during the talk.
A page runs with the rights of the HTML file that shows it, and in the editor with the rights of the editor, where it could change the drawing, so embed only pages that you trust.

The page of the HTML file takes these keys:

| key | what it does |
|---|---|
| Right, Down, Page Down, Space | the next page |
| Left, Up, Page Up, Backspace | the page before |
| Home, End | the first and the last page |
| a slide number, then Enter | that slide |
| O | opens and closes the outline of sections, slides and steps |
| Escape | closes the outline |
| F | full screen |

The address of a page is its slide number, `#12`, and `#12.3` or `#12-3` is the third step of slide 12, so a link to the HTML file may open at a slide.
A move of the mouse shows a bar at the bottom left with the same commands, and the number of the page as the slides number theirs: `12-3/45` for the third step of slide 12, with the step only for a slide in steps, and `50/45-59` for a backup slide, after 45 slides and 14 backup slides.
While the outline is open, the bar stays shown right of it, and a click on its button ☰ or on the slide closes the outline, the click on the slide doing nothing else.
The HTML file loads the font STIX Two Text from Google Fonts, so a computer offline shows the text in another serif face where the font is not installed.

The table of keys above is the one place that gives them, and `onKey` of `deck-templates/html-deck.html` handles them.

## Set up VS Code to edit the slides as drawings

The editor of a presentation in two files needs no set-up.
For a presentation in a folder, the extension loads the plugins of the slides only when the setting `drawSlidesCode.slides` is `true`.
Open the folder of such a presentation in VS Code, with *File > Open Folder…* or `code my-talk`, because VS Code reads the `.vscode/settings.json` of the folder that it opens.
The set-up writes that file.
For a presentation that has none, the command Set Up a Presentation in This Folder writes it, and so does the mode `vscode` of the command line, which also takes the swatches of a color configuration:

```sh
# in the folder of the presentation
node <extension folder>/dist/cli.js vscode --colors <extension folder>/deck-templates/named-colors-example.json
```

The set-up refuses to replace a settings file that exists.
After it writes the file, the set-up copies the template into `templates/` when the presentation lacks it, because the settings name it.
The file it writes reads, without the swatches and with two of the colors of the starting palette:

```jsonc
{
  "workbench.editorAssociations": { "*.drawio.xml": "drawSlidesCode.textEditor" },
  "files.associations": { "*.drawio.xml": "drawio" },
  "drawSlidesCode.slides": true,
  "drawSlidesCode.templates": ["${deckFolder}/templates/*.drawio.xml"],
  "drawSlidesCode.colors": { "red": "#B20000", "green": "#008000" }
}
```

On a presentation with `.vscode/settings.json`, the command says that the folder is set up, and says how to load the plugins when the file does not set `drawSlidesCode.slides` to `true`.

For the slides of a presentation of either form, the extension loads the plugins in its folder `drawio-custom-plugins/slides/` without asking:

- `math-definitions.plugin.js` defines the colors of `drawSlidesCode.colors` and the commands of `mathjax-commands.tex` on every page, as the section on colors above says, and starts every new page with mathematical typesetting on.
- `deck-colors.plugin.js` gives the color picker its presets and its names, and the Style tab of the Format panel its swatches, again after a change of the settings.
- `deck-colors-section.plugin.js` adds the section Deck colors to the Format panel, as the section on colors above says.
- `deck-styles-section.plugin.js` adds the section Deck styles to the Format panel, as the section on the styles of the deck above says.
  `deck-style-rules.js` holds the rules of a give and of an update, which the plugin and the extension share.
- `deck-color-links.plugin.js` draws each use of a color linked to a color of the deck in the value of that color, as the section on the links above says.
  The plugin takes a link out when another option of draw.io changes the color, gives a pasted shape the current values of its links, and starts a new undo history after a new name or a removal of a color.
- `slide-settings.js` receives the settings that the extension sends after a change, and passes them to `math-definitions.plugin.js`, `deck-colors.plugin.js`, `deck-color-links.plugin.js`, `deck-colors-section.plugin.js`, `deck-styles-section.plugin.js`, `list-styles.plugin.js`, `undo-history.plugin.js` and `slide-navigator.plugin.js`, as the paragraph after the templates says.
- `single-page.plugin.js` keeps a page of the size of the setting `drawSlidesCode.slideSize`, 1920 by 1080 by default, at one page in the page view, so content past the edge is cut as the build cuts it.
- `click-through.plugin.js` lets a click on the empty inside of a shape or a text box without fill select the shape behind it.
- `edit-at-click.plugin.js` keeps the view still when a double-click starts editing a label, and puts the caret at the character under the double-click.
  Without it, draw.io scrolls to show the whole source of the label, which is far longer than a formula drawn, and selects the whole label, so the next key would replace it.
  An edit started with F2, Enter or a typed letter keeps the behaviour of draw.io.
- `list-styles.plugin.js` gives a list the style of its level from the setting `drawSlidesCode.listStyles`, as the next paragraph says, with `list-marker-rules.js`, which writes the rules of the markers.
- `language-check.plugin.js` underlines the spelling and the grammar of the label being edited, as the section on spelling below says.
- `view-position.plugin.js` leaves the position of the view, the attributes `dx` and `dy` of `<mxGraphModel>`, out of every page that the editor saves, so a scroll alone changes no section file.
  A file then opens at the default view of the editor.
- `page-attribute-order.plugin.js` writes the attributes of `<mxGraphModel>` of every page that the editor saves in one order, the order of the page on screen, which the template and the section files hold.
  Without it, the editor writes a page off screen whose cells changed, such as a page that a merge of a rewritten file reached, with `page` moved after `grid`, so a save changes the section file although no cell changed.
- `deck-pictures.plugin.js` draws a picture whose style names a file of the presentation, such as `image=assets/plot.png`, from that file.
- `graph-hooks.js` keeps the changes that `deck-pictures.plugin.js`, `deck-color-links.plugin.js` and `single-page.plugin.js` make to how the editor draws a page.
  The previews of the Slides list apply them, so a preview draws the pictures, the linked colors and the page of a slide as the editor does.
- `slide-name-rules.js` holds the rules of the page names and of the section files, which number the slides and give each slide its title, as the section on the file names and the page names above says.
  The build reads the same file, so the editor and the built formats give a slide one number and one title.
- `deck-numbering.js` numbers the deck from the outline of the section files, with their unsaved changes, that the extension sends the editor of each section file.
  The extension sends the outline when the editor opens, after each change of the pages of a section file, and after a section file is added, renamed or deleted.
- `slide-numbers.plugin.js` draws `%slide%` and `%slides%` as those numbers, asks what a picture of the current page shows in their place, and gives the status bar the place of the current page, as the section on the slide number above says.
- `slide-moves.js` works out the order and the names of the pages after a move of a slide, a step or a hidden page of the Slides list, from the rules of `slide-name-rules.js`.
  It does the same for each item of the menu of a row, and finds the warnings of the build that the change would add.
- `undo-history.plugin.js` keeps the switches of pages out of the undo history and shows the page of an edit before its undo and its redo, as the section on the undo history above says.
  It also keeps the number of edits of `drawSlidesCode.undoHistorySize`, leaves the keys of undo in a text field to the field, and gives the drawing every change of a merged text.
- `page-links.js` finds the links to pages in the text of a page, for the menu of the Slides list and for the links of the saved section files that the extension sends in the outline.
- `slide-navigator.plugin.js` shows the Slides list, as the section on the Slides list above says.
- `insert-slide.plugin.js` adds *Insert slide* to the menus *Insert* and *Pages*, with one entry per page of each template, as the paragraph after the list styles says.
  The plugin gives the menu of a slide in the Slides list the same layouts for *Insert slide after*.
- `paste-in-place.plugin.js` pastes cells copied or cut on another slide at the coordinates that they had there, wherever the mouse pointer is, so a shape keeps its place on the slide.
  A paste onto the slide of the copy, a second paste onto the same slide and *Paste here* of the context menu keep the paste of draw.io, at the pointer or one grid step further.
- `selection-preview.plugin.js` shows, while the mouse drags a rubber band of selection over the canvas, which cells the release of the mouse would select.
  A cell that the release adds to the selection or keeps in it has a blue outline, and a selected cell that the release takes out of the selection has a dashed red outline.
  Without Alt, the release selects the cells whose box lies inside the rubber band, so a cell that the rubber band touches and does not contain has a dashed orange rectangle with a light orange tint on that box.
  The box is the bounds of a shape, the bounding box of a rotated shape, or the box of the points of a connector, and the rubber band has to reach its edges to select the cell.
  The outlines follow Alt, which turns to the cells that the rubber band touches, and Shift, Ctrl or Cmd, which add the cells of the rubber band to the selection or take them out of it, also when the key goes down or up without a move of the mouse.
- `deck-files.js` gives the plugins that read a file of the presentation, such as a video or a picture, the address of the file in the editor.
- `media-bar.js` holds the bars of controls of a video and of a page, which `media.plugin.js` uses and the HTML file shares.
- `media.plugin.js` plays the video of a shape with the property `video` and shows the page of a shape with the property `html`, inside the shape, as the HTML file shows them.

The extension tells the plugins the presentation folder, which is the folder of `<name>.drawslides.jsonc`, or else the nearest folder above the drawing that holds a `package.json`.
Its page gives the words, the bullets and the formulas of a label the font color of the label, as the build does.

`list-styles.plugin.js` acts when the buttons Bulleted List, Numbered List, Increase Indent and Decrease Indent of *Format panel › Text*, or Tab in a list, make or move a list.
The setting `drawSlidesCode.listStyles` gives each level of a bulleted and of a numbered list its indent, its marker and the color and the size of the marker, and `itemGap`, the gap above every item but the first of a first level.
Its default, in `contributes.configuration` of the `package.json` of the extension, is the style of the template, which this paragraph restates.
The first level takes the marker `disclosure-closed` and an indent of 26.07 px, the second the marker `'-  '` and an indent of 43.93 px, and a deeper level a dot.
Every item but the first of a first level sits 8.44 px below the one before.
A numbered list takes 1., a. and i. by level.
The same plugin adds the menu *List style* under those buttons, which shows while a label is edited and names the marker of the list at the caret, from the markers of the setting `drawSlidesCode.listMarkers`.
Choosing a marker sets it on that list alone, and *Template* gives the list the style of its level in the template again.
Both write the style into the HTML of the label, so the HTML file and the PDF show the same marker.
A choice in the menu stays out of the history of the browser, so Undo inside the label takes back the change before the choice instead.
The Undo of the drawing after the edit takes back the whole edit, the choice included.
The default draws the triangle and the dash in the color and the size of the points of the Keynote deck of the template, as the header of the plugin says.
The color of a level may be the name of a color of `drawSlidesCode.colors`, such as `accent`, which the editor and the build replace by its value.
A name that `drawSlidesCode.colors` does not define stays as written, with a line in the output channel of the extension and a warning of the build.
The build reads the same setting from the settings file of the presentation, or its default, and copies the rules of the markers into the SVG of each slide with a list.
A slide setting in the user settings of VS Code is out of the sight of the build, so a presentation keeps its slide settings in its settings file.

The setting `drawSlidesCode.templates` lists the templates of the presentation, multi-page draw.io files whose pages are the layouts of the slides, each named by its layout.
By default it lists the files `*.drawio.xml` and `*.drawslides.xml` in `templates/` of the presentation folder.
The set-up of a folder writes `["${deckFolder}/templates/*.drawio.xml"]`, so `templates/slides.drawio.xml` is the template of a new presentation in a folder, and a presentation changes its copy or adds another file there.
A presentation in two files whose setting finds no template takes `deck-templates/slide-format.drawio.xml` of the extension.
`${deckFolder}` stands for the folder of the presentation, and a relative path of the setting is read from that folder, in the editor and in the build alike.
Each presentation holds its colors, and a presentation in a folder its templates as well, so a change of the template or of the starting palette of the extension reaches a presentation only when the presentation copies it again.
*Insert slide* inserts a copy of a layout after the current page, named after the layout with `new` and a number, such as `title-and-body-new-1`, so that the build counts it as a slide of its own until it is renamed.
The menu shows a template as it was last saved, without a reload of the window.

As the README of this repository says, the editor of a presentation follows a change of `drawSlidesCode.colors`, `drawSlidesCode.deckStyles`, `drawSlidesCode.listStyles`, `drawSlidesCode.listMarkers`, `drawSlidesCode.customColorSchemes`, `drawSlidesCode.presetColors` and `drawSlidesCode.colorNames` without a reload, so the zoom and the undo history stay.
It also follows a change of `drawSlidesCode.undoHistorySize`, as the section on the undo history says.
In `<name>.drawslides.jsonc`, the editor also follows `drawSlidesCode.templates`, `title`, `slides` and `words` without a reload.
After a change of another setting there, the editor loads the drawing again by itself, with a new undo history.
A settings file that does not read leaves the editor with the last values that it read, and the output channel names the fault.
The output channel names the fault also when the editor has not read the file since the window opened.
For a presentation in a folder, reload the window after a change of another setting, with *Developer: Reload Window* in the command palette.
Reload the window after a new version of the extension as well.
The editor saves the XML without compression, so the file stays readable as text.

In the editor the video plays muted and in a loop, and a click goes through it to the shape, so the shape is selected, moved and resized as before.
When the shape of a video is the one selected cell, a bar under the shape controls the video.
The bar sits below the arrows that draw.io shows around a selected shape, or above the shape when the view has no room below:

| control | what it does |
|---|---|
| ⏮ | back to the start |
| «5, 5» | back or forward 5 seconds |
| ▶, ❚❚ | play or pause |
| the slider | the position. A drag holds the video while it moves and plays it again on release. While the slider has the focus, the arrows move it by 0.1 s, or by 1 s with Shift |
| `0:01.250 / 0:05.000` | the time and the length, always to the millisecond. A time typed into the field, such as `1:02.5`, `62.5` or `5`, and Enter go there. A value that does not parse changes nothing, a value outside the video goes to its nearer end, and Escape leaves the field |
| `1×` | the speed, from 0.25× to 2× |
| ↻ | the loop, on when bright |
| 🔇, 🔊 | the sound, off at the start |

A click or a drag on the bar selects and moves no cell.
After a click on a control of the bar, a drag of the slider or a choice in the list of speeds, the control keeps the focus.
The bar then takes the keys, so the arrows, Delete and the shortcuts of draw.io change no cell.
The arrows move the video while the slider has the focus, Space and Enter press a button, and Tab and Shift and Tab go round the controls of the bar.
Enter or Escape in the field of the time leaves the focus on the bar, and the field shows the time of the video again.
A press of the pointer outside the shape and its bar gives the keys back to the drawing, and a press on the shape or a drag of it keeps them in the bar.
A double-click that edits the label of the cell gives the keys to the label.
A paste, a cut or a copy while a control of the bar has the focus stays in the bar, so it never adds a cell to the drawing or takes one out.
In the HTML file the focus goes back to the slide after a click on a button, a drag of the slider and a choice of a speed with the pointer.
The arrows of the HTML file move the video while the slider has the focus, after Tab has given it the focus through the buttons of the bar.
A video keeps its time, its pause, its speed and its sound through zooms, edits, redraws of the page, and the undo of a move, a resize or a change of style.
When the drawing shows another of its pages, a cell there with the id and the file of a cell of the page before takes the video over as it was, wherever the cell sits.
Every other video starts again from the beginning, muted, as after the undo of the deletion of its cell.
A bar that reads `not playable` belongs to a video that did not load, and the console of the webview names the cause.
The bar does not show in the PDF or in a drawing exported from the editor, and the HTML file shows it while the pointer is over the shape, as the section on the HTML file says.

The editor shows an HTML page of the property `html` in its shape as well, and the page takes no pointer, so the shape is selected, moved and resized as before.
When the shape of a page is the one selected cell, a bar under it reads `Page ☐ Interact ⟳ Reload`.
*Interact* lets the pointer act on the page, such as a drag that turns a plot, until it is clicked again or the shape is deselected.
A double-click on the shape selects it and switches Interact on, and F2 or Enter edits its label instead.
*Reload* loads the page again, after its file has changed, and keeps the page shown until the new one has drawn, in the editor and in the HTML file.
The bar reads `loading` until the page has loaded, and the shape stays empty meanwhile, because the image of the shape of a page is left out.
The page lays out at the size of its shape on the slide and is scaled to the zoom, as in the HTML file, so its text keeps its size against the slide at every zoom.
Interact changes only where the pointer goes, so the page looks the same with it on and off, until the pointer acts on the page.
A page keeps its state through zooms, moves, redraws, and the undo of a move, a resize or a change of style, and passes to a cell of another page of the drawing as a video does.
Every other page loads again when its page of the drawing is shown again, and after the undo of the deletion of its cell.
The bar of a page keeps the focus after a click as the bar of a video does.
After a click in the page with Interact on, the keys go to the page, also after the pointer has left it, until a press of the pointer outside the shape and its bar.
A key that the page leaves unused, such as an arrow in a page without a scroll bar, may still scroll the view of the drawing.
`click-through.plugin.js` passes a click on the empty inside of the shape of a page to the shape behind it, so the click counts as a press outside.
The build of a deck gives the shape of each page its picture as an image, so a click inside the shape of a built deck keeps the keys in the page.
The editor reads a page of the deck and hands its text to the frame, with the folder of its file as the base of its links, because VS Code serves these files only to the page of the editor itself, so the page finds every file beside it.
A page of another server loads from its address.
The bar says `not loaded` when that address cannot be reached, and the frame shows the page of the browser when the server answers with an error or refuses to be shown in a frame.

VS Code plays an MP4 file from its address.
Its media library opens no WebM file, so the plugin reads a WebM file whole and plays it through the Media Source Extensions of the page, which read WebM on their own.
A WebM file therefore waits until it is read whole.
The page holds about 150 MB of one video this way, so a larger WebM file plays its first part and loops there, and the console of the webview says how many seconds play.
A WebM file from another server plays only when that server allows the page to read it, which few servers do.
Give a long video, or one from another server, as MP4 with H.264.
The editor reads the files of the folder that VS Code has open and of the presentation folder, so a video plays when it lies inside the presentation folder.
A shape whose video does not play shows its fill, and *Developer: Open Webview Developer Tools* in the command palette shows the failed address in its console.

A window opened at a folder above several presentations finds the folder of each presentation as well, so it plays the videos of a presentation inside it.
Such a window reads the `.vscode/settings.json` of the folder it opened, so a presentation in a folder is edited with its own settings only in a window opened at its folder.
A presentation in two files keeps the settings of its settings file in every window.

## Check the spelling and the grammar with LanguageTool on this machine

VS Code opens its windows with the spell check of the browser off, so the draw.io editor underlines nothing by itself.
LanguageTool, an open-source checker under the LGPL, runs on the Mac as a server that the editor plugin, `npm run check` and VS Code use, and no text leaves the machine.
Homebrew installs it with Java, and starts it now and at every login:

```sh
brew install languagetool
brew services start languagetool
```

The server answers at `http://localhost:8081`, for this Mac alone, and `brew services stop languagetool` stops it.
The setting `drawSlidesCode.languageTool` of the presentation names another address for the editor, for the command of the check and for `npm run check`, and the environment variable `LANGUAGETOOL_SERVER` names one for `npm run check` alone.

While a label is edited, `language-check.plugin.js` draws a wavy red line under a word that may be misspelt and a wavy blue line under a fault of grammar or of style.
The right button on an underlined word opens the message and up to five fixes, a fix replaces the word as typing would, so *Undo* takes it back, and *Ignore* hides the issue until the label is edited again.
A formula between `\(` and `\)` reads as the noun B, so its TeX is not checked, and the items of a list and the lines of a label read as paragraphs.
An item of a list may start with a small letter and end without a full stop, because the two rules of LanguageTool on them are left out.

`npm run check` checks every label of the deck the same way, one label at a time, and prints each issue with its slide, its page, its cell, the fixes and the words around it in brackets:

```
slide 47, conclusion-and-future-work-1, cell conclusion-and-future-work-1-future-work: spelling: Possible spelling mistake found.; Receiving, Receding
    ...ties [Receiding] horizon control, Markov process, and...
```

The command *Check the Spelling and Grammar of the Presentation* puts each issue into the Problems view, at the attribute `id` of its cell in its section file.
A label that several pages share, such as the steps of a slide, is checked once, and its issue sits at its first place.
Two lists hold the words that are right though LanguageTool does not know them.
A word for every document, such as a term of the field, goes into the list of the server, `spelling_custom.txt` in `org/languagetool/resource/en/hunspell/` of the installation of LanguageTool, such as `/opt/homebrew/opt/languagetool/libexec/` for Homebrew.
Every application that checks with the server reads the list, Firefox and VS Code among them, and the server reads it at its start, so a new word takes effect after `brew services restart languagetool`.
An upgrade of LanguageTool brings a new folder without the added words, so keep the list elsewhere and link it there.
A word of one deck alone, such as a name, goes into the key `words` of `<name>.drawslides.jsonc`, or into `language-check-words.txt` in the presentation folder, one per line.
The editor plugin and the check of the deck read both, and take a word in upper and in lower case alike.

VS Code checks text, Markdown, LaTeX and the other formats of the extension LTeX+, `ltex-plus.vscode-ltex-plus`, against the same server, with these user settings:

```jsonc
"ltex.languageToolHttpServerUri": "http://localhost:8081",
"ltex.language": "en-US",
"ltex.enabled": ["bibtex", "context", "context.tex", "html", "latex", "markdown", "mdx", "typst",
  "asciidoc", "neorg", "org", "quarto", "restructuredtext", "rsweave", "plaintext"]
```

## Edit a slide as text, the way an agent does

Every slide is uncompressed XML: a `<diagram name="...">` per page, and inside it an `mxCell` per object.

- To add a slide, copy a whole `<diagram>` from the template of the presentation or from a section file, give it a new `name` and a new `id`, and put it where the slide goes.
- To change text, change the `value` attribute.
  The value is escaped HTML, so `<b>` is written `&lt;b&gt;`.
- To move an object, change `x` and `y` of its `mxGeometry`.
  The page is 1920 by 1080 with the origin at the top left.
- To add an object, copy an `mxCell` of the same kind, give it an `id` no other cell of the page has, and put it inside the `<root>` of the page.
  A cell later in the file is drawn on top.
- To give a cell a link or a video, wrap it in a `UserObject` that carries the properties, its `id` and its text as `label`, and drop the `id` and the `value` of the `mxCell`:

  ```xml
  <UserObject label="" video="assets/videos/demo.mp4" fit="crop" autoplay="1" muted="1" id="s5-video">
    <mxCell style="ellipse;html=1;" vertex="1" parent="1">
      <mxGeometry x="960" y="300" width="640" height="360" as="geometry" />
    </mxCell>
  </UserObject>
  ```

  A link to a page is `link="data:page/id,<id of the diagram>"`.
- A key of a style such as `fillColor` beside a link such as `deckFillColor=red` takes its value from the color `red` in the editor and in the build.
  The color of an element with `data-deck-color="red"` in a label takes its value from `red` in the same way.
  To give such a key another value, take the link out as well, or change the color in `drawSlidesCode.colors`.
- A cell with `deckStyle=<name>` holds the keys of the style `<name>` of `drawSlidesCode.deckStyles`.
  A key of the cell with another value stays the cell's own when the style is updated from the section Deck styles.
  To give every cell of a style a new key, change the style in the setting and the key in each cell linked to it.
- After a change, run `npm run build` in the presentation folder and read its warnings.
- After the changes, `node drawslidescode.cjs normalize` writes the changed files in the form of the editor, as the next section says, so that an edit in the editor changes only the lines that it edits.

An agent changes only the section files, the files in `assets/` and `templates/`, and the settings file for a setting of the slides.
The page `every-construct-1` of the template shows each kind of object with the style keys that make it.
The skills in `skills/` of the extension give an agent the steps to start a deck, to build its HTML file and to build its PDF.

## The command Normalize Section Files writes the section files in the form of the editor

The editor writes the page of each edit in the form of draw.io, from its cells, and keeps the text of every other page.
A page whose text on disk differs from the text that the editor writes therefore changes in more lines than the edit at its first edit.
git then shows changes on that page that nobody made.
Such pages come from edits as text, from scripts and from older versions of the extension, and the forms seen in presentations are these:

- the attributes `dx` and `dy` of an `<mxGraphModel>`, the scroll position of the view, which the editor leaves out;
- the attributes of an `<mxGraphModel>` in another order than the one that the template holds;
- a `'` inside the `value` of a cell, which draw.io writes as `&#39;`;
- a value that draw.io leaves out because it is the default, such as `x="0"` of an `<mxPoint>`;
- an indent of other than four spaces, and the attributes of an `<mxGeometry>` in another order.

The editor keeps the end of a file as it is, with or without a final line break.

*Normalize Section Files*, in the command palette under the category DrawSlidesCode, reads each section file of the presentation in the draw.io editor of the extension, in the headless browser of the build.
It shows every page of the file in turn, as a click on each page tab does, and takes the text that the editor writes.
A dialog then names the files whose text differs, and Write writes each of them in that form.
The command changes no cell, no geometry and no text.
It compares the cells of each page before and after, as draw.io reads them.
A file whose form would change a cell, an attribute of a page or of its `<mxGraphModel>` other than `dx` and `dy`, or add the size of a page that the file lacks, stays as it is with a warning.
So does a file that draw.io does not open.
A section file with unsaved changes in an editor also stays as it is.
`node drawslidescode.cjs normalize` does the same without a dialog, and prints each file that it writes with the pages that change.
With `--check`, `normalize` only reads, and ends with exit status 1 when a section file differs from the form of the editor.
A presentation of a single file `slides.drawio.xml` is normalized in the same way.

Every build warns of each section file that is not in the form of the editor, and names the pages that the editor would rewrite.
The build keeps the result for the text of each file in `build/slide-file-forms.json`, so a build checks only the files that changed since the last one.
Commit the normalized files alone, so that the commit holds no other change.

## The build warns about a slide it cannot show as intended

| warning or error | cause | what to do |
|---|---|---|
| `the name "x" starts slides 3, 7` | two slides apart from each other share a name | rename one, or move its pages next to the others |
| `slide 4, "x", has the steps 2, 1 in page order` | the steps of one slide are out of order | reorder the page tabs or rename the steps |
| `holds a formula and has mathematical typesetting off` | the switch of the page is off | *Extras > Mathematical Typesetting* on that page |
| `colors formulas with dpgren, which neither the page nor the setting drawSlidesCode.colors defines` | a name of a color that `drawSlidesCode.colors` lacks, often a typo | fix the name, or add the color to `drawSlidesCode.colors` |
| `links colors to gone, which the setting drawSlidesCode.colors does not define, so they keep the values beside the links` | a shape or a text linked to a name that `drawSlidesCode.colors` lacks, such as a color removed by hand from the settings file | add the color to `drawSlidesCode.colors`, or give the shape a color again |
| `holds #00AA00 beside a link to red, #B20000, and draws #B20000` | a key of a style or a text whose value was changed outside the editor of the extension, such as by an agent or in a draw.io without the extension, and whose link stayed | take the link out beside the new value, or give the shape the color again from the section Deck colors |
| `links cells to the styles gone, which the setting drawSlidesCode.deckStyles does not define, so they keep the keys written in them` | a cell linked to a name that `drawSlidesCode.deckStyles` lacks, such as a style removed by hand from the settings file | add the style to `drawSlidesCode.deckStyles`, or give the cell a style again from the section Deck styles |
| `drawSlidesCode.deckStyles.wire names a style "dp-wire", which is not letters and digits that start with a letter, so the style is left out` | a name of a style of other characters | rename the style in the setting, and the links of its cells |
| `drawSlidesCode.colors names a color "dp-red", which is not letters and digits that start with a letter, so the color is left out` | a name that TeX cannot read | rename the color, and the formulas that name it |
| `drawSlidesCode.colors gives accent the value "#04D80", which is not # and six hexadecimal digits, so the color is left out` | a value other than `#RRGGBB` | write the value as `#RRGGBB` |
| `drawSlidesCode.listStyles names the color acent, which drawSlidesCode.colors does not define, so the value stays as written` | a color of a level of the list styles that is a name `drawSlidesCode.colors` lacks, often a typo, or a name of CSS, such as `red`, which the marker still takes | fix the name, add the color to `drawSlidesCode.colors`, or write the value as `#RRGGBB` |
| `names the picture assets/a.png, which does not exist` | the path of a picture `image=assets/<name>` names no file | fix the path, relative to the presentation folder |
| `3-a.drawio.xml and 3-b.drawio.xml both carry the section number 3` | two files share a section number | renumber one of them |
| `notes.drawio.xml does not start with its section number` | a file in the folder of the section files without its number | name it `<number>-<name>.drawio.xml`, or with the ending of the other files |
| `page 3 was not ready within 15000 ms; exported as it stood and kept out of the cache` | the page did not finish drawing in time, or it shows `\(` or `$$` as text with mathematical typesetting on, which the export takes for a formula still to typeset, as the sources beside the constructs on the last three pages of the template do | look at the SVG of the page, and fix the page or set a longer `PAGE_WAIT` |
| `page 3 produced no SVG`, then `1 of 3 pages produced no SVG` | the viewer drew nothing, such as a viewer on the web without a network connection, and the build stops | fix the viewer or the connection, and build again |
| `the viewer v does not exist` | the path of `DRAWIO_VIEWER` names no file, and the build stops | name a file, or leave the variable out |
| `the viewer v lies outside the folder webapp of draw.io` | a copy of `viewer-static.min.js` outside the folder `webapp/js/` of draw.io, and the build stops | name the `viewer-static.min.js` in `webapp/js/` |
| `no browser started` or `the browser p did not start` | no Chromium of Playwright, Chrome, Edge or program `chromium`, `chromium-browser`, `google-chrome` or `google-chrome-stable` of the PATH starts, or the path of the browser names no browser, and the build stops | run *Install Chromium for the Build*, or set `drawSlidesCode.browserPath` or `--browser` to the program of a browser |
| `the cell x links to the page p, which the deck does not show` | a link to a page that is gone or hidden with `-hide` | link to a page of the deck |
| `the cell x has the link data:..., which only the editor follows` | a link of another kind of draw.io, such as an action | link to an address or a page |
| `a label links to the page p, which the deck does not show` | a link inside the text of a label to a page that is gone or hidden | link to a page of the deck |
| `a label has the link data:..., which only the editor follows` | a link of another kind inside the text of a label | link to an address or a page |
| `the cell x is no vertex, such as an edge, and the HTML file follows the link of a vertex alone` | a link on an edge | put the link on a shape or a text |
| `the video assets/videos/a.mp4 of the cell x does not exist` | the path of the property `video` names no file | fix the path, relative to the presentation folder |
| `the cell x has fit=y, which is none of contain, stretch, crop` | a value of `fit` that the HTML file does not know | write one of the three |
| `the cell x has barHideDelay=y, which is no time of 0 s or more, so it takes 0` | a time of the bar, `barHideDelay` or `barFadeOut`, that is no number of 0 or more | write a number of seconds |
| `the page assets/plots/a.html of the cell x does not exist`, from the HTML file, and `the page assets/plots/a.html of the cell x is missing, so the builds draw the cell as it is`, from the picture of the page | the path of the property `html` names no file | fix the path, relative to the presentation folder |
| `the page p of the cell x gave no picture, so the builds draw the cell with the picture of an earlier build`, or `as it is` | the page did not load within `SNAPSHOT_LOAD_WAIT`, or a page of another server had no network connection | open the page in a browser, fix what stops it, and build again |
| `the cell x of the page p is a rectangle shape, so the builds draw it as a rectangular picture of its page` | an embedded page in a shape other than `image` | give the shape the style `shape=image` |
| `two pages have the id p` | two pages share an id, usually after copying a page as text | give one of them a new `id` |
| `sections/2-a.drawio.xml is not in the form that the editor writes, so the editor rewrites the page p at the first edit of each` | the text of the page differs from the text that the editor writes, such as after an edit as text | run *Normalize Section Files* or `node drawslidescode.cjs normalize`, and commit the result |
| `sections/2-a.drawio.xml: the draw.io editor does not open the file: p: Duplicate page ID` | the editor refuses the file, here because two pages share an id | fix the file as the reason says, such as with a new `id` for one of the pages |
| `sections/2-a.drawio.xml: the draw.io editor changes the cell c of the page p at the first edit of the page` | the editor reads the cell `c` of the page `p` in another way than the file writes it, so the file has no form of the editor | look at the cell in the editor, and save the page there after a check of the cell |
| `the check of the form of the section files did not run` | the draw.io editor of the extension did not start in the browser, and the build goes on | read the reason, and run *Install Chromium for the Build* when no browser started |
| `the key config of .../package.json holds "x", which is none of title, slides-dir, deck`, or `config.title of .../package.json holds [...], where a text was expected` | a key of `config` that the build does not know, or a value of the wrong kind, and the build stops | write the key as the section on the scripts above shows |
| `.../talk.drawslides.jsonc holds the key "x", which is none of the keys of the settings file of a deck, so it is ignored` | a key of the settings file that is neither one of its three own keys nor a setting that it may hold, often a typo | fix the key, or move the setting to `.vscode/settings.json` |
| `.../talk.drawslides.jsonc does not read as JSON with comments`, or `the key title of .../talk.drawslides.jsonc holds 3, where a text was expected` | a settings file with a fault of its syntax, or with a value of the wrong kind, and the build stops | fix the place that the message names |
| `drawSlidesCode.templates holds 3, where a list was expected, so it is left out`, in the output channel | a setting of the settings file with a value of the wrong kind, which the editor leaves out | write the value as VS Code describes the key |
| `the key slides of .../talk.drawslides.jsonc names .../nope.drawslides.xml, which does not exist` | the slides were moved or renamed, and the build stops | write the path of the slides into the key `slides` |
| `1-a.drawslides.xml and 2-b.drawio.xml have two endings, and the section files of one folder take one ending` | a folder of section files with both endings, and the build stops | give the files one ending |
| `.../talks holds 2 decks, so name one of their settings files` | the command line runs on a folder of several presentations in two files, and stops | name the settings file in the command |
| `config.palette of .../package.json has moved to the setting drawSlidesCode.colors of .vscode/settings.json, which the command Import Colors from TeX writes from a TeX file` | a presentation whose `package.json` names the TeX files of its colors, and the build stops | import the colors of the files into `drawSlidesCode.colors`, as the section on colors says, and remove the key |
| `.../.vscode/settings.json holds the setting drawSlidesCode.colorDefinitions, whose colors the setting drawSlidesCode.colors has taken over` | a presentation whose `.vscode/settings.json` names the TeX files of its colors, and the build stops | import the files, then remove `drawSlidesCode.colorDefinitions` |

## The six pages of the template

| page | what it carries |
|---|---|
| `title-slide-1` | the title over two lines, the date, the author and the affiliation, each centred, and no slide number |
| `section-divider-1` | a section title and the slide number |
| `title-and-body-1` | a title, a two-level bullet list with a formula inside one item, and the slide number |
| `every-construct-1` | one example of each construct, with its style keys beside it |
| `text-with-mathematics-1` | a formula inside a sentence, inside a list item, as a symbol set as text, at a size of its own, and on its own |
| `text-with-mathematics-2` | the same slide as its second step, titled *Text with mathematics in one cell continues* |

The set-up copies the first three into a new presentation.
The furniture of a slide is a title of 44 points at y 33, the slide number at the bottom right, and a body whose first level starts at x 486 and whose second starts at x 521.
The face is STIX Two Text throughout, apart from the slide number in Helvetica.

A bullet list is one `ul` with one `li` per item, and the marker is the `list-style-type` of its level.
A nested level is a `ul` inside its `li`, and each `li` carries the space between items as its `margin-top`.

The page `every-construct-1` draws twelve constructs:

- a text box of one line, and one of several lines with its own line height
- a rectangle, a rounded rectangle with an absolute corner radius, and an ellipse
- a path that matches no draw.io shape, as `shape=stencil(...)`
- an edge attached at both ends by a fraction along the side of its shape
- a curved edge with one waypoint, and an edge whose end carries a round terminal
- an equation label, a picture embedded as a data URI, and the slide-number cell

## The color configuration gives each hex value a name in the color dialog

draw.io shows a color as a hex value, and its configuration can give each value a name, so the color dialog offers `cdF`, the green of functionality of the codesign package, where it offered `#0E8005`.
A configuration carries three settings, and `deck-templates/named-colors.template.jsonc` is one to copy.

- `colorNames` gives a name to a hex value.
  The key is the value in upper case with no leading `#`.
  draw.io shows the name as a tooltip in the color dialog and matches it when you type there.
- `presetColors` fills the top row of that dialog, in the order given, with values in the same form.
- `customColorSchemes` adds rows of swatches to the top of the Style tab of the Format panel, before the rows of draw.io.
  A swatch takes `fill`, `stroke`, `font` and `gradient`, each a hex value with a leading `#`, or `none`.

A name does not travel with the drawing, because the style of a cell still holds the hex value.
A deck opened without the configuration therefore looks the same and shows hex values in place of the names.
A swatch sets the fill, the stroke and the font of everything selected at once, so a swatch of white on white makes the selection vanish from the page.
The mode `color-config` of the command line therefore gives each swatch a font that contrasts with its fill and leaves white out of both rows, and a configuration written by hand does the same.

The extension ignores a configuration pasted into draw.io and offers no dialog for one.
In VS Code a deck names its colors in the setting `drawSlidesCode.colors`, as the section on colors above says.
The extension adds those colors to `colorNames` and `presetColors` by itself, so the setting stays the one place of the colors of the deck.
A deck keeps `drawSlidesCode.customColorSchemes` alone, because a swatch sets a fill, a stroke and a font together, which no single color gives.
In a deck, each color of a swatch may be the name of a color of `drawSlidesCode.colors`, such as `"fill": "accent"`, so a swatch follows a change of the color.
A name that the setting does not define stays as written, with a line in the output channel of the extension.
In VS Code the three are settings of the extension, under the prefix `drawSlidesCode.` in the settings file.
The mode `vscode` writes `drawSlidesCode.customColorSchemes` alone from a configuration in plain JSON, such as `named-colors-example.json` or a copy of `named-colors.template.jsonc` without its comments, as the section on VS Code above says.
A settings file that exists takes the setting by hand.
In the desktop and web applications, paste the three settings into *Extras > Configuration…*, save, and restart the application, which reads the configuration once at start.

The mode `color-config` of the command line writes the three settings from the colors a deck uses:

```sh
node <extension folder>/dist/cli.js color-config path/to/deck.drawio.xml \
    --out named-colors-deck.json \
    --definecolor <extension folder>/deck-templates/color-definitions.tex
```

An output file that ends in `.tex` gets the colors as `\definecolor` lines in the model `HTML` instead, which the import writes into `drawSlidesCode.colors`, to start the colors of a deck from the colors that its slides use:

```sh
# in the folder of the presentation
node drawslidescode.cjs color-config sections/1-opening.drawio.xml --out colors.tex
node drawslidescode.cjs from-tex colors.tex
```

A name of a hue there keeps its letters and digits alone, in lower case, such as `grey8b959e` for `Grey 8B959E`, and the name of a `\definecolor`, such as `cdF`, stays as written.
The colors are a start to edit by hand into a few colors named by their role, such as `accent` for the markers of the lists.

The mode keeps every color used at least `--least` times, eight by default.
The mode names a color that a file passed to `--definecolor` defines after the name of its `\definecolor`, such as `green`, and any other color after its hue.
A near-white color, of lightness above 0.9 and a chroma, the largest channel less the smallest, below 0.05, takes the name White, so a pale tint such as `#dae8fc` keeps the name of its hue.
A hue of one color gives it the plain name, such as `Blue`, and each color of a hue of several carries its hex value after the name, such as `Grey 8B959E`, so that no two names differ by a shade word alone.
`--definecolor` may be given more than once, such as for the colors of a deck that the export to TeX wrote and for a `.sty` file of the deck.
Run it again after the deck changes, because its output is generated.
