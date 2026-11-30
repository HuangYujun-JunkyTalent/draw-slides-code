// The functions, the values, the events and the fields of draw.io that the plugins of the repository
// wrap, call, read, write or listen to, checked in the draw.io editor of the submodule without the
// plugins, so that an update of draw.io that renames or removes one fails here with its name.
//
// A plugin that wraps a function of draw.io keeps the editor running when the function is gone,
// because its wrap is a function itself, so the editor runs here without any plugin.  The plugins
// are those of drawio-custom-plugins/slides/ and drawio-custom-plugins/src/.  A plugin that wraps,
// calls, reads or writes a new member of draw.io, or listens to a new event, adds it to the tables
// below.
const assert = require("node:assert/strict");
const { after, test } = require("node:test");
const { loadTsModule } = require("../loadTsModule");
const { page, drawing } = require("./deckHelpers");
const { serveEditor, loadEditor } = require("./editorServer");

const browser = loadTsModule("deck/deckBrowser.ts");

/**
 * Each function of draw.io that a plugin wraps or calls, as an expression of `ui`, the editor,
 * and `graph`, its graph, with the plugins that use it. `Editor.MathJaxRender` is left out,
 * because it exists once MathJax has loaded, and math-definitions.plugin.js checks it itself.
 */
const FUNCTIONS = [
	["ui.editor.getGraphXml", "view-position, page-attribute-order, slide-navigator, undo-history"],
	["ui.getFileData", "undo-history"],
	["ui.editor.undoManager.clear", "deck-color-links, deck-styles-section"],
	["ui.editor.undoManager.undoableEditHappened", "undo-history"],
	["ui.editor.undoManager.undo", "undo-history"],
	["ui.editor.undoManager.redo", "undo-history"],
	["ui.editor.undoManager.addListener", "undo-history"],
	["ui.format.refresh", "deck-colors, deck-colors-section, deck-styles-section, list-styles"],
	["ui.fireEvent", "deck-colors-section"],
	["ui.getSelectionState", "deck-colors-section"],
	["ui.pickColorModal", "deck-colors-section"],
	["ui.showDialog", "deck-styles-section, slide-numbers, slide-navigator, propertiesDialog"],
	["ui.hideDialog", "slide-numbers, propertiesDialog"],
	["ui.addListener", "slide-numbers, slide-navigator, undo-history"],
	["ui.editor.addListener", "slide-numbers, slide-navigator"],
	["ui.currentPage.getId", "slide-numbers, slide-navigator, undo-history"],
	["ui.currentPage.getName", "slide-navigator, undo-history"],
	["ui.currentPage.isNodeStale", "slide-navigator"],
	["ui.createPageGraph", "slide-navigator"],
	["ui.createTemporaryGraph", "slide-navigator"],
	["ui.editor.convertImages", "slide-navigator"],
	["ui.menus.addMenuItem", "slide-navigator"],
	["ui.actions.put", "slide-navigator"],
	["ui.toggleShapesPanel", "slide-navigator"],
	["ui.windowResized", "slide-navigator"],
	["ui.actions.get('toggleShapes').funct", "slide-navigator"],
	["ui.actions.get('toggleShapes').setSelectedCallback", "slide-navigator"],
	["Action", "slide-navigator"],
	["Action.prototype.setToggleAction", "slide-navigator"],
	["Action.prototype.setSelectedCallback", "slide-navigator"],
	["WrapperWindow", "slide-navigator"],
	["mxWindow.prototype.setVisible", "slide-navigator"],
	["mxWindow.prototype.isVisible", "slide-navigator"],
	["mxWindow.prototype.setLocation", "slide-navigator"],
	["mxWindow.prototype.fit", "slide-navigator"],
	["mxWindow.prototype.addListener", "slide-navigator"],
	["Editor.createSvgDataUri", "slide-navigator"],
	["Editor.loadMath", "slide-navigator"],
	["mxCodec", "slide-navigator"],
	["mxGraphModel", "slide-navigator"],
	["mxUtils.getXml", "slide-navigator"],
	["mxUtils.getPrettyXml", "undo-history"],
	["EditorUi.removeChildNodes", "undo-history"],
	["ui.copyImage", "slide-numbers"],
	["ui.copySvg", "slide-numbers"],
	["ui.exportImage", "slide-numbers"],
	["ui.exportSvg", "slide-numbers"],
	["ui.actions.get('copyAsImage').funct", "slide-numbers"],
	["ui.sidebar.createThumb", "deck-styles-section"],
	["ui.setMathEnabled", "math-definitions"],
	["ui.menus.get", "insert-slide, menu-entries"],
	["ui.menus.get('insert').funct", "insert-slide"],
	["ui.menus.get('pages').funct", "insert-slide"],
	["ui.menus.addMenuItems", "menu-entries, slide-navigator"],
	["ui.actions.addAction", "menu-entries"],
	["ui.actions.get('save').funct", "propertiesDialog"],
	["ui.actions.get('renamePage').funct", "slide-navigator"],
	["ui.actions.get('duplicatePage').funct", "slide-navigator"],
	["ui.actions.get('removePage').funct", "slide-navigator"],
	["ui.importLocalFile", "menu-entries"],
	["ui.getSelectedPageIndex", "insert-slide"],
	["ui.insertPage", "insert-slide, slide-navigator"],
	["ui.removePage", "slide-navigator"],
	["ui.popupTabMenu", "slide-navigator"],
	["ui.setCurrentMenu", "slide-navigator"],
	["ui.resetCurrentMenu", "slide-navigator"],
	["ui.hideCurrentMenu", "slide-navigator"],
	["mxPopupMenu", "slide-navigator"],
	["mxPopupMenu.prototype.hideMenu", "slide-navigator"],
	["ui.selectPage", "insert-slide, slide-navigator, undo-history"],
	["ui.getPageById", "slide-navigator, undo-history"],
	["ui.movePages", "slide-navigator"],
	["ui.confirm", "slide-navigator"],
	["ui.alert", "slide-navigator"],
	["RenamePage", "slide-navigator"],
	["FilenameDialog", "slide-navigator"],
	["ui.currentPage.setName", "insert-slide, slide-navigator, undo-history"],
	["SelectPage", "undo-history"],
	["MovePage.prototype.execute", "undo-history"],
	["RenamePage.prototype.execute", "undo-history"],
	["ChangePage.prototype.execute", "undo-history"],
	["ui.updatePageRoot", "insert-slide, slide-navigator"],
	["DiagramPage", "insert-slide, slide-navigator"],
	["DrawioFile.prototype.mergeFile", "deck-color-links, undo-history"],
	["ui.getCurrentFile().getShadowPages", "undo-history"],
	["ui.getCurrentFile().setShadowPages", "undo-history"],
	["ui.clonePages", "undo-history"],
	["ui.actions.get('undo').funct", "undo-history"],
	["ui.actions.get('redo').funct", "undo-history"],
	["Graph.setTextColor", "deck-color-links"],
	["Graph.removeTextColors", "deck-color-links"],
	["Graph.sanitizeHtml", "deck-color-links"],
	["StyleFormatPanel.prototype.init", "deck-colors-section, deck-styles-section"],
	["DiagramStylePanel.prototype.init", "deck-colors-section, deck-styles-section"],
	["TextFormatPanel.prototype.init", "deck-colors-section"],
	["TextFormatPanel.prototype.addFont", "list-styles"],
	["graph.getCellStyle", "click-through"],
	["graph.postProcessCellStyle", "deck-pictures, deck-color-links"],
	["graph.getLabel", "deck-color-links, linkSelectedNodeWithData"],
	["graph.getPageLayout", "single-page"],
	["graph.saveViewState", "page-attribute-order, slide-navigator"],
	["graph.dblClick", "media"],
	["graph.refresh", "click-through, deck-color-links, deck-pictures, math-definitions, media, single-page, slide-numbers, slide-navigator"],
	["graph.convertValueToString", "slide-numbers"],
	["graph.getPreferredSizeForCell", "slide-numbers"],
	["graph.updateAutosizeTextFontSize", "slide-numbers"],
	["graph.getSvg", "slide-numbers, slide-navigator"],
	["graph.cellRenderer.getLabelValue", "slide-numbers"],
	["graph.isHtmlLabel", "deck-color-links"],
	["graph.isEditing", "deck-colors-section, media, slide-numbers, slide-navigator"],
	["graph.stopEditing", "slide-navigator"],
	["graph.isEnabled", "insert-slide, slide-navigator"],
	["graph.getCurrentCellStyle", "deck-colors-section"],
	["graph.getFillColorKey", "deck-colors-section"],
	["graph.isEdgeLabelCell", "deck-colors-section"],
	["graph.isFillState", "deck-colors-section"],
	["graph.setCellStyles", "deck-colors-section"],
	["graph.setEditingFontColor", "deck-colors-section"],
	["graph.updateLabelElements", "deck-colors-section"],
	["graph.getStylesheet", "deck-styles-section"],
	["graph.getSelectionCells", "deck-styles-section, media, slide-numbers"],
	["graph.isSelectionEmpty", "slide-numbers"],
	["graph.getSelectionModel", "media, linkSelectedNodeWithData, liveshare"],
	["graph.addListener", "deck-color-links, media, linkSelectedNodeWithData"],
	["graph.addMouseListener", "liveshare"],
	["graph.getRubberband", "liveshare"],
	["graph.insertVertex", "linkSelectedNodeWithData"],
	["graph.cellEditor.startEditing", "edit-at-click, list-styles, language-check"],
	["graph.cellEditor.stopEditing", "language-check"],
	["graph.cellEditor.isContentEditing", "deck-colors-section, list-styles"],
	["graph.cellEditor.saveSelection", "deck-colors-section"],
	["graph.cellEditor.restoreSelection", "deck-colors-section"],
	["graph.cellEditor.resize", "list-styles"],
	["graph.cellRenderer.redraw", "media"],
	["graph.cellRenderer.destroy", "media"],
	["graph.cellRenderer.insertStateAfter", "media"],
	["graph.view.getDrawPane", "media"],
	["graph.view.getOverlayPane", "media"],
	["graph.view.getState", "deck-colors-section, media"],
	["graph.getModel().setStyle", "deck-color-links, deck-styles-section"],
	["graph.getModel().getStyle", "deck-color-links, deck-styles-section"],
	["graph.getModel().getValue", "deck-color-links"],
	["graph.getModel().setValue", "deck-color-links, linkSelectedNodeWithData"],
	["graph.getModel().getDescendants", "deck-color-links, slide-numbers"],
	["graph.getModel().getRoot", "slide-numbers"],
	["graph.getModel().addListener", "slide-navigator"],
	["graph.getModel().beginUpdate", "deck-styles-section, slide-navigator, linkSelectedNodeWithData"],
	["graph.getModel().endUpdate", "deck-styles-section, slide-navigator, linkSelectedNodeWithData"],
	["graph.getModel().execute", "slide-navigator"],
	["graph.getModel().isVertex", "click-through, media, linkSelectedNodeWithData"],
	["mxResources.get", "deck-colors-section, deck-styles-section, list-styles"],
	["mxUtils.button", "deck-colors-section, deck-styles-section, slide-numbers"],
	["mxUtils.getTextContent", "deck-styles-section"],
	["mxUtils.isNode", "deck-color-links, media, linkSelectedNodeWithData"],
	["mxUtils.indexOf", "undo-history"],
	["mxUtils.parseXml", "insert-slide"],
	["mxUtils.setStyle", "deck-color-links"],
	["mxUtils.trim", "deck-colors-section, deck-styles-section"],
	["mxUtils.write", "deck-colors-section, deck-styles-section, list-styles, slide-numbers, slide-navigator"],
	["mxUtils.createXmlDocument", "linkSelectedNodeWithData, slide-navigator"],
	["mxEvent.addGestureListeners", "deck-colors-section"],
	["mxEvent.addListener", "deck-colors-section"],
	["mxEvent.consume", "deck-colors-section, deck-styles-section, media"],
];

/** Each value of draw.io that a plugin reads or replaces, as an expression, with the plugins that use it. */
const VALUES = [
	["ColorDialog.prototype.presetColors", "deck-colors"],
	["ColorDialog.prototype.colorNames", "deck-colors"],
	["StyleFormatPanel.prototype.defaultColorSchemes", "deck-colors"],
	["Graph.backupStyleAttribute", "deck-color-links, deck-colors-section"],
	["ui.emptyDiagramXml", "math-definitions"],
	["ui.pages", "insert-slide, deck-styles-section, slide-navigator, undo-history"],
	["ui.currentPage", "deck-styles-section, slide-numbers, slide-navigator, undo-history"],
	["ui.editor.undoManager.history", "undo-history"],
	["ui.editor.undoManager.indexOfNextAdd", "undo-history"],
	["ui.editor.undoManager.size", "undo-history"],
	["ui.sidebarContainer", "slide-navigator"],
	["ui.container", "slide-navigator"],
	["ui.diagramContainer", "slide-navigator"],
	["ui.hsplitPosition", "slide-navigator"],
	["mxConstants.VERTEX_SELECTION_COLOR", "slide-navigator"],
	["mxConstants.NS_SVG", "slide-navigator"],
	["graph.defaultMathEnabled", "math-definitions"],
	["graph.cellEditor.textarea", "deck-colors-section, edit-at-click, list-styles, language-check, undo-history"],
	["graph.container", "edit-at-click, media"],
	["graph.view.scale", "media"],
	["graph.getModel().cells", "deck-styles-section, linkSelectedNodeWithData"],
];

/**
 * Each event of draw.io that a plugin listens to, as the name of a key of `mxEvent`, with the
 * object that fires it and the plugins that use it. The editor fires each event of a graph, of its
 * selection, of its rubber band, of its model or of its undo history here, through the steps that
 * the test takes.
 */
const EVENTS = [
	["CELLS_ADDED", "graph", "deck-color-links"],
	["START_EDITING", "graph", "media"],
	["DOUBLE_CLICK", "graph", "linkSelectedNodeWithData"],
	["CHANGE", "selection", "media, linkSelectedNodeWithData, liveshare"],
	["CHANGE", "model", "slide-navigator"],
	["UPDATE", "rubberband", "liveshare"],
	["RESET", "rubberband", "liveshare"],
	["ADD", "undoManager", "undo-history"],
];

/**
 * Each event that a plugin fires for a listener of draw.io, with the object that fires it, the
 * editor `ui` or its `ui.editor`, and the plugins that fire it.
 */
const FIRED_EVENTS = [["styleChanged", "ui", "deck-colors-section"]];

/**
 * Each field of an object of draw.io that a plugin reads or writes, with the expression of `ui`
 * and `graph` that gives the object, the names of the fields, and the plugins that use them.  The
 * test reads the fields after one edit of the graph and one dialog shown and hidden, and a field
 * may come from the prototype of the object.
 */
const FIELDS = [
	["new MovePage(ui, 0, 1)", ["ui", "oldIndex", "newIndex"], "undo-history"],
	["new RenamePage(ui, ui.currentPage, 'x')", ["ui", "page", "previous"], "undo-history"],
	["new ChangePage(ui, ui.currentPage, ui.currentPage, 0)", ["ui", "relatedPage", "index"], "undo-history"],
	["ui.editor.undoManager.history[0]", ["changes", "die"], "undo-history"],
	["ui", ["dialogs"], "undo-history"],
	["ui.currentPage", ["node"], "slide-navigator, undo-history"],
	["graph", ["eventListeners"], "undo-history"],
	["graph.getModel()", ["eventListeners"], "undo-history"],
];

const browserStarts = browser.launchBrowser().then(
	(launched) => launched,
	() => undefined
);

after(async () => {
	await (await browserStarts)?.close();
});

test("each function, value, event and field of draw.io that the plugins use exists in the editor of the submodule", async (t) => {
	const launched = await browserStarts;
	if (launched === undefined) {
		t.skip("no headless browser starts on this machine");
		return;
	}
	const server = await serveEditor();
	t.after(() => server.close());
	const baseUrl = `http://127.0.0.1:${server.address().port}`;
	const editorPage = await launched.newPage({ viewport: { width: 1400, height: 900 } });
	t.after(() => editorPage.close());

	await loadEditor(editorPage, async () => {
		// Without offline=1, draw.io installs Draw.loadPlugin, and stealth=1 keeps it off the network.
		await editorPage.goto(
			`${baseUrl}/index.html?embed=1&proto=json&spin=0&stealth=1&pwa=0&lang=en&dev=0&ui=kennedy`
		);
		await editorPage.waitForFunction(() => typeof window.Draw === "object" && window.Draw.loadPlugin);
		await editorPage.addScriptTag({
			content: "Draw.loadPlugin(function (ui) { window.testUi = ui; });",
		});
		await editorPage.waitForFunction(() => window.testUi !== undefined);
	});

	const found = await editorPage.evaluate(
		({ functions, values, events, firedEvents, fields, file }) => {
			const ui = window.testUi;
			ui.fileLoaded(new LocalFile(ui, file, "deck.drawio", true));
			const graph = ui.editor.graph;
			const read = (expression) => {
				try {
					return new Function("ui", "graph", `return ${expression};`)(ui, graph);
				} catch (error) {
					return undefined;
				}
			};

			// The steps that fire the events of the graph and of its selection, recorded by name.
			const fired = { graph: [], selection: [], rubberband: [], model: [], undoManager: [] };
			const record = (source, kind) => {
				const fire = source.fireEvent;
				source.fireEvent = function (evt, sender) {
					fired[kind].push(evt.getName());
					return fire.apply(this, arguments);
				};
			};
			record(graph, "graph");
			record(graph.getSelectionModel(), "selection");
			record(graph.getRubberband(), "rubberband");
			record(graph.getModel(), "model");
			record(ui.editor.undoManager, "undoManager");
			const cell = graph.insertVertex(graph.getDefaultParent(), null, "label", 10, 10, 100, 40);
			graph.setSelectionCell(cell);
			graph.dblClick(new MouseEvent("dblclick"), cell);
			graph.stopEditing(true);
			graph.getRubberband().start(0, 0);
			graph.getRubberband().update(50, 50);
			graph.getRubberband().reset();
			ui.showDialog(document.createElement("div"), 100, 100, true, false);
			ui.hideDialog();

			const listened = { ui: ui.eventListeners || [], "ui.editor": ui.editor.eventListeners || [] };
			return {
				functions: functions.filter(([expression]) => typeof read(expression) != "function"),
				values: values.filter(([expression]) => read(expression) === undefined),
				events: events.filter(
					([name, source]) =>
						typeof mxEvent[name] != "string" || !fired[source].includes(mxEvent[name])
				),
				firedEvents: firedEvents.filter(([name, source]) => !listened[source].includes(name)),
				fields: fields.filter(([expression, names]) => {
					const object = read(expression);
					return object == null || names.some((name) => !(name in object));
				}),
			};
		},
		{
			functions: FUNCTIONS,
			values: VALUES,
			events: EVENTS,
			firedEvents: FIRED_EVENTS,
			fields: FIELDS,
			file: drawing(page("first-1"), page("second-1")),
		}
	);

	assert.deepEqual(found, { functions: [], values: [], events: [], firedEvents: [], fields: [] });
});
