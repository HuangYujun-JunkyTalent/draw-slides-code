// Draws %slide% and %slides% as the numbers of the saved deck in the editor of a section file, while
// every cell keeps the tokens, for the VS Code extension yujunhuang.drawslidescode.
//
// The numbers come from deckNumbering() of deck-numbering.js, which numbers the outline of the deck
// as saved on disk.  The current page takes the numbers of the page of the same id in its saved
// section file.  A page that the saved file lacks, such as a page added since the last save, a
// hidden page, and a drawing without an outline draw the tokens.
//
// The plugin wraps the function getLabelValue of the renderer of the graph of the editor, which
// gives the text that a label draws, and changes no value of a cell.  The file, the copy of cells,
// Find and Replace and the editing of a label therefore keep the tokens.  While draw.io measures a label
// for Autosize or for the font size of an autosized text, the wrap gives the tokens, so a measured
// size is the size of the tokens.  After a new numbering, after a load or a merge of the drawing,
// the plugin draws again the cells of the current page whose labels hold a token.
//
// An image of the current page, which Copy as Image, Copy as SVG, the export of draw.io to PNG or
// SVG and the command Export of the extension draw from the labels on screen, first asks in a dialog
// whether the image shows the numbers, the tokens or no label in place of a label that holds a
// token.  The dialog opens only when the current page draws a number, and it offers the last choice
// first.  The command Export of the extension asks through the action drawSlidesCodeExportNumbers,
// with the phase choose before its export and the phase end after it.
//
// After a new numbering and after a switch of pages, the plugin sends the extension the event
// drawSlidesCodeSlidePosition with the place of the current page in the deck, for the status bar.
//
// The VS Code extension yujunhuang.drawslidescode loads the plugin from its own folder
// drawio-custom-plugins/slides/ for every drawing whose setting "drawSlidesCode.slides" is true,
// without asking, after slide-name-rules.js and deck-numbering.js.
//
// Yujun Huang grants an additional permission for this file under section 7 of the GNU General
// Public License, version 3, in LICENSE-EXCEPTION.md of DrawSlidesCode.
Draw.loadPlugin(function (ui) {
  var EXPORT_PREFIX = '{"action":"drawSlidesCodeExportNumbers"';
  var CHOICES = ['numbers', 'placeholders', 'nothing'];
  var rules = slideNameRules();
  var graph = ui.editor.graph;
  // What a label that holds a token draws: the numbers, the tokens, or nothing.
  var drawn = 'numbers';
  // The choice of the export in progress, which the images of the graph take.
  var armed = null;
  var lastChoice = 'numbers';
  var measuring = 0;
  var drawnLabels = null;
  var sentPosition = null;

  function holdsToken(text) {
    return typeof text == 'string' && (text.indexOf('%slide%') >= 0 || text.indexOf('%slides%') >= 0);
  }

  // The numbered page of the saved deck with the id of the current page, or null.
  function currentEntry() {
    var numbering = deckNumbering();

    if (numbering == null || ui.currentPage == null) {
      return null;
    }

    return numbering.pagesById[ui.currentPage.getId()] || null;
  }

  function currentLabels() {
    var entry = currentEntry();

    return entry != null ? entry.labels : null;
  }

  var renderer = graph.cellRenderer;
  var getLabelValue = renderer.getLabelValue;

  renderer.getLabelValue = function () {
    var value = getLabelValue.apply(this, arguments);

    if (measuring > 0 || drawn == 'placeholders' || !holdsToken(value)) {
      return value;
    }

    var labels = currentLabels();

    if (labels == null) {
      return value;
    }

    return drawn == 'nothing' ? '' : rules.fillNumbers(value, labels);
  };

  ['getPreferredSizeForCell', 'updateAutosizeTextFontSize'].forEach(function (name) {
    var measure = graph[name];

    graph[name] = function () {
      measuring++;

      try {
        return measure.apply(this, arguments);
      } finally {
        measuring--;
      }
    };
  });

  // The cells whose labels hold a token: among the given cells and their descendants, or else
  // among all the cells of the current page.
  function tokenCells(cells) {
    var model = graph.getModel();
    var found = [];
    var roots = cells != null && cells.length > 0 ? cells : [model.getRoot()];

    roots.forEach(function (root) {
      model.getDescendants(root).forEach(function (cell) {
        if (found.indexOf(cell) < 0 && holdsToken(graph.convertValueToString(cell))) {
          found.push(cell);
        }
      });
    });

    return found;
  }

  // Draws the labels of the cells again, except the label being edited, which the editor hides and
  // draws again when the editing stops.
  function redraw(cells) {
    cells.forEach(function (cell) {
      if (!graph.isEditing(cell)) {
        graph.refresh(cell);
      }
    });
  }

  function drawsNumber(cells) {
    return currentLabels() != null && tokenCells(cells).length > 0;
  }

  // The place of the current page in the saved deck, or null without a numbering.
  function position() {
    var numbering = deckNumbering();

    if (numbering == null) {
      return null;
    }

    var entry = currentEntry();
    var section = numbering.currentSection;
    var result = {
      saved: entry != null,
      hidden: entry != null && entry.hidden,
      slide: entry != null && entry.labels != null ? entry.labels.slide : null,
      slides: entry != null && entry.labels != null ? entry.labels.slides : null,
      backup: section != null && section.backup,
      step: entry != null ? entry.stepIndex : 0,
      steps: entry != null ? entry.stepCount : 0,
      section: section != null ? {number: section.number, name: section.name} : null,
      unsaved: numbering.unsaved
    };

    if (numbering.problem != null) {
      result.problem = numbering.problem;
    }

    return result;
  }

  function sendPosition() {
    var value = position();
    var text = value != null ? JSON.stringify(value) : null;

    if (text != null && text != sentPosition && window.opener != null) {
      sentPosition = text;
      window.opener.postMessage(JSON.stringify({event: 'drawSlidesCodeSlidePosition', position: value}), '*');
    }
  }

  // Draws again the cells of the current page that hold a token when their labels changed, or
  // always with force.
  function update(force) {
    if (deckNumbering() == null) {
      return;
    }

    var labels = JSON.stringify(currentLabels());

    if (force || labels != drawnLabels) {
      drawnLabels = labels;
      redraw(tokenCells());
    }

    sendPosition();
  }

  onDeckNumbering(function () {
    update(false);
  });

  // The outline may arrive before the drawing of a load, so a load or a merge draws again.
  ui.addListener('embedLoaded', function () {
    update(true);
  });

  ui.editor.addListener('pagesPatched', function () {
    update(true);
  });

  // A new page draws its labels through the wrap.
  ui.editor.addListener('pageSelected', function () {
    drawnLabels = JSON.stringify(currentLabels());
    sendPosition();
  });

  // Each image of the graph of the editor draws the labels that hold a token as the choice of the
  // export in progress says, and the screen draws them as before once the image is drawn.
  var getSvg = graph.getSvg;

  graph.getSvg = function () {
    if (armed == null || armed == 'numbers') {
      return getSvg.apply(this, arguments);
    }

    var cells = tokenCells();

    drawn = armed;
    redraw(cells);

    try {
      return getSvg.apply(this, arguments);
    } finally {
      drawn = 'numbers';
      redraw(cells);
    }
  };

  var TITLES = {
    numbers: function (labels) {
      return 'Numbers, ' + rules.fillNumbers('%slide%/%slides%', labels);
    },
    placeholders: function () {
      return 'Placeholders, %slide%/%slides%';
    },
    nothing: function () {
      return 'No number';
    }
  };

  // Asks what the image shows in place of the labels that hold a token, with the last choice
  // first, and calls done with the choice, or with null when the dialog closes without one.
  function chooseNumbers(done) {
    var labels = currentLabels();
    var order = [lastChoice].concat(CHOICES.filter(function (choice) {
      return choice != lastChoice;
    }));
    var finished = false;
    var div = document.createElement('div');
    var title = document.createElement('div');
    var text = document.createElement('div');
    var buttons = document.createElement('div');

    function finish(choice, isClosing) {
      if (finished) {
        return;
      }

      finished = true;

      if (choice != null) {
        lastChoice = choice;
      }

      if (!isClosing) {
        ui.hideDialog();
      }

      done(choice);
    }

    div.setAttribute('data-slide-number-dialog', '1');
    title.style.fontWeight = 'bold';
    title.style.marginBottom = '8px';
    mxUtils.write(title, 'Slide number in the image');
    mxUtils.write(text, 'The page shows the slide number. The image shows in its place:');
    buttons.style.marginTop = '14px';
    buttons.style.display = 'flex';
    buttons.style.flexWrap = 'wrap';
    buttons.style.gap = '6px';
    order.forEach(function (choice, index) {
      var button = mxUtils.button(TITLES[choice](labels), function () {
        finish(choice, false);
      });

      button.className = index == 0 ? 'geBtn gePrimaryBtn' : 'geBtn';
      button.setAttribute('data-choice', choice);
      button.style.margin = '0';
      buttons.appendChild(button);
    });

    var cancel = mxUtils.button('Cancel', function () {
      finish(null, false);
    });

    cancel.className = 'geBtn';
    cancel.setAttribute('data-choice', 'cancel');
    cancel.style.margin = '0';
    buttons.appendChild(cancel);
    div.appendChild(title);
    div.appendChild(text);
    div.appendChild(buttons);
    ui.showDialog(div, 420, 150, true, true, function () {
      finish(null, true);
    });
    buttons.firstChild.focus();
  }

  function withChoice(choice, run) {
    armed = choice;

    try {
      return run();
    } finally {
      armed = null;
    }
  }

  // Copy as Image and Copy as SVG draw the selected cells, or the whole page when none is selected,
  // and the exports of draw.io to PNG and SVG ask for the whole page.
  ['copyImage', 'copySvg', 'exportImage', 'exportSvg'].forEach(function (name) {
    var original = ui[name];
    var givesCells = name == 'copyImage' || name == 'copySvg';

    ui[name] = function () {
      var self = this;
      var args = arguments;

      if (armed != null || !drawsNumber(givesCells ? args[0] : null)) {
        return original.apply(self, args);
      }

      chooseNumbers(function (choice) {
        if (choice != null) {
          withChoice(choice, function () {
            return original.apply(self, args);
          });
        }
      });
    };
  });

  window.addEventListener('message', function (evt) {
    if (evt.source !== window.opener || typeof evt.data != 'string' ||
      evt.data.slice(0, EXPORT_PREFIX.length) != EXPORT_PREFIX) {
      return;
    }

    var data;

    try {
      data = JSON.parse(evt.data);
    } catch (error) {
      return;
    }

    if (data.phase == 'end') {
      armed = null;

      return;
    }

    var reply = function (choice) {
      window.opener.postMessage(JSON.stringify({event: 'drawSlidesCodeExportNumbers', choice: choice,
        message: {actionId: data.actionId}}), '*');
    };

    if (!drawsNumber(null)) {
      reply('none');

      return;
    }

    chooseNumbers(function (choice) {
      armed = choice;
      reply(choice);
    });
  });
});
