// Shows the Slides list on the left of the draw.io editor: one row per page of the drawing, with
// the slide number, the title and a preview, between the gray rows of the other section files of
// the deck, for the VS Code extension yujunhuang.drawslidescode.
//
// In the themes whose shapes sit in the pane on the left of the editor, kennedy, the default of the
// setting "drawSlidesCode.theme", and simple, a strip of two tabs, Slides and Shapes, sits at the
// top of that pane, and Slides is chosen at the start.  The pane then shows at the start and stays
// shown in a narrow editor while the list shows, and the item Shapes of the menus chooses the tab
// Shapes.  In the themes min and sketch, whose shapes sit in a floating window, the list is a
// floating window of its own at the place of the window of the shapes, shown at the start, and the
// window of the shapes moves to its right.  The item Slides after the item Shapes of the menus,
// such as View, shows and hides the list.
//
// A row of a page that starts a slide holds the slide number, a preview and the title, which
// titleOf of slide-name-rules.js reads from the page name, as the build names the slide.  The later
// steps of the slide are indented under it and shown, and the triangle before the slide collapses
// them.  The steps of a slide that runs on from the section file before sit under its row there, as
// the build numbers them.  A page whose name ends in -hide shows its preview faded under a gray
// title, and the pages of a hidden slide after its first one, a hidden page between two steps of a
// slide and a hidden page of its slide name after its last step are indented as steps.  The section
// of the drawing heads its slides, a backup section included, and in a deck of slide files, whose
// outline gives several files one after another under one section, the section heads the rows of
// its files once.  The editor of the main file of a deck of slide files holds every page of the
// deck, and every section of its outline is current, so each heading of a section stands between
// the rows of the drawing, before the pages that the outline gives that section.  The numbers come from
// deckNumbering() of deck-numbering.js, the numbering of the deck as the documents of its section
// files hold it, unsaved changes included, so a page that the outline lacks yet shows no number.
// A slide row of the drawing shows its number while its page starts a slide in the outline and its
// number there keeps the order of the most rows, so a slide moved since the last outline shows no
// number.  A drawing that receives no outline, such as a
// template, shows its rows alone, with neither numbers nor a section.  The header of the list warns
// while a section file is not in the form that the editor writes, because the first edit of one of
// its pages then writes that page in that form.
//
// A click on a row selects its page, as a click on its page tab does, and the list follows the
// current page.  The keys up and down select the page of the row above or below while the list
// has the focus, and also while the canvas has the focus and no cell is selected, where the editor
// would scroll the page.  A drawing without rows then selects the page before or after.
//
// The rows of the drawing also form a selection of several rows, as the slide navigators of
// Keynote and PowerPoint do.  A click with Ctrl or Cmd adds a row to the selection or takes it out,
// a click with Shift selects the rows from the row clicked last without Shift to the row clicked,
// and Shift with the key up or down extends the selection by the row above or below.  The page of
// the row clicked or reached is the current page, whose row the selection always holds, so a click
// on a page tab or an undo that shows a page outside the selection selects its row alone.  The rows
// of a selection of several rows are tinted, and the row of the current page keeps its frame.  The
// gray rows of the other section files take no part in a selection.
//
// A row of the drawing drags to another place among the rows of the drawing, and moves its pages
// there: a slide carries its steps and the hidden pages between them, and a step or a hidden page
// carries its own page.  The height of the pointer picks the gap above or below the row under it,
// and the left half of the list drops as a slide and the right half as a step of the slide above
// the gap.  Over the steps of a slide, both halves drop as a step of that slide.  A bar over the
// list names the two halves and lights the one of the place, that half is tinted, a line marks the
// place, with a label such as "slide after Intro" or "step 3 of Plot", and a step place outlines
// the rows of the slide that it joins.  slideMoves() of slide-moves.js gives the order and
// the names of the pages after the drop and its warnings.  A step that drops as a slide asks the
// name of its new slide in a dialog, and a drop with a warning, such as a slide name that
// disappears, asks first in a dialog with Move and Cancel.  The drop is one edit of the undo
// history, which shows the moved page.  The rows of the drawing alone drag and take a drop, and
// they drag only when slide-moves.js has loaded.  A row of a selection of several rows drags every
// selected row, and the drop puts their pages at the place in the order of the list, as
// placeAtRows() and dropRows() of slide-moves.js give them: as slides in the left half, where the
// selected steps become one new slide whose name a dialog asks, and as steps of the slide of the
// place in the right half.  A label such as "3 rows as slides after Intro" names the place.
//
// A right click on a row opens a menu of the operations on its slide, its step or its page, and
// selects the row of the drawing alone and its page first.  A right click on a row of a selection
// of several rows keeps the selection and opens the menu of the selection instead, whose items
// Duplicate selected rows, Hide selected rows, Show selected rows and Delete selected rows act on
// every selected row, as duplicateRows(), hideRows(), showRows() and deleteRows() of
// slide-moves.js give the change, each in one edit of the undo history.  The key ContextMenu and Shift and F10 open the
// menu of the current row while the list has the focus.  A slide offers Insert slide after, with
// the layouts of the templates that insert-slide.plugin.js gives through its global function
// drawSlidesCodeAddSlideMenu, and Duplicate slide, Rename slide, Hide slide, Move up, Move down,
// Make steps of the slide before, Delete slide and Collapse steps or Expand steps.  A step offers
// Duplicate step, Rename slide, Move step up, Move step down, Split into a new slide here, Hide
// step and Delete step.  A hidden slide offers Show slide, Duplicate hidden slide and Delete hidden
// slide, which act on its pages, and a hidden step, a hidden row that the list indents, offers Show
// step, Duplicate hidden step and Delete hidden step.  Each of these rows also offers the submenu
// Slide tab with Rename, Duplicate and Remove, which are Rename Page, Duplicate Page and Remove
// Page of draw.io, because every text of the list and its menus calls a page a slide.  A gray row
// offers Open at this slide.  slideMoves() gives the pages and the names after each operation, and
// an item is disabled where it gives no change.  An operation that gives a warning, such as a link
// to a page that it removes or hides, asks first in a dialog, and each operation is one edit of the
// undo history.  In a drawing without an outline, the items that rename pages are left out.  The
// links of the other section files come from the outline, as linkedPages of each saved page.  The
// menu opens only when slide-moves.js has loaded.  It closes as the menus of the systems close: at
// a press outside it, at Escape, at a blur or a resize of the window, at a turn of the wheel and
// when its row leaves the list.
//
// The slides of the other section files of the deck show in gray, in the order of the sections, as
// the outline gives them from their documents and files.  Their previews draw those pages,
// which the plugin asks the extension for with the event drawSlidesCodeSectionPages, the rows in
// view of each file at once, and the extension answers with the action of the same name and the
// text of the <diagram> of each page.  The list keeps a saved page until its preview is drawn, and
// a new outline asks again for a row whose file holds pages of another revision or whose numbers
// changed.  A click on such a row
// sends the extension the event drawSlidesCodeOpenSlide with the file and the page, and the
// extension reveals or opens the editor of that file and sends it the action
// drawSlidesCodeSelectPage.  The plugin keeps that selection until the editor has loaded its file,
// and then selects the page of the id, or else the first page of the name, and scrolls the list to
// it.
//
// The previews are PNG images drawn when the editor is idle, for the rows in view and the rows
// near them, two seconds after the last change of the drawing at the earliest.  Each preview draws
// a detached copy of its page in a temporary graph with the hooks of graph-hooks.js, such as the
// pictures of the deck, so the drawing of a preview never decodes or marks a page of the drawing
// and writes nothing into the file.  A preview draws the slide number of its page, as the page draws
// it.  The preview of the current page is checked again when the user leaves the page, and every
// preview after a load or a merge of the file, after a new numbering and after a change of the
// settings of the deck.  A preview is drawn again only when its page or its number has changed.
//
// The VS Code extension yujunhuang.drawslidescode loads the plugin from its own folder
// drawio-custom-plugins/slides/ for every drawing whose setting "drawSlidesCode.slides" is true,
// without asking, after graph-hooks.js, slide-name-rules.js, page-links.js, deck-numbering.js,
// slide-moves.js and slide-numbers.plugin.js.
//
// Yujun Huang grants an additional permission for this file under section 7 of the GNU General
// Public License, version 3, in LICENSE-EXCEPTION.md of DrawSlidesCode.
Draw.loadPlugin(function (ui) {
  if (ui.sidebarContainer == null || ui.menus == null || typeof slideNameRules != 'function') {
    return;
  }

  var TAB_HEIGHT = 30;
  var WINDOW_WIDTH = 220;
  var PREVIEW_WIDTH = Math.round(160 * Math.min(2, window.devicePixelRatio || 1));
  // The time after the last change of the drawing before a preview is drawn.  The first load of
  // the file is no change, so the previews of a drawing that opens start at once, and a merge of a
  // change of the text, such as an edit as text or Edit > Undo of VS Code, is a change.
  var PAUSE = 2000;
  var rules = slideNameRules();
  var graph = ui.editor.graph;
  // The themes min and sketch have moved the pane of the shapes into a window before the plugins
  // run.
  var isWindowed = ui.sidebarContainer.parentNode != ui.container;
  var slidesWindow = null;
  var showsSlides = true;
  var collapsed = {};
  var rowsById = {};
  var entries = [];
  var pageSignature = null;
  var shownPage = ui.currentPage;
  // The previews by page id, each with the digest of the page it shows and its PNG.
  var previews = {};
  // The pages whose previews are compared with their pages again before they show.
  var unchecked = {};
  var inView = {};
  // The rows of the other section files that show a preview, their entries and those in view, by
  // the key of the row, and the text of the <diagram> of each saved page that the extension sent,
  // with the keys asked for and not yet answered.
  var otherRowsByKey = {};
  var otherEntries = [];
  var otherInView = {};
  var otherPages = {};
  var otherAsked = {};
  var imageCache = {};
  // The pictures of the deck at the sizes of the previews, by address and size, oldest first.
  var smallPictures = new Map();
  var SMALL_PICTURES_KEPT = 200;
  var settingsVersion = 0;
  var lastChange = 0;
  var isDrawing = false;
  var isScheduled = false;
  // The key of the preview that draws, whose drawing may span several tasks.
  var drawingKey = null;
  // When the previews began to wait for an idle period long enough for one of their tasks.
  var deferredSince = null;
  var mathTried = false;
  // Whether the drawing has loaded its file, after which a page can be selected by its id.
  var isLoaded = false;
  // The page that the extension asked to select before the drawing loaded its file.
  var pendingSelection = null;
  // Whether a numbering has arrived, after the first of which the list keeps its scroll position.
  var isNumbered = false;
  // The moves of the rows from slide-moves.js, or null when that script is missing, which leaves
  // every row in place.
  var moves = typeof slideMoves == 'function' ? slideMoves(rules) : null;
  // The type of the data of a drag, which no drop handler of draw.io inserts as a cell.
  var DRAG_TYPE = 'application/x-drawslidescode-page';
  // The space above the first item of the list.
  var LIST_PADDING_TOP = 4;
  // The distance from the top, below the bar of the two halves, or from the bottom of the list
  // within which a drag scrolls the list, and the pixels that it scrolls per event.
  var SCROLL_EDGE = 24;
  var SCROLL_STEP = 8;
  // The tint of the half of the list and of the rows of a slide that a drop joins.
  var DROP_TINT = 'color-mix(in srgb, var(--slide-nav-current) 14%, transparent)';
  // The drag in progress: the id of the dragged page, the ids of the pages of the dragged rows, that
  // id first, its row and the rows of the others, the signature of the pages and the deck at its
  // start, and the places found for each gap and half.
  var drag = null;
  // Whether the rows changed during a drag, so that they are built again once the drag ends.
  var isRenderDeferred = false;
  // The entries of the rows shown, by the key of each entry, the gray rows included.
  var entriesByKey = {};
  // The page ids of the selected rows of the drawing, in the order of their selection, which hold
  // the row of the current page, and the row from which a click with Shift selects.
  var selectedIds = [];
  var anchorId = null;

  function numbering() {
    return typeof deckNumbering == 'function' ? deckNumbering() : null;
  }

  function addStyles() {
    var style = document.createElement('style');
    var size = (window.drawSlidesCodeSettings || {}).slideSize || {};
    var ratio = (size.width > 0 && size.height > 0) ? size.width + ' / ' + size.height : '16 / 9';

    style.id = 'slide-navigator-styles';
    style.textContent = [
      '.slide-nav-host { padding-top: ' + TAB_HEIGHT + 'px; }',
      // A shape of the sidebar shows itself when it is painted, which a hidden parent does not
      // override, as the style of draw.io for the picture of a layout says.
      '.slide-nav-host.slide-nav-shows-slides > :not(.slide-nav-tabs):not(.slide-nav),' +
        ' .slide-nav-host.slide-nav-shows-slides > :not(.slide-nav-tabs):not(.slide-nav) * {' +
        ' visibility: hidden !important; }',
      '.slide-nav-host:not(.slide-nav-shows-slides) > .slide-nav { display: none; }',
      '.slide-nav { position: absolute; left: 0; right: 0; bottom: 0; top: 0; display: flex;' +
        ' flex-direction: column; background-color: light-dark(var(--ge-panel-color), var(--ge-dark-panel-color));' +
        ' font-size: 12px; white-space: normal;' +
        ' overflow: hidden; z-index: 1; box-sizing: border-box; padding: 0; }',
      '.slide-nav-host > .slide-nav { top: ' + TAB_HEIGHT + 'px; }',
      '.slide-nav-header { flex: none; padding: 6px 8px; line-height: 1.35; color: light-dark(#9a4a00, #f0a050);' +
        ' border-bottom: 1px solid light-dark(var(--border-color), var(--dark-border-color)); }',
      '.slide-nav-header:empty { display: none; }',
      '.slide-nav-list { position: relative; flex: 1 1 auto; overflow-x: hidden; overflow-y: auto;' +
        ' padding: ' + LIST_PADDING_TOP + 'px 0 8px; outline: none; }',
      '.slide-nav-section { font-weight: 600; padding: 6px 8px 4px; overflow: hidden; text-overflow: ellipsis;' +
        ' white-space: nowrap; }',
      '.slide-nav-row { display: flex; align-items: flex-start; margin: 1px 4px; padding: 3px 6px 3px 0;' +
        ' border: 2px solid transparent; border-radius: 4px; cursor: pointer; user-select: none; }',
      '.slide-nav-row:hover { background-color: light-dark(var(--highlight-color), var(--dark-highlight-color)); }',
      '.slide-nav-row.slide-nav-current { border-color: var(--slide-nav-current); }',
      // The rows of a selection of several rows are tinted, and the row of the current page keeps
      // its frame.
      '.slide-nav-row.slide-nav-selected, .slide-nav-row.slide-nav-selected:hover {' +
        ' background-color: color-mix(in srgb, var(--slide-nav-current) 22%, transparent); }',
      '.slide-nav-step { margin-left: 20px; }',
      '.slide-nav-toggle { flex: none; width: 14px; text-align: center; color: gray; }',
      '.slide-nav-number { flex: none; width: 24px; padding-right: 4px; text-align: right; }',
      '.slide-nav-step .slide-nav-number { width: 36px; color: gray; font-size: 11px; }',
      '.slide-nav-body { flex: 1 1 auto; min-width: 0; }',
      '.slide-nav-preview { display: block; width: 100%; aspect-ratio: ' + ratio + '; background-color: #ffffff;' +
        ' border: 1px solid light-dark(var(--border-color), var(--dark-border-color)); box-sizing: border-box; }',
      '.slide-nav-preview > img { display: block; width: 100%; height: 100%; }',
      '.slide-nav-title { padding-top: 2px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
      // A hidden page shows its preview faded under a gray title.  The rows of the other section
      // files show the previews of their saved pages under gray titles.
      '.slide-nav-hidden { color: gray; }',
      '.slide-nav-hidden .slide-nav-preview { opacity: 0.4; border-style: dashed; }',
      '.slide-nav-hidden .slide-nav-title { font-size: 11px; display: flex; }',
      // The title of a hidden page takes the ellipsis, so that the suffix (hidden) stays whole.
      '.slide-nav-hidden-name { overflow: hidden; text-overflow: ellipsis; min-width: 0; }',
      '.slide-nav-hidden-suffix { flex: none; white-space: pre; }',
      '.slide-nav-other { color: gray; }',
      // While a drag runs, a dashed line down the middle of the list parts the half that drops as
      // a slide from the half that drops as a step, a bar above the list names the two halves and
      // lights the one of the place, and the half of the place is tinted.  A step place outlines
      // the rows of the slide that the drop joins.
      '.slide-nav-list.slide-nav-dragging { background-image: linear-gradient(to bottom,' +
        ' light-dark(rgba(0, 0, 0, 0.3), rgba(255, 255, 255, 0.35)) 50%, transparent 50%);' +
        ' background-size: 1px 8px; background-repeat: repeat-y; background-position: 50% 0; }',
      '.slide-nav-list.slide-nav-dragging.slide-nav-drop-slide, .slide-nav-list.slide-nav-dragging.slide-nav-drop-step {' +
        ' background-size: 1px 8px, 100% 100%; background-repeat: repeat-y, no-repeat; background-position: 50% 0, 0 0; }',
      '.slide-nav-list.slide-nav-dragging.slide-nav-drop-slide { background-image: linear-gradient(to bottom,' +
        ' light-dark(rgba(0, 0, 0, 0.3), rgba(255, 255, 255, 0.35)) 50%, transparent 50%),' +
        ' linear-gradient(to right, ' + DROP_TINT + ' 50%, transparent 50%); }',
      '.slide-nav-list.slide-nav-dragging.slide-nav-drop-step { background-image: linear-gradient(to bottom,' +
        ' light-dark(rgba(0, 0, 0, 0.3), rgba(255, 255, 255, 0.35)) 50%, transparent 50%),' +
        ' linear-gradient(to right, transparent 50%, ' + DROP_TINT + ' 50%); }',
      // The bar floats over the top of the list and lets the events of the drag through to the
      // list.  While the drag runs, the list gives the bar room at its top, as giveBarRoom says.
      '.slide-nav-drop-hint { display: none; position: absolute; left: 0; right: 0; z-index: 3;' +
        ' font-size: 11px; line-height: 20px; text-align: center; pointer-events: none;' +
        ' background-color: light-dark(var(--ge-panel-color), var(--ge-dark-panel-color));' +
        ' border-bottom: 1px solid light-dark(var(--border-color), var(--dark-border-color)); }',
      '.slide-nav.slide-nav-drag-on > .slide-nav-drop-hint { display: flex; }',
      '.slide-nav-drop-hint > span { flex: 1 1 50%; color: gray; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }',
      '.slide-nav-drop-hint > span.slide-nav-hint-on { color: #ffffff; font-weight: 600;' +
        ' background-color: var(--slide-nav-current); }',
      '.slide-nav-row.slide-nav-dragged { opacity: 0.5; }',
      '.slide-nav-row.slide-nav-drop-target { outline: 2px dashed var(--slide-nav-current); outline-offset: -2px;' +
        ' background-color: ' + DROP_TINT + '; }',
      '.slide-nav-drop-line { position: absolute; right: 4px; height: 4px; margin-top: -2px; border-radius: 2px;' +
        ' background-color: var(--slide-nav-current); pointer-events: none; z-index: 2; }',
      '.slide-nav-drop-line::before { content: ""; position: absolute; left: -4px; top: -3px; width: 6px; height: 6px;' +
        ' border: 2px solid var(--slide-nav-current); border-radius: 50%;' +
        ' background-color: light-dark(var(--ge-panel-color), var(--ge-dark-panel-color)); }',
      '.slide-nav-drop-label { position: absolute; bottom: 4px; padding: 1px 6px;' +
        ' border-radius: 3px; font-size: 11px; font-weight: 600; line-height: 16px; white-space: nowrap;' +
        ' color: #ffffff; background-color: var(--slide-nav-current); }'
    ].join('\n');
    document.head.appendChild(style);
  }

  var panel = document.createElement('div');
  var header = document.createElement('div');
  var list = document.createElement('div');
  // The bar that names the two halves of the list while a drag runs.
  var dropHint = document.createElement('div');
  var hintSlide = document.createElement('span');
  var hintStep = document.createElement('span');

  panel.className = 'slide-nav';
  panel.style.padding = '0';
  // An empty title keeps the tooltip of the pane of the shapes off the list.
  panel.setAttribute('title', '');
  panel.style.setProperty('--slide-nav-current', mxConstants.VERTEX_SELECTION_COLOR || '#00a8ff');
  header.className = 'slide-nav-header';
  dropHint.className = 'slide-nav-drop-hint';
  hintSlide.textContent = '\u25C0 Drop as a slide';
  hintStep.textContent = 'Drop as a step \u25B6';
  dropHint.appendChild(hintSlide);
  dropHint.appendChild(hintStep);
  list.className = 'slide-nav-list';
  list.setAttribute('tabindex', '0');
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', 'Slides');
  list.setAttribute('aria-multiselectable', 'true');
  panel.appendChild(header);
  panel.appendChild(dropHint);
  panel.appendChild(list);

  // The pages of the drawing, each with the page of the same id in its saved section file.
  function pageItems(numbered) {
    return (ui.pages || []).map(function (page, index) {
      var id = page.getId();

      return {
        page: page,
        file: null,
        id: id,
        key: id,
        index: index,
        name: page.getName(),
        saved: numbered != null ? numbered.pagesById[id] || null : null
      };
    });
  }

  // The pages of another section file as its saved file holds them.
  function sectionItems(section) {
    return section.pages.map(function (page, index) {
      return {
        page: null,
        file: section.file,
        id: page.id,
        key: section.file + '\u0000' + (page.id != null ? page.id : '#' + index),
        index: index,
        name: page.name,
        saved: page
      };
    });
  }

  // The items of the pages of the drawing, split among the current sections of the numbering in
  // their order.  A drawing of one current section gives it every item.  In the editor of the main
  // file of a deck of slide files, each page goes to the section that the outline gives its id, or,
  // for a page that the outline lacks yet, to the section of the page before it, and never to a
  // section before that of the page before it, so that each section holds a run of the pages.
  function drawingItemsBySection(items, numbered) {
    var sections = numbered.currentSections;
    var parts = sections.map(function () {
      return [];
    });
    var at = 0;

    items.forEach(function (item) {
      var index = sections.indexOf(numbered.sectionsByPageId[item.id]);

      at = Math.max(at, index);
      parts[at].push(item);
    });

    return parts;
  }

  // Gives the entries their numbers.  A slide row of the drawing shows the number of its page in
  // the saved deck only when the page starts a slide there and the row lies on the longest run of
  // slide rows whose saved numbers rise in the order of the rows, so that a slide moved since the
  // save shows no number and the slides that it passed keep theirs.  A gray row keeps its number.
  function numberRows(all) {
    var numbered = all.filter(function (entry) {
      entry.number = null;

      return !entry.hidden && entry.level == 0 && entry.saved != null &&
        entry.saved.number != null && (entry.page == null || entry.saved.starts);
    });
    var rows = numbered.filter(function (entry) {
      return entry.page != null;
    });
    // The length of the longest rising run that ends at each row, and the row before it in the run.
    var runs = [];
    var previous = [];
    var end = -1;

    rows.forEach(function (entry, index) {
      runs[index] = 1;
      previous[index] = -1;

      for (var before = 0; before < index; before++) {
        if (rows[before].saved.number < entry.saved.number && runs[before] + 1 > runs[index]) {
          runs[index] = runs[before] + 1;
          previous[index] = before;
        }
      }

      if (end < 0 || runs[index] > runs[end]) {
        end = index;
      }
    });

    for (var at = end; at >= 0; at = previous[at]) {
      rows[at].number = rows[at].saved.number;
    }

    numbered.forEach(function (entry) {
      if (entry.page == null) {
        entry.number = entry.saved.number;
      }
    });
  }

  // The groups of rows of the list, each with its section, or none without an outline, and its
  // entries.  The section of the drawing holds its pages as the drawing holds them, and the other
  // sections their saved pages.  numberDeck of slide-name-rules.js numbers these pages as the
  // build does, so a slide whose steps run on from the section before continues there, and a step
  // shows its place among the steps of its slide.  Each entry holds the page of the drawing, or
  // null for a page of another section file, with that file, the id, the name, the numbered page
  // of the saved deck, its slide, its level and the key under which the triangle of its slide
  // keeps its state, and a slide holds its shown steps and every row indented under it, which the
  // triangle hides.  A hidden page between two steps of one slide sits among the steps, as the
  // build counts it, and so does a hidden page of the slide name of the row before it, so the pages
  // of a hidden slide after its first one and a hidden last step are indented as steps.  The pages
  // of a hidden slide have no shown slide above them, so no triangle hides them.
  function rowGroups(numbered) {
    var current = pageItems(numbered);
    var parts = numbered != null && numbered.currentSection != null ?
      drawingItemsBySection(current, numbered) : null;
    var groups = parts != null ?
      numbered.sections.map(function (section) {
        return {
          section: section,
          items: section.current ? parts[numbered.currentSections.indexOf(section)] : sectionItems(section)
        };
      }) : [{section: null, items: current}];
    var live = rules.numberDeck(groups.map(function (group) {
      return {
        name: group.section != null ? group.section.name : '',
        pages: group.items.map(function (item) {
          return {id: item.id, name: item.name || ''};
        })
      };
    }));
    var all = [];
    var slide = null;

    groups.forEach(function (group, groupIndex) {
      group.entries = group.items.map(function (item, index) {
        var numberedPage = live.sections[groupIndex].pages[index];
        var entry = {
          slideName: numberedPage.slideName,
          page: item.page,
          file: item.file,
          id: item.id,
          key: item.key,
          index: item.index,
          name: item.name || '',
          hidden: numberedPage.hidden,
          title: rules.titleOf(numberedPage.slideName),
          stepIndex: numberedPage.stepIndex,
          saved: item.saved,
          slide: null,
          steps: [],
          indented: [],
          level: 0
        };

        if (!entry.hidden) {
          if (numberedPage.starts || slide == null) {
            slide = entry;
          } else {
            entry.level = 1;
            slide.steps.push(entry);
            slide.indented.push(entry);
          }

          entry.slide = slide;
        }

        all.push(entry);

        return entry;
      });
    });

    numberRows(all);

    all.forEach(function (entry, index) {
      var before = (index > 0) ? all[index - 1] : null;

      // A hidden page of the slide name of the row before it, such as the second page of a hidden
      // slide or a hidden last step, is a step of the same slide.
      if (entry.hidden && before != null && before.file == entry.file &&
          before.slideName == entry.slideName) {
        entry.slide = before.slide;
        entry.level = 1;
      } else if (entry.hidden) {
        for (var next = index + 1; next < all.length; next++) {
          if (!all[next].hidden) {
            if (all[next].level == 1) {
              entry.slide = all[next].slide;
              entry.level = 1;
            }

            break;
          }
        }
      }

      if (entry.hidden && entry.level == 1 && entry.slide != null) {
        entry.slide.indented.push(entry);
      }
    });

    return groups;
  }

  function isCollapsed(entry) {
    return entry.level == 1 && entry.slide != null && collapsed[entry.slide.key] == true;
  }

  function fileName(file) {
    return String(file).split('/').pop();
  }

  function updateHeader() {
    var numbered = numbering();

    header.innerHTML = '';
    header.removeAttribute('title');

    if (numbered == null) {
      return;
    }

    var lines = [];
    var titles = [];

    if (numbered.problem != null) {
      lines.push('⚠ No slide numbers: ' + numbered.problem);
    }

    if (numbered.outOfForm.length > 0) {
      lines.push('⚠ ' + numbered.outOfForm.map(fileName).join(', ') +
        (numbered.outOfForm.length == 1 ? ' is' : ' are') + ' not in the form that the editor ' +
        'writes, so the first edit of a slide writes that slide in that form. ' +
        'DrawSlidesCode: Normalize Section Files writes the form.');
      titles = titles.concat(numbered.outOfForm);
    }

    lines.forEach(function (line) {
      var item = document.createElement('div');

      mxUtils.write(item, line);
      header.appendChild(item);
    });

    if (titles.length > 0) {
      header.setAttribute('title', titles.join('\n'));
    }
  }

  // The key of the preview of the entry: the id of a page of the drawing, and for a page of another
  // section file the key of its row, which holds the file.
  function previewKey(entry) {
    return entry.page != null ? entry.id : 'file:' + entry.key;
  }

  function showPreview(entry) {
    var row = entry.page != null ? rowsById[entry.id] : otherRowsByKey[entry.key];
    var known = previews[previewKey(entry)];

    if (row == null || row.preview == null || known == null || known.url == null) {
      return;
    }

    var image = row.preview.firstChild;

    if (image == null) {
      image = document.createElement('img');
      image.setAttribute('alt', '');
      image.setAttribute('draggable', 'false');
      row.preview.appendChild(image);
    }

    if (image.getAttribute('src') != known.url) {
      image.setAttribute('src', known.url);
    }
  }

  function createRow(entry) {
    var row = document.createElement('div');
    var toggle = document.createElement('span');
    var number = document.createElement('span');
    var body = document.createElement('div');
    var saved = entry.saved;
    var isOther = entry.page == null;
    // A page of another section file without an id cannot be asked for, so its row shows its title.
    var hasPreview = !isOther || entry.id != null;

    row.className = 'slide-nav-row';
    row.setAttribute('role', 'option');
    row.setAttribute('data-key', entry.key);

    if (entry.id != null) {
      row.setAttribute('data-page-id', entry.id);
    }

    if (isOther) {
      row.classList.add('slide-nav-other');
      row.setAttribute('data-file', entry.file);
      row.setAttribute('title', entry.name + '\nIn ' + fileName(entry.file) +
        '. A click opens the file at this slide.');
    } else {
      row.setAttribute('title', entry.name + (numbering() != null && saved == null ?
        '\nNot in the outline of the deck yet' : ''));

      if (moves != null) {
        row.setAttribute('draggable', 'true');
      }
    }
    toggle.className = 'slide-nav-toggle';
    number.className = 'slide-nav-number';
    body.className = 'slide-nav-body';
    row.appendChild(toggle);
    row.appendChild(number);
    row.appendChild(body);

    if (entry.level == 1) {
      row.classList.add('slide-nav-step');
    }

    if (entry.hidden) {
      row.classList.add('slide-nav-hidden');

      var hiddenTitle = document.createElement('div');

      var hiddenName = document.createElement('span');
      var hiddenSuffix = document.createElement('span');

      hiddenTitle.className = 'slide-nav-title';
      hiddenName.className = 'slide-nav-hidden-name';
      hiddenSuffix.className = 'slide-nav-hidden-suffix';
      mxUtils.write(hiddenName, entry.title);
      mxUtils.write(hiddenSuffix, ' (hidden)');
      hiddenTitle.appendChild(hiddenName);
      hiddenTitle.appendChild(hiddenSuffix);

      if (hasPreview) {
        var hiddenPreview = document.createElement('div');

        hiddenPreview.className = 'slide-nav-preview';
        body.appendChild(hiddenPreview);
        row.preview = hiddenPreview;
      }

      body.appendChild(hiddenTitle);
    } else {
      if (entry.level == 1) {
        mxUtils.write(number, 'step ' + entry.stepIndex);
      } else if (entry.number != null) {
        mxUtils.write(number, String(entry.number));
      }

      if (entry.level == 0 && entry.indented.length > 0) {
        toggle.className += ' slide-nav-collapse';
        toggle.setAttribute('role', 'button');
        toggle.setAttribute('title', collapsed[entry.key] ? 'Show the steps' : 'Hide the steps');
        mxUtils.write(toggle, collapsed[entry.key] ? '▸' : '▾');
        toggle.addEventListener('click', function (evt) {
          collapsed[entry.key] = !collapsed[entry.key];
          renderRows();
          evt.stopPropagation();
        });
      }

      var title = document.createElement('div');

      title.className = 'slide-nav-title';
      mxUtils.write(title, entry.title);

      if (hasPreview) {
        var preview = document.createElement('div');

        preview.className = 'slide-nav-preview';
        body.appendChild(preview);
        row.preview = preview;
      }

      body.appendChild(title);
    }

    row.addEventListener('click', function (evt) {
      if (isOther) {
        openSlide(entry);
      } else if (evt.shiftKey) {
        selectRange(entry);
      } else if (evt.ctrlKey || evt.metaKey) {
        toggleSelected(entry);
      } else {
        selectOnly(entry);
      }
    });

    return row;
  }

  // Asks the extension to open the section file of the row at its page.
  function openSlide(entry) {
    if (window.opener != null) {
      window.opener.postMessage(JSON.stringify({event: 'drawSlidesCodeOpenSlide', file: entry.file,
        pageId: entry.id, pageName: entry.name}), '*');
    }
  }

  var observer = (typeof IntersectionObserver == 'function') ? new IntersectionObserver(function (records) {
    records.forEach(function (record) {
      var isOther = record.target.classList.contains('slide-nav-other');
      var seen = isOther ? otherInView : inView;
      var id = record.target.getAttribute(isOther ? 'data-key' : 'data-page-id');

      if (record.isIntersecting) {
        seen[id] = true;
      } else {
        delete seen[id];
      }
    });
    schedulePreviews(0);
  }, {root: list, rootMargin: '200px 0px'}) : null;

  // Appends the heading of the section of the group, which names its file, or, in a deck of slide
  // files, the files of the groups of its section.  The heading of a section of the drawing keeps
  // the index of the first page of the section, the gap of a drop on the heading.
  function appendSection(section, files, gap) {
    var item = document.createElement('div');

    item.className = 'slide-nav-section' + (section.current ? '' : ' slide-nav-other');
    item.setAttribute('title', files.join('\n'));

    if (section.current) {
      item.setAttribute('data-gap', String(gap));
    }

    mxUtils.write(item, section.number + ' ' + section.title);
    list.appendChild(item);
  }

  // Whether two groups of rows belong to one section, as the slide files of one section of a deck
  // of slide files do.
  function isSameSection(group, other) {
    return group.section != null && other != null && other.section != null &&
      group.section.number == other.section.number && group.section.name == other.section.name;
  }

  function appendRows(rowEntries) {
    rowEntries.forEach(function (entry) {
      if (isCollapsed(entry)) {
        return;
      }

      var row = createRow(entry);

      list.appendChild(row);
      entriesByKey[entry.key] = entry;

      if (entry.page == null) {
        if (entry.id != null && row.preview != null) {
          otherRowsByKey[entry.key] = row;
          showPreview(entry);

          if (observer != null) {
            observer.observe(row);
          } else {
            otherInView[entry.key] = true;
          }
        }

        return;
      }

      rowsById[entry.id] = row;
      showPreview(entry);

      if (observer != null && row.preview != null) {
        observer.observe(row);
      } else if (row.preview != null) {
        inView[entry.id] = true;
      }
    });
  }

  // Builds the rows again from the pages and the numbering, and keeps the scroll position.  The
  // section of the drawing shows its pages as the drawing holds them, and the other sections show
  // their saved pages around it.  During a drag the rows stay, and they are built once it ends.
  function renderRows() {
    if (drag != null) {
      isRenderDeferred = true;

      return;
    }

    var numbered = numbering();
    var scrollTop = list.scrollTop;
    var groups = rowGroups(numbered);

    entries = [];
    rowsById = {};
    entriesByKey = {};
    inView = {};
    otherEntries = [];
    otherRowsByKey = {};
    otherInView = {};

    if (observer != null) {
      observer.disconnect();
    }

    list.innerHTML = '';
    groups.forEach(function (group, index) {
      if (group.section != null && !isSameSection(group, groups[index - 1])) {
        var files = [];

        for (var next = index; next < groups.length && isSameSection(groups[next], group); next++) {
          files.push(groups[next].section.file);
        }

        appendSection(group.section, files, entries.length);
      }

      if (group.section == null || group.section.current) {
        entries = entries.concat(group.entries);
      } else {
        otherEntries = otherEntries.concat(group.entries);
      }

      appendRows(group.entries);
    });

    list.scrollTop = scrollTop;
    updateHeader();
    markCurrent(false);
    schedulePreviews(0);
    closeLostRowMenu();
  }

  function currentEntry() {
    for (var index = 0; index < entries.length; index++) {
      if (entries[index].page == ui.currentPage) {
        return entries[index];
      }
    }

    return null;
  }

  // The page id of the row that shows the entry: its own row, or the row of its slide while its
  // steps are collapsed, or null.
  function rowIdOf(entry) {
    if (entry == null) {
      return null;
    }

    if (rowsById[entry.id] != null) {
      return entry.id;
    }

    return entry.slide != null && rowsById[entry.slide.id] != null ? entry.slide.id : null;
  }

  // Keeps the selected rows that still show, and selects the row of the current page alone when the
  // selection does not hold it, such as after a click on a page tab or a deletion.
  function settleSelection() {
    var currentId = rowIdOf(currentEntry());

    selectedIds = selectedIds.filter(function (id, index) {
      return rowsById[id] != null && selectedIds.indexOf(id) == index;
    });

    if (currentId != null && selectedIds.indexOf(currentId) < 0) {
      selectedIds = [currentId];
    }

    if (selectedIds.indexOf(anchorId) < 0) {
      anchorId = currentId;
    }
  }

  // The page ids of the selected rows in the order of the list, the row given first, for the drag
  // and the menu of that row.
  function selectionFrom(id) {
    var ids = entries.filter(function (entry) {
      return selectedIds.indexOf(entry.id) >= 0 && entry.id != id;
    }).map(function (entry) {
      return entry.id;
    });

    return [id].concat(ids);
  }

  // Whether the row of the page id belongs to a selection of several rows.
  function isInSelection(id) {
    return selectedIds.length > 1 && selectedIds.indexOf(id) >= 0;
  }

  // Frames the row of the current page, or the row of its slide while its steps are collapsed,
  // tints the rows of a selection of several rows, and scrolls the list to the current row.
  function markCurrent(scroll) {
    var entry = currentEntry();

    settleSelection();
    Object.keys(rowsById).forEach(function (id) {
      var isSelected = selectedIds.indexOf(id) >= 0;

      rowsById[id].classList.remove('slide-nav-current');
      rowsById[id].classList.toggle('slide-nav-selected', isSelected && selectedIds.length > 1);
      rowsById[id].setAttribute('aria-selected', String(isSelected));
    });

    var row = rowsById[rowIdOf(entry)];

    if (row == null) {
      return;
    }

    row.classList.add('slide-nav-current');

    if (scroll) {
      var top = row.offsetTop;
      var bottom = top + row.offsetHeight;

      if (top < list.scrollTop) {
        list.scrollTop = Math.max(0, top - 4);
      } else if (bottom > list.scrollTop + list.clientHeight) {
        list.scrollTop = bottom - list.clientHeight + 4;
      }
    }
  }

  function selectEntry(entry) {
    if (entry.page != ui.currentPage && (ui.pages || []).indexOf(entry.page) >= 0) {
      ui.selectPage(entry.page);
    }
  }

  // Selects the row of the entry alone and its page, as a click without a key does.
  function selectOnly(entry) {
    selectedIds = [entry.id];
    anchorId = entry.id;
    selectEntry(entry);
    markCurrent(false);
  }

  // Adds the row of the entry to the selection and selects its page, or takes it out of a selection
  // of several rows and selects the page of the row selected last, as a click with Ctrl or Cmd does.
  function toggleSelected(entry) {
    var index = selectedIds.indexOf(entry.id);

    if (index < 0) {
      selectedIds.push(entry.id);
      anchorId = entry.id;
      selectEntry(entry);
    } else if (selectedIds.length > 1) {
      selectedIds.splice(index, 1);
      anchorId = selectedIds[selectedIds.length - 1];

      if (rowIdOf(currentEntry()) == entry.id) {
        selectEntry(entryById(anchorId));
      }
    }

    markCurrent(false);
  }

  // Selects the rows shown from the row of the anchor to the row of the entry, and the page of the
  // entry, as a click with Shift does.  Without an anchor among the rows shown, the row of the entry
  // alone is selected.
  function selectRange(entry) {
    var shown = entries.filter(function (each) {
      return rowsById[each.id] != null;
    });
    var from = shown.findIndex(function (each) {
      return each.id == anchorId;
    });
    var to = shown.indexOf(entry);

    if (from < 0 || to < 0) {
      selectOnly(entry);

      return;
    }

    selectedIds = shown.slice(Math.min(from, to), Math.max(from, to) + 1).map(function (each) {
      return each.id;
    });
    selectEntry(entry);
    markCurrent(false);
  }

  // Selects the page that the extension asked for, once the drawing has loaded its file: the page
  // of the id, or else the first page of the name.  The list then scrolls to its row.
  function selectPending() {
    if (pendingSelection == null || !isLoaded) {
      return;
    }

    var target = pendingSelection;
    var pages = ui.pages || [];
    var page = (typeof target.pageId == 'string') ? ui.getPageById(target.pageId) : null;

    pendingSelection = null;

    for (var index = 0; page == null && index < pages.length; index++) {
      if (pages[index].getName() == target.pageName) {
        page = pages[index];
      }
    }

    if (page != null) {
      selectEntry({page: page});
      markCurrent(true);
    }
  }

  if (typeof onDrawSlidesCodeAction == 'function') {
    onDrawSlidesCodeAction('drawSlidesCodeSelectPage', function (data) {
      pendingSelection = {pageId: data.pageId, pageName: data.pageName};
      selectPending();
    });
  }

  list.addEventListener('keydown', function (evt) {
    if (moves != null && (evt.key == 'ContextMenu' || (evt.key == 'F10' && evt.shiftKey))) {
      // The default of the key would send a contextmenu event at the list.
      evt.preventDefault();
      evt.stopPropagation();
      openCurrentMenu(evt);

      return;
    }

    if (evt.key != 'ArrowUp' && evt.key != 'ArrowDown') {
      return;
    }

    stepRow(evt.key == 'ArrowUp', evt.shiftKey);
    evt.preventDefault();
    evt.stopPropagation();
  });

  // Selects the row above or below the current row and its page, or extends the selection by it.
  // While the list holds no row of the drawing, the key selects the page before or after.
  function stepRow(up, extend) {
    var shown = entries.filter(function (entry) {
      return rowsById[entry.id] != null;
    });
    var current = currentEntry();
    var index = shown.indexOf(current);

    if (index < 0 && current != null && current.slide != null) {
      index = shown.indexOf(current.slide);
    }

    if (shown.length == 0) {
      var pageIndex = (ui.pages || []).indexOf(ui.currentPage);

      if (pageIndex >= 0 && ui.pages[pageIndex + (up ? -1 : 1)] != null) {
        ui.selectNextPage(!up);
      }

      return;
    }

    var next = shown[index + (up ? -1 : 1)];

    if (next != null && extend) {
      selectRange(next);
    } else if (next != null) {
      selectOnly(next);
    }
  }

  // The keys up and down on the canvas without a selected cell step through the rows as in the
  // list, where the editor would scroll the page.  The key handler of the editor takes only the
  // keys of the canvas, and none while a label is edited.
  if (ui.keyHandler != null) {
    var getKeyFunction = ui.keyHandler.getFunction;

    ui.keyHandler.getFunction = function (evt) {
      if ((evt.keyCode == 38 || evt.keyCode == 40) && graph.isEnabled() &&
        graph.isSelectionEmpty() && !graph.isEditing() && !mxEvent.isShiftDown(evt) &&
        !mxEvent.isControlDown(evt) && !mxEvent.isAltDown(evt) && !mxEvent.isMetaDown(evt)) {
        var up = evt.keyCode == 38;

        return function () {
          stepRow(up, false);
        };
      }

      return getKeyFunction.apply(this, arguments);
    };
  }

  // The pages of the drawing, as their ids and names, to notice a page added, removed, renamed or
  // moved.
  function signature() {
    return (ui.pages || []).map(function (page) {
      return page.getId() + '\u0000' + page.getName();
    }).join('\u0001');
  }

  // A drag moves the pages of a row of the drawing to a gap among the rows of the drawing.

  // The deck in the form that slideMoves() takes: the sections of the outline with the pages of the
  // drawing in its section, or one section of the pages of the drawing without an outline or with
  // an outline that holds a problem.  The current sections of the editor of the main file of a deck
  // of slide files give one section of the pages of the drawing, in the place of the first of them.
  function currentDeck() {
    var numbered = numbering();
    var pages = (ui.pages || []).map(function (page) {
      return {id: page.getId(), name: page.getName() || ''};
    });
    var section = numbered != null && numbered.problem == null ? numbered.currentSection : null;

    if (section == null) {
      return {sections: [{name: '', file: null, pages: pages}], current: 0, plain: true, links: []};
    }

    var sections = [];
    var current = -1;

    numbered.sections.forEach(function (each) {
      if (each.current && current >= 0) {
        return;
      }

      if (each.current) {
        current = sections.length;
      }

      sections.push({
        name: each.name,
        file: each.file,
        pages: each.current ? pages : each.pages.map(function (page) {
          return {id: page.id, name: page.name || ''};
        })
      });
    });

    return {sections: sections, current: current, plain: false, links: []};
  }

  function entryById(id) {
    for (var index = 0; index < entries.length; index++) {
      if (entries[index].id == id) {
        return entries[index];
      }
    }

    return null;
  }

  // The entry of the row of the drawing that holds the element, or null.
  function drawingEntryOf(element) {
    var row = element != null && element.closest != null ? element.closest('.slide-nav-row') : null;
    var id = row != null ? row.getAttribute('data-page-id') : null;

    return id != null && rowsById[id] == row ? entryById(id) : null;
  }

  // The index of the last page of the drawing that the row shows: the last page in the drawing of
  // the rows indented under a slide whose steps are hidden, and otherwise the page of the row.
  function lastIndexOfRow(entry) {
    var last = entry.index;

    if (entry.level == 0 && collapsed[entry.key]) {
      entry.indented.forEach(function (step) {
        if (step.page != null) {
          last = Math.max(last, step.index);
        }
      });
    }

    return last;
  }

  // The gap of the drawing at the height of the pointer, as the index of the page before which a
  // drop puts the pages, with the height of its line in the list, or null where nothing drops.
  // Over a row of the drawing, the upper half gives the gap above the row and the lower half the
  // gap below its last page.  The heading of a section of the drawing gives the gap before the
  // first page of the section, and the space below a row counts as its lower half.
  function gapAt(clientY) {
    var element = null;
    var isLower = true;

    for (var child = list.firstElementChild; child != null; child = child.nextElementSibling) {
      if (child.classList.contains('slide-nav-drop-line')) {
        continue;
      }

      var rect = child.getBoundingClientRect();

      if (clientY >= rect.top && clientY < rect.bottom) {
        element = child;
        isLower = clientY >= (rect.top + rect.bottom) / 2;
        break;
      } else if (rect.bottom <= clientY) {
        element = child;
      }
    }

    if (element == null) {
      return null;
    }

    if (element.classList.contains('slide-nav-section')) {
      return element.classList.contains('slide-nav-other') ? null :
        {gap: Number(element.getAttribute('data-gap')) || 0, y: element.offsetTop + element.offsetHeight};
    }

    var entry = drawingEntryOf(element);

    if (entry == null) {
      return null;
    }

    if (isLower) {
      return {gap: lastIndexOfRow(entry) + 1, y: element.offsetTop + element.offsetHeight + 1};
    }

    return {gap: entry.index, y: element.offsetTop - 1};
  }

  // The place of slideMoves() at the pointer of the event, with the height of its line, or null.
  function placeAtPointer(evt) {
    var found = gapAt(evt.clientY);

    if (found == null) {
      return null;
    }

    var isLeft = evt.clientX - list.getBoundingClientRect().left < list.clientWidth / 2;
    var side = isLeft ? 'left' : 'right';
    var key = found.gap + side;

    if (!(key in drag.places)) {
      drag.places[key] = drag.ids.length > 1 ? moves.placeAtRows(drag.deck, drag.ids, found.gap, side) :
        moves.placeAt(drag.deck, drag.id, found.gap, side);
    }

    return drag.places[key] != null ? {place: drag.places[key], y: found.y} : null;
  }

  var dropLine = document.createElement('div');
  var dropLabel = document.createElement('span');

  dropLine.className = 'slide-nav-drop-line';
  dropLabel.className = 'slide-nav-drop-label';
  dropLine.appendChild(dropLabel);

  // The rows that a step place outlines.
  var targetRows = [];
  // The room at the top of the list that the bar of the two halves takes while a drag runs.
  var barRoom = 0;
  // The space between the line of a place and its label, and between the bar and a label below it.
  var LABEL_GAP = 4;

  // Shows the line of the place, indented as a step for a step place, with its label at the end of
  // the line away from the pointer, lights the half of the place in the bar and in the list, and
  // outlines the rows of the slide that a step place joins; or hides all of it for null.
  function showDropLine(found, evt) {
    targetRows.forEach(function (row) {
      row.classList.remove('slide-nav-drop-target');
    });
    targetRows = [];
    list.classList.remove('slide-nav-drop-slide', 'slide-nav-drop-step');
    hintSlide.classList.remove('slide-nav-hint-on');
    hintStep.classList.remove('slide-nav-hint-on');

    if (found == null) {
      if (dropLine.parentNode != null) {
        dropLine.parentNode.removeChild(dropLine);
      }

      return;
    }

    var isStep = found.place.level == 'step';
    var isPointerLeft = evt != null &&
      evt.clientX - list.getBoundingClientRect().left < list.clientWidth / 2;

    dropLine.style.top = found.y + 'px';
    dropLine.style.left = (isStep ? 24 : 4) + 'px';
    dropLabel.textContent = found.place.label;
    dropLabel.style.left = isPointerLeft ? '' : '6px';
    dropLabel.style.right = isPointerLeft ? '0' : '';

    if (dropLine.parentNode != list) {
      list.appendChild(dropLine);
    }

    // A label above a line near the top of the list would sit under the bar, so it goes below the
    // line there.  The label first takes its place above the line, so that the check measures the
    // height of its text at every dragover, and a label below the line has no bottom, which would
    // squeeze it into the height of the line.
    dropLabel.style.top = '';
    dropLabel.style.bottom = LABEL_GAP + 'px';

    var isNearBar = found.y - list.scrollTop - dropLabel.offsetHeight - 2 * LABEL_GAP < barRoom;

    if (isNearBar) {
      dropLabel.style.top = (2 * LABEL_GAP) + 'px';
      dropLabel.style.bottom = 'auto';
    }
    list.classList.add(isStep ? 'slide-nav-drop-step' : 'slide-nav-drop-slide');
    (isStep ? hintStep : hintSlide).classList.add('slide-nav-hint-on');
    (found.place.slideIds || []).forEach(function (id) {
      var row = rowsById[id];

      if (row != null) {
        row.classList.add('slide-nav-drop-target');
        targetRows.push(row);
      }
    });
  }

  function scrollNearEdge(clientY) {
    var rect = list.getBoundingClientRect();

    if (clientY < rect.top + barRoom + SCROLL_EDGE) {
      list.scrollTop -= SCROLL_STEP;
    } else if (clientY > rect.bottom - SCROLL_EDGE) {
      list.scrollTop += SCROLL_STEP;
    }
  }

  // Keeps the events of a drag of a row away from every other part of the page, such as the canvas
  // and the file drop of draw.io and the webview of VS Code, so that nothing outside the list takes
  // the drop.
  function stopOutsideList(evt) {
    if (list.contains(evt.target)) {
      return;
    }

    evt.stopPropagation();

    if (evt.dataTransfer != null) {
      evt.dataTransfer.dropEffect = 'none';
    }

    if (evt.type == 'drop') {
      evt.preventDefault();
    }

    showDropLine(null);
  }

  var OUTSIDE_EVENTS = ['dragenter', 'dragover', 'drop'];

  // Gives the bar of the two halves room at the top of the list while a drag runs, so that the bar
  // covers neither the first heading nor the place before the first row, or takes the room back.
  // A list scrolled away from its top scrolls by the room as well, so that its rows stay where they
  // are under the pointer.  The rows of a list at its top move down by the room.
  function giveBarRoom(isOn) {
    var scrollTop = list.scrollTop;
    var room = isOn ? dropHint.offsetHeight : 0;
    var change = room - barRoom;

    if (change == 0) {
      return;
    }

    barRoom = room;
    list.style.paddingTop = isOn ? (room + LIST_PADDING_TOP) + 'px' : '';

    if (scrollTop > 0) {
      list.scrollTop = Math.max(0, scrollTop + change);
    }
  }

  function endDrag() {
    if (drag == null) {
      return;
    }

    drag.row.removeEventListener('dragend', endDrag);
    drag.rows.forEach(function (row) {
      row.classList.remove('slide-nav-dragged');
    });
    OUTSIDE_EVENTS.forEach(function (name) {
      document.removeEventListener(name, stopOutsideList, true);
    });
    list.classList.remove('slide-nav-dragging');
    panel.classList.remove('slide-nav-drag-on');
    showDropLine(null);
    giveBarRoom(false);
    drag = null;

    if (isRenderDeferred) {
      isRenderDeferred = false;
      renderRows();
    }
  }

  // A new page that copies the page of the drawing that the copy of a change names, with a new id
  // in place of the id of the page, and without the cells read from its node yet.
  function pageCopy(copy) {
    var source = ui.getPageById(copy.copyOf);

    if (source == null) {
      return null;
    }

    var node = detachedPage(source).node;

    node.removeAttribute('id');

    return new DiagramPage(node);
  }

  // The copy of a page with its cells read from its node, after each link of the node to a page
  // that copyIds names leads to the copy of that page, as replacePageLinks of page-links.js leads
  // it.
  function readCopy(page, copyIds) {
    var xml = mxUtils.getXml(page.node);
    var linked = typeof replacePageLinks == 'function' ? replacePageLinks(xml, function (id) {
      return copyIds[id];
    }) : xml;

    return ui.updatePageRoot(linked == xml ? page :
      new DiagramPage(mxUtils.parseXml(linked).documentElement));
  }

  // Runs the moves, the removals, the copies and the renames of a change of slideMoves() as one
  // edit, after a quiet switch to the page that the change shows, so that the undo and the redo of
  // the edit show that page.  newPage makes the page of each copy, and copies a page of the drawing
  // by default.  A link of a copy to a page that the change also copies leads to the copy of that
  // page.  The copies go in from the last, each at its index less the copies before it, so that the
  // first copy, which a change shows, is the current page when the edit ends.
  function applyChange(change, newPage) {
    var model = graph.getModel();
    var shown = change.select != null && change.select.id != null ?
      ui.getPageById(change.select.id) : null;
    var makePage = newPage || pageCopy;

    if (graph.isEditing()) {
      graph.stopEditing(false);
    }

    if (shown != null && shown != ui.currentPage) {
      ui.selectPage(shown, true);
    }

    model.beginUpdate();

    try {
      change.moves.forEach(function (move) {
        ui.movePages(move.start, move.end, move.index);
      });
      change.removals.forEach(function (id) {
        var page = ui.getPageById(id);

        if (page != null) {
          ui.removePage(page);
        }
      });

      var made = change.copies.map(function (copy) {
        return makePage(copy);
      });
      var copyIds = {};

      change.copies.forEach(function (copy, index) {
        if (copy.copyOf != null && made[index] != null) {
          copyIds[copy.copyOf] = made[index].getId();
        }
      });

      for (var index = change.copies.length - 1; index >= 0; index--) {
        var copy = change.copies[index];
        var page = made[index];

        if (page != null) {
          if (copy.copyOf != null) {
            page = readCopy(page, copyIds);
          }

          page.setName(copy.name);
          ui.insertPage(page, copy.index - index);
        }
      }

      change.renames.forEach(function (rename) {
        var page = ui.getPageById(rename.id);

        if (page != null) {
          model.execute(new RenamePage(ui, page, rename.name));
        }
      });
    } finally {
      model.endUpdate();
    }

    markCurrent(true);
  }

  var CHANGED_PAGES = 'The slides of the drawing changed in the meantime, so nothing changed.';

  // Runs the change that compute gives for the deck of now, once the pages of the drawing still
  // have the signature expected.  A change with a warning that asks waits for the dialog of its
  // warnings, whose button of the label given runs the change, computed again.  The options may
  // give readDeck, which reads the deck in place of currentDeck, and newPage, which makes the page
  // of each copy of the change.
  function runChange(compute, expected, label, options) {
    var readDeck = (options || {}).readDeck || currentDeck;
    var newPage = (options || {}).newPage;

    if (signature() != expected) {
      ui.alert(CHANGED_PAGES);

      return;
    }

    var change = compute(readDeck());

    if (change == null) {
      return;
    }

    if (!change.asks) {
      applyChange(change, newPage);

      return;
    }

    var proceed = function () {
      if (signature() != expected) {
        ui.alert(CHANGED_PAGES);

        return;
      }

      var again = compute(readDeck());

      if (again != null) {
        applyChange(again, newPage);
      }
    };
    var cancel = function () {};

    // Escape closes the dialog through its last function alone.
    ui.confirm(change.warnings.map(function (warning) {
      return warning.text;
    }).join(' '), proceed, cancel, label, 'Cancel', true, cancel);
  }

  // Asks a slide name in a dialog of the title, with the name given as its default and a button of
  // the label, and calls done with the name.  The dialog stays open while the name is empty or
  // while gives, when given, returns false for the name.
  function askSlideName(title, label, defaultName, done, gives, warning) {
    var dialog = new FilenameDialog(ui, defaultName, label, function (name) {
      done(name.trim());
    }, title, function (name) {
      return name.trim().length > 0 && (gives == null || gives(name.trim()));
    });
    var width = 340;
    var height = 80;

    // A warning above the field says what the change reaches beyond the row, and the dialog grows by
    // its height, measured in a hidden dialog of the same width, so a long slide name that wraps the
    // warning keeps the field and the buttons inside the dialog.
    if (warning != null) {
      var note = document.createElement('div');
      note.className = 'slide-nav-dialog-warning';
      note.style.cssText = 'padding:3px 3px 8px 3px;white-space:normal;line-height:1.4;' +
        'overflow-wrap:anywhere;';
      mxUtils.write(note, warning);

      var measure = ui.createDiv('geDialog');
      measure.style.cssText += 'visibility:hidden;left:-10000px;top:0;width:' + (width + 48) + 'px;';
      measure.appendChild(note);
      document.body.appendChild(measure);
      height += note.offsetHeight;
      document.body.removeChild(measure);
      dialog.container.insertBefore(note, dialog.container.firstChild);
    }

    ui.showDialog(dialog.container, width, height, true, true);
    dialog.init();
  }

  // The changes that ask a slide name first, each with the title of its dialog, the name that the
  // dialog starts with, the change of the name, and whether the dialog stays open while the name
  // gives no change.  Rename slide asks the new name of the slide, where the name of the slide is a
  // choice to change nothing, and Split into a new slide here asks the name of the new slide.
  var NAMED_CHANGES = {
    renameSlide: {
      title: 'New name of the slide',
      initial: function (deck, block) {
        return block.slideName;
      },
      warning: function (deck, block) {
        return block.kind == 'step' ? 'This renames the main slide "' + block.slideName +
          '" and all its steps.' : null;
      },
      run: function (deck, id, name) {
        return moves.renameSlide(deck, id, name);
      },
      checksName: false
    },
    splitSlide: {
      title: 'Name of the new slide',
      initial: function (deck, block) {
        return moves.newSlideName(deck, block.slideName);
      },
      run: function (deck, id, name) {
        return moves.splitSlide(deck, id, name);
      },
      checksName: true
    }
  };

  // Asks the slide name of the named change in a dialog with a button of the label, and runs its
  // change with the name.
  function runNamedChange(named, id, expected, label) {
    var deck = currentDeck();
    var block = moves.blockOf(deck, id);

    if (block == null || signature() != expected) {
      ui.alert(CHANGED_PAGES);

      return;
    }

    askSlideName(named.title, label, named.initial(deck, block), function (name) {
      runChange(function (deckNow) {
        return named.run(deckNow, id, name);
      }, expected, label);
    }, named.checksName ? function (name) {
      return named.run(currentDeck(), id, name) != null;
    } : null, (named.warning != null) ? named.warning(deck, block) : null);
  }

  // The drop of the rows of the page ids at the place of placeAtRows, after the dialog of the name of
  // the new slide of the selected steps when the place asks for one.  One row drops through dropRow.
  function dropSelectedRows(ids, place, expected) {
    if (ids.length == 1) {
      dropRow(ids[0], place, expected);

      return;
    }

    var run = function (deck, name) {
      return moves.dropRows(deck, ids, place, name);
    };

    if (!place.needsName) {
      runChange(function (deck) {
        return run(deck, null);
      }, expected, 'Move');

      return;
    }

    var deck = currentDeck();
    var step = moves.rowBlocks(deck, ids).filter(function (block) {
      return block.kind == 'step';
    })[0];

    if (step == null || signature() != expected) {
      ui.alert(CHANGED_PAGES);

      return;
    }

    askSlideName(NAMED_CHANGES.splitSlide.title, 'Move', moves.newSlideName(deck, step.slideName),
      function (name) {
        runChange(function (deckNow) {
          return run(deckNow, name);
        }, expected, 'Move');
      }, function (name) {
        return run(currentDeck(), name) != null;
      }, 'The selected steps become one new slide of this name.');
  }

  // The drop of the row of the page at the place, after the dialog of the name of a new slide when
  // the place asks for one.
  function dropRow(id, place, expected) {
    var run = function (deck, pageId, name) {
      return moves.drop(deck, pageId, place, name);
    };

    if (!place.needsName) {
      runChange(function (deck) {
        return run(deck, id, null);
      }, expected, 'Move');

      return;
    }

    runNamedChange({title: NAMED_CHANGES.splitSlide.title, initial: NAMED_CHANGES.splitSlide.initial,
      run: run, checksName: true}, id, expected, 'Move');
  }

  if (moves != null) {
    // The pane of the shapes cancels each mousedown in it, which keeps the browser from starting a
    // drag, so a press in the list stays in the list.  The pane still cancels the selection of
    // text, through selectstart.
    list.addEventListener('mousedown', function (evt) {
      evt.stopPropagation();
    });

    list.addEventListener('dragstart', function (evt) {
      var entry = drawingEntryOf(evt.target);

      if (entry == null || evt.target != rowsById[entry.id] || !graph.isEnabled()) {
        evt.preventDefault();

        return;
      }

      evt.stopPropagation();
      evt.dataTransfer.effectAllowed = 'move';
      evt.dataTransfer.setData(DRAG_TYPE, entry.id);

      // A row of a selection of several rows drags the selected rows, and another row drags itself.
      var ids = isInSelection(entry.id) ? selectionFrom(entry.id) : [entry.id];

      drag = {id: entry.id, ids: ids, row: evt.target, rows: ids.map(function (id) {
        return rowsById[id];
      }).filter(Boolean), signature: signature(), deck: currentDeck(), places: {}};
      // The row gets the end of the drag even after a drop has taken it out of the list.
      drag.row.addEventListener('dragend', endDrag);
      drag.rows.forEach(function (row) {
        row.classList.add('slide-nav-dragged');
      });
      OUTSIDE_EVENTS.forEach(function (name) {
        document.addEventListener(name, stopOutsideList, true);
      });
      list.classList.add('slide-nav-dragging');
      dropHint.style.top = list.offsetTop + 'px';
      panel.classList.add('slide-nav-drag-on');

      // The room for the bar changes the layout of the list once the browser has started the drag
      // with the picture of the row, at the next frame or at the first dragover, because a change
      // of the layout in dragstart can disturb the drag in Chromium.
      var started = drag;

      requestAnimationFrame(function () {
        if (drag == started) {
          giveBarRoom(true);
        }
      });
    });

    list.addEventListener('dragenter', function (evt) {
      if (drag != null) {
        evt.stopPropagation();
        evt.preventDefault();
      }
    });

    list.addEventListener('dragover', function (evt) {
      if (drag == null) {
        return;
      }

      evt.stopPropagation();
      giveBarRoom(true);
      scrollNearEdge(evt.clientY);

      var found = placeAtPointer(evt);

      showDropLine(found, evt);

      if (found != null) {
        evt.preventDefault();
        evt.dataTransfer.dropEffect = 'move';
      } else {
        evt.dataTransfer.dropEffect = 'none';
      }
    });

    list.addEventListener('drop', function (evt) {
      if (drag == null) {
        return;
      }

      evt.stopPropagation();
      evt.preventDefault();

      var found = placeAtPointer(evt);
      var dropped = drag;

      endDrag();

      if (found != null) {
        dropSelectedRows(dropped.ids, found.place, dropped.signature);
      }
    });
  }

  // A right click on a row, or a key of the menu, opens the menu of the operations on its slide,
  // its step or its page.

  // The items of draw.io that act on the current page alone, in the submenu Slide tab, each under a
  // label that calls the page a slide tab.
  var PAGE_ITEMS = [
    {key: 'renamePage', label: 'Rename…'},
    {key: 'duplicatePage', label: 'Duplicate'},
    {key: 'removePage', label: 'Remove'}
  ];

  // The ids of the pages that the text links to, each once, as pageLinkTargets of page-links.js
  // reads them, or none without that script.
  function linkTargets(text) {
    return typeof pageLinkTargets == 'function' ? pageLinkTargets(text) : [];
  }

  // The deck of currentDeck() with its links: the links of the cells and the labels of each page
  // of the drawing, read from the text of the page, and the links of the saved pages of the other
  // section files that the deck shows, which the outline gives as linkedPages.
  function linkedDeck() {
    var deck = currentDeck();
    var numbered = numbering();
    var links = [];

    (ui.pages || []).forEach(function (page) {
      linkTargets(mxUtils.getXml(detachedPage(page).node)).forEach(function (target) {
        links.push({target: target, page: page.getName(), file: null, pageId: page.getId()});
      });
    });

    if (!deck.plain) {
      numbered.outline.sections.forEach(function (section) {
        if (section.file == numbered.outline.currentFile) {
          return;
        }

        section.pages.forEach(function (page) {
          if (rules.isHidden(page.name)) {
            return;
          }

          (page.linkedPages || []).forEach(function (target) {
            links.push({target: target, page: page.name, file: section.file, pageId: page.id});
          });
        });
      });
    }

    deck.links = links;

    return deck;
  }

  // The items of a row of the drawing by the kind of its row, each with its label, the function of
  // slideMoves() that gives its change, or the key of NAMED_CHANGES of an item that asks a slide
  // name first, the label of the button of its dialogs, whether it renames pages, and whether it
  // removes or hides pages, so that its warnings name the links.  A hidden row that the list does
  // not indent is a hidden slide, and one that it indents is a hidden step, of a slide or of a
  // hidden slide.
  var CHANGE_ITEMS = {
    slide: [
      {label: 'Duplicate slide', change: 'duplicateSlide', button: 'Duplicate'},
      {label: 'Rename slide…', named: 'renameSlide', button: 'Rename', renames: true},
      {label: 'Hide slide', change: 'hideSlide', button: 'Hide', renames: true, linked: true},
      {label: 'Move up', change: 'moveSlideUp', button: 'Move'},
      {label: 'Move down', change: 'moveSlideDown', button: 'Move'},
      {label: 'Make steps of the slide before', change: 'makeStepsOfSlideBefore', button: 'Move',
        renames: true},
      {label: 'Delete slide', change: 'deleteSlide', button: 'Delete', linked: true}
    ],
    step: [
      {label: 'Duplicate step', change: 'duplicateStep', button: 'Duplicate', renames: true},
      {label: 'Rename slide…', named: 'renameSlide', button: 'Rename', renames: true},
      {label: 'Move step up', change: 'moveStepUp', button: 'Move', renames: true},
      {label: 'Move step down', change: 'moveStepDown', button: 'Move', renames: true},
      {label: 'Split into a new slide here…', named: 'splitSlide', button: 'Split', renames: true},
      {label: 'Hide step', change: 'hideStep', button: 'Hide', renames: true, linked: true},
      {label: 'Delete step', change: 'deleteStep', button: 'Delete', linked: true}
    ],
    hidden: [
      {label: 'Show slide', change: 'showPage', button: 'Show', renames: true},
      {label: 'Duplicate hidden slide', change: 'duplicatePage', button: 'Duplicate'},
      {label: 'Delete hidden slide', change: 'deletePage', button: 'Delete'}
    ],
    hiddenStep: [
      {label: 'Show step', change: 'showPage', button: 'Show', renames: true},
      {label: 'Duplicate hidden step', change: 'duplicatePage', button: 'Duplicate'},
      {label: 'Delete hidden step', change: 'deletePage', button: 'Delete'}
    ]
  };

  // The items of the menu of a row of a selection of several rows, each with its label, the function
  // of slideMoves() that gives its change for the page ids of the selected rows, the label of the
  // button of its dialogs, whether it renames pages, and whether it removes or hides pages.
  var SELECTION_ITEMS = [
    {label: 'Duplicate selected rows', change: 'duplicateRows', button: 'Duplicate', renames: false},
    {label: 'Hide selected rows', change: 'hideRows', button: 'Hide', renames: true, linked: true},
    {label: 'Show selected rows', change: 'showRows', button: 'Show', renames: true},
    {label: 'Delete selected rows', change: 'deleteRows', button: 'Delete', linked: true}
  ];

  // Fills the menu of a row of a selection of several rows, of the page ids given, with the items
  // that act on every selected row.  An item is disabled where it gives no change.
  function fillSelectionMenu(menu, ids, expected) {
    var deck = currentDeck();
    var isEnabled = graph.isEnabled();

    menu.addItem(ids.length + ' rows selected', null, null, null, null, false);
    menu.addSeparator();
    SELECTION_ITEMS.forEach(function (item) {
      if (item.renames && deck.plain) {
        return;
      }

      menu.addItem(item.label, null, function () {
        runChange(function (deckNow) {
          return moves[item.change](deckNow, ids);
        }, expected, item.button, {readDeck: item.linked ? linkedDeck : currentDeck});
      }, null, null, isEnabled && moves[item.change](deck, ids) != null);
    });
  }

  // Adds the submenu Insert slide after, whose layouts of the templates insert-slide.plugin.js
  // lists, and whose items insert a copy of the layout after the last step of the slide.
  function addInsertSlideMenu(menu, id, expected, isEnabled) {
    var label = 'Insert slide after';

    if (!isEnabled || typeof drawSlidesCodeAddSlideMenu != 'function') {
      menu.addItem(label, null, null, null, null, false);

      return;
    }

    drawSlidesCodeAddSlideMenu(menu, null, label, function (layoutName, newPage) {
      runChange(function (deck) {
        return moves.insertSlide(deck, id, layoutName);
      }, expected, 'Insert', {newPage: newPage});
    });
  }

  // Fills the menu of the row of the entry with the items of the kind of its row.  expected is the
  // signature of the pages when the menu opened, which the items check before they change a page.
  function fillMenu(menu, entry, expected) {
    if (entry.page == null) {
      menu.addItem('Open at this slide', null, function () {
        openSlide(entry);
      });

      return;
    }

    var deck = currentDeck();
    var block = moves.blockOf(deck, entry.id);

    if (block == null) {
      return;
    }

    var isEnabled = graph.isEnabled();

    if (block.kind == 'slide') {
      addInsertSlideMenu(menu, entry.id, expected, isEnabled);
    }

    // A hidden row that the list indents is a hidden step of the slide above it.
    var kind = (block.kind == 'hidden' && block.indented) ? 'hiddenStep' : block.kind;

    CHANGE_ITEMS[kind].forEach(function (item) {
      if (item.renames && deck.plain) {
        return;
      }

      if (item.named != null) {
        var named = NAMED_CHANGES[item.named];

        menu.addItem(item.label, null, function () {
          runNamedChange(named, entry.id, expected, item.button);
        }, null, null, isEnabled &&
          named.run(deck, entry.id, moves.newSlideName(deck, block.slideName)) != null);

        return;
      }

      menu.addItem(item.label, null, function () {
        runChange(function (deckNow) {
          return moves[item.change](deckNow, entry.id);
        }, expected, item.button, {readDeck: item.linked ? linkedDeck : currentDeck});
      }, null, null, isEnabled && moves[item.change](deck, entry.id) != null);
    });

    if (block.kind == 'slide' && entry.indented.length > 0) {
      menu.addSeparator();
      menu.addItem(collapsed[entry.key] ? 'Expand steps' : 'Collapse steps', null, function () {
        collapsed[entry.key] = !collapsed[entry.key];
        renderRows();
      });
    }

    menu.addSeparator();
    var pageMenu = menu.addItem('Slide tab', null, null, null, null, isEnabled);

    PAGE_ITEMS.forEach(function (item) {
      ui.menus.addMenuItem(menu, item.key, pageMenu, null, null, item.label);
    });
  }

  // The menu of a row that shows, as {menu, key, close}, or null.
  var rowMenu = null;

  // Whether the node lies in a menu or a submenu of draw.io.
  function isInMenu(node) {
    return node != null && node.closest != null && node.closest('.mxPopupMenu') != null;
  }

  // Opens the menu of the row of the entry, at the pointer of a click or at the row for a key, as
  // draw.io opens the menu of a page tab, and closes it as the menus of the systems close: at a
  // press anywhere outside it, at Escape, when the focus leaves the window, such as at a click in
  // another part of VS Code or in another application, when the window changes size, at a turn of
  // the wheel outside it, and when its row leaves the list.  The press is seen before
  // any element can stop it.  The menu opens two pixels off the pointer, so that the pointer rests
  // on no item and a small move opens no submenu.  Escape gives the focus back to the list,
  // because an operation may build the rows again.
  function openMenu(entry, row, evt) {
    var expected = signature();
    // A row of a selection of several rows opens the menu of the selection.
    var ids = entry.page != null && isInSelection(entry.id) ? selectionFrom(entry.id) : null;
    var menu = new mxPopupMenu(function (popup) {
      if (ids != null) {
        fillSelectionMenu(popup, ids, expected);
      } else {
        fillMenu(popup, entry, expected);
      }
    });
    var removers = [];

    function listen(target, name, handler, capture) {
      target.addEventListener(name, handler, capture);
      removers.push(function () {
        target.removeEventListener(name, handler, capture);
      });
    }

    function close() {
      if (ui.currentMenu == menu) {
        ui.hideCurrentMenu();
      } else {
        menu.hideMenu();
      }
    }

    function closeOutside(event) {
      if (!isInMenu(event.target)) {
        close();
      }
    }

    menu.smartSeparators = true;
    menu.showDisabled = true;
    menu.autoExpand = true;
    menu.hideMenu = function () {
      removers.forEach(function (remove) {
        remove();
      });
      removers = [];

      if (rowMenu != null && rowMenu.menu == menu) {
        rowMenu = null;
      }

      mxPopupMenu.prototype.hideMenu.apply(menu, arguments);

      if (ui.currentMenu == menu) {
        ui.resetCurrentMenu();
      }

      menu.destroy();
    };
    ui.hideCurrentMenu();

    if (rowMenu != null) {
      rowMenu.close();
    }

    ui.popupTabMenu(menu, row, evt);

    if (!menu.isMenuShowing()) {
      menu.destroy();

      return;
    }

    if (evt.type == 'contextmenu') {
      menu.div.style.left = (parseFloat(menu.div.style.left) + 2) + 'px';
      menu.div.style.top = (parseFloat(menu.div.style.top) + 2) + 'px';
    }

    menu.returnFocus = list;
    ui.setCurrentMenu(menu, list);
    rowMenu = {menu: menu, key: entry.key, close: close};
    listen(window, 'pointerdown', closeOutside, true);
    listen(window, 'mousedown', closeOutside, true);
    listen(window, 'wheel', closeOutside, true);
    listen(window, 'blur', close, false);
    listen(window, 'resize', close, false);
    // A scroll of the list by the user comes with a turn of the wheel or a press on the scroll bar,
    // which close the menu.  The list scrolls by itself to the row of the page that a right click
    // selects, which keeps the menu.
  }

  // Closes the menu of a row whose row has left the list after the rows were built again.
  function closeLostRowMenu() {
    if (rowMenu != null && entriesByKey[rowMenu.key] == null) {
      rowMenu.close();
    }
  }

  // Opens the menu of the row of the current page, or of the row of its slide while its steps are
  // hidden, for a key.
  function openCurrentMenu(evt) {
    var entry = currentEntry();

    if (entry != null && rowsById[entry.id] == null && entry.slide != null) {
      entry = entry.slide;
    }

    if (entry != null && rowsById[entry.id] != null) {
      selectEntry(entry);
      openMenu(entry, rowsById[entry.id], evt);
    }
  }

  if (moves != null) {
    // The default of a right click anywhere in the list would open the menu of the webview of VS
    // Code, so the panel prevents it, and a row opens its own menu.
    panel.addEventListener('contextmenu', function (evt) {
      var row = evt.target != null && evt.target.closest != null ?
        evt.target.closest('.slide-nav-row') : null;
      var entry = row != null ? entriesByKey[row.getAttribute('data-key')] : null;

      evt.preventDefault();

      if (entry == null) {
        return;
      }

      if (entry.page != null && isInSelection(entry.id)) {
        selectEntry(entry);
      } else if (entry.page != null) {
        selectOnly(entry);
      }

      openMenu(entry, row, evt);
    });
  }

  // The previews draw detached copies of the pages when the editor is idle.

  function isShown() {
    return panel.offsetWidth > 0 && panel.offsetHeight > 0;
  }

  function hash(text) {
    var value = 5381;

    for (var index = 0; index < text.length; index++) {
      value = ((value << 5) + value + text.charCodeAt(index)) | 0;
    }

    return (value >>> 0).toString(36) + ':' + text.length;
  }

  // A copy of the page that belongs to no drawing, with the model as the drawing holds it now.
  function detachedPage(page) {
    if (page != ui.currentPage && !(page.root != null && page.isNodeStale())) {
      return new DiagramPage(page.node.cloneNode(true));
    }

    var doc = mxUtils.createXmlDocument();
    var diagram = doc.createElement('diagram');
    var model;

    if (page == ui.currentPage) {
      model = ui.editor.getGraphXml(true);
    } else {
      // As draw.io encodes a page that was edited as the current page.
      model = new mxCodec(doc).encode(new mxGraphModel(page.root));

      if (page.viewState != null) {
        graph.saveViewState(page.viewState, model);
      }
    }

    // Draw.io keeps attributes of a page, such as alt and viewBox, on its <diagram>.
    Array.prototype.forEach.call(page.node.attributes, function (attribute) {
      diagram.setAttribute(attribute.name, attribute.value);
    });
    diagram.setAttribute('id', page.getId());
    diagram.appendChild(model.ownerDocument == doc ? model : doc.importNode(model, true));

    return new DiagramPage(diagram);
  }

  // The temporary graph of the page of the copy, as createPageGraph of draw.io draws it, with the
  // hooks of the slide plugins, which read the id of the page, applied before the graph takes the
  // cells, so that the page is drawn once and with the hooks.  createPageGraph creates the graph of
  // the page first, and then the graph of a background page of the file, which stays without the
  // hooks, as in the editor.  createPageGraph finds the background page by its id among the pages
  // of the drawing, so the preview of a page of another section file draws the background page of
  // that id in the drawing, or none.
  function previewGraph(copy, entry) {
    var createTemporaryGraph = ui.createTemporaryGraph;
    var isHooked = false;

    ui.createTemporaryGraph = function () {
      var temporary = createTemporaryGraph.apply(this, arguments);

      if (!isHooked && typeof applySlideGraphHooks == 'function') {
        isHooked = true;
        applySlideGraphHooks(temporary, entry.id, entry.page == null ? entry.file : null);
      }

      return temporary;
    };

    try {
      return ui.createPageGraph(copy, entry.index);
    } finally {
      ui.createTemporaryGraph = createTemporaryGraph;
    }
  }

  // The SVG of the page of the temporary graph of previewGraph, at the size of its page.
  function pageSvg(graphOfPage) {
    var background = graphOfPage.background;

    if (background == null || background == mxConstants.NONE) {
      background = '#ffffff';
    }

    var svg = graphOfPage.getSvg(background, 1, 0, true, null, true, null, null, null, false, false,
      'light', 'page');
    var listStyles = (window.drawSlidesCodeSettings || {}).listStyles;

    if (listStyles != null && typeof listMarkerCss == 'function') {
      var defs = svg.getElementsByTagName('defs')[0];
      var style = svg.ownerDocument.createElementNS(mxConstants.NS_SVG, 'style');

      style.appendChild(svg.ownerDocument.createTextNode(listMarkerCss(listStyles)));

      if (defs != null) {
        defs.appendChild(style);
      } else {
        svg.insertBefore(style, svg.firstChild);
      }
    }

    return svg;
  }

  // The address of the folder of the deck, under which deck-pictures.plugin.js gives the pictures
  // their addresses, or null.
  function deckPrefix() {
    var folders = window.mediaPluginDeckFolders || [];

    return (folders.length > 0 && typeof deckFileAddress == 'function') ?
      deckFileAddress(folders[0], '') : null;
  }

  // The picture of the address as a data URI of a PNG of the size, or null when it does not load in
  // 10 seconds or cannot be read.  The picture keeps its own proportions, which the SVG fits into
  // its box as before.
  function smallPicture(address, width, height, done) {
    var key = address + '\u0000' + width + 'x' + height;
    var known = smallPictures.get(key);

    if (known != null) {
      // The picture used last is the one kept longest.
      smallPictures.delete(key);
      smallPictures.set(key, known);
      done(known);

      return;
    }

    var image = new Image();
    var isSettled = false;
    var settle = function (url) {
      if (!isSettled) {
        isSettled = true;
        window.clearTimeout(timer);
        image.onload = image.onerror = null;

        if (url != null) {
          smallPictures.set(key, url);

          if (smallPictures.size > SMALL_PICTURES_KEPT) {
            smallPictures.delete(smallPictures.keys().next().value);
          }
        }

        done(url);
      }
    };
    var timer = window.setTimeout(function () {
      settle(null);
    }, 10000);

    image.crossOrigin = 'anonymous';
    image.onload = function () {
      try {
        var natural = {width: image.naturalWidth || width, height: image.naturalHeight || height};
        var factor = Math.min(1, Math.max(width / natural.width, height / natural.height));
        var canvas = document.createElement('canvas');

        canvas.width = Math.max(1, Math.round(natural.width * factor));
        canvas.height = Math.max(1, Math.round(natural.height * factor));
        canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
        settle(canvas.toDataURL('image/png'));
      } catch (error) {
        settle(null);
      }
    };
    image.onerror = function () {
      settle(null);
    };
    image.src = address;
  }

  // Writes each picture of the deck into the SVG as a data URI at the size that the preview shows
  // it, and calls done.  convertImages of draw.io would load a picture of the deck through the proxy
  // of draw.io, which the webview of VS Code lacks, because the pictures have another origin than
  // the page there, and it would keep every picture at its full size.  A picture that fails keeps its
  // address, and the preview shows it blank.
  function shrinkDeckPictures(svg, done) {
    var prefix = deckPrefix();
    var images = Array.prototype.slice.call(svg.getElementsByTagName('image'));
    var scale = PREVIEW_WIDTH / (parseFloat(svg.getAttribute('width')) || PREVIEW_WIDTH);
    // A little more than the pixels of the preview, so that a picture stays sharp.
    var detail = 1.5 * scale;
    var next = function () {
      var image = images.shift();

      if (image == null) {
        done(svg);

        return;
      }

      var address = image.getAttribute('xlink:href') || image.getAttribute('href');
      var width = Math.ceil((parseFloat(image.getAttribute('width')) || 0) * detail);
      var height = Math.ceil((parseFloat(image.getAttribute('height')) || 0) * detail);

      if (prefix == null || address == null || address.substring(0, prefix.length) != prefix ||
          width < 1 || height < 1) {
        next();

        return;
      }

      smallPicture(address, width, height, function (url) {
        if (url != null) {
          image.removeAttribute('href');
          image.setAttributeNS(mxConstants.NS_XLINK, 'xlink:href', url);
        }

        next();
      });
    };

    next();
  }

  function rasterize(svg, done) {
    var width = parseFloat(svg.getAttribute('width')) || 1;
    var height = parseFloat(svg.getAttribute('height')) || 1;
    var image = new Image();

    image.onload = function () {
      try {
        var canvas = document.createElement('canvas');

        canvas.width = PREVIEW_WIDTH;
        canvas.height = Math.max(1, Math.round(height * PREVIEW_WIDTH / width));
        canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
        done(canvas.toDataURL('image/png'));
      } catch (error) {
        done(null);
      }
    };
    image.onerror = function () {
      done(null);
    };
    image.src = Editor.createSvgDataUri(mxUtils.getXml(svg));
  }

  // The labels of the slide number that the preview of the entry draws, as slide-numbers.plugin.js
  // gives them to a temporary graph.
  function previewLabels(entry) {
    var numbered = numbering();
    var saved = (entry.page == null) ? entry.saved : (numbered != null ? numbered.pagesById[entry.id] : null);

    return saved != null && saved.labels != null ? saved.labels.slide + '/' + saved.labels.slides : '';
  }

  // What the preview of a row of another section file shows, read from the outline alone: the
  // revision of the saved pages of its file, its id, the settings and its numbers, or null when the
  // outline gives the file no revision.
  function savedDigest(entry) {
    var numbered = numbering();
    var revision = null;

    (numbered != null ? numbered.sections : []).forEach(function (section) {
      if (section.file == entry.file && typeof section.revision == 'string') {
        revision = section.revision;
      }
    });

    return revision != null ?
      [revision, entry.id, settingsVersion, previewLabels(entry)].join('\u0000') : null;
  }

  // Keeps what the preview of a row of another section file shows, and drops its saved page, which
  // the list asks for again only when the outline gives the row another digest.  An outline or new
  // settings that came while the preview drew give another digest than the one at its start, and
  // leave the preview to be checked again, so that the list asks for the saved page of the new
  // outline.
  function settleOtherPreview(entry, key, savedAtStart) {
    if (entry.page == null) {
      var saved = savedDigest(entry);

      if (saved != savedAtStart) {
        unchecked[key] = true;

        return;
      }

      if (previews[key] != null) {
        previews[key].saved = saved;
      }

      delete otherPages[entry.key];
      delete otherAsked[entry.key];
    }
  }

  // Draws the preview of the entry when its page changed since its preview, and calls done.
  function drawPreview(entry, done) {
    var key = previewKey(entry);
    var copy = (entry.page != null) ? detachedPage(entry.page) :
      new DiagramPage(mxUtils.parseXml(otherPages[entry.key]).documentElement);
    var digest = hash(mxUtils.getXml(copy.node)) + ':' + settingsVersion + ':' + previewLabels(entry);
    var savedAtStart = (entry.page == null) ? savedDigest(entry) : null;
    var known = previews[key];

    delete unchecked[key];

    if (known != null && known.digest == digest) {
      settleOtherPreview(entry, key, savedAtStart);
      done();

      return;
    }

    // A new outline or new settings while the preview draws compare it again once it is drawn,
    // also when the list holds no preview of its page yet.
    drawingKey = key;

    var graphOfPage = previewGraph(copy, entry);
    var detach = function () {
      if (graphOfPage.container.parentNode != null) {
        graphOfPage.container.parentNode.removeChild(graphOfPage.container);
      }
    };

    if (graphOfPage.mathEnabled && !mathTried && typeof DrawioMathJax == 'undefined' &&
      typeof Editor.loadMath == 'function') {
      // MathJax loads once, and the preview is drawn after it.
      detach();
      mathTried = true;
      unchecked[key] = true;
      Editor.loadMath(done);

      return;
    }

    // A failure after the graph leaves the row without a preview, and the next preview follows.
    var isSettled = false;
    var fail = function (error) {
      if (!isSettled) {
        isSettled = true;
        previews[key] = {digest: null, url: null};
        console.error('slide-navigator.plugin.js: the preview of a page failed', error);
        done();
      }
    };

    // The SVG, whose formulas MathJax typesets, takes an idle task of its own after the graph, so
    // that an input waits for one part of a preview at most.  The graph holds a copy of the page,
    // and a change of the page meanwhile gives the next check another digest.
    inIdlePeriod(function () {
      var svg = null;

      try {
        svg = pageSvg(graphOfPage);
      } catch (error) {
        fail(error);

        return;
      } finally {
        detach();
      }

      var convert = function (shrunk) {
        try {
          ui.editor.convertImages(shrunk, function (converted) {
            try {
              rasterize(converted, function (url) {
                if (!isSettled) {
                  isSettled = true;
                  previews[key] = {digest: digest, url: url};
                  settleOtherPreview(entry, key, savedAtStart);
                  showPreview(entry);
                  done();
                }
              });
            } catch (error) {
              fail(error);
            }
          }, imageCache);
        } catch (error) {
          fail(error);
        }
      };

      try {
        shrinkDeckPictures(svg, convert);
      } catch (error) {
        fail(error);
      }
    });
  }

  // Runs the function in an idle period of 10 ms or more, which ends before the next frame.  An
  // idle period that ends within 10 ms, such as one just before a frame, leaves the function to a
  // later idle period, for 2 seconds at most, so that the previews still draw on a page that is
  // never idle for longer.  The 2 seconds start again only after an idle period of 10 ms or more,
  // so that such a page waits once and not before each part of each preview.
  function inIdlePeriod(run) {
    if (typeof window.requestIdleCallback != 'function') {
      window.setTimeout(run, 0);

      return;
    }

    window.requestIdleCallback(function (deadline) {
      if (deadline.timeRemaining() < 10) {
        deferredSince = (deferredSince != null) ? deferredSince : performance.now();

        // A callback asked for in an idle period runs in a later one.
        if (!deadline.didTimeout && performance.now() - deferredSince < 2000) {
          inIdlePeriod(run);

          return;
        }
      } else {
        deferredSince = null;
      }

      run();
    }, {timeout: 2000});
  }

  // The next row in view whose preview is missing or may be stale.  A row of another section file
  // waits for its saved page, which the list asks the extension for, the rows in view of each file
  // in one request.
  function nextEntry() {
    for (var index = 0; index < entries.length; index++) {
      var entry = entries[index];

      if (inView[entry.id] && rowsById[entry.id] != null && rowsById[entry.id].preview != null &&
        (previews[entry.id] == null || unchecked[entry.id])) {
        return entry;
      }
    }

    var asks = {};
    var found = null;

    otherEntries.forEach(function (other) {
      var key = previewKey(other);

      if (found != null || !otherInView[other.key] || otherRowsByKey[other.key] == null ||
        (previews[key] != null && !unchecked[key])) {
        return;
      }

      // A preview whose file, numbers and settings stay as at its drawing needs no saved page.
      if (previews[key] != null && previews[key].saved != null &&
          previews[key].saved == savedDigest(other)) {
        delete unchecked[key];

        return;
      }

      if (otherPages[other.key] != null) {
        found = other;
      } else if (!otherAsked[other.key]) {
        otherAsked[other.key] = true;
        (asks[other.file] = asks[other.file] || []).push(other.id);
      }
    });

    Object.keys(asks).forEach(function (file) {
      if (window.opener != null) {
        window.opener.postMessage(JSON.stringify({event: 'drawSlidesCodeSectionPages', file: file,
          pageIds: asks[file]}), '*');
      }
    });

    return found;
  }

  // The saved pages of another section file that the list asked for.  A page that the file no
  // longer holds stays without a preview until the next outline.
  if (typeof onDrawSlidesCodeAction == 'function') {
    onDrawSlidesCodeAction('drawSlidesCodeSectionPages', function (data) {
      (data.pages || []).forEach(function (sent) {
        if (sent != null && typeof sent.id == 'string' && typeof sent.diagram == 'string') {
          otherPages[data.file + '\u0000' + sent.id] = sent.diagram;
        }
      });
      schedulePreviews(0);
    });
  }

  function drawNextPreview() {
    if (isDrawing || !isShown()) {
      return;
    }

    var wait = lastChange + PAUSE - Date.now();

    if (wait > 0 || graph.isMouseDown) {
      schedulePreviews(Math.max(wait, 200));

      return;
    }

    var entry = nextEntry();

    if (entry == null) {
      return;
    }

    isDrawing = true;

    var finish = function () {
      isDrawing = false;
      drawingKey = null;
      schedulePreviews(0);
    };

    try {
      drawPreview(entry, finish);
    } catch (error) {
      previews[previewKey(entry)] = {digest: null, url: null};
      delete unchecked[previewKey(entry)];
      console.error('slide-navigator.plugin.js: the preview of a page failed', error);
      finish();
    }
  }

  function schedulePreviews(delay) {
    if (isScheduled) {
      return;
    }

    isScheduled = true;
    window.setTimeout(function () {
      inIdlePeriod(function () {
        isScheduled = false;
        drawNextPreview();
      });
    }, delay);
  }

  function checkEveryPreview() {
    Object.keys(previews).forEach(function (id) {
      unchecked[id] = true;
    });

    if (drawingKey != null) {
      unchecked[drawingKey] = true;
    }
  }

  // The list sits in the pane of the shapes or in a window of its own.

  function updateTabs() {
    if (tabs == null) {
      return;
    }

    ui.sidebarContainer.classList.toggle('slide-nav-shows-slides', showsSlides);
    tabs.slides.classList.toggle('geActiveFormatTitle', showsSlides);
    tabs.shapes.classList.toggle('geActiveFormatTitle', !showsSlides);
    tabs.slides.setAttribute('aria-selected', String(showsSlides));
    tabs.shapes.setAttribute('aria-selected', String(!showsSlides));

    if (showsSlides) {
      markCurrent(true);
      schedulePreviews(0);
    }
  }

  function createTab(label, isSlides) {
    var tab = document.createElement('div');
    var text = document.createElement('div');

    tab.className = 'geFormatTitle';
    tab.setAttribute('role', 'tab');
    tab.setAttribute('data-slide-nav-tab', isSlides ? 'slides' : 'shapes');
    tab.style.height = '100%';
    mxUtils.write(text, label);
    tab.appendChild(text);
    tab.addEventListener('click', function () {
      showsSlides = isSlides;
      updateTabs();
    });

    return tab;
  }

  var tabs = null;

  if (isWindowed) {
    var container = ui.diagramContainer.parentNode || document.body;
    var height = Math.max(200, Math.min(650, container.clientHeight - 70));
    var shapesDiv = (ui.sidebarWindow != null) ? ui.sidebarWindow.window.div : null;
    var left = (shapesDiv != null) ? parseInt(shapesDiv.style.left, 10) || 10 : 10;
    var top = (shapesDiv != null) ? parseInt(shapesDiv.style.top, 10) || 56 : 56;

    slidesWindow = new WrapperWindow(ui, 'Slides', left, top, WINDOW_WIDTH, height, function (content) {
      content.style.position = 'relative';
      content.style.width = '100%';
      content.style.height = '100%';
      content.appendChild(panel);
    });
    slidesWindow.window.addListener(mxEvent.SHOW, function () {
      slidesWindow.window.fit();
      markCurrent(true);
      schedulePreviews(0);
    });
    slidesWindow.window.minimumSize = new mxRectangle(0, 0, 120, 120);

    // The window of the shapes moves to the right of the list, where it does not hide it.
    if (shapesDiv != null) {
      ui.sidebarWindow.window.setLocation(left + WINDOW_WIDTH + 10, top);
    }
  } else {
    var strip = document.createElement('div');

    tabs = {slides: createTab('Slides', true), shapes: createTab('Shapes', false)};
    strip.className = 'geFormatTitleContainer slide-nav-tabs';
    strip.setAttribute('role', 'tablist');
    strip.setAttribute('title', '');
    strip.style.cssText = 'position:absolute;left:0;right:0;top:0;height:' + TAB_HEIGHT +
      'px;margin:0;padding:0;z-index:2;';
    strip.appendChild(tabs.slides);
    strip.appendChild(tabs.shapes);
    ui.sidebarContainer.classList.add('slide-nav-host');
    ui.sidebarContainer.appendChild(strip);
    ui.sidebarContainer.appendChild(panel);
    updateTabs();
  }

  function isListShown() {
    if (slidesWindow != null) {
      return slidesWindow.window.isVisible();
    }

    return showsSlides && ui.hsplitPosition > 0;
  }

  var toggleSlides = new Action('slides', function () {
    if (slidesWindow != null) {
      slidesWindow.window.setVisible(!slidesWindow.window.isVisible());
    } else if (isListShown()) {
      showsSlides = false;
      updateTabs();
    } else {
      if (ui.hsplitPosition == 0 && typeof ui.toggleShapesPanel == 'function') {
        ui.toggleShapesPanel(true);
      }

      showsSlides = true;
      updateTabs();
    }
  });

  toggleSlides.getTitle = function () {
    return 'Slides';
  };
  toggleSlides.setToggleAction(true);
  toggleSlides.setSelectedCallback(isListShown);
  ui.actions.put('toggleSlides', toggleSlides);

  // In the pane, the item Shapes of the menus and its shortcut choose the tab Shapes while the
  // list shows, hide the pane while the shapes show, as draw.io does, and show the pane with the
  // shapes while it is hidden.  The item is checked while the shapes show.
  var toggleShapes = ui.actions.get('toggleShapes');

  if (!isWindowed && toggleShapes != null && typeof ui.toggleShapesPanel == 'function') {
    var showShapes = toggleShapes.funct;

    toggleShapes.funct = function () {
      if (ui.hsplitPosition > 0 && !showsSlides) {
        return showShapes.apply(this, arguments);
      }

      showsSlides = false;
      updateTabs();

      if (ui.hsplitPosition == 0) {
        ui.toggleShapesPanel(true);
      }
    };
    toggleShapes.setSelectedCallback(function () {
      return ui.hsplitPosition > 0 && !showsSlides;
    });
  }

  // In the pane, the list stays shown in a narrow editor: draw.io hides the pane when the editor
  // narrows below a width, which the list skips while it shows, and the pane shows at the first
  // load when draw.io opened it hidden.
  var isResizing = false;

  if (!isWindowed && typeof ui.toggleShapesPanel == 'function') {
    var toggleShapesPanel = ui.toggleShapesPanel;
    var windowResized = ui.windowResized;

    ui.toggleShapesPanel = function (visible) {
      if (isResizing && !visible && showsSlides) {
        return;
      }

      return toggleShapesPanel.apply(this, arguments);
    };
    ui.windowResized = function () {
      isResizing = true;

      try {
        return windowResized.apply(this, arguments);
      } finally {
        isResizing = false;
      }
    };
  }

  // In a narrow editor, the menu bar of draw.io and the footer of the pane of the shapes are wider
  // than the editor, so a focus or a scroll into view in draw.io can scroll the page or the pane
  // sideways, which cuts off the left edge of the menus, the tabs and the list.  Neither is meant to
  // scroll sideways, so each goes back to its left edge at once.
  function keepLeftEdge(element) {
    if (element != null && element.scrollLeft != 0) {
      element.scrollLeft = 0;
    }
  }

  document.addEventListener('scroll', function (evt) {
    var target = evt.target;

    if (target == document) {
      keepLeftEdge(document.scrollingElement);
    } else if (target == document.body || target == ui.container || target == ui.sidebarContainer) {
      keepLeftEdge(target);
    }
  }, true);

  function showPaneAtStart() {
    if (!isWindowed && showsSlides && ui.hsplitPosition == 0 &&
      typeof ui.toggleShapesPanel == 'function') {
      ui.toggleShapesPanel(true, true);
    }
  }

  // Every menu that offers the item Shapes offers Slides after it.
  var addMenuItem = ui.menus.addMenuItem;

  ui.menus.addMenuItem = function (menu, key, parent) {
    var item = addMenuItem.apply(this, arguments);

    if (key == 'toggleShapes') {
      addMenuItem.call(this, menu, 'toggleSlides', parent);
    }

    return item;
  };

  // The list follows the pages, the numbering and the settings of the deck.

  addStyles();

  graph.getModel().addListener(mxEvent.CHANGE, function () {
    lastChange = Date.now();

    var current = signature();

    if (current != pageSignature) {
      pageSignature = current;
      renderRows();
    }
  });

  ui.editor.addListener('pageSelected', function () {
    if (shownPage != null) {
      unchecked[shownPage.getId()] = true;
    }

    shownPage = ui.currentPage;
    markCurrent(true);
    schedulePreviews(0);
  });

  // Builds the rows of a file that loaded or merged a change of its text.  The first load is no
  // edit of the user, so the previews start at once, and a later load or merge, which draw.io also
  // reports with embedLoaded and pagesPatched, counts as a change that the previews wait after.
  function reload() {
    lastChange = isLoaded ? Date.now() : 0;
    pageSignature = signature();
    shownPage = ui.currentPage;
    checkEveryPreview();
    renderRows();
    markCurrent(true);
  }

  ui.addListener('embedLoaded', function () {
    if (!isLoaded) {
      showPaneAtStart();
    }

    reload();
    isLoaded = true;
    selectPending();
  });
  ui.editor.addListener('pagesPatched', reload);

  // A list that was hidden, such as in the editor of a file that the extension has just revealed,
  // scrolls to the current page when it shows.
  if (typeof ResizeObserver == 'function') {
    var wasShown = false;

    new ResizeObserver(function () {
      var shown = list.clientHeight > 0;

      if (shown && !wasShown) {
        markCurrent(true);
      }

      wasShown = shown;
    }).observe(list);
  }

  // A new numbering keeps the place of a list that the user has scrolled, except the first, which
  // shows the current page.  The previews are compared again, because their numbers may change.
  if (typeof onDeckNumbering == 'function') {
    onDeckNumbering(function () {
      // A new outline drops the saved pages that the list holds, and the list asks again for a row
      // whose file holds pages of another revision or whose numbers changed.
      otherPages = {};
      otherAsked = {};
      checkEveryPreview();
      renderRows();
      markCurrent(!isNumbered);
      isNumbered = true;
    });
  }

  if (typeof onSlideSettingsChange == 'function') {
    onSlideSettingsChange(function () {
      settingsVersion++;
      checkEveryPreview();
      schedulePreviews(0);
    });
  }

  reload();
});
