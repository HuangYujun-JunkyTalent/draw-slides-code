// The settings of a deck that the slide plugins follow without a reload of the draw.io editor, for
// the slide plugins of the VS Code extension yujunhuang.drawslidescode.
//
// The extension gives the plugins the settings in window.drawSlidesCodeSettings when the editor
// loads.  After a change of the settings "drawSlidesCode.colors", "drawSlidesCode.deckStyles",
// "drawSlidesCode.listStyles", "drawSlidesCode.listMarkers", "drawSlidesCode.customColorSchemes",
// "drawSlidesCode.presetColors", "drawSlidesCode.colorNames" or "drawSlidesCode.undoHistorySize" of
// the drawing, the extension sends the action drawSlidesCodeSettings, whose settings are colors,
// listStyles, listMarkers, mathDefinitions, presetColors, colorNames, colorSchemes, styles and
// undoHistorySize, with each name of a color in listStyles and colorSchemes replaced by its value,
// and words, those of the key words of the settings file of the deck, whose change it sends as
// well.  The script copies them into window.drawSlidesCodeSettings and calls every listener with
// them, in the order of registration.
//
// The extension loads this file before math-definitions.plugin.js, deck-colors.plugin.js,
// deck-color-links.plugin.js, deck-colors-section.plugin.js, deck-styles-section.plugin.js,
// list-styles.plugin.js, undo-history.plugin.js and slide-navigator.plugin.js, and the script
// defines the one global function onSlideSettingsChange.
var onSlideSettingsChange = (function () {
  var listeners = [];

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

    if (data == null || data.action != 'drawSlidesCodeSettings' || data.settings == null) {
      return;
    }

    window.drawSlidesCodeSettings = Object.assign({}, window.drawSlidesCodeSettings, data.settings);
    listeners.forEach(function (listener) {
      try {
        listener(data.settings);
      } catch (error) {
        console.error('slide-settings.js: a listener failed on the new settings', error);
      }
    });
  });

  return function (listener) {
    listeners.push(listener);
  };
})();
