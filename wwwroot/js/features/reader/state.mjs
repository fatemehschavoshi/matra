/** Shared document, interaction and rendering state. */


export const readerState = {};

readerState.pdfDoc = null;

readerState.activeLoadingTask = null;

readerState.activeRenderTask = null;

readerState.fitMode = null;

readerState.failed = false;

readerState.currentPageNum = 1;

readerState.scale = 1.0;

readerState.baseViewport = null;

readerState.currentStudy = null;

readerState.currentArticle = null;

readerState.myShareId = null;

readerState.searchHits = [];

readerState.searchHitIndex = -1;

export const canvas = document.getElementById('pdfCanvas');

export const ctx = canvas.getContext('2d');

export const container = document.getElementById('pdfContainer');

export const stage = document.getElementById('pdfStage') || container;

readerState.selectedTextId = null;

readerState.selectionAnchor = null;

readerState.selectWholeDocument = false;

readerState.allTextPromise = null;

readerState.readyForActions = false;

readerState.tool = 'select';

readerState.inkColor = '#F9DC55';

readerState.inkOpacity = .45;

readerState.inkWidth = .012;

readerState.gesture = null;

readerState.preview = null;

readerState.toolBar = null;

readerState.textOnly = true;

readerState.pointerSelecting = false;

readerState.activeSettings = null;

export const colors = ['#F9DC55', '#87DF75', '#8AD8F0', '#F29BCB', '#EF6464', '#B99CF5', '#FFA94D', '#FFFFFF', '#111111', '#1D4ED8', '#16803D', '#C026D3', '#0D9488', '#8B4513', '#64748B'];

export const styles = { highlight: { color: '#F9DC55', opacity: .4, width: .018 }, ink: { color: '#1D4ED8', opacity: 1, width: .004 }, text: { color: '#111111', opacity: 1, width: .012 }, underline: { color: '#1D4ED8', opacity: 1, width: .004 }, strike: { color: '#EF6464', opacity: 1, width: .004 } };

readerState.undoStack = [];

readerState.redoStack = [];

readerState.rotation = 0;

readerState.thumbGeneration = 0;

readerState.zoomSettling = false;

readerState.anchorNavigating = false;

readerState.pageMode = 'single';

readerState.pageStrip = null;

readerState.stripObserver = null;

readerState.stripGen = 0;

readerState.stripSlots = [];

readerState.stripTimer = null;

readerState.stripSignature = '';

export const svgNS = 'http://www.w3.org/2000/svg';

export const pointRotate = (p, angle) => angle === 90 ? { x: 1 - p.y, y: p.x } : angle === 180 ? { x: 1 - p.x, y: 1 - p.y } : angle === 270 ? { x: p.y, y: 1 - p.x } : p;

readerState.exporting = false;

export const diag = window.__matraPdfDiag ||= { stages: [] };

export const bi = (fa, en) => document.documentElement.lang === 'en' ? en : fa;

readerState.renderSeq = 0;

readerState.pendingRender = null;

readerState.rendering = false;

readerState.renderPromise = null;

readerState.pageTextCache = {};

readerState.searchSeq = 0;

readerState.searchJump = 0;
