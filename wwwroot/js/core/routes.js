/**
 * routes.js — Route Registry (single source of truth, Stage 11 §13).
 *
 * BUG-17 fix: the approved Route Registry lives HERE, in one place; no page
 * or feature script may hand-build a URL with an id ever again. Razor pages
 * keep their @page templates aligned with this table (verified by
 * scripts/test-route-registry.js).
 */
(function () {
    'use strict';

    var R = {
        // ---- public ----
        home: '/',
        about: '/about',
        help: '/help',
        faq: '/faq',
        contact: '/contact',
        privacy: '/privacy',
        terms: '/terms',
        blog: '/blog',
        blogPost: function (slug) { return '/blog/' + encodeURIComponent(String(slug || '')); },

        // ---- account ----
        login: '/account/login',
        register: '/account/register',
        profile: '/account/profile',
        logout: '/account/logout',

        // ---- researcher: articles ----
        articles: '/researcher/articles',
        articleCreate: '/researcher/articles/create',
        articleArchive: '/researcher/articles/archive',
        articleDetails: function (id) { return '/researcher/articles/details/' + id; },
        articleEdit: function (id) { return '/researcher/articles/edit/' + id; },
        articleSharing: function (id) { return '/researcher/articles/sharing/' + id; },
        articleDiscussion: function (id) { return '/researcher/articles/discussion/' + id; },

        // ---- researcher: studies ----
        studies: '/researcher/studies',
        studiesHistory: '/researcher/studies/history',
        studyDetails: function (id) { return '/researcher/studies/details/' + id; },
        studyStart: function (articleId) { return '/researcher/studies?start=' + articleId; },

        // ---- researcher: collaboration ----
        sharing: '/researcher/sharing',
        reviewGrants: '/researcher/reviewgrants',
        dashboard: '/researcher/dashboard',

        // ---- supervisor ----
        supervisorReviews: '/supervisor/reviews',
        supervisorReview: function (grantId) { return '/supervisor/reviews/' + grantId; },

        // ---- administrator ----
        adminDashboard: '/admin/dashboard',
        adminUsers: '/admin/users',
        adminCategories: '/admin/categories',
        adminReports: '/admin/reports',
        adminReportUsers: '/admin/reports/users',
        adminReportArticles: '/admin/reports/articles',
        adminReportStudies: '/admin/reports/studies',
        adminReportCollaboration: '/admin/reports/collaboration',
        // ---- reader / errors ----
        reader: function (articleId) { return '/reader/' + articleId; },
        err403: '/errors/403',
        err404: '/errors/404',
        err500: '/errors/500',
        errInactive: '/errors/inactive-account'
    };

    window.SAS = window.SAS || {};
    window.SAS.routes = R;
    window.sasRoute = function (name) {
        var fn = R[name];
        if (!fn) throw new Error('Unknown route: ' + name);
        return typeof fn === 'function' ? fn.apply(null, [].slice.call(arguments, 1)) : fn;
    };
})();
