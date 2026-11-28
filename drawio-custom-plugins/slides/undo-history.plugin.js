// Keeps one undo history of the edits and the page operations of a drawing in the draw.io editor, in
// the order of the user, for the VS Code extension yujunhuang.drawslidescode.
//
// A change of the current page alone, such as a click on a page tab or on a row of the Slides list,
// stays out of the history, so Undo passes over it and the redo outlasts it.  Each edit
// that enters the history keeps the id of the page shown when it entered, and Undo and Redo show
// that page first, without a step of their own, so the cells of the edit are selected on the page
// shown.  An insert or a removal of a page stays an edit.
//
// The history keeps the number of edits of the setting "drawSlidesCode.undoHistorySize", which the
// extension gives the plugin in window.drawSlidesCodeSettings and, after a change, through
// onSlideSettingsChange of slide-settings.js.  The extension checks the value, as
// readLiveSlideSettings of src/DrawioClient/slideSettings.ts says.  A smaller number drops the
// oldest edits first.
//
// The undo and the redo of a move, an insert or a removal of a page go by the ids of the pages
// beside it, where draw.io goes by the index alone.  A merged change of the file that adds or removes
// pages before the moved pages therefore leaves the undo of a move or a removal of pages right.  The
// undo of a new name of a page gives the name before, and its redo the name after, whatever name the
// page holds at the time.
//
// The extension writes each autosave of the drawing into the document, so the document holds the
// drawing whenever a change of the document arrives.  Each merge therefore compares the merged text
// with the drawing, where draw.io compares it with the file as it was loaded or last merged, and the
// drawing takes every change of the text.  The change may take back an edit of the cells, an insert,
// a removal, a move or a new name of a page, such as after Edit > Undo of VS Code.
//
// The autosave of the embed mode of draw.io writes the whole file into one text at each change of
// the model, a switch of pages included, and compares the text with the text of the last autosave.
// On a switch to a page that already holds its text in the form of the editor, the file reads as at
// the last autosave, so the plugin skips that work, which takes about 30 ms on a deck of 82 pages,
// and keeps the text of the page as draw.io keeps it.  A switch to a page out of that form, such as
// the first visit of a page of a file that another program wrote, goes through the autosave of
// draw.io, which writes the page in the form of the editor and sends the file.
//
// The text of the file that the autosave writes at an edit holds the text of every page, and only
// the current page changes between two edits.  The plugin keeps the text of each other page and
// writes it again only after a change of its node, so an edit or an undo on a deck of 82 pages
// takes about half its time, and the text stays the text that draw.io writes.
//
// Ctrl+Z, Ctrl+Shift+Z and Ctrl+Y, or Cmd in place of Ctrl, in a text field of the Format panel or
// of a dialog stop at the document of the page, so the browser undoes the typing in the field.
// Without the plugin, the keys reach the listener of the webview of VS Code on the window, which
// undoes the text document of the drawing instead.  Draw.io leaves the keys of every INPUT alone,
// so on a checkbox or a radio button outside a dialog, such as Fill of the Format panel after a
// click, the plugin runs the undo and the redo of the drawing.  The label editor of the graph keeps
// the keys of draw.io.
//
// The VS Code extension yujunhuang.drawslidescode loads the plugin from its own folder
// drawio-custom-plugins/slides/ for every drawing whose setting "drawSlidesCode.slides" is true,
// without asking, after slide-settings.js.
Draw.loadPlugin(function (ui) {
  var manager = ui.editor.undoManager;
  var graph = ui.editor.graph;
  var PAGE_ID = 'drawSlidesCodePageId';
  var KEY_Y = 89;
  var KEY_Z = 90;

  // An edit whose every change is a change of the current page.  ChangePage, the insert and the
  // removal of a page, extends SelectPage, so the test reads the constructor.
  function isPageChangeAlone(edit) {
    return edit != null && edit.changes != null && edit.changes.length > 0 &&
      edit.changes.every(function (change) {
        return change != null && change.constructor === SelectPage;
      });
  }

  var undoableEditHappened = manager.undoableEditHappened;

  manager.undoableEditHappened = function (edit) {
    if (isPageChangeAlone(edit)) {
      return;
    }

    return undoableEditHappened.apply(this, arguments);
  };

  manager.addListener(mxEvent.ADD, function (sender, evt) {
    var edit = evt.getProperty('edit');

    if (edit != null && ui.currentPage != null) {
      edit[PAGE_ID] = ui.currentPage.getId();
    }
  });

  function showPageOf(edit) {
    var page = (edit != null && edit[PAGE_ID] != null) ? ui.getPageById(edit[PAGE_ID]) : null;

    if (page != null && page != ui.currentPage) {
      try {
        ui.selectPage(page, true);
      } catch (error) {
        console.error('undo-history.plugin.js: the page of the edit could not be shown', error);
      }
    }
  }

  var undo = manager.undo;

  manager.undo = function () {
    showPageOf(this.history[this.indexOfNextAdd - 1]);

    return undo.apply(this, arguments);
  };

  var redo = manager.redo;

  manager.redo = function () {
    showPageOf(this.history[this.indexOfNextAdd]);

    return redo.apply(this, arguments);
  };

  // Drops the oldest edits that the undo reaches until the history fits the size, and then the
  // newest edits that the redo reaches.
  function fitHistory() {
    var excess = manager.history.length - manager.size;

    if (manager.size <= 0 || excess <= 0) {
      return;
    }

    var done = Math.min(excess, manager.indexOfNextAdd);
    var dropped = manager.history.splice(0, done);
    manager.indexOfNextAdd -= done;
    dropped = dropped.concat(manager.history.splice(manager.size));
    manager.indexOfNextAdd = Math.min(manager.indexOfNextAdd, manager.history.length);
    dropped.forEach(function (edit) {
      edit.die();
    });
  }

  function applySize(settings) {
    var size = (settings != null) ? settings.undoHistorySize : null;

    if (typeof size == 'number') {
      manager.size = size;
      fitHistory();
    }
  }

  applySize(window.drawSlidesCodeSettings);

  if (typeof onSlideSettingsChange == 'function') {
    onSlideSettingsChange(applySize);
  }

  // The neighbours of a page among the pages: the ids of the pages before and after it, null at an
  // end, and its index, for a page whose two neighbours are both gone.
  function neighboursAt(pages, index) {
    return {
      before: (index > 0) ? pages[index - 1].getId() : null,
      after: (index < pages.length - 1) ? pages[index + 1].getId() : null,
      index: index
    };
  }

  function indexOfId(pages, id) {
    for (var i = 0; i < pages.length; i++) {
      if (pages[i].getId() == id) {
        return i;
      }
    }

    return -1;
  }

  // The index at which a page goes into the pages, which do not hold it, to stand between the
  // neighbours.
  function indexBetween(pages, neighbours) {
    var before = (neighbours.before != null) ? indexOfId(pages, neighbours.before) : -1;

    if (before >= 0) {
      return before + 1;
    }

    var after = (neighbours.after != null) ? indexOfId(pages, neighbours.after) : -1;

    if (after >= 0) {
      return after;
    }

    if (neighbours.before == null) {
      return 0;
    }

    if (neighbours.after == null) {
      return pages.length;
    }

    return Math.min(neighbours.index, pages.length);
  }

  // A move of one page.  The first execution keeps the neighbours of the page before and after the
  // move, and each replay takes the page back between the other neighbours.  A replay of a page
  // that is gone moves nothing.
  var movePageExecute = MovePage.prototype.execute;

  MovePage.prototype.execute = function () {
    var pages = (this.ui != null) ? this.ui.pages : null;

    if (pages == null) {
      return movePageExecute.apply(this, arguments);
    }

    var move = this.drawSlidesCodeMove;

    if (move == null) {
      var page = pages[this.oldIndex];

      if (page == null) {
        return movePageExecute.apply(this, arguments);
      }

      var from = neighboursAt(pages, this.oldIndex);
      var result = movePageExecute.apply(this, arguments);
      this.drawSlidesCodeMove = {
        pageId: page.getId(),
        neighbours: [from, neighboursAt(this.ui.pages, mxUtils.indexOf(this.ui.pages, page))],
        next: 0
      };

      return result;
    }

    var neighbours = move.neighbours[move.next];
    move.next = 1 - move.next;
    var index = indexOfId(pages, move.pageId);

    if (index < 0) {
      this.oldIndex = -1;
    } else {
      var others = pages.slice(0, index).concat(pages.slice(index + 1));
      this.oldIndex = index;
      this.newIndex = indexBetween(others, neighbours);
    }

    return movePageExecute.apply(this, arguments);
  };

  // A new name of a page.  The first execution keeps the name before and the name after it, and
  // each replay gives the page the other name, also when the page holds that name already, such as
  // after a merge that gave the page its old name.
  var renamePageExecute = RenamePage.prototype.execute;

  RenamePage.prototype.execute = function () {
    var rename = this.drawSlidesCodeRename;

    if (rename == null) {
      var before = (this.page != null) ? this.page.getName() : null;
      var result = renamePageExecute.apply(this, arguments);
      this.drawSlidesCodeRename = {
        names: [before, (this.page != null) ? this.page.getName() : null],
        next: 0
      };

      return result;
    }

    this.previous = rename.names[rename.next];
    rename.next = 1 - rename.next;

    return renamePageExecute.apply(this, arguments);
  };

  // An insert or a removal of a page.  Each removal keeps the neighbours of the page, and each
  // insert that follows a removal puts the page back between them.
  var changePageExecute = ChangePage.prototype.execute;

  ChangePage.prototype.execute = function () {
    var pages = (this.ui != null) ? this.ui.pages : null;

    if (pages != null && this.relatedPage != null) {
      if (this.index == null) {
        var index = indexOfId(pages, this.relatedPage.getId());

        if (index >= 0) {
          this.drawSlidesCodeNeighbours = neighboursAt(pages, index);
        }
      } else if (this.drawSlidesCodeNeighbours != null &&
        indexOfId(pages, this.relatedPage.getId()) < 0) {
        this.index = indexBetween(pages, this.drawSlidesCodeNeighbours);
      }
    }

    return changePageExecute.apply(this, arguments);
  };

  // Compares each merge with the drawing, which the document holds after each autosave, so that the
  // drawing takes every change of the merged text.
  DrawioFile.prototype.mergeFile = (function (mergeFile) {
    return function () {
      if (this.ui == ui && ui.pages != null) {
        this.setShadowPages(ui.clonePages(ui.pages, true));
      }

      return mergeFile.apply(this, arguments);
    };
  })(DrawioFile.prototype.mergeFile);

  // The indexes of the listeners of the event name in the listeners of the source.
  function listenerIndexes(source, name) {
    var all = source.eventListeners || [];
    var found = [];

    for (var index = 0; index < all.length; index += 2) {
      if (all[index] == name) {
        found.push(index);
      }
    }

    return found;
  }

  // Whether the current page holds the text of its model in the form of the editor.  The page then
  // takes the model of the graph, as getXmlFileData of draw.io gives it to the page.
  function keepsShownPage() {
    var page = ui.currentPage;
    var models = (page != null && page.node != null) ? page.node.getElementsByTagName('mxGraphModel') : [];

    if (models.length != 1) {
      return false;
    }

    var shown = ui.editor.getGraphXml(true);

    if (mxUtils.getPrettyXml(models[0]) != mxUtils.getPrettyXml(shown)) {
      return false;
    }

    EditorUi.removeChildNodes(page.node);
    page.node.appendChild(shown);

    return true;
  }

  // The autosave listener of draw.io is the one listener of the changes of the model that the graph
  // also has for 'gridSizeChanged', and draw.io adds it at the first load, before embedLoaded.  The
  // edit of a switch of pages, which selectPage of draw.io marks with ignoreEdit, reaches it only
  // when the page shown is out of the form of the editor.
  var isAutosaveWrapped = false;

  ui.addListener('embedLoaded', function () {
    var model = graph.getModel();

    if (isAutosaveWrapped) {
      return;
    }

    var gridListeners = listenerIndexes(graph, 'gridSizeChanged').map(function (index) {
      return graph.eventListeners[index + 1];
    });

    listenerIndexes(model, mxEvent.CHANGE).forEach(function (index) {
      var autosave = model.eventListeners[index + 1];

      if (gridListeners.indexOf(autosave) >= 0) {
        model.eventListeners[index + 1] = function (sender, evt) {
          var edit = (evt != null) ? evt.getProperty('edit') : null;

          if (edit == null || !edit.ignoreEdit || !keepsShownPage()) {
            autosave.apply(this, arguments);
          }
        };
        isAutosaveWrapped = true;
      }
    });
  });

  // The autosave of draw.io writes every page of the file into one pretty XML text at each change
  // of the model, through getFileData(true), from a deep copy of the node of each page other than
  // the current one.  The text of such a page depends on its node alone, so the plugin keeps it,
  // keyed by the node, and writes it again only after a change of the node or of its descendants,
  // which a MutationObserver records.
  var pageTexts = new WeakMap();
  var pageObserver = new MutationObserver(function () {});
  // The file that the call of getFileData(true) in progress writes: its file node once
  // getPrettyXml reaches it, the pages in their order, the index of the next page, and the current
  // page, whose node getXmlFileData writes again from the graph.
  var writtenFile = null;
  var getPrettyXml = mxUtils.getPrettyXml;

  // Drops the text of each page whose node changed since its text was written.
  function dropChangedPageTexts() {
    pageObserver.takeRecords().forEach(function (record) {
      for (var node = record.target; node != null; node = node.parentNode) {
        if (pageTexts.delete(node)) {
          break;
        }
      }
    });
  }

  mxUtils.getPrettyXml = function (node, tab, indent, newline, ns) {
    var file = writtenFile;

    if (file != null && node != null && file.root == null && node.nodeName == 'mxfile') {
      file.root = node;
      dropChangedPageTexts();
    } else if (file != null && node != null && file.root != null && node.parentNode == file.root &&
        node.nodeName == 'diagram') {
      var page = file.pages[file.index++];

      if (page != null && page != file.current && page.node != null &&
          node.getAttribute('id') == page.getId()) {
        var key = [tab, indent, newline, ns].join('\n');
        var known = pageTexts.get(page.node);

        if (known == null || known.key != key) {
          known = {key: key, text: getPrettyXml.apply(this, arguments)};
          pageTexts.set(page.node, known);
          pageObserver.observe(page.node, {subtree: true, childList: true, attributes: true,
            characterData: true});
        }

        return known.text;
      }
    }

    return getPrettyXml.apply(this, arguments);
  };

  // Lets the page texts serve the call getFileData(true) alone, which is the call of the autosave.
  ui.getFileData = (function (getFileData) {
    return function (forceXml) {
      if (arguments.length != 1 || forceXml !== true || this.pages == null || writtenFile != null) {
        return getFileData.apply(this, arguments);
      }

      writtenFile = {root: null, pages: this.pages.slice(), index: 0, current: this.currentPage};

      try {
        return getFileData.apply(this, arguments);
      } finally {
        writtenFile = null;
      }
    };
  })(ui.getFileData);

  function isUndoKey(evt) {
    return (evt.ctrlKey || evt.metaKey) && !evt.altKey &&
      (evt.keyCode == KEY_Z || (evt.keyCode == KEY_Y && !evt.shiftKey));
  }

  // The types of an INPUT that takes typing, whose undo keys the browser handles in the field.
  var TYPED_INPUTS = ['', 'text', 'search', 'url', 'tel', 'email', 'password', 'number'];

  function isTextField(element) {
    return element != null && element != graph.cellEditor.textarea &&
      ((element.nodeName == 'INPUT' &&
        TYPED_INPUTS.indexOf(String(element.getAttribute('type') || '').toLowerCase()) >= 0) ||
        element.nodeName == 'TEXTAREA' || element.isContentEditable);
  }

  // An INPUT that takes no typing, such as a checkbox of the Format panel, outside a dialog.
  function isOtherInput(element) {
    return element != null && element.nodeName == 'INPUT' && !isTextField(element) &&
      (ui.dialogs == null || ui.dialogs.length == 0);
  }

  document.addEventListener('keydown', function (evt) {
    if (!isUndoKey(evt)) {
      return;
    }

    if (isTextField(evt.target)) {
      evt.stopPropagation();
    } else if (isOtherInput(evt.target)) {
      evt.preventDefault();
      evt.stopPropagation();
      ui.actions.get((evt.shiftKey || evt.keyCode == KEY_Y) ? 'redo' : 'undo').funct();
    }
  });
});
