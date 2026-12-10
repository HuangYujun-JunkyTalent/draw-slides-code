// The slide numbers of the saved deck in the editor of a section file, for the slide plugins of the
// VS Code extension yujunhuang.drawslidescode.
//
// The extension sends the editor of each section file of a deck the action
// drawSlidesCodeDeckOutline with the outline of the deck, unsaved changes included: the section
// files in the order of their numbers, each with the id and the name of every page, and the section
// file of the editor.  The script numbers the pages of the outline with numberDeck of
// slide-name-rules.js, so that each page takes the number that the build gives
// it, and keeps the latest numbering.  An outline of a lower version than the one kept changes
// nothing.  A drawing that receives no outline, such as a template, has no numbering.
//
// The extension loads this file after slide-name-rules.js and before the plugins that use it, as
// SLIDE_PLUGIN_USERS of src/DrawioClient/deckSession.ts lists them, and the script defines three
// global functions.  deckNumbering()
// returns the latest numbering, or null before the first outline.  onDeckNumbering(listener) calls
// the listener with each new numbering, in the order of registration.
// onDrawSlidesCodeAction(action, listener) calls the listener with each action of that name that
// the extension sends, parsed, which the slide plugins read their actions through.
//
// The numbering holds the outline, total and everything, the totals without and with the backup
// slides, outOfForm and problem as the outline gives them, the sections, the section of
// the drawing as currentSection, and the pages of that section by their ids as pagesById.  Each
// section holds file, number, name, title, backup, current, the revision of its saved pages and
// its numbered pages, as numberDeck gives them.  A section is current when its file is the file of
// the drawing.  In the editor of the main file of a deck of slide files, which holds every page of
// the deck, every section names the main file and is current: currentSection is the first of
// them, currentSections lists them all, pagesById holds the pages of all of them, and
// sectionsByPageId gives the section of each of those pages by its id.
//
// Yujun Huang grants an additional permission for this file under section 7 of the GNU General
// Public License, version 3, in LICENSE-EXCEPTION.md of DrawSlidesCode.
var deckNumbering;
var onDeckNumbering;
var onDrawSlidesCodeAction;

(function () {
  var rules = slideNameRules();
  var listeners = [];
  var latest = null;

  function numberOutline(outline) {
    var sections = outline.problem == null && outline.sections != null ? outline.sections : [];
    var numbered = rules.numberDeck(sections);
    var result = {
      outline: outline,
      version: outline.version,
      total: numbered.total,
      everything: numbered.everything,
      outOfForm: outline.outOfForm || [],
      problem: outline.problem,
      sections: sections.map(function (section, index) {
        return {
          file: section.file,
          number: section.number,
          name: section.name,
          title: rules.titleOf(section.name),
          backup: numbered.sections[index].backup,
          current: section.file == outline.currentFile,
          revision: section.revision,
          pages: numbered.sections[index].pages
        };
      }),
      currentSection: null,
      currentSections: [],
      pagesById: {},
      sectionsByPageId: {}
    };

    result.sections.forEach(function (section) {
      if (section.current) {
        result.currentSection = result.currentSection || section;
        result.currentSections.push(section);
        section.pages.forEach(function (page) {
          if (page.id != null) {
            result.pagesById[page.id] = page;
            result.sectionsByPageId[page.id] = section;
          }
        });
      }
    });

    return result;
  }

  // The extension writes the name of the action first, so a test of the start of the text keeps
  // the load and the merge of a whole drawing, which reach every listener of the page, from a
  // parse of their text.
  onDrawSlidesCodeAction = function (action, listener) {
    var prefix = '{"action":' + JSON.stringify(action);

    window.addEventListener('message', function (evt) {
      if (evt.source !== window.opener || typeof evt.data != 'string' ||
        evt.data.slice(0, prefix.length) != prefix) {
        return;
      }

      var data;

      try {
        data = JSON.parse(evt.data);
      } catch (error) {
        return;
      }

      if (data != null && data.action == action) {
        listener(data);
      }
    });
  };

  onDrawSlidesCodeAction('drawSlidesCodeDeckOutline', function (data) {
    var outline = data.outline;

    if (outline == null || (latest != null && outline.version < latest.version)) {
      return;
    }

    latest = numberOutline(outline);
    listeners.forEach(function (listener) {
      try {
        listener(latest);
      } catch (error) {
        console.error('deck-numbering.js: a listener failed on the new numbering', error);
      }
    });
  });

  deckNumbering = function () {
    return latest;
  };

  onDeckNumbering = function (listener) {
    listeners.push(listener);
  };
})();
