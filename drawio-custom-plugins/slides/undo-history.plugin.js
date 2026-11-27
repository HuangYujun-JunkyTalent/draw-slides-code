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
// onSlideSettingsChange of slide-settings.js.  A smaller number drops the oldest edits first.
//
// The undo and the redo of a move, an insert or a removal of a page go by the ids of the pages
// beside it, where draw.io goes by the index alone.  A merged change of the file that adds or removes
// pages before the moved pages therefore leaves the undo of a move or a removal of pages right.  The
// undo of a new name of a page gives the name before, and its redo the name after, whatever name the
// page holds at the time.
// After a merge, the plugin also gives the pages the order and the names of the merged file, outside
// the history, because the merge leaves the order and the names of a moved or renamed page as they
// were when the merged text lacks the move, such as after Edit > Undo of VS Code.
//
// Ctrl+Z, Ctrl+Shift+Z and Ctrl+Y, or Cmd in place of Ctrl, in a text field of the Format panel or
// of a dialog stop at the document of the page, so the browser undoes the typing in the field.
// Without the plugin, the keys reach the listener of the webview of VS Code on the window, which
// undoes the text document of the drawing instead.  The label editor of the graph keeps the keys of
// draw.io.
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

    if (typeof size == 'number' && size >= 1 && isFinite(size)) {
      manager.size = Math.floor(size);
      fitHistory();
    }
  }

  applySize(window.drawSlidesCodeSettings);

  if (typeof onSlideSettingsChange == 'function') {
    onSlideSettingsChange(applySize);
  }

  // The place of a page among the pages: the ids of the pages before and after it, null at an end,
  // and its index, for a page whose two neighbours are both gone.
  function placeAt(pages, index) {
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

  // The index at which a page goes into the pages, which do not hold it, to stand at the place.
  function indexForPlace(pages, place) {
    var before = (place.before != null) ? indexOfId(pages, place.before) : -1;

    if (before >= 0) {
      return before + 1;
    }

    var after = (place.after != null) ? indexOfId(pages, place.after) : -1;

    if (after >= 0) {
      return after;
    }

    if (place.before == null) {
      return 0;
    }

    if (place.after == null) {
      return pages.length;
    }

    return Math.min(place.index, pages.length);
  }

  // A move of one page.  The first execution keeps the place of the page before and after the move,
  // and each replay takes the page back to the other place.  A replay of a page that is gone moves
  // nothing.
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

      var from = placeAt(pages, this.oldIndex);
      var result = movePageExecute.apply(this, arguments);
      this.drawSlidesCodeMove = {
        pageId: page.getId(),
        places: [from, placeAt(this.ui.pages, mxUtils.indexOf(this.ui.pages, page))],
        next: 0
      };

      return result;
    }

    var place = move.places[move.next];
    move.next = 1 - move.next;
    var index = indexOfId(pages, move.pageId);

    if (index < 0) {
      this.oldIndex = -1;
    } else {
      var others = pages.slice(0, index).concat(pages.slice(index + 1));
      this.oldIndex = index;
      this.newIndex = indexForPlace(others, place);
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

  // An insert or a removal of a page.  Each removal keeps the place of the page, and each insert
  // that follows a removal puts the page back at that place.
  var changePageExecute = ChangePage.prototype.execute;

  ChangePage.prototype.execute = function () {
    var pages = (this.ui != null) ? this.ui.pages : null;

    if (pages != null && this.relatedPage != null) {
      if (this.index == null) {
        var index = indexOfId(pages, this.relatedPage.getId());

        if (index >= 0) {
          this.drawSlidesCodePlace = placeAt(pages, index);
        }
      } else if (this.drawSlidesCodePlace != null &&
        indexOfId(pages, this.relatedPage.getId()) < 0) {
        this.index = indexForPlace(pages, this.drawSlidesCodePlace);
      }
    }

    return changePageExecute.apply(this, arguments);
  };

  // Gives the pages the order and the names of the pages of the merged file, when the two hold the
  // same ids, without an edit of the history.
  function followMergedPages(merged) {
    var pages = ui.pages;

    if (pages == null || merged == null || merged.length != pages.length) {
      return;
    }

    var ordered = merged.map(function (page) {
      return ui.getPageById(page.getId());
    });

    if (ordered.some(function (page) { return page == null; })) {
      return;
    }

    var isChanged = false;

    ordered.forEach(function (page, index) {
      var name = merged[index].getName();

      if (pages[index] !== page) {
        isChanged = true;
      }

      if (page.getName() != name) {
        page.setName(name);
        isChanged = true;
      }
    });

    if (isChanged) {
      pages.splice.apply(pages, [0, pages.length].concat(ordered));
      graph.updatePlaceholders();
      ui.editor.fireEvent(new mxEventObject('pagesPatched', 'patches', []));
    }
  }

  DrawioFile.prototype.mergeFile = (function (mergeFile) {
    return function (file, success) {
      var args = Array.prototype.slice.call(arguments);
      args[1] = function () {
        if (file != null && file.ui == ui) {
          try {
            followMergedPages(file.getShadowPages());
          } catch (error) {
            console.error('undo-history.plugin.js: the pages could not follow the merged file', error);
          }
        }

        if (success != null) {
          return success.apply(this, arguments);
        }
      };

      return mergeFile.apply(this, args);
    };
  })(DrawioFile.prototype.mergeFile);

  function isUndoKey(evt) {
    return (evt.ctrlKey || evt.metaKey) && !evt.altKey &&
      (evt.keyCode == KEY_Z || (evt.keyCode == KEY_Y && !evt.shiftKey));
  }

  function isTextField(element) {
    return element != null && element != graph.cellEditor.textarea &&
      (element.nodeName == 'INPUT' || element.nodeName == 'TEXTAREA' || element.isContentEditable);
  }

  document.addEventListener('keydown', function (evt) {
    if (isUndoKey(evt) && isTextField(evt.target)) {
      evt.stopPropagation();
    }
  });
});
