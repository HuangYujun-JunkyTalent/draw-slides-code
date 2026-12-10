// Shows, while the mouse drags a rubber band of selection over the canvas, which cells the release
// of the mouse would select.
//
// The editor of draw.io selects the cells of the rectangle of a rubber band only at the release,
// through selectRegion of the graph, which picks the cells inside the rectangle, or the cells that
// it touches while Alt is down, and gives a cell inside a locked group its group.  This plugin asks
// selectRegion for the same cells at each move of the mouse, with the two methods through which it
// changes the selection replaced for that call alone, so the preview and the release agree.  A
// cell that the release would add to the selection or keep in it gets an outline in the color of
// the handles of draw.io, and a selected cell that the release would take out of the selection
// gets a dashed red outline.  A release replaces the selection with the cells of the rectangle, so
// every selected cell outside the rectangle gets the red outline.  Shift, Ctrl or Cmd turn the
// release into a toggle, which keeps the selection outside the rectangle, adds the cells of the
// rectangle that are not selected and takes out the ones that are.
//
// Without Alt the release takes the cells whose box lies inside the rectangle, so each cell that
// the rectangle touches and does not contain gets a dashed orange rectangle with a light orange
// tint on that box, which shows how far the rubber band has to reach to take the cell.  The box is
// the one that getCells of the graph tests: the bounds of a shape, the bounding box of a rotated
// shape, and the box of the points of a connector.
//
// A press or a release of Alt, Shift, Ctrl or Cmd updates the preview without a move of the mouse,
// and a zoom or a scroll of the canvas updates it as well.  The outlines and the rectangles go away
// at the release, at Escape, and while the gesture is the gesture of draw.io that inserts space or
// the one that ties connectors.
//
// The VS Code extension yujunhuang.drawslidescode loads the plugin from its own folder
// drawio-custom-plugins/slides/ for every drawing whose setting "drawSlidesCode.slides" is true,
// without asking.
Draw.loadPlugin(function (ui) {
  var graph = ui.editor.graph;
  var rubberband = typeof graph.getRubberband === "function" ? graph.getRubberband() : null;

  if (rubberband == null) {
    return;
  }

  var SELECT_COLOR = "#29b6f2";
  var DESELECT_COLOR = "#e0443e";
  var OUTLINE_WIDTH = 3;
  // The gap in pixels between a cell and its outline, which keeps the outline off the border of the
  // cell and off the dashed border of a selected cell.
  var OUTLINE_SPACING = 3;
  var TOUCH_COLOR = "#f08705";
  var TOUCH_WIDTH = 2;
  // The opacity in percent of the tint in the rectangle of a touched cell.
  var TOUCH_TINT_OPACITY = 15;
  // The attribute that names the cell of the rectangle of a touched cell on the node of the rectangle.
  var TOUCH_ATTRIBUTE = "data-selection-preview-touched";

  // The outlines shown, by the id of their cell, each with whether it marks a cell taken out.
  var outlines = {};
  // The rectangles shown on the boxes of the touched cells, by the id of their cell.
  var boundaries = {};
  // The event of the last preview, which a zoom or a scroll shows again.
  var lastEvent = null;
  // The event of the last move or key while the rubber band is open, and the frame that shows it.
  var pendingEvent = null;
  var frame = null;

  function isOpen() {
    return rubberband.first != null && rubberband.isActive();
  }

  // Whether the gesture of the event inserts space or ties connectors in place of a selection.
  function isOtherGesture(evt) {
    var me = { getEvent: function () { return evt; } };

    return rubberband.isSpaceEvent(me) || (rubberband.tieGesture && rubberband.isTieEvent(me));
  }

  // Calls the method of the graph with the methods of the names replaced by functions that do nothing.
  function withoutMethods(names, call) {
    var own = names.map(function (name) {
      return Object.prototype.hasOwnProperty.call(graph, name) ? graph[name] : undefined;
    });
    names.forEach(function (name) {
      graph[name] = function () {};
    });

    try {
      return call();
    } finally {
      names.forEach(function (name, i) {
        if (own[i] === undefined) {
          delete graph[name];
        } else {
          graph[name] = own[i];
        }
      });
    }
  }

  // The cells that a release with the event would select or toggle, as selectRegion picks them.
  function cellsOfRelease(evt) {
    var rect = new mxRectangle(rubberband.x, rubberband.y, rubberband.width, rubberband.height);

    return withoutMethods(["selectCellForEvent", "selectCellsForEvent"], function () {
      return graph.selectRegion(rect, evt) || [];
    });
  }

  function removeOutline(id) {
    outlines[id].highlight.destroy();
    delete outlines[id];
  }

  function removeBoundary(id) {
    boundaries[id].destroy();
    delete boundaries[id];
  }

  function clearOutlines() {
    Object.keys(outlines).forEach(removeOutline);
    Object.keys(boundaries).forEach(removeBoundary);
  }

  // Whether the release with the event takes the cells that the rectangle touches, in place of the
  // cells that it contains, as selectRegion of the graph decides.
  function selectsTouchedCells(evt) {
    return Graph.intersectionSelect || mxEvent.isAltDown(evt);
  }

  // The cells that the rectangle touches, as a release with Alt would pick them.
  function touchedCells() {
    return cellsOfRelease({ altKey: true });
  }

  // The box of the state that getCells of the graph tests against the rectangle.
  function testedBox(state) {
    var rotation = mxUtils.getValue(state.style, mxConstants.STYLE_ROTATION) || 0;
    var box = rotation != 0 ? mxUtils.getBoundingBox(state, rotation) : state;

    return new mxRectangle(box.x, box.y, box.width, box.height);
  }

  function showBoundary(id, box) {
    var shape = boundaries[id];

    if (shape == null) {
      shape = new mxRectangleShape(box, TOUCH_COLOR, TOUCH_COLOR, TOUCH_WIDTH);
      shape.fillOpacity = TOUCH_TINT_OPACITY;
      shape.isDashed = true;
      shape.dialect = mxConstants.DIALECT_SVG;
      shape.pointerEvents = false;
      shape.init(graph.view.getOverlayPane());
      shape.node.setAttribute(TOUCH_ATTRIBUTE, id);
      shape.node.style.pointerEvents = "none";
      boundaries[id] = shape;
    } else {
      shape.bounds = box;
    }

    shape.redraw();
  }

  // Shows a rectangle on the box of each cell that the rectangle touches and the release leaves out,
  // and removes the rectangles of the other cells.
  function showBoundaries(evt, released) {
    var taken = {};
    var shown = {};

    released.forEach(function (cell) {
      taken[cell.id] = true;
    });

    if (!selectsTouchedCells(evt)) {
      touchedCells().forEach(function (cell) {
        var state = graph.view.getState(cell);

        if (state != null && !taken[cell.id]) {
          showBoundary(cell.id, testedBox(state));
          shown[cell.id] = true;
        }
      });
    }

    Object.keys(boundaries).forEach(function (id) {
      if (!shown[id]) {
        removeBoundary(id);
      }
    });
  }

  // The cells whose selection the release would change or keep, each with whether the release
  // would take it out of the selection, by the id of the cell, from the cells of the release.
  function previewOfRelease(evt, released) {
    var preview = {};
    var toggles = graph.isToggleEvent(evt);

    released.forEach(function (cell) {
      preview[cell.id] = { cell: cell, deselects: toggles && graph.isCellSelected(cell) };
    });

    if (!toggles) {
      graph.getSelectionCells().forEach(function (cell) {
        if (preview[cell.id] == null) {
          preview[cell.id] = { cell: cell, deselects: true };
        }
      });
    }

    return preview;
  }

  function createOutline(state, deselects) {
    var highlight = deselects
      ? new mxCellHighlight(graph, DESELECT_COLOR, OUTLINE_WIDTH, true)
      : new mxCellHighlight(graph, SELECT_COLOR, OUTLINE_WIDTH, false);
    highlight.opacity = 100;
    highlight.spacing = OUTLINE_SPACING;
    highlight.highlight(state);

    return { highlight: highlight, deselects: deselects };
  }

  // Shows the outline of each cell of the preview and the rectangles of the touched cells, and
  // removes the outlines of the other cells.
  function showOutlines(evt) {
    var released = cellsOfRelease(evt);
    var preview = previewOfRelease(evt, released);

    Object.keys(outlines).forEach(function (id) {
      if (preview[id] == null || preview[id].deselects != outlines[id].deselects) {
        removeOutline(id);
      }
    });

    Object.keys(preview).forEach(function (id) {
      var state = graph.view.getState(preview[id].cell);

      if (outlines[id] == null && state != null) {
        outlines[id] = createOutline(state, preview[id].deselects);
      }
    });

    showBoundaries(evt, released);
  }

  function update() {
    frame = null;
    var evt = pendingEvent;
    pendingEvent = null;

    if (evt == null || !isOpen() || isOtherGesture(evt)) {
      clearOutlines();
    } else {
      lastEvent = evt;
      showOutlines(evt);
    }
  }

  // Shows the preview of the event at the next frame, so a burst of moves costs one choice of cells.
  function schedule(evt) {
    pendingEvent = evt;

    if (frame == null) {
      frame = window.requestAnimationFrame(update);
    }
  }

  function cancel() {
    if (frame != null) {
      window.cancelAnimationFrame(frame);
      frame = null;
    }

    pendingEvent = null;
    lastEvent = null;
    clearOutlines();
  }

  var mouseMove = rubberband.mouseMove;
  rubberband.mouseMove = function (sender, me) {
    mouseMove.apply(this, arguments);

    if (isOpen()) {
      schedule(me.getEvent());
    }
  };

  var reset = rubberband.reset;
  rubberband.reset = function () {
    cancel();

    return reset.apply(this, arguments);
  };

  function onModifierKey(evt) {
    if (isOpen() && /^(Alt|Shift|Control|Meta)$/.test(evt.key)) {
      schedule(evt);
    }
  }

  function onViewChange() {
    if (lastEvent != null && isOpen()) {
      schedule(lastEvent);
    }
  }

  graph.view.addListener(mxEvent.SCALE, onViewChange);
  graph.view.addListener(mxEvent.TRANSLATE, onViewChange);
  graph.view.addListener(mxEvent.SCALE_AND_TRANSLATE, onViewChange);

  mxEvent.addListener(document, "keydown", onModifierKey);
  mxEvent.addListener(document, "keyup", onModifierKey);
});
