/**
 * chartjs-helpers-shim.js — chartjs-plugin-zoom 2.2.0 reads the legacy
 * `Chart.helpers` namespace at load time (Chart.js 3 API). Chart.js 4
 * dropped window.Chart.helpers, so without this shim the plugin crashes
 * with "Cannot read properties of undefined (reading 'helpers')" and takes
 * the whole report page's charts down with it.
 * Must be loaded AFTER chart.umd.min.js and BEFORE chartjs-plugin-zoom.min.js.
 */
(function (global) {
    'use strict';
    if (!global.Chart) return;
    if (!global.Chart.helpers) {
        var helpers = {};
        // the plugin only uses a handful of these; provide them from the
        // Chart.js 4 registry/ES module surface available on window.Chart.
        ['clone', 'extend', 'merge', 'each', 'callback', 'getRelativePosition',
         'requestAnimFrame', 'throttle', 'fontString', 'toLineHeight',
         'resolve'].forEach(function (name) {
            helpers[name] = global.Chart[name] ? function (a, b, c, d, e, f) {
                return global.Chart[name](a, b, c, d, e, f);
            } : function () {};
        });
        global.Chart.helpers = helpers;
    }
})(window);
