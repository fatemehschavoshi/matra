using System.Globalization;
using Matra.Infrastructure;

var builder = WebApplication.CreateBuilder(args);

// Add services to the container.
// AccessControlPageFilter enforces BR-43 (permission check on every
// request): anonymous pages, authenticated pages, supervisor pages and
// admin pages are separated; violations redirect to login/403.
builder.Services.AddRazorPages(options =>
{
    options.Conventions.ConfigureFilter(new AccessControlPageFilter());
});

// Add Session (required by Mock Authentication in Login.cshtml.cs)
builder.Services.AddDistributedMemoryCache();
builder.Services.AddSession(options =>
{
    options.IdleTimeout = TimeSpan.FromMinutes(60);
    options.Cookie.HttpOnly = true;
    options.Cookie.IsEssential = true;
});

// Bilingual fa/en request localization (Task 11).
// Default culture is fa-IR (RTL). The choice is stored in a cookie named
// "sas_lang" so it survives page reloads; client-side i18n.js keeps the
// <html lang/dir> attributes in sync via localStorage.
builder.Services.Configure<RequestLocalizationOptions>(options =>
{
    var supportedCultures = new[]
    {
        new CultureInfo("fa-IR"),
        new CultureInfo("en-US")
    };
    options.DefaultRequestCulture = new Microsoft.AspNetCore.Localization.RequestCulture("fa-IR");
    options.SupportedCultures = supportedCultures;
    options.SupportedUICultures = supportedCultures;
    // Match the exact raw sas_lang cookie used by the layout and form messages.
    options.RequestCultureProviders.Clear();
    options.RequestCultureProviders.Add(new Microsoft.AspNetCore.Localization.CustomRequestCultureProvider(context =>
    {
        var culture = context.Request.Cookies["sas_lang"] == "en" ? "en-US" : "fa-IR";
        return Task.FromResult<Microsoft.AspNetCore.Localization.ProviderCultureResult?>(new Microsoft.AspNetCore.Localization.ProviderCultureResult(culture));
    }));
});

var app = builder.Build();

// Configure the HTTP request pipeline.
if (app.Environment.IsDevelopment())
{
    app.UseDeveloperExceptionPage();
}
else
{
    // P-39: unhandled exceptions render the branded 500 page.
    app.UseExceptionHandler("/errors/500");
    app.UseHsts();
}

// P-38 + issue 5: map every bodiless status to its BRANDED page. Previously
// ALL codes (403 included) rendered the 404 page. Only the three branded
// pages exist, so anything else falls back to 404; 500 in production goes
// through UseExceptionHandler instead.
app.UseStatusCodePagesWithReExecute("/errors/{0}");

// Local HTTP demo uses the selected launch profile; HTTPS remains enabled in production.
if (!app.Environment.IsDevelopment()) app.UseHttpsRedirection();
// PDF.js uses ES modules and a module worker. Explicit MIME mapping avoids local server differences.
var staticTypes = new Microsoft.AspNetCore.StaticFiles.FileExtensionContentTypeProvider();
staticTypes.Mappings[".mjs"] = "text/javascript";
app.UseStaticFiles(new StaticFileOptions
{
    ContentTypeProvider = staticTypes,
    OnPrepareResponse = ctx =>
    {
        if (ctx.Context.Request.Path.StartsWithSegments("/lib/pdfjs"))
            ctx.Context.Response.Headers["Cache-Control"] = "no-cache";
    }
});

// Request localization MUST come before routing so culture is resolved per request.
app.UseRequestLocalization();

app.UseRouting();

app.UseSession();

app.UseAuthorization();

// Legacy URL redirects (Route Registry, Stage 11 §13: "تمام لینک‌ها به
// Route معتبر منتهی شوند") — old /Public/* and /Errors/* paths keep working.
app.MapGet("/Public/About", () => Results.Redirect("/about", permanent: true));
app.MapGet("/Public/Guide", () => Results.Redirect("/help", permanent: true));
app.MapGet("/Public/Faq", () => Results.Redirect("/faq", permanent: true));
app.MapGet("/Public/Contact", () => Results.Redirect("/contact", permanent: true));
app.MapGet("/Public/Privacy", () => Results.Redirect("/privacy", permanent: true));
app.MapGet("/Public/Terms", () => Results.Redirect("/terms", permanent: true));
app.MapGet("/Errors/Forbidden", () => Results.Redirect("/errors/403", permanent: true));
app.MapGet("/Errors/NotFound", () => Results.Redirect("/errors/404", permanent: true));
app.MapGet("/Errors/ServerError", () => Results.Redirect("/errors/500", permanent: true));
app.MapGet("/Error", () => Results.Redirect("/errors/500", permanent: true));

// Phase 2 demo directory: public metadata only, never password hashes.
app.MapGet("/data/registered-users.json", async (IWebHostEnvironment env, HttpContext context) =>
{
    // Demo directory only; projection deliberately omits credential hashes.
    context.Response.Headers["Cache-Control"] = "no-store";
    return Results.Json((await DemoAccounts.AllAsync(env)).Select(DemoAccounts.Public));
});

// FR-02/03/04/05: local demo session status; never returns credentials or scientific content.
app.MapGet("/account/session-state", async (HttpContext context, IWebHostEnvironment env) =>
{
    context.Response.Headers["Cache-Control"] = "no-store";
    var uid = context.Session.GetString("UserId");
    var account = string.IsNullOrEmpty(uid) ? null : await DemoAccounts.FindAsync(env, uid);
    if (account is null || !account.isActive)
    {
        context.Session.Clear();
        return Results.Json(new { uid = (string?)null, role = (string?)null });
    }
    return Results.Json(new { uid = account.id, role = DemoAccounts.Role(account) });
});

app.MapRazorPages();

app.Run();
