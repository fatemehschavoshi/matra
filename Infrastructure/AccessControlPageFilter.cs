using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;

namespace Matra.Infrastructure;

/// <summary>
/// Global access-control filter for Razor Pages (BR-43:
/// "بررسی مجوز در هر درخواست" — every request must be checked).
///
/// Conventions (mock session auth — keys written by Login.cshtml.cs),
/// aligned with the Stage-11 Route Registry:
///   • Anonymous pages:  / · /about · /help · /faq · /contact · /privacy ·
///                       /terms · /blog/* · /account/login|register|logout ·
///                       /errors/* (403, 404, 500, inactive-account)
///   • Authenticated:    /researcher/* · /reader/* ·
///                       /account/profile
///   • Supervisor role:  /supervisor/*
///   • Administrator:     /admin/*
///
/// Not authenticated  → redirect to /account/login?returnUrl=…
/// Wrong role         → redirect to /errors/403
/// </summary>
public class AccessControlPageFilter : IAsyncPageFilter
{
    private static readonly string[] AnonymousExact =
    {
        "/", "/index", "/about", "/help", "/faq", "/contact", "/privacy", "/terms",
        "/errors/403", "/errors/404", "/errors/500", "/errors/inactive-account",
        "/account/login", "/account/register", "/account/logout"
    };

    private static readonly string[] AnonymousPrefixes =
    {
        "/blog"
    };

    private static readonly string[] SupervisorPrefixes = { "/supervisor" };
    private static readonly string[] AdminPrefixes = { "/admin" };

    public Task OnPageHandlerSelectionAsync(PageHandlerSelectedContext context)
    {
        return Task.CompletedTask;
    }

    public async Task OnPageHandlerExecutionAsync(PageHandlerExecutingContext context, PageHandlerExecutionDelegate next)
    {
        var http = context.HttpContext;
        var path = http.Request.Path.Value ?? "/";
        var lower = path.ToLowerInvariant();

        http.Response.Headers["Cache-Control"] = "no-store";
        // Anonymous pages pass through
        if (AnonymousExact.Contains(lower) || AnonymousPrefixes.Any(p => (lower == p || lower.StartsWith(p + "/", StringComparison.Ordinal))))
        {
            await next();
            return;
        }

        http.Response.Headers["Cache-Control"] = "no-store";
        var session = http.Features.Get<Microsoft.AspNetCore.Http.Features.ISessionFeature>()?.Session;
        var uid = session?.GetString("UserId");

        // Not logged in → login page (with return URL)
        if (session is null || string.IsNullOrEmpty(uid))
        {
            var returnUrl = Uri.EscapeDataString(path + (http.Request.QueryString.HasValue ? http.Request.QueryString.Value ?? "" : ""));
            context.Result = new RedirectResult("/account/login?returnUrl=" + returnUrl);
            return;
        }

        // FR-04/05, BR-40: demo role and active status follow the account adapter, not stale Session.
        var env = http.RequestServices.GetRequiredService<IWebHostEnvironment>();
        var account = await DemoAccounts.FindAsync(env,uid);
        if(account is null || !account.isActive) {
            session.Clear(); context.Result = new RedirectResult("/errors/inactive-account"); return;
        }
        var role=DemoAccounts.Role(account);
        session.SetString("UserRole",role);
        session.SetString("DisplayName",account.displayName);
        // Role checks
        if (AdminPrefixes.Any(p => (lower == p || lower.StartsWith(p + "/", StringComparison.Ordinal))) && role != "Administrator")
        {
            context.Result = new StatusCodeResult(StatusCodes.Status403Forbidden);
            return;
        }
        // Issue 9 fix (BR-42): a Supervisor may use /supervisor/*, but an
        // ADMINISTRATOR may NOT — the supervisor panel is closed to admins;
        // admins get their own /admin panel. (Previously admins could walk
        // into the supervisor area.)
        if (SupervisorPrefixes.Any(p => (lower == p || lower.StartsWith(p + "/", StringComparison.Ordinal))) && role != "Supervisor")
        {
            context.Result = new StatusCodeResult(StatusCodes.Status403Forbidden);
            return;
        }
        // Issue 9 (mirror side): the RESEARCHER area is for Student and
        // Supervisor roles only — an Administrator has no researcher space.
        if ((lower == "/researcher" || lower.StartsWith("/researcher/", StringComparison.Ordinal) || lower == "/reader" || lower.StartsWith("/reader/", StringComparison.Ordinal)) && role == "Administrator")
        {
            context.Result = new StatusCodeResult(StatusCodes.Status403Forbidden);
            return;
        }

        await next();
    }
}
