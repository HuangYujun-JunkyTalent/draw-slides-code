// Adds the submenu Insert slide to the menus Insert and Pages of the draw.io editor, with one entry
// per page of each template of the deck, which inserts a copy of that page after the current one.
//
// A template is an ordinary multi-page draw.io file, such as templates/slides.drawio.xml of a deck
// or the template of the extension, which a deck without a template offers, whose pages are the
// layouts of the slides, each named by its layout, such as title-and-body-1.  The setting
// "drawSlidesCode.templates" of the VS Code extension yujunhuang.drawslidescode lists the files.
// The extension reads them and gives this plugin their pages in
// window.drawSlidesCodeSettings.templates, as a list of files, each with its name and its pages,
// and each page with its name and the XML of its <diagram>.  The extension watches the files and
// sends the pages again in the action drawSlidesCodeTemplates after a template changes, so the
// submenu shows the template as it was last saved, without a reload of the editor.
//
// The copy takes the name of its layout without the number of the step, then new and the step 1,
// such as title-and-body-new-1.  When a page of the drawing has that name already, new carries the
// first free number from 2, such as title-and-body-new2-1.  No other page has the name of the copy,
// so the build of the framework counts the copy as a slide of its own until the page is renamed.
//
// The plugin defines the global function drawSlidesCodeAddSlideMenu(menu, parent, label, insert),
// which adds a submenu of the label with the same layouts to a menu of draw.io.  An item of that
// submenu calls insert with the name of the layout and a function that makes a new page of the
// layout without a name, and inserts nothing itself.  The menu of a slide in the Slides list of
// slide-navigator.plugin.js builds its submenu Insert slide after so, and inserts the copy after
// the last step of the slide.
//
// The VS Code extension yujunhuang.drawslidescode loads the plugin from its own folder
// drawio-custom-plugins/slides/ for every drawing of a slide deck, without asking, after
// slide-name-rules.js, whose function slideNameRules splits the step off a name.
//
// Yujun Huang grants an additional permission for this file under section 7 of the GNU General
// Public License, version 3, in LICENSE-EXCEPTION.md of DrawSlidesCode.
var drawSlidesCodeAddSlideMenu = null;

Draw.loadPlugin(function (ui) {
  var templates = (window.drawSlidesCodeSettings || {}).templates || [];
  var nameRules = slideNameRules();

  window.addEventListener('message', function (evt) {
    if (evt.source !== window.opener || typeof evt.data != 'string') {
      return;
    }

    var data;

    try {
      data = JSON.parse(evt.data);
    } catch (error) {
      return;
    }

    if (data != null && data.action == 'drawSlidesCodeTemplates') {
      templates = data.templates || [];
    }
  });

  function pageNames() {
    return (ui.pages || []).map(function (page) {
      return page.getName();
    });
  }

  // The name of a copy of a layout: its name without the step, then new, a free number from 2 when
  // the name is taken, and the step 1.
  function copyName(layout) {
    var base = nameRules.splitStep(layout).name;
    var names = pageNames();

    for (var count = 1; ; count++) {
      var name = base + '-new' + (count == 1 ? '' : count) + '-1';

      if (names.indexOf(name) < 0) {
        return name;
      }
    }
  }

  // A new page of a layout, as draw.io makes the pages of an imported file: a page made from the
  // <diagram> without its id, whose root and view state updatePageRoot reads from the model, so the
  // page keeps the size, the grid, the mathematics and the background of the layout.
  function layoutPage(layout) {
    var diagram = mxUtils.parseXml(layout.xml).documentElement;
    diagram.removeAttribute('id');
    return ui.updatePageRoot(new DiagramPage(diagram));
  }

  // Inserts a copy of a layout after the current page.
  function insertLayout(layout) {
    var page = layoutPage(layout);
    page.setName(copyName(layout.name));
    ui.selectPage(ui.insertPage(page, ui.getSelectedPageIndex() + 1));
  }

  // Adds the submenu of the label with one item per layout of the templates, each of which calls
  // choose with its layout.
  function addLayoutMenu(menu, parent, label, choose) {
    var submenu = menu.addItem(label, null, null, parent, null, templates.length > 0);

    templates.forEach(function (template, index) {
      if (index > 0) {
        menu.addSeparator(submenu);
      }

      template.pages.forEach(function (layout) {
        var itemLabel = (templates.length > 1) ? template.name + ' › ' + layout.name : layout.name;
        menu.addItem(itemLabel, null, function () {
          choose(layout);
        }, submenu);
      });
    });
  }

  drawSlidesCodeAddSlideMenu = function (menu, parent, label, insert) {
    addLayoutMenu(menu, parent, label, function (layout) {
      insert(layout.name, function () {
        return layoutPage(layout);
      });
    });
  };

  ['insert', 'pages'].forEach(function (name) {
    var menu = ui.menus.get(name);

    if (menu == null) {
      return;
    }

    var funct = menu.funct;
    menu.funct = function (popup, parent) {
      funct.apply(this, arguments);

      if (ui.editor.graph.isEnabled()) {
        popup.addSeparator(parent);
        addLayoutMenu(popup, parent, 'Insert slide', insertLayout);
      }
    };
  });
});
