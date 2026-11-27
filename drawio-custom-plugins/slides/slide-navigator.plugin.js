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
// titleOf of slide-name-rules.js reads from the page name, as the build names the slide.  The
// later steps of the slide are indented under it and shown, and the triangle before the slide
// collapses them.  The steps of a slide that runs on from the section file before sit under its
// row there, as the build numbers them.  A page whose name ends in -hide is a short gray row.  The
// section of the drawing heads its slides, a backup section included.  The numbers come from
// deckNumbering() of deck-numbering.js, the numbering of the deck as saved on disk, so a page that
// the saved section file lacks shows no number.  A drawing that receives no outline, such as a
// template, shows its rows alone, with neither numbers nor a section.  The header of the list
// warns while a section file of the deck has unsaved changes, because the numbers then leave
// those changes out, and while a section file is not in the form that the editor writes, because a
// click on one of its pages then changes the file.
//
// A click on a row selects its page, as a click on its page tab does, and the list follows the
// current page.  The keys up and down select the page of the row above or below while the list
// has the focus.
//
// The slides of the other section files of the deck show in gray, without previews, in the order
// of the sections, as the outline gives them from the files saved on disk.  A click on such a row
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
// without asking, after graph-hooks.js, slide-name-rules.js, deck-numbering.js and
// slide-numbers.plugin.js.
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
  // The time after the last change of the drawing before a preview is drawn.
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
  var imageCache = {};
  var settingsVersion = 0;
  var lastChange = 0;
  var isDrawing = false;
  var isScheduled = false;
  var mathTried = false;
  // Whether the drawing has loaded its file, after which a page can be selected by its id.
  var isLoaded = false;
  // The page that the extension asked to select before the drawing loaded its file.
  var pendingSelection = null;
  // Whether a numbering has arrived, after the first of which the list keeps its scroll position.
  var isNumbered = false;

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
      '.slide-nav-list { position: relative; flex: 1 1 auto; overflow-x: hidden; overflow-y: auto; padding: 4px 0 8px; outline: none; }',
      '.slide-nav-section { font-weight: 600; padding: 6px 8px 4px; overflow: hidden; text-overflow: ellipsis;' +
        ' white-space: nowrap; }',
      '.slide-nav-row { display: flex; align-items: flex-start; margin: 1px 4px; padding: 3px 6px 3px 0;' +
        ' border: 2px solid transparent; border-radius: 4px; cursor: pointer; user-select: none; }',
      '.slide-nav-row:hover { background-color: light-dark(var(--highlight-color), var(--dark-highlight-color)); }',
      '.slide-nav-row.slide-nav-current { border-color: var(--slide-nav-current); }',
      '.slide-nav-step { margin-left: 20px; }',
      '.slide-nav-toggle { flex: none; width: 14px; text-align: center; color: gray; }',
      '.slide-nav-number { flex: none; width: 24px; padding-right: 4px; text-align: right; }',
      '.slide-nav-step .slide-nav-number { width: 36px; color: gray; font-size: 11px; }',
      '.slide-nav-body { flex: 1 1 auto; min-width: 0; }',
      '.slide-nav-preview { display: block; width: 100%; aspect-ratio: ' + ratio + '; background-color: #ffffff;' +
        ' border: 1px solid light-dark(var(--border-color), var(--dark-border-color)); box-sizing: border-box; }',
      '.slide-nav-preview > img { display: block; width: 100%; height: 100%; }',
      '.slide-nav-title { padding-top: 2px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
      '.slide-nav-hidden { align-items: center; height: 20px; padding-top: 0; padding-bottom: 0; color: gray;' +
        ' font-size: 11px; }',
      '.slide-nav-hidden .slide-nav-body { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
      '.slide-nav-other { color: gray; }',
      '.slide-nav-row.slide-nav-other { align-items: center; }',
      '.slide-nav-other .slide-nav-title { padding-top: 0; }'
    ].join('\n');
    document.head.appendChild(style);
  }

  var panel = document.createElement('div');
  var header = document.createElement('div');
  var list = document.createElement('div');

  panel.className = 'slide-nav';
  panel.style.padding = '0';
  // An empty title keeps the tooltip of the pane of the shapes off the list.
  panel.setAttribute('title', '');
  panel.style.setProperty('--slide-nav-current', mxConstants.VERTEX_SELECTION_COLOR || '#00a8ff');
  header.className = 'slide-nav-header';
  list.className = 'slide-nav-list';
  list.setAttribute('tabindex', '0');
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', 'Slides');
  panel.appendChild(header);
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

  // The groups of rows of the list, each with its section, or none without an outline, and its
  // entries.  The section of the drawing holds its pages as the drawing holds them, and the other
  // sections their saved pages.  numberDeck of slide-name-rules.js numbers these pages as the
  // build does, so a slide whose steps run on from the section before continues there, and a step
  // shows its place among the steps of its slide.  Each entry holds the page of the drawing, or
  // null for a page of another section file, with that file, the id, the name, the numbered page
  // of the saved deck, its slide, its level and the key under which the triangle of its slide
  // keeps its state.  A hidden page between two steps of one slide sits among the steps, as the
  // build counts it.
  function rowGroups(numbered) {
    var current = pageItems(numbered);
    var groups = (numbered != null && numbered.currentSection != null) ?
      numbered.sections.map(function (section) {
        return {section: section, items: section.current ? current : sectionItems(section)};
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
          level: 0
        };

        if (!entry.hidden) {
          if (numberedPage.starts || slide == null) {
            slide = entry;
          } else {
            entry.level = 1;
            slide.steps.push(entry);
          }

          entry.slide = slide;
        }

        all.push(entry);

        return entry;
      });
    });

    all.forEach(function (entry, index) {
      if (entry.hidden) {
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
    } else if (numbered.unsaved.length > 0) {
      lines.push('⚠ Unsaved changes in ' + numbered.unsaved.map(fileName).join(', ') +
        '. The numbers count the saved section files.');
      titles = titles.concat(numbered.unsaved);
    }

    if (numbered.outOfForm.length > 0) {
      lines.push('⚠ ' + numbered.outOfForm.map(fileName).join(', ') +
        (numbered.outOfForm.length == 1 ? ' is' : ' are') + ' not in the form that the editor ' +
        'writes, so a click on a page changes the file. DrawSlidesCode: Normalize Section Files ' +
        'writes the form.');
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

  function showPreview(entry) {
    var row = rowsById[entry.id];
    var known = previews[entry.id];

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

    row.className = 'slide-nav-row';
    row.setAttribute('role', 'option');

    if (entry.id != null) {
      row.setAttribute('data-page-id', entry.id);
    }

    if (isOther) {
      row.classList.add('slide-nav-other');
      row.setAttribute('data-file', entry.file);
      row.setAttribute('title', entry.name + '\nIn ' + fileName(entry.file) +
        ', as saved. A click opens the file at this page.');
    } else {
      row.setAttribute('title', entry.name + (numbering() != null && saved == null ?
        '\nNot in the saved section file' : ''));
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
      mxUtils.write(body, entry.title + ' (hidden)');
    } else {
      if (entry.level == 1) {
        mxUtils.write(number, 'step ' + entry.stepIndex);
      } else if (saved != null && saved.number != null) {
        mxUtils.write(number, String(saved.number));
      }

      if (entry.level == 0 && entry.steps.length > 0) {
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

      if (!isOther) {
        var preview = document.createElement('div');

        preview.className = 'slide-nav-preview';
        body.appendChild(preview);
        row.preview = preview;
      }

      body.appendChild(title);
    }

    row.addEventListener('click', function () {
      if (isOther) {
        openSlide(entry);
      } else {
        selectEntry(entry);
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
      var id = record.target.getAttribute('data-page-id');

      if (record.isIntersecting) {
        inView[id] = true;
      } else {
        delete inView[id];
      }
    });
    schedulePreviews(0);
  }, {root: list, rootMargin: '200px 0px'}) : null;

  function appendSection(section, unsaved) {
    var item = document.createElement('div');

    item.className = 'slide-nav-section' + (section.current ? '' : ' slide-nav-other');
    item.setAttribute('title', section.file + (unsaved.indexOf(section.file) >= 0 ?
      '\nHas unsaved changes. The rows show the saved file.' : ''));
    mxUtils.write(item, section.number + ' ' + section.title);
    list.appendChild(item);
  }

  function appendRows(rowEntries) {
    rowEntries.forEach(function (entry) {
      if (isCollapsed(entry)) {
        return;
      }

      var row = createRow(entry);

      list.appendChild(row);

      if (entry.page == null) {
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
  // their saved pages around it.
  function renderRows() {
    var numbered = numbering();
    var scrollTop = list.scrollTop;
    var groups = rowGroups(numbered);

    entries = [];
    rowsById = {};
    inView = {};

    if (observer != null) {
      observer.disconnect();
    }

    list.innerHTML = '';
    groups.forEach(function (group) {
      if (group.section == null || group.section.current) {
        entries = group.entries;
      }

      if (group.section != null) {
        appendSection(group.section, numbered.unsaved);
      }

      appendRows(group.entries);
    });

    list.scrollTop = scrollTop;
    updateHeader();
    markCurrent(false);
    schedulePreviews(0);
  }

  function currentEntry() {
    for (var index = 0; index < entries.length; index++) {
      if (entries[index].page == ui.currentPage) {
        return entries[index];
      }
    }

    return null;
  }

  // Frames the row of the current page, or the row of its slide while its steps are collapsed,
  // and scrolls the list to it.
  function markCurrent(scroll) {
    var entry = currentEntry();

    Object.keys(rowsById).forEach(function (id) {
      rowsById[id].classList.remove('slide-nav-current');
      rowsById[id].setAttribute('aria-selected', 'false');
    });

    if (entry == null) {
      return;
    }

    var row = rowsById[entry.id] || (entry.slide != null ? rowsById[entry.slide.id] : null);

    if (row == null) {
      return;
    }

    row.classList.add('slide-nav-current');
    row.setAttribute('aria-selected', 'true');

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
    if (evt.key != 'ArrowUp' && evt.key != 'ArrowDown') {
      return;
    }

    var shown = entries.filter(function (entry) {
      return rowsById[entry.id] != null;
    });
    var current = currentEntry();
    var index = shown.indexOf(current);

    if (index < 0 && current != null && current.slide != null) {
      index = shown.indexOf(current.slide);
    }

    var next = shown[index + (evt.key == 'ArrowUp' ? -1 : 1)];

    if (next != null) {
      selectEntry(next);
    }

    evt.preventDefault();
    evt.stopPropagation();
  });

  // The pages of the drawing, as their ids and names, to notice a page added, removed, renamed or
  // moved.
  function signature() {
    return (ui.pages || []).map(function (page) {
      return page.getId() + '\u0000' + page.getName();
    }).join('\u0001');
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

    diagram.setAttribute('id', page.getId());
    diagram.appendChild(model.ownerDocument == doc ? model : doc.importNode(model, true));

    return new DiagramPage(diagram);
  }

  // The SVG of the page of the copy, at the size of its page, drawn in a temporary graph with the
  // hooks of the slide plugins, which read the id of the page.
  function pageSvg(graphOfPage, pageId) {
    if (typeof applySlideGraphHooks == 'function') {
      applySlideGraphHooks(graphOfPage, pageId);
    }

    graphOfPage.refresh();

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
    var saved = numbered != null ? numbered.pagesById[entry.id] : null;

    return saved != null && saved.labels != null ? saved.labels.slide + '/' + saved.labels.slides : '';
  }

  // Draws the preview of the entry when its page changed since its preview, and calls done.
  function drawPreview(entry, done) {
    var copy = detachedPage(entry.page);
    var digest = hash(mxUtils.getXml(copy.node)) + ':' + settingsVersion + ':' + previewLabels(entry);
    var known = previews[entry.id];

    delete unchecked[entry.id];

    if (known != null && known.digest == digest) {
      done();

      return;
    }

    var graphOfPage = ui.createPageGraph(copy, entry.index);
    var svg = null;

    try {
      if (graphOfPage.mathEnabled && !mathTried && typeof DrawioMathJax == 'undefined' &&
        typeof Editor.loadMath == 'function') {
        // MathJax loads once, and the preview is drawn after it.
        mathTried = true;
        unchecked[entry.id] = true;
        Editor.loadMath(done);

        return;
      }

      svg = pageSvg(graphOfPage, entry.id);
    } finally {
      if (graphOfPage.container.parentNode != null) {
        graphOfPage.container.parentNode.removeChild(graphOfPage.container);
      }
    }

    ui.editor.convertImages(svg, function (converted) {
      rasterize(converted, function (url) {
        previews[entry.id] = {digest: digest, url: url};
        showPreview(entry);
        done();
      });
    }, imageCache);
  }

  // The next row in view whose preview is missing or may be stale.
  function nextEntry() {
    for (var index = 0; index < entries.length; index++) {
      var entry = entries[index];

      if (inView[entry.id] && rowsById[entry.id] != null && rowsById[entry.id].preview != null &&
        (previews[entry.id] == null || unchecked[entry.id])) {
        return entry;
      }
    }

    return null;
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
      schedulePreviews(0);
    };

    try {
      drawPreview(entry, finish);
    } catch (error) {
      previews[entry.id] = {digest: null, url: null};
      delete unchecked[entry.id];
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
      var run = function () {
        isScheduled = false;
        drawNextPreview();
      };

      if (typeof window.requestIdleCallback == 'function') {
        window.requestIdleCallback(run, {timeout: 2000});
      } else {
        run();
      }
    }, delay);
  }

  function checkEveryPreview() {
    Object.keys(previews).forEach(function (id) {
      unchecked[id] = true;
    });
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

  function reload() {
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
