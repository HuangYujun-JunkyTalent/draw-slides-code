// Pastes cells that were copied on another slide at the place that they had on their own slide.
//
// Every slide is a page of the same size whose corner is the origin, so the same coordinates are
// the same place on every slide.  The editor of draw.io pastes cells at the mouse pointer when the
// pointer is over the canvas, and moves a paste of the same cells as the last paste by the grid
// size once more at each paste, also on another page.  This plugin pastes cells onto a page other
// than the one that they were copied or cut on at their own coordinates, with no step, wherever the
// pointer is, as the slide editors of Keynote and PowerPoint do.  The page of the last copy or
// paste in this drawing counts as the page of the cells, so cells copied in another drawing before
// any copy or paste here paste at their own coordinates as well.  A paste onto the page of the
// copy, and every paste after the first onto the same page, keeps the behavior of the editor, and
// so does Paste here of the context menu, which gives a point of its own.
//
// The editor copies through mxClipboard.copy on each path, the keys, the menu and a cut, so the
// plugin notes the page there.  It pastes through pasteXml for the cells of the system clipboard,
// from the paste event of the keys or from pasteFromClipboard of the menu, and through
// pasteFromLocalClipboard when the system clipboard holds no cells.  Text and pictures keep the
// paste of the editor.
//
// The VS Code extension yujunhuang.drawslidescode loads the plugin from its own folder
// drawio-custom-plugins/slides/ for every drawing whose setting "drawSlidesCode.slides" is true,
// without asking.
Draw.loadPlugin(function (ui) {
  var graph = ui.editor.graph;
  // The page of the last copy or paste of cells, null for cells of another drawing.
  var clipboardPage = null;
  // Whether the paste in progress was given a point by Paste here.
  var explicitPoint = false;

  function currentPage() {
    return ui.currentPage;
  }

  function isOtherPage() {
    return currentPage() != null && currentPage() != clipboardPage;
  }

  // Runs the paste with the mouse pointer and the step of a repeated paste left out.
  function inPlace(paste) {
    var isMouseInsertPoint = graph.isMouseInsertPoint;
    graph.isMouseInsertPoint = function () {
      return false;
    };
    graph.lastPasteXml = null;
    graph.pasteCounter = 0;
    mxClipboard.insertCount = 0;

    try {
      return paste();
    } finally {
      graph.isMouseInsertPoint = isMouseInsertPoint;
      clipboardPage = currentPage();
    }
  }

  var copy = mxClipboard.copy;
  mxClipboard.copy = function () {
    var result = copy.apply(this, arguments);

    if (result != null) {
      clipboardPage = currentPage();
    }

    return result;
  };

  var pasteFromClipboard = ui.pasteFromClipboard;
  ui.pasteFromClipboard = function (pt) {
    explicitPoint = pt != null;

    return pasteFromClipboard.apply(this, arguments);
  };

  var pasteCells = ui.pasteCells;
  ui.pasteCells = function () {
    explicitPoint = false;

    return pasteCells.apply(this, arguments);
  };

  var pasteXml = ui.pasteXml;
  ui.pasteXml = function (xml, pasteAsLabel, compat, evt, html, pt) {
    var self = this;
    var args = arguments;

    if (!explicitPoint && (compat || this.isCompatibleString(xml)) && isOtherPage()) {
      return inPlace(function () {
        return pasteXml.call(self, xml, pasteAsLabel, compat, evt, html, null);
      });
    }

    return pasteXml.apply(this, args);
  };

  var pasteFromLocalClipboard = ui.pasteFromLocalClipboard;
  ui.pasteFromLocalClipboard = function (pt) {
    var self = this;

    if (!explicitPoint && !mxClipboard.isEmpty() && isOtherPage()) {
      return inPlace(function () {
        return pasteFromLocalClipboard.call(self, null);
      });
    }

    return pasteFromLocalClipboard.apply(this, arguments);
  };
});
