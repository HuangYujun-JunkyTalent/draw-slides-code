// The rules of the names of the pages and of the section files of a deck of the VS Code extension
// yujunhuang.drawslidescode, which number the slides and give each slide its title.
//
// The header of src/deck/deckFiles.ts of the extension explains the names of a deck, and in short:
// a page named point-wise-probability-2 shows step 2 of the slide point-wise-probability, and a
// name that ends in no -<step> is step 1.  Pages that follow one another under one name are one
// slide with one number, also when the steps run on into the next section file.  A page whose name
// ends in -hide takes no number.  The backup slides are the pages of a section file whose name
// contains backup-slides, and the shown pages of any file from a page whose slide name contains
// backup-slides on, such as section-backup-slides-1 in a deck of one file.  They go on with the
// numbers and stay out of the total: in a deck of 40 slides and 14 backup slides,
// %slide%/%slides% reads 20/40 on a slide of the talk and 41/40-54 on the first backup slide.
//
// The build of the extension, src/deck/deckFiles.ts and src/deck/deckAssembly.ts, bundles this file
// through require, numbers the slides of the HTML file and of the PDF with these rules, and warns
// about a slide name that starts two slides and about steps out of order with them.  The plugins
// of the editor number the slides of the deck with the same rules, so that the editor and the
// built formats give a slide one number and one title, and check a move of a slide for the same
// warnings.
//
// The extension loads this file before the plugins that use it, as SLIDE_PLUGIN_USERS of
// src/DrawioClient/deckSession.ts lists them, and the script defines the one global function
// slideNameRules, which returns the rules on plain strings and arrays.
//
// Yujun Huang grants an additional permission for this file under section 7 of the GNU General
// Public License, version 3, in LICENSE-EXCEPTION.md of DrawSlidesCode.
function slideNameRules() {
  var STEP = /^(.+)-(\d+)$/;
  var HIDDEN = '-hide';
  var BACKUP = 'backup-slides';
  var SLIDE_TOKEN = '%slide%';
  var SLIDES_TOKEN = '%slides%';

  // The name of the slide that a page shows a step of, and the step, the final number of the name
  // or else 1.
  function splitStep(pageName) {
    var match = STEP.exec(pageName);

    return match != null ? {name: match[1], step: parseInt(match[2], 10)} :
      {name: pageName, step: 1};
  }

  // Whether the page stays out of the deck, its name ending in -hide.
  function isHidden(pageName) {
    return pageName.slice(-HIDDEN.length) == HIDDEN;
  }

  // The name of the page without the -hide of a hidden page, whose slide name and title come from
  // the rest: plot-2-hide shows step 2 of the slide plot, out of the deck.
  function shownName(pageName) {
    return isHidden(pageName) ? pageName.slice(0, -HIDDEN.length) : pageName;
  }

  // The name of the page with -hide after it, which keeps the page out of the deck, or the name of
  // a hidden page as it is.
  function hiddenName(pageName) {
    return isHidden(pageName) ? pageName : pageName + HIDDEN;
  }

  // Whether the section file holds backup slides, its name containing backup-slides.
  function isBackupSection(sectionName) {
    return sectionName.indexOf(BACKUP) >= 0;
  }

  // Whether each shown page is a backup slide, given the section name and the slide name of each
  // shown page of the whole deck in order: its section name contains backup-slides, or the slide
  // name of the page or of a page before it in the same section contains backup-slides.  The pages
  // of one section follow one another, so a new section name ends the backup slides of a page.
  function backupFlags(sectionNames, slideNames) {
    var backup = false;

    return slideNames.map(function (name, index) {
      if (index == 0 || sectionNames[index] != sectionNames[index - 1]) {
        backup = isBackupSection(sectionNames[index]);
      }

      backup = backup || name.indexOf(BACKUP) >= 0;

      return backup;
    });
  }

  // Whether each page starts a slide, given the slide names of the shown pages of the whole deck in
  // order: its slide name differs from the one of the page before it.
  function slideStarts(slideNames) {
    return slideNames.map(function (name, index) {
      return index == 0 || name != slideNames[index - 1];
    });
  }

  // The slide number of each page, given the slide names of the shown pages of the whole deck in
  // order, and the total with the backup slides.
  function numberSlides(slideNames) {
    var numbers = [];
    var number = 0;

    slideStarts(slideNames).forEach(function (start) {
      number += start ? 1 : 0;
      numbers.push(number);
    });

    return {numbers: numbers, total: number};
  }

  // The slide names that start more than one slide, each with the slide numbers that it starts, in
  // the order of their first slides, given the slide names of the shown pages of the whole deck in
  // order: x, y, x gives x with the slides 1 and 3.  The build warns about each of them.
  function repeatedNames(slideNames) {
    var numbers = numberSlides(slideNames).numbers;
    var found = [];
    var byName = Object.create(null);

    slideStarts(slideNames).forEach(function (start, index) {
      var name = slideNames[index];

      if (start) {
        if (!(name in byName)) {
          byName[name] = {name: name, numbers: []};
          found.push(byName[name]);
        }

        byName[name].numbers.push(numbers[index]);
      }
    });

    return found.filter(function (entry) {
      return entry.numbers.length > 1;
    });
  }

  // The slides whose steps do not run 1, 2, 3 in page order, each with its number, its slide name
  // and its steps, in the order of the slides, given the slide names and the steps of the shown
  // pages of the whole deck in order.  A hidden page counts no step, so the pages plot-1,
  // plot-2-hide and plot-3 give the slide plot the steps 1 and 3.  The build warns about each of
  // them.
  function stepProblems(slideNames, steps) {
    var numbers = numberSlides(slideNames).numbers;
    var slides = [];

    slideNames.forEach(function (name, index) {
      var slide = slides[slides.length - 1];

      if (slide == null || slide.number != numbers[index]) {
        slide = {number: numbers[index], name: name, steps: []};
        slides.push(slide);
      }

      slide.steps.push(steps[index]);
    });

    return slides.filter(function (slide) {
      return slide.steps.some(function (step, index) {
        return step != index + 1;
      });
    });
  }

  // The number of slides that are no backup slides, given the slide number of each shown page and
  // whether the page is a backup slide, which is the total that the deck shows.
  function mainTotal(numbers, backupFlags) {
    var seen = {};
    var count = 0;

    numbers.forEach(function (number, index) {
      if (!backupFlags[index] && !seen[number]) {
        seen[number] = true;
        count++;
      }
    });

    return count;
  }

  // The texts that %slide% and %slides% take on a slide: its number, and the total, followed on a
  // backup slide by the total with the backup slides.
  function numberLabels(number, total, everything, isBackup) {
    return {slide: String(number), slides: isBackup ? total + '-' + everything : String(total)};
  }

  // Whether the text holds %slide% or %slides%, which the slide number replaces.
  function holdsNumberTokens(text) {
    return typeof text == 'string' && (text.indexOf(SLIDE_TOKEN) >= 0 || text.indexOf(SLIDES_TOKEN) >= 0);
  }

  // The text with %slide% and %slides% replaced by the labels of numberLabels.
  function fillNumbers(text, labels) {
    return text.split(SLIDE_TOKEN).join(labels.slide).split(SLIDES_TOKEN).join(labels.slides);
  }

  // A title read from a slide name or a section name: point-wise-probability becomes
  // Point wise probability.
  function titleOf(name) {
    var words = name.replace(/-/g, ' ').trim();

    return words.slice(0, 1).toUpperCase() + words.slice(1) || name;
  }

  // The numbers of a whole deck, given its sections in order, each with its name and its pages in
  // the order of their tabs, and each page with its name and, when it has one, its id.  The result
  // holds total and everything, the totals without and with the backup slides, and the sections in
  // the same order, each with backup, whether its name makes it a backup section, and its pages.
  // Each page holds its id, its name, its slide name and the step of its name, read from its
  // shownName, and hidden.  A shown page also holds backup, as backupFlags gives it, its number, its
  // labels, whether it starts its slide, and its place among the shown pages of its slide,
  // stepIndex of stepCount.  A hidden page holds false in backup and null in place of the number
  // and the labels.
  function numberDeck(sections) {
    var shown = [];
    var shownSections = [];
    var numbered = sections.map(function (section) {
      var backup = isBackupSection(section.name);

      return {
        backup: backup,
        pages: section.pages.map(function (page) {
          var split = splitStep(shownName(page.name));
          var entry = {
            id: page.id,
            name: page.name,
            slideName: split.name,
            step: split.step,
            hidden: isHidden(page.name),
            backup: false,
            number: null,
            labels: null,
            starts: false,
            stepIndex: 0,
            stepCount: 0
          };

          if (!entry.hidden) {
            shown.push(entry);
            shownSections.push(section.name);
          }

          return entry;
        })
      };
    });
    var slideNames = shown.map(function (entry) {
      return entry.slideName;
    });
    var numbers = numberSlides(slideNames);
    var starts = slideStarts(slideNames);
    var backups = backupFlags(shownSections, slideNames);
    var total = mainTotal(numbers.numbers, backups);
    var counts = {};

    shown.forEach(function (entry, index) {
      entry.backup = backups[index];
      entry.number = numbers.numbers[index];
      entry.labels = numberLabels(entry.number, total, numbers.total, entry.backup);
      entry.starts = starts[index];
      counts[entry.number] = (counts[entry.number] || 0) + 1;
      entry.stepIndex = counts[entry.number];
    });
    shown.forEach(function (entry) {
      entry.stepCount = counts[entry.number];
    });

    return {total: total, everything: numbers.total, sections: numbered};
  }

  return {
    splitStep: splitStep,
    isHidden: isHidden,
    shownName: shownName,
    hiddenName: hiddenName,
    isBackupSection: isBackupSection,
    backupFlags: backupFlags,
    slideStarts: slideStarts,
    numberSlides: numberSlides,
    repeatedNames: repeatedNames,
    stepProblems: stepProblems,
    mainTotal: mainTotal,
    numberLabels: numberLabels,
    holdsNumberTokens: holdsNumberTokens,
    fillNumbers: fillNumbers,
    titleOf: titleOf,
    numberDeck: numberDeck
  };
}

// The build of the extension bundles the file through require, while the editor, where module is
// undefined, loads it as a script.
if (typeof module == 'object' && module.exports) {
  module.exports = slideNameRules;
}
